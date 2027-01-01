// pk-curve (issue 2308): the resting graph, a focused point with its ring, a point moved with the keys, and the phone with its 44px hit areas. The graph stays square and every point stays inside it.
export default {
    name: 'curve',
    issue: [2308],
    elements: ['curve'],
    html: `<div id="stage" class="u-p-1r-1p25r"><pk-curve id="c" label="Tone curve" value="[[0,0],[0.3,0.2],[0.7,0.85],[1,1]]"></pk-curve></div>`,
    steps: [
        { waitFor: '#c >>> [part=plot]' },
        { shot: 'resting' },
        { focus: '#c >>> .pt:nth-of-type(2)' },
        { shot: 'focused' },
        { key: 'ArrowUp', times: 10 }, { key: 'ArrowRight', times: 5 },
        { shot: 'moved' },
    ],
    expect(t) {
        t.visible('#c >>> [part=plot]', 'the graph');
        const g = t.rect('#c >>> [part=plot]');
        if (g) t.ok(Math.abs(g.width - g.height) <= 1, `the graph is square: ${g.width} by ${g.height}`);
        t.within('#c >>> .pt:nth-of-type(2)', '#c >>> [part=plot]', 0);
        t.within('#c >>> .pt:nth-of-type(3)', '#c >>> [part=plot]', 0);
        const p = t.rect('#c >>> .pt:nth-of-type(2)');
        if (p && t.viewport.name === 'phone') t.ok(p.width >= 44 && p.height >= 44, `the hit area is ${p.width} by ${p.height}`);
        if (t.shot === 'moved') t.ok(t.attr('#c >>> .pt:nth-of-type(2)', 'aria-valuenow') === '30', 'ten ArrowUp presses raise the point from 20 to 30 percent');
    },
};
