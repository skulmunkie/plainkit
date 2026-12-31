// A data table (filling a tall column) with zero rows and the filter panel open (#2298): the slotted empty state sits directly under the toolbar and narrows beside the panel, as the table does.
const DT = 'pk-data-table';
const EMPTY = `${DT} >>> [part=empty]`;
const TOOLBAR = `${DT} >>> [part=toolbar]`;
const TRIGGER = `${DT} >>> [part=filters] >>> [part=trigger]`;
const PANEL = `${DT} >>> [part=filters] >>> [part=panel]`;

export default {
    name: 'data-table-empty-panel',
    issue: [2298],
    elements: ['data-table'],
    html: '<pk-app-shell contain><span slot="header">Orders</span><pk-data-table filter-panel="flyout-end" filter-panel-reflow page-size="10"><p slot="empty">No orders yet</p></pk-data-table></pk-app-shell>',
    setup(frame) {
        const dt = frame.querySelector('pk-data-table');
        dt.columns = [{ key: 'sku', label: 'SKU' }, { key: 'title', label: 'Title' }];
        dt.filters = [{ key: 'channel', type: 'select', label: 'Channel', options: ['Web', 'Store'] }, { key: 'note', type: 'text', label: 'Note' }];
        dt.load = async () => ({ rows: [], total: 0 });
    },
    steps: [{ wait: 'settle' }, { wait: 300 }, { shot: 'empty' }, { click: TRIGGER }, { wait: 500 }, { shot: 'empty-panel-open' }],
    expect(t) {
        const s = t.rect(EMPTY), tb = t.rect(TOOLBAR);
        if (!s || !tb) return t.ok(false, 'the empty area and the toolbar render');
        const gap = s.y - (tb.y + tb.height);
        t.ok(gap >= 0 && gap <= 32, `${t.shot}: the empty state starts ${Math.round(gap)}px under the toolbar`);
        if (t.shot === 'empty-panel-open' && t.viewport.name === 'desktop') {
            const p = t.rect(PANEL);
            if (p) t.ok(s.x + s.width <= p.x + 1, 'the empty state ends where the open panel starts');
            else t.ok(false, 'the panel renders');
        }
    },
};
