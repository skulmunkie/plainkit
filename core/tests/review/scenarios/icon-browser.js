// The Gallery's icon browser (#111): the Icons page with a search typed (by tag) and an icon picked, inside the app's real chrome.
import { mountApp } from '../../../js/app.js';

export default {
    name: 'icon-browser',
    issue: [111],
    elements: ['icon', 'code-block'],
    html: '<div id="app"></div>',
    setup(frame) {
        history.replaceState(null, '', '#/gallery/foundations/icons');
        globalThis.__app = mountApp(frame.querySelector('#app'), {
            brand: { text: 'Plainkit' }, home: 'gallery', search: false,
            modules: [{ id: 'gallery', title: 'Gallery', load: () => import('../../../site/modules/gallery.js') }],
        });
    },
    steps: [
        { waitFor: '#gx-view [data-gx~="icon-tile"]' }, { shot: 'all' },
        { click: '#gx-view pk-input[type=search]' }, { type: 'delete' }, { wait: 1200 }, { shot: 'searched' },
        { click: '#gx-view [data-gx~="icon-tile"]' }, { wait: 1200 }, { shot: 'picked' },
    ],
    expect(t) {
        t.exists('#gx-view');
        if (t.shot === 'searched') {
            const n = document.querySelectorAll('#gx-view [data-gx~="icon-tile"]').length;
            t.ok(n >= 1 && n <= 3, `searching "delete" (a tag) narrows the grid to a few icons (${n})`);
        }
        if (t.shot === 'picked') {
            t.exists('#gx-view [data-gx~="icon-copy"] pk-code-block');
            t.ok(/icon=/.test(location.hash), `the picked icon is in the address (${location.hash})`);
        }
    },
};
