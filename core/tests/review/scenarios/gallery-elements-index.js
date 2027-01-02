// The Gallery's Elements index (#2314), in the real app: the cards start at the toolbar's left edge (no dead gutter), a row of cards is one height and a description is clamped to three lines.
import { mountApp } from '../../../js/app.js';

export default {
    name: 'gallery-elements-index',
    issue: [2314],
    elements: ['card', 'grid', 'container'],
    html: '<div id="app"></div>',
    setup(frame) {
        history.replaceState(null, '', '#/gallery/elements');
        globalThis.__app = mountApp(frame.querySelector('#app'), {
            brand: { text: 'Plainkit' }, home: 'gallery', search: false,
            modules: [{ id: 'gallery', title: 'Gallery', load: () => import('../../../site/modules/gallery.js') }],
        });
    },
    steps: [{ wait: 'settle' }, { wait: 2500 }, { shot: 'index' }],
    expect(t) {
        t.visible('#gx-bar');
        t.visible('pk-card[data-gx~="tile"]');
    },
};
