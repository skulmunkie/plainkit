// pk-tabs orientation="vertical" (issue 2239): a settings-style category list beside its panel; on a phone the list stacks above the panel.
const TABS = ['General', 'Appearance', 'Notifications', 'Privacy'].map((n, i) => `<pk-tab value="v${i}">${n}</pk-tab><pk-tab-panel value="v${i}">${n} settings go here, with enough text to show how the panel sits beside the list.</pk-tab-panel>`).join('');

export default {
    name: 'tabs-vertical',
    elements: ['tabs'],
    issue: [2239],
    html: `<div class="u-p-1r-1p25r"><pk-tabs id="t1" orientation="vertical" value="v0">${TABS}</pk-tabs></div>`,
    steps: [
        { shot: 'rest' },
        { focus: '#t1 pk-tab' }, { key: 'ArrowDown' }, { wait: 'settle' }, { shot: 'second' },
    ],
    expect(t) {
        const list = t.rect('#t1 >>> [part="list"]'), panel = t.rect('#t1 pk-tab-panel[selected]');
        t.ok(t.attr('#t1 >>> [part="list"]', 'aria-orientation') === 'vertical', 'the tablist is vertical');
        t.visible('#t1 pk-tab-panel[selected]', 'the selected panel');
        if (t.viewport.name === 'phone') t.ok(list.y + list.height <= panel.y + 1, 'on a phone the list is above the panel');
        else t.ok(list.x + list.width <= panel.x + 1, 'on desktop the list is left of the panel');
        if (t.shot === 'second') t.ok(t.attr('#t1', 'value') === 'v1', 'ArrowDown selected the second tab');
    },
};
