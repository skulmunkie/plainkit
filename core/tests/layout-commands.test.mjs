// The builder's Commands tab (#1997 step 10), pure part: the parser and the dispatcher table. Every command goes through js/layout-ops.js, so a refused placement or value is an error line;
// nothing throws, and hostile text stays text.
import './needs-bootstrap.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRegistry, emptyDoc, insertNode, toJson } from '../js/layout-model.js';
import { parseCommand, runCommand, complete, COMMANDS } from '../modules/layout-builder/commands-logic.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registry = createRegistry(JSON.parse(fs.readFileSync(path.join(root, 'dist', 'elements', 'api.json'), 'utf8')));

// A card (n1) holding a button (n2); the button is named "go".
let base = emptyDoc();
base = insertNode(base, { node: { tag: 'pk-card', props: { heading: 'Card' } } }, registry).doc;
base = runCommand('insert pk-button into n1', { doc: base, registry }).doc;
base = runCommand('set n2 name go', { doc: base, registry }).doc;
base = runCommand('set n1 name box', { doc: base, registry }).doc;
const env = (doc = base, selected = null) => ({ doc, registry, selected });
const run = (line, doc) => runCommand(line, env(doc));
const levels = r => r.lines.map(l => l.level);

test('the parser keeps quoted words together and bounds a line', () => {
    assert.deepEqual(parseCommand('set n1 heading "Hello there"').words, ['set', 'n1', 'heading', 'Hello there']);
    assert.deepEqual(parseCommand('  ').words, []);
    assert.ok(parseCommand('x'.repeat(1001)).error);
    assert.ok(parseCommand('a '.repeat(41)).error);
});

test('select, insert, remove, move, set, undo, redo, help and problems', () => {
    assert.equal(run('select n2').select, 'n2');
    assert.equal(run('select go').select, 'n2', 'a name resolves');
    let r = run('insert pk-card into n1');
    assert.equal(levels(r)[0], 'ok');
    assert.ok(r.doc && r.id && r.select === r.id);
    assert.match(toJson(r.doc), /pk-card/);
    r = run('insert pk-badge');   // no target: next to the selection, or the end of the page
    assert.ok(r.doc);
    r = run('move n2 into n1');
    assert.equal(levels(r)[0], 'ok');
    r = run('set n1 heading "A new heading"');
    assert.match(toJson(r.doc), /A new heading/);
    r = run('set go text Go on');
    assert.match(toJson(r.doc), /Go on/);
    assert.equal(run('remove n2').select, null);
    assert.equal(run('undo').history, 'undo');
    assert.equal(run('redo').history, 'redo');
    assert.ok(run('help').lines.length >= COMMANDS.length);
    assert.equal(run('problems').lines[0].level, 'ok');
});

test('bind, style and export', () => {
    let r = run('bind go click set #box hidden true');
    assert.equal(levels(r)[0], 'ok', r.lines[0].text);
    assert.deepEqual(JSON.parse(toJson(r.doc)).nodes[0].slots[''][0].on.click, [{ do: 'set', target: '#box', prop: 'hidden', value: true }]);
    r = run('bind go click toast Saved');
    assert.equal(levels(r)[0], 'ok');
    r = run('style n1 --pk-card-radius radius-lg');
    assert.equal(levels(r)[0], 'ok', r.lines[0].text);
    assert.match(toJson(r.doc), /var\(--radius-lg\)/);
    assert.match(run('export html').lines.map(l => l.text).join('\n'), /<pk-card/);
    assert.equal(run('export css').lines[0].level, 'info');
    assert.equal(run('export zip').lines[0].level, 'error');
});

test('unknown, malformed and refused commands print an error line and never throw', () => {
    for (const line of ['frobnicate', 'select', 'select nope', 'insert', 'insert pk-nothing', 'insert pk-card into nope', 'move n1 n2', 'set n1', 'bind go click explode',
        'bind go click set', 'bind go click navigate javascript:alert(1)', 'style n1 --pk-card-radius 10px', 'style n1 --pk-card-nope radius-lg', 'remove nope', 'insert pk-card into n1 extra']) {
        const r = run(line);
        assert.equal(r.doc, undefined, line);
        assert.equal(levels(r)[0], 'error', line);
        assert.ok(r.lines[0].text.length > 5, line);
    }
});

test('a page root cannot go inside a card (the placement rules apply)', () => {
    const r = run('insert pk-app-shell into n1');
    assert.equal(r.doc, undefined);
    assert.match(r.lines[0].text, /page root|cannot go/);
});

test('hostile input is text: refused where a prop forbids it, stored and shown as text elsewhere', () => {
    const evil = '<img src=x onerror=alert(1)>';
    let r = runCommand(`set n1 onclick "${evil}"`, env());
    assert.equal(r.doc, undefined);
    assert.equal(r.lines[0].level, 'error');
    r = runCommand(`set n1 style "${evil}"`, env());
    assert.equal(r.doc, undefined);
    r = runCommand(`select "${evil}"`, env());
    assert.equal(r.select, undefined);
    assert.ok(r.lines[0].text.includes('<img'), 'echoed as plain text for textContent');
    r = runCommand(`insert "${evil}"`, env());
    assert.equal(r.lines[0].level, 'error');
    r = runCommand(`set n1 text "${evil}"`, env());
    assert.ok(r.doc, 'text is data');
    assert.ok(!/<img/.test(JSON.stringify(run('export html', r.doc).lines.map(l => l.text)).replace(/&lt;img/g, '')), 'the export escapes it');
    assert.equal(runCommand('set n1 heading', env()).lines[0].level, 'error');
});

test('completion offers commands, tags, names and ids, props, events, verbs', () => {
    const values = line => complete(line, env()).map(c => c.value);
    assert.ok(values('se').includes('select') && values('se').includes('set'));
    assert.ok(values('insert pk-ca').includes('pk-card'));
    assert.deepEqual(values('select g'), ['go']);
    assert.ok(values('select ').includes('n1'));
    assert.ok(values('insert pk-card ').includes('into'));
    assert.ok(values('set n1 hea').includes('heading'));
    assert.ok(values('bind go ').includes('click'));
    assert.ok(values('bind go click ').includes('toast'));
    assert.ok(values('style n1 --pk-card-').length > 0);
    assert.deepEqual(values('export h'), ['html']);
});
