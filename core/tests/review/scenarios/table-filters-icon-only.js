// pk-table-filters icon-only (#2337): the trigger is icon plus badge at every width, resting and focused.
export default {
    name: 'table-filters-icon-only',
    issue: [2337],
    elements: ['table-filters'],
    html: `<div class="u-p-1r-1p25r"><pk-table-filters icon-only label="Search products" filter-count="2"><pk-select label="Category"><option>Accessories</option></pk-select></pk-table-filters></div>`,
    steps: [{ wait: 'settle' }, { shot: 'resting' }, { focus: 'pk-table-filters >>> [part=trigger]' }, { wait: 'settle' }, { shot: 'focused' }],
    expect(t) {
        const trig = t.rect('pk-table-filters >>> [part=trigger]'), label = t.rect('pk-table-filters >>> [part=trigger-label]'), badge = t.rect('pk-table-filters >>> [part=count]');
        if (!trig || !badge) return t.ok(false, 'the trigger and the count badge render');
        t.ok((label?.width ?? 0) === 0, 'the word is folded into the icon');
        t.ok(trig.width >= 44 && trig.height >= 44, `the trigger is a ${Math.round(trig.width)}x${Math.round(trig.height)} touch target`);
        t.inViewport('pk-table-filters >>> [part=trigger]');
    },
};
