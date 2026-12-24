// A module switch between a module with a side nav and one without (#2215): the main column slides to its new place instead of jumping. One shot part way through the slide
// (the vacated strip shows the shell background, nothing clips, the nav and the column do not overlap), one at rest. On a phone the nav is a drawer and nothing moves: the phone run shows the resting page twice.
import { mountApp, defineModule } from '../../../js/app.js';

const page = (heading, text) => host => {
    const h1 = host.ownerDocument.createElement('h1'), p = host.ownerDocument.createElement('pk-card');
    h1.textContent = heading;
    p.setAttribute('heading', 'About this page');
    p.textContent = text;
    host.append(h1, p);
};
const orders = defineModule({ id: 'orders', title: 'Orders', nav: () => [{ id: 'all', title: 'All orders', route: '/', icon: 'receipt' }, { id: 'open', title: 'Open', route: '/open' }], routes: [{ path: '/', label: 'All orders', page: 'custom', config: { mount: page('All orders', 'Every order.') } }, { path: '/open', label: 'Open', page: 'custom', config: { mount: page('Open orders', 'Orders still to ship.') } }] });
const overview = defineModule({ id: 'overview', title: 'Overview', routes: [{ path: '/', page: 'custom', config: { mount: page('Overview', 'No menu here: the page takes the nav column.') } }] });

export default {
    name: 'app-shell-nav-toggle',
    issue: [2215],
    elements: ['app-shell'],
    html: '<div id="app"></div>',
    setup(frame) {
        history.replaceState(null, '', '#/orders');
        globalThis.__app = mountApp(frame.querySelector('#app'), {
            brand: { text: 'Acme' }, home: 'orders',
            modules: [{ id: 'orders', title: 'Orders', icon: 'receipt', load: async () => orders }, { id: 'overview', title: 'Overview', icon: 'document', nav: false, load: async () => overview }],
        });
    },
    steps: [
        { wait: 'settle' }, { shot: 'with-nav' },
        { click: 'pk-navbar pk-dropdown:not([slot=actions]) [slot=trigger]', on: ['desktop'] }, { click: 'pk-navbar pk-menu-item[data-module=overview]', on: ['desktop'] },
        { wait: 70, on: ['desktop'] }, { shot: 'mid-slide', on: ['desktop'] },
        { wait: 'settle' }, { shot: 'no-nav' },
    ],
    expect(t) {
        const desktop = t.viewport.name === 'desktop';
        t.exists('main#pk-main');
        if (t.shot === 'with-nav' && desktop) t.visible('#pk-nav');
        if (t.shot === 'mid-slide') { t.exists('#pk-main h1'); t.inViewport('#pk-main'); }
        if (t.shot === 'no-nav') {
            if (desktop) { t.hasText('#pk-main h1', 'Overview'); t.hidden('#pk-nav', 'the nav (its column went to the page)'); t.ok(Math.abs(t.rect('pk-app-shell >>> [part=main]')?.x ?? 99) <= 1, 'the column rests at the left edge'); }
        }
    },
};
