// pk-button-group as a tool strip (#2256): a vertical strip on desktop, one scrolling row on a phone with the next tool peeking, the chosen tool kept in view.
const TOOLS = ['Pen', 'Find', 'Tune', 'Crop', 'Text', 'Fill', 'Blur'].map((n, i) => `<pk-button stacked toggle${i === 0 ? ' pressed' : ''} variant="plain" block icon-name="${['edit', 'search', 'settings'][i % 3]}">${n}</pk-button>`).join('\n');
export default {
    name: 'button-group-tool-strip',
    issue: [2256, 2267],
    elements: ['button-group', 'button'],
    html: `<div id="stage" class="u-p-1r-1p25r"><pk-button-group id="g" orientation="vertical" mode="single" label="Tools">\n${TOOLS}\n</pk-button-group> <pk-button-group id="c" orientation="vertical" phone="column" mode="single" label="Column tools">\n${TOOLS.split('\n').slice(0, 3).join('\n')}\n</pk-button-group></div>`,
    steps: [
        { waitFor: '#g' }, { shot: 'first' },
        { set: '#g >>> .g', prop: 'scrollLeft', value: 400, on: ['phone'] }, { wait: 300 }, { click: '#g > pk-button:nth-child(7)' }, { wait: 400 }, { shot: 'last-chosen' },
        { device: { width: 844, height: 390, touch: true } }, { shot: 'land-touch' },
        { device: { width: 844, height: 390, touch: false } }, { shot: 'land-mouse' },
        { device: { width: 375, height: 812, touch: true } }, { shot: 'phone-touch' },
    ],
    expect(t) {
        const c1 = t.rect('#c > pk-button:nth-child(1)'), c2 = t.rect('#c > pk-button:nth-child(2)');
        if (c1 && c2) t.ok(c2.y >= c1.bottom - 1, `${t.shot}: the phone=column group stays a column`);
        if (t.shot === 'land-touch') { const a = t.rect('#g > pk-button:nth-child(1)'), b = t.rect('#g > pk-button:nth-child(2)'); t.ok(Math.abs(a.y - b.y) < 1, 'a phone held sideways: the tools share one row'); return; }
        if (t.shot === 'land-mouse') { const a = t.rect('#g > pk-button:nth-child(1)'), b = t.rect('#g > pk-button:nth-child(2)'); t.ok(b.y >= a.bottom - 1, 'a mouse at 844px: the tools stack'); return; }
        const g = t.rect('#g'), a = t.rect('#g > pk-button:nth-child(1)'), b = t.rect('#g > pk-button:nth-child(2)');
        if (!g || !a || !b) return;
        if (t.viewport.name === 'phone' || t.shot === 'phone-touch') {
            t.ok(Math.abs(a.y - b.y) < 1, 'on a phone the tools share one row');
            if (t.shot === 'first') t.ok(t.rect('#g > pk-button:nth-child(5)').right > g.right + 1, 'the fifth tool is cut by the row edge');
            else if (t.shot === 'last-chosen') t.inViewport('#g > pk-button:nth-child(7)');
        } else t.ok(b.y >= a.bottom - 1, 'on desktop the tools stack top to bottom');
    },
};
