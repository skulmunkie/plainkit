// The theme picker of the app shells (#2387): the settings menu with "Theme: Original / Glass" above the light and dark item, and the frame with Glass chosen.
export default {
    name: 'theme-picker',
    issue: [2387],
    elements: ['app-frame'],
    html: '<pk-app-frame id="f" brand="Shop" nav=\'[{"id":"a","title":"Orders","href":"#a"},{"id":"b","title":"Reports","href":"#b"}]\' current-id="a">'
        + '<main><h1>Orders</h1><pk-card heading="Today"><p id="body">Twelve orders are waiting.</p><pk-button>Add order</pk-button></pk-card></main></pk-app-frame>',
    steps: [{ wait: 'settle' }, { click: '#f >>> [part="settings"] [slot="trigger"]' }, { wait: 'settle' }, { shot: 'menu' }, { click: '#f >>> pk-menu-item[data-look="glass"]' }, { wait: 600 }, { shot: 'glass' }],
    expect(t) {
        if (t.shot === 'glass') t.ok(t.style('#f >>> [part="shell"]', 'background-color') === 'rgba(0, 0, 0, 0)', 'the shell lets the Glass canvas show through');
    },
};
