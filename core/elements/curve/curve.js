// pk-curve behaviour: a tone curve editor. Draggable points on a square graph joined by a monotone cubic line, so the line never leaves the 0..1 range.
// The pure rules (parse, normalise, insert, move, remove, interpolate) are exported for the Node tests; the element only wires pointer and keys to them.
export const MIN_GAP = 0.02;
const clamp = v => Math.min(1, Math.max(0, v));
const round = v => Math.round(v * 10000) / 10000;
const LINE = [[0, 0], [1, 1]];

/** The points a value string holds ([[x, y], ...]), or null when it is not JSON. */
export function parsePoints(value) {
    try { return JSON.parse(value); } catch (err) { return null; }
}
/** Valid, sorted points inside 0..1: the ends pinned to x=0 and x=1, no two closer than MIN_GAP in x. Anything unusable falls back to the straight line. */
export function normalize(raw) {
    const pts = (Array.isArray(raw) ? raw : []).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map(p => [clamp(p[0]), clamp(p[1])]).sort((a, b) => a[0] - b[0]);
    if (pts.length < 2) return LINE.map(p => [...p]);
    pts[0][0] = 0; pts[pts.length - 1][0] = 1;
    const out = [pts[0]];
    for (const p of pts.slice(1, -1)) if (p[0] - out[out.length - 1][0] >= MIN_GAP && 1 - p[0] >= MIN_GAP) out.push(p);
    out.push(pts[pts.length - 1]);
    return out.map(p => [round(p[0]), round(p[1])]);
}
/** A point added at x, y: { points, index }, or null when it would sit closer than MIN_GAP to a neighbour. */
export function insertPoint(pts, x, y) {
    x = clamp(x);
    const i = pts.findIndex(p => p[0] >= x);
    if (i < 1 || x - pts[i - 1][0] < MIN_GAP || pts[i][0] - x < MIN_GAP) return null;
    return { points: [...pts.slice(0, i), [round(x), round(clamp(y))], ...pts.slice(i)], index: i };
}
/** Point i moved to x, y: y is clamped to 0..1, x between its neighbours (MIN_GAP away); the two ends keep their x. */
export function movePoint(pts, i, x, y) {
    const last = pts.length - 1, nx = i === 0 || i === last ? pts[i][0] : Math.min(pts[i + 1][0] - MIN_GAP, Math.max(pts[i - 1][0] + MIN_GAP, x));
    return pts.map((p, k) => (k === i ? [round(nx), round(clamp(y))] : p));
}
/** The points without i, or null for an end (the ends cannot be removed). */
export const removePoint = (pts, i) => (i <= 0 || i >= pts.length - 1 ? null : pts.filter((p, k) => k !== i));
/** The curve as n samples per segment (Fritsch-Carlson monotone cubic: no overshoot between points), y clamped to 0..1. */
export function sample(pts, n = 16) {
    const m = pts.length, dx = [], d = [];
    for (let i = 0; i < m - 1; i++) { dx.push(pts[i + 1][0] - pts[i][0]); d.push((pts[i + 1][1] - pts[i][1]) / dx[i]); }
    const t = pts.map((p, i) => (i === 0 ? d[0] : i === m - 1 ? d[m - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
    for (let i = 0; i < m - 1; i++) {
        if (d[i] === 0) { t[i] = t[i + 1] = 0; continue; }
        const a = t[i] / d[i], b = t[i + 1] / d[i], s = a * a + b * b;
        if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * d[i]; t[i + 1] = k * b * d[i]; }
    }
    const out = [];
    for (let i = 0; i < m - 1; i++) {
        for (let j = 0; j < n; j++) {
            const u = j / n, u2 = u * u, u3 = u2 * u, h = dx[i];
            out.push([pts[i][0] + u * h, clamp((2 * u3 - 3 * u2 + 1) * pts[i][1] + (u3 - 2 * u2 + u) * h * t[i] + (-2 * u3 + 3 * u2) * pts[i + 1][1] + (u3 - u2) * h * t[i + 1])]);
        }
    }
    out.push(pts[m - 1]);
    return out;
}
/** The SVG path of the curve in a 0..100 box (y up). */
export const pathData = pts => sample(pts).map((p, i) => `${i ? 'L' : 'M'}${(p[0] * 100).toFixed(2)} ${((1 - p[1]) * 100).toFixed(2)}`).join('');

export default Base => class extends Base {
    connected() {
        if (this.$init) return;
        this.$init = true; this.$initial = this.value; this.$pts ??= normalize(null);
        const plot = this.part('plot');
        plot.addEventListener('pointerdown', e => this.grab(e));
        plot.addEventListener('pointermove', e => this.drag(e));
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) plot.addEventListener(type, () => this.drop());
        plot.addEventListener('keydown', e => this.keys(e));
        plot.addEventListener('dblclick', e => { const i = this.indexOf(e.target); if (i >= 0) this.remove(i); });
    }
    points() { return this.$pts.map(p => [...p]); }
    indexOf(node) { const pt = node.closest?.('.pt'); return pt ? Number(pt.dataset.i) : -1; }
    /** Takes a new point list: value, form value and the drawing follow; input is raised for a change the user is making. */
    commit(pts, focus) {
        this.$pts = pts; this.$focus = focus;
        this.$last = this.value = JSON.stringify(pts);
        this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    }
    /** The user finished a change: change for forms, pk-curve for listeners. */
    done() {
        this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        this.emit('pk-curve', { points: this.points(), value: this.value }, { cancelable: false });
    }
    at(e) {
        const r = this.part('plot').getBoundingClientRect();
        return [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height];
    }
    grab(e) {
        if (this.disabled || e.button > 0) return;
        let i = this.indexOf(e.target);
        this.$from = this.value;
        if (i < 0) {
            const add = insertPoint(this.$pts, ...this.at(e));
            if (!add) return;
            this.commit(add.points, add.index); i = add.index;
        } else this.$focus = i;
        this.$drag = i;
        e.preventDefault();
        try { this.part('plot').setPointerCapture(e.pointerId); } catch (err) { this.debug('pointer capture refused (a synthetic pointer is not active): the drag still follows the graph\'s own events', err); }
        this.part('plot').querySelectorAll('.pt')[i]?.focus();
    }
    drag(e) {
        if (this.$drag == null) return;
        const [x, y] = this.at(e), next = movePoint(this.$pts, this.$drag, x, y);
        if (JSON.stringify(next) !== JSON.stringify(this.$pts)) this.commit(next, this.$drag);
    }
    drop() {
        if (this.$drag == null) return;
        this.$drag = null;
        if (this.value !== this.$from) this.done();
    }
    remove(i) {
        const next = this.disabled ? null : removePoint(this.$pts, i);
        if (!next) return;
        this.commit(next, i - 1); this.done();
    }
    keys(e) {
        const i = this.indexOf(e.target);
        if (this.disabled || i < 0) return;
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.remove(i); return; }
        const s = e.shiftKey ? 0.05 : 0.01, p = this.$pts[i], d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowDown: [0, -s], ArrowUp: [0, s] }[e.key];
        if (!d) return;
        e.preventDefault();
        const next = movePoint(this.$pts, i, p[0] + d[0], p[1] + d[1]);
        if (JSON.stringify(next) === JSON.stringify(this.$pts)) return;
        this.commit(next, i); this.done();
    }
    updated() {
        if (this.value !== this.$last) {
            const raw = parsePoints(this.value);
            if (!raw) this.warnOnce('value', 'value is not a JSON list of [x, y] points; the straight line is shown', this.value);
            this.$pts = normalize(raw); this.$last = this.value;
        }
        const plot = this.part('plot'), pts = this.$pts, last = pts.length - 1;
        plot.toggleAttribute('aria-disabled', !!this.disabled);
        this.part('line').setAttribute('d', pathData(pts));
        while (plot.querySelectorAll('.pt').length > pts.length) plot.querySelector('.pt:last-of-type').remove();
        while (plot.querySelectorAll('.pt').length < pts.length) { const n = this.ownerDocument.createElement('div'); n.className = 'pt'; n.setAttribute('role', 'slider'); plot.append(n); }
        plot.querySelectorAll('.pt').forEach((n, i) => {
            const p = pts[i], pct = v => `${Math.round(v * 100)}%`;
            n.dataset.i = String(i); n.tabIndex = this.disabled ? -1 : 0;
            n.style.setProperty('--x', String(p[0])); n.style.setProperty('--y', String(p[1]));
            n.setAttribute('aria-label', `Point ${i + 1} of ${pts.length}${i === 0 ? ', start' : i === last ? ', end' : ''}`);
            n.setAttribute('aria-valuemin', '0'); n.setAttribute('aria-valuemax', '100'); n.setAttribute('aria-valuenow', String(Math.round(p[1] * 100)));
            n.setAttribute('aria-valuetext', `Input ${pct(p[0])}, output ${pct(p[1])}`);
        });
        if (this.$focus != null) { plot.querySelectorAll('.pt')[this.$focus]?.focus(); this.$focus = null; }
        this.setFormValue(this.value);
    }
    onReset() { this.value = this.$initial; }
    onRestore(state) { this.value = String(state); }
    focus(o) { this.part('plot').querySelector('.pt')?.focus(o); }
};
