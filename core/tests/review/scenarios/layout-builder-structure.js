// The layout builder's Structure tab (#1997 step 3): named slots are rows one level in under their container (an empty one reads "(empty)"), and a node's row
// dragged over the footer slot row marks it as the drop target. Phone: the Structure tab of the dock's one strip.
const PAGE = '<pk-stack gap="md"><h2>Welcome</h2><pk-card heading="Next step"><p>Waiting for review.</p></pk-card></pk-stack>';
const DOCK = '#host pk-dock';

export default {
    name: 'layout-builder-structure',
    elements: ['dock', 'tree', 'tree-item'],
    issue: 1997,
    html: '<div id="host"></div>',
    async setup(frame) {
        const { mountLayoutBuilder } = await import('../../../modules/layout-builder/layout-builder.js');
        const host = frame.querySelector('#host');
        await mountLayoutBuilder(host, { html: PAGE, onsave: () => {} });
        const pointer = (target, type, x, y) => target.dispatchEvent(new PointerEvent(type, { pointerId: 9, clientX: x, clientY: y, button: 0, bubbles: true, composed: true }));
        const row = label => [...host.querySelectorAll('pk-tree pk-tree-item')].find(i => i.getAttribute('label') === label).shadowRoot.querySelector('[part=row]').getBoundingClientRect();
        // The heading's row dragged over the empty footer slot row (no pointer up until demoDragEnd).
        Object.defineProperty(host, 'demoDrag', { set() {
            const a = row('h2: Welcome'), b = row('footer (empty)');
            const from = [...host.querySelectorAll('pk-tree pk-tree-item')].find(i => i.getAttribute('label') === 'h2: Welcome');
            pointer(from, 'pointerdown', a.left + 20, a.top + a.height / 2);
            pointer(window, 'pointermove', b.left + 20, b.top + b.height / 2);
        } });
        Object.defineProperty(host, 'demoDragEnd', { set() { pointer(window, 'pointercancel', 0, 0); } });
    },
    steps: [
        { wait: 'settle' },
        { click: `${DOCK} >>> pk-tab[value="structure"]` },
        { shot: 'slot-rows' },
        { set: '#host', prop: 'demoDrag', value: true },
        { shot: 'drag-over-slot' },
        { set: '#host', prop: 'demoDragEnd', value: true },
    ],
    expect(t) {
        t.visible('#host pk-tree pk-tree-item[data-lb-slot="footer"]', 'the footer slot row is drawn');
        t.inViewport(DOCK);
    },
};
