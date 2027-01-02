// Browser cases for pk-tabs variant="pill" (issue 2274). Same contract as cases.js: [name, async (t) => void].
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what) => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await wait(50); } throw new Error(`timed out waiting for ${what}`); };
const rect = e => e.getBoundingClientRect();
const TABS = (attrs = '') => `<pk-tabs variant="pill" ${attrs}><pk-tab value="a">Overview</pk-tab><pk-tab value="b">Prints</pk-tab><pk-tab value="c">Originals</pk-tab><pk-tab-panel value="a">Panel A</pk-tab-panel><pk-tab-panel value="b">Panel B</pk-tab-panel><pk-tab-panel value="c">Panel C</pk-tab-panel></pk-tabs>`;

async function frame(t, html, width, height = 500) {
    const { sampleDoc } = await import('../../site/gallery/frame.js');
    const host = t.stage('');
    const f = document.createElement('iframe');
    f.title = 'sample'; f.style.width = `${width}px`; f.style.height = `${height}px`; f.style.border = '0';
    const loaded = new Promise(r => f.addEventListener('load', r, { once: true }));
    host.append(f); f.srcdoc = sampleDoc(html); await loaded;
    const win = f.contentWindow;
    await until(() => win.customElements.get('pk-tabs') && win.customElements.get('pk-tab'), 'the tabs to be defined in the frame');
    await t.settle(); await wait(150);
    return { doc: f.contentDocument, win };
}
const cs = (win, e) => win.getComputedStyle(e);

export const tabsPillCases = [
    ['tabs pill: the selected tab is raised (shadow and a surface of its own), the others are flat; no underline; aria-selected still set', async t => {
        const el = await t.mount(TABS());
        const tabs = [...el.querySelectorAll('pk-tab')];
        const on = getComputedStyle(tabs[0]), off = getComputedStyle(tabs[1]);
        t.ok(on.boxShadow !== 'none', `the selected tab has a shadow (${on.boxShadow})`);
        t.eq(off.boxShadow, 'none');
        t.ok(on.backgroundColor !== off.backgroundColor, `the selected tab has its own background (${on.backgroundColor} vs ${off.backgroundColor})`);
        t.ok(parseFloat(on.borderBottomWidth) === parseFloat(on.borderTopWidth) && on.borderBottomColor === on.borderTopColor, 'no underline: the bottom edge matches the top edge');
        t.ok(parseFloat(on.borderTopLeftRadius) > 0, 'rounded');
        t.eq(getComputedStyle(el.part('list')).borderBottomWidth, '0px');
        t.eq(tabs[0].internals.ariaSelected, 'true'); t.eq(tabs[1].internals.ariaSelected, 'false');
        t.ok(on.borderTopStyle !== 'none' && parseFloat(on.borderTopWidth) > 0, 'a visible border keeps the selection readable without colour (forced colours)');
    }],
    ['tabs pill: selecting another tab moves the raised state; arrow keys and focus ring unchanged', async t => {
        const el = await t.mount(TABS());
        const tabs = [...el.querySelectorAll('pk-tab')];
        tabs[0].focus(); tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
        await t.settle();
        t.eq(el.value, 'b'); t.eq(getComputedStyle(tabs[0]).boxShadow, 'none'); t.ok(getComputedStyle(tabs[1]).boxShadow !== 'none', 'the raised state followed the selection');
        t.ok(tabs[1].matches(':focus'), 'focus follows');
    }],
    ['tabs pill: the focus ring is visible and is not clipped by the strip', async t => {
        const el = await t.mount(TABS());
        const tab = el.querySelector('pk-tab'); tab.focus();
        const s = getComputedStyle(tab);
        t.ok(s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0, `an outline is drawn (${s.outlineStyle} ${s.outlineWidth})`);
        const ring = parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset), r = rect(tab), l = rect(el.part('list'));
        t.ok(r.top - Math.max(ring, 0) >= l.top - 0.5 && r.bottom + Math.max(ring, 0) <= l.bottom + 0.5, 'the ring stays inside the strip box vertically');
    }],
    ['tabs pill: at phone width the tabs keep the 44px touch target and the strip scrolls (no wrapping unless asked)', async t => {
        const { doc, win } = await frame(t, TABS().replace('Overview', 'Overview of the whole collection').replace('Originals', 'Original paintings and drawings'), 320);
        const tabs = [...doc.querySelectorAll('pk-tab')];
        for (const x of tabs) t.ok(rect(x).height >= 43.5, `tab height ${rect(x).height} >= 44`);
        const list = doc.querySelector('pk-tabs').part('list');
        t.ok(list.scrollWidth > list.clientWidth, 'the strip slides sideways');
        t.ok(cs(win, tabs[0]).boxShadow !== 'none', 'selected tab raised in the frame');
        const a = rect(tabs[0]), b = rect(tabs[1]); t.ok(Math.abs(a.top - b.top) < 1, 'one row');
    }],
    ['tabs pill: works with orientation="vertical" (stacked, raised selected, no edge mark)', async t => {
        const el = await t.mount(TABS('orientation="vertical"'));
        const tabs = [...el.querySelectorAll('pk-tab')];
        t.ok(rect(tabs[1]).top >= rect(tabs[0]).bottom - 1, 'stacked');
        const on = getComputedStyle(tabs[0]);
        t.ok(on.boxShadow !== 'none', 'raised'); t.eq(getComputedStyle(tabs[1]).boxShadow, 'none');
        t.eq(on.borderInlineEndColor, on.borderInlineStartColor);
        t.eq(getComputedStyle(el.part('list')).borderInlineEndWidth, '0px');
    }],
    ['tabs pill: right-to-left keeps the raised tab and reverses the order', async t => {
        const host = t.stage('<div dir="rtl">' + TABS() + '</div>');
        const el = host.querySelector('pk-tabs'); await until(() => customElements.get('pk-tabs') && el.part?.('list'), 'tabs'); await t.settle();
        const tabs = [...el.querySelectorAll('pk-tab')];
        t.ok(rect(tabs[1]).right <= rect(tabs[0]).left + 1, 'the second tab sits to the left');
        t.ok(getComputedStyle(tabs[0]).boxShadow !== 'none', 'raised');
    }],
    ['tabs pill: the line variant is unchanged (underline on the selected tab, no shadow)', async t => {
        const el = await t.mount(t.tabsHtml());
        const on = getComputedStyle(el.querySelector('pk-tab[selected]'));
        t.eq(on.boxShadow, 'none'); t.ok(parseFloat(on.borderBottomWidth) >= 2, 'underline');
    }],
];
