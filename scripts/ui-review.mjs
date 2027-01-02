// The UI review: renders the gallery examples of the elements a change touches, saves screenshots and runs geometry and accessibility audits on them.
// Node only, no dependencies: it starts the SDK's own static server, drives a headless Chrome or Edge you already have over the DevTools protocol
// (the browser and profile handling is scripts/attest-browser.mjs's), opens core/tests/review/ once per element, viewport and theme, and writes
//
//   review-output/<tag>__<n>__<desktop|phone>__<light|dark>.png   one screenshot per example (n = the example's number in the gallery)
//   review-output/manifest.json                                    what was rendered, the findings of every audit, what could not be seen
//
//   node scripts/ui-review.mjs                       the elements changed versus origin/main (core/elements/<name>/, blazor/mappings/<name>.json), plus the elements composing them;
//                                                    a change to core/base, core/tokens or core/layouts reviews every element
//   node scripts/ui-review.mjs --elements page-header,breadcrumb   (names or pk- tags)      node scripts/ui-review.mjs --all
//   [--base <ref>] [--out <dir>] [--shard i/n] [--jobs N] [--skip-base] [--strict] [--port N] [--timeout <s>]
//   --cache reuses the screenshots and findings of a unit (element or scenario x viewport x theme) whose inputs hash the same (scripts/ui-review-cache.mjs, folder review-cache/, git-ignored); --no-cache wins. Also used in CI (actions/cache, #749)
//   --cache-dir <dir> keeps that cache in <dir> instead of review-cache/ (implies --cache): several worktrees can share one; entries unused for 14 days are deleted at the start of a run
//   --jobs N runs N disjoint shards of the run in N processes (own server and browser each) and merges them into one manifest: the same shots and audits, about N times faster on N cores
//
//   review-output/baseline-part.txt   one line per shot, <name><TAB><16 hex of the sha256 of the PNG bytes>, sorted, CRLF (scripts/ui-review-baseline.mjs; --jobs joins the parts into baseline.txt)
//   review-output/baseline.units.txt  with --cache: the render cache's unit key of each shot (--jobs: merged), for skipping unchanged units
//
//   --only-changed compares each shot with core/tests/review/baseline.manifest.txt (same, changed or new; advisory off Linux, where the baseline is rendered), leaves the PNGs of unchanged shots out of the folder,
//   and skips a unit whose cache key is the one in core/tests/review/baseline.units.txt (implies --cache)
//
// Scenarios (core/tests/review/scenarios/*.js; format in core/tests/review/scenario.js): named, scripted states of a page or element (a menu open, a
// page scrolled, a collapsed rail with a flyout), each rendered to screenshots after its named `shot` steps in the same four combinations (or the subset
// the scenario names) with its own measured expectations checked as code. A failed expectation is an error with a FIX line, like the audits.
//   a plain run also runs the scenarios whose `elements` intersect the changed elements     --scenarios [a,b]   also run these scenarios (all when no names)
//   --scenarios-only [a,b]   only scenarios (the named ones, else those for the changed or --elements/--all elements)
//   review-output/scenario-<name>__<shot>__<desktop|phone>__<light|dark>.png   the visible viewport after the shot step
//
// Combinations: desktop 1280x900 and phone 375x812, each in light and dark. Audits (core/tests/review/audit.js): horizontal overflow, clipped content,
// overlapping siblings, tap targets on the phone, text contrast (WCAG AA, an error), focusable elements with no name, decoration drawn inside a link, images and
// icons with no size. Errors fail the run; warnings are for a person to look at (--strict fails on them too).
// Exit code: 0 no errors, 1 an error finding, 2 the run itself could not finish (no browser, no element, timeout). Browser: PK_CHROME, as attest-browser.mjs.
// The screenshots are for the pull request's reviewer (docs: CONTRIBUTING.md "Reviewing what it looks like"); the folder is git-ignored.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ensureGenerated } from './generated.mjs';
import { writeRunStamp } from './verify-guard.mjs';
import { elementOfPath } from '../core/tools/element-folders.mjs';
import { CACHE_MAX_AGE_DAYS, createCache, pruneCache } from './ui-review-cache.mjs';
import { compare, rows } from './ui-baseline-compare.mjs';
import { chromeMajor, parsePart, formatPart, formatUnits, mergeParts, shotHash, shotNameOf } from './ui-review-baseline.mjs';
import { chromeArgs, findChrome, killTree, launchBrowser, removeDir } from './attest-browser.mjs';
import { auditFacts, summarize } from '../core/tests/review/audit.js';
import { combinations, expectationFinding, keyEvents, mediaParams, mouseEvents, scenarioShotName, selectScenarios, stepsFor, validateScenario } from '../core/tests/review/scenario.js';
import { makeTempDir } from '../core/tools/tempdir.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const VIEWPORTS = [{ name: 'desktop', width: 1280, height: 900 }, { name: 'phone', width: 375, height: 812 }];
export const THEMES = ['light', 'dark'];
const SCENARIO_DIR = path.join(root, 'core', 'tests', 'review', 'scenarios');
const BASE_DIRS = [/^core\/(base|tokens|layouts)\//];

/**
 * The element names a list of changed files touches, and whether a base file (tokens, base CSS) changed. Pure.
 * core/<tier folder>/<name>/ (elements, components, pages, shells) and blazor/mappings/<name>.json name one element; `known` (the registry's names) drops folders that are not elements.
 */
export function changedFromFiles(files, known = null, ignore = () => false) {
    const names = new Set();
    let base = false;
    for (const raw of files) {
        const f = raw.replace(/\\/g, '/');
        if (ignore(f)) continue;
        const name = elementOfPath(f)?.name ?? /^blazor\/mappings\/([^/]+)\.json$/.exec(f)?.[1];
        if (name && (!known || known.has(name))) names.add(name);
        if (BASE_DIRS.some(r => r.test(f))) base = true;
    }
    return { names: [...names].sort(), base };
}

/** Meta fields the review page never reads: editing only these cannot change a rendered pixel (issue #739). */
const NON_RENDERING_META = ['tier', 'group', 'summary'];

/** Whether a meta.json edit can change what the gallery examples render: the parsed base and head differ in a field other than NON_RENDERING_META. A file that does not parse counts as changed. */
export function metaRenders(baseText, headText) {
    let a, b;
    try { a = baseText == null ? null : JSON.parse(baseText); b = headText == null ? null : JSON.parse(headText); } catch { return true; }
    if (!a || !b) return true;
    const strip = m => Object.fromEntries(Object.entries(m).filter(([k]) => !NON_RENDERING_META.includes(k)));
    return JSON.stringify(strip(a)) !== JSON.stringify(strip(b));
}

/** { element: [elements whose own files or gallery examples use it] } from the usage index (core/tools/usage-index.mjs). */
export function dependentsFromIndex(index) {
    const out = {};
    for (const [name, e] of Object.entries(index)) {
        const owners = new Set();
        for (const f of [...e.files.elements, ...e.files.gallery]) { const o = elementOfPath(f)?.name; if (o && o !== name) owners.add(o); }
        out[name] = [...owners].sort();
    }
    return out;
}

/** The changed elements plus everything that composes them, transitively, each with the rule that selected it. `base` selects every element. */
export function selectElements(changed, dependents, known, base = false) {
    const reasons = {};
    if (base) { for (const n of known) reasons[n] = 'base'; return reasons; }
    const queue = [];
    for (const n of changed) { reasons[n] = 'changed'; queue.push(n); }
    while (queue.length) {
        const from = queue.shift();
        for (const d of dependents[from] ?? []) if (!(d in reasons) && known.has(d)) { reasons[d] = `dependent of pk-${from}`; queue.push(d); }
    }
    return reasons;
}

/** Shard k of n (both 1-based) of a list: every n-th item starting at k. Shards are disjoint and their union is the list (issue #741). */
export function shardOf(list, k, n) {
    return list.filter((_, i) => i % n === k - 1);
}

/**
 * Shard k of n of a list balanced by cost (--jobs, #712): greedy longest-first into the lightest shard, ties to the lower index, so the slowest job is near the mean instead of
 * whoever got the slow scenarios. `weights` maps nameOf(item) to seconds (the previous run's manifest timings); an item without one weighs the mean of the known ones. Without any
 * weights it is shardOf's every-n-th split. Deterministic, disjoint, the union is the list, each shard keeps the list's order. Pure.
 */
export function balancedShardOf(list, k, n, weights, nameOf = x => x.name ?? x) {
    const known = list.map(x => weights?.[nameOf(x)]).filter(Number.isFinite);
    if (!known.length) return shardOf(list, k, n);
    const mean = known.reduce((a, b) => a + b, 0) / known.length;
    const cost = list.map(x => weights[nameOf(x)] ?? mean);
    const load = Array(n).fill(0), owner = [];
    [...list.keys()].sort((a, b) => cost[b] - cost[a] || a - b).forEach(i => { const j = load.indexOf(Math.min(...load)); load[j] += cost[i]; owner[i] = j; });
    return list.filter((_, i) => owner[i] === k - 1);
}

/** One scenario's phase times (ms, measured) and its total (ms) as seconds, the unmeasured remainder named `steps`, so the phases add up to the total (within rounding of 0.1 s per phase). Pure. */
export function phasesOf(phases, totalMs) {
    const measured = Object.values(phases).reduce((a, b) => a + b, 0);
    const all = { ...phases, steps: Math.max(0, totalMs - measured) };
    return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, Math.round(v / 100) / 10]));
}

/** The per-scenario phase times added up across scenarios, one number per phase (seconds). Pure. */
export function sumPhases(phases) {
    const total = {};
    for (const p of Object.values(phases)) for (const [k, v] of Object.entries(p)) total[k] = Math.round((total[k] ?? 0) * 10 + v * 10) / 10;
    return total;
}

/** Command line to options; an unknown flag is an error message, not a silent default. */
export function parseArgs(argv) {
    const o = { elements: [], all: false, base: 'origin/main', out: 'review-output', strict: false, port: 0, timeout: 60, scenarios: null, scenariosOnly: false, shard: null, skipBase: false, jobs: 1, cache: false, cacheDir: null, onlyChanged: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        const value = () => { const v = argv[++i]; if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value`); return v; };
        if (a === '--all') o.all = true;
        else if (a === '--strict') o.strict = true;
        else if (a === '--skip-base') o.skipBase = true;
        else if (a === '--cache') { if (o.cache !== 'off') o.cache = 'on'; }
        else if (a === '--no-cache') o.cache = 'off';
        else if (a === '--only-changed') { o.onlyChanged = true; if (o.cache !== 'off') o.cache = 'on'; }
        else if (a === '--cache-dir') { o.cacheDir = path.resolve(value()); if (o.cache !== 'off') o.cache = 'on'; }
        else if (a === '--scenarios' || a === '--scenarios-only') {
            // The names are optional: `--scenarios` alone means every scenario, `--scenarios-only` alone the ones for the changed elements.
            const next = argv[i + 1];
            const names = next !== undefined && !next.startsWith('--') ? (i++, next.split(',').map(x => x.trim()).filter(Boolean)) : null;
            if (a === '--scenarios-only') o.scenariosOnly = true;
            o.scenarios = names ?? (a === '--scenarios' ? 'all' : o.scenarios ?? 'auto');
        }
        else if (a === '--elements') o.elements = value().split(',').map(s => s.trim().replace(/^pk-/, '')).filter(Boolean);
        else if (a === '--shard') {
            const m = /^(\d+)\/(\d+)$/.exec(value());
            if (!m || Number(m[1]) < 1 || Number(m[1]) > Number(m[2])) throw new Error('--shard needs i/n with 1 <= i <= n, for example 2/4');
            o.shard = { k: Number(m[1]), n: Number(m[2]) };
        }
        else if (a === '--jobs') { const n = Number(value()); if (!Number.isInteger(n) || n < 1 || n > 16) throw new Error('--jobs needs a whole number from 1 to 16'); o.jobs = n; }
        else if (a === '--weights') o.weights = value();
        else if (a === '--base') o.base = value();
        else if (a === '--out') o.out = value();
        else if (a === '--port' || a === '--timeout') { const n = Number(value()); if (!Number.isInteger(n) || n < 0) throw new Error(`${a} needs a whole number`); o[a.slice(2)] = n; }
        else throw new Error(`unknown argument ${a}`);
    }
    if (o.all && o.elements.length) throw new Error('use either --all or --elements, not both');
    if (o.scenarios === null) o.scenarios = 'auto';
    o.cache = o.cache === 'on';
    return o;
}

/** The screenshot file name. Pure. */
export const shotName = (tag, index, viewport, theme) => `${tag}__${String(index + 1).padStart(2, '0')}__${viewport}__${theme}.png`;

/** Findings seen in several viewports or themes become one line: { rule, severity, tag, example, path, message, fix, seen: ['phone/dark', ...] }. Pure. */
export function groupFindings(shots) {
    const map = new Map();
    for (const s of shots) for (const f of s.findings) {
        // A scenario's audit findings repeat in every shot of it: one line per scenario naming the shots (an expectation's path already names its shot).
        const key = [s.tag, s.scenario ? '' : s.example, f.rule, f.path].join('|');
        if (!map.has(key)) map.set(key, { ...f, tag: s.tag, example: s.example, title: s.title, seen: [], shots: [] });
        const g = map.get(key);
        const where = `${s.viewport}/${s.theme}`;
        if (!g.seen.includes(where)) g.seen.push(where);
        if (s.scenario && !g.shots.includes(s.example)) g.shots.push(s.example);
    }
    for (const g of map.values()) { if (g.shots.length) g.example = g.shots.length > 3 ? `${g.shots.slice(0, 3).join(', ')} and ${g.shots.length - 3} more` : g.shots.join(', '); else delete g.shots; }
    return [...map.values()].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
}

const git = args => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
function changedFiles(base) {
    const mb = git(['merge-base', 'HEAD', base]);
    if (mb.status !== 0) throw new Error(`cannot compare with ${base}: run git fetch origin, or pass --base <ref>`);
    const tracked = git(['diff', '--name-only', mb.stdout.trim()]).stdout;
    const untracked = git(['ls-files', '--others', '--exclude-standard']).stdout;
    return `${tracked}\n${untracked}`.split('\n').filter(Boolean);
}

/** Every scenario module in core/tests/review/scenarios/, validated. A malformed one is an error naming the file and each problem. */
export async function loadScenarios(dir = SCENARIO_DIR, known = null) {
    if (!fs.existsSync(dir)) return [];
    const out = [];
    for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.js')).sort()) {
        const scenario = (await import(pathToFileURL(path.join(dir, f)).href)).default;
        const bad = validateScenario(scenario, known);
        if (scenario?.name && scenario.name !== f.slice(0, -3)) bad.push(`name "${scenario.name}" must equal the file name "${f.slice(0, -3)}"`);
        if (bad.length) throw new Error(['scenario ' + f + ' is malformed:', ...bad.map(b => '  - ' + b)].join('\n'));
        out.push(scenario);
    }
    const dup = out.map(x => x.name).find((n, i, all) => all.indexOf(n) !== i);
    if (dup) throw new Error(`two scenarios are named ${dup}`);
    return out;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
export const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); s.on('error', reject); });

// A DevTools protocol connection to one page: send(method, params) resolves with the result and rejects with the browser's error.
export async function connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('could not open the DevTools connection')); });
    let id = 0; const pending = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.rej(new Error(`${m.error.message}`)) : p.res(m.result); } };
    return { send: (method, params = {}) => new Promise((res, rej) => { pending.set(++id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); }), close: () => ws.close() };
}

// Waits for the review page to say it is ready: its state object, or null when it never did within `timeout` seconds.
async function waitReady(cdp, timeout) {
    for (const start = Date.now(); Date.now() - start < timeout * 1000; await sleep(20)) {
        const r = await cdp.send('Runtime.evaluate', { expression: 'window.__review && window.__review.ready ? JSON.stringify(window.__review) : null', returnByValue: true }).catch(() => null);
        if (r?.result?.value) return JSON.parse(r.result.value);
    }
    return null;
}
// Opens a review page at a viewport. The page before it is dropped first (about:blank) and the viewport is set before the real page loads, so no
// element ever reads the previous combination's width (a side nav that saw the phone breakpoint once stayed a drawer at desktop width).
async function openReview(cdp, vp, url) {
    await cdp.send('Page.navigate', { url: 'about:blank' });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: false });
    // Until the blank page reports the new width (a fixed sleep used to stand for this), so the real page never loads at the previous combination's width.
    for (let i = 0; i < 100; i++) {
        const r = await cdp.send('Runtime.evaluate', { expression: 'innerWidth', returnByValue: true }).catch(() => null);
        if (r?.result?.value === vp.width) break;
        await sleep(10);
    }
    await cdp.send('Page.navigate', { url });
}
export async function evaluate(cdp, expression) {
    const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
}
const pageError = (rule, message, fix) => ({ rule, severity: 'error', path: '', message, fix });
const WIDTH_FIX = 'the emulated viewport was not applied; re-run, and report it if it persists';

/**
 * One scenario in one viewport and theme: open the page, play the steps (real pointer and key events), and after every `shot` step check the
 * scenario's expectations, audit the page and take a screenshot of the visible viewport. Findings go into manifest.shots like an example's.
 */
async function playScenario(cdp, { port, sc, vp, theme, out, manifest, timeout, phases }) {
    const tag = `scenario-${sc.name}`;
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }); // a { device } step of the scenario before this one must not leak into it
    await cdp.send('Emulation.setEmulatedMedia', mediaParams('')); // a { media } step of the scenario before this one must not leak into it
    // Where the time goes (issue #750): open and ready, fixed waits, settles, measured audit, screenshot; the rest (input events, applying a step) is `steps`, see phasesOf.
    const timed = async (key, fn) => { const t = Date.now(); try { return await fn(); } finally { phases[key] = (phases[key] ?? 0) + Date.now() - t; } };
    const settle = () => timed('settle', () => evaluate(cdp, 'window.__rv.settle()'));
    const state = await timed('open', async () => { await openReview(cdp, vp, `http://localhost:${port}/tests/review/?scenario=${sc.name}&theme=${theme}`); return waitReady(cdp, timeout); });
    if (!state) { manifest.notSeen.push({ tag, viewport: vp.name, theme, reason: `the review page did not finish within ${timeout} s` }); return; }
    if (state.error) { manifest.notSeen.push({ tag, viewport: vp.name, theme, reason: state.error }); return; }
    const record = (shot, findings, file, boxes = 0) => manifest.shots.push({ tag, example: shot, title: `${sc.name}: ${shot}`, scenario: sc.name, viewport: vp.name, theme, width: vp.width, file, boxes, findings });
    if (state.viewport.width !== vp.width) record('viewport', [pageError('viewport-width', `the page is ${state.viewport.width}px wide, expected ${vp.width}px: the capture is wrong, not the element`, WIDTH_FIX)], null);
    const keys = async events => { for (const e of events) await cdp.send('Input.dispatchKeyEvent', e); };
    const mouse = async events => { for (const e of events) await cdp.send('Input.dispatchMouseEvent', e); };
    for (const [i, step] of stepsFor(sc, vp.name).entries()) {
        if ('shot' in step) {
            const c = await timed('audit', () => evaluate(cdp, `window.__rv.check(${JSON.stringify(step.shot)}, ${JSON.stringify({ viewport: vp, theme })})`));
            const findings = [...auditFacts(c.facts), ...c.failures.map(f => expectationFinding(sc.name, step.shot, f))];
            const file = scenarioShotName(sc.name, step.shot, vp.name, theme);
            await timed('screenshot', async () => { const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(out, file), Buffer.from(shot.data, 'base64')); });
            record(step.shot, findings, file, c.facts.boxes.length);
            continue;
        }
        let r = {};
        if ('click' in step || 'hover' in step) {
            r = await evaluate(cdp, `window.__rv.target(${JSON.stringify(step)})`);
            if (!r.error) { await mouse(mouseEvents('click' in step ? 'click' : 'hover', r.x, r.y)); await settle(); }
        } else if ('key' in step) {
            for (let n = 0; n < (step.times ?? 1); n++) await keys(keyEvents(step.key));
            await settle();
        } else if ('type' in step) {
            await cdp.send('Input.insertText', { text: step.type });
            await settle();
        } else if ('resize' in step) {
            // A real viewport width (the frame's media queries answer to it); the height stays that of the combination.
            await cdp.send('Emulation.setDeviceMetricsOverride', { width: step.resize, height: vp.height, deviceScaleFactor: 1, mobile: false });
            await settle();
        } else if ('device' in step) {
            // A whole emulated screen: size and, with touch, a coarse pointer and no hover (what a phone reports), so (pointer: coarse) rules answer to it.
            const d = step.device;
            await cdp.send('Emulation.setDeviceMetricsOverride', { width: d.width, height: d.height, deviceScaleFactor: 1, mobile: false });
            await cdp.send('Emulation.setTouchEmulationEnabled', d.touch ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
            await settle();
        } else if ('media' in step) {
            await cdp.send('Emulation.setEmulatedMedia', mediaParams(step.media));
            await settle();
        } else if ('waitFor' in step) {
            r = await timed('wait', () => evaluate(cdp, `window.__rv.waitFor(${JSON.stringify(step.waitFor)})`));
        } else if ('wait' in step) {
            if (step.wait === 'settle') await settle(); else await timed('wait', () => sleep(step.wait));
        } else {
            if ('focus' in step) await keys(keyEvents('Shift')); // a key press first, so the focus that follows counts as keyboard focus (:focus-visible)
            r = await evaluate(cdp, `window.__rv.apply(${JSON.stringify(step)})`);
        }
        if (r.error) {
            record(`step-${i + 1}`, [pageError('scenario-step', `step ${i + 1} ${JSON.stringify(step)}: ${r.error}`, `the step no longer matches the page: update the selector in core/tests/review/scenarios/${sc.name}.js, or fix the element if it lost that part`)], null);
            return;
        }
    }
}

/**
 * The manifests of the shards of one run as the manifest of the whole run (--jobs, #712): shots, not-seen entries, timings, phases and reasons joined, the findings grouped again
 * across all shards, the summary recomputed. `timings` keep the slowest job as `wall` is the caller's to add. Pure.
 */
export function mergeManifests(parts, { strict = false } = {}) {
    const shots = parts.flatMap(p => p.shots ?? []);
    const findings = groupFindings(shots);
    return {
        ...parts[0],
        shard: null,
        reasons: Object.assign({}, ...parts.map(p => p.reasons ?? {})),
        elements: [...new Set(parts.flatMap(p => p.elements ?? []))].sort(),
        scenarios: [...new Set(parts.flatMap(p => p.scenarios ?? []))].sort(),
        shots,
        notSeen: parts.flatMap(p => p.notSeen ?? []),
        timings: Object.assign({}, ...parts.map(p => p.timings ?? {})),
        phases: Object.assign({}, ...parts.map(p => p.phases ?? {})),
        ...(parts.some(p => p.cache) ? { cache: Object.fromEntries(['hits', 'misses', 'corrupt'].map(k => [k, parts.reduce((n, p) => n + (p.cache?.[k] ?? 0), 0)])) } : {}),
        findings,
        summary: summarize(findings, { strict }),
    };
}

/** The arguments of job i of n: the run's own arguments without --jobs and --out, plus its shard and its own output folder. Pure. */
export function jobArgs(argv, i, n, out, weights = null) {
    const rest = [];
    for (let k = 0; k < argv.length; k++) {
        if (argv[k] === '--jobs' || argv[k] === '--out' || argv[k] === '--weights') { k++; continue; }
        rest.push(argv[k]);
    }
    return [...rest, '--shard', `${i}/${n}`, '--out', out, ...(weights ? ['--weights', weights] : [])];
}

// --jobs N: N shards of the same run in N processes (each with its own server, browser and profile), then one manifest. Same disjoint shards CI uses (#741); the screenshots and every
// audit are the same as a serial run, only the elapsed time differs.
async function runJobs(o, argv) {
    const out = path.resolve(root, o.out);
    // The seconds each scenario took last time (the folder's old manifest) balance the shards; none, or a manifest that does not parse, is the every-n-th split.
    const old = path.join(out, 'manifest.json');
    let weights = null;
    if (fs.existsSync(old)) { try { weights = JSON.parse(fs.readFileSync(old, 'utf8')).timings ?? null; } catch (e) { console.warn(`ignoring the previous manifest's timings (${e.message}): shards are split evenly by count`); } }
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    let weightsFile = null;
    if (weights) { weightsFile = path.join(out, '.weights.json'); fs.writeFileSync(weightsFile, JSON.stringify(weights)); }
    const t0 = Date.now();
    const dirs = Array.from({ length: o.jobs }, (_, k) => path.join(out, `.job-${k + 1}`));
    const codes = await Promise.all(dirs.map((dir, k) => new Promise(resolve => {
        const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...jobArgs(argv, k + 1, o.jobs, dir, weightsFile)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
        let buf = '';
        const flush = final => { const lines = buf.split('\n'); buf = final ? '' : lines.pop(); for (const l of lines) if (l.trim()) console.log(`[${k + 1}/${o.jobs}] ${l}`); };
        for (const s of [child.stdout, child.stderr]) s.on('data', d => { buf += d; flush(false); });
        child.on('close', code => { flush(true); resolve(code ?? 2); });
    })));
    if (weightsFile) fs.rmSync(weightsFile, { force: true });
    const parts = [], hashParts = [], unitParts = [];
    for (const dir of dirs) {
        const file = path.join(dir, 'manifest.json');
        if (!fs.existsSync(file)) continue;
        parts.push(JSON.parse(fs.readFileSync(file, 'utf8')));
        for (const [name, list] of [['baseline-part.txt', hashParts], ['baseline.units.txt', unitParts]]) if (fs.existsSync(path.join(dir, name))) list.push(fs.readFileSync(path.join(dir, name), 'utf8'));
        for (const f of fs.readdirSync(dir)) if (f !== 'manifest.json' && f !== 'baseline-part.txt' && f !== 'baseline.units.txt') fs.renameSync(path.join(dir, f), path.join(out, f));
        fs.rmSync(dir, { recursive: true, force: true });
    }
    if (parts.length !== o.jobs) { console.error(`only ${parts.length} of ${o.jobs} jobs wrote a manifest`); return 2; }
    const manifest = mergeManifests(parts, { strict: o.strict });
    try {
        if (hashParts.length) fs.writeFileSync(path.join(out, 'baseline.txt'), mergeParts(hashParts));
        if (unitParts.length) fs.writeFileSync(path.join(out, 'baseline.units.txt'), mergeParts(unitParts, { kind: 'ui-baseline-units' }));
    } catch (e) { console.error(e.message); return 2; }
    manifest.timings.wall = Math.round((Date.now() - t0) / 100) / 10;
    fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log(`${o.jobs} jobs: ${manifest.shots.filter(s => s.file).length} screenshots in ${path.relative(root, out) || out}; ${manifest.summary.errors} error(s), ${manifest.summary.warnings} warning(s); wall time ${manifest.timings.wall} s`);
    return Math.max(...codes);
}

// What a run has to stop when it is interrupted: the browser and the server (set once they are started).
let stopChildren = () => {};

async function main() {
    let o;
    try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); return 2; }
    if (o.jobs > 1) { if (o.shard) { console.error('--jobs makes its own shards: do not combine it with --shard'); return 2; } ensureGenerated(); return runJobs(o, process.argv.slice(2)); }
    ensureGenerated();
    const registry = (await import(pathToFileURL(path.join(root, 'core', 'elements', 'registry.js')).href)).default;
    const known = new Set(Object.keys(registry).map(t => t.slice(3)));
    let all;
    try { all = await loadScenarios(SCENARIO_DIR, known); } catch (e) { console.error(e.message); return 2; }
    const named = Array.isArray(o.scenarios) ? o.scenarios : null;
    let names, why, reasons = null;
    if (o.all) { names = [...known].sort(); why = '--all'; }
    else if (o.elements.length) { names = o.elements; why = '--elements'; const bad = names.filter(n => !known.has(n)); if (bad.length) { console.error(`not elements: ${bad.join(', ')}`); return 2; } }
    else if (named && o.scenariosOnly) { names = []; why = '--scenarios-only'; }
    else {
        let files;
        try { files = changedFiles(o.base); } catch (e) { console.error(e.message); return 2; }
        const mb = git(['merge-base', 'HEAD', o.base]).stdout.trim();
        const show = (ref, f) => { const r = git(['show', `${ref}:${f}`]); return r.status === 0 ? r.stdout : null; };
        const isMeta = f => { const e = elementOfPath(f); return !!e && e.rest === `${e.name}.meta.json`; };
        const ignore = f => isMeta(f) && !metaRenders(show(mb, f), fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f), 'utf8') : null);
        const c = changedFromFiles(files, known, ignore);
        const { usageIndex } = await import(pathToFileURL(path.join(root, 'core', 'tools', 'usage-index.mjs')).href);
        reasons = selectElements(c.names, dependentsFromIndex(usageIndex(root).index), known, c.base && !o.skipBase);
        names = Object.keys(reasons).sort();
        why = c.base && !o.skipBase ? `a base file (tokens, base CSS, layouts) changed versus ${o.base}: every element` : `changed versus ${o.base}, plus the elements that compose them`;
    }
    let scenarios;
    try { scenarios = selectScenarios(all, { names: named, elements: names, every: o.scenarios === 'all' || (o.all && o.scenarios === 'auto') }); } catch (e) { console.error(e.message); return 2; }
    if (o.shard) { names = shardOf(names, o.shard.k, o.shard.n); scenarios = balancedShardOf(scenarios, o.shard.k, o.shard.n, o.weights ? JSON.parse(fs.readFileSync(o.weights, 'utf8')) : null); }
    const examples = o.scenariosOnly ? [] : names;
    const out = path.resolve(root, o.out);
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    // A process ended from outside (a task killed, a window closed) cannot say so on Windows: this marker, removed when the run finishes, tells the next reader the folder is a partial run.
    const incomplete = path.join(out, 'INCOMPLETE.txt');
    fs.writeFileSync(incomplete, `ui-review started ${new Date().toISOString()} and has not finished: the shots here are a partial run (the process was ended from outside).\n`);
    const manifest = { generated: new Date().toISOString(), why, shard: o.shard ? `${o.shard.k}/${o.shard.n}` : null, reasons: reasons ?? Object.fromEntries(names.map(n => [n, why])), elements: examples, scenarios: scenarios.map(s => s.name), viewports: VIEWPORTS, themes: THEMES, shots: [], notSeen: [], timings: {}, phases: {}, summary: null };
    if (!examples.length && !scenarios.length) { console.log(`no element changed versus ${o.base}: nothing to review`); manifest.summary = { errors: 0, warnings: 0, ok: true }; fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2)); fs.rmSync(incomplete, { force: true }); return 0; }

    let chrome;
    try { chrome = findChrome({ env: process.env, platform: process.platform, pathDirs: (process.env.PATH ?? '').split(path.delimiter).filter(Boolean) }); } catch (e) { console.error(e.message); return 2; }
    if (!chrome) { console.error('No Chrome, Chromium or Edge found. Install one, or set PK_CHROME to its path.'); return 2; }

    const profile = makeTempDir('pk-review-');
    const port = o.port || await freePort();
    let server = null, browser = null, cdp = null, code = 2;
    try {
        server = spawn(process.execPath, [path.join(root, 'core', 'tools', 'serve.mjs'), String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
        let serverError = '';
        server.stderr.on('data', d => { serverError += d; });
        await new Promise((resolve, reject) => {
            server.once('exit', c => reject(new Error(`the server exited with ${c}: ${serverError.trim() || 'port in use?'}`)));
            server.stdout.on('data', d => { if (String(d).includes('http://localhost')) resolve(); });
            setTimeout(() => reject(new Error('the server did not start within 10 s')), 10000);
        });
        server.removeAllListeners('exit');
        stopChildren = () => { killTree(browser); killTree(server); };
        const launched = await launchBrowser({ chrome, profile, args: [...chromeArgs({ profile, url: 'about:blank', extra: process.env.PK_CHROME_FLAGS }).slice(0, -1), '--remote-debugging-port=0', 'about:blank'], probe: () => { const f = path.join(profile, 'DevToolsActivePort'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n')[0].trim() : null; } });
        browser = launched.browser;
        const debugPort = launched.value;
        const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
        cdp = await connect(pages.find(p => p.type === 'page').webSocketDebuggerUrl);
        await cdp.send('Page.enable');
        if (examples.length) console.log(`reviewing ${examples.length} element(s) (${why}): ${examples.map(n => `pk-${n}`).join(', ')}`);
        if (scenarios.length) console.log(`scenarios (${scenarios.length}): ${scenarios.map(s => s.name).join(', ')}`);

        const cacheDir = o.cacheDir ?? path.join(root, 'review-cache');
        if (o.cache) { const pruned = pruneCache(cacheDir); if (pruned) console.log(`cache: removed ${pruned} entr${pruned === 1 ? 'y' : 'ies'} unused for ${CACHE_MAX_AGE_DAYS} days`); }
        const cache = o.cache ? createCache({ root, dir: cacheDir, chrome: (await cdp.send('Browser.getVersion')).product, known }) : null;
        const unitsFile = path.join(root, 'core', 'tests', 'review', 'baseline.units.txt');
        let baselineUnits = null, skippedUnits = 0;
        if (o.onlyChanged && fs.existsSync(unitsFile)) { try { baselineUnits = new Set(parsePart(fs.readFileSync(unitsFile, 'utf8'), { kind: 'ui-baseline-units' }).entries.map(e => e[1])); } catch (e) { console.warn(`ignoring baseline.units.txt (${e.message}): no unit is skipped`); } }
        const chromeVersion = chromeMajor((await cdp.send('Browser.getVersion')).product), unitKeys = [];
        const unit = async (u, render) => {
            if (!cache) return render();
            if (baselineUnits?.has(cache.keyFor(u))) { skippedUnits++; return; }
            const s0 = manifest.shots.length;
            await cache.unit(u, { manifest, out }, render);
            for (const s of manifest.shots.slice(s0)) if (s.file) unitKeys.push([shotNameOf(s.file), cache.keyFor(u)]);
        };
        let t0 = Date.now();
        for (const name of examples) for (const vp of VIEWPORTS) for (const theme of THEMES) await unit({ kind: 'example', name, vp, theme }, async () => {
            const tag = `pk-${name}`;
            await openReview(cdp, vp, `http://localhost:${port}/tests/review/?tag=${tag}&theme=${theme}`);
            const state = await waitReady(cdp, o.timeout);
            if (!state) { manifest.notSeen.push({ tag, viewport: vp.name, theme, reason: `the review page did not finish within ${o.timeout} s` }); return; }
            if (state.error) { manifest.notSeen.push({ tag, viewport: vp.name, theme, reason: state.error }); return; }
            for (const [i, ex] of state.examples.entries()) {
                const findings = auditFacts(ex.facts);
                if (state.viewport.width !== vp.width) findings.push(pageError('viewport-width', `the page is ${state.viewport.width}px wide, expected ${vp.width}px: the capture is wrong, not the element`, WIDTH_FIX));
                const file = shotName(tag, i, vp.name, theme);
                // The whole viewport width, so a box that spills past the example's frame shows in the picture and the frame's padding is not cut off.
                const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: ex.rect.y, width: Math.max(vp.width, Math.ceil(ex.rect.x + ex.rect.width)), height: Math.ceil(ex.rect.height), scale: 1 } });
                fs.writeFileSync(path.join(out, file), Buffer.from(shot.data, 'base64'));
                manifest.shots.push({ tag, example: i + 1, title: ex.title, viewport: vp.name, theme, width: vp.width, file, boxes: ex.facts.boxes.length, findings });
            }
            if (!state.examples.length) manifest.notSeen.push({ tag, viewport: vp.name, theme, reason: 'the element has no gallery examples' });
        });
        if (examples.length) manifest.timings.examples = Math.round((Date.now() - t0) / 100) / 10;
        for (const sc of scenarios) {
            t0 = Date.now();
            const phases = {};
            for (const { viewport, theme } of combinations(sc, VIEWPORTS, THEMES)) await unit({ kind: 'scenario', name: sc.name, sc, vp: viewport, theme }, () => playScenario(cdp, { port, sc, vp: viewport, theme, out, manifest, timeout: o.timeout, phases }));
            manifest.timings[sc.name] = Math.round((Date.now() - t0) / 100) / 10;
            manifest.phases[sc.name] = phasesOf(phases, Date.now() - t0);
        }
        const grouped = groupFindings(manifest.shots);
        if (cache) { manifest.cache = cache.stats; console.log(`cache: ${cache.stats.hits} hit(s), ${cache.stats.misses} miss(es), ${cache.stats.corrupt} corrupt`); }
        manifest.findings = grouped;
        manifest.summary = summarize(grouped, { strict: o.strict });
        // The content hashes of the PNGs as they are in the folder now (a shot restored from the cache is hashed from its restored bytes).
        const hashes = [...new Set(manifest.shots.map(s => s.file).filter(Boolean))].map(file => [shotNameOf(file), shotHash(fs.readFileSync(path.join(out, file)))]);
        fs.writeFileSync(path.join(out, 'baseline-part.txt'), formatPart(hashes, { chrome: chromeVersion }));
        if (cache) fs.writeFileSync(path.join(out, 'baseline.units.txt'), formatUnits(unitKeys, chromeVersion));
        if (o.onlyChanged) onlyChanged(out, formatPart(hashes, { chrome: chromeVersion }), skippedUnits);
        fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
        fs.rmSync(incomplete, { force: true });
        for (const f of grouped) { console.log(`${f.severity.toUpperCase()} ${f.tag} #${f.example} ${f.rule}: ${f.message} [${f.seen.join(', ')}]`); console.log(`  FIX: ${f.fix}`); }
        for (const n of manifest.notSeen) console.log(`NOT SEEN ${n.tag} ${n.viewport}/${n.theme}: ${n.reason}`);
        console.log(`time (s): ${Object.entries(manifest.timings).map(([k, v]) => `${k} ${v}`).join(', ')}`);
        for (const [n, p] of Object.entries(manifest.phases)) console.log(`  ${n} by phase (s): ${Object.entries(p).map(([k, v]) => `${k} ${v}`).join(', ')}`);
        if (scenarios.length) console.log(`scenario time by phase (s): ${Object.entries(sumPhases(manifest.phases)).map(([k, v]) => `${k} ${v}`).join(', ')}`);
        console.log(`${manifest.shots.filter(s => s.file).length} screenshots in ${path.relative(root, out) || out}; ${manifest.summary.errors} error(s), ${manifest.summary.warnings} warning(s); manifest.json lists every finding.`);
        code = manifest.summary.ok && !manifest.notSeen.some(n => n.reason !== 'the element has no gallery examples') ? 0 : 1;
    } catch (e) {
        console.error(e.message);
        code = 2;
    } finally {
        try { cdp?.close(); } catch (e) { console.error(`closing the DevTools connection: ${e.message}`); }
        killTree(browser);
        killTree(server);
        if (code < 2) writeRunStamp(root, 'ui-review', code === 0); // which tree this run belongs to (scripts/gate-check.mjs, #1754)
        await sleep(500);
        if (!(await removeDir(profile))) console.error(`Could not delete the temporary profile ${profile}; delete it by hand.`);
    }
    return code;
}

// --only-changed: classify the shots against the committed manifest and delete the PNGs of the unchanged ones (their hash stays in baseline-part.txt). Advisory off Linux.
function onlyChanged(out, partText, skipped) {
    const file = path.join(root, 'core', 'tests', 'review', 'baseline.manifest.txt');
    if (!fs.existsSync(file)) { console.warn('baseline: core/tests/review/baseline.manifest.txt is missing: nothing to compare with'); return; }
    let r;
    try { r = compare(fs.readFileSync(file, 'utf8'), partText); } catch (e) { console.warn(`baseline: ${e.message}`); return; }
    if (process.platform !== 'linux') console.warn('baseline: advisory only: the baseline is rendered on Linux and this machine renders fonts differently');
    for (const line of rows(r)) console.log(`baseline: ${line}`);
    if (skipped) console.log(`baseline: ${skipped} unit(s) skipped, their inputs are those of the baseline`);
    if (r.chromeMismatch) return;
    for (const name of r.same) fs.rmSync(path.join(out, `${name}.png`), { force: true });
}

// A run never ends silently (an exit code of 255 told nothing): a crash, an interruption and an exit before main finished each say what happened and exit with a code of their own.
let finished = false;
function loud() {
    const crash = e => { console.error(`ui-review crashed: ${e?.stack ?? e}`); stopChildren(); process.exit(2); };
    process.on('uncaughtException', crash);
    process.on('unhandledRejection', crash);
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) { try { process.on(sig, () => { console.error(`ui-review interrupted by ${sig}`); stopChildren(); process.exit(130); }); } catch (e) { /* a signal this platform has no name for */ void e; } }
    process.on('exit', code => { if (!finished) console.error(`ui-review stopped with exit code ${code} before it finished (a promise never settled, or the process was ended from outside)`); });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { loud(); const code = await main(); finished = true; process.exit(code); }
