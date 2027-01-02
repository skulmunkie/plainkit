// Browser cases for pk-tabs orientation="vertical" (issue 2239). Same contract as cases.js: [name, async (t) => void].
// Phone cases render in a sample frame of the width under test, because media queries answer to the frame.
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what) => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await wait(50); } throw new Error(`timed out waiting for ${what}`); };
const rect = e => e.getBoundingClientRect();
const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }));
const TABS = (attrs = '') => `<pk-tabs orientation="vertical" ${attrs}><pk-tab value="a">General</pk-tab><pk-tab value="b">Appearance</pk-tab><pk-tab value="c">Notifications</pk-tab><pk-tab-panel value="a">Panel A</pk-tab-panel><pk-tab-panel value="b">Panel B</pk-tab-panel><pk-tab-panel value="c">Panel C</pk-tab-panel></pk-tabs>`;

async function frame(t, html, width, height = 500) {
    const { sampleDoc } = await import('../../site/gallery/frame.js');
    const host = t.stage('');
    const f = document.createElement('iframe');
    f.title = 'sample'; f.style.width = `${width}px`; f.style.height = `${height}px`; f.style.border = '0';
    const loaded = new Promise(r => f.addEventListener('load', r, { once: true }));
    host.append(f); f.srcdoc = sampleDoc(html); await loaded;
    const win = f.contentWindow;
    await until(() => win.customElements.get('pk-tabs') && win.customElements.get('pk-tab') && (!html.includes('<pk-dialog') || win.customElements.get('pk-dialog')), 'the tabs to be defined in the frame');
    await t.settle(); await wait(150);
    return { doc: f.contentDocument, win };
}

export const tabsVerticalCases = [
    ['tabs vertical: the tab list sits left of the panel, tops equal, tabs stacked, aria-orientation is vertical', async t => {
        const el = await t.mount(TABS());
        const list = el.part('list'), tabs = [...el.querySelectorAll('pk-tab')], panel = el.querySelector('pk-tab-panel[selected]');
        t.eq(list.getAttribute('aria-orientation'), 'vertical');
        t.ok(rect(list).right <= rect(panel).left + 1, 'the list is left of the panel');
        t.ok(Math.abs(rect(list).top - rect(panel).top) < 1, `list and panel tops are equal (${rect(list).top} vs ${rect(panel).top})`);
        t.ok(rect(tabs[1]).top >= rect(tabs[0]).bottom - 1 && Math.abs(rect(tabs[0]).left - rect(tabs[1]).left) < 1, 'the tabs stack in one column');
    }],
    ['tabs vertical: horizontal keeps aria-orientation horizontal and the list above the panel', async t => {
        const el = await t.mount(t.tabsHtml());
        t.eq(el.part('list').getAttribute('aria-orientation'), 'horizontal');
        t.ok(rect(el.part('list')).bottom <= rect(el.querySelector('pk-tab-panel[selected]')).top + 1, 'the list is above the panel');
    }],
    ['tabs vertical: ArrowDown and ArrowUp move selection and focus (wrapping), ArrowLeft and ArrowRight do not, Home and End work', async t => {
        const el = await t.mount(TABS());
        const [a, b, c] = el.querySelectorAll('pk-tab');
        key(a, 'ArrowRight'); await t.settle(); t.eq(el.value, 'a', 'ArrowRight does nothing');
        key(a, 'ArrowLeft'); await t.settle(); t.eq(el.value, 'a', 'ArrowLeft does nothing');
        key(a, 'ArrowDown'); await t.settle(); t.eq(el.value, 'b'); t.ok(el.ownerDocument.activeElement === b, 'focus follows');
        key(b, 'ArrowUp'); await t.settle(); t.eq(el.value, 'a');
        key(a, 'ArrowUp'); await t.settle(); t.eq(el.value, 'c', 'ArrowUp wraps to the last');
        key(c, 'Home'); await t.settle(); t.eq(el.value, 'a'); key(a, 'End'); await t.settle(); t.eq(el.value, 'c');
    }],
    ['tabs vertical: horizontal still answers to ArrowLeft and ArrowRight and ignores ArrowDown', async t => {
        const el = await t.mount(t.tabsHtml());
        const [a] = el.querySelectorAll('pk-tab');
        key(a, 'ArrowDown'); await t.settle(); t.eq(el.value, 'a');
        key(a, 'ArrowRight'); await t.settle(); t.eq(el.value, 'b');
    }],
    ['tabs vertical: roving tabindex leaves one tab stop', async t => {
        const el = await t.mount(TABS());
        const tabs = [...el.querySelectorAll('pk-tab')];
        t.eq(tabs.filter(x => x.tabIndex === 0).length, 1); t.eq(tabs[0].tabIndex, 0);
        key(tabs[0], 'ArrowDown'); await t.settle();
        t.eq(tabs.filter(x => x.tabIndex === 0).length, 1); t.eq(tabs[1].tabIndex, 0);
    }],
    ['tabs vertical: on a phone the list stacks above the panel at full width and stays vertical (375px)', async t => {
        const { doc } = await frame(t, TABS(), 375);
        const el = doc.querySelector('pk-tabs'), list = el.part('list'), panel = el.querySelector('pk-tab-panel[selected]'), tabs = [...el.querySelectorAll('pk-tab')];
        t.ok(rect(list).bottom <= rect(panel).top + 1, 'the list is above the panel');
        t.ok(rect(list).width > 300, `the list spans the width (${rect(list).width})`);
        t.ok(rect(tabs[1]).top >= rect(tabs[0]).bottom - 1, 'tabs still stack');
        t.ok(rect(tabs[0]).height >= 40, 'tabs are tap-sized');
        t.ok(doc.documentElement.scrollWidth <= 376, 'no sideways overflow');
        t.eq(list.getAttribute('aria-orientation'), 'vertical');
    }],
    ['tabs vertical: inside a pk-dialog the list sits beside its panel', async t => {
        const html = `<pk-dialog id="d" open heading="Settings" size="lg">${TABS()}</pk-dialog>`;
        const { doc } = await frame(t, html, 1000, 700);
        const el = doc.querySelector('pk-tabs'), panel = el.querySelector('pk-tab-panel[selected]');
        t.ok(rect(el.part('list')).right <= rect(panel).left + 1 && rect(panel).width > 100, 'list left of a visible panel');
        t.ok(Math.abs(rect(el.part('list')).top - rect(panel).top) < 1, 'tops equal');
    }],
    ['tabs vertical: right-to-left puts the list on the right, the inline-start side', async t => {
        const el = await t.mount(`<div dir="rtl">${TABS()}</div>`); const tabs = el.querySelector('pk-tabs'), panel = tabs.querySelector('pk-tab-panel[selected]');
        t.ok(rect(tabs.part('list')).left >= rect(panel).right - 1, 'the list is right of the panel');
        t.ok(Math.abs(rect(tabs.part('list')).top - rect(panel).top) < 1, 'tops equal');
    }],
];
