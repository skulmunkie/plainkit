// pk-table-filters fit (#2306): the start flyout is as tall as its few fields need, so Clear filters sits just under the last field instead of 140px lower.
const F = '#dt >>> [part=filters]';
export default {
    name: 'table-filters-fit',
    issue: [2306],
    elements: ['table-filters'],
    html: '<pk-data-table id="dt"></pk-data-table>',
    setup(frame) {
        const el = frame.querySelector('#dt');
        Object.assign(el, {
            columns: [{ key: 'po', label: 'PO' }, { key: 'customer', label: 'Customer' }], caption: 'Orders', filterPanel: 'flyout', pageSize: 8,
            filters: [{ key: 'a', type: 'text', label: 'Customer' }, { key: 'b', type: 'text', label: 'Region' }],
        });
        el.load = () => ({ rows: Array.from({ length: 8 }, (_, i) => ({ po: 'PO ' + (1040 + i), customer: 'Customer ' + (i + 1) })), total: 8 });
    },
    steps: [{ wait: 'settle' }, { set: F, attr: 'fit', value: '' }, { click: F + ' >>> [part=trigger]' }, { wait: 400 }, { shot: 'open' }],
    expect(t) {
        const p = t.rect(F + ' >>> [part=panel]'), body = t.rect(F + ' >>> [part=body]'), foot = t.rect(F + ' >>> [part=footer]'), a = t.rect('#dt >>> [part=area]');
        if (!p || !body || !foot || !a) return t.ok(false, 'the panel, body, footer and area render');
        t.ok(p.height < a.height - 40, `the fitted panel (${Math.round(p.height)}px) is shorter than the area (${Math.round(a.height)}px)`);
        t.ok(Math.abs(foot.y - (body.y + body.height)) < 2, 'the footer sits directly under the body');
        t.inViewport(F + ' >>> [part=panel]');
    },
};
