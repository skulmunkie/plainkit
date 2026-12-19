// The site's Overview (#1297): the real site config mounted at its home, the cards the Guides, Gallery, Scorecard and Theme editor modules contribute.
import { mountApp } from '../../../js/app.js';
import config from '../../../site/app.config.js';

export default {
    name: 'site-overview',
    issue: [1297, 2195, 2205],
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
        if (t.viewport.name === 'phone') {
            // #2205: stacked stat cards are one grid gap apart, with no transparent reserve under a card
            const a = t.rect('pk-dashboard-page >>> pk-card:nth-of-type(1)'), b = t.rect('pk-dashboard-page >>> pk-card:nth-of-type(2)');
            t.ok(Math.abs((b.y - (a.y + a.height)) - parseFloat(t.style('pk-dashboard-page >>> [part=grid]', 'row-gap'))) <= 1, `stat cards are ${Math.round(b.y - (a.y + a.height))}px apart, expected the grid gap`);
        }
        if (t.viewport.name === 'desktop') {
            // #2195: Overview has no nav, so its column goes to the page, and the four cards share one row
            t.ok(t.rect('pk-breadcrumb').x < 40, 'the content starts at the left edge: no empty rail column');
            t.sameRow('pk-dashboard-page >>> pk-card:nth-of-type(1)', 'pk-dashboard-page >>> pk-card:nth-of-type(4)', 2);
        }
    },
};
