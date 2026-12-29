// pk-menu-bar (#2240): a File / Edit / View bar with one menu open (desktop), and the folded Menu button with the bar disclosed (phone).
export default {
    name: 'menu-bar',
    issue: [2240],
    elements: ['menu-bar', 'dropdown', 'menu-item'],
    html: `<div class="u-p-1r-1p25r">
<pk-menu-bar id="mb" label="Application">
<pk-dropdown id="file"><button slot="trigger">File</button><pk-menu-item>New<span slot="suffix">Ctrl+N</span></pk-menu-item><pk-menu-item>Open<span slot="suffix">Ctrl+O</span></pk-menu-item><pk-menu-item type="divider"></pk-menu-item><pk-menu-item>Save<span slot="suffix">Ctrl+S</span></pk-menu-item></pk-dropdown>
<pk-dropdown id="edit"><button slot="trigger">Edit</button><pk-menu-item>Undo<span slot="suffix">Ctrl+Z</span></pk-menu-item><pk-menu-item>Redo<span slot="suffix">Ctrl+Y</span></pk-menu-item></pk-dropdown>
<pk-dropdown id="view"><button slot="trigger">View</button><pk-menu-item type="checkbox" checked>Grid</pk-menu-item><pk-menu-item type="checkbox">Rulers</pk-menu-item></pk-dropdown>
</pk-menu-bar>
<p>The canvas sits under the menu bar.</p>
</div>`,
    steps: [
        { shot: 'rest' },
        { click: '#mb >>> [part=toggle]', on: ['phone'] }, { wait: 200 },
        { click: '#file > button' }, { wait: 300 }, { shot: 'file-open' },
        { hover: '#edit > button', on: ['desktop'] }, { wait: 300 }, { shot: 'edit-open', on: ['desktop'] },
    ],
    expect(t) {
        if (t.shot === 'edit-open') t.ok(t.attr('#edit', 'open') !== null && t.attr('#file', 'open') === null, 'hovering Edit moved the open menu from File to Edit');
        if (t.shot === 'file-open') t.ok(t.attr('#file', 'open') !== null, 'File is open');
    },
};
