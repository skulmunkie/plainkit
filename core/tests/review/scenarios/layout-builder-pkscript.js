// The layout builder's .pkscript runs (#1997 step 11): a passing script (click a bound button, expect the side nav collapsed) and a failing one (expected and actual printed), their result
// rows under the command line in the Commands tab (the `script` command shows the Script box; running hides it again). Desktop: the bottom group below the canvas. Phone: Commands is a tab
// of the one strip.
const MODEL = { version: 2, seq: 4, nodes: [
    { id: 'n1', tag: 'pk-side-nav', name: 'side', props: { label: 'Main' }, slots: { '': [{ id: 'n3', tag: 'pk-nav-item', props: { href: '#' }, slots: { '': ['Dashboard'] } }] } },
    { id: 'n2', tag: 'pk-button', name: 'toggleBtn', props: {}, on: { click: [{ do: 'set', target: '#side', prop: 'collapsed', value: 'toggle' }] }, slots: { '': ['Toggle'] } }] };

export default {
    name: 'layout-builder-pkscript',
    elements: ['dock', 'table', 'textarea', 'input', 'side-nav'],
    issue: 1997,
    html: '<div id="host"></div>',
    async setup(frame) {
        const { mountLayoutBuilder } = await import('../../../modules/layout-builder/layout-builder.js');
        const host = frame.querySelector('#host');
        await mountLayoutBuilder(host, { model: MODEL, height: '46rem', onsave: () => {} });
        const panel = () => host.querySelector('.lb-panel[slot="commands"]');
        Object.defineProperty(host, 'demoTab', { set() { host.querySelector('pk-dock').shadowRoot.querySelector('pk-tab[value="commands"]').click(); } });
        Object.defineProperty(host, 'demoShow', { set() {
            const input = panel().querySelector('pk-input');
            input.value = 'script';
            input.shadowRoot.querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
        } });
        Object.defineProperty(host, 'demoScript', { set(text) { panel().querySelector('pk-textarea').value = text; panel().querySelector('pk-button[data-run-script]').shadowRoot.querySelector('button').click(); } });
    },
    steps: [
        { wait: 'settle' },
        { set: '#host', prop: 'demoTab', value: true },
        { waitFor: '#host .lb-panel[slot="commands"] pk-input >>> input' },
        { set: '#host', prop: 'demoShow', value: true },
        { waitFor: '#host .lb-panel[slot="commands"] pk-button[data-run-script] >>> button' },
        { set: '#host', prop: 'demoScript', value: 'click toggleBtn\nexpect side collapsed is true' },
        { wait: 600 },
        { shot: 'passing' },
        { set: '#host', prop: 'demoShow', value: true },
        { wait: 200 },
        { set: '#host', prop: 'demoScript', value: 'click toggleBtn\nexpect side collapsed is false' },
        { wait: 600 },
        { shot: 'failing' },
    ],
    expect(t) {
        t.inViewport('#host pk-dock');
    },
};
