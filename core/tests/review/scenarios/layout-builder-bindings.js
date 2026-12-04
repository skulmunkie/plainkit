// The layout builder's Bindings section and Preview (#1997 step 7): a button named toggleBtn toggles `collapsed` on the side nav named side. The shots: the
// button selected with its binding row in Properties, a binding the model refuses (a call without a method) with the reason under the rows, Preview on, and
// the side nav collapsed by a click in Preview. Phone: the dock's one strip, Properties and Canvas chosen by script, as a tap would.
const MODEL = { version: 2, seq: 4, nodes: [
    { id: 'n1', tag: 'pk-side-nav', name: 'side', props: { label: 'Main' }, slots: { '': [{ id: 'n3', tag: 'pk-nav-item', props: { href: '#' }, slots: { '': ['Dashboard'] } }] } },
    { id: 'n2', tag: 'pk-button', name: 'toggleBtn', props: { variant: 'primary' }, on: { click: [{ do: 'set', target: '#side', prop: 'collapsed', value: 'toggle' }] }, slots: { '': ['Toggle menu'] } }] };
const DOCK = '#host pk-dock';

export default {
    name: 'layout-builder-bindings',
    elements: ['dock', 'accordion', 'select', 'input', 'design-surface'],
    issue: 1997,
    html: '<div id="host"></div>',
    async setup(frame) {
        const { mountLayoutBuilder } = await import('../../../modules/layout-builder/layout-builder.js');
        const host = frame.querySelector('#host');
        const builder = await mountLayoutBuilder(host, { model: MODEL });
        const tab = id => host.querySelector('pk-dock').shadowRoot.querySelector(`pk-tab[value="${id}"]`);
        Object.defineProperty(host, 'demoSelect', { set() { builder.select('n2'); } });
        Object.defineProperty(host, 'demoTab', { set(id) { tab(id)?.click(); } });
        Object.defineProperty(host, 'demoPreview', { set() { host.querySelector('pk-button[data-preview]').click(); } });
        Object.defineProperty(host, 'demoInvalid', { set() {
            const sel = host.querySelector('.lb-bind [data-row="0"] [data-k="do"]');
            sel.value = 'call'; sel.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        } });
        Object.defineProperty(host, 'demoReveal', { set() { host.querySelector('.lb-bind-problem').scrollIntoView({ block: 'end' }); } });
        Object.defineProperty(host, 'demoPress', { set() { host.querySelector('pk-design-surface [data-lb-id="n2"]').click(); } });
    },
    steps: [
        { wait: 'settle' },
        { set: '#host', prop: 'demoSelect', value: true },
        { set: '#host', prop: 'demoTab', value: 'properties', on: ['phone'] },
        { waitFor: '#host .lb-bind [data-row="0"]' },
        { wait: 'settle' },
        { shot: 'binding' },
        { set: '#host', prop: 'demoInvalid', value: true },
        { wait: 'settle' },
        { set: '#host', prop: 'demoReveal', value: true },
        { wait: 200 },
        { shot: 'refused' },
        { set: '#host', prop: 'demoTab', value: 'canvas', on: ['phone'] },
        { set: '#host', prop: 'demoPreview', value: true },
        { wait: 'settle' },
        { shot: 'preview' },
        { set: '#host', prop: 'demoPress', value: true },
        { wait: 400 },
        { shot: 'preview-clicked' },
    ],
    expect(t) {
        t.inViewport(DOCK);
        t.ok(t.metric('html', 'scrollWidth') <= t.viewport.width + 1, 'the page does not scroll sideways');
    },
};
