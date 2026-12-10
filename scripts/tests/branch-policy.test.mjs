import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateBranchPolicy } from '../branch-policy.mjs';

test('allows non-main targets from any branch', () => {
    assert.equal(evaluateBranchPolicy({ headRef: 'agent/2183-tab', baseRef: 'dev' }).ok, true);
    assert.equal(evaluateBranchPolicy({ headRef: 'agent/2183-tab', baseRef: 'release/0.41.0' }).ok, true);
});

test('allows consolidated branches into main', () => {
    for (const headRef of ['release/0.41.0', 'dev', 'next', 'feat/streamline-release-ci', 'hotfix/2183-tab', 'dependabot/npm/esbuild']) {
        assert.equal(evaluateBranchPolicy({ headRef, baseRef: 'main' }).ok, true, headRef);
    }
});

test('rejects scattered agent branches directly targeting main without a bypass label', () => {
    const res = evaluateBranchPolicy({ headRef: 'agent/2183-tab', baseRef: 'main', labels: [] });
    assert.equal(res.ok, false);
    assert.match(res.reason, /FIX:/);
});

test('allows direct PR to main when hotfix or direct-ok label is present', () => {
    assert.equal(evaluateBranchPolicy({ headRef: 'agent/2183-tab', baseRef: 'main', labels: ['hotfix'] }).ok, true);
    assert.equal(evaluateBranchPolicy({ headRef: 'agent/2183-tab', baseRef: 'main', labels: ['direct-ok'] }).ok, true);
});
