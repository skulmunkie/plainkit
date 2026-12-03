// pk-table raw mode on a phone (#2151): data-hide-phone drops a column, sticky-column pins the first one, data-phone-stack stacks each row's cells.
const SEL = 'pk-table';

export default {
    name: 'table-raw-phone',
    issue: [2151],
    elements: ['table'],
    html: '<pk-table label="Compare" sticky-column><table><thead><tr><th>Item</th><th data-hide-phone>Note</th><th class="num">Left</th><th>Match</th><th class="num">Right</th></tr></thead><tbody data-phone-stack data-tone="warning"><tr><td>Alpha</td><td data-hide-phone>First</td><td class="num">1.00</td><td rowspan="2">Group 1</td><td class="num">1.00</td></tr><tr><td>Beta</td><td data-hide-phone>Second</td><td class="num">2.00</td><td class="num">2.10</td></tr></tbody><tbody data-phone-stack><tr><td>Gamma</td><td data-hide-phone>Third</td><td class="num">3.00</td><td>Group 2</td><td class="num">3.00</td></tr></tbody></table></pk-table>',
    viewports: ['desktop', 'phone'],
    steps: [{ shot: 'rest' }],
    expect(t) {
        t.inViewport(SEL);
        if (t.viewport.name === 'phone') { t.hidden('pk-table td[data-hide-phone]', 'the note column is hidden on a phone'); t.within('pk-table tbody[data-phone-stack] tr td:nth-child(3)', 'pk-table'); }
        else t.visible('pk-table th[data-hide-phone]', 'the note column shows on desktop');
    },
};
