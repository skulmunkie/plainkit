// A mount sweep of every tool module in dist (#682): each is mounted with its default options (and the options that change what runs: a theme, no network, blocked
// storage, the preview on) and must neither throw, reject or raise an uncaught error, nor log an error of its own. It exists because a mechanical edit once made one module throw on
// its default mount while every other case (which mounted it with the preview off) stayed green. Same shape as cases.js.
import { getLogBuffer } from '../../js/log.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
// The shipped unit when it has the module (dist/modules), else the source (the audit dashboard and the field group are not in the modules unit).
const load = async name => { try { return await import(new URL(`../../dist/modules/${name}/${name}.js`, import.meta.url).href); } catch (e) { return import(new URL(`../../modules/${name}/${name}.js`, import.meta.url).href); } };

// What each module needs to mount at all (the options a caller must give), and the variants that change what runs.
const MODULES = [
    { name: 'audit-dashboard', fn: 'mountAuditDashboard', base: {} },
    { name: 'code-explorer', fn: 'mountCodeExplorer', base: { snapshot: { version: 1, files: [{ path: 'a.js', text: 'const a = 1;\n', size: 13 }] } } },
    { name: 'console', fn: 'mountConsole', base: {} },
    { name: 'devtools', fn: 'mountDevTools', base: { mode: 'inline' } },
    { name: 'field-group', fn: 'mountFieldGroup', base: { fields: [{ key: 'name', label: 'Name', kind: 'text' }], data: { name: 'a' } } },
    { name: 'layout-builder', fn: 'mountLayoutBuilder', base: {} },
    { name: 'log-settings', fn: 'mountLogSettings', base: {} },
    { name: 'logs', fn: 'mountLogs', base: {} },
    { name: 'performance', fn: 'mountPerformance', base: { autostart: false } },
    { name: 'quality', fn: 'mountQuality', base: {} },
    { name: 'scorecard', fn: 'mountScorecard', base: { sections: ['ranked'], targets: [{ name: 'Card', html: '<p>Fine</p>' }], themes: ['dark'], widths: [375] } },
    { name: 'theme-editor', fn: 'mountThemeEditor', base: {} },
    { name: 'tool-dock', fn: 'mountToolDock', base: { label: 'Tools', launcherLabel: 'Open tools', tabs: [] } },
];
const VARIANTS = {
    defaults: { opts: {}, errorsAllowed: false },
    themed: { opts: { theme: 'dark', height: '20rem' }, errorsAllowed: false },
    'every button pressed': { opts: {}, errorsAllowed: false, press: true },
    'no network': { opts: {}, errorsAllowed: true, offline: true },
    'storage blocked': { opts: {}, errorsAllowed: true, blocked: true },
};

async function sweep(t, mod, name, v) {
    const host = t.stage(''), problems = [];
    // A ResizeObserver loop notice is the browser's own benign warning (a layout settled in two frames), not an error of the module.
    const onError = e => /ResizeObserver loop/.test(e.message ?? '') || problems.push(`uncaught: ${e.message ?? e.reason?.message ?? e.reason}`);
    window.addEventListener('error', onError); window.addEventListener('unhandledrejection', onError);
    const realFetch = window.fetch, realGet = Storage.prototype.getItem, realSet = Storage.prototype.setItem;
    const logged = getLogBuffer().length;
    if (v.offline) window.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
    if (v.blocked) { Storage.prototype.getItem = () => { throw new Error('blocked'); }; Storage.prototype.setItem = () => { throw new Error('blocked'); }; }
    let handle;
    try {
        const m = await load(mod.name);
        handle = await m[mod.fn](host, { ...mod.base, ...v.opts });
        await wait(700);
        // Press every enabled button once (not the ones that open a file picker or leave the page): each handler a module wires runs at least once.
        if (v.press) { for (const b of [...host.querySelectorAll('pk-button, button')]) { if (!b.hasAttribute('disabled') && !/import|export|copy|download|open in/i.test(b.textContent)) b.click(); await wait(30); } await wait(400); }
    } catch (e) { if (!(v.offline && /fetch/i.test(e.message))) problems.push(`threw: ${e.message}`); } // with no network a module that needs a file may refuse to mount: that is a rejection, not a crash
    finally {
        window.fetch = realFetch; Storage.prototype.getItem = realGet; Storage.prototype.setItem = realSet;
        window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onError);
    }
    if (!v.errorsAllowed) for (const e of getLogBuffer().slice(logged)) if (e.level === 'error') problems.push(`logged error ${e.scope}: ${e.message}`);
    try { handle?.destroy?.(); } catch (e) { problems.push(`destroy threw: ${e.message}`); }
    t.eq(problems.join(' | '), '', `${mod.name} (${name})`);
}

export const moduleMountCases = MODULES.map(mod => [`module mount sweep: ${mod.name} mounts and tears down with its defaults, a theme, no network and blocked storage without a thrown or logged error`, async t => {
    for (const [name, v] of Object.entries(VARIANTS)) await sweep(t, mod, name, v);
}]);

// Zero-gap (#1161): the scorecard's section hosts and the theme editor's token rows are stacks of blocks; none may touch the next with no gap (the quality probe's rule),
// at a phone and a desktop width.
const gapsOf = async (t, mod, fn, opts, width) => {
    const { spacingMeasures, DEFAULTS } = await import('../../js/quality.js');
    const host = t.stage(''); host.style.inlineSize = `${width}px`;
    const m = await load(mod); const handle = await m[fn](host, opts); await wait(900);
    const found = spacingMeasures(host, window, DEFAULTS).filter(s => s.kind === 'zero-gap').map(s => s.selector);
    handle?.destroy?.();
    return [...new Set(found)].map(s => `${s} x${found.filter(f => f === s).length}`).join(' | ');
};
export const zeroGapCases = [375, 1280].flatMap(w => [
    [`zero gap: the scorecard sections have no touching sibling blocks at ${w}px`, async t => {
        const sections = ['size', 'api', 'tiers', 'sweep', 'security', 'history'];
        t.eq(await gapsOf(t, 'scorecard', 'mountScorecard', { sections, historyKey: 'zg', targets: [{ name: 'Card', html: '<p>Fine</p>' }] }, w), '', 'zero-gap findings');
    }],
    [`zero gap: the theme editor token rows have no touching sibling blocks at ${w}px`, async t => {
        t.eq(await gapsOf(t, 'theme-editor', 'mountThemeEditor', { storageKey: false }, w), '', 'zero-gap findings');
    }],
]);

// #1509: the full suite never reported because adding a pk-markdown-editor in the layout builder froze the page (a microtask loop that re-armed on a defined but not upgraded
// pk-button) whenever an earlier case had already defined the elements. This defines them first and then presses the palette's Markdown editor button, so the order no longer matters.
export const markdownInBuilderCases = [
    ['layout builder: adding a markdown editor from the palette settles when its parts are already defined (no microtask loop, #1509)', async t => {
        const pre = await t.mount('<pk-markdown-editor label="Body"></pk-markdown-editor>'); t.ok(pre, 'the elements are defined first');
        const host = t.stage('');
        const m = await load('layout-builder'); const handle = await m.mountLayoutBuilder(host, {}); await wait(300);
        const button = [...host.querySelectorAll('pk-button[data-tag="pk-markdown-editor"]')][0]; t.ok(button, 'the palette lists the Markdown editor');
        const before = performance.now(); button.click();
        await new Promise(r => setTimeout(r, 0)); await t.settle(); await wait(300);
        t.ok(performance.now() - before < 5000, 'the page stayed responsive after adding it');
        t.ok(host.querySelector('pk-markdown-editor'), 'it was added to the canvas');
        handle?.destroy?.();
    }],
];

// #2328: Examples > Load example opens a picker of the SDK's own examples; choosing a layout example fills the structure tree and the canvas.
export const examplesInBuilderCases = [
    ['layout builder: Examples > Load example lists the kinds and loading a layout example populates the tree and canvas (#2328)', async t => {
        const host = t.stage('');
        const m = await load('layout-builder'); const handle = await m.mountLayoutBuilder(host, {}); await wait(300);
        t.ok(!host.querySelector('pk-tree pk-tree-item'), 'the page starts empty');
        const item = host.querySelector('pk-menu-item[data-action="examples"]'); t.ok(item, 'the Examples menu has Load example');
        await t.settle(); item.click();
        let dialog = null; for (let i = 0; i < 40 && !dialog; i++) { await wait(100); dialog = host.querySelector('pk-dialog[data-role="examples"]'); }
        t.ok(dialog, 'the picker opened'); if (!dialog) return;
        const kind = dialog.querySelector('[data-role="example-kind"]'), pick = dialog.querySelector('[data-role="example-item"]');
        t.ok([...kind.querySelectorAll('option')].length === 5, 'five kinds are listed');
        kind.value = 'layout'; kind.dispatchEvent(new CustomEvent('pk-value-change', { bubbles: true })); await wait(50);
        t.ok(pick.querySelectorAll('option').length > 0, 'the layout kind lists examples');
        await t.settle(); await wait(300); const box = kind.getBoundingClientRect(); t.ok(box.width > 0 && box.left >= 0 && box.right <= innerWidth + 1, 'the picker fits the viewport');
        dialog.querySelector('[data-role="example-load"]').click();
        for (let i = 0; i < 40 && dialog.isConnected; i++) await wait(100);
        await t.settle(); await wait(300);
        t.ok(!dialog.isConnected, 'the picker closed after loading');
        t.ok(host.querySelectorAll('pk-tree-item').length > 0, 'the structure tree has rows');
        t.ok(handle.getModel().nodes.length > 0, 'the model holds the loaded example');
        handle?.destroy?.();
    }],
];
