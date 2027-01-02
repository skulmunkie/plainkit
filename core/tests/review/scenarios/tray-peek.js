// pk-tray launcher-variant="peek" (#2253): a strip on the bottom edge (handle, title, main action) that expands over the page when the handle is tapped.
const H = '#tray >>> [part=handle]';
const HC = '#tray >>> [part=handle] >>> [part=control]';
const P = '#tray >>> [part=panel]';

export default {
    name: 'tray-peek',
    issue: [2253],
    elements: ['tray', 'button'],
    html: `<div id="wrap" class="u-p-1r-1p25r">
<h1>Photo</h1>
<p>The canvas behind the sheet stays usable: there is no backdrop and no focus trap.</p>
<pk-tray id="tray" label="Properties" launcher-label="Properties" launcher-variant="peek" size="small"><pk-button slot="peek" size="mini" variant="primary">Apply</pk-button><p>Brightness, contrast and the rest of the properties.</p></pk-tray>
</div>`,
    steps: [
        { shot: 'peek' },
        { click: H }, { wait: 500 }, { shot: 'open' },
        { click: H }, { wait: 500 }, { shot: 'peek-again' },
    ],
    expect(t) {
        const v = t.viewport, p = t.rect(P);
        t.visible(H, 'the handle'); t.inViewport(H);
        if (!p) return;
        t.ok(Math.abs(v.height - (p.y + p.height)) <= 1 && Math.abs(p.width - v.width) <= 1, 'the sheet is pinned to the bottom edge across the viewport');
        if (t.shot === 'open') t.ok(p.height > 90, `open it is a sheet (${Math.round(p.height)}px)`);
        else t.ok(p.height < 90, `at rest it is only the strip (${Math.round(p.height)}px)`);
        t.ok(t.attr(HC, 'aria-expanded') === (t.shot === 'open' ? 'true' : 'false'), 'the handle reports the state');
    },
};
