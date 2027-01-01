// Browser cases for pk-curve (#2308). Same contract as cases.js: [name, async (t) => void]. Pointer gestures are dispatched at measured positions of the real graph.
const r = e => e.getBoundingClientRect();
const mountCurve = async (t, attrs = '') => {
    const wrap = await t.mount(`<div id="w"><pk-curve label="Tone curve" name="tone" ${attrs}></pk-curve></div>`);
    const el = wrap.querySelector('pk-curve');
    await t.settle();
    return el;
};
const plot = el => el.part('plot');
const pts = el => [...plot(el).querySelectorAll('.pt')];
const where = (el, x, y) => { const b = r(plot(el)); return [b.left + x * b.width, b.top + (1 - y) * b.height]; };
const ptr = (el, target, type, x, y) => target.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: x, clientY: y, button: 0, bubbles: true, composed: true }));
const press = (node, key, init = {}) => node.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init }));
const value = el => JSON.parse(el.value);
const near = (t, a, b, msg) => t.ok(Math.abs(a - b) < 0.02, `${msg}: ${a} is not near ${b}`);

export const curveCases = [
    ['curve: the graph is square, the points sit on it, and the straight line is the default', async t => {
        const el = await mountCurve(t);
        const b = r(plot(el));
        t.ok(b.width > 100, `the graph has a size: ${b.width}`);
        t.ok(Math.abs(b.width - b.height) <= 1, `the graph is square: ${b.width} by ${b.height}`);
        t.eq(pts(el).length, 2);
        const [p0, p1] = pts(el).map(r);
        t.ok(Math.abs(p0.left + p0.width / 2 - b.left) <= 1.5 && Math.abs(p0.top + p0.height / 2 - b.bottom) <= 1.5, 'the first point is at the bottom left corner');
        t.ok(Math.abs(p1.left + p1.width / 2 - b.right) <= 1.5 && Math.abs(p1.top + p1.height / 2 - b.top) <= 1.5, 'the last point is at the top right corner');
        t.eq(plot(el).getAttribute('aria-label'), 'Tone curve');
        t.eq(pts(el)[0].getAttribute('role'), 'slider');
    }],
    ['curve: pressing the graph adds a point there, dragging moves it, and input then change and pk-curve are raised', async t => {
        const el = await mountCurve(t);
        const seen = []; for (const n of ['input', 'change', 'pk-curve']) el.addEventListener(n, () => seen.push(n));
        const [x0, y0] = where(el, 0.4, 0.3);
        ptr(el, plot(el), 'pointerdown', x0, y0); await t.settle();
        t.eq(value(el).length, 3);
        near(t, value(el)[1][0], 0.4, 'x of the new point'); near(t, value(el)[1][1], 0.3, 'y of the new point');
        const [x1, y1] = where(el, 0.5, 0.7);
        ptr(el, plot(el), 'pointermove', x1, y1); await t.settle();
        near(t, value(el)[1][0], 0.5, 'dragged x'); near(t, value(el)[1][1], 0.7, 'dragged y');
        const c = r(pts(el)[1]); near(t, (c.left + c.width / 2 - r(plot(el)).left) / r(plot(el)).width, 0.5, 'the dot follows the pointer');
        t.ok(!seen.includes('change'), 'no change while the button is down');
        ptr(el, plot(el), 'pointerup', x1, y1); await t.settle();
        t.eq(seen.filter(n => n === 'change').length, 1); t.eq(seen.filter(n => n === 'pk-curve').length, 1); t.ok(seen.includes('input'));
    }],
    ['curve: dragging an end point moves only its y, and an inner point cannot pass its neighbours', async t => {
        const el = await mountCurve(t, `value='[[0,0],[0.4,0.4],[0.7,0.7],[1,1]]'`);
        const [sx, sy] = where(el, 0, 0), [mx, my] = where(el, 0.6, 0.5);
        ptr(el, pts(el)[0], 'pointerdown', sx, sy); ptr(el, plot(el), 'pointermove', mx, my); ptr(el, plot(el), 'pointerup', mx, my); await t.settle();
        t.eq(value(el)[0][0], 0); near(t, value(el)[0][1], 0.5, 'the end point y');
        const [ax, ay] = where(el, 0.4, 0.4), [bx, by] = where(el, 0.95, 0.4);
        ptr(el, pts(el)[1], 'pointerdown', ax, ay); ptr(el, plot(el), 'pointermove', bx, by); ptr(el, plot(el), 'pointerup', bx, by); await t.settle();
        t.ok(value(el)[1][0] < value(el)[2][0], `the point stops before the next one: ${value(el)[1][0]} < ${value(el)[2][0]}`);
    }],
    ['curve: Delete and double-click remove an inner point, the end points cannot be removed', async t => {
        const el = await mountCurve(t, `value='[[0,0],[0.3,0.2],[0.6,0.6],[1,1]]'`);
        let changes = 0; el.addEventListener('change', () => changes++);
        pts(el)[1].focus(); press(pts(el)[1], 'Delete'); await t.settle();
        t.eq(value(el).length, 3); t.eq(changes, 1);
        pts(el)[1].dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true })); await t.settle();
        t.eq(value(el).length, 2);
        press(pts(el)[0], 'Delete'); press(pts(el)[1], 'Delete');
        pts(el)[0].dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true })); await t.settle();
        t.eq(value(el).length, 2, 'the end points stay');
    }],
    ['curve: arrow keys move the focused point by 1 percent (5 with Shift), the value follows and the name reports it', async t => {
        const el = await mountCurve(t, `value='[[0,0],[0.5,0.5],[1,1]]'`);
        const mid = pts(el)[1]; mid.focus();
        press(mid, 'ArrowUp'); press(mid, 'ArrowRight', { shiftKey: true }); await t.settle();
        near(t, value(el)[1][1], 0.51, 'y after ArrowUp'); near(t, value(el)[1][0], 0.55, 'x after Shift+ArrowRight');
        t.eq(mid.getAttribute('aria-valuenow'), '51');
        t.ok(/Input 55%, output 51%/.test(mid.getAttribute('aria-valuetext')), mid.getAttribute('aria-valuetext'));
        press(pts(el)[0], 'ArrowRight'); await t.settle();
        t.eq(value(el)[0][0], 0, 'the start point keeps x');
    }],
    ['curve: a line through extreme points stays inside the graph, and the phone hit area is the touch target', async t => {
        const el = await mountCurve(t, `value='[[0,0],[0.05,1],[0.1,0],[1,1]]'`);
        const b = r(plot(el)), line = el.shadowRoot.querySelector('[part=line]'), l = line.getBBox();
        t.ok(l.y >= -0.01 && l.y + l.height <= 100.01 && l.x >= -0.01 && l.x + l.width <= 100.01, `the curve stays inside the 0..100 box: ${l.x},${l.y},${l.width},${l.height}`);
        t.ok(b.width > 0);
        const hit = r(pts(el)[1]); t.ok(hit.width >= 20 && hit.height >= 20, `hit area ${hit.width} by ${hit.height}`);
        t.eq(getComputedStyle(plot(el)).touchAction, 'none');
    }],
    ['curve: the value is a form entry, reset restores it, and disabled blocks the pointer and keys', async t => {
        const wrap = await t.mount(`<form><pk-curve name="tone" label="Tone" value="[[0,0],[1,1]]"></pk-curve></form>`);
        const el = wrap.querySelector('pk-curve'); await t.settle();
        t.eq(new FormData(wrap).get('tone'), '[[0,0],[1,1]]');
        const [x, y] = where(el, 0.5, 0.5); ptr(el, plot(el), 'pointerdown', x, y); ptr(el, plot(el), 'pointerup', x, y); await t.settle();
        t.eq(value(el).length, 3); t.eq(new FormData(wrap).get('tone'), el.value);
        wrap.reset(); await t.settle(); t.eq(el.value, '[[0,0],[1,1]]'); t.eq(pts(el).length, 2);
        el.disabled = true; await t.settle();
        ptr(el, plot(el), 'pointerdown', x, y); press(pts(el)[0], 'ArrowUp'); await t.settle();
        t.eq(value(el).length, 2); t.eq(value(el)[0][1], 0);
    }],
];
