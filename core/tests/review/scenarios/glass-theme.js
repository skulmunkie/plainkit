// The optional Glass theme (issue 2273): glass cards, nav and dialog over a dot-grid canvas, and a filled primary button, in light and dark (#2388), all from tokens/themes/glass.css.
export default {
    name: 'glass-theme',
    issue: [2273, 2388],
    elements: ['card', 'button', 'navbar', 'dialog'],
    html: '<div id="root" class="glass-canvas">'
        + '<pk-navbar id="nav" label="Main"><a slot="brand" href="#">Glass</a><pk-nav-item href="#" current>Shop</pk-nav-item><pk-nav-item href="#">Journal</pk-nav-item><pk-button slot="actions" variant="ghost" size="mini">Account</pk-button></pk-navbar>'
        + '<pk-grid id="g"><pk-card id="cd" heading="Glass card"><p id="body">Ink text on a glass surface over the canvas.</p>'
        + '<pk-button id="primary">Primary</pk-button> <pk-button id="sec" variant="secondary">Secondary</pk-button></pk-card><pk-card heading="Second card"><p>More content so the canvas dots show beside the cards.</p></pk-card></pk-grid>'
        + '<pk-dialog id="dlg" heading="Dialog on glass"><p>Dialog body.</p></pk-dialog></div>',
    setup(frame) {
        const doc = frame.ownerDocument;
        doc.head.append(Object.assign(doc.createElement('link'), { rel: 'stylesheet', href: new URL('../../../tokens/themes/glass.css', import.meta.url).href }));
    },
    steps: [{ wait: 'settle' }, { shot: 'page' }, { set: '#dlg', attr: 'open', value: '' }, { wait: 'settle' }, { shot: 'dialog' }],
    expect(t) {
        const dark = t.theme === 'dark';
        t.ok(t.style('#root', 'background-color') === (dark ? 'rgb(16, 18, 22)' : 'rgb(238, 240, 243)'), 'the canvas is the glass ground');
        t.ok(/radial-gradient/.test(t.style('#root', 'background-image')) && t.style('#root', 'background-size') === '22px 22px', 'the canvas carries the 22px dot grid');
        t.ok(t.style('#primary >>> [part="control"]', 'background-color') === (dark ? 'rgb(236, 238, 242)' : 'rgb(23, 24, 26)'), 'the primary button takes the theme fill');
        t.ok(t.style('#cd >>> [part="card"]', 'border-radius').startsWith('18px'), 'the card has the 18px radius');
        t.ok((dark ? /rgba\(34, 38, 48, 0\.72\)/ : /rgba\(255, 255, 255, 0\.72\)/).test(t.style('#cd >>> [part="card"]', 'background-color')), 'the card is the 72 percent glass tint');
        t.contrast('#body', '#root', 4.5);
    },
};
