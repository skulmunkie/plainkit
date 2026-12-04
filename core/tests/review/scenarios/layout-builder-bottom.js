// The layout builder's bottom panel (#1997 step 5): Problems lists what the validator says about the page (here one text-form problem), Console and Events list
// what the builder said and emitted, and View > Hide bottom panel folds the group away. Phone: the three tabs end the dock's one strip.
const MODEL = { version: 1, seq: 3, nodes: [{ id: 'n1', tag: 'pk-card', props: { heading: 'Next step' }, slots: { '': ['Waiting   for review.'] } }, { id: 'n2', tag: 'pk-badge', props: {}, slots: { '': ['New'] } }] };
const DOCK = '#host pk-dock';

export default {
    name: 'layout-builder-bottom',
    elements: ['dock', 'table', 'tabs'],
    issue: 1997,
    html: '<div id="host"></div>',
    async setup(frame) {
        const { mountLayoutBuilder } = await import('../../../modules/layout-builder/layout-builder.js');
        const host = frame.querySelector('#host');
        const builder = await mountLayoutBuilder(host, { model: MODEL, onsave: () => {} });
        // The phone strip scrolls sideways, so a tab can sit off screen: the shots switch tabs by script, like a tap would.
        const tab = id => host.querySelector('pk-dock').shadowRoot.querySelector(`pk-tab[value="${id}"]`);
        for (const id of ['problems', 'console', 'events']) Object.defineProperty(host, `demo-${id}`, { set() { tab(id).click(); } });
        Object.defineProperty(host, 'demoSelect', { set() { builder.select('n1'); } });
        Object.defineProperty(host, 'demoToggle', { set() { host.querySelector('pk-menu-item[data-action=bottom]').dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })); } });
    },
    steps: [
        { wait: 'settle' },
        { set: '#host', prop: 'demo-problems', value: true },
        { waitFor: '#host .lb-panel[slot="problems"] pk-table >>> tbody tr[data-pk-context]' },
        { shot: 'problems' },
        { set: '#host', prop: 'demoSelect', value: true },
        { set: '#host', prop: 'demo-console', value: true },
        { waitFor: '#host .lb-panel[slot="console"] pk-table >>> tbody tr' },
        { shot: 'console' },
        { set: '#host', prop: 'demo-events', value: true },
        { waitFor: '#host .lb-panel[slot="events"] pk-table >>> tbody tr' },
        { shot: 'events' },
        { set: '#host', prop: 'demoToggle', value: true },
        { wait: 300 },
        { shot: 'collapsed' },
    ],
    expect(t) {
        t.inViewport(DOCK);
    },
};
