// The scorecard quality run's shards (#2286): every target in exactly one shard, stable order, same split every time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseShard, shardTargets } from '../../core/site/scorecard/shard.js';
import { parseArgs } from '../scorecard-sweep.mjs';

const make = n => Array.from({ length: n }, (_, i) => ({ id: `pk-${i}`, samples: Array.from({ length: (i * 7) % 9 + 1 }) }));

test('parseShard accepts k/n and rejects the rest', () => {
    assert.equal(parseShard(undefined), null);
    assert.deepEqual(parseShard('2/4'), { k: 2, n: 4 });
    for (const bad of ['0/4', '5/4', '1', 'a/b', '1/0', '-1/4']) assert.throws(() => parseShard(bad), /k\/n/);
});

for (const [count, n] of [[0, 4], [3, 4], [40, 4], [163, 4], [10, 1], [25, 7]]) {
    test(`${count} targets in ${n} shards: each in exactly one, order kept`, () => {
        const all = make(count);
        const seen = [];
        for (let k = 1; k <= n; k++) {
            const part = shardTargets(all, { k, n });
            assert.deepEqual(part, all.filter(t => part.includes(t)), 'keeps the list order');
            seen.push(...part.map(t => t.id));
        }
        assert.deepEqual([...seen].sort(), all.map(t => t.id).sort());
        assert.equal(new Set(seen).size, seen.length);
    });
}

test('the split is deterministic and balanced by example count', () => {
    const all = make(60);
    const a = [1, 2, 3, 4].map(k => shardTargets(all, { k, n: 4 }).map(t => t.id));
    const b = [1, 2, 3, 4].map(k => shardTargets(all, { k, n: 4 }).map(t => t.id));
    assert.deepEqual(a, b);
    const loads = [1, 2, 3, 4].map(k => shardTargets(all, { k, n: 4 }).reduce((s, t) => s + t.samples.length, 0));
    assert.ok(Math.max(...loads) - Math.min(...loads) <= 9, `loads ${loads}`);
});

test('no shard means everything', () => {
    const all = make(5);
    assert.equal(shardTargets(all, null), all);
});

test('the sweep takes --shard for the quality stage only', () => {
    assert.deepEqual(parseArgs(['--only', 'quality', '--shard', '2/4']).shard, { k: 2, n: 4 });
    assert.equal(parseArgs(['--only', 'quality']).shard, null);
    assert.throws(() => parseArgs(['--shard', '2/4']), /quality/);
    assert.throws(() => parseArgs(['--only', 'quality', '--shard', '9/4']), /--shard/);
});

test('--jobs and the merge of shard results', async () => {
    const { mergeQuality, parseArgs: pa, verdict } = await import('../scorecard-sweep.mjs');
    assert.equal(pa(['--only', 'quality', '--jobs', '4']).jobs, 4);
    assert.throws(() => pa(['--only', 'quality', '--jobs', '4', '--shard', '1/4']), /--jobs/);
    assert.throws(() => pa(['--jobs', '4']), /quality/);
    const part = (overall, ids, findings = []) => ({ overall, categories: { look: overall }, measured: { a: ids[0] }, items: ids.map(id => ({ id, name: id, score: overall, findings })) });
    const m = mergeQuality([part(100, ['a', 'b']), part(90, ['c'], [{ check: 'x', severity: 'error', selector: 'y' }])]);
    assert.deepEqual(m.items.map(i => i.id), ['a', 'b', 'c']);
    assert.equal(m.overall, 97);
    assert.equal(m.categories.look, 97);
    assert.deepEqual(m.measured, { a: 'a' });
    assert.equal(verdict({ quality: m }).length, 1, 'an error in any shard fails the merged run');
});
