import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, planReleasePrep } from '../release-prep.mjs';

test('parseArgs validates version and optional flags', () => {
    assert.throws(() => parseArgs([]), /--version/);
    assert.throws(() => parseArgs(['--version', 'not-semver']), /invalid SemVer/);
    const opts = parseArgs(['--version', '0.41.0-rc.1', '--date', '2026-12-10', '--no-payload', '--skip-ceilings', '--dry-run']);
    assert.deepEqual(opts, {
        version: '0.41.0-rc.1',
        date: '2026-12-10',
        noPayload: true,
        skipCeilings: true,
        dryRun: true,
    });
});

test('planReleasePrep builds the full ordered release sequence', () => {
    const steps = planReleasePrep({ version: '0.41.0', date: '2026-12-10', hasFragments: true, measureFile: '/tmp/m.json' });
    assert.deepEqual(steps.map(s => s.name), [
        'version-set',
        'bootstrap',
        'changelog-compile',
        'api-surface',
        'ceilings-measure',
        'ceilings-release',
        'size-trend',
    ]);
    assert.deepEqual(steps[0].args, ['core/tools/versioning.mjs', 'set', '0.41.0']);
    assert.deepEqual(steps[2].args, ['scripts/changelog.mjs', 'compile', '--version', '0.41.0', '--date', '2026-12-10']);
    assert.deepEqual(steps[6].args, ['scripts/size-trend.mjs', '--append', '--payload']);
});

test('planReleasePrep skips changelog compile and ceilings when requested', () => {
    const steps = planReleasePrep({ version: '0.41.0-alpha.1', noPayload: true, skipCeilings: true, hasFragments: false });
    assert.deepEqual(steps.map(s => s.name), ['version-set', 'bootstrap', 'api-surface', 'size-trend']);
    assert.deepEqual(steps[3].args, ['scripts/size-trend.mjs', '--append']);
});
