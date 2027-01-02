// The Icon maker page (#2330): empty, then with two converted icons (one scaled from 48, one taking a built-in name). Measured: the previews and the table sit inside the page, nothing overflows sideways.
import iconMaker from '../../../modules/icon-maker/icon-maker.js';

export default {
    name: 'icon-maker',
    issue: 2330,
    elements: ['dropzone', 'table', 'textarea'],
    html: `<div class="rv-page"><pk-button id="load" size="small">Load two sample files</pk-button><div id="host"></div></div>`,
    async setup(frame) {
        const host = frame.querySelector('#host'), doc = frame.ownerDocument;
        await iconMaker.routes[0].config.mount(host);
        frame.querySelector('#load').addEventListener('click', () => {
            const files = [['<svg viewBox="0 0 24 24" fill="red"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>', 'search.svg'], ['<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="16"/><line x1="24" y1="8" x2="24" y2="40"/></svg>', 'Globe Big.svg']].map(([t, n]) => new doc.defaultView.File([t], n, { type: 'image/svg+xml' }));
            host.querySelector('pk-dropzone').dispatchEvent(new doc.defaultView.CustomEvent('pk-files', { detail: { files, rejected: [], count: 2, rejectedCount: 0 } }));
        });
    },
    steps: [{ wait: 'settle' }, { shot: 'empty' }, { click: '#load' }, { wait: 400 }, { waitFor: '[data-im=previews]' }, { shot: 'two-icons' }],
    expect(t) {
        t.within('.im-page', '.rv-page');
        if (t.shot === 'two-icons') t.exists('[data-im=previews]');
    },
};
