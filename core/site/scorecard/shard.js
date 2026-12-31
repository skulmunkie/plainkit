// Sharding of the scorecard's quality run (#2286): the targets (one per element, each with its examples) are split into n disjoint shards so CI runs them in
// parallel jobs. Pure and browser-free: the page (site/scorecard/scorecard.js) applies it, scripts/tests/scorecard-shard.test.mjs checks it.

/** "2/4" as { k: 2, n: 4 }; null for no value; throws for anything else (1 <= k <= n). */
export function parseShard(text) {
    if (text === null || text === undefined || text === '') return null;
    const m = /^(\d+)\/(\d+)$/.exec(String(text));
    if (!m || Number(m[1]) < 1 || Number(m[2]) < 1 || Number(m[1]) > Number(m[2])) throw new Error(`shard "${text}" must be k/n with 1 <= k <= n, for example 2/4`);
    return { k: Number(m[1]), n: Number(m[2]) };
}

/**
 * Shard k of n of `targets`, balanced by cost (the number of rendered examples, since every example is rendered at every width and theme): greedy longest-first into the
 * lightest shard, ties to the lower shard and the earlier target. Deterministic, disjoint, the union of all shards is the list, each shard keeps the list's order. Pure.
 */
export function shardTargets(targets, shard, costOf = t => t.samples?.length ?? t.frames?.length ?? 1) {
    if (!shard) return targets;
    const { k, n } = shard;
    const cost = targets.map(t => Math.max(1, costOf(t)));
    const load = Array(n).fill(0); const owner = [];
    [...targets.keys()].sort((a, b) => cost[b] - cost[a] || a - b).forEach(i => { const j = load.indexOf(Math.min(...load)); load[j] += cost[i]; owner[i] = j; });
    return targets.filter((_, i) => owner[i] === k - 1);
}
