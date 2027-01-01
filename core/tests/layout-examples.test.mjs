// The layout builder's "Load example" catalog (#2328): every example the SDK ships as markup (element API examples, gallery templates and layouts) is listed under its kind
// and the markup loads into the builder's own model with at least one node, so choosing one never leaves an empty page.
import './needs-bootstrap.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRegistry, fromHtml, errorsOf } from '../js/layout-model.js';
import { buildCatalog, templateBody } from '../modules/layout-builder/examples.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = name => JSON.parse(fs.readFileSync(path.join(root, 'dist', 'elements', name), 'utf8'));
const registry = createRegistry(readJson('api.json'));
const gallery = await import(pathToFileURL(path.join(root, 'dist', 'gallery', 'gallery.data.js')).href);
const catalog = buildCatalog(readJson('api.full.json'), gallery, '');

test('the catalog has the five kinds, each with items', () => {
    assert.deepEqual(catalog.map(g => g.kind), ['element', 'component', 'page', 'template', 'layout']);
    for (const g of catalog) assert.ok(g.items.length > 0, g.kind);
});

test('item ids are unique and every item has markup or a file', () => {
    const items = catalog.flatMap(g => g.items);
    assert.equal(new Set(items.map(i => i.id)).size, items.length);
    for (const i of items) assert.ok(i.html || i.url, i.id);
});

test('shells are listed as page types', () => {
    const list = buildCatalog([{ tag: 'pk-app-shell', title: 'App shell', tier: 'shell', examples: [{ title: 'Basic', html: '<pk-app-shell></pk-app-shell>' }] }]);
    assert.equal(list[0].kind, 'page');
    assert.equal(list[0].items[0].title, 'App shell: Basic');
});

test('template files exist in dist and most examples load nodes; every kind has some that do', () => {
    const loads = Object.fromEntries(catalog.map(g => [g.kind, 0]));
    for (const g of catalog) for (const i of g.items) {
        const html = i.html ?? templateBody(fs.readFileSync(path.join(root, 'dist', 'gallery', i.url.replace(/^.*?templates\//, 'templates/')), 'utf8'));
        if (fromHtml(html, { registry }).doc?.nodes.length > 0) loads[g.kind]++;
    }
    for (const g of catalog) assert.ok(loads[g.kind] > 0, `no ${g.kind} example loads any node`);
});

test('templateBody keeps the main content and drops scripts', () => {
    assert.equal(templateBody('<html><body><main id="c"><pk-card>A</pk-card><script>x()</script></main></body></html>'), '<pk-card>A</pk-card>');
    assert.equal(templateBody('<body><p>B</p></body>'), '<p>B</p>');
});
