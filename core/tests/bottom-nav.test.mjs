// The pure part of the bottom navigation (#2252): which rows go on the bar and which under More. The drawing is proved in the browser cases and the scenario.
import test from 'node:test';
import assert from 'node:assert/strict';
import { plan } from '../js/bottom-nav.js';

const rows = (n, over = {}) => Array.from({ length: n }, (_, i) => ({ href: `#${i}`, label: `Row ${i}`, icon: 'document', current: false, bar: '', ...(over[i] ?? {}) }));

test('five or fewer rows with icons are all on the bar, with no More', () => {
    const p = plan(rows(5)); assert.equal(p.bar.length, 5); assert.equal(p.more.length, 0);
});
test('six or more: the first four on the bar, the rest under More', () => {
    const p = plan(rows(8)); assert.deepEqual(p.bar.map(r => r.label), ['Row 0', 'Row 1', 'Row 2', 'Row 3']); assert.equal(p.more.length, 4);
});
test('data-bar priority pulls a row onto the bar (the bar keeps document order); data-bar more keeps one under More; a row with no icon is only under More', () => {
    const p = plan(rows(7, { 6: { bar: 'priority' }, 0: { bar: 'more' }, 1: { icon: '' } }));
    assert.deepEqual(p.bar.map(r => r.label), ['Row 2', 'Row 3', 'Row 4', 'Row 6']); assert.ok(p.more.some(r => r.label === 'Row 0') && p.more.some(r => r.label === 'Row 1'));
    const q = plan(rows(3, { 2: { icon: '' } })); assert.equal(q.bar.length, 2); assert.equal(q.more.length, 1);
});
