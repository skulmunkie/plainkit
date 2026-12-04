// The layout builder's styles (#1997 step 8): setStyle takes token references and the element's own hooks only (a raw value is refused with the reason), no export carries a
// style attribute, the canvas stylesheet is plain rules keyed by data-lb-id, and the Styles panel's token lists only name tokens that exist.
import './needs-bootstrap.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRegistry, emptyDoc, insertNode, setStyle, toJson, toHtml, fromJson, fromHtml, errorsOf, createHistory } from '../js/layout-model.js';
import { styleSheetText } from '../js/layout-builder-logic.js';
import { TOKENS, kindOf } from '../modules/layout-builder/styles-panel.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registry = createRegistry(JSON.parse(fs.readFileSync(path.join(root, 'dist', 'elements', 'api.json'), 'utf8')));
const start = () => { const { doc, id } = insertNode(emptyDoc(), { node: { tag: 'pk-card', props: { heading: 'Open' } } }, registry); return { doc, id }; };

test('setStyle takes a hook of the element and a token reference', () => {
    const { doc, id } = start();
    const r = setStyle(doc, { id, style: { '--pk-card-radius': 'var(--radius-lg)', '--color-accent': 'var(--color-critical)' } }, registry);
    assert.equal(r.doc.version, 2);
    assert.deepEqual(errorsOf(fromJson(toJson(r.doc), { registry }).problems), []);
    const back = setStyle(r.doc, { id, style: null }, registry).doc;
    assert.equal(back.version, 1, 'removing the last style returns to version 1');
    assert.equal(toJson(back), JSON.stringify(back));
});

test('raw values, other elements\' hooks and unknown names are refused with a reason', () => {
    const { doc, id } = start();
    for (const style of [{ '--pk-card-radius': '4px' }, { '--pk-card-radius': '#fff' }, { '--pk-card-radius': 'red' }, { '--pk-card-radius': 'var(--nope)' }, { '--pk-card-radius': 'calc(1px + 2px)' }, { '--pk-card-radius': 'url(x)' },
        { '--pk-button-radius': 'var(--radius-lg)' }, { '--pk-card-nonsense': 'var(--radius-lg)' }, { 'color': 'var(--color-text)' }, { '--x': 'var(--radius-lg)' }])
        assert.throws(() => setStyle(doc, { id, style }, registry), e => e.code === 'invalid' && e.message.length > 0, JSON.stringify(style));
});

test('a style edit is one undo step and undo restores the document', () => {
    const { doc, id } = start();
    const h = createHistory(doc);
    h.push(setStyle(h.doc, { id, style: { '--pk-card-radius': 'var(--radius-lg)' } }, registry).doc, `style:${id}`);
    h.push(setStyle(h.doc, { id, style: { '--pk-card-radius': 'var(--radius-xl)' } }, registry).doc, `style:${id}`);
    assert.equal(h.doc.nodes[0].style['--pk-card-radius'], 'var(--radius-xl)');
    h.undo();
    assert.equal(h.doc, doc);
});

test('no export carries a style attribute, and a style attribute in markup is dropped', () => {
    const { doc, id } = start();
    const styled = setStyle(doc, { id, style: { '--pk-card-radius': 'var(--radius-lg)' } }, registry).doc;
    for (const text of [toHtml(styled), toHtml(styled, { compact: true }), toHtml(styled, { ids: true })]) assert.doesNotMatch(text, /\sstyle\s*=/i);
    assert.doesNotMatch(toJson(styled), /style\s*=/i);
    const parsed = fromHtml('<pk-card heading="x" style="border-radius:1px">a</pk-card>', { registry });
    assert.ok(parsed.problems.some(p => p.code === 'style-attribute'));
    assert.doesNotMatch(toHtml(parsed.doc), /style/i);
});

test('the canvas stylesheet is one rule per styled node and writes only token references', () => {
    const { doc, id } = start();
    assert.equal(styleSheetText(doc), '');
    const styled = setStyle(doc, { id, style: { '--pk-card-radius': 'var(--radius-lg)', '--pk-card-bg': 'var(--color-surface)' } }, registry).doc;
    assert.equal(styleSheetText(styled), `[data-lb-id="${id}"] { --pk-card-radius: var(--radius-lg); --pk-card-bg: var(--color-surface); }`);
    const hostile = { nodes: [{ id: 'n1"] { x', style: { '--a': 'var(--b)' }, slots: {} }, { id: 'n2', style: { '--a': 'red; } body { x', 'a}': 'var(--b)' }, slots: {} }] };
    assert.equal(styleSheetText(hostile), '');
});

test('the Styles panel offers only tokens that exist, and every hook gets a choice the model accepts', () => {
    const css = fs.readFileSync(path.join(root, 'tokens', 'tokens.css'), 'utf8');
    for (const [kind, list] of Object.entries(TOKENS)) for (const n of list) assert.match(css, new RegExp(`--${kind}-${n}\\s*:`), `--${kind}-${n}`);
    assert.equal(kindOf('--pk-card-radius'), 'radius');
    assert.equal(kindOf('--pk-card-bg'), 'color');
    assert.equal(kindOf('--pk-card-padding'), 'space');
    assert.equal(kindOf('--space-4'), 'space');
    let hooks = 0;
    for (const tag of registry.tags()) for (const c of registry.entry(tag).meta?.cssProperties ?? []) {
        const pick = (kindOf(c.name) ? TOKENS[kindOf(c.name)] : TOKENS.color).map(n => `--${kindOf(c.name) ?? 'color'}-${n}`)[0];
        const { doc, id } = insertNode(emptyDoc(), { node: { tag } }, registry);
        assert.doesNotThrow(() => setStyle(doc, { id, style: { [c.name]: `var(${pick})` } }, registry), c.name);
        hooks++;
    }
    assert.ok(hooks > 50, 'the registry declares many hooks');
});
