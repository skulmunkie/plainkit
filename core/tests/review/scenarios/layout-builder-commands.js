// The layout builder's Commands tab (#1997 step 10): a few command lines (select, insert into, export html, an unknown command) with their structured result lines under the
// command input. Desktop: the bottom group below the canvas. Phone: Commands is the last tab of the one strip (a script switches to it, like a tap would).
const MODEL = { version: 1, seq: 2, nodes: [{ id: 'n1', tag: 'pk-card', props: { heading: 'Next step' }, slots: { '': ['Waiting for review.'] } }] };

export default {
    name: 'layout-builder-commands',
    elements: ['dock', 'table', 'input'],
    issue: 1997,
    html: '<div id="host"></div>',
    async setup(frame) {
        const { mountLayoutBuilder } = await import('../../../modules/layout-builder/layout-builder.js');
        const host = frame.querySelector('#host');
        await mountLayoutBuilder(host, { model: MODEL, onsave: () => {} });
        const run = line => {
            const input = host.querySelector('.lb-panel[slot="commands"] pk-input');
            input.value = line;
            input.shadowRoot.querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
        };
        Object.defineProperty(host, 'demoTab', { set() { host.querySelector('pk-dock').shadowRoot.querySelector('pk-tab[value="commands"]').click(); } });
        Object.defineProperty(host, 'demoRun', { set(line) { run(line); } });
    },
    steps: [
        { wait: 'settle' },
        { set: '#host', prop: 'demoTab', value: true },
        { waitFor: '#host .lb-panel[slot="commands"] pk-input >>> input' },
        { set: '#host', prop: 'demoRun', value: 'select n1' },
        { set: '#host', prop: 'demoRun', value: 'insert pk-badge into n1' },
        { set: '#host', prop: 'demoRun', value: 'export html' },
        { set: '#host', prop: 'demoRun', value: 'frobnicate' },
        { wait: 300 },
        { shot: 'output' },
    ],
    expect(t) {
        t.inViewport('#host pk-dock');
    },
};
