// pk-combobox creatable (issue 2150): text that matches no option lists an Add row as the last, highlighted row, inside the list.
const POP = '#c >>> [part=popup]';
const ROW = '#c >>> [part=create]';

export default {
    name: 'combobox-creatable',
    issue: [2150],
    elements: ['combobox'],
    html: `<pk-stack>
<pk-combobox id="c" creatable label="Supplier" placeholder="Type a supplier"><option value="1">Acme Supply</option><option value="2">Birch Wholesale</option></pk-combobox>
</pk-stack>`,
    steps: [
        { focus: '#c >>> [part=control]' },
        { type: 'Cedar Works' },
        { wait: 'settle' },
        { shot: 'add-row' },
    ],
    expect(t) {
        t.visible(ROW, 'the Add row for unmatched text');
        t.within(ROW, POP);
    },
};
