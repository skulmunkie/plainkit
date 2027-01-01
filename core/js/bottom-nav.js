// The bottom navigation of pk-app-shell (#2252): a floating bar drawn from the rows of the slotted side nav (the one source of the items), with the overflow under More.
// A lazy part: the shell imports this file the first time `bottom-nav` is on and the width is below the wide breakpoint, so a wide screen or an app that leaves it off never
// fetches it. DOM APIs and textContent only; the rows are the app's data (hrefs were validated when the nav was painted, and are checked again here).
import { loadElements } from './loader.js';
import { safeHref } from './safe-url.js';
import { adoptStyle } from './adopt-style.js';

// The bar's rules (they were in app-shell.css, which every page loads though the bar defaults to off), adopted into the shell's shadow root when the bar is first drawn. Tokens only.
const STYLE = `
[part="bottom-nav"]:not([hidden]) {
    --surface-tint: var(--_bn-tint); --surface-blur: var(--space-3); /* glass by default for this bar; the tokens keep their meaning for the fallbacks below */
    display: flex; flex: none; align-items: stretch; gap: var(--space-1); box-sizing: border-box; position: sticky; z-index: 1; margin-block-start: auto; margin-inline: auto;
    inset-block-end: 0; margin-block-end: env(safe-area-inset-bottom); inline-size: min(calc(100% - 2 * var(--space-3)), var(--_bn-max)); padding: var(--space-1);
    border: 1px solid var(--color-border); border-radius: var(--radius-pill); box-shadow: inset 0 1px var(--surface-border-highlight), var(--shadow-pop); color: var(--color-text);
}
/* The glass is a layer behind the content, not a filter on the bar: a backdrop-filter on the bar would make it the containing block of the More menu's fixed position. */
[part="bottom-nav"]:not([hidden])::before { content: ""; position: absolute; inset: 0; z-index: -1; border-radius: inherit; pointer-events: none; background: var(--surface-tint, var(--color-panel)); backdrop-filter: blur(var(--surface-blur)) saturate(var(--surface-saturate)); }
[part="body"][data-footer] > [part="bottom-nav"] { margin-block-end: 0; } /* the footer below already carries the bottom inset */
[part="bottom-nav"] pk-dropdown { flex: 1 1 0; min-width: 0; display: flex; }
[part="bottom-nav"] a, [part="bottom-nav"] button { flex: 1 1 0; min-width: var(--touch-target); min-height: var(--touch-target); box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-1); padding: var(--space-1) var(--space-2); border: 0; border-radius: var(--radius-pill); background: none; color: var(--color-muted); font: inherit; font-size: var(--text-meta); line-height: 1.2; text-decoration: none; cursor: pointer; }
[part="bottom-nav"][data-typing] { visibility: hidden; } /* a field has focus and the keyboard is up: hidden in place, so nothing moves */
[part="bottom-nav"] a, [part="bottom-nav"] button { position: relative; }
[part="bottom-nav"] [data-badge] { position: absolute; inset-block-start: var(--space-1); inset-inline-end: var(--space-2); min-inline-size: var(--space-4); padding: 0 var(--space-1); box-sizing: border-box; border-radius: var(--radius-pill); background: var(--chip-bg); color: var(--chip-fg); font-size: var(--text-meta); line-height: 1.2; text-align: center; }
[part="bottom-nav"][data-overflow]:not([hidden]) { padding: 0; }
[part="bottom-nav"] [data-track] { flex: 1; min-inline-size: 0; display: flex; gap: var(--space-1); padding: var(--space-1); overflow-x: auto; overscroll-behavior-x: contain; scroll-snap-type: x proximity; scroll-padding-inline: var(--space-1); scrollbar-width: none; border-radius: inherit; } /* one pill, the strip scrolls inside it: the glass layer stays still. Padding keeps the focus rings inside the clip. */
[part="bottom-nav"] [data-track]::-webkit-scrollbar { display: none; }
[part="bottom-nav"] [data-track] > :is(a, pk-dropdown) { flex: 0 0 calc((100% - 3.5 * var(--space-1)) / 4.5); scroll-snap-align: start; } /* 4.5 across, so the fifth is cut in half and reads as more */
[part="bottom-nav"][data-mode="labels"] :is(a, button) { justify-content: flex-start; padding-block-start: var(--space-2); } /* the icon on one line and the label directly under it on one line, whatever the item holds */
[part="bottom-nav"] [data-initial] { inline-size: 1.25em; block-size: 1.25em; line-height: 1.25em; text-align: center; font-weight: 600; }
[part="bottom-nav"] span { max-inline-size: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (hover: hover) { [part="bottom-nav"] a:hover, [part="bottom-nav"] button:hover { background: var(--color-surface-alt); color: var(--color-text); } }
[part="bottom-nav"] a[aria-current], [part="bottom-nav"] button[aria-current] { color: var(--color-text); font-weight: 600; background: var(--color-surface-alt); }
[part="bottom-nav"] :is(a, button):focus-visible { outline: var(--focus-ring); outline-offset: -2px; }
/* A solid surface where glass cannot be trusted (forced colors already replaces the colours): no backdrop-filter, more contrast, reduced transparency. */
@supports not (backdrop-filter: blur(1px)) { [part="bottom-nav"]::before { background: var(--color-panel); } }
@media (prefers-reduced-transparency: reduce) { [part="bottom-nav"]::before { background: var(--color-panel); backdrop-filter: none; } }
@media (prefers-contrast: more) { [part="bottom-nav"]::before { background: var(--color-panel); backdrop-filter: none; } }
/* a phone held sideways has too little height for a bar: the drawer serves it (the same condition as --touch-short) */
@media (pointer: coarse) and (max-height: 500px) { [part="bottom-nav"]:not([hidden]) { display: none; } }`;

export const MAX_BAR = 5, MAX_WITH_MORE = 4;

/** The usable top-level rows of a side nav: { href, label, icon, current, bar, badge, kids } (bar is the author's data-bar mark, badge the text of its badge slot, kids the usable child rows of a branch, which has no href of its own). Group headings and rows with no label, or with neither an address nor a child, are skipped. */
export function readRows(nav) {
    if (!nav) return [];
    return [...nav.querySelectorAll(':scope > pk-nav-item, :scope > * > pk-nav-item')].filter(r => !r.hasAttribute('group') && r.getAttribute('slot') !== 'children').map(r => {
        const own = el => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() || el.getAttribute('label') || '';
        const kids = [...r.querySelectorAll(':scope > pk-nav-item[slot="children"]')].map(k => ({ href: safeHref(k.getAttribute('href')) || '', label: own(k), current: k.hasAttribute('current') })).filter(k => k.href && k.label);
        return { href: safeHref(r.getAttribute('href')) || '', label: own(r), icon: r.querySelector(':scope > [slot="icon"]')?.getAttribute('name') || '', current: r.hasAttribute('current') || kids.some(k => k.current), bar: r.dataset.bar || '', badge: r.querySelector(':scope > [slot="badge"]')?.textContent.trim() || '', kids };
    }).filter(r => (r.href || r.kids.length) && r.label);
}

/** Which rows go on the bar and which under More. Pure. Five or fewer rows with icons are all on the bar; otherwise the first four (priority rows first), the rest under More; a row with no icon is only under More. */
export function plan(rows) {
    const fit = rows.filter(r => r.icon && r.bar !== 'more'), all = fit.length === rows.length && rows.length <= MAX_BAR;
    const ranked = [...fit.filter(r => r.bar === 'priority'), ...fit.filter(r => r.bar !== 'priority')];
    const bar = all ? rows : rows.filter(r => ranked.slice(0, MAX_WITH_MORE).includes(r));
    return { bar, more: rows.filter(r => !bar.includes(r)) };
}

const h = (doc, tag, attrs = {}, ...kids) => { const e = doc.createElement(tag); for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v); e.append(...kids); return e; };
const face = (doc, el, r, icons) => { // the icon, the label (the accessible name alone in icons mode) and the row's badge mirrored on a bar link or trigger
    const name = r.badge ? `${r.label} (${r.badge})` : r.label;
    if (icons) { el.setAttribute('aria-label', name); el.title = name; }
    el.append(r.icon ? h(doc, 'pk-icon', { name: r.icon }) : h(doc, 'span', { 'data-initial': '', 'aria-hidden': 'true' }, [...r.label][0])); // a scrolling bar keeps a row with no icon: its first letter stands in
    if (!icons) el.append(h(doc, 'span', {}, r.label));
    if (r.badge) el.append(h(doc, 'span', { 'data-badge': '', 'aria-hidden': icons ? 'true' : null }, r.badge));
    return el;
};
const item = (doc, r, icons) => face(doc, h(doc, 'a', { href: r.href, 'aria-current': r.current ? 'page' : null }), r, icons);
// A menu from the bar (More, or the children of a branch row): pk-dropdown draws the upward menu, sets aria-haspopup and aria-expanded and returns focus to the trigger.
const menu = (doc, r, icons, entries, current) => h(doc, 'pk-dropdown', { placement: 'top-end' }, face(doc, h(doc, 'button', { slot: 'trigger', type: 'button', 'aria-current': current ? 'true' : null }), r, icons), ...entries.map(e => h(doc, 'pk-menu-item', { href: e.href, 'aria-current': e.current ? 'page' : null }, e.label)));
const wired = new WeakSet(), stops = bar => [...bar.querySelectorAll('a[href], button[slot="trigger"]')];
/** Scrolls the strip (not the page) so the item is fully inside it, centred; works in both directions because scrollLeft is signed. */
const reveal = (track, el) => { const k = track.getBoundingClientRect(), r = el.getBoundingClientRect(); if (r.left < k.left || r.right > k.right) track.scrollLeft += (r.left + r.right) / 2 - (k.left + k.right) / 2; };
// Left and right (mirrored in right-to-left), Home and End move along the bar; an open menu keeps its own keys.
const wire = bar => {
    if (wired.has(bar)) return; wired.add(bar);
    bar.addEventListener('keydown', e => {
        const all = stops(bar), at = all.indexOf(e.target), step = { ArrowRight: 1, ArrowLeft: -1 }[e.key] * (getComputedStyle(bar).direction === 'rtl' ? -1 : 1);
        if (at < 0 || e.target.closest('pk-dropdown[open]')) return;
        const to = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : step ? (at + step + all.length) % all.length : -1;
        if (to >= 0) { e.preventDefault(); all[to].focus(); }
    });
};

/** Fills the shell's bottom bar (its own nav in the shadow tree): `bar` is that nav, `rows` come from readRows, `mode` is labels or icons, `name` the landmark's name. Idempotent; hides the bar when it has nothing to show. */
export function drawBar(bar, rows, mode, name, warn, overflow) {
    const doc = bar.ownerDocument;
    if (mode === 'off' || rows.length < 2) { bar.hidden = true; bar.replaceChildren(); return; }
    adoptStyle(bar.getRootNode().host, 'bottom-nav', STYLE); // before the bar is shown, so it never paints unstyled
    const scroll = overflow === 'scroll' && rows.length > MAX_BAR, { bar: shown, more } = scroll ? { bar: rows, more: [] } : plan(rows), icons = mode === 'icons', current = more.some(r => r.current);
    bar.setAttribute('aria-label', name); bar.dataset.mode = mode;
    const kids = shown.map(r => r.kids.length && !r.href ? menu(doc, r, icons, r.kids, r.current) : item(doc, r, icons));
    for (const r of more) if (!r.icon && r.bar !== 'more') warn?.(`bar-icon:${r.label}`, `the nav row "${r.label}" has no icon (a pk-icon in its icon slot), so the bottom bar lists it only under More`, { label: r.label });
    if (more.length) kids.push(menu(doc, { label: 'More', icon: 'more' }, icons, more.flatMap(r => r.href ? [r] : r.kids.map(k => ({ ...k, label: `${r.label}: ${k.label}` }))), current));
    const before = bar.querySelector('[data-track]')?.scrollLeft ?? 0; // a redraw keeps the strip where it was, unless the current row is out of it
    if (scroll) { bar.dataset.overflow = 'scroll'; kids.splice(0, kids.length, h(doc, 'div', { 'data-track': '' }, ...kids)); } else delete bar.dataset.overflow;
    bar.replaceChildren(...kids); bar.hidden = false; wire(bar);
    const track = bar.querySelector('[data-track]'); if (track) { track.scrollLeft = before; const cur = track.querySelector('[aria-current]'); if (cur) reveal(track, cur); }
    loadElements(bar);
}
