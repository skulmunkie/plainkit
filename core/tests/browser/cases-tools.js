// Browser cases for the tool modules shipped in dist (mountCodeExplorer, mountScorecard, mountThemeEditor, mountLayoutBuilder). Same shape as cases.js.
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what) => { for (let i = 0; i < 150; i++) { const v = fn(); if (v) return v; await wait(100); } throw new Error(`timed out waiting for ${what}`); };
const switchDockTab = async (dock, value, ready, what) => {
    const tab = await until(() => {
        const el = dock.shadowRoot?.querySelector(`pk-tab[value="${value}"]`);
        return el?.shadowRoot ? el : null;
    }, `the ${value} tab to upgrade`);
    // A click that lands while the dock is still handing its tabs over (first layout, a 375px frame) is lost, and nothing re-sends it: click again until the panel shows (selecting the active tab is a no-op).
    for (let i = 0; i < 150; i++) { const v = ready(); if (v) return v; if (i % 10 === 0) tab.click(); await wait(100); }
    throw new Error(`timed out waiting for ${what}`);
};
const dist = name => import(new URL(`../../dist/modules/${name}/${name}.js`, import.meta.url).href);

// A store-only zip read back: Map of name -> text (or bytes with raw), from the central directory.
function unzip(bytes, raw = false) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = bytes.length - 22; while (v.getUint32(end, true) !== 0x06054b50) end--;
    const out = new Map(); let at = v.getUint32(end + 16, true);
    for (let i = 0, n = v.getUint16(end + 10, true); i < n; i++) {
        const size = v.getUint32(at + 24, true), len = v.getUint16(at + 28, true), off = v.getUint32(at + 42, true);
        const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + len)); at += 46 + len;
        const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
        out.set(name, raw ? bytes.slice(start, start + size) : new TextDecoder().decode(bytes.subarray(start, start + size)));
    }
    return out;
}

const SNAPSHOT = { version: 1, files: [
    { path: 'src/app.js', language: 'js', content: 'export function run() {\n  return 42;\n}\n', symbols: [{ kind: 'function', name: 'run', line: 1, depth: 0 }] },
    { path: 'README.md', language: 'md', content: '# Title\nsome text\n' },
] };

export const toolCases = [
    ['code explorer module: mounts a snapshot object, opens the requested file and runs the search', async t => {
        const { mountCodeExplorer } = await dist('code-explorer');
        const host = t.stage('');
        const handle = await mountCodeExplorer(host, { snapshot: SNAPSHOT, file: 'src/app.js', line: 2, search: 'return', theme: 'light', height: '20rem' });
        const el = handle.element;
        t.eq(el.getAttribute('data-theme'), 'light');
        const hl = () => el.querySelector('pk-code-view')?.shadowRoot?.querySelector('.row.hl');
        await until(hl, 'the opened file');
        t.eq(hl().querySelector('.code').textContent.trim(), 'return 42;', 'the requested line is focused');
        const hits = () => el.querySelectorAll('pk-list-group > button[data-path]');
        await until(() => hits().length, 'the search results');
        t.eq(hits().length, 1);
        await handle.search('nothing-matches-this'); await t.settle();
        t.ok(/No matches/.test(el.textContent));
        handle.destroy(); t.ok(!host.contains(el));
    }],

    ['code explorer module: scoped search narrows the results by folder, file type and test files (issue 121)', async t => {
        const { mountCodeExplorer } = await dist('code-explorer');
        const host = t.stage('');
        const snap = { version: 1, files: [
            { path: 'src/a.cs', language: 'cs', content: `needle
` },
            { path: 'src/a.test.cs', language: 'cs', content: `needle
` },
            { path: 'src/b.js', language: 'js', content: `needle
` },
            { path: 'docs/c.md', language: 'md', content: `needle
` },
        ] };
        const handle = await mountCodeExplorer(host, { snapshot: snap, search: 'needle', height: '24rem' });
        const el = handle.element;
        const paths = () => [...el.querySelectorAll('pk-list-group > button[data-path]')].map(b => b.dataset.path).sort();
        await until(() => paths().length === 4, 'all four hits');
        const folder = el.querySelector('[data-ce-folder]');
        folder.value = 'src'; folder.dispatchEvent(new Event('input', { bubbles: true })); await t.settle();
        t.eq(paths().join(), 'src/a.cs,src/a.test.cs,src/b.js', 'folder src');
        el.querySelector('[data-ce-ext]').dispatchEvent(new CustomEvent('pk-value-change', { detail: { value: 'cs' } })); await t.settle();
        t.eq(paths().join(), 'src/a.cs,src/a.test.cs', 'type cs');
        el.querySelector('[data-ce-skip-tests]').dispatchEvent(new CustomEvent('pk-change', { detail: { checked: true } })); await t.settle();
        t.eq(paths().join(), 'src/a.cs', 'test files skipped');
        folder.value = 'docs'; folder.dispatchEvent(new Event('input', { bubbles: true })); await t.settle();
        t.ok(/No matches in this scope/.test(el.textContent), 'an empty scope says so');
        handle.destroy();
    }],

    ['code explorer module: go to definition opens a single declaration, a Razor component by file name, and lists candidates when ambiguous (issue 121)', async t => {
        const { mountCodeExplorer } = await dist('code-explorer');
        const host = t.stage('');
        const snap = { version: 1, files: [
            { path: 'src/Use.razor', language: 'razor', content: `<Card />
var a = Build();
Dup();
` },
            { path: 'src/Card.razor', language: 'razor', content: `<p>card</p>
` },
            { path: 'src/A.cs', language: 'cs', content: `class A
{
    public void Build() { }
    public void Dup() { }
}
`, symbols: [{ kind: 'method', name: 'Build', line: 3, depth: 1 }, { kind: 'method', name: 'Dup', line: 4, depth: 1 }] },
            { path: 'src/B.cs', language: 'cs', content: `class B
{
    public void Dup() { }
}
`, symbols: [{ kind: 'method', name: 'Dup', line: 3, depth: 1 }] },
        ] };
        const handle = await mountCodeExplorer(host, { snapshot: snap, file: 'src/Use.razor', theme: 'light', height: '20rem' });
        const el = handle.element;
        const view = () => el.querySelector('[data-ce-pane] > pk-code-view');
        await until(view, 'the viewer');
        const pick = async (line, column) => {
            view().dispatchEvent(new CustomEvent('pk-line-click', { detail: { line, column } }));
            await until(() => el.querySelector('[data-ce-definition]'), 'the definition button');
            el.querySelector('[data-ce-definition]').click(); await t.settle();
        };
        const titleOf = () => view().shadowRoot.querySelector('.title')?.textContent;
        await pick(1, 2);
        await until(() => titleOf() === 'src/Card.razor', 'the component file');
        t.ok(true, 'a component tag opens Foo.razor');
        await handle.openFile('src/Use.razor'); await t.settle();
        await pick(2, 12);
        await until(() => titleOf() === 'src/A.cs', 'the method declaration');
        await handle.openFile('src/Use.razor'); await t.settle();
        await pick(3, 2);
        const rows = () => el.querySelectorAll('[data-ce-inspector-body] button[data-path]');
        await until(() => rows().length === 2, 'two candidates');
        t.eq(titleOf(), 'src/Use.razor', 'an ambiguous name opens nothing');
        t.ok(/Definitions of Dup/.test(el.querySelector('[data-ce-inspector-title]').textContent));
        handle.destroy();
    }],

    ['code explorer module: Back and Forward return to earlier opened locations, with Alt+Left / Alt+Right (issue 121)', async t => {
        const { mountCodeExplorer } = await dist('code-explorer');
        const host = t.stage('');
        const snap = { version: 1, files: [
            { path: 'a.js', language: 'js', content: `one
two
three
` },
            { path: 'b.js', language: 'js', content: `x
y
` },
        ] };
        const handle = await mountCodeExplorer(host, { snapshot: snap, file: 'a.js', height: '20rem' });
        const el = handle.element;
        const view = () => el.querySelector('[data-ce-pane] > pk-code-view');
        const titleOf = () => view().shadowRoot.querySelector('.title')?.textContent;
        const back = el.querySelector('[data-ce-back]'), fwd = el.querySelector('[data-ce-forward]');
        await until(view, 'the viewer');
        t.ok(back.hasAttribute('disabled') && fwd.hasAttribute('disabled'), 'both start disabled');
        await handle.openFile('b.js', { line: 2 });
        await until(() => titleOf() === 'b.js', 'b.js');
        t.ok(!back.hasAttribute('disabled') && fwd.hasAttribute('disabled'), 'back enabled after a second location');
        t.eq(back.getAttribute('label'), 'Back', 'icon-only button keeps an aria name');
        back.click();
        await until(() => titleOf() === 'a.js', 'back to a.js');
        t.ok(back.hasAttribute('disabled') && !fwd.hasAttribute('disabled'), 'forward enabled at the start');
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }));
        await until(() => titleOf() === 'b.js', 'Alt+Right goes forward');
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true }));
        await until(() => titleOf() === 'a.js', 'Alt+Left goes back');
        await handle.openFile('a.js', { line: 3 });
        await t.settle();
        t.ok(fwd.hasAttribute('disabled'), 'a new location drops the forward entries');
        handle.destroy();
    }],

    ['code explorer module: the viewer is one pk-code-view with its own header (path, language, line count, copy, actions) that fills the pane (issue 1523, no hand-built header)', async t => {
        const { mountCodeExplorer } = await dist('code-explorer');
        const host = t.stage('');
        const handle = await mountCodeExplorer(host, { snapshot: SNAPSHOT, file: 'src/app.js', theme: 'light', height: '20rem' });
        const el = handle.element;
        const view = () => el.querySelector('[data-ce-pane] > pk-code-view');
        await until(view, 'the viewer');
        const pane = el.querySelector('[data-ce-pane]'), sr = view().shadowRoot;
        await until(() => sr.querySelector('.count')?.textContent, 'the header');
        t.ok(!el.querySelector('[data-ce-pane] > pk-stack, [class*="cv"]'), 'no hand-built header, no cv-* classes');
        t.eq(sr.querySelector('.title').textContent, 'src/app.js');
        t.eq(sr.querySelector('.language').textContent, 'js');
        t.eq(sr.querySelector('.count').textContent, '4 lines');
        t.ok(!sr.querySelector('[part=copy]').hidden, 'the copy button is shown');
        const h = sr.querySelector('.header').getBoundingClientRect(), v = view().getBoundingClientRect(), p = pane.getBoundingClientRect();
        t.ok(h.height > 0 && h.bottom <= v.bottom, 'the header is drawn inside the view');
        t.ok(v.height > p.height * 0.9, 'the view fills the pane, not a collapsed strip');
        t.ok(v.bottom <= p.bottom + 1, 'the view stays inside the pane');
        t.ok(sr.querySelector('[part=body]').getBoundingClientRect().top >= h.bottom - 1, 'the listing sits under the header');
        handle.destroy();
    }],

    ['code explorer module: LazyProvider (issue 196) fetches real files same-origin, not an object snapshot -- a real fetch(), unlike the SNAPSHOT case above, which never calls it', async t => {
        const { LazyProvider } = await import(new URL('../../dist/modules/code-explorer/providers.js', import.meta.url).href);
        // This test file (tests/browser/) sits two folders below core/, the same distance site/modules/files.js is: '../../' reaches
        // core/ from either, so real source files are fetchable the same same-origin way the live Files page reaches them.
        const raw = new URL('../../', import.meta.url);
        const p = new LazyProvider([{ path: 'plainkit.css', language: 'css', lines: 1 }], raw);
        const file = await p.readFile('plainkit.css'); // a detached/rebound fetch call throws "Illegal invocation" in a real browser; a fake fetch in a node test cannot catch that
        t.ok(file.lines.length > 0, 'a real file was fetched and split into lines');
        const { mountCodeExplorer } = await dist('code-explorer');
        const host = t.stage('');
        const handle = await mountCodeExplorer(host, { provider: p, file: 'plainkit.css', height: '20rem' });
        const rows = () => handle.element.querySelector('pk-code-view')?.shadowRoot?.querySelectorAll('.row') ?? [];
        await until(() => rows().length, 'the opened file');
        t.ok(rows().length > 1, 'openFile through the element also fetched real content, not an error page');
        handle.destroy();
    }],

    ['code explorer module: the reports work over a lazy provider, read one file at a time through an injected reader, and one unreadable file does not sink them (the reports could not be computed)', async t => {
        const { LazyProvider } = await import(new URL('../../dist/modules/code-explorer/providers.js', import.meta.url).href);
        const { mountCodeExplorer } = await dist('code-explorer');
        const body = n => Array.from({ length: n }, (_, i) => `line ${i}`).join('\n');
        const texts = { 'src/big.js': `function big() {\n${body(30)}\n}\n`, 'src/small.js': 'function small() {\n  return 1;\n}\n', 'notes/100%.md': body(5), 'src/a#b.js': body(8) };
        // Like the Blazor bridge: the url is 'pk-source/<encoded path>', decoded, then answered from memory; 'src/gone.js' is a 404.
        const reads = [];
        const reader = async url => {
            const path = decodeURIComponent(url.slice('pk-source/'.length)); reads.push(path);
            return path in texts ? { ok: true, status: 200, text: async () => texts[path] } : { ok: false, status: 404, text: async () => '' };
        };
        const files = [...Object.keys(texts), 'src/gone.js'].map(path => ({ path, language: 'js', lines: 1 }));
        const host = t.stage('');
        const handle = await mountCodeExplorer(host, { provider: new LazyProvider(files, 'pk-source', { fetch: reader }), height: '30rem' });
        const el = handle.element;
        await until(() => el.querySelector('[data-ce-tree] pk-tree-item'), 'the file tree');
        el.querySelector('[data-ce-reports]').click();
        await until(() => el.querySelector('[data-kind="files"]'), 'the reports picker');
        el.querySelector('[data-kind="files"]').click();
        await until(() => el.querySelector('pk-list-group > button[data-path]'), 'the largest files list');
        const rows = () => [...el.querySelectorAll('pk-list-group > button[data-path]')].map(b => b.dataset.path);
        t.eq(rows().join(), 'src/big.js,src/a#b.js,notes/100%.md,src/small.js', 'the largest files, from the files that could be read');
        t.ok(/src\/gone\.js/.test(el.querySelector('[data-ce-tree]').textContent), 'the report says which file could not be read');
        t.eq(reads.filter(p => p === 'src/big.js').length, 1, 'each file is read once');
        handle.destroy();
    }],

    ['code explorer module: the Reports landing view is the statistics (totals, by folder, by language, largest files, most referenced types) and a row opens its file', async t => {
        const { mountCodeExplorer } = await dist('code-explorer');
        const text = (...lines) => lines.join(String.fromCharCode(10));
        const snapshot = { version: 1, files: [
            { path: 'src/App.cs', language: 'cs', content: text('public class App', '{', '}') },
            { path: 'src/Use.cs', language: 'cs', content: text('public class Use', '{', '    App a; App b;', '}') },
            { path: 'docs/guide.md', language: 'md', content: text('# Guide', 'text') },
        ] };
        const host = t.stage('');
        const handle = await mountCodeExplorer(host, { snapshot, height: '36rem' });
        const el = handle.element;
        await until(() => el.querySelector('[data-ce-tree] pk-tree-item'), 'the file tree');
        el.querySelector('[data-ce-reports]').click();
        await until(() => el.querySelector('[data-ce-stats-total]'), 'the statistics view');
        const total = el.querySelector('[data-ce-stats-total]').textContent;
        t.ok(total.includes('3 files, 9 lines'), `totals: ${total}`);
        const rowsOf = label => JSON.parse(el.querySelector(`pk-table[label="${label}"]`).getAttribute('rows'));
        t.eq(rowsOf('By folder').map(r => `${r.name}:${r.lines}`).join(), 'src:7,docs:2', 'lines by folder');
        t.eq(rowsOf('By language').map(r => r.name).join(), 'cs,md', 'by extension');
        t.eq(rowsOf('Most referenced types').map(r => `${r.name}:${r.refs}`).join(), 'App:2', 'the most referenced type');
        const pane = el.querySelector('[data-ce-pane]').getBoundingClientRect();
        for (const label of ['By folder', 'By language', 'Largest files', 'Most referenced types']) {
            const tb = el.querySelector(`pk-table[label="${label}"]`).getBoundingClientRect();
            t.ok(tb.left >= pane.left - 1 && tb.right <= pane.right + 1 && tb.width > 150, `${label} sits inside the main pane (${Math.round(tb.left)}-${Math.round(tb.right)} in ${Math.round(pane.left)}-${Math.round(pane.right)})`);
        }
        const table = el.querySelector('pk-table[label="Largest files"]');
        const row = () => table.querySelector('tr[data-pk-context]') || table.shadowRoot?.querySelector('tr[data-pk-context]');
        await until(row, 'the largest files rows');
        row().click();
        await until(() => el.querySelector('pk-tab[value="src/Use.cs"]'), 'the clicked file (the largest) opens in a tab');
        handle.destroy();
    }],

    ['scorecard module: renders each target at every theme and width, scores the bad one lower, ranks worst first and honours the checks filter', async t => {
        const { mountScorecard } = await dist('scorecard');
        const host = t.stage('');
        const targets = [{ name: 'Good', html: '<div class="card"><p>Fine</p></div>' }, { name: 'Bad', html: '<button></button><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">' }];
        const card = await mountScorecard(host, { targets, themes: ['dark'], widths: [375, 1024], theme: 'light' });
        t.eq(card.results().length, 0, 'nothing runs until asked');
        host.querySelector('[data-sc-run]').click();
        await until(() => host.querySelector('pk-table[label="Target ranking"]'), 'the ranked table');
        const rows = JSON.parse(host.querySelector('pk-table[label="Target ranking"]').getAttribute('rows')).map(r => r.name);
        t.eq(rows.join(), 'Bad,Good', 'worst first');
        const [bad, good] = card.results().sort((a, b) => a.score - b.score);
        t.ok(bad.score < 100 && good.score === 100, 'the unnamed button and the image without alt cost points');
        t.ok(bad.findings.some(f => f.check === 'unnamed-input') && bad.findings.some(f => f.check === 'image-alt'));
        t.eq(host.querySelectorAll('[data-sc-frames] iframe').length, 0, 'the measuring frames are removed');
        const only = await (await mountScorecard(t.stage(''), { targets, themes: ['dark'], widths: [375], checks: ['image-alt'] })).run();
        t.eq(only.find(i => i.name === 'Bad').findings.map(f => f.check).join(), 'image-alt', 'only the requested check remains');
        card.destroy();
    }],
    ['scorecard module: aborting the signal mid-run destroys the card and stops opening frames (#358)', async t => {
        const { mountScorecard } = await dist('scorecard');
        const host = t.stage(''), ac = new AbortController();
        const targets = Array.from({ length: 8 }, (_, i) => ({ name: `T${i}`, html: '<p>Fine</p>' }));
        const card = await mountScorecard(host, { targets, themes: ['dark'], widths: [375, 1024], concurrency: 1, signal: ac.signal });
        const running = card.run();
        ac.abort();
        await running;
        t.eq(host.querySelector('[data-sc-run]'), null, 'the card is removed');
        t.eq(host.querySelectorAll('iframe').length, 0, 'no measuring frame is left');
        t.eq(card.report(), null, 'a cancelled run reports nothing');
    }],
    ['scorecard module: an icon-only pk-button with no accessible name is an unnamed-input failure; one named by its text or its label is not, and none is under 44px on a phone', async t => {
        const { mountScorecard } = await dist('scorecard');
        const { sampleDoc } = await import('../../site/gallery/frame.js'); // a frame that loads the elements, so the buttons are drawn (and measurable)
        const targets = [
            { name: 'Nameless', srcdoc: () => sampleDoc('<pk-button icon icon-name="plus"></pk-button>') },
            { name: 'Named', srcdoc: () => sampleDoc('<pk-button icon icon-name="plus">Add item</pk-button> <pk-button icon icon-name="search" label="Search"></pk-button> <pk-button icon href="#a"><pk-icon name="chevron-left"></pk-icon>Back to Orders</pk-button>') },
        ];
        const results = await (await mountScorecard(t.stage(''), { targets, themes: ['dark'], widths: [375], settleMs: 1500, checks: ['unnamed-input', 'touch-target'] })).run();
        t.eq(results.find(i => i.name === 'Nameless').findings.map(f => f.check).join(), 'unnamed-input', 'no name is a failure');
        t.eq(results.find(i => i.name === 'Named').findings.length, 0, 'named icon buttons pass, and their 44px target is met');
    }],
    ['scorecard module: the tiers section draws one row per tier and one per rule, with the numbers of the built report', async t => {
        const { mountScorecard } = await dist('scorecard');
        const report = await (await fetch(new URL('../../site/scorecard/tiers.current.json', import.meta.url))).json();
        const host = t.stage('');
        const card = await mountScorecard(host, { sections: ['tiers'], data: { tiers: new URL('../../site/scorecard/tiers.current.json', import.meta.url).href } });
        await card.ready; await t.load(host); await t.settle();
        const tables = [...host.querySelectorAll('pk-table')];
        t.eq(tables.length, report.modules ? 3 : 2, 'the tier table, the module table (when the build had the module baseline) and the rule table');
        const rows = table => JSON.parse(table.getAttribute('rows'));
        const [byTier, ...rest] = tables.map(rows), byRule = rest.at(-1), byModule = report.modules ? rest[0] : null;
        t.eq(byTier.map(r => r.tier.toLowerCase()).join(), report.tiers.join(), 'one row per tier');
        t.eq(byTier.map(r => r.elements).join(), report.tiers.map(x => report.counts[x]).join(), 'element counts match the report');
        t.eq(byTier.reduce((n, r) => n + r.elements, 0), report.total, 'the counts sum to the element count');
        t.eq(byRule.map(r => r.rule).join(), report.rules.join(), 'one row per rule');
        t.eq(byRule.reduce((n, r) => n + r.total, 0), report.debtTotal, 'the debt per rule sums to the baseline total');
        if (byModule) { t.eq(byModule.map(r => r.rule).join(), Object.keys(report.modules.rules).join(), 'one row per module rule'); t.eq(byModule.reduce((n, r) => n + r.count, 0), report.modules.total, 'the module rows sum to the module baseline'); }
        t.ok(tables.every(x => x.getBoundingClientRect().width > 0 && x.getBoundingClientRect().height > 0), 'both tables are drawn');
        card.destroy();
    }],
    ['theme editor module: with its preview on it mounts (a regression: the preview frame handler was used before it was defined) and the preview frame holds the sample the module writes', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert>')); // the editor's elements load on demand: define them first, so the case also passes on its own (--elements)
        const { mountThemeEditor } = await dist('theme-editor');
        const host = t.stage('');
        const editor = await mountThemeEditor(host, { target: host });
        const frame = host.querySelector('iframe[title="Theme preview"]');
        t.ok(frame, 'the preview frame is drawn');
        await until(() => frame.contentDocument?.querySelector('pk-card'), 'the sample in the preview frame');
        t.ok(frame.contentDocument.querySelector('pk-table[columns]') && !frame.contentDocument.querySelector('[class]:not(html):not(body)'), 'the sample table is data-driven and the sample has no class attributes');
        editor.destroy();
    }],

    ['theme editor module: the export gate lists failing pairs first and needs "Export anyway" (Go back copies nothing, a passing theme is not asked, gate:false skips it), and the contrast tab declares forced colors', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-dialog></pk-dialog><pk-alert></pk-alert>'));
        const { mountThemeEditor } = await dist('theme-editor');
        const copied = [];
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { copied.push(text); } }, configurable: true });
        const failing = { shared: { '--color-text': '#101010' }, dark: {}, light: {} };
        const mount = async options => { const host = t.stage(''); const editor = await mountThemeEditor(host, { preview: false, savedKey: false, target: host, ...options }); return { host, editor }; };
        const press = (host, label) => [...host.querySelectorAll('pk-button')].find(b => b.textContent === label).click();
        const answer = async (host, value) => { await until(() => host.querySelector('pk-dialog[open]'), 'the confirm'); [...host.querySelectorAll('pk-dialog pk-button')].find(b => b.dataset.result === value).click(); };

        const ok = await mount({});
        t.ok(ok.host.querySelector('[data-forced-colors]'), 'the contrast tab declares forced colors');
        t.eq(ok.host.querySelector('[data-export-gate]').children.length, 0, 'a passing theme lists nothing');
        press(ok.host, 'Copy CSS'); await until(() => copied.length === 1, 'a passing theme copies at once');
        t.ok(!ok.host.querySelector('pk-dialog'), 'a passing theme is not asked');
        ok.editor.destroy();

        const bad = await mount({ initial: failing });
        t.ok(bad.host.querySelector('[data-export-gate] pk-alert')?.textContent.includes('--color-text'), 'the failing pairs are listed on the export tab');
        press(bad.host, 'Copy CSS'); await answer(bad.host, '');
        await new Promise(r => setTimeout(r, 100));
        t.eq(copied.length, 1, 'Go back copies nothing');
        press(bad.host, 'Copy CSS'); await answer(bad.host, 'ok');
        await until(() => copied.length === 2, 'Export anyway copies');
        bad.editor.destroy();

        const off = await mount({ initial: failing, gate: false });
        t.eq(off.host.querySelector('[data-export-gate]').children.length, 0, 'gate:false lists nothing');
        press(off.host, 'Copy CSS'); await until(() => copied.length === 3, 'gate:false copies at once');
        t.ok(!off.host.querySelector('pk-dialog'), 'gate:false asks nothing');
        off.editor.destroy();
    }],
    ['theme editor module: "Audit gallery pages" measures the rendered text on demand only, lists a known failing edit with the tokens behind it, and the jump shows the token', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-alert></pk-alert><pk-badge></pk-badge><pk-tab></pk-tab><pk-tab-panel></pk-tab-panel>'));
        const { mountThemeEditor } = await dist('theme-editor');
        const host = t.stage('');
        // body text #101010 on the dark surface is a known failing edit (about 1.1:1)
        const editor = await mountThemeEditor(host, { preview: false, savedKey: false, gate: false, target: host, auditSettleMs: 300, initial: { shared: {}, dark: { '--color-text': '#101010' }, light: {} } });
        await customElements.whenDefined('pk-tab');
        host.querySelector('pk-tab[value=contrast]').click();
        const button = await until(() => host.querySelector('[data-audit=run]'), 'the audit button');
        await new Promise(r => setTimeout(r, 400));
        const results = host.querySelector('[data-audit=results]');
        t.eq(results.children.length, 0, 'nothing is measured until the button is pressed');
        t.eq(document.querySelectorAll('iframe.te-audit-frame').length, 0, 'no audit frame is open while idle');
        button.click();
        const row = await until(() => host.querySelector('[data-audit-row*="dark"][data-audit-row*="rgb(16, 16, 16)"]'), 'a failing dark row').catch(error => { throw new Error(`${error.message} (the results say: ${results.textContent})`); });
        const ratio = parseFloat(row.querySelector('pk-badge').textContent);
        t.ok(ratio > 0 && ratio < 4.5, 'the row carries a ratio below 4.5');
        const jump = row.querySelector('[data-audit-jump="--color-text"]');
        t.ok(jump, 'the colour is traced to the token behind it');
        t.eq(host.querySelector('[data-audit-row*="light"][data-audit-row*="rgb(16, 16, 16)"]'), null, 'the light theme is untouched by a dark-only edit');
        t.eq(document.querySelectorAll('iframe.te-audit-frame').length, 0, 'the audit frames are removed when it is done');
        t.ok(!button.hasAttribute('disabled'), 'the button is usable again');
        jump.click();
        await until(() => host.querySelector('.te-row[data-token="--color-text"]'), 'the token row after the jump');
        t.eq(host.querySelector('pk-tabs').getAttribute('value'), 'tokens', 'the jump opens the Tokens tab');
        editor.destroy();
        // a real gallery page by address: the layout page the Theme page audits, measured under the same edit
        const ghost = t.stage('');
        const gallery = await mountThemeEditor(ghost, { preview: false, savedKey: false, gate: false, target: ghost, auditSettleMs: 1500, initial: { shared: {}, dark: { '--color-text': '#101010' }, light: {} }, auditPages: [{ name: 'Layout list', url: new URL('../../site/gallery/preview.html?kind=layouts&id=list', import.meta.url).href }] });
        ghost.querySelector('pk-tab[value=contrast]').click();
        (await until(() => ghost.querySelector('[data-audit=run]'), 'the audit button for a gallery page')).click();
        await until(() => ghost.querySelector('[data-audit-row^="Layout list dark"]'), 'a failing row on the gallery layout page');
        gallery.destroy();
    }],
    ['theme editor module: contrast swatches render the chosen colours from an adopted stylesheet (no style attribute with a colour), and destroy removes the sheet', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert>'));
        const { mountThemeEditor } = await dist('theme-editor');
        const before = document.adoptedStyleSheets.length;
        const preview = t.stage('<div data-theme="dark"></div>').firstElementChild;
        const host = t.stage('');
        const editor = await mountThemeEditor(host, { target: preview, preview: false, savedKey: false });
        await until(() => host.querySelector('.te-sample'), 'the swatches');
        // the module loads its pk-tabs/pk-tab-panel without awaiting them; until a panel is upgraded it is not slotted, and its swatches have no computed style at all
        await until(() => [...host.querySelectorAll('.te-sample')].every(s => getComputedStyle(s).display), 'every swatch to be in the rendered tree');
        const samples = [...host.querySelectorAll('.te-sample')];
        t.ok(samples.length > 0, 'swatches are drawn');
        t.ok(samples.every(s => !s.hasAttribute('style')), 'no swatch has a style attribute');
        const bad = samples.filter(s => { const [fg, bg] = s.title.split(' on '); const cs = getComputedStyle(s); const probe = document.createElement('i'); document.body.append(probe); probe.style.color = fg; probe.style.backgroundColor = bg; const want = getComputedStyle(probe); const ok = cs.color === want.color && cs.backgroundColor === want.backgroundColor; probe.remove(); return !ok; });
        t.eq(bad.length, 0, 'every swatch shows the stored pair');
        editor.destroy();
        t.eq(document.adoptedStyleSheets.length, before, 'destroy leaves no adopted sheet behind');
    }],
    ['theme editor module: a length token is a pk-unit-input that edits number and unit, other kinds keep their field, and Reset restores the stylesheet value', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert>')); // the editor's elements load on demand: define them first, so the case also passes on its own (--elements)
        const { mountThemeEditor } = await dist('theme-editor');
        const preview = t.stage('<div data-theme="dark"></div>').firstElementChild;
        const host = t.stage('');
        const editor = await mountThemeEditor(host, { target: preview, preview: false });
        const row = name => host.querySelector(`[data-token="${name}"]`);
        await until(() => row('--space-4'), 'the token rows');
        const unit = row('--space-4').querySelector('pk-unit-input'); await t.load(host); await t.settle();
        t.ok(unit, 'a length token uses pk-unit-input');
        t.eq(unit.part('control').value, '1'); t.eq(unit.part('unit').value, 'rem');
        t.ok(row('--color-accent').querySelector('pk-colour-input') && row('--font-sans').querySelector('pk-input') && !row('--text-sm').querySelector('pk-unit-input'), 'colours, fonts and var() sizes keep their field');
        unit.part('control').value = '1.5'; unit.part('control').dispatchEvent(new Event('input', { bubbles: true, composed: true })); await t.settle();
        t.eq(editor.overrides().dark['--space-4'], '1.5rem'); t.eq(preview.style.getPropertyValue('--space-4'), '1.5rem');
        const select = unit.part('unit'); select.value = 'px'; select.dispatchEvent(new Event('change', { bubbles: true })); await t.settle();
        t.eq(editor.overrides().dark['--space-4'], '1.5px', 'a unit pick is an edit');
        row('--space-4').querySelector('pk-button').click(); await t.settle();
        t.eq(Object.keys(editor.overrides().dark).length, 0, 'Reset clears the override');
        const fresh = row('--space-4').querySelector('pk-unit-input'); await t.settle();
        t.eq(fresh.value, '1rem');
        editor.destroy();
    }],
    ['theme editor module: a brand colour generates palette swatches at 4.5:1 or better, Apply writes ordinary edits, and a colour it cannot read disables Apply', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert>')); // the editor's elements load on demand: define them first, so the case also passes on its own (--elements)
        const { mountThemeEditor } = await dist('theme-editor');
        const preview = t.stage('<div data-theme="dark"></div>').firstElementChild;
        const host = t.stage('');
        const editor = await mountThemeEditor(host, { target: preview, preview: false });
        await until(() => host.querySelector('.te-pair'), 'the palette swatches');
        await t.load(host); await t.settle();
        const okAll = () => [...host.querySelectorAll('.te-pair pk-badge')].every(b => b.getAttribute('variant') === 'ok');
        const palette = () => host.querySelector('.te-palette-inputs').parentElement;
        t.ok(host.querySelectorAll('.te-pair').length >= 32 && okAll(), 'every pair in both themes is at 4.5:1 or better');
        const brand = host.querySelector('pk-colour-input[label="Brand colour"]');
        const applyBtn = [...host.querySelectorAll('pk-button')].find(b => b.textContent.trim() === 'Apply as edits');
        brand.part('control').value = '#ffffff'; brand.part('control').dispatchEvent(new Event('input', { bubbles: true, composed: true })); await t.settle();
        t.ok(okAll(), 'an extreme brand still gives AA everywhere');
        t.ok(/had to move/.test(palette().textContent), 'it says the brand colour moved');
        t.eq(Object.keys(editor.overrides().dark).length, 0, 'nothing changes before Apply');
        applyBtn.click(); await t.settle();
        t.ok(Object.keys(editor.overrides().dark).length > 8 && Object.keys(editor.overrides().light).length > 8, 'Apply writes edits for both themes');
        t.eq(preview.style.getPropertyValue('--color-accent'), editor.overrides().dark['--color-accent'], 'the current theme is applied to the target');
        t.ok(host.querySelector('[data-token="--color-accent"]').hasAttribute('data-changed'), 'the generated tokens are ordinary edits, listed as changed');
        const neutral = host.querySelector('pk-input[label^="Neutral tint"]');
        neutral.value = 'nope'; neutral.dispatchEvent(new Event('input', { bubbles: true, composed: true })); await t.settle();
        t.ok(applyBtn.hasAttribute('disabled') && /not one this can read/.test(palette().textContent), 'a colour it cannot read disables Apply and says why');
        const p = editor.applyBrand('#e11d74');
        t.ok(p.brand === '#e11d74' && !p.error, 'applyBrand generates and applies in one call');
        t.ok(editor.applyBrand('nope').error, 'applyBrand refuses an unreadable colour');
        editor.destroy();
    }],
    ['theme editor module: built-in presets replace the edits, and saved themes are applied, renamed and deleted by name and kept in localStorage', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert>')); // the editor's elements load on demand: define them first, so the case also passes on its own (--elements)
        const { mountThemeEditor } = await dist('theme-editor');
        const key = `pk-test-saved-${Math.random().toString(36).slice(2)}`;
        const preview = t.stage('<div data-theme="dark"></div>').firstElementChild;
        const host = t.stage('');
        const editor = await mountThemeEditor(host, { target: preview, preview: false, savedKey: key });
        await until(() => host.querySelector('.te-saved'), 'the presets tab'); await t.load(host); await t.settle();
        const button = label => [...host.querySelectorAll('pk-button')].find(b => b.textContent.trim() === label);
        const name = host.querySelector('pk-input[label="Theme name"]');
        const setName = v => { name.value = v; name.dispatchEvent(new Event('input', { bubbles: true, composed: true })); };
        t.eq(editor.presets().map(p => p.id).join(), 'default,high-contrast,compact,roomy');
        t.ok(editor.applyPreset('high-contrast') && editor.overrides().dark['--color-text'] === '#ffffff', 'a preset replaces the edits');
        t.eq(preview.style.getPropertyValue('--color-text'), '#ffffff', 'and the target shows it');
        editor.applyPreset('compact');
        t.ok(Object.keys(editor.overrides().dark).length === 0 && editor.overrides().shared['--pad-cell'] === 'var(--space-1) var(--space-2)', 'a second preset replaces the first');
        t.ok(!editor.applyPreset('no such preset'), 'an unknown preset is refused');
        setName('<b>x</b>'); button('Save current edits').click(); await t.settle();
        t.ok(/A name is 1 to 40/.test(host.textContent) && editor.saved().length === 0, 'a bad name is refused with a reason');
        setName('My compact'); button('Save current edits').click(); await t.settle();
        t.eq(editor.saved().join(), 'My compact');
        t.ok(window.localStorage.getItem(key).includes('My compact'), 'kept in localStorage');
        editor.applyPreset('default'); t.eq(Object.keys(editor.overrides().shared).length, 0);
        const row = () => host.querySelector('[data-saved]');
        [...row().querySelectorAll('pk-button')].find(b => b.textContent.trim() === 'Apply').click(); await t.settle();
        t.eq(editor.overrides().shared['--pad-page'], 'var(--space-4)', 'a saved theme applies');
        setName('Renamed'); [...row().querySelectorAll('pk-button')].find(b => b.textContent.trim() === 'Rename').click(); await t.settle();
        t.eq(editor.saved().join(), 'Renamed');
        const again = await mountThemeEditor(t.stage(''), { target: preview, preview: false, savedKey: key });
        t.eq(again.saved().join(), 'Renamed', 'a new editor reads them back'); again.destroy();
        [...row().querySelectorAll('pk-button')].find(b => b.textContent.trim() === 'Delete').click(); await t.settle();
        t.eq(editor.saved().length, 0); t.ok(!window.localStorage.getItem(key).includes('Renamed'), 'delete is stored');
        window.localStorage.removeItem(key);
        editor.destroy();
    }],
    ['theme editor module: undo and redo walk every change, the Changes tab lists edits against the stylesheet, and resets work per edit and per group', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert>')); // the editor's elements load on demand: define them first, so the case also passes on its own (--elements)
        const { mountThemeEditor } = await dist('theme-editor');
        const preview = t.stage('<div data-theme="dark"></div>').firstElementChild;
        const host = t.stage('');
        const editor = await mountThemeEditor(host, { target: preview, preview: false });
        await until(() => host.querySelector('.te-changes'), 'the changes tab'); await t.load(host); await t.settle();
        const button = label => [...host.querySelectorAll('pk-button')].find(b => b.textContent.trim() === label);
        const summary = () => host.querySelector('.te-summary').textContent;
        t.eq(summary(), 'No changes'); t.ok(button('Undo').hasAttribute('disabled') && button('Redo').hasAttribute('disabled'), 'nothing to undo yet');
        editor.applyPreset('compact'); editor.applyBrand('#e11d74'); await t.settle();
        t.ok(/^\d+ changes$/.test(summary()) && button('Undo') && !button('Undo').hasAttribute('disabled'), 'changes are counted and Undo is on');
        const count = Object.keys(editor.overrides().shared).length;
        t.ok(editor.undo(), 'undo returns true'); await t.settle();
        t.eq(Object.keys(editor.overrides().dark).length, 0, 'the brand palette is undone');
        t.eq(Object.keys(editor.overrides().shared).length, count, 'the preset before it is kept');
        t.ok(!button('Redo').hasAttribute('disabled')); t.ok(editor.redo() && Object.keys(editor.overrides().dark).length > 8, 'redo brings it back');
        button('Undo').click(); await t.settle();
        t.eq(Object.keys(editor.overrides().dark).length, 0, 'the Undo button works');
        editor.undo(); editor.undo(); t.ok(!editor.undo(), 'undo at the start returns false');
        // typing in one field is one step
        const row = host.querySelector('[data-token="--color-accent"]'); await t.settle();
        const field = row.querySelector('pk-colour-input').part('control');
        for (const v of ['#111111', '#222222', '#333333']) { field.value = v; field.dispatchEvent(new Event('input', { bubbles: true, composed: true })); }
        await t.settle();
        t.eq(editor.overrides().dark['--color-accent'], '#333333'); t.eq(summary(), '1 change');
        editor.undo(); t.eq(editor.overrides().dark['--color-accent'], undefined, 'three keystrokes are one undo step');
        editor.redo(); await t.settle();
        const changes = () => [...host.querySelectorAll('.te-change')].map(c => c.dataset.change);
        t.eq(changes().join(), 'dark --color-accent');
        t.ok(/#333333/.test(host.querySelector('.te-change').textContent) && /#4e93e3/.test(host.querySelector('.te-change').textContent), 'the diff shows the stylesheet value and the new one');
        editor.applyBrand('#0d9488'); await t.settle();
        t.ok(changes().length > 8 && host.querySelector('[data-reset-group="color"]'), 'the palette lists many edits, grouped');
        host.querySelector('[data-reset-group="color"]').click(); await t.settle();
        t.ok(changes().every(c => !c.includes('--color-')), 'Reset group clears every colour token');
        editor.reset(); await t.settle(); t.eq(summary(), 'No changes'); t.ok(editor.undo(), 'Reset all is itself undoable');
        editor.destroy();
    }],
    ['theme editor module: the export tab has a copy-paste snippet and a text-only theme link that another editor (or the page hash) applies as edits', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert>')); // the editor's elements load on demand: define them first, so the case also passes on its own (--elements)
        const { mountThemeEditor } = await dist('theme-editor');
        const preview = t.stage('<div data-theme="dark"></div>').firstElementChild;
        const host = t.stage('');
        const editor = await mountThemeEditor(host, { target: preview, preview: false, savedKey: false });
        await until(() => host.querySelector('pk-textarea[label="Copy-paste snippet"]'), 'the export tab'); await t.load(host); await t.settle();
        const snippet = host.querySelector('pk-textarea[label="Copy-paste snippet"]');
        t.ok(snippet.value.startsWith('/* Plainkit theme: 0 token overrides'), 'the snippet header counts overrides');
        t.eq((await editor.share()).error?.slice(0, 20), 'There is nothing to ', 'an empty theme has no link');
        editor.applyBrand('#e11d74'); await t.settle();
        t.ok(/--color-accent:\s*#/.test(snippet.value) && /\[data-theme="light"\]/.test(snippet.value), 'the snippet holds the :root and [data-theme] blocks');
        const link = await editor.share();
        t.ok(link.url.includes('#pk-theme=') && link.hash.length <= 4096, 'a link with the theme in the fragment');
        t.eq(host.querySelector('pk-input[label="Theme link"]').value, link.url, 'shown in the link field');
        const other = await mountThemeEditor(t.stage(''), { target: t.stage('<div data-theme="dark"></div>').firstElementChild, preview: false, savedKey: false });
        const got = await other.importShare(link.url);
        t.ok(!got.error && JSON.stringify(other.overrides()) === JSON.stringify(editor.overrides()), 'another editor gets the same edits');
        t.ok(other.undo() && Object.keys(other.overrides().dark).length === 0, 'they are ordinary edits: Undo takes them back');
        const hostile = btoa('{"dark":{"--x-y":"url(https://evil.test)","BAD":"<b>x</b>"}}').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        const bad = await other.importShare('#pk-theme=p.' + hostile);
        t.ok(bad.error && Object.keys(other.overrides().dark).length === 0, 'hostile names and values are refused and nothing changes');
        const old = location.hash;
        try {
            history.replaceState(null, '', '#' + link.hash);
            const fromHash = await mountThemeEditor(t.stage(''), { target: t.stage('<div data-theme="dark"></div>').firstElementChild, preview: false, savedKey: false, readHash: true });
            t.eq(JSON.stringify(fromHash.overrides()), JSON.stringify(editor.overrides()), 'readHash applies the theme in the page fragment');
            fromHash.destroy();
        } finally { history.replaceState(null, '', old || location.pathname + location.search); }
        other.destroy(); editor.destroy();
    }],
    ['theme editor module: the Contrast tab audits every pair in both themes under the edits, counts the failures and jumps to the token', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert>')); // the editor's elements load on demand: define them first, so the case also passes on its own (--elements)
        const { mountThemeEditor } = await dist('theme-editor');
        const preview = t.stage('<div data-theme="dark"></div>').firstElementChild;
        const host = t.stage('');
        const editor = await mountThemeEditor(host, { target: preview, preview: false, savedKey: false });
        await until(() => host.querySelector('.te-audit .te-pair'), 'the audit rows'); await t.load(host); await t.settle();
        const tab = () => [...host.querySelectorAll('pk-tab')].find(x => x.textContent.trim().startsWith('Contrast'));
        const rows = () => [...host.querySelectorAll('.te-audit .te-pair')];
        t.ok(rows().length >= 32 && rows().every(r => r.querySelector('pk-badge').getAttribute('variant') === 'ok'), 'the stylesheet passes every pair in both themes');
        t.eq(tab().textContent.trim(), 'Contrast');
        // a low-contrast edit for the light theme only shows up as a failure in light, and the tab title counts it
        editor.setTheme('light'); await t.settle();
        const accent = host.querySelector('[data-token="--color-muted"] pk-colour-input');
        await t.load(host); await t.settle();
        accent.part('control').value = '#eeeeee'; accent.part('control').dispatchEvent(new Event('input', { bubbles: true, composed: true })); await t.settle();
        const failing = rows().filter(r => r.querySelector('pk-badge').getAttribute('variant') === 'danger').map(r => r.dataset.pairRow);
        t.ok(failing.length === 2 && failing.every(f => f.startsWith('light --color-muted')), failing.join('; '));
        t.ok(/2 below AA/.test(tab().textContent) && /2 text pairs below 4\.5:1 \(2 in light\)/.test(host.textContent), 'counted in the tab and the summary');
        t.ok(rows().find(r => r.dataset.pairRow.startsWith('light')).dataset.pairRow.includes('--color-muted'), 'failing rows come first in their theme');
        // jump to the token from the dark side of a pair
        editor.setTheme('dark'); await t.settle();
        const jumpBtn = host.querySelector('[data-jump="--color-text"][data-jump-theme="dark"]');
        jumpBtn.click(); await t.settle();
        t.eq(host.querySelectorAll('.te-row').length, 1, 'the token list is filtered to that token');
        t.eq(host.querySelector('.te-row').dataset.token, '--color-text');
        t.eq(host.querySelector('pk-tabs').value, 'tokens', 'and the Tokens tab is open');
        editor.destroy();
    }],
    ['theme editor module: an app supplies the initial theme and its own presets (CSS, JSON or object), and reports each change with the exported CSS', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert>')); // the editor's elements load on demand: define them first, so the case also passes on its own (--elements)
        const { mountThemeEditor } = await dist('theme-editor');
        const preview = t.stage('<div data-theme="dark"></div>').firstElementChild;
        const host = t.stage('');
        const css = ':root, [data-theme="dark"] { --color-accent: #123456; }\n[data-theme="light"] { --color-accent: #654321; }';
        const seen = [];
        const editor = await mountThemeEditor(host, {
            target: preview, preview: false, savedKey: false, initial: css, onchange: ({ css: out }) => seen.push(out),
            presets: [{ name: 'Brand', theme: '{"shared":{"--radius-md":"2px"}}', description: 'Our theme' }, { name: 'Bad', theme: 'nothing usable' }, { name: 'High-contrast', theme: css }, { name: 'From css', theme: css }],
        });
        await until(() => host.querySelector('.te-saved'), 'the presets tab'); await t.load(host); await t.settle();
        t.eq(editor.overrides().dark['--color-accent'], '#123456', 'the initial theme is the starting edits');
        t.eq(preview.style.getPropertyValue('--color-accent'), '#123456', 'and it is applied');
        t.ok(!editor.undo(), 'the initial theme is the baseline: there is nothing to undo');
        t.eq(editor.presets().map(p => p.id).join(), 'default,high-contrast,compact,roomy,Brand,From css', 'app presets follow the built-in ones; a bad or built-in-named one is left out');
        t.ok(host.querySelector('pk-select[label="Built-in preset"] option[value="Brand"]'), 'and they are in the picker');
        seen.length = 0;
        t.ok(editor.applyPreset('Brand') && editor.overrides().shared['--radius-md'] === '2px' && Object.keys(editor.overrides().dark).length === 0, 'an app preset replaces the edits');
        t.ok(seen.length > 0 && /--radius-md:\s*2px/.test(seen.at(-1)), 'onchange reports the exported CSS');
        editor.destroy();
        const stored = await mountThemeEditor(t.stage(''), { target: t.stage('<div data-theme="dark"></div>').firstElementChild, preview: false, savedKey: false, initial: 'not a theme' });
        t.eq(Object.keys(stored.overrides().dark).length, 0, 'an initial theme with nothing usable is ignored');
        stored.destroy();
    }],
    ['theme editor module: blocked storage is logged and saved themes still work until the page closes', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert>')); // the editor's elements load on demand: define them first, so the case also passes on its own (--elements)
        const { mountThemeEditor } = await dist('theme-editor');
        const preview = t.stage('<div data-theme="dark"></div>').firstElementChild;
        const host = t.stage('');
        const desc = Object.getOwnPropertyDescriptor(window, 'localStorage');
        let editor;
        try {
            Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('blocked', 'SecurityError'); } });
            editor = await mountThemeEditor(host, { target: preview, preview: false, savedKey: 'pk-test-blocked' });
            await until(() => host.querySelector('.te-saved'), 'the presets tab'); await t.load(host); await t.settle();
            const name = host.querySelector('pk-input[label="Theme name"]');
            name.value = 'Session only'; name.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
            [...host.querySelectorAll('pk-button')].find(b => b.textContent.trim() === 'Save current edits').click(); await t.settle();
            t.eq(editor.saved().join(), 'Session only', 'it is kept in memory');
            t.ok(/blocks storage/.test(host.querySelector('.te-saved').parentElement.textContent), 'and the panel says storage is blocked');
        } finally {
            if (desc) Object.defineProperty(window, 'localStorage', desc); else delete window.localStorage;
            editor?.destroy();
        }
    }],

    ['theme editor Custom SDK tab: theme only exports a small zip without touching the SDK; the widths are validated and the delta table follows them', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert>')); // the editor's elements load on demand: define them first, so the case also passes on its own (--elements)
        const { mountThemeEditor } = await dist('theme-editor');
        const host = t.stage('');
        const editor = await mountThemeEditor(host, { gate: false, target: t.stage('<div data-theme="dark"></div>').firstElementChild, preview: false, savedKey: false, initial: ':root, [data-theme="dark"] { --color-accent: #123456; }' });
        const inputs = await until(() => { const l = host.querySelectorAll('.te-sdk [data-breakpoint-input]'); return l.length === 3 ? [...l] : null; }, 'the three breakpoint inputs');
        await t.load(host); await t.settle();
        const sdk = s => host.querySelector(`.te-sdk [data-sdk="${s}"]`);
        const type = (el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true, composed: true })); };
        const tick = (el, on) => { el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true, composed: true })); };
        t.eq(inputs.map(i => i.dataset.breakpointInput + i.value).join(), 'phone640,tablet1024,wide1280', 'the shipped widths are the start');
        t.eq(sdk('export').textContent.trim(), 'Export custom SDK');
        // validation: ascending and a gap; the message and the invalid flag say which, and the export is off
        type(inputs[1], 660); await t.settle();
        t.ok(inputs[1].hasAttribute('invalid') && /at least 64/.test(host.querySelector('.te-sdk pk-alert').textContent) && sdk('export').hasAttribute('disabled'), 'a tablet 660px next to a phone 640px is refused');
        type(inputs[1], 1100); type(inputs[0], 700); await t.settle();
        t.ok(!host.querySelector('.te-sdk pk-alert') && !sdk('export').hasAttribute('disabled'), 'a valid set clears the message');
        // the delta table: the changed breakpoint is open, says which viewport widths flip and lists elements with their properties
        const item = host.querySelector('.te-sdk [data-breakpoint="phone"]');
        t.ok(/phone: 640px to 700px \(\d+ elements/.test(item.getAttribute('heading')) && item.hasAttribute('open'), item.getAttribute('heading'));
        t.ok(/Viewports 641 to 700px/.test(item.textContent) && item.querySelectorAll('tbody tr').length > 40 && /pk-grid|pk-tabs|pk-table/.test(item.textContent), 'the elements that change are listed');
        t.ok(!host.querySelector('.te-sdk [data-breakpoint="wide"]').hasAttribute('open'), 'an unchanged breakpoint stays closed');
        t.ok((sdk('include-icons').checked ?? sdk('include-icons').hasAttribute('checked')) && !sdk('include-icons').hasAttribute('disabled'), 'the icon sprite is ticked by default (#111)');
        // theme only: untick Breakpoints; the button says so and the download is the small zip, with no SDK file in it
        tick(host.querySelector('.te-sdk [data-sdk="include-breakpoints"]'), false); await t.settle();
        t.eq(sdk('export').textContent.trim(), 'Export theme only');
        t.ok(sdk('include-icons').hasAttribute('disabled'), 'a theme-only zip has no sprite to leave out, so the box is off');
        const got = [], realCreate = URL.createObjectURL, realClick = HTMLAnchorElement.prototype.click;
        URL.createObjectURL = b => { got.push({ blob: b }); return 'blob:test'; };
        HTMLAnchorElement.prototype.click = function () { got.at(-1).name = this.download; };
        try {
            const before = performance.getEntriesByType('resource').length;
            sdk('export').click(); await until(() => got.length, 'the download');
            const files = unzip(new Uint8Array(await got[0].blob.arrayBuffer()));
            t.eq([...files.keys()].sort().join(), 'README.md,plainkit-theme.css,plainkit.custom.json');
            t.ok(/--color-accent: #123456/.test(files.get('plainkit-theme.css')) && /Blazor: copy the file to/.test(files.get('README.md')) && got[0].name.startsWith('plainkit-theme-'), got[0].name);
            t.eq(JSON.parse(files.get('plainkit.custom.json')).include.breakpoints, false);
            t.ok(performance.getEntriesByType('resource').slice(before).every(r => !/dist\/(elements|manifest)/.test(r.name)), 'no SDK file was fetched for a theme-only export');
            // the stylesheet on its own: the separate, labelled action
            sdk('download-css').click(); await until(() => got.length === 2, 'the css download');
            t.eq(got[1].name, 'plainkit-theme.css');
        } finally { URL.createObjectURL = realCreate; HTMLAnchorElement.prototype.click = realClick; }
        editor.destroy();
    }],
    ['theme editor Custom SDK tab: the breakpoint ruler adds a preset, renames and removes it, refuses a bad set, and the export carries a stylesheet that really hides at the width (#124)', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert><pk-cluster></pk-cluster>'));
        const { mountThemeEditor } = await dist('theme-editor');
        const host = t.stage('');
        const editor = await mountThemeEditor(host, { gate: false, target: t.stage('<div data-theme="dark"></div>').firstElementChild, preview: false, savedKey: false, initial: ':root, [data-theme="dark"] { --color-accent: #123456; }' });
        await until(() => host.querySelectorAll('.te-sdk [data-breakpoint-input]').length === 3, 'the breakpoint inputs');
        await t.load(host); await t.settle();
        const sdk = s => host.querySelector(`.te-sdk [data-sdk="${s}"]`);
        const marks = () => [...host.querySelectorAll('.te-sdk [data-ruler-mark]')].map(li => li.dataset.rulerMark).join();
        const type = (el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true, composed: true })); };
        t.eq(marks(), 'phone,tablet,wide', 'the ruler starts with the three of the SDK');
        host.querySelector('.te-sdk [data-preset="laptop"]').click(); await t.settle();
        host.querySelector('.te-sdk [data-preset="slate"]').click(); await t.settle();
        t.eq(marks(), 'phone,slate,tablet,wide,laptop', 'a preset lands by its width');
        t.ok(host.querySelector('.te-sdk [data-preset="laptop"]').hasAttribute('disabled'), 'a preset in use cannot be added twice');
        { const m = host.querySelector('.te-sdk [data-ruler-mark="laptop"] meter'); t.ok(m.value === 1366 && m.max === 2560, 'each row marks its place on the scale'); }
        // rename: the row and the ruler follow; a name that is taken is refused and says so
        const nameBox = () => host.querySelector('.te-sdk [data-extra-name="slate"]');
        nameBox().value = 'portrait'; nameBox().dispatchEvent(new Event('change', { bubbles: true, composed: true })); await t.settle();
        t.eq(marks(), 'phone,portrait,tablet,wide,laptop', 'renamed');
        host.querySelector('.te-sdk [data-extra-name="laptop"]').value = 'portrait';
        host.querySelector('.te-sdk [data-extra-name="laptop"]').dispatchEvent(new Event('change', { bubbles: true, composed: true })); await t.settle();
        t.ok(/already in the list/.test(host.querySelector('.te-sdk pk-alert')?.textContent ?? ''), 'a taken name is refused');
        // a width too close to another breakpoint blocks the export and flags the row
        type(host.querySelector('.te-sdk [data-extra-width="laptop"]'), 1300); await t.settle();
        t.ok(sdk('export').hasAttribute('disabled') && host.querySelector('.te-sdk [data-extra-width="laptop"]').hasAttribute('invalid') && /at least 64 px/.test(host.querySelector('.te-sdk').textContent), 'a width next to the wide breakpoint is refused');
        type(host.querySelector('.te-sdk [data-extra-width="laptop"]'), 1400); await t.settle();
        t.ok(!sdk('export').hasAttribute('disabled'), 'a valid set exports again');
        const got = [], realCreate = URL.createObjectURL, realClick = HTMLAnchorElement.prototype.click;
        URL.createObjectURL = b => { got.push({ blob: b }); return 'blob:test'; };
        HTMLAnchorElement.prototype.click = function () { got.at(-1).name = this.download; };
        let files;
        try {
            sdk('export').click(); await until(() => got.length, 'the export');
            files = unzip(new Uint8Array(await got[0].blob.arrayBuffer()), true);
        } finally { URL.createObjectURL = realCreate; HTMLAnchorElement.prototype.click = realClick; }
        const text = p => new TextDecoder().decode(files.get(p));
        const css = text('plainkit-breakpoints.css');
        t.ok(/data-show-above="portrait"/.test(css) && /data-hide-above="laptop"/.test(css) && /min-width: 1401px/.test(css), 'the stylesheet names both of the breakpoints of your own');
        t.eq(JSON.parse(text('plainkit.custom.json')).ownBreakpoints.map(e => `${e.name}${e.width}`).join(), 'portrait768,laptop1400');
        // the stylesheet works in a real document: data-show-above hides at and below the width, data-hide-above hides above it
        const frame = document.createElement('iframe'); frame.style.width = '800px'; document.body.append(frame);
        try {
            frame.contentDocument.body.innerHTML = '<p id="a" data-show-above="portrait">a</p><p id="b" data-hide-above="portrait">b</p>';
            const style = frame.contentDocument.createElement('style'); style.textContent = css; frame.contentDocument.head.append(style);
            const shown = id => frame.contentWindow.getComputedStyle(frame.contentDocument.getElementById(id)).display !== 'none';
            t.ok(shown('a') && !shown('b'), 'at 800px, wider than portrait: data-show-above shows and data-hide-above hides');
            frame.style.width = '700px'; await t.settle();
            t.ok(!shown('a') && shown('b'), 'at 700px: the other way round');
        } finally { frame.remove(); }
        // remove takes a row out
        host.querySelector('.te-sdk [data-extra-remove="laptop"]').click(); await t.settle();
        t.eq(marks(), 'phone,portrait,tablet,wide', 'removed');
        editor.destroy();
    }],
    ['breakpoint classes of your own at run time: applyBreakpointClasses hides at and below the width, update swaps it, remove undoes it, and the editor reports an export (#124)', async t => {
        const { applyBreakpointClasses } = await import(new URL('../../dist/js/breakpoint-classes.js', import.meta.url).href);
        const frame = document.createElement('iframe'); frame.style.width = '800px'; document.body.append(frame);
        try {
            const fd = frame.contentDocument;
            fd.body.innerHTML = '<p id="a" data-show-above="laptop">a</p><p id="b" data-hide-above="laptop">b</p>';
            const shown = id => frame.contentWindow.getComputedStyle(fd.getElementById(id)).display !== 'none';
            t.ok(shown('a') && shown('b'), 'without the hook the classes of an unknown breakpoint do nothing');
            const hook = applyBreakpointClasses({ ownBreakpoints: [{ name: 'laptop', width: 900 }] }, fd);
            t.ok(!shown('a') && shown('b'), 'at 800px, at or below 900: show-above hides, hide-above shows');
            hook.update([{ name: 'laptop', width: 700 }]); await t.settle();
            t.ok(shown('a') && !shown('b'), 'update to 700: wider than the breakpoint, the other way round');
            hook.remove(); await t.settle();
            t.ok(shown('a') && shown('b'), 'remove takes the rules away');
            t.eq(fd.querySelectorAll('style').length, 0, 'no style element was added (a strict style-src is fine)');
        } finally { frame.remove(); }
    }],
    ['theme editor Custom SDK tab: with plainkit.css absent from the dist manifest the export still rewrites the widths and the theme in plainkit.min.css (#1985)', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert>'));
        const { mountThemeEditor } = await dist('theme-editor');
        const host = t.stage('');
        const editor = await mountThemeEditor(host, { gate: false, target: t.stage('<div data-theme="dark"></div>').firstElementChild, preview: false, savedKey: false, initial: ':root, [data-theme="dark"] { --color-accent: #123456; }' });
        const inputs = await until(() => { const l = host.querySelectorAll('.te-sdk [data-breakpoint-input]'); return l.length === 3 ? [...l] : null; }, 'the breakpoint inputs');
        await t.load(host); await t.settle();
        const type = (el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true, composed: true })); };
        type(inputs[0], 700); await t.settle();
        const got = [], realCreate = URL.createObjectURL, realClick = HTMLAnchorElement.prototype.click, realFetch = window.fetch;
        URL.createObjectURL = b => { got.push({ blob: b }); return 'blob:test'; };
        HTMLAnchorElement.prototype.click = function () { got.at(-1).name = this.download; };
        // the dist as the package will ship it: no plainkit.css in the manifest, and the file is not served
        window.fetch = async (input, init) => {
            const url = String(input?.url ?? input);
            if (/\/plainkit\.css$/.test(url) || url.endsWith('/manifest.extras.json')) return new Response('', { status: 404 }); // the npm shape: no unminified page layer and no extras manifest
            const r = await realFetch(input, init);
            if (/\/manifest\.json$/.test(url) && !/modules\//.test(url)) { const m = await r.json(); m.files = m.files.filter(f => f.path !== 'plainkit.css'); return new Response(JSON.stringify(m), { status: 200 }); }
            return r;
        };
        let files;
        try {
            host.querySelector('.te-sdk [data-sdk="export"]').click();
            await until(() => got.length, 'the export');
            files = unzip(new Uint8Array(await got[0].blob.arrayBuffer()), true);
        } finally { URL.createObjectURL = realCreate; HTMLAnchorElement.prototype.click = realClick; window.fetch = realFetch; }
        const text = p => new TextDecoder().decode(files.get(p));
        t.ok(!files.has('dist/plainkit.css') && files.has('dist/plainkit.min.css'), 'only the minified page layer is in the export');
        const min = text('dist/plainkit.min.css');
        t.ok(/--pk-bp-phone:700px;--pk-bp-tablet:1024px/.test(min) && /--color-accent:#123456/.test(min), 'widths and theme are in plainkit.min.css');
        t.ok(/@media\(max-width:700px\)/.test(min) && !/@media\(max-width:640px\)/.test(min) && /@media\(min-width:701px\)/.test(min), 'the media conditions follow the new width');
        const manifest = JSON.parse(text('dist/manifest.json'));
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', files.get('dist/plainkit.min.css')));
        t.eq(manifest.files.find(f => f.path === 'plainkit.min.css').integrity, 'sha256-' + btoa(String.fromCharCode(...digest)), 'the minified file hash matches the manifest');
        editor.destroy();
    }],
    ['theme editor Custom SDK tab: the full export is the dist with the widths and the theme, a recomputed manifest whose hashes match, and the settings import back', async t => {
        await t.load(t.stage('<pk-unit-input></pk-unit-input><pk-colour-input></pk-colour-input><pk-input></pk-input><pk-select></pk-select><pk-button></pk-button><pk-tabs></pk-tabs><pk-table></pk-table><pk-stat></pk-stat><pk-card></pk-card><pk-toolbar></pk-toolbar><pk-textarea></pk-textarea><pk-badge></pk-badge><pk-alert></pk-alert>')); // the editor's elements load on demand: define them first, so the case also passes on its own (--elements)
        const { mountThemeEditor } = await dist('theme-editor');
        const host = t.stage('');
        const editor = await mountThemeEditor(host, { gate: false, target: t.stage('<div data-theme="dark"></div>').firstElementChild, preview: false, savedKey: false, initial: ':root, [data-theme="dark"] { --color-accent: #123456; }' });
        const inputs = await until(() => { const l = host.querySelectorAll('.te-sdk [data-breakpoint-input]'); return l.length === 3 ? [...l] : null; }, 'the breakpoint inputs');
        await t.load(host); await t.settle();
        const type = (el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true, composed: true })); };
        type(inputs[0], 700); await t.settle();
        const got = [], realCreate = URL.createObjectURL, realClick = HTMLAnchorElement.prototype.click;
        URL.createObjectURL = b => { got.push({ blob: b }); return 'blob:test'; };
        HTMLAnchorElement.prototype.click = function () { got.at(-1).name = this.download; };
        let files;
        try {
            host.querySelector('.te-sdk [data-sdk="export"]').click();
            await until(() => got.length, 'the export');
            files = unzip(new Uint8Array(await got[0].blob.arrayBuffer()), true);
        } finally { URL.createObjectURL = realCreate; HTMLAnchorElement.prototype.click = realClick; }
        const text = p => new TextDecoder().decode(files.get(p));
        t.ok(/^plainkit-custom-.+\.zip$/.test(got[0].name) && files.has('README.md') && files.has('plainkit.custom.json') && files.has('dist/manifest.json') && files.has('dist/elements/button.js'), got[0].name);
        t.ok(/--pk-bp-phone:700px;--pk-bp-tablet:1024px/.test(text('dist/plainkit.css')) && /--color-accent: #123456/.test(text('dist/plainkit.css')) && /max-width:\s*700px/.test(text('dist/elements/table.js') + text('dist/elements/tabs.js')), 'widths and theme are in the page layer and the elements');
        const manifest = JSON.parse(text('dist/manifest.json'));
        const extras = JSON.parse(text('dist/manifest.extras.json')); // the unminified page layer is listed in the extras manifest (#2032), and so are the icons (#111)
        for (const [p, unit] of [['plainkit.css', extras], ['plainkit.min.css', manifest], ['elements/tabs.js', manifest], ['icons.svg', extras]]) {
            const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', files.get(`dist/${p}`)));
            t.eq(unit.files.find(f => f.path === p).integrity, 'sha256-' + btoa(String.fromCharCode(...digest)), `${p} hash matches the manifest`);
        }
        // the modules unit travels with its own manifest, whose hashes match the rewritten tool files
        const tools = JSON.parse(text('dist/modules/manifest.json'));
        t.ok(tools.name === 'plainkit-modules' && tools.files.length > 20 && !manifest.files.some(f => f.path.startsWith('modules/')), 'the modules are a unit of their own in the export');
        const themeCss = tools.files.find(f => f.path === 'theme-editor/theme-editor.css');
        const themeDigest = new Uint8Array(await crypto.subtle.digest('SHA-256', files.get('dist/modules/theme-editor/theme-editor.css')));
        t.eq(themeCss.integrity, 'sha256-' + btoa(String.fromCharCode(...themeDigest)), 'a tool file hash matches the modules manifest');
        // the exported page layer works in a real document: the widths are on :root and the theme wins
        const frame = document.createElement('iframe'); frame.style.width = '680px'; document.body.append(frame);
        try {
            const sheet = new frame.contentWindow.CSSStyleSheet(); sheet.replaceSync(text('dist/plainkit.css')); frame.contentDocument.adoptedStyleSheets = [sheet];
            const cs = frame.contentWindow.getComputedStyle(frame.contentDocument.documentElement);
            t.eq(cs.getPropertyValue('--pk-bp-phone'), '700px'); t.eq(cs.getPropertyValue('--color-accent').trim(), '#123456');
        } finally { frame.remove(); }
        // the settings import back: another editor takes the widths and the theme from plainkit.custom.json
        const other = t.stage('');
        const second = await mountThemeEditor(other, { target: t.stage('<div data-theme="dark"></div>').firstElementChild, preview: false, savedKey: false });
        await until(() => other.querySelectorAll('.te-sdk [data-breakpoint-input]').length === 3, 'the second editor'); await t.load(other); await t.settle();
        const box = other.querySelector('.te-sdk pk-textarea'); box.value = text('plainkit.custom.json'); box.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        other.querySelector('.te-sdk [data-sdk="import"]').click(); await t.settle();
        t.eq(other.querySelector('[data-breakpoint-input="phone"]').value, '700', 'the width is back');
        t.eq(second.overrides().dark['--color-accent'], '#123456', 'and the theme');
        t.ok(/Imported settings made with Plainkit/.test(other.textContent));
        second.destroy(); editor.destroy();
    }],

    ['layout builder module: renders the page live in an inert canvas, selects by click, arrows and the structure tree, and the keyboard moves, duplicates, deletes and undoes', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const host = t.stage('');
        const start = '<pk-stack gap="md"><h2>Title</h2><pk-card heading="Open"><p>Waiting</p><pk-button slot="footer">Review</pk-button></pk-card></pk-stack>';
        const builder = await mountLayoutBuilder(host, { html: start });
        const reasons = []; builder.on('change', e => reasons.push(e.reason));
        await t.load(host);
        const canvas = host.querySelector('pk-design-surface'), page = canvas;
        t.ok(canvas.part('page').inert, 'the built page is inert: it cannot act on the builder');
        t.eq(page.querySelectorAll('[data-lb-id]').length, 5, 'every node is rendered as a real element');
        t.ok(customElements.get('pk-card') && page.querySelector('pk-card').shadowRoot, 'the elements are live');
        const key = (k, o = {}) => canvas.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
        const para = page.querySelector('p').getBoundingClientRect();
        canvas.dispatchEvent(new MouseEvent('click', { clientX: para.left + 4, clientY: para.top + para.height / 2, bubbles: true }));
        const selected = () => builder.selection() && canvas.selected?.localName;
        t.eq(selected(), 'p', 'a click selects the smallest element under it');
        key('ArrowLeft'); t.eq(selected(), 'pk-card', 'Left selects the parent');
        key('ArrowDown'); t.eq(selected(), 'p', 'Down walks the page in order');
        key('ArrowLeft'); key('ArrowUp'); t.eq(selected(), 'h2', 'Up walks back');
        key('ArrowDown', { altKey: true });
        t.eq(builder.toHtml({ compact: true }), '<pk-stack gap="md"><pk-card heading="Open"><p>Waiting</p><pk-button slot="footer">Review</pk-button></pk-card><h2>Title</h2></pk-stack>', 'Alt+Down reorders');
        key('ArrowLeft', { altKey: true });
        t.eq(builder.getModel().nodes.length, 2, 'Alt+Left moves the heading out of the stack');
        key('z', { ctrlKey: true }); key('z', { ctrlKey: true });
        t.eq(builder.toHtml({ compact: true }), start, 'Ctrl+Z undoes the moves');
        key('y', { ctrlKey: true }); t.ok(reasons.includes('redo'), 'Ctrl+Y redoes');
        key('z', { ctrlKey: true });
        builder.select(builder.getModel().nodes[0].slots[''][1].id);
        key('d', { ctrlKey: true }); t.eq(page.querySelectorAll('pk-card').length, 2, 'Ctrl+D duplicates');
        key('Delete'); t.eq(page.querySelectorAll('pk-card').length, 1, 'Delete removes the selection');
        key('z', { ctrlKey: true }); key('z', { ctrlKey: true });
        const tree = host.querySelector('pk-tree');
        t.eq(tree.querySelectorAll('pk-tree-item:not([data-lb-slot])').length, 5, 'the structure tree lists every node (slot rows are extra, not nodes)');
        const item = [...tree.querySelectorAll('pk-tree-item')].find(i => i.label.startsWith('pk-button'));
        item.dispatchEvent(new CustomEvent('pk-select', { bubbles: true, detail: { id: item.value } }));
        t.eq(selected(), 'pk-button', 'choosing a tree item selects it on the canvas');
        t.ok(host.querySelector('.lb-status').textContent.includes('pk-button'), 'the selection is announced');
        t.eq(host.querySelector('pk-code-block').textContent, builder.exportBundle()['page.html'], 'the HTML tab shows the downloaded page.html and follows the page');
        builder.destroy(); t.ok(!host.querySelector('.lb'));
    }],
    ['layout builder module: the palette comes from the element API, the inspector edits props (enum, boolean, invalid number) and hostile models and markup are refused', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const host = t.stage('');
        const problems = []; let saved = null;
        const builder = await mountLayoutBuilder(host, { html: '<pk-card heading="Open"><p>Waiting</p></pk-card>', onsave: e => { saved = e; } });
        builder.on('problem', e => problems.push(e.code));
        await t.load(host);
        const api = await (await fetch(new URL('../../dist/elements/api.json', import.meta.url))).json();
        const tags = () => [...host.querySelectorAll('.lb-palette pk-button[data-tag]')].map(b => b.dataset.tag);
        t.eq(new Set(tags()).size, tags().length, 'each element appears once');
        t.ok(tags().length >= api.length, 'every element of the API is offered (plus the native content tags)');
        const offered = tags().length;
        const search = host.querySelector('pk-input[type=search]');
        search.value = 'tabs'; search.dispatchEvent(new Event('input', { bubbles: true, composed: true })); await t.settle();
        t.ok(tags().includes('pk-tabs') && tags().length < offered / 5, 'search narrows the palette (the text also matches summaries, so the count grows with the API)');
        builder.select(builder.getModel().nodes[0].id); await t.load(host);
        const control = attr => host.querySelector('.lb-form [data-attr="' + attr + '"]');
        const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
        control('heading').value = 'Renamed'; fire(control('heading'), 'input'); await t.settle();
        t.eq(builder.getModel().nodes[0].props.heading, 'Renamed', 'a string prop edits the model');
        control('tone').value = 'error'; fire(control('tone'), 'change'); await t.settle();
        t.eq(host.querySelector('pk-design-surface pk-card').getAttribute('tone'), 'error', 'an enum prop reaches the live element');
        control('flush').checked = true; fire(control('flush'), 'change'); await t.settle();
        t.eq(builder.getModel().nodes[0].props.flush, true, 'a boolean prop is present or absent');
        control('level').value = 'abc'; fire(control('level'), 'input'); await t.settle();
        t.ok(control('level').hasAttribute('invalid') && !('level' in builder.getModel().nodes[0].props), 'an invalid number is refused and marked');
        t.ok(problems.includes('invalid'), 'the refusal is reported');
        t.ok(host.querySelectorAll('.lb-inspector pk-accordion-item').length > 3, 'the element inspector shows the documentation');
        const id = builder.insert('pk-badge');
        t.ok(id && builder.getModel().nodes[0].slots[''].some(c => c.tag === 'pk-badge'), 'a palette insert goes inside the selected container');
        const hostile = builder.setModel({ version: 1, seq: 2, nodes: [{ id: 'n1', tag: 'script', props: {}, slots: {} }] });
        t.ok(!hostile.ok && builder.getModel().nodes[0].tag === 'pk-card', 'a model with a script tag is refused and the page is kept');
        const markup = builder.setHtml('<p onclick="x()">Hi</p><script>alert(1)</script><a href="' + 'java' + 'script:x">l</a>');
        t.ok(markup.problems.length >= 3 && !/script|onclick|javascript/.test(builder.toHtml()), 'markup is sanitised on the way in');
        host.querySelector('pk-dropdown[data-menu=file] pk-menu-item[data-action=save]').click(); await t.settle();
        t.ok(saved && saved.html === builder.toHtml() && saved.model === builder.getModel(), 'Save hands the host the model and the HTML');
        builder.destroy();
    }],

    ['layout builder module (#1997): the palette groups run Content, Containers, Controls ... App frame at 1280 and 375, search narrows across groups, and a page-level entry carries its badge', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const ORDER = ['Content', 'Containers', 'Controls', 'Display and feedback', 'Navigation and overlays', 'Page constructs and parts', 'App frame'];
        for (const width of [1280, 375]) {
            const host = t.stage('');
            host.style.width = width + 'px';
            const builder = await mountLayoutBuilder(host, { html: '<h2>One</h2>', onsave: () => {} });
            await t.load(host);
            const dock = host.querySelector('.lb > pk-dock');
            await until(() => dock.shadowRoot?.querySelector('pk-splitter, pk-tab'), 'the dock to draw');
            await t.settle();
            const headings = () => [...host.querySelectorAll('.lb-palette pk-accordion-item')].map(i => i.getAttribute('heading').replace(/ \(\d+\)$/, ''));
            t.eq(headings().join(), ORDER.join(), 'the seven groups in the fixed order at ' + width);
            const rows = headings().map(h => host.querySelector('.lb-palette pk-accordion-item[heading^="' + h + ' ("]').getBoundingClientRect().top);
            t.ok(rows.every((y, i) => !i || y > rows[i - 1]), 'the groups run top to bottom at ' + width);
            const badge = host.querySelector('.lb-palette pk-button[data-tag="pk-page-shell"] .lb-badge');
            t.ok(badge && /page root/.test(badge.textContent), 'pk-page-shell carries the page root badge at ' + width);
            t.ok(!host.querySelector('.lb-palette pk-button[data-tag="pk-card"] .lb-badge'), 'a container carries no badge');
            const search = host.querySelector('pk-input[type=search]');
            search.value = 'page'; search.dispatchEvent(new Event('input', { bubbles: true, composed: true })); await t.settle();
            const hit = headings();
            t.ok(hit.length > 1 && hit.length < ORDER.length + 1 && hit.includes('Page constructs and parts'), 'a search for "page" narrows across several groups at ' + width + ': ' + hit.join());
            const first = host.querySelector('.lb-palette pk-button[data-tag]');
            const panel = host.querySelector('.lb-panel[slot="palette"]');
            const fr = first.getBoundingClientRect(), pr = panel.getBoundingClientRect();
            t.ok(fr.width > 0 && fr.height > 0 && (pr.width === 0 || (fr.left >= pr.left - 1 && fr.right <= pr.right + 1 && fr.top >= pr.top - 1)), 'the first visible item is inside the palette panel at ' + width);
            builder.destroy();
        }
    }],

    ['layout builder module (#432): the chrome is a pk-dock (Palette, Structure and HTML tabs | canvas | Properties) under a toolbar holding File and Edit menus', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const host = t.stage('');
        host.style.width = '1100px';
        const builder = await mountLayoutBuilder(host, { html: '<h2>One</h2><p>Two</p>', onsave: () => {} });
        await t.load(host);
        const dock = host.querySelector('.lb > pk-dock');
        await until(() => dock.shadowRoot?.querySelector('pk-splitter'), 'the dock to draw its groups');
        await t.load(dock.shadowRoot); await t.settle();
        t.ok(!host.querySelector('pk-workspace, pk-toolbar, .lb-save-fab'), 'the old workspace, toolbar row and floating Save button are gone');
        const rect = el => el.getBoundingClientRect();
        const lb = rect(host.querySelector('.lb')), d = rect(dock);
        t.ok(Math.abs(d.bottom - lb.bottom) < 2 && Math.abs(d.left - lb.left) < 2 && Math.abs(d.right - lb.right) < 2, 'the dock fills the builder to its bottom edge');
        const panel = id => rect(host.querySelector(`.lb-panel[slot="${id}"]`));
        const palette = panel('palette'), canvas = panel('canvas'), props = panel('properties');
        t.ok(palette.width > 0 && canvas.width > 0 && props.width > 0, 'palette, canvas and properties are all showing');
        t.ok(palette.right <= canvas.left + 1 && canvas.right <= props.left + 1, 'palette | canvas | properties, left to right, without overlap');
        t.ok(canvas.width > palette.width && canvas.width > props.width, 'the canvas is the widest panel');
        t.ok(Math.abs(palette.top - canvas.top) < 60 && Math.abs(canvas.top - props.top) < 60, 'the three sit on one row');
        const tabs = [...dock.shadowRoot.querySelectorAll('pk-tab')].map(x => x.textContent.trim()).filter(x => !['Problems', 'Console', 'Events', 'Commands', 'Terminal'].includes(x));   // the bottom group (#1997 step 5) has its own case
        t.eq(tabs.join(), 'Palette,Structure,HTML', 'Palette, Structure and HTML are tabs of one dock group');
        const bar = rect(dock.part('toolbar')), file = host.querySelector('pk-dropdown[data-menu=file]'), edit = host.querySelector('pk-dropdown[data-menu=edit]');
        for (const m of [file, edit]) { const r = rect(m); t.ok(r.top >= bar.top - 1 && r.bottom <= bar.bottom + 1 && r.width > 0, 'the menu sits inside the dock toolbar'); }
        t.ok(rect(file).right <= rect(edit).left + 1, 'File comes before Edit');
        t.ok(bar.bottom <= Math.min(palette.top, canvas.top) + 1, 'the toolbar is above the panels');
        const keys = [...edit.querySelectorAll('pk-menu-item[data-action]')].map(i => [i.dataset.action, i.querySelector('[slot=suffix]')?.textContent ?? '']);
        t.eq(Object.fromEntries(keys).undo, 'Ctrl+Z', 'Undo shows its accelerator as plain text');
        t.eq(Object.fromEntries(keys).duplicate, 'Ctrl+D');
        t.eq(file.querySelector('pk-menu-item[data-action=save] [slot=suffix]').textContent, 'Ctrl+S');
        const item = a => edit.querySelector(`pk-menu-item[data-action="${a}"]`);
        t.ok(item('undo').disabled && item('duplicate').disabled, 'nothing to undo and nothing selected: those items are disabled');
        builder.select(builder.getModel().nodes[1].id); await t.settle();
        t.ok(!item('duplicate').disabled && !item('up').disabled && item('down').disabled, 'a selection enables the element items it allows');
        item('duplicate').click(); await t.settle();
        t.eq(builder.toHtml({ compact: true }), '<h2>One</h2><p>Two</p><p>Two</p>', 'Edit > Duplicate runs the same duplicate as Ctrl+D');
        t.ok(!item('undo').disabled, 'Undo is enabled once there is something to undo');
        item('undo').click(); await t.settle();
        t.eq(builder.toHtml({ compact: true }), '<h2>One</h2><p>Two</p>', 'Edit > Undo undoes it');
        const plain = t.stage('');
        const other = await mountLayoutBuilder(plain, { html: '<p>A</p>' });
        await t.load(plain);
        t.ok(!plain.querySelector('pk-dropdown[data-menu=file]') && plain.querySelector('pk-dropdown[data-menu=edit]'), 'no onsave, no File menu: only Edit');
        other.destroy(); builder.destroy();
    }],

    ['layout builder module (#432): right click on a canvas element selects it and opens its menu (the Edit menu\'s element actions); on a palette button it offers Add', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const host = t.stage('');
        const builder = await mountLayoutBuilder(host, { html: '<h2>One</h2><p>Two</p>' });
        await t.load(host);
        const menu = host.querySelector('pk-context-menu.lb-canvas-menu');
        const p = host.querySelector('pk-design-surface p'), r = p.getBoundingClientRect();
        host.querySelector('pk-design-surface').dispatchEvent(new MouseEvent('contextmenu', { clientX: r.left + 4, clientY: r.top + 4, bubbles: true, composed: true, cancelable: true }));
        await t.settle();
        t.ok(menu.open, 'the canvas context menu opened');
        t.eq(host.querySelector('pk-design-surface').selected?.localName, 'p', 'the element under the pointer is selected first');
        const m = menu.part('menu').getBoundingClientRect();
        t.ok(m.width > 0 && m.left >= 0 && m.top >= 0 && m.right <= innerWidth && m.bottom <= innerHeight, 'the menu shows inside the viewport (the stage itself is off screen: placement at the pointer is measured by the review scenario)');
        const rows = [...menu.querySelectorAll('pk-menu-item[slot=menu][data-action]')].map(i => i.dataset.action);
        t.eq(rows.join(), 'duplicate,wrap,remove,up,down,out,in', 'the element actions, in the Edit menu\'s order');
        menu.querySelector('pk-menu-item[data-action=remove]').click(); await t.settle();
        t.ok(!menu.open, 'choosing an item closes the menu');
        t.eq(builder.toHtml({ compact: true }), '<h2>One</h2>', 'Delete removed the element that was right-clicked');
        const pal = host.querySelector('pk-context-menu.lb-palette-menu'), badge = host.querySelector('.lb-palette pk-button[data-tag="pk-badge"]');
        const br = badge.getBoundingClientRect();
        badge.dispatchEvent(new MouseEvent('contextmenu', { clientX: br.left + 4, clientY: br.top + 4, bubbles: true, composed: true, cancelable: true }));
        await t.settle();
        t.ok(pal.open, 'the palette context menu opened');
        pal.querySelector('pk-menu-item[value=add]').click(); await t.settle();
        t.ok(builder.toHtml().includes('<pk-badge'), 'Add inserted the right-clicked element');
        builder.destroy();
    }],

    ['layout builder module: each canvas element gets an Edit/Delete chip on hover (touch reaches it through selection, since there is no hover to fall back to), positioned over it', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const host = t.stage('');
        const builder = await mountLayoutBuilder(host, { html: '<pk-stack gap="md"><h2>Title</h2><p>Body</p></pk-stack>' });
        await t.load(host);
        const canvas = host.querySelector('pk-design-surface'), chip = canvas.part('chip');
        t.ok(chip.hidden, 'hidden until something is hovered or selected');
        const p = host.querySelector('pk-design-surface p'); const r = p.getBoundingClientRect();
        canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 4, clientY: r.top + 4, bubbles: true }));
        await t.settle();
        t.ok(!chip.hidden, 'hovering an element shows the chip');
        const cr = chip.getBoundingClientRect();
        t.ok(Math.abs(cr.right - r.right) < 4 && cr.bottom <= r.top + cr.height && cr.top >= r.top - cr.height - 8, 'the chip sits at the hovered element\'s top-right corner');
        const edit = canvas.querySelector('pk-button[data-node-action="edit"]'), trash = canvas.querySelector('pk-button[data-node-action="trash"]');
        t.ok(edit.getAttribute('icon-name') === 'edit' && trash.getAttribute('icon-name') === 'trash', 'the chip draws edit and trash icons');
        trash.click(); await t.settle();
        t.eq(host.querySelectorAll('pk-design-surface p').length, 0, 'the trash icon deletes the element it is pinned to');
        // Touch has no hover: the chip is reached through selection instead (a tap already selects via the existing canvas click handler).
        const h2 = host.querySelector('pk-design-surface h2'); const rh = h2.getBoundingClientRect();
        canvas.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
        canvas.dispatchEvent(new MouseEvent('click', { clientX: rh.left + 4, clientY: rh.top + 4, bubbles: true }));
        await t.settle();
        t.ok(!chip.hidden, 'selecting (a tap, on touch) shows the chip without needing a hover event');
        builder.destroy();
    }],

    ['layout builder module: a pointer drag on a row\'s handle reorders the top-level page through pk-sortable, and the DOM order only changes once the model does', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const host = t.stage('');
        const builder = await mountLayoutBuilder(host, { html: '<h2>One</h2><p>Two</p><pk-badge>Three</pk-badge>' });
        await t.load(host);
        const page = host.querySelector('pk-design-surface');
        const items = () => [...page.querySelectorAll(':scope > pk-sortable[data-lb-canvas] > pk-sortable-item')];
        t.eq(items().length, 3, 'each top-level node is a draggable pk-sortable-item');
        const first = items()[0], last = items()[2];
        const handle = first.part('handle'); const rh = handle.getBoundingClientRect(); const rl = last.getBoundingClientRect();
        const ptr = (type, x, y) => handle.dispatchEvent(new PointerEvent(type, { pointerId: 21, clientX: x, clientY: y, button: 0, bubbles: true, composed: true }));
        ptr('pointerdown', rh.left + rh.width / 2, rh.top + rh.height / 2);
        ptr('pointermove', rh.left + rh.width / 2, rl.bottom - 2); await t.settle();
        ptr('pointerup', rh.left + rh.width / 2, rl.bottom - 2); await t.settle();
        t.eq(builder.toHtml({ compact: true }), '<p>Two</p><pk-badge>Three</pk-badge><h2>One</h2>', 'the drop landed on the model: the first row moved to the end');
        builder.destroy();
    }],

    ['layout builder module: dragging a palette button onto the canvas inserts it there (pointer, not click), between rows at the top level and slot-aware inside a hovered container', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const host = t.stage('');
        const builder = await mountLayoutBuilder(host, { html: '<pk-card heading="Open"></pk-card>' });
        await t.load(host);
        const paletteBadge = () => host.querySelector('.lb-palette pk-button[data-tag="pk-badge"]');
        const card = host.querySelector('pk-design-surface pk-card'); const rc = card.getBoundingClientRect();
        const before = builder.getModel().nodes.length;
        const b = paletteBadge(); const br = b.getBoundingClientRect();
        b.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 31, clientX: br.left + 4, clientY: br.top + 4, button: 0, bubbles: true, composed: true }));
        window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 31, clientX: rc.right + 60, clientY: rc.bottom + 10, bubbles: true, composed: true }));
        await t.settle();
        window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 31, clientX: rc.right + 60, clientY: rc.bottom + 10, bubbles: true, composed: true }));
        await t.settle();
        t.eq(builder.getModel().nodes.length, before + 1, 'dropping outside any container adds a new top-level row');
        t.eq(builder.getModel().nodes.at(-1).tag, 'pk-badge', 'the dragged tag is what was inserted');
        // The first drop repainted the canvas (paintCanvas rebuilds every element): re-query the card, the old reference is detached.
        const card2 = host.querySelector('pk-design-surface pk-card'); const rc2 = card2.getBoundingClientRect();
        const b2 = paletteBadge(); const br2 = b2.getBoundingClientRect();
        b2.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 32, clientX: br2.left + 4, clientY: br2.top + 4, button: 0, bubbles: true, composed: true }));
        window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 32, clientX: rc2.left + rc2.width / 2, clientY: rc2.top + rc2.height / 2, bubbles: true, composed: true }));
        await t.settle();
        t.ok(host.querySelector('pk-design-surface').dropTarget === card2, 'hovering a container mid-drag marks it as the drop target');
        window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 32, clientX: rc2.left + rc2.width / 2, clientY: rc2.top + rc2.height / 2, bubbles: true, composed: true }));
        await t.settle();
        // The drop committed the insert, which repainted the canvas again: check the outline on the live card, not the now-detached card2.
        const card3 = host.querySelector('pk-design-surface pk-card');
        t.ok(!host.querySelector('pk-design-surface').dropTarget && card3, 'the drop-target outline clears once the drop lands');
        t.ok(builder.getModel().nodes.find(n => n.tag === 'pk-card').slots[''].some(c => c.tag === 'pk-badge'), 'dropping on the card inserted the badge inside it: the drop is slot-aware');
        builder.destroy();
    }],

    ['layout builder module (375px, #432): the dock draws one tab strip, the File and Edit menus stay in its toolbar (Save by touch), and a touch-style drag still reorders the page', async t => {
        const host = t.stage('');
        const f = document.createElement('iframe');
        f.title = 'layout builder, phone width'; f.style.width = '375px'; f.style.height = '640px'; f.style.border = '0';
        const base = new URL('../../', import.meta.url).href;
        host.append(f);
        f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base href="${base}"><link rel="stylesheet" href="plainkit.css"></head><body><div id="host"></div>`
            // From source, not dist: from dist pk-dock does not load yet (dist/js/dock-model.js imports a splitter path dist lacks, #601).
            + `<script type="module">try { const { mountLayoutBuilder } = await import('./modules/layout-builder/layout-builder.js');`
            + `window.__saved = null; window.__builder = await mountLayoutBuilder(document.getElementById('host'), { html: '<h2>One</h2><p>Two</p>', onsave: e => { window.__saved = e; } }); window.__ready = true;`
            + `} catch (error) { window.__error = String(error && error.stack || error); }</script></body></html>`;
        // Poll fresh contentDocument/contentWindow each time: a srcdoc iframe can fire an initial about:blank load before the srcdoc content navigates in.
        await until(() => f.contentWindow?.__ready || f.contentWindow?.__error, 'the layout builder to mount in the phone frame');
        const win = f.contentWindow, fdoc = f.contentDocument;
        if (win.__error) throw new Error(`mountLayoutBuilder failed in the phone frame: ${win.__error}`);
        const dock = fdoc.querySelector('.lb > pk-dock');
        await until(() => dock.shadowRoot?.querySelector('[data-node="phone"] pk-tab'), 'the dock to draw its phone strip');
        await t.settle();
        t.eq(win.innerWidth, 375, 'the frame really is phone width');
        t.ok(!dock.shadowRoot.querySelector('pk-splitter'), 'no splitters on a phone: one tab strip');
        t.eq([...dock.shadowRoot.querySelectorAll('pk-tab')].map(x => x.textContent.trim()).join(), 'Palette,Structure,HTML,Canvas,Properties,Problems,Console,Events,Commands,Terminal', 'every panel is a tab of the strip');
        const bar = dock.part('toolbar').getBoundingClientRect();
        t.ok(bar.width > 0 && bar.right <= 375 + 1, 'the toolbar shows and fits the phone width');
        const file = fdoc.querySelector('pk-dropdown[data-menu=file]'), trigger = file.querySelector('pk-button[slot=trigger]').getBoundingClientRect();
        t.ok(trigger.width > 0 && trigger.top >= bar.top - 1 && trigger.bottom <= bar.bottom + 1, 'the File menu is on screen in the toolbar');
        file.querySelector('pk-menu-item[data-action=save]').dispatchEvent(new win.MouseEvent('click', { bubbles: true, composed: true }));
        await t.settle();
        t.ok(win.__saved && win.__saved.html === win.__builder.toHtml() && win.__saved.model, 'File > Save calls onsave with { model, html }, no keyboard involved');
        // A click on a tab that has not upgraded yet is lost (a loaded machine upgrades it late, #1247): click until the Canvas panel is really showing, not once.
        const canvasTab = dock.shadowRoot.querySelector('pk-tab[value="canvas"]');
        await until(() => { const shown = fdoc.querySelector('[data-lb-canvas]')?.getBoundingClientRect().width > 0; if (!shown) canvasTab.click(); return shown; }, 'the Canvas panel to show after clicking its tab');
        await t.settle();
        await until(() => win.customElements.get('pk-sortable-item') && typeof fdoc.querySelector('[data-lb-canvas] pk-sortable-item')?.part === 'function', 'pk-sortable-item to upgrade in the phone frame');
        // The Canvas panel can still be hidden here on a loaded machine (the dock redraws its strip late and drops the selection): re-select the tab until the first item is laid out, then take the items.
        const firstItem = () => fdoc.querySelector('[data-lb-canvas] pk-sortable-item');
        // the phone media rule enlarges the handle on the next style/layout pass; wait for it, then the assertion below still decides
        await until(() => { if (!(firstItem()?.getBoundingClientRect().width > 0)) { canvasTab.click(); return false; } return firstItem().part('handle').getBoundingClientRect().width >= 43.5; }, 'the drag handle to take its phone size');
        const items = [...fdoc.querySelectorAll('[data-lb-canvas] pk-sortable-item')];
        t.eq(items.length, 2);
        const handle = items[0].part('handle');
        const rh = handle.getBoundingClientRect(); const rl = items[1].getBoundingClientRect();
        t.ok(rh.width >= 43.5 && rh.height >= 43.5, 'the drag handle is a 44px touch target at phone width');
        const ptr = (type, x, y) => handle.dispatchEvent(new win.PointerEvent(type, { pointerId: 41, clientX: x, clientY: y, button: 0, bubbles: true, composed: true }));
        ptr('pointerdown', rh.left + rh.width / 2, rh.top + rh.height / 2);
        ptr('pointermove', rh.left + rh.width / 2, rl.bottom - 2); await t.settle();
        ptr('pointerup', rh.left + rh.width / 2, rl.bottom - 2); await t.settle();
        t.eq(win.__builder.toHtml({ compact: true }), '<p>Two</p><h2>One</h2>', 'the touch-style drag reordered the page');
        win.__builder.destroy();
    }],
    ['devtools: the 120 KB elements/api.json is not fetched while the panels mount, and the tabs that need it get it when they first open (#1125)', async t => {
        const { mountDevTools } = await dist('devtools');
        const host = document.createElement('div'); t.stage('').append(host);
        const apiFetches = () => performance.getEntriesByType('resource').filter(e => /elements\/api\.json/.test(e.name)).length;
        const api = await (await fetch(new URL('../../dist/elements/api.json', import.meta.url))).json();
        const fallback = ['pk-change', 'pk-value-change', 'pk-dismiss', 'pk-close', 'pk-tab-change', 'pk-tab-close', 'pk-select', 'pk-sort', 'pk-filter', 'pk-toggle', 'pk-activate', 'pk-search', 'pk-row-click', 'pk-copy', 'pk-remove', 'pk-page-change'];
        const rare = api.flatMap(e => (e.events ?? []).map(x => x.name)).find(n => n.startsWith('pk-') && !fallback.includes(n));
        t.ok(rare, 'the element API has an event the built-in list does not');
        const before = apiFetches();
        const tools = await mountDevTools(host, { mode: 'inline' });
        try {
            t.eq(apiFetches() - before, 0, 'mounting every devtools panel fetched no api.json');
            t.eq(host.querySelectorAll('.lb-palette').length, 0, 'the layout builder has not been built yet');
            tools.select('layout-builder');
            await until(() => host.querySelector('.lb-palette'), 'the layout builder palette');
            t.ok(host.querySelectorAll('.lb-palette *').length > 0, 'the palette is built from api.json');
            tools.select('console');
            const root = host.querySelector('section[aria-label="Dev console"]');
            root.querySelector('pk-tab[value="events"]').click();
            await until(() => { document.dispatchEvent(new CustomEvent(rare, { bubbles: true, composed: true, detail: 1 })); return (root.querySelectorAll('pk-table')[1]?.getAttribute('rows') ?? '').includes(rare); }, 'the Events tab to list ' + rare);
        } finally { tools.destroy(); }
    }],
    // Placement rules (#1997 step 1): page roots only at the top, replace-root on drop, page-header children only in named slots; a refusal shows its reason.
    ['layout builder placement: a page root dropped into a card is refused (danger line and reason, model unchanged), on a non-empty page it replaces the root and undo restores, page-header children land only in named slots', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const host = t.stage('');
        const start = '<pk-stack><pk-card heading="A"><p>One</p></pk-card><pk-page-header></pk-page-header></pk-stack>';
        const builder = await mountLayoutBuilder(host, { html: start });
        await t.load(host);
        const surface = () => host.querySelector('pk-design-surface'), status = () => host.querySelector('.lb-status');
        const at = (tag, el) => {
            const r = el.getBoundingClientRect(), x = el === surface() ? r.left + 12 : r.left + r.width / 2, y = el === surface() ? r.bottom - 12 : r.top + r.height / 2;
            const b = host.querySelector(`.lb-palette pk-button[data-tag="${tag}"]`), br = b.getBoundingClientRect();
            b.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 81, clientX: br.left + 4, clientY: br.top + 4, button: 0, bubbles: true, composed: true }));
            window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 81, clientX: x, clientY: y, bubbles: true, composed: true }));
            return { x, y };
        };
        const release = async ({ x, y }) => { window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 81, clientX: x, clientY: y, bubbles: true, composed: true })); await t.settle(); };
        const before = builder.toHtml({ compact: true });
        const p1 = at('pk-app-shell', surface().querySelector('pk-card')); await t.settle();
        const line = host.querySelector('.lb-drop-line');
        t.ok(!line.hidden && line.hasAttribute('data-invalid'), 'over a card the drop line is shown in its refused (danger) state');
        t.ok(/page root/.test(status().textContent) && status().getAttribute('data-kind') === 'warn', 'the status line gives the reason: ' + status().textContent);
        await release(p1);
        t.eq(builder.toHtml({ compact: true }), before, 'the refused drop leaves the model unchanged');
        t.ok(/page root/.test(status().textContent), 'the reason stays visible after the release');
        const hdr = surface().querySelector('pk-page-header'), p2 = at('pk-button', hdr); await t.settle();
        t.ok(/inside <pk-stack>/.test(status().textContent), 'a page header is not a free container: the zone under it is its parent, not its default slot');
        await release(p2);
        t.ok(!Object.keys(builder.getModel().nodes[0].slots[''][1].slots).length, 'nothing landed in the page header by a drop');
        builder.undo();
        builder.select(builder.getModel().nodes[0].slots[''][0].id); await t.settle();
        const zones = [...host.querySelectorAll('pk-select[data-role="parent"] option')].map(o => o.textContent);
        t.ok(!zones.some(z => /pk-card/.test(z)), 'Move into lists only valid zones');
        const header = builder.getModel().nodes[0].slots[''][1];
        builder.select(builder.getModel().nodes[0].slots[''][0].id); await t.settle();
        const into = [...host.querySelectorAll('pk-select[data-role="parent"] option')].map(o => o.value);
        t.ok(into.some(v => v === `${header.id}|title`) && !into.includes(`${header.id}|`), 'Move into offers the named slots of the page header, not its default slot');
        await release(at('pk-page-shell', surface())); await t.settle();
        t.eq(builder.getModel().nodes.length, 1, 'a page shell dropped on a non-empty page replaces the root');
        t.eq(builder.getModel().nodes[0].tag, 'pk-page-shell', 'the new root is the page shell');
        t.ok(/Replaced the page/.test(status().textContent) && /Undo/.test(status().textContent), 'the status line says the root was replaced and that undo restores it');
        builder.undo();
        t.eq(builder.toHtml({ compact: true }), before, 'undo restores the replaced page');
        builder.destroy();
    }],
    // Nesting phase of the layout builder workbench (#1997 part 1): drop zones at any depth, per slot, for palette drags and for existing nodes.
    ['layout builder nesting: a palette drag lands in the deepest container under the pointer (depth 2 and 3, a named slot), and undo takes it out again', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const host = t.stage('');
        const start = '<pk-stack><pk-card heading="A"><pk-stack><p>Deep</p></pk-stack><pk-button slot="footer">Go</pk-button></pk-card></pk-stack>';
        const builder = await mountLayoutBuilder(host, { html: start });
        await t.load(host);
        const pick = (pred) => { let found = null; const seek = list => { for (const n of list) { if (typeof n === 'string') continue; if (pred(n)) found = n; for (const l of Object.values(n.slots)) seek(l); } }; seek(builder.getModel().nodes); return found; };
        const kids = (node, slot = '') => (node.slots[slot] ?? []).filter(c => typeof c !== 'string').map(c => c.tag);
        const drop = async (tag, el, where) => {
            const r = el.getBoundingClientRect(), edge = where === 'edge', x = edge ? r.left + 4 : r.left + r.width / 2, y = where === 'bottom' ? r.bottom - 2 : edge ? r.top + 4 : r.top + r.height / 2;
            const b = host.querySelector(`.lb-palette pk-button[data-tag="${tag}"]`), br = b.getBoundingClientRect();
            b.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 51, clientX: br.left + 4, clientY: br.top + 4, button: 0, bubbles: true, composed: true }));
            window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 51, clientX: x, clientY: y, bubbles: true, composed: true })); await t.settle();
            window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 51, clientX: x, clientY: y, bubbles: true, composed: true })); await t.settle();
        };
        const surface = () => host.querySelector('pk-design-surface');
        await drop('pk-badge', surface().querySelector('pk-card pk-stack p'), 'bottom');
        t.eq(kids(pick(n => n.tag === 'pk-stack' && (n.slots[''] ?? []).some(c => c.tag === 'p'))).join(), 'p,pk-badge', 'depth 3: a leaf under the pointer drops into its container, after it');
        await drop('pk-alert', surface().querySelector('pk-card'), 'edge');
        t.ok(kids(pick(n => n.tag === 'pk-card')).includes('pk-alert'), 'depth 2: dropping on the card itself drops into its default slot');
        await drop('pk-badge', surface().querySelector('pk-card pk-button[slot=footer]'), 'middle');
        t.ok(kids(pick(n => n.tag === 'pk-card'), 'footer').includes('pk-badge'), 'dropping on a node of a named slot drops into that slot');
        builder.undo(); builder.undo(); builder.undo();
        t.eq(builder.toHtml({ compact: true }), start, 'undo takes the three drops out again');
        builder.destroy();
    }],
    ['layout builder nesting: the Move chip drags an existing node into a container at depth 2, reorders inside it, undo restores, and the export nests', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const host = t.stage('');
        const start = '<pk-stack><h2>Title</h2><pk-card heading="A"><p>One</p><p>Two</p></pk-card></pk-stack>';
        const builder = await mountLayoutBuilder(host, { html: start });
        await t.load(host);
        const surface = () => host.querySelector('pk-design-surface');
        const idOf = text => { let id = null; const seek = list => { for (const n of list) { if (typeof n === 'string') continue; if ((n.slots[''] ?? []).includes(text)) id = n.id; for (const l of Object.values(n.slots)) seek(l); } }; seek(builder.getModel().nodes); return id; };
        const move = async (id, el, where) => {
            builder.select(id); await t.settle();
            const chip = host.querySelector('pk-design-surface pk-button[data-node-action=drag]'); const cr = chip.getBoundingClientRect();
            const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = where === 'top' ? r.top + 2 : r.bottom - 2;
            chip.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 61, clientX: cr.left + 4, clientY: cr.top + 4, button: 0, bubbles: true, composed: true }));
            window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 61, clientX: x, clientY: y, bubbles: true, composed: true })); await t.settle();
            window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 61, clientX: x, clientY: y, bubbles: true, composed: true })); await t.settle();
        };
        await move(idOf('Title'), surface().querySelectorAll('pk-card p')[0], 'top');
        t.eq(builder.toHtml({ compact: true }), '<pk-stack><pk-card heading="A"><h2>Title</h2><p>One</p><p>Two</p></pk-card></pk-stack>', 'the heading moved into the card, before the first paragraph, and the export nests it');
        await move(idOf('Two'), surface().querySelector('pk-card h2'), 'top');
        t.eq(builder.toHtml({ compact: true }), '<pk-stack><pk-card heading="A"><p>Two</p><h2>Title</h2><p>One</p></pk-card></pk-stack>', 'a pointer drag reorders inside the container');
        builder.undo(); builder.undo();
        t.eq(builder.toHtml({ compact: true }), start, 'undo restores the original page');
        builder.select(idOf('Title')); await t.settle();
        t.ok(host.querySelector('pk-select[data-role=parent]'), 'the properties form offers Move into, the touch and screen-reader path');
        builder.destroy();
    }],
    // Bottom panel (#1997 step 5): Problems, Console and Events tabs in a bottom dock group, built on first show.
    ['layout builder bottom panel: the bottom group sits below the canvas at 1280 and is a tab strip at 375, Problems lists the model problems and a click selects the node, Console and Events are built only when first shown, the group collapses and restores', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const MODEL = { version: 1, seq: 3, nodes: [{ id: 'n1', tag: 'pk-card', props: { heading: 'A' }, slots: { '': ['two   spaces'] } }, { id: 'n2', tag: 'pk-badge', props: {}, slots: {} }] };
        const host = t.stage('');
        host.style.width = '1280px';
        const builder = await mountLayoutBuilder(host, { model: MODEL, onsave: () => {} });
        await t.load(host);
        const dock = host.querySelector('.lb > pk-dock');
        await until(() => dock.shadowRoot?.querySelector('pk-tab[value="problems"]'), 'the dock to draw the bottom group');
        await t.settle();
        const panel = id => host.querySelector('.lb-panel[slot="' + id + '"]');
        const tab = id => dock.shadowRoot.querySelector('pk-tab[value="' + id + '"]');
        const stage = document.getElementById('stage'), was = stage.style.left; stage.style.left = '0';
        try {
            await until(() => panel('problems').getBoundingClientRect().height > 0 && host.querySelector('pk-design-surface').getBoundingClientRect().height > 0, 'the bottom group and the canvas to be laid out'); await t.settle();
            const canvas = host.querySelector('pk-design-surface').getBoundingClientRect(), problems = panel('problems').getBoundingClientRect();
            t.ok(problems.width > 0 && problems.top >= canvas.bottom - 1, 'at 1280 the bottom group is below the canvas: problems top ' + problems.top + ', canvas bottom ' + canvas.bottom);
            t.eq(['problems', 'console', 'events', 'commands'].map(id => !!tab(id)).join(), 'true,true,true,true', 'the four tabs are in the bottom group');
            await until(() => panel('problems').hasAttribute('data-ready'), 'the Problems tab to be built');
            t.ok(!panel('console').hasAttribute('data-ready') && !panel('events').hasAttribute('data-ready') && panel('console').childElementCount === 0, 'Console and Events are not built before they are shown');
            const table = panel('problems').querySelector('pk-table');
            await until(() => table.shadowRoot?.querySelector('tr[data-pk-context]'), 'the Problems rows');
            const rows = [...table.shadowRoot.querySelectorAll('tr[data-pk-context]')];
            t.eq(rows.length, builder.getModel() && 1, 'Problems lists the one problem the model has: ' + rows.map(r => r.textContent.trim()).join(' | '));
            t.ok(/canonical form/.test(rows[0].textContent), 'the row carries the validator message');
            t.eq(builder.selection(), null, 'nothing is selected before the click');
            rows[0].click(); await t.settle();
            t.eq(builder.selection(), 'n1', 'clicking a problem selects the node it names');
            tab('console').click();
            await until(() => panel('console').hasAttribute('data-ready'), 'the Console tab to be built on first show');
            t.ok(!panel('events').hasAttribute('data-ready'), 'Events is still not built after Console was shown');
            t.ok(/Selected/.test(panel('console').querySelector('pk-table').getAttribute('rows')), 'the Console lists what the builder said');
            tab('events').click();
            await until(() => panel('events').hasAttribute('data-ready'), 'the Events tab to be built on first show');
            t.ok(/select/.test(panel('events').querySelector('pk-table').getAttribute('rows')), 'the Events tab lists the select event');
            const view = host.querySelector('pk-menu-item[data-action=bottom]');
            t.ok(view && panel('events').getBoundingClientRect().height > 0, 'View has the bottom panel toggle and the panel body is open');
            view.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })); await t.settle();
            t.ok(panel('events').getBoundingClientRect().height === 0, 'hiding collapses the bottom panel: no body is drawn');
            t.ok(host.querySelector('pk-design-surface').getBoundingClientRect().height >= canvas.height - 1, 'the canvas keeps (or gains) its height');
            view.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })); await t.settle();
            t.ok(panel('events').getBoundingClientRect().top >= canvas.bottom - 1 && panel('events').getBoundingClientRect().height > 0, 'restoring shows the bottom panel below the canvas again');
        } finally { stage.style.left = was; }
        builder.destroy();
        // Phone: one tab strip with the three bottom tabs after the others.
        const f = document.createElement('iframe');
        f.title = 'layout builder bottom panel, phone width'; f.style.width = '375px'; f.style.height = '640px'; f.style.border = '0';
        const base = new URL('../../', import.meta.url).href;
        t.stage('').append(f);
        f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base href="${base}"><link rel="stylesheet" href="plainkit.css"></head><body><div id="host"></div>`
            + `<script type="module">try { const { mountLayoutBuilder } = await import('./modules/layout-builder/layout-builder.js'); window.__b = await mountLayoutBuilder(document.getElementById('host'), { html: '<h2>One</h2>' }); window.__ready = true; } catch (error) { window.__error = String(error && error.stack || error); }</script></body></html>`;
        await until(() => f.contentWindow?.__ready || f.contentWindow?.__error, 'the layout builder to mount in the phone frame');
        if (f.contentWindow.__error) throw new Error(f.contentWindow.__error);
        const fd = f.contentDocument, pdock = fd.querySelector('.lb > pk-dock');
        await until(() => pdock.shadowRoot?.querySelector('[data-node="phone"] pk-tab'), 'the phone strip');
        await t.settle();
        const names = [...pdock.shadowRoot.querySelectorAll('[data-node="phone"] pk-tab')].map(x => x.textContent.trim());
        t.ok(names.slice(-5).join() === 'Problems,Console,Events,Commands,Terminal', 'on a phone the bottom panels are tabs of the one strip: ' + names.join());
        const strip = pdock.shadowRoot.querySelector('[data-node="phone"]').getBoundingClientRect();
        t.ok(strip.right <= 376 && strip.width > 0, 'the strip fits the phone width');
        const ptab = pdock.shadowRoot.querySelector('pk-tab[value="console"]');
        f.contentWindow.__b.select(f.contentWindow.__b.getModel().nodes[0].id);   // gives Console and Events something to list
        for (const id of ['console', 'events']) {
            const body = fd.querySelector('.lb-panel[slot="' + id + '"]');
            const rowH = () => { const tbl = body.querySelector('pk-table'), tr = tbl?.shadowRoot?.querySelector('tbody tr:not([data-empty])'); return tr && !/No rows/i.test(tr.textContent) ? tr.getBoundingClientRect().height : 0; };
            await switchDockTab(pdock, id, () => rowH() > 0, 'the ' + id + ' table to show a row with height on the phone strip');
            t.ok(rowH() > 0 && body.getBoundingClientRect().width > 0, id + ' panel shows a rendered table row on a phone: ' + rowH());
        }
    }],
    // Structure tree with slot rows and drag (#1997 step 3).
    ['layout builder structure: named slots are rows at depth+1 (an empty one is a drop row), a tree drag moves a node into a container or slot, a refusal shows its reason, Alt+arrows still reorder', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const host = t.stage('');
        const start = '<pk-stack><h2>Title</h2><pk-card heading="A"><p>One</p></pk-card><pk-card heading="B"><p>Two</p></pk-card></pk-stack>';
        const builder = await mountLayoutBuilder(host, { html: start });
        await t.load(host);
        const tree = () => host.querySelector('pk-tree'), status = () => host.querySelector('.lb-status');
        const rowOf = item => item.shadowRoot.querySelector('[part=row]').getBoundingClientRect();
        const items = () => [...tree().querySelectorAll('pk-tree-item')];
        const find = label => items().find(i => i.getAttribute('label') === label);
        const cardItem = items().find(i => /pk-card/.test(i.getAttribute('label')));
        const footer = [...cardItem.children].find(c => c.getAttribute('data-lb-slot') === 'footer');
        t.ok(footer && /empty/.test(footer.getAttribute('label')), 'an empty named slot (footer) is shown as a row under its card');
        const dock = host.querySelector('.lb > pk-dock'); await until(() => dock.shadowRoot?.querySelector('pk-tab[value="structure"]'), 'the dock tabs'); host.style.width = '1100px'; await t.load(dock.shadowRoot); const tab = dock.shadowRoot.querySelector('pk-tab[value="structure"]'); const stage = document.getElementById('stage'), was = stage.style.left; stage.style.left = '0';   // hit testing needs the stage on screen
        try {
        tab.click(); await until(() => tree().getBoundingClientRect().left > 0, 'the Structure panel to show'); await t.settle();
        const labelLeft = item => item.shadowRoot.querySelector('[part=label]').getBoundingClientRect().left;
        t.ok(labelLeft(footer) > labelLeft(cardItem) + 4, 'the slot row is indented below its container (depth+1, by rectangle): ' + labelLeft(footer) + ' vs ' + labelLeft(cardItem));
        const drag = async (from, to) => {
            const a = rowOf(from), b = rowOf(to), x = b.left + 20, y = b.top + b.height / 2;
            from.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 71, clientX: a.left + 20, clientY: a.top + a.height / 2, button: 0, bubbles: true, composed: true }));
            window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 71, clientX: x, clientY: y, bubbles: true, composed: true })); await t.settle();
            return async () => { window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 71, clientX: x, clientY: y, bubbles: true, composed: true })); await t.settle(); };
        };
        const html = () => builder.toHtml({ compact: true });
        let release = await drag(find('h2: Title'), footer);
        t.ok(footer.hasAttribute('data-lb-drop'), 'the slot row under the pointer is marked as the drop target: ' + items().map(i => i.getAttribute('label') + (i.hasAttribute('data-lb-drop') ? '*' : '')).join() + ' ' + JSON.stringify(footer.getBoundingClientRect()));
        await release();
        t.ok(/<pk-card heading="A"><p>One<\/p><h2[^>]*slot="footer"/.test(html()), 'dropping on the empty slot row inserts the node into that slot: ' + html());
        builder.undo(); await t.settle();
        t.eq(html(), start, 'undo restores the page');
        const cards = items().filter(i => /pk-card/.test(i.getAttribute('label')));
        release = await drag(find('h2: Title'), cards[1]); await release();
        t.ok(/<pk-card heading="B">.*<h2>Title<\/h2>/.test(html()), 'a tree drag onto a container row moves the node into it: ' + html());
        builder.undo(); await t.settle();
        release = await drag(items().find(i => /pk-card/.test(i.getAttribute('label'))), find('p: One')); await release();
        t.ok(/Cannot/.test(status().textContent) && status().getAttribute('data-kind') === 'warn', 'a refused placement shows the reason: ' + status().textContent);
        t.eq(html(), start, 'the refused drop changes nothing');
        builder.select(builder.getModel().nodes[0].slots[''][0].id); await t.settle();
        find('h2: Title').focus();
        tree().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, composed: true })); await t.settle();
        t.ok(html().indexOf('<h2>') > html().indexOf('heading="A"'), 'Alt+Down in the tree still reorders: ' + html());
        } finally { stage.style.left = was; }
        builder.destroy();
    }],
    ['layout builder nesting (375px): a node moves into a container by drag on a phone, and by the Move into list', async t => {
        const host = t.stage('');
        const f = document.createElement('iframe');
        f.title = 'layout builder, phone width'; f.style.width = '375px'; f.style.height = '640px'; f.style.border = '0';
        const base = new URL('../../', import.meta.url).href;
        host.append(f);
        f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base href="${base}"><link rel="stylesheet" href="plainkit.css"></head><body><div id="host"></div>`
            + `<script type="module">try { const { mountLayoutBuilder } = await import('./modules/layout-builder/layout-builder.js');`
            + `window.__builder = await mountLayoutBuilder(document.getElementById('host'), { html: '<h2>One</h2><pk-card heading="A"><p>Two</p></pk-card>' }); window.__ready = true;`
            + `} catch (error) { window.__error = String(error && error.stack || error); }</script></body></html>`;
        await until(() => f.contentWindow?.__ready || f.contentWindow?.__error, 'the layout builder to mount in the phone frame');
        const win = f.contentWindow, fdoc = f.contentDocument;
        if (win.__error) throw new Error(`mountLayoutBuilder failed in the phone frame: ${win.__error}`);
        const dock = fdoc.querySelector('.lb > pk-dock');
        await until(() => dock.shadowRoot?.querySelector('[data-node="phone"] pk-tab'), 'the dock to draw its phone strip');
        await switchDockTab(dock, 'canvas', () => fdoc.querySelector('pk-design-surface p')?.getBoundingClientRect().width > 0, 'the Canvas panel to show');
        await t.settle();
        win.__builder.select(win.__builder.getModel().nodes[0].id);
        const chip = await until(() => {
            const el = fdoc.querySelector('pk-design-surface pk-button[data-node-action=drag]');
            return el?.getBoundingClientRect().width >= 24 ? el : null;
        }, 'the Move chip to render');
        const cr = chip.getBoundingClientRect();
        t.ok(cr.width >= 24 && cr.height >= 24, 'the Move chip is on screen and usable');
        const p = fdoc.querySelector('pk-design-surface pk-card p').getBoundingClientRect();
        chip.dispatchEvent(new win.PointerEvent('pointerdown', { pointerId: 71, pointerType: 'touch', clientX: cr.left + 4, clientY: cr.top + 4, button: 0, bubbles: true, composed: true }));
        win.dispatchEvent(new win.PointerEvent('pointermove', { pointerId: 71, clientX: p.left + p.width / 2, clientY: p.bottom - 2, bubbles: true }));
        await t.settle();
        win.dispatchEvent(new win.PointerEvent('pointerup', { pointerId: 71, clientX: p.left + p.width / 2, clientY: p.bottom - 2, bubbles: true }));
        await t.settle();
        t.eq(win.__builder.toHtml({ compact: true }), '<pk-card heading="A"><p>Two</p><h2>One</h2></pk-card>', 'a touch drag nests the heading in the card');
        win.__builder.undo();
        win.__builder.select(win.__builder.getModel().nodes[0].id); await t.settle();
        const pickBox = fdoc.querySelector('pk-select[data-role=parent]');
        t.ok(pickBox, 'the Move into list is in the properties form');
        pickBox.value = `${win.__builder.getModel().nodes[1].id}|`;
        pickBox.dispatchEvent(new win.Event('change', { bubbles: true }));
        await t.settle();
        t.eq(win.__builder.toHtml({ compact: true }), '<pk-card heading="A"><p>Two</p><h2>One</h2></pk-card>', 'choosing the card in Move into nests the heading, no drag needed');
        win.__builder.destroy();
    }],

    // Bindings panel and interactive preview (#1997 step 7).
    ['layout builder bindings: in Preview a click on a built button collapses a built side nav (its width changes), in design the same click does nothing, and leaving Preview restores the design state without touching the model', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const MODEL = { version: 2, seq: 3, nodes: [
            { id: 'n1', tag: 'pk-side-nav', name: 'side', props: { label: 'Main' }, slots: { '': [{ id: 'n3', tag: 'pk-nav-item', props: { href: '#' }, slots: { '': ['Dashboard'] } }] } },
            { id: 'n2', tag: 'pk-button', name: 'toggleBtn', props: {}, on: { click: [{ do: 'set', target: '#side', prop: 'collapsed', value: 'toggle' }] }, slots: { '': ['Toggle'] } }] };
        const host = t.stage('');
        const builder = await mountLayoutBuilder(host, { model: { ...MODEL, seq: 4 } });
        await t.load(host);
        const surface = host.querySelector('pk-design-surface'), nav = () => surface.querySelector('pk-side-nav'), btn = () => surface.querySelector('[data-lb-id="n2"]');
        const before = JSON.stringify(builder.getModel());
        const width = () => nav().getBoundingClientRect().width;
        const w0 = width();
        t.ok(w0 > 0 && surface.part('page').inert, 'design mode: the page is inert (width ' + w0 + ')');
        const press = () => { const r = btn().getBoundingClientRect(); btn().dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); };
        press(); await t.settle();
        t.eq(width(), w0, 'design mode: the click does nothing to the side nav');
        t.eq(builder.preview(), false, 'Preview is off by default');
        host.querySelector('pk-button[data-preview]').click();
        await until(() => builder.preview() && !surface.part('page').inert, 'Preview to turn on');
        await t.settle();
        t.ok(host.querySelector('pk-button[data-preview]').getAttribute('aria-pressed') === 'true' || host.querySelector('pk-button[data-preview]').pressed, 'the toggle shows it is on');
        await until(() => { press(); return nav().collapsed === true; }, 'the click to collapse the side nav');
        await t.settle();
        t.ok(width() !== w0, 'Preview: the click changed the side nav width from ' + w0 + ' to ' + width());
        t.eq(JSON.stringify(builder.getModel()), before, 'the document is untouched by what the runner did');
        host.querySelector('pk-button[data-preview]').click();
        await until(() => !builder.preview(), 'Preview to turn off');
        await t.settle();
        t.eq(width(), w0, 'leaving Preview restores the design width');
        t.ok(surface.part('page').inert && !nav().collapsed, 'design is inert again and the property the runner set is reset');
        builder.destroy();
    }],

    ['layout builder bindings: the panel adds a binding to the model (toJson has on), Undo removes it, a binding the model refuses shows its problem inline, and every control is a native tab stop', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const host = t.stage('');
        const builder = await mountLayoutBuilder(host, { html: '<pk-button>Go</pk-button>' });
        await t.load(host);
        builder.select(builder.getModel().nodes[0].id);
        const box = () => host.querySelector('.lb-bind');
        host.querySelector('.lb-bindings pk-accordion-item').open = true;   // closed until the element has a binding
        await until(() => box().querySelector('[data-add]'), 'the Bindings section');
        await t.load(host);
        t.ok(box().getBoundingClientRect().width > 0, 'the Bindings section is drawn in Properties');
        t.eq(host.querySelector('.lb-bindings pk-accordion-item')?.getAttribute('heading'), 'Bindings', 'it is an accordion section');
        const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
        box().querySelector('[data-add]').click(); await t.settle();
        const on = () => builder.getModel().nodes[0].on;
        t.eq(JSON.stringify(on()), JSON.stringify({ click: [{ do: 'toast', message: 'Hello' }] }), 'Add a binding writes click -> toast to the model');
        t.eq(builder.getModel().version, 2, 'the document becomes version 2');
        t.ok(['event', 'do', 'message'].every(k => box().querySelector(`[data-row="0"] [data-k="${k}"]`)), 'the row has When, Do and Message controls');
        const doSel = box().querySelector('[data-row="0"] [data-k="do"]');
        doSel.value = 'call'; fire(doSel, 'change'); await t.settle();
        const alert = box().querySelector('.lb-bind-problem');
        t.ok(!alert.hidden && /method/.test(alert.textContent), 'a call without a method is refused and the reason is shown inline: ' + alert.textContent);
        t.ok(!JSON.stringify(on()).includes('call'), 'the model keeps the last valid binding');
        const method = box().querySelector('[data-row="0"] [data-k="method"]');
        method.value = 'focus'; fire(method, 'input'); await t.settle();
        t.ok(alert.hidden && on().click[0].method === 'focus', 'a valid method is accepted and the problem clears');
        builder.undo(); builder.undo(); await t.settle();
        t.ok(builder.getModel().nodes[0].on === undefined && builder.getModel().version === 1, 'Undo takes the binding out of the model again');
        t.ok(!box().querySelector('[data-row]'), 'and out of the panel');
        const ctl = box().querySelectorAll('pk-select, pk-input, pk-button');
        t.ok([...ctl].every(c => c.tabIndex >= 0 || c.shadowRoot), 'the panel uses only the SDK controls (no pointer-only path)');
        builder.destroy();
    }],

    ['layout builder bindings (375px): the Bindings section fits the phone width and Preview is reachable', async t => {
        const f = document.createElement('iframe');
        f.title = 'layout builder bindings, phone width'; f.style.width = '375px'; f.style.height = '640px'; f.style.border = '0';
        const base = new URL('../../', import.meta.url).href;
        t.stage('').append(f);
        f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base href="${base}"><link rel="stylesheet" href="plainkit.css"></head><body><div id="host"></div>`
            + `<script type="module">try { const { mountLayoutBuilder } = await import('./modules/layout-builder/layout-builder.js'); window.__b = await mountLayoutBuilder(document.getElementById('host'), { html: '<pk-button>Go</pk-button>' }); window.__ready = true; } catch (e) { window.__error = String(e && e.stack || e); }<\/script></body></html>`;
        await until(() => f.contentWindow?.__ready || f.contentWindow?.__error, 'the layout builder to mount in the phone frame');
        if (f.contentWindow.__error) throw new Error(f.contentWindow.__error);
        const fd = f.contentDocument, pdock = fd.querySelector('.lb > pk-dock');
        await until(() => pdock.shadowRoot?.querySelector('[data-node="phone"] pk-tab'), 'the phone strip');
        f.contentWindow.__b.select(f.contentWindow.__b.getModel().nodes[0].id);
        await until(() => fd.querySelector('.lb-bind [data-add]'), 'the Bindings section');
        pdock.shadowRoot.querySelector('pk-tab[value="properties"]').click();
        fd.querySelector('.lb-bindings pk-accordion-item').open = true;
        await t.settle();
        fd.querySelector('.lb-bind [data-add]').click(); await t.settle();
        const strip = pdock.getBoundingClientRect(), row = fd.querySelector('.lb-binding').getBoundingClientRect();
        t.ok(row.width > 0 && row.left >= strip.left - 1 && row.right <= strip.right + 1, 'a binding row fits inside the phone dock: ' + Math.round(row.left) + '..' + Math.round(row.right) + ' in ' + Math.round(strip.left) + '..' + Math.round(strip.right));
        t.ok(fd.documentElement.scrollWidth <= 376, 'the page does not scroll sideways');
        pdock.shadowRoot.querySelector('pk-tab[value="canvas"]').click(); await t.settle();
        const pv = fd.querySelector('pk-button[data-preview]').getBoundingClientRect();
        t.ok(pv.width >= 24 && pv.right <= 376, 'the Preview toggle is on screen at 375: ' + Math.round(pv.left) + '..' + Math.round(pv.right));
        f.contentWindow.__b.destroy();
    }],

    ['layout builder styles under the site CSP: the Styles panel changes --pk-card-radius (computed radius, design and Preview), Undo reverts, no style attribute is written and no CSP violation is logged', async t => {
        const f = document.createElement('iframe');
        f.title = 'layout builder under the site CSP'; f.style.width = '1100px'; f.style.height = '720px'; f.style.border = '0';
        t.stage('').append(f);
        f.src = new URL('./builder-csp-frame.html', import.meta.url).href;
        await until(() => f.contentWindow?.__ready || f.contentWindow?.__error, 'the builder to mount under the CSP');
        if (f.contentWindow.__error) throw new Error(f.contentWindow.__error);
        const w = f.contentWindow, fd = f.contentDocument, b = w.__b;
        const fire = (el, type) => el.dispatchEvent(new w.Event(type, { bubbles: true, composed: true }));
        const card = () => fd.querySelector('pk-design-surface pk-card');
        const radius = () => w.getComputedStyle(card().shadowRoot.querySelector('[part="card"]')).borderTopLeftRadius;
        await until(() => card()?.shadowRoot?.querySelector('[part="card"]'), 'the card to render');
        const before = radius();
        b.select(b.getModel().nodes[0].id);
        const sel = await until(() => fd.querySelector('.lb-styles [data-hook="--pk-card-radius"]'), 'the Styles section');
        t.eq(fd.querySelector('.lb-bindings pk-accordion-item:last-child')?.getAttribute('heading'), 'Styles', 'Styles is an accordion section in Properties');
        fd.querySelector('.lb-bindings pk-accordion-item:last-child').open = true;
        await t.settle();
        t.ok(sel.getBoundingClientRect().width > 0, 'the hook pick list is drawn');
        sel.value = '--radius-xl'; fire(sel, 'change'); await t.settle();
        t.eq(JSON.stringify(b.getModel().nodes[0].style), JSON.stringify({ '--pk-card-radius': 'var(--radius-xl)' }), 'the model holds the token reference');
        t.eq(b.getModel().version, 2, 'the document is version 2');
        const after = radius();
        t.ok(after !== before && after === '12px', 'the card radius changed through the panel: ' + before + ' -> ' + after);
        const attrs = () => [...fd.querySelectorAll('[style]')].filter(e => e.closest('pk-design-surface')).length + (/\sstyle\s*=/.test(b.toHtml()) ? 1 : 0) + (/\sstyle\s*=/.test(fd.querySelector('pk-code-block').textContent) ? 1 : 0);
        t.eq(attrs(), 0, 'no style attribute on the canvas, in the exported HTML or in the HTML tab');
        const sheets = fd.adoptedStyleSheets.concat(fd.querySelector('pk-design-surface').getRootNode().adoptedStyleSheets ?? []);
        t.ok(sheets.some(s => [...s.cssRules].some(r => r.selectorText === '[data-lb-id="' + b.getModel().nodes[0].id + '"]')), 'an adopted stylesheet carries the rule keyed by data-lb-id');
        fd.querySelector('pk-button[data-preview]').click(); await t.settle();
        t.ok(b.preview() && radius() === '12px', 'Preview shows the same radius');
        fd.querySelector('pk-button[data-preview]').click(); await t.settle();
        t.eq(radius(), '12px', 'and so does design after leaving Preview');
        const custom = fd.querySelector('.lb-styles [data-custom="name"]'), value = fd.querySelector('.lb-styles [data-custom="value"]');
        custom.value = '--pk-card-radius'; value.value = '4px';
        fd.querySelector('.lb-styles [data-set-custom]').click(); await t.settle();
        const problem = fd.querySelector('.lb-style-problem');
        t.ok(!problem.hidden && /token reference/.test(problem.textContent), 'a raw value is refused and the reason is shown inline: ' + problem.textContent);
        t.eq(b.getModel().nodes[0].style['--pk-card-radius'], 'var(--radius-xl)', 'the model keeps the last valid style');
        b.undo(); await t.settle();
        t.ok(b.getModel().nodes[0].style === undefined && radius() === before, 'Undo reverts the model and the computed radius: ' + radius());
        t.eq(JSON.stringify(w.__violations), '[]', 'no CSP violation was logged');
        t.ok([...fd.querySelectorAll('.lb-styles pk-select, .lb-styles pk-input, .lb-styles pk-button')].every(c => c.tabIndex >= 0 || c.shadowRoot), 'every control is a native tab stop');
        b.destroy();
    }],

    ['layout builder styles (375px): the Styles section fits the phone width', async t => {
        const f = document.createElement('iframe');
        f.title = 'layout builder styles, phone width'; f.style.width = '375px'; f.style.height = '640px'; f.style.border = '0';
        t.stage('').append(f);
        f.src = new URL('./builder-csp-frame.html', import.meta.url).href;
        await until(() => f.contentWindow?.__ready || f.contentWindow?.__error, 'the builder to mount in the phone frame');
        if (f.contentWindow.__error) throw new Error(f.contentWindow.__error);
        const w = f.contentWindow, fd = f.contentDocument, pdock = fd.querySelector('.lb > pk-dock');
        await until(() => pdock.shadowRoot?.querySelector('[data-node="phone"] pk-tab'), 'the phone strip');
        w.__b.select(w.__b.getModel().nodes[0].id);
        await until(() => fd.querySelector('.lb-styles [data-hook]'), 'the Styles section');
        await switchDockTab(pdock, 'properties', () => fd.querySelector('.lb-styles [data-hook="--pk-card-radius"]')?.getBoundingClientRect().width > 0, 'the Properties panel to show the Styles hook pick list');
        fd.querySelector('.lb-bindings pk-accordion-item:last-child').open = true;
        const selEl = await until(() => {
            const el = fd.querySelector('.lb-styles [data-hook="--pk-card-radius"]');
            return el?.getBoundingClientRect().width > 0 ? el : null;
        }, 'the Styles hook pick list to render');
        const strip = pdock.getBoundingClientRect(), sel = selEl.getBoundingClientRect();
        t.ok(sel.width > 0 && sel.left >= strip.left - 1 && sel.right <= strip.right + 1, 'the hook pick list fits inside the phone dock: ' + Math.round(sel.left) + '..' + Math.round(sel.right) + ' in ' + Math.round(strip.left) + '..' + Math.round(strip.right));
        t.ok(fd.documentElement.scrollWidth <= 376, 'the page does not scroll sideways');
        t.eq(JSON.stringify(w.__violations), '[]', 'no CSP violation was logged');
        w.__b.destroy();
    }],

    // Export bundle (#1997 step 9).
    ['layout builder export: the HTML tab shows the page markup with no inline style, Download makes page.html, page.css and page.bindings.json as Blobs behind download anchors, and a page with no bindings downloads one file', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const MODEL = { version: 2, seq: 4, nodes: [
            { id: 'n1', tag: 'pk-side-nav', name: 'side', props: { label: 'Main' }, slots: { '': [{ id: 'n3', tag: 'pk-nav-item', props: { href: '#' }, slots: { '': ['Dashboard'] } }] } },
            { id: 'n2', tag: 'pk-button', name: 'toggleBtn', props: {}, style: { '--pk-button-radius': 'var(--radius-lg)' }, on: { click: [{ do: 'set', target: '#side', prop: 'collapsed', value: 'toggle' }] }, slots: { '': ['Toggle'] } }] };
        const host = t.stage('');
        const builder = await mountLayoutBuilder(host, { model: MODEL });
        await t.load(host);
        const shown = host.querySelector('pk-code-block').textContent;
        t.ok(shown === builder.exportBundle()['page.html'] && shown.includes('<pk-side-nav') && !/\sstyle\s*=|\son[a-z]+\s*=/.test(shown), 'the HTML tab shows the page and no style or on* attribute');
        await switchDockTab(host.querySelector('.lb > pk-dock'), 'html', () => host.querySelector('pk-button[data-download]')?.getBoundingClientRect().width > 0, 'the HTML tab to show Download'); await t.settle();
        const btn = host.querySelector('pk-button[data-download]');
        t.ok(btn && btn.getBoundingClientRect().width > 0 && (btn.tabIndex >= 0 || btn.shadowRoot), 'Download is drawn and a native tab stop: ' + JSON.stringify(btn && [btn.getBoundingClientRect().width, btn.tabIndex, !!btn.shadowRoot]));
        const blobs = [], names = [], realBlob = URL.createObjectURL, realClick = HTMLAnchorElement.prototype.click;
        URL.createObjectURL = b => { blobs.push(b); return realBlob.call(URL, b); };
        HTMLAnchorElement.prototype.click = function () { if (this.hasAttribute('download')) names.push(this.getAttribute('download')); else realClick.call(this); };
        try {
            btn.click(); await t.settle();
            t.eq([...names].sort().join(','), 'page.bindings.json,page.css,page.html,pk-bindings.js', 'the four files are offered by name');
            const text = Object.fromEntries(await Promise.all(blobs.map(async (b, i) => [names[i], await b.text()])));
            t.ok(/data-pk-id="side"/.test(text['page.html']) && !/\sstyle\s*=|\son[a-z]+\s*=/.test(text['page.html'].replace(/"[^"]*"/g, '""')), 'page.html has handles and no style or on* attribute');
            t.ok(text['page.html'].includes('src="./pk-bindings.js"') && !/<script(?![^>]*src=)/.test(text['page.html']), 'the runner is a script reference, never inline');
            t.ok(/\[data-pk-id="toggleBtn"\] \{ --pk-button-radius: var\(--radius-lg\); \}/.test(text['page.css']), 'page.css holds the token rule keyed by the handle');
            t.ok(text['page.bindings.json'].includes('"toggleBtn"') && text['page.bindings.json'].includes('"toggle"'), 'page.bindings.json holds the on map');
            blobs.length = 0; names.length = 0;
            builder.setHtml('<pk-card heading="Plain"></pk-card>'); await t.settle();
            btn.click(); await t.settle();
            t.eq(names.join(','), 'page.html,pk-load.js', 'a page with pk-* elements but no bindings or styles downloads page.html and the loader');
            t.ok(!(await blobs[0].text()).includes('pk-bindings'), 'and references no runner');
        } finally { URL.createObjectURL = realBlob; HTMLAnchorElement.prototype.click = realClick; }
        builder.destroy();
    }],

    ['layout builder export (375px): Download is on screen in the HTML tab and the page does not scroll sideways', async t => {
        const f = document.createElement('iframe');
        f.title = 'layout builder export, phone width'; f.style.width = '375px'; f.style.height = '640px'; f.style.border = '0';
        const base = new URL('../../', import.meta.url).href;
        t.stage('').append(f);
        f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base href="${base}"><link rel="stylesheet" href="plainkit.css"></head><body><div id="host"></div>`
            + `<script type="module">try { const { mountLayoutBuilder } = await import('./modules/layout-builder/layout-builder.js'); window.__b = await mountLayoutBuilder(document.getElementById('host'), { html: '<pk-button>Go</pk-button>' }); window.__ready = true; } catch (e) { window.__error = String(e && e.stack || e); }<\/script></body></html>`;
        await until(() => f.contentWindow?.__ready || f.contentWindow?.__error, 'the layout builder to mount in the phone frame');
        if (f.contentWindow.__error) throw new Error(f.contentWindow.__error);
        const fd = f.contentDocument, pdock = fd.querySelector('.lb > pk-dock');
        await until(() => pdock.shadowRoot?.querySelector('[data-node="phone"] pk-tab'), 'the phone strip');
        await switchDockTab(pdock, 'html', () => fd.querySelector('pk-button[data-download]')?.shadowRoot && fd.querySelector('pk-button[data-download]').getBoundingClientRect().width > 0, 'the HTML tab to show Download'); await t.settle();
        const r = fd.querySelector('pk-button[data-download]').getBoundingClientRect();
        t.ok(r.width >= 24 && r.left >= 0 && r.right <= 376, 'Download is on screen at 375: ' + Math.round(r.left) + '..' + Math.round(r.right));
        t.ok(fd.documentElement.scrollWidth <= 376, 'the page does not scroll sideways');
        f.contentWindow.__b.destroy();
    }],
    ['layout builder export, static: the exported files (a committed copy of what bundleOf writes) run as a standalone page under the site CSP: the built button collapses the built side nav, page.css applies, no policy violation; a page with no bindings has no runner and no bindings file', async t => {
        const f = document.createElement('iframe');
        f.title = 'exported page under the site CSP'; f.style.width = '1100px'; f.style.height = '500px'; f.style.border = '0';
        t.stage('').append(f);
        f.src = new URL('./export-fixture/page.html', import.meta.url).href;
        await until(() => f.contentDocument?.readyState === 'complete' && f.contentDocument.querySelector('pk-side-nav')?.shadowRoot, 'the exported page to load and upgrade its elements');
        const w = f.contentWindow, fd = f.contentDocument, violations = [];
        fd.addEventListener('securitypolicyviolation', e => violations.push(e.violatedDirective + ' ' + (e.blockedURI || e.sample || '')));
        const nav = fd.querySelector('pk-side-nav'), btn = fd.querySelector('pk-button[data-pk-id="toggleBtn"]');
        const token = name => w.getComputedStyle(fd.documentElement).getPropertyValue(name).trim();
        t.ok(token('--radius-xl') !== '' && w.getComputedStyle(btn).getPropertyValue('--pk-button-radius').trim() === token('--radius-xl'), 'page.css applied: the button hook resolves to --radius-xl (' + token('--radius-xl') + ')');
        const width = () => nav.getBoundingClientRect().width, w0 = width();
        await until(() => { btn.click(); return nav.collapsed === true; }, 'the bound click to collapse the side nav');
        await until(() => width() !== w0, 'the side nav width to change from ' + w0);
        t.ok(width() !== w0, 'the side nav width changed from ' + w0 + ' to ' + width());
        t.eq(JSON.stringify(violations), '[]', 'no securitypolicyviolation after load');
        t.ok(!fd.querySelector('[style]') && ![...fd.querySelectorAll('*')].some(e => [...e.attributes].some(a => /^on/.test(a.name))), 'no style or on* attribute in the exported page');

        const { mountLayoutBuilder } = await dist('layout-builder');
        const builder = await mountLayoutBuilder(t.stage(''), { html: '<pk-card heading="Plain"></pk-card>' });
        t.eq(Object.keys(builder.exportBundle()).join(','), 'page.html,pk-load.js', 'a page with no bindings has no pk-bindings.js and no page.bindings.json, only the loader');
        builder.destroy();
        // A plain pk-* page (no bindings) is upgraded and styled by pk-load.js alone, under the same CSP.
        const p = document.createElement('iframe');
        p.title = 'exported plain page under the site CSP'; p.style.width = '600px'; p.style.height = '300px'; p.style.border = '0';
        t.stage('').append(p);
        p.src = new URL('./export-fixture-plain/page.html', import.meta.url).href;
        await until(() => p.contentDocument?.readyState === 'complete' && p.contentDocument.querySelector('pk-card')?.shadowRoot, 'the plain exported page to upgrade its card');
        const pd = p.contentDocument, pviolations = [];
        pd.addEventListener('securitypolicyviolation', e => pviolations.push(e.violatedDirective + ' ' + (e.blockedURI || e.sample || '')));
        t.ok(!!p.contentWindow.customElements.get('pk-card') && pd.querySelector('pk-card').shadowRoot.childElementCount > 0, 'pk-card is a defined custom element with a shadow tree in the plain exported page');
        t.ok(p.contentWindow.getComputedStyle(pd.querySelector('pk-card')).display !== 'inline', 'plainkit.css styles it');
        t.eq(JSON.stringify(pviolations), '[]', 'no securitypolicyviolation after load');
        t.ok(pd.querySelectorAll('script').length === 1 && pd.querySelector('script').getAttribute('src') === './pk-load.js', 'the only script is the pk-load.js reference');
    }],
    // Commands tab (#1997 step 10).
    ['layout builder commands: select, insert into, export html and undo run from the command line (keyboard only) and change the model or print structured lines, an unknown command prints an error, ArrowUp recalls history, Tab completes, hostile text stays text', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const MODEL = { version: 1, seq: 2, nodes: [{ id: 'n1', tag: 'pk-card', props: { heading: 'A' }, slots: {} }] };
        const host = t.stage('');
        host.style.width = '1280px';
        const builder = await mountLayoutBuilder(host, { model: MODEL });
        await t.load(host);
        const dock = host.querySelector('.lb > pk-dock');
        await until(() => dock.shadowRoot?.querySelector('pk-tab[value="commands"]'), 'the Commands tab');
        const panel = host.querySelector('.lb-panel[slot="commands"]');
        t.ok(!panel.hasAttribute('data-ready') && panel.childElementCount === 0, 'the Commands tab is not built before it is shown');
        const stage = document.getElementById('stage'), was = stage.style.left; stage.style.left = '0';
        try {
            dock.shadowRoot.querySelector('pk-tab[value="commands"]').click();
            await until(() => panel.hasAttribute('data-ready') && panel.querySelector('pk-input')?.shadowRoot?.querySelector('input'), 'the Commands tab to be built');
            const input = panel.querySelector('pk-input'), inner = input.shadowRoot.querySelector('input'), table = panel.querySelector('pk-table');
            const canvas = host.querySelector('pk-design-surface').getBoundingClientRect(), pr = panel.getBoundingClientRect();
            t.ok(pr.width > 0 && pr.top >= canvas.bottom - 1, 'the Commands panel is below the canvas at 1280');
            const key = k => inner.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }));
            const rows = () => JSON.parse(table.getAttribute('rows'));
            const run = async line => { inner.focus(); input.value = line; key('Enter'); await t.settle(); };
            await run('select n1');
            t.eq(builder.selection(), 'n1', 'select changes the selection');
            t.ok(rows().some(r => r.level === 'ok' && /selected/.test(r.text)), 'and prints an ok line');
            await run('insert pk-card into n1');
            t.ok(JSON.stringify(builder.getModel()).includes('"slots":{"":[{"id":"n2","tag":"pk-card"'), 'insert pk-card into n1 puts a card inside the card: ' + JSON.stringify(builder.getModel().nodes[0].slots));
            await run('export html');
            t.ok(rows().some(r => r.level === 'out' && /<pk-card/.test(r.text)), 'export html prints the markup lines');
            await run('frobnicate');
            t.ok(rows().some(r => r.level === 'error' && /unknown command "frobnicate"/.test(r.text)), 'an unknown command prints an error line');
            const before = JSON.stringify(builder.getModel());
            await run('insert pk-app-shell into n1');
            t.ok(rows().some(r => r.level === 'error' && /page root|cannot go/.test(r.text)) && JSON.stringify(builder.getModel()) === before, 'a refused placement prints an error and leaves the model');
            await run('undo');
            t.ok(!JSON.stringify(builder.getModel()).includes('"id":"n2"'), 'undo takes the inserted card out');
            input.value = ''; key('ArrowUp'); await t.settle();
            t.eq(input.value, 'undo', 'ArrowUp recalls the last command');
            key('ArrowUp'); await t.settle();
            t.eq(input.value, 'insert pk-app-shell into n1', 'ArrowUp again goes further back');
            key('ArrowDown'); await t.settle();
            t.eq(input.value, 'undo', 'ArrowDown comes forward');
            input.value = 'sel'; key('Tab'); await t.settle();
            t.eq(input.value, 'select ', 'Tab completes a command name');
            input.value = 'insert pk-car'; key('Tab'); await t.settle();
            t.eq(input.value, 'insert pk-card', 'Tab completes the common start of the element tags in the API');
            await run('select <img src=x onerror=alert(1)>');
            t.ok(!panel.querySelector('img') && !table.shadowRoot.querySelector('img') && rows().some(r => r.text.includes('<img')), 'hostile text is printed as text and builds no element');
            const last = table.shadowRoot.querySelector('tbody tr:last-child')?.getBoundingClientRect();
            t.ok(last && last.height > 0, 'the output table draws its rows');
        } finally { stage.style.left = was; }
        builder.destroy();
    }],
    ['layout builder bottom group size: at 1280 the bottom group content is at least 150px high and shows 3 Commands output rows after help, and Hide then Show bottom panel keeps the size', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const host = t.stage('');
        host.style.width = '1280px';
        const builder = await mountLayoutBuilder(host, { model: { version: 1, seq: 2, nodes: [{ id: 'n1', tag: 'pk-card', props: { heading: 'A' }, slots: {} }] }, height: '34rem' });
        await t.load(host);
        const dock = host.querySelector('.lb > pk-dock');
        await until(() => dock.shadowRoot?.querySelector('pk-tab[value="commands"]'), 'the Commands tab');
        const panel = host.querySelector('.lb-panel[slot="commands"]');
        const stage = document.getElementById('stage'), was = stage.style.left; stage.style.left = '0';
        try {
            const tabEl = dock.shadowRoot.querySelector('pk-tab[value="commands"]');
            await until(() => tabEl.shadowRoot && host.querySelector('.lb-panel[slot="problems"]').hasAttribute('data-ready'), 'the bottom group to be ready'); tabEl.click();
            await until(() => panel.querySelector('pk-input')?.shadowRoot?.querySelector('input'), 'the command input');
            const input = panel.querySelector('pk-input');
            input.value = 'help'; input.shadowRoot.querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true })); await t.settle();
            const table = panel.querySelector('pk-table');
            await until(() => table.shadowRoot?.querySelectorAll('tbody tr[data-pk-context]').length >= 3, 'the output rows');
            const height = () => panel.getBoundingClientRect().height, dockH = dock.getBoundingClientRect().height;
            t.ok(height() >= 150, 'the bottom group content is at least 150px high: ' + Math.round(height()) + ' of a ' + Math.round(dockH) + 'px dock');
            const visible = () => { const p = panel.getBoundingClientRect(); return [...table.shadowRoot.querySelectorAll('tbody tr[data-pk-context]')].filter(r => { const b = r.getBoundingClientRect(); return b.height > 0 && b.top >= p.top - 1 && b.bottom <= p.bottom + 1; }).length; };
            t.ok(visible() >= 3, 'at least three output rows are fully visible: ' + visible());
            const before = height();
            const view = host.querySelector('pk-menu-item[data-action=bottom]');
            view.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })); await t.settle();
            view.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })); await t.settle();
            t.ok(Math.abs(height() - before) <= 2 && height() >= 150, 'Hide then Show keeps the size: ' + Math.round(before) + ' then ' + Math.round(height()));
        } finally { stage.style.left = was; }
        builder.destroy();
    }],
    ['layout builder commands (375px): the Commands tab fits the phone width, the command line is reachable and help prints', async t => {
        const f = document.createElement('iframe');
        f.title = 'layout builder commands, phone width'; f.style.width = '375px'; f.style.height = '640px'; f.style.border = '0';
        const base = new URL('../../', import.meta.url).href;
        t.stage('').append(f);
        f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base href="${base}"><link rel="stylesheet" href="plainkit.css"></head><body><div id="host"></div>`
            + `<script type="module">try { const { mountLayoutBuilder } = await import('./modules/layout-builder/layout-builder.js'); window.__b = await mountLayoutBuilder(document.getElementById('host'), { html: '<pk-button>Go</pk-button>' }); window.__ready = true; } catch (error) { window.__error = String(error && error.stack || error); }</script></body></html>`;
        await until(() => f.contentWindow?.__ready || f.contentWindow?.__error, 'the layout builder to mount in the phone frame');
        if (f.contentWindow.__error) throw new Error(f.contentWindow.__error);
        const fd = f.contentDocument, pdock = fd.querySelector('.lb > pk-dock');
        await until(() => pdock.shadowRoot?.querySelector('[data-node="phone"] pk-tab[value="commands"]') && fd.querySelector('.lb-panel[slot="problems"]').hasAttribute('data-ready'), 'the phone strip and first bottom tab');
        const panel = fd.querySelector('.lb-panel[slot="commands"]');
        await switchDockTab(pdock, 'commands', () => panel.hasAttribute('data-ready') && panel.querySelector('pk-input')?.shadowRoot?.querySelector('input'), 'the Commands tab to be built and input upgraded');
        const input = panel.querySelector('pk-input'), inner = input.shadowRoot.querySelector('input');
        input.value = 'help'; inner.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true })); await t.settle();
        const strip = pdock.getBoundingClientRect(), ir = input.getBoundingClientRect(), tr = panel.querySelector('pk-table').getBoundingClientRect();
        t.ok(ir.width > 0 && ir.left >= strip.left - 1 && ir.right <= strip.right + 1, 'the command line fits inside the phone dock: ' + Math.round(ir.left) + '..' + Math.round(ir.right));
        t.ok(tr.width > 0 && tr.right <= strip.right + 1, 'the output table fits the phone width');
        t.ok(JSON.parse(panel.querySelector('pk-table').getAttribute('rows')).some(r => /select <name\|id>/.test(r.text)), 'help printed the command list');
        t.ok(fd.documentElement.scrollWidth <= 376, 'the page does not scroll sideways');
        f.contentWindow.__b.destroy();
    }],
    // .pkscript (#1997 step 11).
    ['layout builder pkscript: a bound button toggles a side nav: click then expect passes with one line per step and a summary, a failing expect prints expected and actual, a hostile target is refused, and the document is byte-identical afterwards', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const MODEL = { version: 2, seq: 4, nodes: [
            { id: 'n1', tag: 'pk-side-nav', name: 'side', props: { label: 'Main' }, slots: { '': [{ id: 'n3', tag: 'pk-nav-item', props: { href: '#' }, slots: { '': ['Dashboard'] } }] } },
            { id: 'n2', tag: 'pk-button', name: 'toggleBtn', props: {}, on: { click: [{ do: 'set', target: '#side', prop: 'collapsed', value: 'toggle' }] }, slots: { '': ['Toggle'] } }] };
        const host = t.stage('');
        host.style.width = '1280px';
        const builder = await mountLayoutBuilder(host, { model: MODEL, height: '34rem' });
        await t.load(host);
        const dock = host.querySelector('.lb > pk-dock');
        await until(() => dock.shadowRoot?.querySelector('pk-tab[value="commands"]'), 'the Commands tab');
        const panel = host.querySelector('.lb-panel[slot="commands"]');
        const stage = document.getElementById('stage'), was = stage.style.left; stage.style.left = '0';
        try {
            const tabEl = dock.shadowRoot.querySelector('pk-tab[value="commands"]');
            await until(() => tabEl.shadowRoot && host.querySelector('.lb-panel[slot="problems"]').hasAttribute('data-ready'), 'the bottom group to be ready'); tabEl.click();
            await until(() => panel.querySelector('pk-input')?.shadowRoot?.querySelector('input'), 'the command input');
            const cmd = panel.querySelector('pk-input');
            const show = async () => { cmd.value = 'script'; cmd.shadowRoot.querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true })); await until(() => panel.querySelector('pk-button[data-run-script]')?.shadowRoot?.querySelector('button') && !panel.querySelector('.lb-script').hidden, 'the script box'); };
            const area = panel.querySelector('pk-textarea'), btn = panel.querySelector('pk-button[data-run-script]'), table = panel.querySelector('pk-table');
            const rows = () => JSON.parse(table.getAttribute('rows'));
            const before = JSON.stringify(builder.getModel());
            const run = async (script, done) => {
                await show();
                area.value = script;
                btn.shadowRoot.querySelector('button').focus();
                t.ok(btn.shadowRoot.querySelector('button').tabIndex >= 0 && btn.getBoundingClientRect().width > 0, 'Run script is a visible tab stop');
                btn.shadowRoot.querySelector('button').click();
                await until(() => rows().some(r => done.test(r.text)), 'the script result ' + done);
            };
            await run('click toggleBtn\nexpect side collapsed is true', /^passed: 2 steps/);
            let texts = rows().map(r => r.text).reverse();
            t.ok(texts.includes('1. click toggleBtn') && texts.includes('2. expect side collapsed is true') && rows().filter(r => r.level === 'ok').length >= 3, 'one ok line per step and a summary: ' + JSON.stringify(texts));
            t.eq(JSON.stringify(builder.getModel()), before, 'the document is byte-identical after a passing run');
            t.eq(builder.preview(), false, 'Preview is back off');
            t.ok(panel.querySelector('.lb-script').hidden, 'the script box hides again so the results keep the room');
            await run('click toggleBtn\nexpect side collapsed is false', /failed at step 2 of 2/);
            t.ok(rows().some(r => r.level === 'error' && /expected "false", got "true"/.test(r.text)), 'the failing expect prints expected and actual');
            t.eq(JSON.stringify(builder.getModel()), before, 'and the document is unchanged');
            await run('click [onclick]', /^not run: /);
            t.ok(rows().some(r => /not an element name/.test(r.text)) && !panel.querySelector('[onclick]'), 'a hostile target is refused as text');
            const last = table.shadowRoot.querySelector('tbody tr[data-pk-context]')?.getBoundingClientRect(), pr = panel.getBoundingClientRect();
            t.ok(last && last.height > 0 && last.bottom <= pr.bottom + 1, 'the newest result row is visible in the panel');
        } finally { stage.style.left = was; }
        builder.destroy();
    }],
    ['layout builder pkscript (375px): the Script box and its results fit the phone width and a script runs', async t => {
        const f = document.createElement('iframe');
        f.title = 'layout builder pkscript, phone width'; f.style.width = '375px'; f.style.height = '640px'; f.style.border = '0';
        const base = new URL('../../', import.meta.url).href;
        t.stage('').append(f);
        f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base href="${base}"><link rel="stylesheet" href="plainkit.css"></head><body><div id="host"></div>`
            + `<script type="module">try { const { mountLayoutBuilder } = await import('./modules/layout-builder/layout-builder.js'); window.__b = await mountLayoutBuilder(document.getElementById('host'), { model: { version: 2, seq: 3, nodes: [{ id: 'n1', tag: 'pk-side-nav', name: 'side', props: { label: 'Main' }, slots: {} }, { id: 'n2', tag: 'pk-button', name: 'go', props: {}, on: { click: [{ do: 'set', target: '#side', prop: 'collapsed', value: 'toggle' }] }, slots: { '': ['Go'] } }] } }); window.__ready = true; } catch (e) { window.__error = String(e && e.stack || e); }</` + `script></body></html>`;
        await until(() => f.contentWindow?.__ready || f.contentWindow?.__error, 'the layout builder to mount in the phone frame');
        if (f.contentWindow.__error) throw new Error(f.contentWindow.__error);
        const fd = f.contentDocument, pdock = fd.querySelector('.lb > pk-dock');
        await until(() => pdock.shadowRoot?.querySelector('[data-node="phone"] pk-tab[value="commands"]') && fd.querySelector('.lb-panel[slot="problems"]').hasAttribute('data-ready'), 'the dock to report tab changes');
        const panel = fd.querySelector('.lb-panel[slot="commands"]');
        await switchDockTab(pdock, 'commands', () => panel.hasAttribute('data-ready') && panel.querySelector('pk-input')?.shadowRoot?.querySelector('input'), 'the Commands tab to be built and input upgraded');
        const cmd = panel.querySelector('pk-input');
        cmd.value = 'script'; cmd.shadowRoot.querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
        await until(() => !panel.querySelector('.lb-script').hidden && panel.querySelector('pk-button[data-run-script]')?.shadowRoot?.querySelector('button'), 'the script box');
            const area = panel.querySelector('pk-textarea'), btn = panel.querySelector('pk-button[data-run-script]'), table = panel.querySelector('pk-table');
        const a0 = area.getBoundingClientRect(), b0 = btn.getBoundingClientRect();
        area.value = 'click go\nexpect side collapsed is true';
        btn.shadowRoot.querySelector('button').click();
        await until(() => JSON.parse(table.getAttribute('rows')).some(r => /^passed: 2 steps/.test(r.text)), 'the script to pass');
        await until(() => table.shadowRoot?.querySelector('tbody tr[data-pk-context]'), 'a rendered result row');
        const strip = pdock.getBoundingClientRect(), a = a0, b = b0, tr = table.getBoundingClientRect();
        t.ok(a.width > 0 && a.left >= strip.left - 1 && a.right <= strip.right + 1 && b.right <= strip.right + 1 && tr.right <= strip.right + 1, 'the script box, button and results fit the phone width: strip ' + [strip.left, strip.right] + ' area ' + [a.left, a.right] + ' btn ' + [b.left, b.right] + ' table ' + [tr.left, tr.right]);
        t.ok(fd.documentElement.scrollWidth <= 376, 'the page does not scroll sideways');
        f.contentWindow.__b.destroy();
    }],
    // The Terminal tab (#1997 step 13), against a real dev host that scripts/attest-browser.mjs starts for the run (?devhost=<port>.<token>; tasks greet, hostile, wait).
    ['layout builder terminal: two sessions, switch and close; output is text (an escape sequence and an HTML string create no element); the session list ends the splitter at 1280 and 375', async t => {
        const { mountLayoutBuilder } = await dist('layout-builder');
        const hostInfo = new URLSearchParams(location.search).get('devhost');
        if (!hostInfo) throw new Error('no dev host: run this case with node scripts/attest-browser.mjs, which starts one');
        const [port, token] = [hostInfo.split('.')[0], hostInfo.slice(hostInfo.indexOf('.') + 1)];
        for (const width of [1280, 375]) {
            const host = t.stage('');
            host.style.width = width + 'px';
            const builder = await mountLayoutBuilder(host, { html: '<h2>One</h2>', onsave: () => {} });
            await t.load(host);
            const dock = host.querySelector('.lb > pk-dock');
            await until(() => dock.shadowRoot?.querySelector('pk-tab[value="terminal"]'), 'the Terminal tab');
            dock.shadowRoot.querySelector('pk-tab[value="terminal"]').click();
            const panel = await until(() => host.querySelector('.lb-panel[slot="terminal"][data-ready]'), 'the Terminal panel');
            await t.load(panel);
            const q = sel => panel.querySelector(sel);
            t.ok(/Not connected/.test(q('pk-toolbar').getAttribute('note')) && /--terminal/.test(q('[data-help]').textContent), 'before connecting the panel says how to start the host at ' + width);
            const fill = (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true, composed: true })); };
            // No host answers on a closed port: the panel stays "not connected".
            fill(q('[data-address]'), '127.0.0.1:1'); fill(q('[data-token]'), 'nope'); q('[data-connect]').click();
            await until(() => /Not connected/.test(q('pk-toolbar').getAttribute('note')) && !q('[data-token]').value, 'the refusal');
            t.ok(q('[data-new]').hasAttribute('disabled'), 'nothing can be started without a host');
            fill(q('[data-address]'), 'ws://example.com:80'); fill(q('[data-token]'), token); q('[data-connect]').click();
            t.ok(/Not connected/.test(q('pk-toolbar').getAttribute('note')), 'a non-loopback address is refused before anything is sent');
            fill(q('[data-address]'), '127.0.0.1:' + port); fill(q('[data-token]'), token); q('[data-connect]').click();
            await until(() => q('pk-toolbar').getAttribute('note') === 'Connected', 'the connection');
            t.eq(q('[data-token]').value, '', 'the token is not kept in its field');
            t.ok(!JSON.stringify(Object.entries(localStorage)).includes(token) && !JSON.stringify(Object.entries(sessionStorage)).includes(token), 'the token is in no storage');
            const menu = [...q('[data-new]').querySelectorAll('[data-value]')].map(b => b.dataset.value);
            t.eq(menu.sort().join(), 'greet,hostile,wait', 'the new-task menu is the hosts own task list');
            const choose = name => q('[data-new]').dispatchEvent(new CustomEvent('pk-split-select', { detail: { value: name, label: name }, bubbles: true }));
            const out = () => q('[data-output]');
            choose('greet');
            await until(() => /hello from the host/.test(out().textContent), 'the first output');
            choose('hostile');
            await until(() => /<img src=x/.test(out().textContent), 'the hostile output');
            t.ok(!out().querySelector('*') && !window.__pwned, 'an HTML string and an escape sequence are text: no element was created, nothing ran');
            t.ok(/onerror/.test(out().textContent), 'the markup shows as text');
            const items = () => [...q('[data-sessions]').querySelectorAll('[data-session]')];
            t.eq(items().length, 2, 'two sessions are listed');
            items()[0].click();
            t.ok(/hello from the host/.test(out().textContent) && !/<img/.test(out().textContent), 'switching shows the other sessions output');
            const sr = q('pk-splitter').getBoundingClientRect(), lr = q('[data-sessions]').getBoundingClientRect(), or = out().getBoundingClientRect();
            t.ok(lr.width > 0 && lr.left >= or.right - 1 && lr.right <= sr.right + 1, 'the session list sits at the end of the splitter at ' + width + ': ' + JSON.stringify([or.right, lr.left, lr.right, sr.right]));
            t.ok(sr.width <= width + 1 && panel.scrollWidth <= panel.clientWidth + 1, 'nothing overflows sideways at ' + width);
            q('[data-close]').click();
            t.eq(items().length, 1, 'close removes the session');
            t.ok(/<img/.test(out().textContent), 'and the other one is shown');
            choose('wait');
            await until(() => /waiting/.test(out().textContent), 'the waiting task');
            q('[data-close]').click();
            await t.settle();
            t.eq(items().length, 1, 'closing a running task removes it too');
            builder.destroy();
        }
    }],
];
