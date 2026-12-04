// The layout builder's export bundle (#1997 step 9): page.html, page.css and page.bindings.json carry no style attribute and no on* attribute, hostile names and values yield no unsafe
// output, a styled and bound page reloaded from the bundle equals the document, and a page with no bindings ships no bindings file and no runner script.
import './needs-bootstrap.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRegistry, emptyDoc, insertNode, setBindings, equalDocs } from '../js/layout-model.js';
import { bundleOf, docFromBundle } from '../js/layout-builder-logic.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registry = createRegistry(JSON.parse(fs.readFileSync(path.join(root, 'dist', 'elements', 'api.json'), 'utf8')));
const toggle = { do: 'set', target: '#side', prop: 'collapsed', value: 'toggle' };

function page() {
    let { doc } = insertNode(emptyDoc(), { node: { tag: 'pk-side-nav' } }, registry);
    const side = doc.nodes[0].id;
    let r = insertNode(doc, { node: { tag: 'pk-button', text: 'Toggle' } }, registry);
    const btn = r.id;
    r = insertNode(r.doc, { node: { tag: 'pk-card', props: { heading: 'Open' } } }, registry);
    const card = r.id;
    doc = setBindings(r.doc, { id: side, name: 'side' }, registry).doc;
    doc = setBindings(doc, { id: btn, name: 'toggleBtn', on: { click: [toggle] } }, registry).doc;
    doc = setBindings(doc, { id: card, style: { '--pk-card-radius': 'var(--radius-lg)' } }, registry).doc;
    return doc;
}
// Attribute names of every tag, with quoted values removed first so an escaped quote inside a value cannot look like an attribute.
const attrNames = html => [...html.replace(/"[^"]*"/g, '""').matchAll(/<[A-Za-z][^>]*>/g)].flatMap(m => [...m[0].matchAll(/\s([^\s=>"]+)/g)].map(a => a[1]));

test('the bundle has no style attribute and no on* attribute and no inline script', () => {
    const { files } = bundleOf(page());
    assert.deepEqual(Object.keys(files).sort(), ['page.bindings.json', 'page.css', 'page.html', 'pk-bindings.js']);
    const names = attrNames(files['page.html']);
    assert.ok(names.includes('data-pk-id'));
    assert.deepEqual(names.filter(n => n === 'style' || /^on/.test(n)), []);
    assert.doesNotMatch(files['page.html'], /<script(?![^>]*\ssrc="\.\/pk-bindings\.js")/);
    assert.match(files['page.html'], /<script type="module" src="\.\/pk-bindings\.js"><\/script>/);
    assert.match(files['page.css'], /^\[data-pk-id="n3"\] \{ --pk-card-radius: var\(--radius-lg\); \}$/m);
    assert.doesNotMatch(files['page.css'].replace(/--[a-z0-9-]+: var\(--[a-z0-9-]+\);/g, ''), /url|expression|@|[a-z]:/i, 'only token references');
});

test('the runner entry is a static module that fetches the bindings and runs them: no eval, no inline code, the SDK folder is configurable', () => {
    const entry = bundleOf(page()).files['pk-bindings.js'];
    assert.ok(entry.includes("import { runBindings } from './js/bindings.js'") && entry.includes("import { loadElements } from './js/loader.js'"));
    assert.ok(entry.includes("fetch('./page.bindings.json')"));
    assert.doesNotMatch(entry, /eval|new Function|innerHTML|document.write/);
    const moved = bundleOf(page(), { sdk: '../../' }).files;
    assert.ok(moved['pk-bindings.js'].includes("from '../../js/bindings.js'") && moved['pk-bindings.js'].includes("from '../../js/loader.js'"));
    assert.ok(moved['pk-bindings.js'].includes("fetch('./page.bindings.json')"), 'the bindings file stays next to the page');
    assert.ok(moved['page.html'].includes('href="../../plainkit.css"'));
});

// The browser case loads this folder as static files under the site CSP; it must be exactly what the builder exports for this document (plus the CSP meta line).
for (const folder of ['export-fixture', 'export-fixture-plain']) test(`the static export fixture ${folder} of the browser case is what bundleOf writes`, () => {
    const dir = path.join(root, 'tests', 'browser', folder);
    const model = JSON.parse(fs.readFileSync(path.join(dir, 'model.json'), 'utf8'));
    const { files } = bundleOf(model, { sdk: '../../../' });
    for (const [name, text] of Object.entries(files)) {
        const disk = fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n');
        assert.equal(name === 'page.html' ? disk.replace(/<meta http-equiv="Content-Security-Policy"[^\n]*\n/, '') : disk, text, name);
    }
    assert.deepEqual(fs.readdirSync(dir).filter(f => f !== 'model.json').sort(), Object.keys(files).sort());
});

test('hostile text, values and names yield no unsafe output', () => {
    let { doc, id } = insertNode(emptyDoc(), { node: { tag: 'pk-card', props: { heading: 'x" onclick="alert(1)' }, text: '</body><script>alert(1)</script> style="x"' } }, registry);
    const { files } = bundleOf(doc);
    assert.deepEqual(attrNames(files['page.html']).filter(n => n === 'style' || /^on/.test(n)), []);
    assert.equal(files['page.html'].match(/<script(?![^>]*\ssrc="\.\/pk-load\.js")/g), null);
    assert.equal(files['page.html'].match(/<\/body>/g).length, 1);
    // a name that could be mistaken for a node id, and an own data-pk-id prop, are refused rather than exported
    assert.throws(() => bundleOf({ ...doc, version: 2, nodes: doc.nodes.map(n => ({ ...n, name: 'n7' })) }), /looks like a node id/);
    assert.throws(() => bundleOf({ ...doc, nodes: doc.nodes.map(n => ({ ...n, props: { ...n.props, 'data-pk-id': 'x' } })) }), /data-pk-id/);
    // a name with markup characters never reaches the output: the validator refuses it when the bundle is read back
    const evil = { ...doc, version: 2, nodes: doc.nodes.map(n => ({ ...n, name: 'a"><script>' })) };
    assert.equal(bundleOf(evil).files['page.html'].match(/<script(?![^>]*\ssrc="\.\/pk-load\.js")/g), null);
    assert.equal(docFromBundle(bundleOf(evil).files, registry).doc, null);
});

test('a styled and bound page reloaded from the bundle equals the document', () => {
    const doc = page();
    const back = docFromBundle(bundleOf(doc).files, registry);
    assert.deepEqual(back.problems.filter(p => p.severity === 'error'), []);
    assert.equal(back.doc.version, 2);
    assert.ok(equalDocs(doc, back.doc));
    assert.deepEqual(bundleOf(back.doc).files, bundleOf(doc).files, 'exporting the reloaded page gives the same files');
});

test('a hand-edited bundle is held to the validator: a raw style value or an unknown verb is refused', () => {
    const { files } = bundleOf(page());
    assert.equal(docFromBundle({ ...files, 'page.css': files['page.css'].replace('var(--radius-lg)', '4px') }, registry).doc, null);
    assert.equal(docFromBundle({ ...files, 'page.bindings.json': files['page.bindings.json'].replace('"set"', '"eval"') }, registry).doc, null);
    assert.ok(docFromBundle({ ...files, 'page.bindings.json': '{' }, registry).problems.some(p => p.code === 'json'));
});

test('a page with no bindings ships no bindings file and no runner; a plain pk-* page ships its markup and the loader alone, a page with no pk-* element only the markup', () => {
    let { doc } = insertNode(emptyDoc(), { node: { tag: 'pk-card', props: { heading: 'Hi' } } }, registry);
    const plain = bundleOf(doc).files;
    assert.deepEqual(Object.keys(plain).sort(), ['page.html', 'pk-load.js']);
    assert.doesNotMatch(plain['page.html'], /pk-bindings|page\.css|data-pk-id/);
    assert.match(plain['page.html'], /<script type="module" src="\.\/pk-load\.js"><\/script>/);
    assert.equal(plain['page.html'].match(/<script/g).length, 1, 'one script reference, no inline script');
    assert.equal(plain['pk-load.js'], "import { loadElements } from './js/loader.js';\n\nawait loadElements(document);\n");
    assert.ok(bundleOf(doc, { sdk: '../../' }).files['pk-load.js'].includes("from '../../js/loader.js'"));
    const native = insertNode(emptyDoc(), { node: { tag: 'p', text: 'Just text' } }, registry).doc;
    assert.deepEqual(Object.keys(bundleOf(native).files), ['page.html'], 'no pk-* element and no bindings: page.html only');
    assert.doesNotMatch(bundleOf(native).files['page.html'], /<script/);
    const styled = bundleOf(setBindings(doc, { id: doc.nodes[0].id, style: { '--pk-card-radius': 'var(--radius-lg)' } }, registry).doc).files;
    assert.deepEqual(Object.keys(styled).sort(), ['page.css', 'page.html', 'pk-load.js']);
    assert.doesNotMatch(styled['page.html'], /pk-bindings/);
    const back = docFromBundle(plain, registry);
    assert.ok(equalDocs(doc, back.doc));
    assert.equal(back.doc.version, 1);
});
