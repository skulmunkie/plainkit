// The layout builder's Examples > Load example picker (#2328): the open picker (kind and example selects, Load and Cancel), then a loaded layout example in the tree and canvas.
// Desktop and phone: the picker must sit inside the viewport and its controls stay reachable by touch.
export default {
    name: 'layout-builder-examples',
    elements: ['dock', 'dialog', 'select'],
    issue: 2328,
    html: '<div id="host"></div>',
    async setup(frame) {
        const { mountLayoutBuilder } = await import('../../../modules/layout-builder/layout-builder.js');
        const host = frame.querySelector('#host');
        await mountLayoutBuilder(host, {});
        Object.defineProperty(host, 'demoOpen', { set() { host.querySelector('pk-menu-item[data-action="examples"]').click(); } });
        Object.defineProperty(host, 'demoKind', {
            set(kind) {
                const select = host.querySelector('[data-role="example-kind"]');
                select.value = kind; select.dispatchEvent(new CustomEvent('pk-value-change', { bubbles: true }));
            },
        });
        Object.defineProperty(host, 'demoLoad', { set() { host.querySelector('[data-role="example-load"]').click(); } });
    },
    steps: [
        { wait: 'settle' },
        { set: '#host', prop: 'demoOpen', value: true },
        { waitFor: '#host [data-role="example-kind"]' },
        { wait: 400 },
        { shot: 'picker' },
        { set: '#host', prop: 'demoKind', value: 'layout' },
        { wait: 200 },
        { set: '#host', prop: 'demoLoad', value: true },
        { wait: 800 },
        { shot: 'loaded' },
    ],
    expect(t) {
        if (t.shot === 'picker') { t.inViewport('#host [data-role="example-kind"]'); t.inViewport('#host [data-role="example-load"]'); }
        else t.inViewport('#host pk-dock');
    },
};
