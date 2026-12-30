// pk-button-group as a tool strip (#2256): a vertical strip on desktop, one scrolling row on a phone with the next tool peeking, the chosen tool kept in view.
const TOOLS = ['Pen', 'Find', 'Tune', 'Crop', 'Text', 'Fill', 'Blur'].map((n, i) => `<pk-button stacked toggle${i === 0 ? ' pressed' : ''} variant="plain" block icon-name="${['edit', 'search', 'settings'][i % 3]}">${n}</pk-button>`).join('\n');
export default {
    name: 'button-group-tool-strip',
    issue: [2256],
    elements: ['button-group', 'button'],
    html: `<div id="stage" class="u-p-1r-1p25r"><pk-button-group id="g" orientation="vertical" mode="single" label="Tools">\n${TOOLS}\n</pk-button-group></div>`,
    steps: [
        { waitFor: '#g' }, { shot: 'first' },
        { set: '#g >>> .g', prop: 'scrollLeft', value: 400, on: ['phone'] }, { wait: 300 }, { click: '#g > pk-button:nth-child(7)' }, { wait: 400 }, { shot: 'last-chosen' },
    ],
    expect(t) {
        const g = t.rect('#g'), a = t.rect('#g > pk-button:nth-child(1)'), b = t.rect('#g > pk-button:nth-child(2)');
        if (!g || !a || !b) return;
        if (t.viewport.name === 'phone') {
            t.ok(Math.abs(a.y - b.y) < 1, 'on a phone the tools share one row');
            if (t.shot === 'first') t.ok(t.rect('#g > pk-button:nth-child(5)').right > g.right + 1, 'the fifth tool is cut by the row edge');
            else t.inViewport('#g > pk-button:nth-child(7)');
        } else t.ok(b.y >= a.bottom - 1, 'on desktop the tools stack top to bottom');
    },
};
