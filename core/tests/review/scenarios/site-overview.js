// The site's Overview (#1297): the real site config mounted at its home, the cards the Guides, Gallery, Scorecard and Theme editor modules contribute.
import { mountApp } from '../../../js/app.js';
import config from '../../../site/app.config.js';

export default {
    name: 'site-overview',
    issue: [1297, 2195],
    elements: ['dashboard-page', 'app-shell', 'card', 'stat'],
    html: '<div id="app"></div>',
    setup(frame) {
        history.replaceState(null, '', '#/overview');
        globalThis.__app = mountApp(frame.querySelector('#app'), config);
    },
    steps: [{ wait: 'settle' }, { wait: 1200 }, { shot: 'overview' }],
    expect(t) {
        t.exists('main#pk-main');
        t.exists('pk-dashboard-page >>> pk-card[data-state=ready]');
        if (t.viewport.name === 'desktop') {
            // #2195: Overview has no nav, so its column goes to the page, and the four cards share one row
            t.ok(t.rect('pk-breadcrumb').x < 40, 'the content starts at the left edge: no empty rail column');
            t.sameRow('pk-dashboard-page >>> pk-card:nth-of-type(1)', 'pk-dashboard-page >>> pk-card:nth-of-type(4)', 2);
        }
    },
};
