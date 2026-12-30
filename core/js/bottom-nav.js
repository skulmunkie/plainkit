// The bottom navigation of pk-app-shell (#2252): a floating bar drawn from the rows of the slotted side nav (the one source of the items), with the overflow under More.
// A lazy part: the shell imports this file the first time `bottom-nav` is on and the width is below the wide breakpoint, so a wide screen or an app that leaves it off never
// fetches it. DOM APIs and textContent only; the rows are the app's data (hrefs were validated when the nav was painted, and are checked again here).
import { loadElements } from './loader.js';
import { safeHref } from './safe-url.js';

export const MAX_BAR = 5, MAX_WITH_MORE = 4;

/** The usable top-level rows of a side nav: { href, label, icon, current, bar } (bar is the author's data-bar mark). Group headings and rows with no label or address are skipped. */
export function readRows(nav) {
    if (!nav) return [];
    return [...nav.querySelectorAll(':scope > pk-nav-item, :scope > * > pk-nav-item')].filter(r => !r.hasAttribute('group') && r.getAttribute('slot') !== 'children').map(r => {
        const own = [...r.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
        return { href: safeHref(r.getAttribute('href')) || '', label: own || r.getAttribute('label') || '', icon: r.querySelector(':scope > [slot="icon"]')?.getAttribute('name') || '', current: r.hasAttribute('current'), bar: r.dataset.bar || '' };
    }).filter(r => r.href && r.label);
}

/** Which rows go on the bar and which under More. Pure. Five or fewer rows with icons are all on the bar; otherwise the first four (priority rows first), the rest under More; a row with no icon is only under More. */
export function plan(rows) {
    const fit = rows.filter(r => r.icon && r.bar !== 'more'), all = fit.length === rows.length && rows.length <= MAX_BAR;
    const ranked = [...fit.filter(r => r.bar === 'priority'), ...fit.filter(r => r.bar !== 'priority')];
    const bar = all ? rows : rows.filter(r => ranked.slice(0, MAX_WITH_MORE).includes(r));
    return { bar, more: rows.filter(r => !bar.includes(r)) };
}

const h = (doc, tag, attrs = {}, ...kids) => { const e = doc.createElement(tag); for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v); e.append(...kids); return e; };
const item = (doc, r, icons) => {
    const a = h(doc, 'a', { href: r.href, 'aria-current': r.current ? 'page' : null, 'aria-label': icons ? r.label : null, title: icons ? r.label : null }, h(doc, 'pk-icon', { name: r.icon }));
    if (!icons) a.append(h(doc, 'span', {}, r.label));
    return a;
};

/** Fills the shell's bottom bar (its own nav in the shadow tree): `bar` is that nav, `rows` come from readRows, `mode` is labels or icons, `name` the landmark's name. Idempotent; hides the bar when it has nothing to show. */
export function drawBar(bar, rows, mode, name) {
    const doc = bar.ownerDocument;
    if (mode === 'off' || rows.length < 2) { bar.hidden = true; bar.replaceChildren(); return; }
    const { bar: shown, more } = plan(rows), icons = mode === 'icons', current = more.some(r => r.current);
    bar.setAttribute('aria-label', name); bar.dataset.mode = mode;
    const kids = shown.map(r => item(doc, r, icons));
    if (more.length) {
        const trigger = h(doc, 'button', { slot: 'trigger', type: 'button', 'aria-label': 'More', 'aria-current': current ? 'true' : null }, h(doc, 'pk-icon', { name: 'more' }));
        if (!icons) trigger.append(h(doc, 'span', {}, 'More'));
        kids.push(h(doc, 'pk-dropdown', { placement: 'top-end' }, trigger, ...more.map(r => h(doc, 'pk-menu-item', { href: r.href, 'aria-current': r.current ? 'page' : null }, r.label))));
    }
    bar.replaceChildren(...kids); bar.hidden = false;
    loadElements(bar);
}
