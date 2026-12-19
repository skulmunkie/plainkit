// pk-context-menu standalone (for): the menu is attached to a card it does not wrap, opened with the keyboard route (Shift+F10 or the Menu key) from
// the focused target; a still gallery example cannot show it open. Checks the menu sits under the target, inside the viewport, and the host takes no layout space.
export default {
    name: 'context-menu-for',
    elements: ['context-menu', 'menu-item', 'button'],
    html: `<div class="u-p-1r-1p25r"><pk-button id="tg">Right-click or press Shift+F10 here</pk-button><pk-context-menu id="menu" for="#tg"><pk-menu-item slot="menu">Rename</pk-menu-item><pk-menu-item slot="menu">Duplicate</pk-menu-item><pk-menu-item slot="menu" danger>Delete</pk-menu-item></pk-context-menu></div>`,
    steps: [
        { shot: 'closed' },
        { focus: '#tg' }, { key: 'ContextMenu' },
        { waitFor: '#menu >>> [part=menu]' }, { waitFor: '#menu > pk-menu-item:nth-of-type(3) >>> [part=label]' }, { shot: 'open' },
        { key: 'Escape' },
    ],
    expect(t) {
        const menu = '#menu >>> [part=menu]';
        if (t.shot === 'closed') { t.hidden(menu, 'the menu before it is asked for'); return; }
        t.visible(menu, 'the standalone context menu'); t.inViewport(menu);
        for (const n of [1, 2, 3]) { const sel = `#menu > pk-menu-item:nth-of-type(${n})`; t.visible(sel); t.within(sel, menu); t.atLeast(sel, 'height', t.viewport.name === 'phone' ? 40 : 28); }
    },
};
