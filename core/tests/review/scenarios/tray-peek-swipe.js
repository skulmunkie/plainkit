// pk-tray launcher-variant="peek" (#2253 step 3): on a touch phone the strip is the swipe target (swipe up expands, swipe down collapses; the real drags are measured in the browser cases, a scenario step cannot drag).
const H = '#tray >>> [part=handle]';
const S = '#tray >>> [part=peek]';
const P = '#tray >>> [part=panel]';

export default {
    name: 'tray-peek-swipe',
    issue: [2253],
    elements: ['tray', 'button'],
    html: `<div id="wrap" class="u-p-1r-1p25r">
<h1>Photo</h1>
<p>Swipe the strip up to open the properties, down to put it back. A tap or Enter on the handle does the same.</p>
<pk-tray id="tray" label="Properties" launcher-label="Properties" launcher-variant="peek" size="small"><pk-button slot="peek" size="mini" variant="primary">Apply</pk-button><p>Brightness, contrast and the rest of the properties.</p></pk-tray>
</div>`,
    steps: [
        { device: { width: 390, height: 844, touch: true } }, { wait: 300 },
        { shot: 'touch-peek' },
        { set: '#tray', attr: 'open', value: '' }, { wait: 500 }, { shot: 'touch-open' },
        { set: '#tray', prop: 'open', value: false }, { wait: 500 }, { shot: 'touch-collapsed' },
    ],
    expect(t) {
        const s = t.rect(S), p = t.rect(P);
        t.visible(H, 'the handle'); t.inViewport(H);
        if (!s || !p) return;
        t.ok(s.height >= 40, `the swipe strip is at least a touch target tall (${Math.round(s.height)}px)`);
        t.ok(Math.abs(s.y - p.y) <= 1, 'the strip is the sheet\'s top edge (the viewport changes size with the emulated device, so the bottom edge is read in the screenshot)');
        if (t.shot === 'touch-open') t.ok(p.height > s.height + 40, `open it is a sheet over the strip (${Math.round(p.height)}px)`);
        else t.ok(p.height < s.height + 40, `collapsed it is only the strip (${Math.round(p.height)}px)`);
    },
};
