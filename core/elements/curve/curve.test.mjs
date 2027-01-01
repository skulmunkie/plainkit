import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN_GAP, parsePoints, normalize, insertPoint, movePoint, removePoint, sample, pathData } from './curve.js';

test('parsePoints reads JSON and returns null for anything else', () => {
    assert.deepEqual(parsePoints('[[0,0],[1,1]]'), [[0, 0], [1, 1]]);
    assert.equal(parsePoints('nope'), null);
});
test('normalize clamps, sorts, pins the ends and keeps the minimum gap', () => {
    assert.deepEqual(normalize([[1, 1], [0.5, 2], [-3, -1]]), [[0, 0], [0.5, 1], [1, 1]]);
    assert.deepEqual(normalize([[0.2, 0.1], [0.9, 0.9]]), [[0, 0.1], [1, 0.9]]);
    assert.deepEqual(normalize([[0, 0], [0.5, 0.5], [0.51, 0.7], [1, 1]]), [[0, 0], [0.5, 0.5], [1, 1]]);
    assert.deepEqual(normalize([[0, 0], [0.995, 0.5], [1, 1]]), [[0, 0], [1, 1]]);
    assert.deepEqual(normalize('x'), [[0, 0], [1, 1]]);
    assert.deepEqual(normalize([[0, NaN], [1]]), [[0, 0], [1, 1]]);
});
test('insertPoint places a point in order and refuses one too close to a neighbour', () => {
    const r = insertPoint([[0, 0], [1, 1]], 0.4, 0.3);
    assert.deepEqual(r, { points: [[0, 0], [0.4, 0.3], [1, 1]], index: 1 });
    assert.equal(insertPoint([[0, 0], [1, 1]], 0.01, 0.3), null);
    assert.equal(insertPoint([[0, 0], [0.5, 0.5], [1, 1]], 0.5 + MIN_GAP / 2, 0.5), null);
    assert.equal(insertPoint([[0, 0], [1, 1]], 0.4, 5).points[1][1], 1);
});
test('movePoint clamps y, keeps x between the neighbours and pins the ends', () => {
    const p = [[0, 0], [0.4, 0.4], [0.7, 0.7], [1, 1]];
    assert.deepEqual(movePoint(p, 1, 0.9, 2)[1], [0.68, 1]);
    assert.deepEqual(movePoint(p, 1, -1, -1)[1], [0.02, 0]);
    assert.deepEqual(movePoint(p, 0, 0.5, 0.3)[0], [0, 0.3]);
    assert.deepEqual(movePoint(p, 3, 0.2, 0.3)[3], [1, 0.3]);
});
test('removePoint removes inner points only', () => {
    const p = [[0, 0], [0.5, 0.5], [1, 1]];
    assert.deepEqual(removePoint(p, 1), [[0, 0], [1, 1]]);
    assert.equal(removePoint(p, 0), null);
    assert.equal(removePoint(p, 2), null);
});
test('sample passes through the points, stays inside 0..1 and is monotone for monotone points', () => {
    const p = [[0, 0], [0.1, 0.9], [0.5, 0.95], [1, 1]];
    const s = sample(p);
    assert.deepEqual(s[0], [0, 0]); assert.deepEqual(s[s.length - 1], [1, 1]);
    for (const [, y] of s) assert.ok(y >= 0 && y <= 1, `y ${y} leaves 0..1`);
    for (let i = 1; i < s.length; i++) assert.ok(s[i][1] >= s[i - 1][1] - 1e-9, 'the curve dips');
    const bump = sample([[0, 0], [0.5, 1], [1, 0]]);
    for (const [, y] of bump) assert.ok(y >= 0 && y <= 1);
});
test('pathData draws y upward in a 0..100 box', () => {
    assert.match(pathData([[0, 0], [1, 1]]), /^M0\.00 100\.00L.*L100\.00 0\.00$/);
});
