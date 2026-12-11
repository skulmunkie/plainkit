#!/usr/bin/env node
// Enforces the singular feature/version branch flow into main: work lands on dev, next, feat/*, or release/*,
// and reaches main through a consolidated branch (or an explicit hotfix / direct-ok label).
// Usage: HEAD_REF=<branch> BASE_REF=main PR_LABELS=a,b node scripts/branch-policy.mjs
import { pathToFileURL } from 'node:url';

export const ALLOWED_HEAD_PATTERNS = [
    /^release\//,
    /^(dev|next)$/,
    /^feat\//,
    /^hotfix\//,
    /^dependabot\//,
];

export const BYPASS_LABELS = new Set(['hotfix', 'direct-ok']);

export function evaluateBranchPolicy({ headRef = '', baseRef = '', labels = [] } = {}) {
    if (baseRef !== 'main') return { ok: true, reason: `target "${baseRef}" is not main` };
    const normalizedLabels = labels.map(l => String(l).trim().toLowerCase()).filter(Boolean);
    const bypass = normalizedLabels.find(l => BYPASS_LABELS.has(l));
    if (bypass) return { ok: true, reason: `label "${bypass}" allows direct PR to main` };
    if (ALLOWED_HEAD_PATTERNS.some(re => re.test(headRef))) {
        return { ok: true, reason: `head "${headRef}" matches consolidated branch policy` };
    }
    return {
        ok: false,
        reason: `branch-policy: PR head "${headRef}" should target the active feature/version branch (dev, next, release/*) rather than main directly.\nFIX: retarget this PR to dev/next/release/*, or add the 'hotfix' or 'direct-ok' label if a direct PR to main is intended.`,
    };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const headRef = process.env.HEAD_REF ?? '';
    const baseRef = process.env.BASE_REF ?? '';
    const labels = (process.env.PR_LABELS ?? '').split(',').map(s => s.trim()).filter(Boolean);
    const res = evaluateBranchPolicy({ headRef, baseRef, labels });
    if (!res.ok) {
        console.error(res.reason);
        process.exit(1);
    }
    console.log(`branch-policy: ok (${res.reason})`);
}
