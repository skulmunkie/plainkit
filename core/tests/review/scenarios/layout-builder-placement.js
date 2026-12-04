// The layout builder's placement rules (#1997 step 1): an app shell from the palette held over a card is refused. The drop line turns to its danger colour and the
// status line gives the reason; nothing is added. (A page root on the bare page replaces the root: covered by the browser case.)
const PAGE = '<pk-stack gap="md"><h2>Welcome</h2><pk-card heading="Next step"><p>Waiting for review.</p></pk-card></pk-stack>';
const DOCK = '#host pk-dock';

export default {
    name: 'layout-builder-placement',
    elements: ['design-surface', 'dock'],
    issue: 1997,
    html: '<div id="host"></div>',
    async setup(frame) {
        const { mountLayoutBuilder } = await import('../../../modules/layout-builder/layout-builder.js');
        const host = frame.querySelector('#host');
        await mountLayoutBuilder(host, { html: PAGE, onsave: () => {} });
        const pointer = (target, type, x, y) => target.dispatchEvent(new PointerEvent(type, { pointerId: 9, clientX: x, clientY: y, button: 0, bubbles: true, composed: true }));
        // A palette drag of pk-app-shell held over the card's paragraph (no pointer up until demoDragEnd).
        Object.defineProperty(host, 'demoDrag', { set() {
            const b = host.querySelector('.lb-palette pk-button[data-tag="pk-app-shell"]'), c = b.getBoundingClientRect();
            const p = host.querySelector('pk-design-surface pk-card p').getBoundingClientRect();
            pointer(b, 'pointerdown', c.left + 4, c.top + 4);
            pointer(window, 'pointermove', p.left + p.width / 2, p.top + p.height / 2);
        } });
        Object.defineProperty(host, 'demoDragEnd', { set() { pointer(window, 'pointercancel', 0, 0); } });
    },
    steps: [
        { wait: 'settle' },
        { click: `${DOCK} >>> pk-tab[value="canvas"]`, on: ['phone'] },
        { set: '#host', prop: 'demoDrag', value: true },
        { shot: 'refused-in-card' },
        { set: '#host', prop: 'demoDragEnd', value: true },
    ],
    expect(t) {
        t.visible('#host .lb-status', 'the reason is shown');
        t.ok(/page root/.test(t.text('#host .lb-status') ?? ''), 'the status line says an app shell is a page root');
        t.inViewport(DOCK);
    },
};
