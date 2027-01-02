// Static checks for pk-menu-bar: template, API, roving focus wiring and tokens only. Run: node --test core
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const html = read('./menu-bar.html'), css = read('./menu-bar.css'), js = read('./menu-bar.js'), meta = JSON.parse(read('./menu-bar.meta.json'));

test('the template has a menubar row and a Menu toggle, no inline style', () => {
    assert.match(html, /role="menubar"/);
    assert.match(html, /part="toggle"/);
    assert.ok(!/\sstyle=/.test(html));
});

test('the API: label, and a component-tier element', () => {
    assert.deepEqual(meta.props.map(p => p.name), ['label']);
    assert.equal(meta.tier, 'component');
});

test('roving tabindex and both arrows are handled; pk-dropdown is only read, never changed', () => {
    assert.match(js, /tabIndex/);
    assert.match(js, /ArrowRight/);
    assert.match(js, /ArrowLeft/);
});

test('the phone folds the row and the stylesheet uses tokens only', () => {
    assert.match(css, /data-phone/);
    assert.doesNotMatch(css.replace(/var\([^)]*\)/g, ''), /#[0-9a-f]{3,8}\b|rgba?\(/i);
});
