// pk-table column header context menu: a pk-context-menu around the table names the column (data-pk-context="col:<key>" on the th) and the host paints
// per-column items with wireContextMenu. The scenario format has no right-click step, so the keyboard route (Menu key from the focused sort button) opens it.
import { wireContextMenu } from '../../../js/context-actions.js';

const cols = '[{"key":"sku","label":"SKU","sortable":true},{"key":"stock","label":"Stock","type":"number","sortable":true}]';
const rows = '[{"id":1,"sku":"AC-001","stock":12},{"id":2,"sku":"AC-002","stock":0}]';

export default {
    name: 'table-header-context-menu',
    elements: ['table', 'context-menu', 'menu-item'],
    html: `<div class="u-p-1r-1p25r"><pk-context-menu id="menu"><pk-table id="t1" label="Products" columns='${cols}' rows='${rows}'></pk-table></pk-context-menu></div>`,
    setup(frame) {
        const menu = frame.querySelector('#menu'), table = frame.querySelector('#t1');
        wireContextMenu(menu, {
            items: ctx => ctx?.startsWith('col:') ? [{ action: 'asc', label: 'Sort ascending' }, { action: 'desc', label: 'Sort descending' }, { action: 'hide', label: 'Hide column' }] : [],
            run: (action, ctx) => { if (action !== 'hide') table.sortBy(ctx.slice(4), action === 'asc' ? 'ascending' : 'descending'); },
        });
    },
    steps: [
        { shot: 'closed' },
        { focus: '#t1 >>> thead th[data-key="stock"] button' }, { key: 'ContextMenu' },
        { waitFor: '#menu >>> [part=menu]' }, { waitFor: '#menu > pk-menu-item:nth-of-type(1) >>> [part=label]' }, { waitFor: '#menu > pk-menu-item:nth-of-type(3) >>> [part=label]' }, { shot: 'open-header' },
        { key: 'Escape' },
    ],
    expect(t) {
        const menu = '#menu >>> [part=menu]';
        if (t.shot === 'closed') { t.hidden(menu, 'the menu while nothing was opened'); return; }
        t.visible(menu, 'the open column menu'); t.inViewport(menu);
        for (const n of [1, 2, 3]) { const sel = `#menu > pk-menu-item:nth-of-type(${n})`; t.visible(sel); t.within(sel, menu); t.atLeast(sel, 'height', t.viewport.name === 'phone' ? 40 : 28); }
        t.hasText('#menu > pk-menu-item:nth-of-type(1)', 'Sort ascending'); t.hasText('#menu > pk-menu-item:nth-of-type(3)', 'Hide column');
    },
};
