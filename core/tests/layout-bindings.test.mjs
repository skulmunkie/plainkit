// Model version 2 (name, on, style) and the bindings runner (js/bindings.js): hostile input is refused with problems, documents round-trip, version 1 drafts still read,
// and the runner has a closed verb list, never evaluates text and never leaves its root.
import './needs-bootstrap.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRegistry, emptyDoc, insertNode, toJson, fromJson, errorsOf, equalDocs, duplicateNode, setBindings } from '../js/layout-model.js';
import { runBindings, actionProblem, VERBS } from '../js/bindings.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registry = createRegistry(JSON.parse(fs.readFileSync(path.join(root, 'dist', 'elements', 'api.json'), 'utf8')));
const JS = 'java' + 'script:';
const toggle = { do: 'set', target: '#side', prop: 'collapsed', value: 'toggle' };

function page(extra = {}, btn = {}) {
    let { doc } = insertNode(emptyDoc(), { node: { tag: 'pk-side-nav' } }, registry);
    ({ doc } = insertNode(doc, { node: { tag: 'pk-button', text: 'Toggle' } }, registry));
    const nodes = doc.nodes.map(n => (n.tag === 'pk-side-nav' ? { ...n, name: 'side' } : { ...n, name: 'toggleBtn', on: { click: [toggle] }, ...btn }));
    return { ...doc, version: 2, nodes, ...extra };
}
const codes = text => fromJson(text, { registry }).problems.map(p => p.code);

test('a bound page round-trips as version 2', () => {
    const doc = page();
    const text = toJson(doc);
    assert.equal(JSON.parse(text).version, 2);
    const back = fromJson(text, { registry });
    assert.deepEqual(errorsOf(back.problems), []);
    assert.equal(toJson(back.doc), text);
    assert.ok(equalDocs(doc, back.doc));
});

test('a version 1 draft reads and is written back byte for byte', () => {
    let { doc } = insertNode(emptyDoc(), { node: { tag: 'pk-card', props: { heading: 'Hi' } } }, registry);
    const text = toJson(doc, 2);
    assert.equal(JSON.parse(text).version, 1);
    const back = fromJson(text, { registry });
    assert.equal(toJson(back.doc, 2), text);
    assert.equal(toJson({ ...doc, version: 1, nodes: [{ ...doc.nodes[0], name: 'c' }] }).includes('"version":2'), true);
});

test('hostile bindings are refused with problems', () => {
    const bad = (mutate, code) => assert.ok(codes(toJson(mutate(page()))).includes(code), code);
    const on = (doc, actions, event = 'click') => ({ ...doc, nodes: doc.nodes.map(n => (n.on ? { ...n, on: { [event]: actions } } : n)) });
    bad(d => on(d, [{ do: 'eval', code: '1' }]), 'bad-action');
    bad(d => on(d, [{ ...toggle, target: '#nope' }]), 'unknown-target');
    bad(d => on(d, [{ do: 'navigate', url: JS + 'alert(1)' }]), 'bad-action');
    bad(d => on(d, [{ do: 'navigate', url: ' \n' + JS + 'x' }]), 'bad-action');
    bad(d => on(d, Array.from({ length: 33 }, () => toggle)), 'too-many-actions');
    bad(d => on(d, [toggle], 'onclick'), 'unknown-event');
    bad(d => on(d, [{ ...toggle, prop: 'nonsense' }]), 'unknown-prop');
    bad(d => on(d, [{ ...toggle, prop: 'inner' + 'HTML', value: 'x' }]), 'bad-action');
    bad(d => on(d, [{ do: 'run', key: 'a b' }]), 'bad-action');
    bad(d => ({ ...d, nodes: d.nodes.map(n => ({ ...n, name: 'same' })) }), 'name-duplicate');
    bad(d => ({ ...d, nodes: d.nodes.map(n => ({ ...n, style: { '--pk-card-radius': '3px' } })) }), 'style-name');
    bad(d => ({ ...d, nodes: d.nodes.map(n => ({ ...n, style: { '--radius-3': 'red' } })) }), 'style-value');
    bad(d => ({ ...d, nodes: d.nodes.map(n => ({ ...n, props: { ...n.props, style: 'color:red' } })) }), 'style-attribute');
    assert.ok(codes(JSON.stringify({ ...page(), version: 1 })).includes('version'));
    assert.equal(fromJson(toJson(on(page(), Array.from({ length: 33 }, () => toggle))), { registry }).doc, null);
    assert.deepEqual(errorsOf(fromJson(toJson(on(page(), Array.from({ length: 32 }, () => toggle))), { registry }).problems), []);
});

test('a hook of the element and a token are accepted styles', () => {
    const doc = page();
    const styled = { ...doc, nodes: doc.nodes.map(n => (n.tag === 'pk-button' ? { ...n, style: { '--pk-button-radius': 'var(--radius-3)', '--color-accent': 'var(--color-info)' } } : n)) };
    const hooks = registry.entry('pk-button').meta.cssProperties.map(c => c.name);
    const style = Object.fromEntries([[hooks[0], 'var(--space-4)'], ['--color-accent', 'var(--color-info)']]);
    const ok = { ...styled, nodes: styled.nodes.map(n => (n.style ? { ...n, style } : n)) };
    assert.deepEqual(errorsOf(fromJson(toJson(ok), { registry }).problems), []);
});

test('duplicating a node keeps its bindings and drops the unique name', () => {
    const doc = page();
    const btn = doc.nodes.find(n => n.on);
    const { doc: next, id } = duplicateNode(doc, { id: btn.id });
    const copy = next.nodes.find(n => n.id === id);
    assert.deepEqual(copy.on, btn.on);
    assert.equal(copy.name, undefined);
});

// ---------------------------------------------------------------- the runner (a minimal fake DOM: the runner needs only these members)

class El extends EventTarget {
    constructor(tag, id, parent) { super(); this.localName = tag; this.attrs = { 'data-pk-id': id }; this.parentElement = parent ?? null; this.kids = []; parent?.kids.push(this); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    toggleAttribute(k, on) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; }
    contains(o) { for (let e = o; e; e = e.parentElement) if (e === this) return true; return false; }
    closest(tag) { for (let e = this; e; e = e.parentElement) if (e.localName === tag) return e; return null; }
    querySelectorAll() { return this.kids.flatMap(k => [k, ...k.querySelectorAll()]); }
}
globalThis.CustomEvent ??= class extends Event { constructor(t, o) { super(t, o); this.detail = o?.detail; } };

function fixture() {
    const outside = new El('pk-card', 'outside');
    const rootEl = new El('main', 'root');
    const side = new El('pk-side-nav', 'side', rootEl); side.collapsed = false;
    const btn = new El('pk-button', 'toggleBtn', rootEl);
    return { outside, rootEl, side, btn };
}

test('the runner toggles a prop on a target inside its root and cleans up', () => {
    const { rootEl, side, btn } = fixture();
    const stop = runBindings(rootEl, [{ id: 'toggleBtn', on: { click: [toggle] } }]);
    btn.dispatchEvent(new Event('click'));
    assert.equal(side.collapsed, true);
    btn.dispatchEvent(new Event('click'));
    assert.equal(side.collapsed, false);
    stop();
    btn.dispatchEvent(new Event('click'));
    assert.equal(side.collapsed, false);
});

test('the runner never leaves its root, never throws and never evaluates', () => {
    const { rootEl, outside, btn } = fixture();
    outside.collapsed = false;
    outside.hit = 0;
    const seen = [];
    globalThis.__pwned = 0;
    const actions = [
        { do: 'set', target: '#outside', prop: 'collapsed', value: 'toggle' },
        { do: 'set', target: 'closest(pk-card)', prop: 'collapsed', value: true },
        { do: 'set', target: 'self', prop: 'x', value: '__pwned = 1' },
        { do: 'call', target: 'self', method: 'constructor', args: [] },
        { do: 'eval', code: '__pwned = 2' },
        { do: 'navigate', url: JS + '__pwned = 3' },
        { do: 'run', key: 'missing' },
        { do: 'emit', key: 'saved' },
    ];
    btn.addEventListener('pk-action', e => seen.push(e.detail.key));
    runBindings(rootEl, [{ id: 'toggleBtn', on: { click: actions } }, { id: 'nobody', on: { click: [toggle] } }], { navigate: () => assert.fail('unsafe navigate') });
    assert.doesNotThrow(() => btn.dispatchEvent(new Event('click')));
    assert.equal(outside.collapsed, false);
    assert.equal(globalThis.__pwned, 0);
    assert.equal(btn.x, undefined, 'the actions list as a whole is refused when one action is');
    assert.deepEqual(seen, []);
    // the same list without the hostile entries runs
    runBindings(rootEl, [{ id: 'toggleBtn', on: { click: [{ do: 'emit', key: 'saved' }, { do: 'run', key: 'go' }] } }], { commands: { go: ({ key }) => seen.push('run:' + key) } });
    btn.dispatchEvent(new Event('click'));
    assert.deepEqual(seen, ['saved', 'run:go']);
});

test('the verb list is closed and the source has no eval', () => {
    assert.deepEqual(VERBS, ['set', 'call', 'emit', 'toast', 'open', 'close', 'navigate', 'run']);
    assert.match(actionProblem({ do: 'import', url: 'x' }), /unknown verb/);
    const src = fs.readFileSync(path.join(root, 'js', 'bindings.js'), 'utf8');
    assert.doesNotMatch(src.replace(/\/\/.*$/gm, ''), /\beval\s*\(|new Function|\bFunction\s*\(|import\(\s*[^'"\s]/);
});

test('setBindings adds, replaces and removes a name and an on map, validated, and keeps the version in step', () => {
    let { doc } = insertNode(emptyDoc(), { node: { tag: 'pk-side-nav' } }, registry);
    ({ doc } = insertNode(doc, { node: { tag: 'pk-button', text: 'Toggle' } }, registry));
    const [side, btn] = doc.nodes.map(n => n.id);
    doc = setBindings(doc, { id: side, name: 'side' }, registry).doc;
    doc = setBindings(doc, { id: btn, on: { click: [toggle] } }, registry).doc;
    assert.equal(doc.version, 2);
    assert.deepEqual(errorsOf(fromJson(toJson(doc), { registry }).problems), []);
    for (const on of [{ click: [{ ...toggle, target: '#nope' }] }, { hover: [toggle] }, { click: [{ do: 'call', target: 'self', method: '' }] }])
        assert.throws(() => setBindings(doc, { id: btn, on }, registry), e => e.code === 'invalid', JSON.stringify(on));
    assert.throws(() => setBindings(doc, { id: btn, name: 'side' }, registry), /twice/);
    doc = setBindings(setBindings(doc, { id: btn, on: null }, registry).doc, { id: side, name: null }, registry).doc;
    assert.equal(doc.version, 1);
    assert.equal(toJson(doc), JSON.stringify(doc));
});
