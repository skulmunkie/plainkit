// pk-toast-stack below a persistent header (#2255): a pk-app-shell with a header action and a top toast. The consumer sets
// --pk-toast-stack-offset-block-start to the header's height (var(--app-header-h)), so the toast does not cover the header's buttons.
export default {
    name: 'toast-stack-header',
    elements: ['toast-stack', 'app-shell'],
    html: `<pk-app-shell id="shell"><button slot="header" id="save">Save</button><p>Page content.</p></pk-app-shell>
<pk-toast-stack id="stack" position="top"><pk-toast id="t1" kind="success" duration="0">Saved.</pk-toast></pk-toast-stack>`,
    setup(frame) { frame.querySelector('#stack').style.setProperty('--pk-toast-stack-offset-block-start', 'var(--app-header-h)'); },
    steps: [{ wait: 'settle' }, { shot: 'below-header' }],
    expect(t) {
        t.inViewport('#t1');
        t.noOverlap('#t1', '#save');
        const toast = t.rect('#t1'), head = t.rect('#shell >>> [part=header]');
        if (toast && head) t.ok(toast.y >= head.bottom - 1, `the toast top (${Math.round(toast.y)}) is inside the header, which ends at ${Math.round(head.bottom)}`);
    },
};
