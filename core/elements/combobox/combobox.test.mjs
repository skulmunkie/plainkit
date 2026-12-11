import test from 'node:test';
import assert from 'node:assert/strict';
import { filterOptions } from './combobox.js';

test('filterOptions is a case-insensitive contains and an empty query matches everything', () => {
    assert.deepEqual(filterOptions(['Alpha', 'Beta', 'Ruby'], 'A'), [true, true, false]);
    assert.deepEqual(filterOptions(['a', 'b'], '  '), [true, true]);
    assert.deepEqual(filterOptions(['a'], 'zz'), [false]);
});
// Performance guard (audit #106): the option build ran a shadow-root query per option, which made 5,000 options take seconds (quadratic). The
// nodes it needs are looked up once, before the loop.
test('the option build does not query the shadow root once per option', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('./combobox.js', import.meta.url), 'utf8');
    const body = source.slice(source.indexOf('.forEach((c, i) => {'), source.indexOf("pop.append(this.part('empty'))"));
    assert.ok(body.length > 50, 'found the option loop');
    assert.doesNotMatch(body, /this\.part\(|querySelector/, 'no lookup inside the per-option loop');
});

test('creatable: the create row, its event and the row-aware helpers exist in the element source', async () => {
    const { readFileSync } = await import('node:fs');
    const js = readFileSync(new URL('./combobox.js', import.meta.url), 'utf8'), meta = JSON.parse(readFileSync(new URL('./combobox.meta.json', import.meta.url), 'utf8'));
    for (const n of ['creatable', 'createLabel', 'busy']) assert.ok(meta.props.some(p => p.name === n), n);
    assert.ok(meta.events.some(e => e.name === 'pk-combo-create'));
    assert.match(js, /emit\('pk-combo-create', \{ query/);
    assert.doesNotMatch(js.slice(js.indexOf('pick(op) {'), js.indexOf('// The clear button')), /this\.value = [^;]*query/i, 'creating never sets the value');
});

test('noCommitOnTab: Tab commits the highlighted option by default and no-commit-on-tab opts out (#2183)', async () => {
    const { readFileSync } = await import('node:fs');
    const js = readFileSync(new URL('./combobox.js', import.meta.url), 'utf8'), meta = JSON.parse(readFileSync(new URL('./combobox.meta.json', import.meta.url), 'utf8'));
    assert.ok(meta.props.some(p => p.name === 'noCommitOnTab' && p.attr === 'no-commit-on-tab' && p.type === 'boolean' && p.default === false));
    assert.match(js, /k === 'Tab'[\s\S]*!this\.noCommitOnTab && this\.open && at >= 0[\s\S]*this\.pick\(items\[at\]\)/);
});
