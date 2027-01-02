// Browser cases for pk-table-filters fit (#2306): the start/end flyout is as tall as its fields need (capped), the default still fills.
const wait = ms => new Promise(r => setTimeout(r, ms));
const sel = n => Array.from({ length: n }, (_, i) => `<pk-select label="Field ${i}"><option>a</option></pk-select>`).join('');

async function open(t, attrs, n) {
    const box = await t.mount(`<div style="position:relative;inline-size:420px;block-size:300px"><div><pk-table-filters placement="start" ${attrs}>${sel(n)}</pk-table-filters></div></div>`);
    const f = box.querySelector('pk-table-filters');
    await customElements.whenDefined('pk-table-filters');
    await t.settle();
    f.open = true; await t.settle(); await wait(400);
    const q = p => f.shadowRoot.querySelector(`[part="${p}"]`);
    return { f, panel: q('panel'), body: q('body'), footer: q('footer') };
}

export const tableFiltersFitCases = [
    ['table-filters fit: a flyout with few fields is shorter than the default and its content ends just above the footer (#2306)', async t => {
        const dh = (await open(t, '', 2)).panel.getBoundingClientRect().height, fit = await open(t, 'fit', 2);
        const fh = fit.panel.getBoundingClientRect().height;
        t.ok(fh > 0 && fh < dh - 40, `fit panel ${fh} is shorter than the default ${dh}`);
        t.ok(fit.body.scrollHeight <= fit.body.clientHeight + 1, 'the body does not scroll');
        const last = fit.f.querySelector('pk-select:last-of-type').getBoundingClientRect(), foot = fit.footer.getBoundingClientRect();
        t.ok(foot.top - last.bottom < 32, `the last field ends ${foot.top - last.bottom}px above the footer`);
    }],
    ['table-filters fit: the default flyout keeps its fixed height (#2306)', async t => {
        const d = await open(t, '', 2);
        t.ok(Math.abs(d.panel.getBoundingClientRect().height - Math.max(innerHeight * 0.6, 240)) <= 2, 'default height is max(60dvh, 15rem)');
    }],
    ['table-filters fit: with many fields the panel is capped at the max and the body scrolls (#2306)', async t => {
        const m = await open(t, 'fit', 40), cap = Math.max(innerHeight * 0.6, 240);
        t.ok(Math.abs(m.panel.getBoundingClientRect().height - cap) <= 2, `capped at ${cap}`);
        t.ok(m.body.scrollHeight > m.body.clientHeight, 'the body scrolls');
        t.ok(m.footer.getBoundingClientRect().bottom <= m.panel.getBoundingClientRect().bottom + 1, 'the footer stays inside the panel');
    }],
];
