// pk-tabs variant="pill" (issue 2274): rounded tabs, the selected one raised; horizontal, vertical, keyboard focus, phone strip.
const T = ['All works', 'Prints and posters', 'Original paintings', 'Sculpture', 'Commissions'].map((n, i) => `<pk-tab value="p${i}">${n}</pk-tab><pk-tab-panel value="p${i}">${n} go here.</pk-tab-panel>`).join('');

export default {
    name: 'tabs-pill',
    elements: ['tabs'],
    issue: [2274],
    html: `<div class="u-p-1r-1p25r"><pk-tabs id="t1" variant="pill" value="p0">${T}</pk-tabs></div><div class="u-p-1r-1p25r"><pk-tabs id="t2" variant="pill" orientation="vertical" value="p1">${T}</pk-tabs></div><div class="u-p-1r-1p25r" dir="rtl"><pk-tabs id="t3" variant="pill" overflow="wrap" value="p0">${T}</pk-tabs></div>`,
    steps: [
        { shot: 'rest' },
        { focus: '#t1 pk-tab' }, { key: 'ArrowRight' }, { wait: 'settle' }, { shot: 'second-focused' },
    ],
    expect(t) {
        t.ok(t.attr('#t1', 'variant') === 'pill', 'the pill variant is set');
        t.visible('#t1 pk-tab[selected]', 'the selected tab');
        t.visible('#t2 pk-tab[selected]', 'the selected vertical tab');
        if (t.shot === 'second-focused') t.ok(t.attr('#t1', 'value') === 'p1', 'ArrowRight selected the second tab');
        const first = t.rect('#t1 pk-tab');
        t.ok(first.height >= 43.5, `a pill tab is at least 44px tall (${first.height})`);
    },
};
