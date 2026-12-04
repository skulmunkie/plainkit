// The layout builder's Styles section (#1997 step 8): a card selected with one style set (--pk-card-radius = --radius-xl, written through the panel), the section open in Properties
// with the hook rows, then a raw value refused with its reason, then the canvas to show the larger corner. Phone: the dock's one strip, Properties and Canvas chosen by script, as a tap would.
const MODEL = { version: 1, seq: 3, nodes: [
    { id: 'n1', tag: 'pk-card', props: { heading: 'Open orders' }, slots: { '': ['Twelve orders are waiting for review.', { id: 'n2', tag: 'pk-button', props: { variant: 'primary' }, slots: { '': ['Review'] } }] } }] };
const DOCK = '#host pk-dock';
const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true, composed: true }));

export default {
    name: 'layout-builder-styles',
    elements: ['dock', 'accordion', 'select', 'input', 'card'],
    issue: 1997,
    html: '<div id="host"></div>',
    async setup(frame) {
        const { mountLayoutBuilder } = await import('../../../modules/layout-builder/layout-builder.js');
        const host = frame.querySelector('#host');
        const builder = await mountLayoutBuilder(host, { model: MODEL });
        const tab = id => host.querySelector('pk-dock').shadowRoot.querySelector(`pk-tab[value="${id}"]`);
        Object.defineProperty(host, 'demoSelect', { set() { builder.select('n1'); } });
        Object.defineProperty(host, 'demoTab', { set(id) { tab(id)?.click(); } });
        Object.defineProperty(host, 'demoOpen', { set() { host.querySelector('.lb-bindings pk-accordion-item:last-child').open = true; } });
        Object.defineProperty(host, 'demoSet', { set() { const s = host.querySelector('.lb-styles [data-hook="--pk-card-radius"]'); s.value = '--radius-xl'; fire(s, 'change'); host.querySelector('.lb-styles [data-hook="--pk-card-radius"]').scrollIntoView({ block: 'center' }); } });
        Object.defineProperty(host, 'demoRaw', { set() {
            host.querySelector('.lb-styles [data-custom="name"]').value = '--pk-card-padding';
            host.querySelector('.lb-styles [data-custom="value"]').value = '10px';
            host.querySelector('.lb-styles [data-set-custom]').click();
        } });
        Object.defineProperty(host, 'demoReveal', { set() { host.querySelector('.lb-style-problem').scrollIntoView({ block: 'end' }); } });
    },
    steps: [
        { wait: 'settle' },
        { set: '#host', prop: 'demoSelect', value: true },
        { set: '#host', prop: 'demoTab', value: 'properties', on: ['phone'] },
        { waitFor: '#host .lb-styles [data-hook]' },
        { set: '#host', prop: 'demoOpen', value: true },
        { set: '#host', prop: 'demoSet', value: true },
        { wait: 'settle' },
        { shot: 'style-set' },
        { set: '#host', prop: 'demoRaw', value: true },
        { wait: 'settle' },
        { set: '#host', prop: 'demoReveal', value: true },
        { wait: 200 },
        { shot: 'refused' },
        { set: '#host', prop: 'demoTab', value: 'canvas', on: ['phone'] },
        { wait: 'settle' },
        { shot: 'canvas' },
    ],
    expect(t) {
        t.inViewport(DOCK);
        t.ok(t.metric('html', 'scrollWidth') <= t.viewport.width + 1, 'the page does not scroll sideways');
    },
};
