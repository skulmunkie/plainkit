// pk-context-menu with a list taller than the viewport (#2290): opened from the keyboard on a target, it must stay inside the viewport and scroll.
export default {
    name: 'context-menu-long',
    elements: ['context-menu', 'menu-item', 'button'],
    html: `<div class="u-p-1r-1p25r"><pk-button id="tg">Press Shift+F10 here</pk-button><pk-context-menu id="menu" for="#tg"><pk-menu-item slot="menu">Action 1</pk-menu-item><pk-menu-item slot="menu">Action 2</pk-menu-item><pk-menu-item slot="menu">Action 3</pk-menu-item><pk-menu-item slot="menu">Action 4</pk-menu-item><pk-menu-item slot="menu">Action 5</pk-menu-item><pk-menu-item slot="menu">Action 6</pk-menu-item><pk-menu-item slot="menu">Action 7</pk-menu-item><pk-menu-item slot="menu">Action 8</pk-menu-item><pk-menu-item slot="menu">Action 9</pk-menu-item><pk-menu-item slot="menu">Action 10</pk-menu-item><pk-menu-item slot="menu">Action 11</pk-menu-item><pk-menu-item slot="menu">Action 12</pk-menu-item><pk-menu-item slot="menu">Action 13</pk-menu-item><pk-menu-item slot="menu">Action 14</pk-menu-item><pk-menu-item slot="menu">Action 15</pk-menu-item><pk-menu-item slot="menu">Action 16</pk-menu-item><pk-menu-item slot="menu">Action 17</pk-menu-item><pk-menu-item slot="menu">Action 18</pk-menu-item><pk-menu-item slot="menu">Action 19</pk-menu-item><pk-menu-item slot="menu">Action 20</pk-menu-item><pk-menu-item slot="menu">Action 21</pk-menu-item><pk-menu-item slot="menu">Action 22</pk-menu-item><pk-menu-item slot="menu">Action 23</pk-menu-item><pk-menu-item slot="menu">Action 24</pk-menu-item><pk-menu-item slot="menu">Action 25</pk-menu-item><pk-menu-item slot="menu">Action 26</pk-menu-item><pk-menu-item slot="menu">Action 27</pk-menu-item><pk-menu-item slot="menu">Action 28</pk-menu-item><pk-menu-item slot="menu">Action 29</pk-menu-item><pk-menu-item slot="menu">Action 30</pk-menu-item><pk-menu-item slot="menu">Action 31</pk-menu-item><pk-menu-item slot="menu">Action 32</pk-menu-item><pk-menu-item slot="menu">Action 33</pk-menu-item><pk-menu-item slot="menu">Action 34</pk-menu-item><pk-menu-item slot="menu">Action 35</pk-menu-item><pk-menu-item slot="menu">Action 36</pk-menu-item><pk-menu-item slot="menu">Action 37</pk-menu-item><pk-menu-item slot="menu">Action 38</pk-menu-item><pk-menu-item slot="menu">Action 39</pk-menu-item><pk-menu-item slot="menu">Action 40</pk-menu-item></pk-context-menu></div>`,
    steps: [
        { focus: '#tg' }, { key: 'ContextMenu' },
        { waitFor: '#menu >>> [part=menu]' }, { shot: 'open' },
        { key: 'Escape' },
    ],
    expect(t) {
        const menu = '#menu >>> [part=menu]';
        t.visible(menu, 'the long context menu'); t.inViewport(menu);
    },
};
