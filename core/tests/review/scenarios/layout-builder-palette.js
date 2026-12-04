// The layout builder's palette regrouped (#1997 step 2): the groups in their fixed order (Content, Containers, Controls ... App frame), then a search for "page-shell" that
// narrows the palette and shows the "page root" badge on the page-level entries.
const PAGE = '<pk-stack gap="md"><h2>Welcome</h2><pk-card heading="Next step"><p>Waiting for review.</p></pk-card></pk-stack>';
const DOCK = '#host pk-dock';

export default {
    name: 'layout-builder-palette',
    elements: ['dock', 'accordion'],
    issue: 1997,
    html: '<div id="host"></div>',
    async setup(frame) {
        const { mountLayoutBuilder } = await import('../../../modules/layout-builder/layout-builder.js');
        await mountLayoutBuilder(frame.querySelector('#host'), { html: PAGE, onsave: () => {} });
    },
    steps: [
        { wait: 'settle' },
        { click: `${DOCK} >>> pk-tab[value="palette"]`, on: ['phone'] },
        { shot: 'groups' },
        { focus: '#host pk-input[type=search]' },
        { type: 'page-shell' },
        { wait: 'settle' },
        { shot: 'search-page' },
    ],
    expect(t) {
        t.inViewport(DOCK);
        t.visible('#host .lb-palette pk-accordion-item', 'the palette lists its groups');
        t.ok(/page root/.test(t.text('#host .lb-palette pk-button[data-tag="pk-page-shell"] .lb-badge') ?? ''), 'it says page root');
    },
};
