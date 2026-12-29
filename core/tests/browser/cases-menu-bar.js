// Browser cases for pk-menu-bar (issue 2240). Same contract as cases.js: [name, async (t) => void]. Rendered in a sample frame so the phone case answers to a 375px viewport.
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what) => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await wait(50); } throw new Error(`timed out waiting for ${what}`); };

async function frame(t, html, width, dir = '', height = 500) {
    const { sampleDoc } = await import('../../site/gallery/frame.js');
    const f = document.createElement('iframe');
    f.title = 'sample'; f.style.width = `${width}px`; f.style.height = `${height}px`; f.style.border = '0';
    const loaded = new Promise(r => f.addEventListener('load', r, { once: true }));
    t.stage('').append(f); f.srcdoc = sampleDoc(dir ? `<div dir="${dir}">${html}</div>` : html); await loaded;
    const win = f.contentWindow;
    await until(() => (!html.includes('pk-menu-bar') || win.customElements.get('pk-menu-bar')) && win.customElements.get('pk-dropdown') && win.customElements.get('pk-menu-item'), 'the menu bar elements to be defined in the frame');
    await t.settle(); await wait(60);
    const doc = f.contentDocument;
    const bar = doc.querySelector('pk-menu-bar');
    return { doc, win, bar, drops: [...doc.querySelectorAll('pk-dropdown')], btn: i => doc.querySelectorAll('pk-dropdown > button')[i] };
}
const BAR = '<pk-menu-bar label="Application"><pk-dropdown><button slot="trigger">File</button><pk-menu-item>New</pk-menu-item><pk-menu-item>Open</pk-menu-item></pk-dropdown><pk-dropdown><button slot="trigger">Edit</button><pk-menu-item>Undo</pk-menu-item><pk-menu-item>Redo</pk-menu-item></pk-dropdown><pk-dropdown><button slot="trigger">View</button><pk-menu-item>Zoom in</pk-menu-item></pk-dropdown></pk-menu-bar>';
const key = (win, el, k) => el.dispatchEvent(new win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true }));
const over = (win, el) => el.dispatchEvent(new win.PointerEvent('pointerover', { pointerType: 'mouse', bubbles: true, composed: true }));
const focused = doc => doc.activeElement;

export const menuBarCases = [
    ['menu-bar: it has role=menubar and exactly one tab stop (roving tabindex), the triggers are menuitems', async t => {
        const { bar, btn } = await frame(t, BAR, 800);
        t.eq(bar.part('bar').getAttribute('role'), 'menubar');
        t.eq(bar.part('bar').getAttribute('aria-label'), 'Application');
        t.eq([0, 1, 2].map(i => btn(i).tabIndex).join(), '0,-1,-1');
        t.eq(btn(0).getAttribute('role'), 'menuitem');
    }],
    ['menu-bar: ArrowRight and ArrowLeft move focus between the top-level items and wrap; the stop follows the focus', async t => {
        const { doc, win, btn } = await frame(t, BAR, 800);
        btn(0).focus(); key(win, btn(0), 'ArrowRight'); await t.settle();
        t.ok(focused(doc) === btn(1), 'Edit is focused'); t.eq([0, 1, 2].map(i => btn(i).tabIndex).join(), '-1,0,-1');
        key(win, btn(1), 'ArrowRight'); key(win, btn(2), 'ArrowRight'); await t.settle();
        t.ok(focused(doc) === btn(0), 'wraps to File');
        key(win, btn(0), 'ArrowLeft'); await t.settle();
        t.ok(focused(doc) === btn(2), 'wraps back to View');
    }],
    ['menu-bar: in right-to-left ArrowLeft moves to the next item', async t => {
        const { doc, win, btn } = await frame(t, BAR, 800, 'rtl');
        btn(0).focus(); key(win, btn(0), 'ArrowLeft'); await t.settle();
        t.ok(focused(doc) === btn(1), 'Edit is focused');
    }],
    ['menu-bar: ArrowDown opens the focused menu and focuses its first item', async t => {
        const { doc, win, drops, btn } = await frame(t, BAR, 800);
        btn(0).focus(); key(win, btn(0), 'ArrowDown'); await t.settle();
        t.eq(drops[0].open, true);
        t.ok(focused(doc) === doc.querySelector('pk-menu-item'), 'first item focused');
    }],
    ['menu-bar: with a menu open, ArrowRight from an item opens the next menu, closes the first, and focuses the next item', async t => {
        const { doc, win, drops, btn } = await frame(t, BAR, 800);
        btn(0).focus(); key(win, btn(0), 'ArrowDown'); await t.settle();
        key(win, focused(doc), 'ArrowRight'); await t.settle(); await wait(60);
        t.eq([drops[0].open, drops[1].open].join(), 'false,true');
        t.ok(drops[1].contains(focused(doc)) && focused(doc).localName === 'pk-menu-item', 'focus is on the first item of Edit');
        t.eq([0, 1, 2].map(i => btn(i).tabIndex).join(), '-1,0,-1');
    }],
    ['menu-bar: ArrowRight on a trigger while its menu is open opens the next menu', async t => {
        const { win, drops, btn } = await frame(t, BAR, 800);
        btn(0).focus(); btn(0).click(); await t.settle();
        t.eq(drops[0].open, true);
        key(win, btn(0), 'ArrowRight'); await t.settle(); await wait(60);
        t.eq([drops[0].open, drops[1].open].join(), 'false,true');
    }],
    ['menu-bar: hovering another top-level item opens it only while a menu is open', async t => {
        const { win, drops, btn } = await frame(t, BAR, 800);
        over(win, btn(1)); await t.settle();
        t.eq([drops[0].open, drops[1].open].join(), 'false,false', 'nothing open: hover does not open');
        btn(0).click(); await t.settle();
        over(win, btn(1)); await t.settle(); await wait(60);
        t.eq([drops[0].open, drops[1].open].join(), 'false,true', 'one open: hover opens the other and closes the first');
    }],
    ['menu-bar: Escape closes the menu and returns focus to its top-level item', async t => {
        const { doc, win, drops, btn } = await frame(t, BAR, 800);
        btn(1).focus(); key(win, btn(1), 'ArrowDown'); await t.settle();
        key(win, focused(doc), 'Escape'); await t.settle(); await wait(60);
        t.eq(drops[1].open, false); t.ok(focused(doc) === btn(1), 'focus is back on Edit');
    }],
    ['menu-bar: on a 375px phone it shows one Menu button, the menus are reachable inside, and the bar is not a row of triggers until opened', async t => {
        const { doc, bar, btn } = await frame(t, BAR, 375);
        const toggle = bar.part('toggle');
        t.ok(toggle.getBoundingClientRect().width > 0, 'the Menu button is shown');
        t.eq(btn(0).getBoundingClientRect().width, 0, 'the triggers are hidden before it is opened');
        toggle.click(); await t.settle(); await wait(60);
        t.eq(toggle.getAttribute('aria-expanded'), 'true');
        t.ok(btn(0).getBoundingClientRect().width > 0 && btn(2).getBoundingClientRect().right <= 375, 'the three menus are inside the viewport');
        btn(0).click(); await t.settle(); await wait(60);
        const r = doc.querySelector('pk-dropdown').part('menu').getBoundingClientRect();
        t.ok(r.width > 0 && r.right <= 375 + 1 && r.left >= -1, 'the opened menu fits the phone');
    }],
    ['menu-bar: on desktop there is no Menu button', async t => {
        const { bar } = await frame(t, BAR, 800);
        t.eq(bar.part('toggle').getBoundingClientRect().width, 0);
    }],
];

// Issue 2254: a long menu on a phone uses the room below its trigger and shows that it scrolls.
const LONG = '<pk-dropdown><button slot="trigger">Tools</button>' + Array.from({ length: 20 }, (_, i) => `<pk-menu-item>Tool ${i + 1}</pk-menu-item>`).join('') + '</pk-dropdown>';
const openLong = async (t, width) => {
    const { doc, win, drops, btn } = await frame(t, LONG, width, '', 844);
    btn(0).click(); await t.settle(); await wait(250);
    const menu = drops[0].part('menu');
    return { doc, win, menu, drop: drops[0], rect: menu.getBoundingClientRect(), vh: win.innerHeight, cap: 24 * parseFloat(win.getComputedStyle(doc.documentElement).fontSize) };
};
menuBarCases.push(
    ['dropdown: on a 375x844 phone a 20 item menu is taller than the desktop cap and stays inside the viewport (#2254)', async t => {
        const { rect, vh, menu, cap } = await openLong(t, 375);
        t.ok(rect.height > cap + 40, `the menu is ${Math.round(rect.height)}px tall, expected more than the old ${cap}px cap`);
        t.ok(rect.top >= 0 && rect.bottom <= vh, `the menu (${Math.round(rect.top)} to ${Math.round(rect.bottom)}) leaves the ${vh}px viewport`);
        t.ok(menu.scrollHeight > menu.clientHeight, 'twenty items still scroll');
    }],
    ['dropdown: an overflowing menu has a scroll cue (scroll shadows), on a phone and on desktop (#2254)', async t => {
        for (const w of [375, 800]) {
            const { menu } = await openLong(t, w);
            t.ok(menu.scrollHeight > menu.clientHeight, 'it overflows');
            const cs = getComputedStyle(menu);
            t.ok(cs.backgroundAttachment.includes('local') && cs.backgroundImage.includes('gradient'), `width ${w}: no scroll shadow (attachment "${cs.backgroundAttachment}")`);
        }
    }],
    ['dropdown: on desktop a long menu keeps the 24rem cap (#2254)', async t => {
        const { rect, cap } = await openLong(t, 800);
        t.ok(rect.height <= cap + 2, `the menu is ${Math.round(rect.height)}px tall, expected at most ${cap}px`);
    }],
    ['dropdown: arrow keys still scroll a long menu to its last item (#2254)', async t => {
        const { win, menu, drop } = await openLong(t, 375);
        const items = [...drop.querySelectorAll('pk-menu-item')]; key(win, drop.querySelector('[slot=trigger]'), 'ArrowDown'); await t.settle(); t.ok(items.includes(win.document.activeElement), 'ArrowDown on the trigger focuses the first item');
        for (let i = 0; i < 19; i++) { key(win, win.document.activeElement, 'ArrowDown'); await wait(15); }
        await t.settle(); await wait(60);
        const m = menu.getBoundingClientRect(), r = items.at(-1).getBoundingClientRect();
        t.ok(r.bottom <= m.bottom + 1 && r.top >= m.top - 1, `the last item (${Math.round(r.top)} to ${Math.round(r.bottom)}) is not inside the menu (${Math.round(m.top)} to ${Math.round(m.bottom)})`);
        t.ok(menu.scrollTop > 0, 'the menu scrolled');
    }],
);
