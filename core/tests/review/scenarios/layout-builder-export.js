// The layout builder's export (#1997 step 9): a styled and bound page, the HTML tab with its Download button, then Download pressed (the anchor click is stubbed, so no file dialog opens)
// to show the status line naming the files. Phone: the dock's one strip, the HTML tab chosen by script, as a tap would.
const MODEL = { version: 2, seq: 4, nodes: [
    { id: 'n1', tag: 'pk-side-nav', name: 'side', props: { label: 'Main' }, slots: { '': [{ id: 'n3', tag: 'pk-nav-item', props: { href: '#' }, slots: { '': ['Dashboard'] } }] } },
    { id: 'n2', tag: 'pk-button', name: 'toggleBtn', props: {}, style: { '--pk-button-radius': 'var(--radius-lg)' }, on: { click: [{ do: 'set', target: '#side', prop: 'collapsed', value: 'toggle' }] }, slots: { '': ['Toggle'] } }] };
const DOCK = '#host pk-dock';

export default {
    name: 'layout-builder-export',
    elements: ['dock', 'code-block', 'button'],
    issue: 1997,
    html: '<div id="host"></div>',
    async setup(frame) {
        const { mountLayoutBuilder } = await import('../../../modules/layout-builder/layout-builder.js');
        const host = frame.querySelector('#host');
        const builder = await mountLayoutBuilder(host, { model: MODEL });
        const tab = id => host.querySelector('pk-dock').shadowRoot.querySelector(`pk-tab[value="${id}"]`);
        Object.defineProperty(host, 'demoTab', { set(id) { tab(id)?.click(); } });
        Object.defineProperty(host, 'demoDownload', { set() {
            const real = HTMLAnchorElement.prototype.click;
            HTMLAnchorElement.prototype.click = function () { if (!this.hasAttribute('download')) real.call(this); };
            try { host.querySelector('pk-button[data-download]').click(); } finally { HTMLAnchorElement.prototype.click = real; }
        } });
    },
    steps: [
        { wait: 'settle' },
        { set: '#host', prop: 'demoTab', value: 'html' },
        { wait: 'settle' },
        { shot: 'html-tab' },
        { set: '#host', prop: 'demoDownload', value: true },
        { wait: 'settle' },
        { shot: 'downloaded' },
    ],
    expect(t) {
        t.inViewport(DOCK);
        t.inViewport('#host pk-button[data-download]');
        t.ok(t.metric('html', 'scrollWidth') <= t.viewport.width + 1, 'the page does not scroll sideways');
    },
};
