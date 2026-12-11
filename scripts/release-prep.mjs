#!/usr/bin/env node
// One-command release preparation: bumps version, bootstraps, compiles changelog fragments,
// refreshes the API surface baseline, and updates release ceilings + size-history.
//
// Usage:
//   node scripts/release-prep.mjs --version X.Y.Z [--date YYYY-MM-DD] [--no-payload] [--skip-ceilings] [--dry-run]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeTempDir, removeTree } from '../core/tools/tempdir.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export function parseArgs(argv) {
    const opts = { version: null, date: null, noPayload: false, skipCeilings: false, dryRun: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        const next = () => {
            if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Error(`${a} needs a value`);
            return argv[++i];
        };
        if (a === '--version') opts.version = next();
        else if (a === '--date') opts.date = next();
        else if (a === '--no-payload') opts.noPayload = true;
        else if (a === '--skip-ceilings') opts.skipCeilings = true;
        else if (a === '--dry-run') opts.dryRun = true;
        else if (a === '--help' || a === '-h') opts.help = true;
        else throw new Error(`unknown argument ${a}`);
    }
    if (!opts.help) {
        if (!opts.version) throw new Error('--version <X.Y.Z> is required');
        if (!SEMVER_RE.test(opts.version)) throw new Error(`invalid SemVer version "${opts.version}"`);
    }
    return opts;
}

export function planReleasePrep({ version, date = null, noPayload = false, skipCeilings = false, hasFragments = true, measureFile = 'measure.json' }) {
    const steps = [
        { name: 'version-set', args: ['core/tools/versioning.mjs', 'set', version] },
        { name: 'bootstrap', args: ['scripts/bootstrap.mjs', '--quiet'] },
    ];
    if (hasFragments) {
        const compileArgs = ['scripts/changelog.mjs', 'compile', '--version', version];
        if (date) compileArgs.push('--date', date);
        steps.push({ name: 'changelog-compile', args: compileArgs });
    }
    steps.push({ name: 'api-surface', args: ['core/tools/api-surface.mjs', '--write', '--release', version] });
    if (!skipCeilings) {
        const measureArgs = ['scripts/set-ceilings.mjs', '--measure', '--out', measureFile];
        if (noPayload) measureArgs.push('--no-payload');
        steps.push({ name: 'ceilings-measure', args: measureArgs });
        steps.push({ name: 'ceilings-release', args: ['scripts/set-ceilings.mjs', '--release', '--from', measureFile, '--allow-page-weight', 'button,form,table'] });
    }
    const trendArgs = ['scripts/size-trend.mjs', '--append'];
    if (!noPayload) trendArgs.push('--payload');
    steps.push({ name: 'size-trend', args: trendArgs });
    return steps;
}

function hasUnreleasedFragments() {
    const dir = path.join(root, 'changelog', 'unreleased');
    if (!fs.existsSync(dir)) return false;
    return fs.readdirSync(dir).some(f => f.endsWith('.md') && f !== 'README.md');
}

function main() {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
        console.log('Usage: node scripts/release-prep.mjs --version X.Y.Z [--date YYYY-MM-DD] [--no-payload] [--skip-ceilings] [--dry-run]');
        return;
    }
    const tmpDir = makeTempDir('pk-release-prep-');
    const measureFile = path.join(tmpDir, 'measure.json');
    try {
        const steps = planReleasePrep({
            version: opts.version,
            date: opts.date,
            noPayload: opts.noPayload,
            skipCeilings: opts.skipCeilings,
            hasFragments: hasUnreleasedFragments(),
            measureFile,
        });
        for (const step of steps) {
            const cmdLine = `node ${step.args.join(' ')}`;
            console.log(`==> ${step.name}: ${cmdLine}`);
            if (opts.dryRun) continue;
            const res = spawnSync(process.execPath, step.args, { cwd: root, stdio: 'inherit' });
            if (res.status !== 0) process.exit(res.status ?? 1);
        }
        console.log(opts.dryRun ? `release-prep: dry-run complete for ${opts.version}` : `release-prep: ready for ${opts.version}`);
    } finally {
        removeTree(tmpDir);
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main();
}
