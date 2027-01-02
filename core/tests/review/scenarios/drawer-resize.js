// A resizable drawer at rest and with its handle focused, on both edges; on a phone the handle is gone (#2229).
export default {
    name: 'drawer-resize',
    elements: ['drawer'],
    html: `<pk-drawer id="right" heading="Filters" resizable open><p>Drag or use the arrow keys on the inner edge.</p></pk-drawer>`,
    steps: [
        { shot: 'rest' },
        { focus: '#right >>> [part=resize]' }, { shot: 'handle-focus' },
        { set: '#right', attr: 'side', value: 'left' }, { shot: 'left' },
    ],
    expect(t) {
        const handle = '#right >>> [part=resize]';
        if (t.viewport.name === 'phone') t.ok(t.style(handle, 'display') === 'none', 'a phone drawer has no resize handle');
        else {
            t.ok(t.style(handle, 'display') !== 'none', 'the resize handle is shown on a desktop');
            if (t.shot === 'handle-focus') t.ringVisible(handle);
        }
    },
};
