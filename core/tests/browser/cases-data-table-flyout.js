// Browser cases for the filter flyout plumbing (#1939, PR 1): with filterPanel set the open panel is placed against the table area
// (its top is the area's top, below the toolbar) and the rows do not move; unset, the panel stays inline and pushes the rows down.
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what) => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await wait(50); } throw new Error(`timed out waiting for ${what}`); };
const filters = '[{"key":"channel","type":"select","label":"Channel","options":["a","b"]},{"key":"note","type":"text","label":"Note"}]';

async function mount(t, attrs, width = 1000, { dir = '', height = 0, fields = filters } = {}) {
    const box = await t.mount(`<div ${dir ? `dir="${dir}" ` : ''}style="inline-size:${width}px${height ? `;block-size:${height}px;display:flex;flex-direction:column` : ''}"><pk-data-table columns='[{"key":"sku","label":"SKU"}]' page-size="5" filters='${fields}' ${attrs}></pk-data-table></div>`);
    const el = box.firstElementChild;
    await Promise.all(['pk-table', 'pk-pagination', 'pk-table-filters'].map(n => customElements.whenDefined(n)));
    el.load = async () => ({ rows: [{ id: 1, sku: 'A' }, { id: 2, sku: 'B' }], total: 2 });
    el.refresh();
    const f = el.part('filters');
    await until(() => f.children.length > 0, 'the filter controls');
    await t.settle();
    const row = () => el.part('table').shadowRoot.querySelector('tbody tr');
    await until(row, 'a row');
    return { el, f, area: el.shadowRoot.querySelector('[part="area"]'), panel: f.shadowRoot.querySelector('[part="panel"]'), row, top: () => row().getBoundingClientRect().top };
}

export const dataTableFlyoutCases = [
    ['data-table filterPanel flyout: the open panel sits at the table area (top equal, inside it) and the rows do not move (#1939)', async t => {
        const m = await mount(t, 'filter-panel="flyout"'), before = m.top();
        t.ok(m.area?.contains(m.el.part('table')), 'the table is inside [part=area]');
        t.eq(m.f.getAttribute('placement'), 'start', 'the flyout sets placement=start on the filters');
        m.f.toggle(true); await t.settle(); await wait(400); // past the slide-in
        const a = m.area.getBoundingClientRect(), p = m.panel.getBoundingClientRect();
        t.ok(p.height > 0, 'the panel is drawn');
        t.ok(Math.abs(p.top - a.top) <= 1, `panel top ${p.top} is the area top ${a.top}`);
        t.ok(Math.abs(p.left - a.left) <= 1 && p.right <= a.right + 1, 'panel starts at the area start and stays inside its width');
        t.ok(Math.abs(m.top() - before) <= 1, `rows did not move (${before} -> ${m.top()})`);
    }],
    ['data-table flyout: rows beneath stay clickable outside the panel, none reflow, Escape closes and returns focus to the trigger, aria-expanded and aria-controls follow (#1939)', async t => {
        const m = await mount(t, 'filter-panel="flyout"'), before = m.row().getBoundingClientRect(), trigger = m.f.shadowRoot.querySelector('[part="trigger"]');
        t.eq(m.panel.id, trigger.getAttribute('aria-controls'), 'the trigger controls the panel');
        trigger.click(); await t.settle(); await wait(400);
        t.eq(trigger.getAttribute('aria-expanded'), 'true', 'aria-expanded is true while open');
        const r0 = m.row().getBoundingClientRect(), p0 = m.panel.getBoundingClientRect();
        const stage = document.getElementById('stage'), was = stage.style.left; stage.style.left = '0'; // hit testing needs the stage on screen
        try {
        const r = m.row().getBoundingClientRect(), p = m.panel.getBoundingClientRect();
        t.ok(r0.left === before.left && r0.top === before.top && r0.width === before.width && r0.height === before.height, 'the row rect is identical open and closed');
        const x = (p.right + r.right) / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
        t.ok(p.right < r.right - 20, `the panel (right ${Math.round(p.right)}) leaves the row's end uncovered`);
        t.ok(hit && !hit.closest?.('pk-table-filters') && (hit.closest('pk-data-table') === m.el || hit === m.el), `a point on the row beside the panel hits the table, not the panel (hit ${hit?.localName}, x ${Math.round(x)} y ${Math.round(y)}, panel ${Math.round(p.left)}-${Math.round(p.right)}, row ${Math.round(r.left)}-${Math.round(r.right)})`);
        } finally { stage.style.left = was; }
        m.f.focus(); m.f.shadowRoot.querySelector('[part="close"]').focus();
        m.f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
        await t.settle();
        t.ok(!m.f.open && m.panel.hidden, 'Escape closes the panel');
        t.eq(m.f.shadowRoot.activeElement, trigger, 'focus returns to the Filters trigger');
        t.eq(trigger.getAttribute('aria-expanded'), 'false', 'aria-expanded is false again');
    }],
    ['data-table flyout: 40 fields at a short area, the panel stays inside the area, its body scrolls, Close and Clear filters stay reachable (#1939)', async t => {
        const many = JSON.stringify(Array.from({ length: 40 }, (_, i) => ({ key: 'f' + i, type: 'text', label: 'Field ' + i })));
        const m = await mount(t, 'filter-panel="flyout"', 1000, { height: 420, fields: many });
        m.f.toggle(true); await t.settle(); await wait(400);
        const a = m.area.getBoundingClientRect(), p = m.panel.getBoundingClientRect(), body = m.panel.querySelector('[part="body"]') ?? m.f.shadowRoot.querySelector('[part="body"]');
        t.ok(p.bottom <= a.bottom + 1 && p.top >= a.top - 1, `panel ${Math.round(p.top)}-${Math.round(p.bottom)} is inside the area ${Math.round(a.top)}-${Math.round(a.bottom)}`);
        t.ok(body.scrollHeight > body.clientHeight + 20, 'the body scrolls on its own');
        for (const part of ['close', 'clear']) { const b = m.f.shadowRoot.querySelector(`[part="${part}"]`).getBoundingClientRect(); t.ok(b.top >= a.top - 1 && b.bottom <= a.bottom + 1, `${part} is inside the area`); }
    }],
    ['data-table flyout in right to left: the panel starts at the area inline-start (right) edge (#1939)', async t => {
        const m = await mount(t, 'filter-panel="flyout"', 1000, { dir: 'rtl' });
        m.f.toggle(true); await t.settle(); await wait(400);
        const a = m.area.getBoundingClientRect(), p = m.panel.getBoundingClientRect();
        t.ok(Math.abs(p.right - a.right) <= 1 && p.left >= a.left - 1, `panel right ${Math.round(p.right)} is the area right ${Math.round(a.right)}`);
    }],
    ['data-table filterPanel flyout-end: the panel is flush with the area inline-end edge, scrolls on overflow, the actions stay on the toolbar row, and right to left mirrors it (#2039)', async t => {
        const many = JSON.stringify(Array.from({ length: 40 }, (_, i) => ({ key: 'f' + i, type: 'text', label: 'Field ' + i })));
        for (const dir of ['', 'rtl']) {
            const m = await mount(t, 'filter-panel="flyout-end"', 1000, { dir, height: 420, fields: many });
            const act = document.createElement('button'); act.slot = 'actions'; act.textContent = 'Actions'; m.el.append(act); await t.settle();
            const tb = m.el.shadowRoot.querySelector('[part="toolbar"]'), before = act.getBoundingClientRect();
            t.eq(m.f.getAttribute('placement'), 'end', 'flyout-end sets placement=end');
            m.f.toggle(true); await t.settle(); await wait(400);
            const a = m.area.getBoundingClientRect(), p = m.panel.getBoundingClientRect(), body = m.f.shadowRoot.querySelector('[part="body"]'), tbr = tb.getBoundingClientRect(), after = act.getBoundingClientRect();
            const label = dir || 'ltr';
            t.ok(dir ? Math.abs(p.left - a.left) <= 1 && p.right <= a.right + 1 : Math.abs(p.right - a.right) <= 1 && p.left >= a.left - 1, `${label}: panel ${Math.round(p.left)}-${Math.round(p.right)} is flush with the area ${Math.round(a.left)}-${Math.round(a.right)} inline-end edge`);
            t.ok(p.bottom <= a.bottom + 1 && p.top >= a.top - 1, `${label}: panel stays inside the area vertically`);
            t.ok(body.scrollHeight > body.clientHeight + 20, `${label}: the body scrolls on overflow`);
            t.ok(after.top === before.top && after.left === before.left && after.bottom <= tbr.bottom + 1, `${label}: the actions stay on the toolbar row`);
        }
    }],
    ['data-table flyout: opening runs a slide-in animation from the inline-start edge, and a reduced-motion rule switches it off (#1939)', async t => {
        const m = await mount(t, 'filter-panel="flyout"');
        m.f.toggle(true); await t.settle();
        t.ok(getComputedStyle(m.panel).animationName !== 'none', `the open panel animates (${getComputedStyle(m.panel).animationName})`);
        const css = await (await fetch(new URL('../../elements/table-filters/table-filters.css', import.meta.url))).text();
        t.ok(/prefers-reduced-motion:\s*reduce\)[^}]*\{[^}]*animation:\s*none/.test(css), 'a prefers-reduced-motion: reduce rule sets animation: none');
    }],
    ['data-table flyout in right to left slides in from the right edge (#1939)', async t => {
        const m = await mount(t, 'filter-panel="flyout"', 1000, { dir: 'rtl' });
        m.f.toggle(true); await t.settle();
        const a = m.area.getBoundingClientRect(), p = m.panel.getBoundingClientRect(), tr = getComputedStyle(m.panel).transform;
        t.ok(p.left > a.left + 100, 'panel sits at the right edge');
        t.ok(tr !== 'none' && parseFloat(tr.split(',')[4]) > 0, `the first frames start offset to the right (transform ${tr})`);
    }],
    ['data-table flyout at 390: the panel is a sheet as wide as the table area (#1939)', async t => {
        const { sampleDoc } = await import('../../site/gallery/frame.js');
        const host = t.stage(''), f = document.createElement('iframe');
        f.title = 'sample'; f.style.width = '390px'; f.style.height = '520px'; f.style.border = '0';
        const loaded = new Promise(r => f.addEventListener('load', r, { once: true })); host.append(f);
        f.srcdoc = sampleDoc(`<pk-data-table columns='[{"key":"sku","label":"SKU"}]' filter-panel="flyout" filters='${filters}'></pk-data-table>`); await loaded;
        const w = f.contentWindow, dt = await until(() => f.contentDocument.querySelector('pk-data-table'), 'the table');
        await until(() => w.customElements.get('pk-data-table'), 'pk-data-table defined');
        const ff = await until(() => typeof dt.part === 'function' && dt.part('filters')?.children.length > 0 && dt.part('filters'), 'the filters'); await until(() => w.customElements.get('pk-table-filters'), 'pk-table-filters defined');
        ff.toggle(true); await wait(500);
        const a = dt.shadowRoot.querySelector('[part="area"]').getBoundingClientRect(), p = ff.shadowRoot.querySelector('[part="panel"]').getBoundingClientRect();
        t.eq(w.innerWidth, 390);
        t.ok(Math.abs(p.width - a.width) <= 1 && Math.abs(p.left - a.left) <= 1, `panel width ${p.width} equals the area ${a.width}`);
    }],
    ['data-table flyout: a viewport resize while open re-bounds the panel to the new area height (#1939)', async t => {
        const many = JSON.stringify(Array.from({ length: 40 }, (_, i) => ({ key: 'f' + i, type: 'text', label: 'Field ' + i })));
        const m = await mount(t, 'filter-panel="flyout"', 1000, { height: 520, fields: many });
        m.f.toggle(true); await t.settle(); await wait(400);
        m.el.parentElement.style.blockSize = '300px'; window.dispatchEvent(new Event('resize')); await wait(100); await t.settle();
        const a = m.area.getBoundingClientRect(), p = m.panel.getBoundingClientRect();
        t.ok(p.bottom <= a.bottom + 1, `panel bottom ${Math.round(p.bottom)} stays inside the shrunk area bottom ${Math.round(a.bottom)}`);
    }],
    ['data-table filterPanel unset: the panel stays inline and pushes the rows down, the area wraps the table without moving it (#1939)', async t => {
        const m = await mount(t, ''), before = m.top();
        t.ok(!m.f.hasAttribute('placement') || m.f.getAttribute('placement') === 'inline', 'no flyout placement by default');
        m.f.toggle(true); await t.settle(); await wait(50);
        t.ok(m.top() > before + 20, `rows pushed down by the inline panel (${before} -> ${m.top()})`);
        t.ok(Math.abs(m.panel.getBoundingClientRect().width - m.el.getBoundingClientRect().width) <= 24, 'the inline panel is full width');
    }],
    ['list-page filterPanel config reaches the data table (#1939)', async t => {
        const el = await t.mount('<pk-list-page></pk-list-page>');
        await Promise.all(['pk-list-page', 'pk-data-table'].map(n => customElements.whenDefined(n)));
        el.config = { title: 'Orders', columns: [{ key: 'sku', label: 'SKU' }], filters: JSON.parse(filters), filterPanel: 'flyout' };
        await t.settle();
        const dt = el.shadowRoot.querySelector('pk-data-table');
        t.eq(dt.filterPanel, 'flyout', 'config.filterPanel is forwarded');
    }],
    ['data-table flyout on a phone: the Close glyph sits at the same inline-end offset as on desktop, at 375 and 390, left to right and right to left (#1978)', async t => {
        const { sampleDoc } = await import('../../site/gallery/frame.js');
        const gap = async (width, dir) => {
            const host = t.stage(''), f = document.createElement('iframe');
            f.title = 'sample'; f.style.width = width + 'px'; f.style.height = '520px'; f.style.border = '0';
            const loaded = new Promise(r => f.addEventListener('load', r, { once: true })); host.append(f);
            f.srcdoc = sampleDoc(`<div dir="${dir}"><pk-data-table columns='[{"key":"sku","label":"SKU"}]' filter-panel="flyout" filters='${filters}'></pk-data-table></div>`); await loaded;
            const w = f.contentWindow, dt = await until(() => f.contentDocument.querySelector('pk-data-table'), 'the table');
            const ff = await until(() => typeof dt.part === 'function' && dt.part('filters')?.children.length > 0 && dt.part('filters'), 'the filters'); await until(() => w.customElements.get('pk-table-filters'), 'pk-table-filters defined');
            ff.toggle(true); await wait(500);
            const p = ff.shadowRoot.querySelector('[part="panel"]').getBoundingClientRect(), c = ff.shadowRoot.querySelector('[part="close"]'), r = w.document.createRange();
            r.selectNodeContents(c); const g = r.getBoundingClientRect();
            return dir === 'rtl' ? g.left - p.left : p.right - g.right;
        };
        for (const dir of ['ltr', 'rtl']) {
            const desk = await gap(1000, dir);
            for (const width of [375, 390]) { const g = await gap(width, dir); t.ok(Math.abs(g - desk) <= 3, `${dir} ${width}: Close glyph is ${Math.round(g)}px from the panel inline-end edge, desktop ${Math.round(desk)}px`); }
        }
    }],
    ['data-table flyout fills the list height with the footer pinned at the bottom, and its controls stack one per row at the panel width (#2055)', async t => {
        const six = JSON.stringify(Array.from({ length: 6 }, (_, i) => ({ key: 'f' + i, type: i % 2 ? 'text' : 'select', label: 'Field ' + i, options: ['a', 'b'] })));
        for (const placement of ['flyout', 'flyout-end']) {
            const m = await mount(t, `filter-panel="${placement}"`, 1000, { height: 620, fields: six });
            m.f.toggle(true); await t.settle(); await wait(400);
            const a = m.area.getBoundingClientRect(), p = m.panel.getBoundingClientRect(), foot = m.f.shadowRoot.querySelector('[part="footer"]').getBoundingClientRect(), body = m.f.shadowRoot.querySelector('[part="body"]').getBoundingClientRect();
            t.ok(Math.abs(p.height - a.height) <= 1 && Math.abs(p.top - a.top) <= 1, `${placement}: panel ${Math.round(p.top)}+${Math.round(p.height)} fills the area ${Math.round(a.top)}+${Math.round(a.height)}`);
            t.ok(Math.abs(foot.bottom - p.bottom) <= 2, `${placement}: the footer is pinned at the panel bottom`);
            const rects = [...m.f.children].map(c => c.getBoundingClientRect()).filter(r => r.height > 0);
            t.ok(rects.length >= 6, `${placement}: the controls render`);
            t.ok(rects.every((r, i) => i === 0 || r.top >= rects[i - 1].bottom - 1), `${placement}: one control per row`);
            t.ok(rects.every(r => r.width >= body.width - 2 * 16 - 2), `${placement}: each control takes the full panel width (${rects.map(r => Math.round(r.width))} of ${Math.round(body.width)})`);
        }
    }],
    ['data-table filterPanelReflow: the open flyout reserves its width on the table area, the table narrows beside it and closing restores it (#2055)', async t => {
        for (const [placement, attr] of [['flyout', 'start'], ['flyout-end', 'end']]) {
            const off = await mount(t, `filter-panel="${placement}"`), full = off.el.part('table').getBoundingClientRect();
            off.f.toggle(true); await t.settle(); await wait(400);
            t.ok(Math.abs(off.el.part('table').getBoundingClientRect().width - full.width) <= 1, `${placement}: without the option the table keeps its width`);
            const m = await mount(t, `filter-panel="${placement}" filter-panel-reflow`), w0 = m.el.part('table').getBoundingClientRect().width;
            m.f.toggle(true); await t.settle(); await wait(400);
            const tr = m.el.part('table').getBoundingClientRect(), p = m.panel.getBoundingClientRect();
            t.ok(attr === 'end' ? tr.right <= p.left + 1 : tr.left >= p.right - 1, `${placement}: the table (${Math.round(tr.left)}-${Math.round(tr.right)}) does not run under the panel (${Math.round(p.left)}-${Math.round(p.right)})`);
            t.ok(tr.width < w0 - 200, `${placement}: the table narrowed (${Math.round(w0)} -> ${Math.round(tr.width)})`);
            m.f.toggle(false); await t.settle(); await wait(100);
            t.ok(Math.abs(m.el.part('table').getBoundingClientRect().width - w0) <= 1, `${placement}: closing restores the full width`);
        }
    }],
    ['data-table filterPanelReflow: a wide table keeps a usable first column and scrolls inside its own container instead of squeezing a column to a character (#2071)', async t => {
        const cols = [{ key: 'name', label: 'Item' }, { key: 'date', label: 'Date', noWrap: true }, { key: 'qty', label: 'Quantity', align: 'end', noWrap: true }, { key: 'a', label: 'Net amount', align: 'end', noWrap: true }, { key: 'b', label: 'Tax amount', align: 'end', noWrap: true }, { key: 'c', label: 'Gross amount', align: 'end', noWrap: true }, { key: 'd', label: 'Balance due', align: 'end', noWrap: true }, { key: 'st', label: 'Status', noWrap: true }, { key: 'note', label: 'Reference', noWrap: true }];
        const row = { id: 1, name: 'INV-2026-0001234567 Quarterly maintenance and support renewal', date: '7 Jan 2026', qty: '1,250', a: '$1,204,500.50', b: '$120,450.05', c: '$1,324,950.55', d: '$1,324,950.55', st: 'Outstanding', note: 'PO-7781' };
        const box = await t.mount(`<div style="inline-size:1000px"><pk-data-table columns='${JSON.stringify(cols)}' page-size="5" filters='${filters}' filter-panel="flyout" filter-panel-reflow></pk-data-table></div>`);
        const el = box.firstElementChild;
        await Promise.all(['pk-table', 'pk-pagination', 'pk-table-filters'].map(n => customElements.whenDefined(n)));
        el.load = async () => ({ rows: [row, { ...row, id: 2 }], total: 2 });
        el.refresh();
        const f = el.part('filters');
        await until(() => f.children.length > 0, 'the filter controls');
        await until(() => el.part('table').shadowRoot.querySelector('tbody tr'), 'a row');
        f.toggle(true); await t.settle(); await wait(400);
        const sr = el.part('table').shadowRoot, td = sr.querySelector('tbody td'), sc = sr.querySelector('[part=scroll]');
        const b = td.getBoundingClientRect(); 
        t.ok(b.width >= 8 * parseFloat(getComputedStyle(document.documentElement).fontSize) - 2, `the first column keeps a usable width (${Math.round(b.width)}px, row ${Math.round(b.height)}px tall)`);
        t.ok(sc.scrollWidth > sc.clientWidth, `the table scrolls horizontally in its own container (${sc.scrollWidth} > ${sc.clientWidth})`);
    }],
    ['data-table loading skeleton sits directly under the toolbar and reflows with the open filter panel (#2283)', async t => {
        const m = await mount(t, 'filter-panel="flyout-end" filter-panel-reflow', 1000, { height: 600 });
        m.el.load = () => new Promise(() => {});
        m.el.refresh(); await t.settle(); await wait(50);
        const state = m.el.shadowRoot.querySelector('[part="state"]'), tb = m.el.shadowRoot.querySelector('[part="toolbar"]');
        await until(() => state.querySelector('pk-skeleton'), 'the skeleton');
        const gap = () => state.getBoundingClientRect().top - tb.getBoundingClientRect().bottom;
        t.ok(gap() >= 0 && gap() <= 32, `the skeleton starts directly under the toolbar (gap ${Math.round(gap())}px)`);
        const w0 = state.getBoundingClientRect().width;
        m.f.toggle(true); await t.settle(); await wait(500);
        const s = state.getBoundingClientRect(), p = m.panel.getBoundingClientRect();
        t.ok(s.right <= p.left + 1, `the skeleton ends where the open panel starts (${Math.round(s.right)} <= ${Math.round(p.left)})`);
        t.ok(s.width < w0 - 100, `the skeleton narrowed to make room (${Math.round(w0)} -> ${Math.round(s.width)})`);
    }],
    ...[['empty', ''], ['no-results', 'zzz']].map(([slot, search]) => ['data-table slotted ' + slot + ' state sits directly under the toolbar and reflows with the open filter panel (#2298)', async t => {
        const m = await mount(t, 'filter-panel="flyout-end" filter-panel-reflow', 1000, { height: 600 });
        const host = document.createElement('p'); host.slot = slot; host.textContent = 'Nothing here'; m.el.append(host);
        m.el.load = async () => ({ rows: [], total: 0 });
        if (search) m.el.search = search;
        m.el.refresh(); await t.settle(); await wait(100);
        const part = m.el.shadowRoot.querySelector(slot === 'empty' ? '[part="empty"]' : '[part="noResults"]'), tb = m.el.shadowRoot.querySelector('[part="toolbar"]');
        await until(() => !part.hidden, 'the ' + slot + ' part');
        const gap = () => part.getBoundingClientRect().top - tb.getBoundingClientRect().bottom;
        t.ok(gap() >= 0 && gap() <= 32, 'the ' + slot + ' state starts directly under the toolbar (gap ' + Math.round(gap()) + 'px)');
        const w0 = part.getBoundingClientRect().width;
        m.f.toggle(true); await t.settle(); await wait(500);
        const r = part.getBoundingClientRect(), p = m.panel.getBoundingClientRect();
        t.ok(r.right <= p.left + 1, 'the ' + slot + ' state ends where the open panel starts (' + Math.round(r.right) + ' <= ' + Math.round(p.left) + ')');
        t.ok(r.width < w0 - 100, 'the ' + slot + ' state narrowed to make room (' + Math.round(w0) + ' -> ' + Math.round(r.width) + ')');
    }]),
];
