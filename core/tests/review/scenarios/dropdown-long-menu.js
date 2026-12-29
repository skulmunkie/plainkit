// pk-dropdown with a long menu (issue 2254): on a phone the menu uses the room below its trigger, and a scroll shadow shows that items are cut off.
const MENU = '#d1 >>> [part=menu]';

export default {
    name: 'dropdown-long-menu',
    issue: [2254],
    elements: ['dropdown', 'menu-item'],
    html: `<div class="u-p-1r-1p25r"><pk-dropdown id="d1"><pk-button id="b1" slot="trigger" variant="secondary">Tools</pk-button>
<pk-menu-item>Tool 1</pk-menu-item><pk-menu-item>Tool 2</pk-menu-item><pk-menu-item>Tool 3</pk-menu-item><pk-menu-item>Tool 4</pk-menu-item><pk-menu-item>Tool 5</pk-menu-item><pk-menu-item>Tool 6</pk-menu-item><pk-menu-item>Tool 7</pk-menu-item><pk-menu-item>Tool 8</pk-menu-item><pk-menu-item>Tool 9</pk-menu-item><pk-menu-item>Tool 10</pk-menu-item><pk-menu-item>Tool 11</pk-menu-item><pk-menu-item>Tool 12</pk-menu-item><pk-menu-item>Tool 13</pk-menu-item><pk-menu-item>Tool 14</pk-menu-item><pk-menu-item>Tool 15</pk-menu-item><pk-menu-item>Tool 16</pk-menu-item><pk-menu-item>Tool 17</pk-menu-item><pk-menu-item>Tool 18</pk-menu-item><pk-menu-item>Tool 19</pk-menu-item><pk-menu-item>Tool 20</pk-menu-item>
</pk-dropdown></div>`,
    steps: [
        { click: '#b1' }, { shot: 'rest' },
        { scroll: MENU, to: 100 }, { shot: 'middle' },
        { scroll: MENU, to: 5000 }, { shot: 'end' },
    ],
    expect(t) {
        t.visible(MENU, 'the open menu');
        t.inViewport(MENU);
        if (t.shot === 'rest' && t.viewport.name === 'phone') t.ok(t.rect(MENU).height > 400, 'on a phone the long menu is taller than the 24rem cap');
        t.ok(t.metric(MENU, 'scrollHeight') > t.metric(MENU, 'clientHeight'), 'twenty items overflow the menu, so it scrolls');
    },
};
