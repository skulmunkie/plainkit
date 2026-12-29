// pk-canvas rotation (#2241): a selected item turned 30 degrees shows a turned frame, turned handles and the round rotate handle above it, inside the surface, desktop and phone.
const F = '#surface >>> [part=frame]';
const SEL = '#surface >>> [part=selection] > [data-sel]';
const H = n => `#surface >>> [part=selection] > [data-handle="${n}"]`;
const TURN = '#surface >>> [part=selection] > [data-turn]';

export default {
    name: 'canvas-rotate',
    issue: [2241],
    elements: ['canvas'],
    html: `<div id="wrap" class="u-p-1r-1p25r"><pk-canvas id="surface" label="Layers" selectable grid="20" selection='["card"]'><svg width="360" height="300"><rect id="card" data-id="card" data-r="30" x="120" y="100" width="120" height="70" transform="rotate(30 180 135)" tabindex="0" role="button" aria-label="Card" fill="currentColor" fill-opacity="0.15"></rect></svg></pk-canvas></div>`,
    steps: [{ wait: 300 }, { waitFor: TURN }, { shot: 'turned' }],
    expect(t) {
        t.visible(SEL, 'the turned selection frame');
        t.visible(TURN, 'the rotate handle'); t.within(TURN, F);
        for (const n of ['nw', 'se']) { t.visible(H(n), `the ${n} handle`); t.within(H(n), F); }
        const turn = t.rect(TURN), nw = t.rect(H('nw'));
        if (turn && nw) t.ok(turn.y < nw.y || turn.x > nw.x, 'the rotate handle sits beyond the frame, on its turned top side');
    },
};
