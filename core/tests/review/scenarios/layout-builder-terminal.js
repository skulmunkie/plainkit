// The layout builder's Terminal tab (#1997 step 13) with no host answering: the toolbar, the "not connected" note with how to start the host, and the splitter with the empty output and session list.
const MODEL = { version: 1, seq: 2, nodes: [{ id: 'n1', tag: 'pk-card', props: { heading: 'Next step' }, slots: { '': ['Waiting for review.'] } }] };

export default {
    name: 'layout-builder-terminal',
    elements: ['dock', 'splitter', 'list', 'split-button', 'toolbar'],
    issue: 1997,
    html: '<div id="host"></div>',
    async setup(frame) {
        const { mountLayoutBuilder } = await import('../../../modules/layout-builder/layout-builder.js');
        const host = frame.querySelector('#host');
        await mountLayoutBuilder(host, { model: MODEL, onsave: () => {} });
        Object.defineProperty(host, 'demoTab', { set() { host.querySelector('pk-dock').shadowRoot.querySelector('pk-tab[value="terminal"]').click(); } });
    },
    steps: [
        { wait: 'settle' },
        { set: '#host', prop: 'demoTab', value: true },
        { waitFor: '#host .lb-panel[slot="terminal"] pk-splitter' },
        { wait: 300 },
        { shot: 'not-connected' },
    ],
    expect(t) {
        t.inViewport('#host pk-dock');
    },
};
