// pk-card as a selectable picture tile (issue 2266): a grid of tiles, one chosen; the ring shows, stays inside the card, and the tile is a real button.
const tile = (id, title, fit, sel) => `<pk-card id="${id}" heading="${title}" selectable ${sel ? 'selected' : ''} fit="${fit}"><svg slot="media" viewBox="0 0 4 3" role="img" aria-label="${title} preview"><rect width="4" height="3" fill="currentColor" opacity="0.18"></rect><circle cx="2" cy="1.5" r="0.8" fill="currentColor"></circle></svg><p>4000 x 3000, 2.1 MB</p><pk-badge slot="footer">RAW</pk-badge><pk-badge slot="footer">Edited</pk-badge></pk-card>`;
export default {
    name: 'card-selectable-tile',
    issue: [2266],
    elements: ['card'],
    // Tiles in a two-column grid with a fixed media height (CSSOM in setup: scenario markup may not carry style attributes).
    setup(frame) { const g = frame.querySelector('#grid'); g.style.display = 'grid'; g.style.gridTemplateColumns = 'repeat(auto-fill, minmax(11rem, 14rem))'; g.style.gap = '1rem'; g.style.padding = '1rem'; for (const c of g.children) c.style.setProperty('--pk-card-media-height', '8rem'); },
    html: `<div id="grid">${tile('a', 'Harbour at dusk', 'contain', false)}${tile('b', 'Market square', 'cover', true)}</div>`,
    steps: [{ wait: 400 }, { shot: 'resting' }, { click: '#a' }, { wait: 'settle' }, { shot: 'both-selected' }, { focus: '#b >>> [part="select"]' }, { shot: 'focused' }],
    expect(t) {
        t.visible('#a', 'the first tile'); t.visible('#b', 'the second tile');
        t.within('#a >>> [part="select"]', '#a');
        t.ok(t.metric('html', 'scrollWidth') <= t.metric('html', 'clientWidth') + 1, 'the page scrolls sideways');
        t.ok(t.metric('#a >>> [part="select"]', 'offsetHeight') >= 44, 'the tile is a 44px target');
    },
};
