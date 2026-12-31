// pk-range orientation="vertical" (issue 2307): a tall track, minimum at the bottom, Up raises the value; left to right and right to left, and on a phone.
const R = '#r';
export default {
    name: 'range-vertical',
    issue: [2307],
    elements: ['range'],
    html: `<div id="stage" class="u-p-1r-1p25r"><pk-range id="r" orientation="vertical" label="Brush size" value="20" output></pk-range> <pk-range id="d" orientation="vertical" dual label="Band" value-low="25" value-high="75"></pk-range> <pk-range id="h" label="Flat" value="50"></pk-range></div>`,
    steps: [
        { shot: 'rest' },
        { focus: '#r >>> [part=control]' }, { key: 'ArrowUp', times: 30 }, { shot: 'up' },
        { key: 'ArrowDown', times: 60 }, { shot: 'down' },
        { set: '#stage', attr: 'dir', value: 'rtl' }, { shot: 'rtl' },
    ],
    expect(t) {
        const r = t.rect('#r >>> [part=control]'), h = t.rect('#h >>> [part=control]');
        if (r) t.ok(r.height > r.width * 3, `the vertical track is ${Math.round(r.width)}x${Math.round(r.height)}, not taller than wide`);
        if (h) t.ok(h.width > h.height * 3, 'the horizontal one stays flat');
        t.inViewport(R);
        const want = { rest: 20, up: 50, down: 0, rtl: 0 }[t.shot];
        const v = t.text('#r >>> [part=output]').trim();
        if (want !== undefined) t.ok(Number(v) === want, `value ${v} after "${t.shot}", expected ${want}`);
    },
};
