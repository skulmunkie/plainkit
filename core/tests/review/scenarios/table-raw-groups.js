// pk-table raw mode groups and tone (#2151): several authored tbody groups are ruled off from each other, and data-tone on a tr or a tbody tints it with the leading rule.
const SEL = 'pk-table';

export default {
    name: 'table-raw-groups',
    issue: [2151],
    elements: ['table'],
    html: '<pk-table label="Compare"><table><thead><tr><th colspan="2">Left</th><th>Match</th><th colspan="2">Right</th></tr></thead><tbody data-tone="warning"><tr><td>a1</td><td class="num">1.00</td><td rowspan="2">Group 1</td><td>b1</td><td class="num">1.00</td></tr><tr><td>a2</td><td class="num">2.00</td><td>b2</td><td class="num">2.00</td></tr></tbody><tbody><tr data-tone="positive"><td>a3</td><td class="num">3.00</td><td rowspan="2">Group 2</td><td>b3</td><td class="num">3.00</td></tr><tr><td>a4</td><td class="num">4.00</td><td>b4</td><td class="num">4.00</td></tr></tbody></table></pk-table>',
    viewports: ['desktop'],
    steps: [{ shot: 'rest' }],
    expect(t) {
        t.inViewport(SEL);
        t.visible('pk-table tbody[data-tone] tr', 'the toned group shows');
    },
};
