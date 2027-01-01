// pk-table cards (issue 2341): the cards rules are a lazily adopted sheet; a card row still lays its cells out as a flex row, inside the card, on a phone.
const columns = JSON.stringify([{ key: 'sku', label: 'SKU' }, { key: 'qty', label: 'Qty' }, { key: 'status', label: 'Status' }]);
const rows = JSON.stringify([{ id: '1', sku: 'A-1', qty: '12', status: 'Shipped' }, { id: '2', sku: 'B-2', qty: '3', status: 'Pending' }]);
const CARD = '#t >>> tbody tr';
const STATUS = '#t >>> tbody td[data-key=status]';

export default {
    name: 'table-cards-lazy',
    issue: [2341],
    elements: ['table'],
    html: `<div class="u-p-1r-1p25r"><pk-table id="t" cards label="Orders" columns='${columns}' rows='${rows}'></pk-table></div>`,
    steps: [{ wait: 200 }, { shot: 'rest' }],
    expect(t) {
        t.visible(STATUS, 'the status value'); t.within(STATUS, CARD, 1); t.inViewport(STATUS);
        t.ok(t.metric('html', 'scrollWidth') <= t.metric('html', 'clientWidth') + 1, 'the page scrolls sideways');
    },
};
