// The theme picker of the app shells (#2387): "Theme: Original / Glass" rows in the settings menu, beside the light and dark switch. A theme ("look" here, since
// data-theme already holds light or dark) is one optional stylesheet, linked only while it is chosen, with data-look on <html>; the choice is kept in the store.
// mountApp loads this on first use (js/app/pages/svc-looks.js); pk-app-frame imports it. Neither needs anything from the app.
import { createStore } from './store.js';

const LOOKS = [['original', 'Original'], ['glass', 'Glass']];
const SHEETS = { glass: new URL('../tokens/themes/glass.css', import.meta.url).href };

// Adds the rows to `menu` before `before`, applies the kept choice, and returns the function that takes all of it away again.
export function mountLooks(menu, before, { prefix, version } = {}) {
    const doc = menu.ownerDocument, root = doc.documentElement;
    const kept = createStore({ prefix, version }).module('look', { defaults: { name: 'original' }, schema: { name: { enum: LOOKS.map(l => l[0]) } }, persist: ['name'] });
    let link = null;
    const row = (type, text) => { const el = doc.createElement('pk-menu-item'); el.setAttribute('type', type); el.textContent = text; return el; };
    const rows = LOOKS.map(([name, label]) => {
        const el = row('radio', label);
        el.setAttribute('data-look', name);
        // The choice is this module's alone: a menu's own pk-select must not reach whoever listens for the mode switch.
        el.addEventListener('pk-select', e => { e.stopPropagation(); kept.set('name', name); apply(); });
        return el;
    });
    function apply() {
        const name = kept.get('name'), href = SHEETS[name];
        for (const el of rows) el.toggleAttribute('checked', el.getAttribute('data-look') === name);
        link?.remove();
        link = null;
        if (!href) { root.removeAttribute('data-look'); return; }
        root.setAttribute('data-look', name);
        link = doc.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        link.setAttribute('data-pk-look', name);
        doc.head.append(link);
    }
    const added = [row('header', 'Theme'), ...rows, row('divider', '')];
    for (const el of added) menu.insertBefore(el, before);
    apply();
    return () => { for (const el of added) el.remove(); link?.remove(); root.removeAttribute('data-look'); };
}
