// scripts/set-ceilings.mjs: the owner's ceiling rule, pure parts only (no build, no dotnet).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OPTIONAL, ONE_WAY, NO_CEILING, applyPackages, applyPageWeight, applyScalar, entryLimitKb, parsePayload, planCeilings, planHeadroom, planRelease, plusOne, plusPct } from '../set-ceilings.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const packagesText = fs.readFileSync(path.join(root, 'packages.json'), 'utf8');
const pagesText = fs.readFileSync(path.join(root, 'core', 'tests', 'page-weight.ceiling.json'), 'utf8');

test('every built package is classified exactly once', () => {
    for (const p of JSON.parse(packagesText).packages.filter(x => x.built)) {
        const n = [OPTIONAL, ONE_WAY, NO_CEILING].filter(l => l.includes(p.id)).length;
        assert.equal(n, 1, `FIX: classify ${p.id} in OPTIONAL, ONE_WAY or NO_CEILING in scripts/set-ceilings.mjs`);
    }
});

const data = {
    packages: [
        { id: 'plainkit', built: true, maxPackedBytes: 1, maxUnpackedBytes: 1, maxZipBytes: 1000 },
        { id: 'plainkit.audit', built: true, maxZipBytes: 1000, maxUnpackedBytes: 5000 },
        { id: 'plainkit.canvas', built: true, maxZipBytes: 35477, maxUnpackedBytes: 90000 },
        { id: 'plainkit.dock', built: true, maxZipBytes: 20000, maxUnpackedBytes: 60000 },
    ],
    blazorPayload: { coreOnly: 737420, full: 1048205 },
};
const pages = { table: { requests: 12, gzip: 19900, brotli: 17400 } };
const within = { packages: { plainkit: { zip: 900, unpacked: 9999 }, 'plainkit.audit': { zip: 900, unpacked: 4000 }, 'plainkit.canvas': { zip: 35000, unpacked: 80000 }, 'plainkit.dock': { zip: 19000, unpacked: 50000 } }, pageWeight: { table: { requests: 12, gzip: 19900, brotli: 17400 } }, blazorPayload: null };
const plan = (over, allow) => planCeilings({ packagesData: data, pageCeilings: pages, measured: { ...within, ...over }, allowPageWeight: allow });

test('an optional package over its ceiling is set to measured + 1%', () => {
    const r = plan({ packages: { ...within.packages, 'plainkit.canvas': { zip: 35500, unpacked: 80000 } } });
    assert.deepEqual(r.changes.map(c => [c.path, c.from, c.to]), [['plainkit.canvas.maxZipBytes', 35477, 35855]]);
    assert.deepEqual(r.refused, []);
});

test('core and audit are refused, and the optional change is still listed', () => {
    const r = plan({ packages: { ...within.packages, plainkit: { zip: 1001, unpacked: 1 }, 'plainkit.audit': { zip: 900, unpacked: 5001 }, 'plainkit.canvas': { zip: 35500, unpacked: 80000 } } });
    assert.deepEqual(r.refused.map(x => x.path).sort(), ['plainkit.audit.maxUnpackedBytes', 'plainkit.maxZipBytes']);
    assert.equal(r.changes.length, 1);
});

test('blazorPayload: full is set, coreOnly is refused, null is skipped', () => {
    assert.deepEqual(plan({ blazorPayload: { coreOnly: 1, full: 1050000 } }).changes.map(c => [c.path, c.to]), [['blazorPayload.full', 1060500]]);
    assert.deepEqual(plan({ blazorPayload: { coreOnly: 737421, full: 1 } }).refused.map(x => x.path), ['blazorPayload.coreOnly']);
    const none = plan({});
    assert.deepEqual([none.changes, none.refused], [[], []]);
});

test('page weight is refused unless the page is named', () => {
    const over = { pageWeight: { table: { requests: 13, gzip: 19905, brotli: 17400 } } };
    assert.deepEqual(plan(over).refused.map(x => x.path), ['table.requests', 'table.gzip']);
    assert.deepEqual(plan(over, ['table']).changes.map(c => [c.path, c.to]), [['table.requests', 13], ['table.gzip', 20105]]);
    assert.throws(() => plan(over, ['nope']));
});

test('applyPackages changes exactly one number and keeps the line endings', () => {
    const change = [{ path: 'plainkit.canvas.maxZipBytes', to: 99999999 }];
    for (const text of [packagesText.replace(/\r\n/g, '\n'), packagesText.replace(/\r?\n/g, '\r\n')]) {
        const out = applyPackages(text, change), a = text.split('\n'), b = out.split('\n');
        assert.equal(a.length, b.length);
        assert.equal(a.filter((l, i) => l !== b[i]).length, 1);
        assert.equal(out.includes('\r\n'), text.includes('\r\n'));
    }
    assert.throws(() => applyPackages(packagesText.replace('"packages": [', '"packages":  ['), change), /canonical/);
});

test('applyPageWeight replaces only the named number', () => {
    const out = applyPageWeight(pagesText, [{ path: 'table.gzip', to: 12345 }]);
    const a = pagesText.split('\n'), b = out.split('\n');
    assert.equal(a.filter((l, i) => l !== b[i]).length, 1);
    assert.match(out, /"table": \{ "requests": 12, "gzip": 12345,/);
    assert.equal(out.split('\r\n').length, pagesText.split('\r\n').length);
    assert.throws(() => applyPageWeight(pagesText, [{ path: 'nope.gzip', to: 1 }]));
});

test('parsePayload reads the extras-publish lines', () => {
    const lines = 'default  120 files under plainkit/, 700000 gzip bytes\nfull     150 files under plainkit/, 1048205 gzip bytes\ncore     100 files under plainkit/, 737420 gzip bytes\ndock     110 files under plainkit/, 800000 gzip bytes\n';
    assert.deepEqual(parsePayload(lines), { coreOnly: 737420, full: 1048205 });
    assert.equal(parsePayload('core     100 files under plainkit/, 737420 gzip bytes\n'), null);
});

test('plusOne rounds up', () => {
    assert.equal(plusOne(100), 101);
    assert.equal(plusOne(19905), 20105);
});

test('plusPct is exact integer arithmetic, rounded up', () => {
    assert.equal(plusPct(100), 105);
    assert.equal(plusPct(18039), 18941);
    assert.equal(plusPct(100, 1), plusOne(100));
    assert.equal(plusPct(19905, 1), plusOne(19905));
});

test('entryLimitKb is measured + 5 percent in KB, one decimal, rounded up', () => {
    assert.equal(entryLimitKb(22520), 23.1);
    assert.ok(entryLimitKb(22520) * 1024 >= 22520 * 1.05);
});

const rel = (over, allow, kb = 22) => planRelease({ packagesData: { ...data, packages: data.packages.map(p => p.id === 'plainkit' ? { ...p, maxPackedBytes: 1000, maxUnpackedBytes: 2000 } : p) }, pageCeilings: pages, appEntryKb: kb, measured: { ...within, core: { packed: 1000, unpacked: 2000 }, ...over }, allowPageWeight: allow });
const pick = r => Object.fromEntries(r.changes.map(c => [c.path, c.to]));

test('release: optional packages and core go to measured + 5 percent, up or down; audit and blazor stay untouched', () => {
    const r = rel({ core: { packed: 2000, unpacked: 2000 }, packages: { ...within.packages, 'plainkit.canvas': { zip: 20000, unpacked: 80000 }, 'plainkit.audit': { zip: 9999, unpacked: 9999 } } });
    assert.deepEqual(pick(r), { 'plainkit.canvas.maxZipBytes': 21000, 'plainkit.canvas.maxUnpackedBytes': 84000, 'plainkit.dock.maxZipBytes': 19950, 'plainkit.dock.maxUnpackedBytes': 52500, 'plainkit.maxPackedBytes': 2100, MAX_PACKED_BYTES: 2100, 'plainkit.maxUnpackedBytes': 2100, MAX_UNPACKED_BYTES: 2100 });
    assert.ok(r.refused.every(x => x.path.startsWith('table.')), 'only the unnamed page is refused');
    assert.equal(r.changes.filter(c => c.file === 'core/tests/package-size.test.mjs').length, 2);
    assert.ok(!r.changes.some(c => c.path.startsWith('plainkit.audit')));
});

test('release: the app entry and both Blazor payload ceilings follow; no measurement leaves them alone', () => {
    const r = rel({ appEntryGzBytes: 22520, blazorPayload: { coreOnly: 700000, full: 1000000 } });
    assert.equal(pick(r).appEntryGzKb, 23.1);
    assert.equal(pick(r)['blazorPayload.coreOnly'], 735000);
    assert.equal(pick(r)['blazorPayload.full'], 1050000);
    const none = rel({}), keys = Object.keys(pick(none));
    assert.ok(!keys.includes('appEntryGzKb') && !keys.some(k => k.startsWith('blazorPayload')));
});

test('release: page weight moves only for named pages, requests exactly, gzip and brotli +5 percent', () => {
    const over = { pageWeight: { table: { requests: 13, gzip: 19000, brotli: 17400 } } };
    assert.deepEqual(rel(over).refused.map(x => x.path), ['table.requests', 'table.gzip', 'table.brotli']);
    assert.deepEqual(pick(rel(over, ['table'])), { 'table.requests': 13, 'table.gzip': 19950, 'table.brotli': 18270, ...pick(rel({})) });
    assert.throws(() => rel(over, ['nope']));
});

test('applyScalar replaces the grouped constant and the app entry limit, nothing else', () => {
    const size = 'const A = 1;\nconst MAX_PACKED_BYTES = 291_492;\nconst MAX_UNPACKED_BYTES = 957_700;\n';
    assert.equal(applyScalar(size, { file: 'core/tests/package-size.test.mjs', path: 'MAX_PACKED_BYTES', to: 300778 }), size.replace('291_492', '300_778'));
    const score = 'appPageTypeGzKb: { target: 1, limit: 3, x }, appEntryGzKb: { target: 6, limit: 22, note: "n" },';
    assert.equal(applyScalar(score, { file: 'core/site/scorecard/scoring.data.js', path: 'appEntryGzKb', to: 23.1 }), score.replace('limit: 22', 'limit: 23.1'));
    assert.throws(() => applyScalar(score, { file: 'core/site/scorecard/scoring.data.js', path: 'nope', to: 1 }));
});

test('package headroom sets only the named optional package, to measured + the headroom, and never anything else', () => {
    const r = planHeadroom({ packagesData: data, measured: within, pkg: 'plainkit.dock', zip: 5000, unpacked: 20000 });
    assert.deepEqual(r.changes.map(c => [c.path, c.from, c.to]), [['plainkit.dock.maxZipBytes', 20000, 24000], ['plainkit.dock.maxUnpackedBytes', 60000, 70000]]);
    assert.deepEqual(r.refused, []);
    const text = applyPackages(packagesText, [{ path: 'plainkit.builder.maxZipBytes', to: 1234567 }]);
    const before = JSON.parse(packagesText), after = JSON.parse(text);
    after.packages.find(p => p.id === 'plainkit.builder').maxZipBytes = before.packages.find(p => p.id === 'plainkit.builder').maxZipBytes;
    assert.deepEqual(after, before, 'only that one number differs');
});

test('package headroom refuses an unknown or one-way package, a negative headroom and a headroom that would lower the ceiling', () => {
    for (const pkg of ['plainkit.nope', 'plainkit', 'plainkit.audit']) assert.equal(planHeadroom({ packagesData: data, measured: within, pkg, zip: 1000 }).refused.length, 1, pkg);
    assert.equal(planHeadroom({ packagesData: data, measured: within, pkg: 'plainkit.dock', zip: -1 }).refused.length, 1);
    const r = planHeadroom({ packagesData: data, measured: within, pkg: 'plainkit.dock', zip: 10 });
    assert.deepEqual(r.changes, []);
    assert.equal(r.refused.length, 1);
});
