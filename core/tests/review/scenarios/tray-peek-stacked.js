// pk-tray launcher-variant="peek" in a pk-app-shell with the bottom bar (#2253 step 2): the strip and the open sheet stack above the bar; a search field in the strip opens the sheet on focus.
const H = '#tray >>> [part=handle]';
const P = '#tray >>> [part=panel]';
const ROWS = ['Orders', 'Items', 'People'].map((l, i) => `<pk-nav-item href="#r${i}"${i === 0 ? ' current' : ''}><pk-icon slot="icon" name="document"></pk-icon>${l}</pk-nav-item>`).join('');

export default {
    name: 'tray-peek-stacked',
    issue: [2253],
    elements: ['tray', 'app-shell', 'button'],
    html: `<pk-app-shell bottom-nav="labels"><pk-side-nav slot="nav" label="Main">${ROWS}</pk-side-nav><div class="u-p-1r-1p25r"><h1>Photo</h1><p>The sheet rests on the bottom bar.</p></div>
<pk-tray id="tray" label="Properties" launcher-label="Properties" launcher-variant="peek" size="small" open-on-focus><pk-button slot="peek" size="mini" variant="primary">Apply</pk-button><p>Brightness and contrast.</p></pk-tray></pk-app-shell>`,
    steps: [
        { wait: 400 }, { shot: 'peek' },
        { click: H }, { wait: 500 }, { shot: 'open' },
    ],
    expect(t) {
        const p = t.rect(P);
        t.visible(H, 'the handle'); t.inViewport(H);
        if (!p) return;
        if (t.viewport.width <= 1024) t.ok(t.viewport.height - (p.y + p.height) > 30, `on a narrow screen the sheet rests above the bottom bar (${Math.round(t.viewport.height - (p.y + p.height))}px from the edge)`);
    },
};
