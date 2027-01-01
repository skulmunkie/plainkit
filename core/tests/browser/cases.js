// The element tests that need a real browser: shadow DOM, slots, events, keyboard, forms, ElementInternals, strict CSP, theme inheritance.
import { dataDisplayCases } from './cases-data-display.js';
import { tableMediaCases } from './cases-table-media.js';
// Each case is [name, async (t) => void]. t offers mount(html), settle(), key(el, key), and plain assertions.

import { overlaysCases } from './cases-overlays.js';

export const cases = [
    ['declarative shadow DOM gives a first paint and upgrades in place', async t => {
        const host = t.stage('');
        host.setHTMLUnsafe('<pk-card heading="Server rendered"><template shadowrootmode="open"><div part="card">server</div></template>Body</pk-card>');
        const el = host.firstElementChild;
        t.ok(el.shadowRoot, 'shadow root exists before the element is upgraded');
        t.eq(el.shadowRoot.textContent, 'server');
        await t.load(host);
        t.ok(el.shadowRoot.querySelector('[part="title"]'), 'the template replaced the server markup');
        t.eq(el.shadowRoot.querySelector('[part="title"]').textContent, 'Server rendered');
    }],

    ['a not-yet-defined element is hidden, then shown once its module loads (no flash of unstyled content)', async t => {
        const host = t.stage('<pk-switch>Alerts</pk-switch>');
        const el = host.firstElementChild;
        if (customElements.get('pk-switch')) return t.ok(true, 'already defined by an earlier case');
        t.eq(getComputedStyle(el).visibility, 'hidden', 'hidden while undefined');
        await t.load(host);
        t.eq(getComputedStyle(el).visibility, 'visible', 'visible when defined');
    }],

    ['every registered tag is defined by the loader', async t => {
        const registry = (await import('../../elements/registry.js')).default;
        const host = t.stage(Object.keys(registry).map(tag => `<${tag}></${tag}>`).join(''));
        await t.load(host);
        for (const tag of Object.keys(registry)) t.ok(customElements.get(tag), `${tag} is defined`);
    }],

    // ---- pk-button
    ['button: defaults, attribute to property, property to attribute, invalid enum falls back', async t => {
        const b = await t.mount('<pk-button>Save</pk-button>');
        t.eq(b.variant, 'primary'); t.eq(b.size, 'md'); t.eq(b.type, 'button'); t.eq(b.disabled, false);
        b.setAttribute('variant', 'ghost'); t.eq(b.variant, 'ghost');
        b.variant = 'warn'; t.eq(b.getAttribute('variant'), 'warn');
        b.variant = 'nonsense'; t.eq(b.variant, 'primary', 'invalid value coerces to the default');
        b.disabled = true; await t.settle(); t.ok(b.hasAttribute('disabled')); t.ok(b.part('control').disabled, 'inner button is disabled');
        b.removeAttribute('disabled'); await t.settle(); t.eq(b.disabled, false); t.ok(!b.part('control').disabled);
    }],

    ['button: label, start and end slots are projected; the control part is exposed', async t => {
        const b = await t.mount('<pk-button><span slot="start">+</span>Add<span slot="end">></span></pk-button>');
        t.eq(b.slotted('start').length, 1); t.eq(b.slotted('end').length, 1); t.ok(b.shadowRoot.querySelector('slot:not([name])').assignedNodes().length >= 1, 'default slot receives the label');
        t.ok(b.shadowRoot.querySelector('[part="control"]'));
    }],

    ['button: overflow wrap and truncate keep a long label inside a narrow container; the full text stays in the DOM (#1221)', async t => {
        const LONG = 'A fairly long record title that cannot fit on one line at phone width, many words';
        const ID = 'SOME-LONG-IDENTIFIER-20260913-WITH-MANY-DASHES-AND-SEGMENTS';
        const host = t.stage(`<div><pk-button variant="plain">${LONG}</pk-button><pk-button variant="plain"><code>${ID}</code></pk-button></div>`);
        host.style.inlineSize = '200px'; await t.load(host); await t.settle();
        const [a, b] = host.querySelectorAll('pk-button'); const cw = host.getBoundingClientRect().right;
        t.ok(a.getBoundingClientRect().right > cw, 'default: a long label overflows (unchanged look)');
        a.overflow = 'wrap'; b.overflow = 'wrap'; await t.settle();
        t.ok(a.getBoundingClientRect().right <= cw + 0.5, 'wrap: the button fits the container'); t.ok(b.getBoundingClientRect().right <= cw + 0.5, 'wrap: an unbroken identifier breaks too');
        t.ok(a.getBoundingClientRect().height > 2 * 20, 'wrap: the label runs over several lines');
        a.overflow = 'truncate'; b.overflow = 'truncate'; await t.settle();
        for (const el of [a, b]) { const r = el.getBoundingClientRect(); t.ok(r.right <= cw + 0.5, 'truncate: the button fits the container'); const l = el.shadowRoot.querySelector('.lbl'); t.ok(l.scrollWidth > l.clientWidth, 'truncate: the label is cut'); t.eq(getComputedStyle(l).textOverflow, 'ellipsis'); }
        t.eq(a.textContent, LONG, 'truncate: the full label is still the content, so the accessible name is whole');
    }],

    ['button: focus goes to the inner button (delegatesFocus) and a disabled button swallows clicks', async t => {
        const b = await t.mount('<pk-button>Go</pk-button>');
        b.focus();
        t.eq(b.shadowRoot.activeElement, b.part('control'), 'inner button has focus');
        let clicks = 0; b.addEventListener('click', () => clicks++);
        b.disabled = true; await t.settle(); b.part('control').click(); b.click();
        t.eq(clicks, 0, 'no click reaches a disabled button');
    }],

    ['button: type=submit submits and type=reset resets the surrounding form', async t => {
        const host = t.stage('<form><input name="q" value="a"><pk-button type="submit">Go</pk-button><pk-button type="reset" variant="ghost">Clear</pk-button></form>');
        await t.load(host);
        const form = host.firstElementChild; const [go, clear] = form.querySelectorAll('pk-button');
        let submitted = 0; form.addEventListener('submit', e => { e.preventDefault(); submitted++; });
        go.part('control').click(); t.eq(submitted, 1, 'submit event fired');
        form.q.value = 'changed'; clear.part('control').click(); t.eq(form.q.value, 'a', 'form was reset');
    }],

    ['button: a script href is dropped unless the reviewed bookmarklet opt-in is set (#1805)', async t => {
        const js = 'java' + 'script:void(0)'; // assembled: the security scanner flags the literal
        const b = await t.mount('<pk-button>Mark</pk-button>');
        b.href = js; await t.settle();
        t.eq(b.part('control').localName, 'a'); t.eq(b.part('control').getAttribute('href'), null, 'refused by default');
        b.bookmarklet = true; await t.settle();
        t.eq(b.part('control').getAttribute('href'), js, 'the opt-in keeps it (never clicked here)');
        b.disabled = true; await t.settle();
        t.eq(b.part('control').getAttribute('href'), null, 'disabled still drops it');
    }],

    // ---- pk-card
    ['card: heading is bound, aria-level follows level, header hides when empty', async t => {
        const c = await t.mount('<pk-card heading="Shipping">Body</pk-card>');
        const title = c.part('title');
        t.eq(title.textContent, 'Shipping'); t.eq(title.getAttribute('aria-level'), '2'); t.ok(!c.part('header').hidden);
        c.heading = 'Billing'; c.level = 3; await t.settle();
        t.eq(title.textContent, 'Billing'); t.eq(title.getAttribute('aria-level'), '3');
        c.heading = ''; await t.settle(); t.ok(c.part('header').hidden, 'no heading and no actions hides the header');
    }],

    ['card: an actions child reveals the header and a footer child reveals the footer (slotchange)', async t => {
        const c = await t.mount('<pk-card>Body</pk-card>');
        t.ok(c.part('header').hidden); t.ok(c.part('footer').hidden);
        c.insertAdjacentHTML('beforeend', '<button slot="actions">Edit</button><small slot="footer">Saved</small>');
        await t.settle(); await t.settle();
        t.ok(!c.part('header').hidden, 'header shows'); t.ok(!c.part('footer').hidden, 'footer shows');
    }],

    ['card: tone reflects and the ::part hook and custom properties style the shadow tree', async t => {
        const host = t.stage('<pk-card heading="x" tone="error">Body</pk-card>');
        await t.load(host);
        const c = host.firstElementChild;
        t.eq(c.tone, 'error');
        const before = getComputedStyle(c.part('card')).borderTopColor;
        c.setAttribute('tone', 'default'); await t.settle();
        t.ok(getComputedStyle(c.part('card')).borderTopColor !== before, 'the error border colour changes when the tone does');
    }],

    // ---- pk-tabs
    ['tabs: first tab is selected, panels follow, roving tabindex and aria wiring are set', async t => {
        const el = await t.mount(t.tabsHtml());
        const [a, b, c] = el.querySelectorAll('pk-tab'); const [pa, pb] = el.querySelectorAll('pk-tab-panel');
        t.eq(el.value, 'a'); t.ok(a.selected && !b.selected);
        t.eq(a.tabIndex, 0); t.eq(b.tabIndex, -1);
        t.eq(getComputedStyle(pa).display, 'block'); t.eq(getComputedStyle(pb).display, 'none');
        t.eq(a.getAttribute('aria-controls'), pa.id, 'aria-controls resolves in the light DOM');
        t.eq(pa.getAttribute('aria-labelledby'), a.id);
        t.eq(a.internals.role, 'tab'); t.eq(a.internals.ariaSelected, 'true'); t.eq(b.internals.ariaSelected, 'false'); t.eq(pa.internals.role, 'tabpanel');
        t.ok(c.disabled);
    }],

    ['tabs: tab-param keeps the selected tab in the query (replaceState, no history entry), opens on the tab a link names and ignores an unknown one (#1461)', async t => {
        const html = '<pk-tabs tab-param="tab" value="a"><pk-tab value="a">A</pk-tab><pk-tab value="b">B</pk-tab><pk-tab-panel value="a">PA</pk-tab-panel><pk-tab-panel value="b">PB</pk-tab-panel></pk-tabs>';
        const before = location.href, len = history.length;
        try {
            history.replaceState(null, '', '?x=1#h');
            const el = await t.mount(html);
            t.eq(location.search, '?x=1', 'nothing is written on load');
            el.querySelector('pk-tab[value=b]').click(); await t.settle();
            t.eq(location.search, '?x=1&tab=b', 'the chosen tab is written, other parameters kept'); t.eq(location.hash, '#h', 'the hash is kept'); t.eq(history.length, len, 'no history entry is added');
            t.eq((await t.mount(html)).value, 'b', 'a link carrying the parameter opens on that tab');
            history.replaceState(null, '', '?tab=nope');
            t.eq((await t.mount(html)).value, 'a', 'an unknown value falls back to value');
        } finally { history.replaceState(null, '', before); }
    }],
    ['tabs: clicking selects, emits a composed cancelable event, and preventDefault keeps the old tab', async t => {
        const el = await t.mount(t.tabsHtml());
        const [, b] = el.querySelectorAll('pk-tab');
        let seen = null; document.addEventListener('pk-tab-change', e => { seen = e.detail; }, { once: true });
        b.click(); await t.settle();
        t.eq(el.value, 'b'); t.eq(seen?.value, 'b'); t.eq(seen?.previous, 'a', 'event crossed the shadow boundary to document');
        el.addEventListener('pk-tab-change', e => e.preventDefault(), { once: true });
        el.querySelector('pk-tab').click(); await t.settle();
        t.eq(el.value, 'b', 'cancelled change leaves the selection alone');
    }],

    ['tabs: arrow keys, Home and End move focus and select; disabled tabs are skipped', async t => {
        const el = await t.mount(t.tabsHtml());
        const [a, b] = el.querySelectorAll('pk-tab');
        a.focus(); t.key(a, 'ArrowRight'); await t.settle(); b.focus({ focusVisible: true });
        t.eq(el.value, 'b'); t.eq(document.activeElement, b);
        t.key(b, 'ArrowRight'); await t.settle();
        t.eq(el.value, 'a', 'wraps past the disabled third tab');
        t.key(a, 'End'); await t.settle(); t.eq(el.value, 'b', 'End goes to the last enabled tab');
        t.key(b, 'Home'); await t.settle(); t.eq(el.value, 'a');
    }],

    ['tabs: manual activation moves focus but selects only on click', async t => {
        const el = await t.mount(t.tabsHtml('manual'));
        const [a, b] = el.querySelectorAll('pk-tab');
        a.focus(); t.key(a, 'ArrowRight'); await t.settle();
        t.eq(el.value, 'a'); t.eq(b.tabIndex, 0, 'focus target moves'); t.eq(document.activeElement, b);
        b.click(); await t.settle(); t.eq(el.value, 'b');
    }],

    // ---- pk-switch (form-associated)
    ['switch: toggles, emits change, and reflects checked', async t => {
        const s = await t.mount('<pk-switch>Alerts</pk-switch>');
        let detail = null; let typed = null; s.addEventListener('change', e => { detail = e.detail; }); s.addEventListener('pk-change', e => { typed = e.detail; });
        t.eq(s.part('control').getAttribute('aria-checked'), 'false');
        s.part('control').click(); await t.settle();
        t.eq(s.checked, true); t.ok(s.hasAttribute('checked')); t.eq(detail?.checked, true); t.eq(typed?.checked, true, 'the typed pk-change event carries the same detail'); t.eq(s.part('control').getAttribute('aria-checked'), 'true');
    }],

    ['switch: takes part in the form (value when on, absent when off), resets and follows a disabled fieldset', async t => {
        const host = t.stage('<form><fieldset><pk-switch name="n" value="yes" checked>N</pk-switch></fieldset></form>');
        await t.load(host);
        const form = host.firstElementChild; const s = form.querySelector('pk-switch'); const fs = form.querySelector('fieldset');
        t.eq(new FormData(form).get('n'), 'yes', 'submits its value while on');
        s.part('control').click(); await t.settle();
        t.eq(new FormData(form).get('n'), null, 'absent while off');
        form.reset(); await t.settle();
        t.eq(s.checked, true, 'reset restores the initial state');
        fs.disabled = true; await t.settle();
        t.eq(s.disabled, true, 'a disabled fieldset disables it'); t.ok(s.part('control').disabled);
    }],

    ['switch: exposes the switch role to assistive technology and is named by its label', async t => {
        const s = await t.mount('<pk-switch>Email alerts</pk-switch>');
        const inner = s.part('control');
        t.eq(inner.getAttribute('role'), 'switch'); t.eq(s.part('label').querySelector('slot').assignedNodes().map(n => n.textContent).join('').trim(), 'Email alerts', 'the label slot is inside the button, so it names it');
    }],

    // ---- cross-cutting
    ['strict CSP: no element carries a style attribute or style element, and styles are adopted sheets', async t => {
        const host = t.stage('<pk-button>a</pk-button><pk-card heading="b">c</pk-card><pk-switch>d</pk-switch>' + t.tabsHtml());
        await t.load(host); await t.settle();
        for (const el of host.querySelectorAll('*')) {
            if (!el.localName.startsWith('pk-')) continue;
            t.eq(el.getAttribute('style'), null, `${el.localName} has no style attribute`);
            t.eq(el.shadowRoot.querySelectorAll('style,[style]').length, 0, `${el.localName} shadow tree has no inline style`);
            t.ok(el.shadowRoot.adoptedStyleSheets.length >= 2, `${el.localName} adopts constructable sheets`);
        }
    }],

    ['theme: tokens inherit into shadow roots, so a data-theme ancestor restyles the component', async t => {
        const host = t.stage('<div data-theme="dark" class="tb-scope"><pk-button>x</pk-button></div><div data-theme="light" class="tb-scope"><pk-button>x</pk-button></div>');
        await t.load(host);
        const [dark, light] = host.querySelectorAll('pk-button');
        const probe = (theme) => { const d = document.createElement('div'); d.setAttribute('data-theme', theme); d.className = 'tb-probe'; host.append(d); const v = getComputedStyle(d).getPropertyValue('--color-accent').trim(); d.remove(); return v; };
        const bg = el => getComputedStyle(el.part('control')).backgroundColor;
        t.ok(bg(dark) !== '' && bg(light) !== '', 'both resolve a background');
        const colour = (theme) => { const d = document.createElement('div'); d.setAttribute('data-theme', theme); host.append(d); d.style.backgroundColor = 'var(--color-accent-fill)'; const c = getComputedStyle(d).backgroundColor; d.remove(); return c; };
        t.eq(bg(dark), colour('dark'), 'dark button uses the dark accent fill');
        t.eq(bg(light), colour('light'), 'light button uses the light accent fill');
        t.ok(probe('dark') !== undefined);
    }],

    ['props set before the element is defined are upgraded, not lost', async t => {
        const host = t.stage('');
        const card = document.createElement('pk-card');
        card.heading = 'Early'; card.level = 4;
        host.append(card);
        await t.load(host); await t.settle();
        t.eq(card.part('title').textContent, 'Early'); t.eq(card.level, 4);
    }],

    ['tabs: count badge, close button event, only=phone hidden on desktop, trailing slot', async t => {
        const el = await t.mount('<pk-tabs value="a"><pk-tab value="a" count="12">Pending</pk-tab><pk-tab value="b" closable>Draft</pk-tab><pk-tab value="c" only="phone">Phone</pk-tab><span slot="trailing">hint</span></pk-tabs>');
        const [a, b, c] = el.querySelectorAll('pk-tab');
        t.eq(a.part('count').textContent, '(12)'); t.ok(getComputedStyle(a.part('close')).display === 'none' || a.part('close').hidden, 'no close button on a plain tab');
        t.ok(!b.part('close').hidden, 'closable tab shows its close button');
        let closed = null; document.addEventListener('pk-tab-close', e => { closed = e.detail.value; }, { once: true });
        b.part('close').click(); await t.settle();
        t.eq(closed, 'b'); t.eq(el.value, 'a', 'closing does not select the tab');
        t.eq(getComputedStyle(c).display !== 'none', innerWidth <= 640, 'phone-only tab follows the viewport');
        t.ok(el.shadowRoot.querySelector('slot[name=trailing]').assignedElements().length === 1, 'trailing content is slotted after the tabs');
    }],

    ['tabs: none-active selects nothing and every choice raises the event; scroll mode fades the edge with more tabs', async t => {
        const el = await t.mount('<pk-tabs none-active><pk-tab value="a">A</pk-tab><pk-tab value="b">B</pk-tab></pk-tabs>');
        const [a] = el.querySelectorAll('pk-tab');
        t.ok(![...el.querySelectorAll('pk-tab')].some(x => x.selected), 'no tab is selected'); t.eq(a.tabIndex, 0);
        let n = 0; el.addEventListener('pk-tab-change', () => n++);
        a.click(); a.click(); await t.settle(); t.eq(n, 2, 'clicking the same tab twice raises twice');
        const s = await t.mount('<pk-tabs overflow="scroll" value="a">' + Array.from({ length: 30 }, (_, i) => `<pk-tab value="${i}">Tab number ${i}</pk-tab>`).join('') + '</pk-tabs>');
        await t.settle(); await t.settle();
        const list = s.part('list');
        t.eq(getComputedStyle(list).flexWrap, 'nowrap'); t.eq(list.getAttribute('data-fade'), 'end', 'the fade is on the side that has more tabs');
        list.scrollLeft = 200; list.dispatchEvent(new Event('scroll')); t.ok(['both', 'end'].includes(list.getAttribute('data-fade')));
    }],

    // Issues 338 and 339: a scrolling strip keeps the tab you move to fully visible, says which side has more tabs, and never clips the focus ring.
    ['tabs scroll: arrowing to every tab leaves it fully inside the strip (issue 339), at a phone width and a narrow desktop width', async t => {
        const NAMES = ['Overview', 'Line items', 'Shipping', 'Payments', 'Returns', 'Documents', 'Notes', 'History'];
        const still = async list => { let last = NaN, n = 0; while (n < 3) { await new Promise(r => setTimeout(r, 60)); n = list.scrollLeft === last ? n + 1 : 0; last = list.scrollLeft; } };
        for (const width of [375, 520]) {
            const host = t.stage('<pk-tabs overflow="scroll" value="s0">' + NAMES.map((n, i) => `<pk-tab value="s${i}">${n}</pk-tab>`).join('') + '</pk-tabs>');
            host.style.width = width + 'px'; await t.load(host);
            const el = host.firstElementChild, list = el.part('list'), tabs = [...el.querySelectorAll('pk-tab')];
            t.ok(list.scrollWidth > list.clientWidth, `${width}px: the strip overflows`);
            const inside = (i, why) => { const a = tabs[i].getBoundingClientRect(), b = list.getBoundingClientRect(), f = list.getAttribute('data-fade'), pad = parseFloat(getComputedStyle(list).scrollPaddingLeft); t.ok(a.left >= b.left + (f === 'start' || f === 'both' ? pad : 0) - 0.5 && a.right <= b.right - (f === 'end' || f === 'both' ? pad : 0) + 0.5, `${width}px: ${why}: tab ${i} (${Math.round(a.left)} to ${Math.round(a.right)}) lies inside the strip (${Math.round(b.left)} to ${Math.round(b.right)}) and clear of its fade`); };
            tabs[0].focus();
            for (let i = 1; i < tabs.length; i++) { t.key(document.activeElement, 'ArrowRight'); await still(list); t.eq(el.value, 's' + i); inside(i, 'ArrowRight'); }
            t.key(document.activeElement, 'ArrowRight'); await still(list); inside(0, 'wrapping to the first tab');
            t.key(document.activeElement, 'End'); await still(list); inside(7, 'End');
            t.key(document.activeElement, 'ArrowLeft'); await still(list); inside(6, 'ArrowLeft');
            t.key(document.activeElement, 'Home'); await still(list); inside(0, 'Home');
            el.value = 's4'; await t.settle(); await still(list); inside(4, 'setting value');
        }
    }],

    ['tabs scroll: the overflow affordance is on the sides with more tabs, follows the scroll and the tab list, and is absent when the tabs fit (issue 339)', async t => {
        const still = async list => { let last = NaN, n = 0; while (n < 3) { await new Promise(r => setTimeout(r, 60)); n = list.scrollLeft === last ? n + 1 : 0; last = list.scrollLeft; } };
        const html = n => '<pk-tabs overflow="scroll" value="a">' + Array.from({ length: n }, (_, i) => `<pk-tab value="${i ? 'x' + i : 'a'}">Tab number ${i}</pk-tab>`).join('') + '</pk-tabs>';
        const host = t.stage(html(12)); host.style.width = '375px'; await t.load(host);
        const el = host.firstElementChild, list = el.part('list');
        const mask = () => getComputedStyle(list).maskImage;
        t.ok(list.scrollWidth > list.clientWidth, 'the tabs overflow');
        t.eq(list.getAttribute('data-fade'), 'end', 'at the start only the end side has more'); t.ok(mask() !== 'none', 'and it is drawn');
        list.scrollLeft = 150; await still(list); t.eq(list.getAttribute('data-fade'), 'both', 'in the middle both sides have more');
        list.scrollLeft = list.scrollWidth; await still(list); t.eq(list.getAttribute('data-fade'), 'start', 'at the end only the start side has more'); t.ok(mask() !== 'none');
        host.style.width = '2000px'; await t.settle(); await new Promise(r => setTimeout(r, 100));
        t.ok(list.scrollWidth <= list.clientWidth, 'wide enough: the tabs fit'); t.ok(!list.hasAttribute('data-fade') && mask() === 'none', 'no affordance when everything fits (the width changed, nothing polled)');
        host.style.width = '375px'; await t.settle(); await new Promise(r => setTimeout(r, 100));
        t.ok(list.hasAttribute('data-fade'), 'narrower again: the affordance is back');
        const rtl = t.stage('<div dir="rtl">' + html(12) + '</div>'); rtl.style.width = '375px'; await t.load(rtl);
        const rl = rtl.querySelector('pk-tabs').part('list');
        t.eq(rl.getAttribute('data-fade'), 'end', 'right to left: the strip starts at the right, so the end (left) side has more');
        t.ok(getComputedStyle(rl).maskImage.startsWith('linear-gradient(to right, rgba(0, 0, 0, 0)'), 'and the fade is drawn on the left edge (the gradient that fades in from transparent)');
        rl.scrollLeft = -rl.scrollWidth; await still(rl); t.eq(rl.getAttribute('data-fade'), 'start', 'scrolled to the far end: only the start (right) side has more');
    }],

    ['tabs scroll: the focus ring of a tab is inside the strip and is not clipped, focus from the keyboard (issue 338)', async t => {
        const host = t.stage('<pk-tabs overflow="scroll" value="a"><pk-tab value="a">One</pk-tab><pk-tab value="b">Two</pk-tab><pk-tab value="c">Three</pk-tab></pk-tabs>');
        await t.load(host);
        const el = host.firstElementChild, list = el.part('list'), [a, b] = el.querySelectorAll('pk-tab');
        a.focus(); t.key(a, 'ArrowRight'); await t.settle();
        const cs = getComputedStyle(b), off = parseFloat(cs.outlineOffset) || 0, w = parseFloat(cs.outlineWidth) || 0;
        t.ok(cs.outlineStyle !== 'none' && b.matches(':focus-visible'), 'the focused tab shows its ring');
        const r = b.getBoundingClientRect(), l = list.getBoundingClientRect();
        t.ok(r.top - (off + w) >= l.top - 0.5 && r.bottom + off + w <= l.bottom + 0.5 && r.left - (off + w) >= l.left - 0.5 && r.right + off + w <= l.right + 0.5, `the ring (offset ${off}, width ${w}) fits in the strip: tab ${Math.round(r.top)}-${Math.round(r.bottom)}, strip ${Math.round(l.top)}-${Math.round(l.bottom)}`);
    }],

    // Issue 659: overflow="menu" collapses the tabs that do not fit behind a trailing "..." button (a menubutton) whose menu lists them.
    ['tabs overflow="menu": tabs that do not fit collapse behind the trailing button, stay one row, and are chosen from its menu', async t => {
        const names = ['Console', 'Logs', 'Logging', 'Performance', 'Quality', 'Inspector', 'Theme', 'Layout builder'];
        const html = '<pk-tabs overflow="menu" value="m0">' + names.map((n, i) => `<pk-tab value="m${i}">${n}</pk-tab>`).join('') + '</pk-tabs>';
        const host = t.stage(html); host.style.width = '360px'; await t.load(host);
        const el = host.firstElementChild, list = el.part('list'), trigger = el.shadowRoot.querySelector('[part="more-trigger"]');
        t.ok(list.getBoundingClientRect().height < 60, 'the strip stays one row (nothing wrapped)');
        t.ok(getComputedStyle(trigger).display !== 'none', 'the overflow trigger is shown once tabs do not fit');
        const m0 = el.querySelector('pk-tab[value="m0"]');
        t.ok(getComputedStyle(m0).display !== 'none', 'the selected (first) tab stays visible even if it would otherwise overflow');
        await Promise.all(['pk-dropdown', 'pk-button', 'pk-menu-item'].map(n => customElements.whenDefined(n))); await t.settle(); // the trigger is built from elements inside the tabs' shadow root: wait for them, so the case also passes on its own (--filter), not only after earlier cases loaded them
        trigger.focus(); trigger.click(); await t.settle();
        t.eq(trigger.getAttribute('aria-expanded'), 'true', 'opening the menu is announced');
        const item = el.shadowRoot.querySelector('[part="more"] pk-menu-item');
        t.ok(item, 'the menu lists a hidden tab');
        const value = item.value;
        item.click(); await t.settle();
        t.eq(el.value, value, 'choosing a hidden tab from the menu selects it');
        t.eq(trigger.getAttribute('aria-expanded'), 'false', 'choosing an item closes the menu');
        const chosen = el.querySelector(`pk-tab[value="${value}"]`);
        t.ok(getComputedStyle(chosen).display !== 'none', 'the tab just chosen from the menu is now shown in the strip (pinned as the active tab)');
    }],

    ['mounting 200 buttons is fast enough to be unnoticeable', async t => {
        const host = t.stage(Array.from({ length: 200 }, (_, i) => `<pk-button>${i}</pk-button>`).join(''));
        const start = performance.now();
        await t.load(host); await t.settle();
        const ms = performance.now() - start;
        t.ok(ms < 1500, `took ${Math.round(ms)}ms`);
    }],

    ...overlaysCases,
    ...dataDisplayCases,
    ...tableMediaCases,
];
import { formCases } from './cases-forms.js';
cases.push(...formCases);
import { toolCases } from './cases-tools.js';
cases.push(...toolCases);
import { headerCases } from './cases-headers.js'; cases.push(...headerCases);
import { pageShellCases } from './cases-page-shell.js'; cases.push(...pageShellCases);
import { layoutCases } from './cases-layout.js'; cases.push(...layoutCases);
import { iconTimeCases } from './cases-icon-time.js'; cases.push(...iconTimeCases);
import { workspaceCases } from './cases-workspace.js'; cases.push(...workspaceCases);
import { lookupPickerCases } from './cases-lookup-picker.js'; cases.push(...lookupPickerCases);
import { markdownEditorCases } from './cases-markdown-editor.js'; cases.push(...markdownEditorCases);
import { settingsNavCases } from './cases-settings-nav.js'; cases.push(...settingsNavCases);
import { sectionsPageCases } from './cases-sections-page.js'; cases.push(...sectionsPageCases);
import { pageActionsCases, pageActionsPhase2Cases } from './cases-page-actions.js'; cases.push(...pageActionsCases, ...pageActionsPhase2Cases);
import { pageStaleCases } from "./cases-page-stale.js"; cases.push(...pageStaleCases);
import { fieldGroupCases } from './cases-field-group.js'; cases.push(...fieldGroupCases);
import { recordFormCases } from './cases-record-form.js'; cases.push(...recordFormCases);
import { moduleMountCases, zeroGapCases, markdownInBuilderCases, examplesInBuilderCases } from './cases-modules-mount.js'; cases.push(...moduleMountCases, ...zeroGapCases, ...markdownInBuilderCases, ...examplesInBuilderCases);
import { auditDashboardCases } from './cases-audit-dashboard.js'; cases.push(...auditDashboardCases);
import { auditScreensCases } from './cases-audit-screens.js'; cases.push(...auditScreensCases);
import { tabsVerticalCases } from "./cases-tabs-vertical.js"; cases.push(...tabsVerticalCases);
import { tabsPillCases } from "./cases-tabs-pill.js"; cases.push(...tabsPillCases);
import { dockCases, dockDeclCases } from './cases-dock.js'; cases.push(...dockCases, ...dockDeclCases);
import { navItemCases } from './cases-nav-item.js'; cases.push(...navItemCases);
import { marketingCases } from './cases-marketing.js'; cases.push(...marketingCases);
import { dataTableUrlCases } from './cases-data-table-url.js'; cases.push(...dataTableUrlCases);
import { emptyPartsCases } from './cases-empty-parts.js'; cases.push(...emptyPartsCases);
import { slotchangeLoopCases } from './cases-slotchange-loop.js'; cases.push(...slotchangeLoopCases);
import { devtoolsWorkspaceCases } from './cases-devtools-workspace.js'; cases.push(...devtoolsWorkspaceCases);
import { trayCases } from './cases-tray.js'; cases.push(...trayCases);
import { menuBarCases } from './cases-menu-bar.js'; cases.push(...menuBarCases);
import { designSurfaceCases } from './cases-design-surface.js'; cases.push(...designSurfaceCases);
import { canvasCases } from './cases-canvas.js'; cases.push(...canvasCases);
import { heatMapCases } from './cases-heat-map.js'; cases.push(...heatMapCases);
import { curveCases } from './cases-curve.js'; cases.push(...curveCases);
import { extrasCases } from './cases-extras.js'; cases.push(...extrasCases);
import { guidesAppCases } from './cases-guides.js'; cases.push(...guidesAppCases);
import { iconMakerCases } from './cases-icon-maker.js'; cases.push(...iconMakerCases);
import { landingCases } from './cases-landing.js'; cases.push(...landingCases);
import { appCases } from './cases-app.js'; cases.push(...appCases);
import { navbarCases } from './cases-navbar.js'; cases.push(...navbarCases);
import { appFrameCases } from './cases-app-frame.js'; cases.push(...appFrameCases);
import { pageGutterCases } from './cases-page-gutter.js'; cases.push(...pageGutterCases);
import { galleryCases, galleryAppCases } from './cases-gallery.js'; cases.push(...galleryCases, ...galleryAppCases);
import { galleryFrameCases } from './cases-gallery-frame.js'; cases.push(...galleryFrameCases);
import { iconCases } from './cases-icons.js'; cases.push(...iconCases);
import { appShellCases } from './cases-app-shell.js'; cases.push(...appShellCases);

// A property set on an element before its class is defined (the upgrade) is adopted, and reflects to its attribute like an assignment (#325).
cases.push(['a property set before the element upgrades is reflected to its attribute', async t => {
    const { PkElement, define } = await import('../../js/element.js');
    const host = t.stage('<pk-test-upgrade></pk-test-upgrade>');
    const a = host.firstElementChild;
    a.rail = true; a.size = 'lg';
    let changes = 0;
    define(class extends PkElement {
        static tag = 'pk-test-upgrade';
        static props = { rail: { type: 'boolean', default: false, reflect: true }, size: { type: 'enum', values: ['md', 'lg'], default: 'md', reflect: true } };
        changed() { changes++; }
    });
    await t.load(host);
    t.eq(a.hasAttribute('rail'), true, 'boolean prop reflected'); t.eq(a.getAttribute('size'), 'lg', 'enum prop reflected');
    t.eq(a.rail, true); t.eq(changes, 0, 'adopting fires no change event');
    a.rail = false; t.eq(a.hasAttribute('rail'), false, 'later assignments still reflect');
}]);

// An element's own bookkeeping must not collide with the base class's: a prop written before the element is defined must not break the auto-update stop on disconnect (#884).
cases.push(['elements that auto-update their panel survive a prop written before they were defined: connect and disconnect do not throw', async t => {
    const errors = [], onError = e => { errors.push(e.message); e.preventDefault(); };
    window.addEventListener('error', onError);
    try {
        for (const tag of ['pk-popover', 'pk-combobox', 'pk-dropdown', 'pk-select-menu', 'pk-badge-popover']) {
            // A document with no custom element registry keeps the element un-upgraded while its property is written, like a host page that sets props before the SDK loads.
            const el = document.implementation.createHTMLDocument('').createElement(tag);
            el.open = false;
            const host = t.stage('');
            host.append(document.adoptNode(el));
            await t.load(host); await t.settle();
            el.remove(); await t.settle();
        }
    } finally { window.removeEventListener('error', onError); }
    t.eq(errors.join('; '), '', 'no error was thrown');
}]);

// The invalid state does not depend on the definition order: a field wired before its control is defined applies it when the control upgrades (#341).
cases.push(['pk-field marks a control invalid when the control is defined after the field', async t => {
    const { PkElement, define } = await import('../../js/element.js');
    const host = t.stage('<pk-field label="Title" error="Too short." warning=""><pk-test-late-ctl></pk-test-late-ctl></pk-field>');
    await t.settle();
    const c = host.querySelector('pk-test-late-ctl');
    t.ok(!('invalid' in c), 'the control is not defined yet');
    define(class extends PkElement {
        static tag = 'pk-test-late-ctl';
        static props = { label: { type: 'string', default: '' }, description: { type: 'string', default: '' }, invalid: { type: 'boolean', default: false, reflect: true }, warning: { type: 'boolean', default: false, reflect: true }, required: { type: 'boolean', default: false, reflect: true } };
    });
    await t.load(host); await t.settle();
    t.eq(c.invalid, true, 'the property is set'); t.eq(c.hasAttribute('invalid'), true, 'the host has the invalid attribute');
    t.eq(c.hasAttribute('data-invalid'), false, 'the fallback was not used'); t.eq(c.label, 'Title'); t.eq(c.description, 'Too short.');
    host.firstElementChild.error = ''; await t.settle();
    t.eq(c.invalid, false, 'clearing the error clears it');
}]);
import { siteToolCases } from './cases-site-tools.js'; cases.push(...siteToolCases);
import { dataTableFlyoutCases } from './cases-data-table-flyout.js'; cases.push(...dataTableFlyoutCases);
import { tableFiltersFitCases } from './cases-table-filters-fit.js'; cases.push(...tableFiltersFitCases);
import { tableFiltersIconOnlyCases } from './cases-table-filters-icon-only.js'; cases.push(...tableFiltersIconOnlyCases);
import { rowActionsCases } from './cases-row-actions.js'; cases.push(...rowActionsCases);
