// A list page that is loading with the filter panel open (#2283): the skeleton sits directly under the toolbar and narrows beside the panel, as the table does.
const DT = 'pk-list-page >>> pk-data-table';
const STATE = `${DT} >>> [part=state]`;
const TOOLBAR = `${DT} >>> [part=toolbar]`;
const TRIGGER = `${DT} >>> [part=filters] >>> [part=trigger]`;
const PANEL = `${DT} >>> [part=filters] >>> [part=panel]`;

export default {
    name: 'list-page-loading-panel',
    issue: [2283],
    elements: ['list-page', 'data-table'],
    html: '<pk-app-shell contain><span slot="header">Orders</span><pk-list-page></pk-list-page></pk-app-shell>',
    setup(frame) {
        const lp = frame.querySelector('pk-list-page');
        lp.config = {
            heading: 'Orders', stickyHeader: true, pageSize: 10, filterPanel: 'flyout-end', filterPanelReflow: true,
            columns: [{ key: 'sku', label: 'SKU' }, { key: 'title', label: 'Title' }],
            filters: [{ key: 'channel', type: 'select', label: 'Channel', options: ['Web', 'Store'] }, { key: 'note', type: 'text', label: 'Note' }],
        };
        lp.load = () => new Promise(() => {});
    },
    steps: [{ wait: 'settle' }, { wait: 300 }, { shot: 'loading' }, { click: TRIGGER }, { wait: 500 }, { shot: 'loading-panel-open' }],
    expect(t) {
        const s = t.rect(STATE), tb = t.rect(TOOLBAR);
        if (!s || !tb) return t.ok(false, 'the skeleton area and the toolbar render');
        const gap = s.y - (tb.y + tb.height);
        t.ok(gap >= 0 && gap <= 32, `${t.shot}: the skeleton starts ${Math.round(gap)}px under the toolbar`);
        if (t.shot === 'loading-panel-open' && t.viewport.name === 'desktop') {
            const p = t.rect(PANEL);
            if (p) t.ok(s.x + s.width <= p.x + 1, 'the skeleton ends where the open panel starts');
            else t.ok(false, 'the panel renders');
        }
    },
};
