// The bottom navigation of pk-app-shell (#2252): a floating bar drawn from the rows of the slotted side nav (the one source of the items), with the overflow under More.
// A lazy part: the shell imports this file the first time `bottom-nav` is on and the width is below the wide breakpoint, so a wide screen or an app that leaves it off never
// fetches it. DOM APIs and textContent only; the rows are the app's data (hrefs were validated when the nav was painted, and are checked again here).
import { loadElements } from './loader.js';
import { safeHref } from './safe-url.js';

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
