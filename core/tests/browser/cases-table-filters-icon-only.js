// Browser cases for pk-table-filters icon-only (#2337): only the icon shows, the word stays the name and the tooltip, the hit area is a touch target.
export const tableFiltersIconOnlyCases = [
    ['table-filters icon-only: no visible label, name and tooltip kept, touch target, badge shown (#2337)', async t => {
        const box = await t.mount('<pk-table-filters icon-only filter-count="2" label="Search products"><pk-select label="Category"><option>a</option></pk-select></pk-table-filters>');
        await customElements.whenDefined('pk-table-filters');
        await t.settle();
        const f = box.matches('pk-table-filters') ? box : box.querySelector('pk-table-filters'), q = p => f.shadowRoot.querySelector(`[part="${p}"]`), trig = q('trigger'), r = trig.getBoundingClientRect();
        t.ok(q('trigger-label').getBoundingClientRect().width === 0, 'the label has no visible width');
        t.ok(trig.textContent.includes('Filters'), 'the word is still in the button (its accessible name)');
        t.ok(trig.title === 'Filters', 'the tooltip is the label');
        const touch = parseFloat(getComputedStyle(trig).minBlockSize);
        t.ok(r.width >= 44 && r.height >= 44 && touch >= 44, `the trigger is ${Math.round(r.width)}x${Math.round(r.height)}`);
        const b = q('count').getBoundingClientRect();
        t.ok(b.width > 0 && b.height > 0, 'the count badge is visible');
    }],
];
