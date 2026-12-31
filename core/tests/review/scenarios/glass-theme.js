// The optional Glass theme (issue 2273): glass cards, nav and dialog over a dot-grid canvas, and a primary button filled with the ink colour, all from tokens/themes/glass.css.
export default {
    name: 'glass-theme',
    issue: [2273],
    elements: ['card', 'button', 'navbar', 'dialog'],
    themes: ['light'],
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
        t.ok(t.style('#root', 'background-color') === 'rgb(238, 240, 243)', 'the canvas is #eef0f3');
        t.ok(/radial-gradient/.test(t.style('#root', 'background-image')) && t.style('#root', 'background-size') === '22px 22px', 'the canvas carries the 22px dot grid');
        t.ok(t.style('#primary >>> [part="control"]', 'background-color') === 'rgb(23, 24, 26)', 'the primary button is filled with the ink colour');
        t.ok(t.style('#cd >>> [part="card"]', 'border-radius').startsWith('18px'), 'the card has the 18px radius');
        t.ok(/rgba\(255, 255, 255, 0\.72\)/.test(t.style('#cd >>> [part="card"]', 'background-color')), 'the card is white at 72 percent');
        t.contrast('#body', '#root', 4.5);
    },
};
