import { initInvokers } from '../../js/invokers.js';
import { syncDialog, wireDialog, requestClose } from '../../js/dialog-logic.js';

// Drawer logic: which way it slides and when a swipe closes it. Pure, so it can be tested without a DOM.
export const SIDES = ['left', 'right', 'bottom'];
export const normalizeSide = s => (SIDES.includes(s) ? s : 'right');
export const AXIS_LOCK = 8;
export const CLOSE_FRACTION = 0.35;
export const CLOSE_VELOCITY = 0.5;
export const axisOf = side => (side === 'bottom' ? 'y' : 'x');

// Which axis a drag has committed to once it has moved AXIS_LOCK px, or null while undecided.
export function lockedAxis(dx, dy) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_LOCK) return null;
    return Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
}

// How far the panel follows the finger: only in the closing direction, never against it.
export function dragOffset(side, dx, dy) {
    if (side === 'left') return Math.max(0, -dx);
    if (side === 'right') return Math.max(0, dx);
    return Math.max(0, dy);
}

// Releasing past a third of the size, or flicking fast enough, closes it.
export function shouldClose(offset, size, elapsedMs) {
    if (offset <= 0 || size <= 0) return false;
    if (offset >= size * CLOSE_FRACTION) return true;
    return elapsedMs > 0 && offset / elapsedMs >= CLOSE_VELOCITY && offset > AXIS_LOCK;
}

// The outcome of a whole gesture: 'none', 'cancel' or 'close'.
export function swipeOutcome(side, dx, dy, elapsedMs, size) {
    const axis = lockedAxis(dx, dy);
    if (axis === null) return 'none';
    if (axis !== axisOf(side)) return 'cancel';
    return shouldClose(dragOffset(side, dx, dy), size, elapsedMs) ? 'close' : 'cancel';
}

export function clampDrawerWidth(w, min = 240, max = 0, viewportW = Infinity) {
    const lo = Math.max(120, Number(min) || 240);
    const hi = Math.min(viewportW > 0 ? viewportW : Infinity, Number(max) > 0 ? Number(max) : Infinity);
    return Math.round(Math.max(lo, Math.min(Math.max(lo, hi), Number(w) || lo)));
}

// pk-drawer: a panel on a native modal <dialog>, pinned to an edge, closed by Escape, the backdrop (unless persistent), the close button or a swipe.
export default Base => class extends Base {
    connected() {
        initInvokers(this.ownerDocument); // data-open / data-toggle / data-close work on a page that never calls initPlainkit (once per document)
        const dlg = this.part('panel');
        if (!this.$w) {
            this.$w = true;
            for (const n of ['footer', 'actions']) this.watchSlot(n, () => { this.part(n).hidden = !this.slotted(n).length; });
            wireDialog(this, dlg, { backdrop: () => !this.persistent });
            dlg.addEventListener('pointerdown', e => this.down(e));
            dlg.addEventListener('pointermove', e => this.move(e));
            dlg.addEventListener('pointerup', e => this.up(e));
            dlg.addEventListener('pointercancel', () => this.reset());
            const res = this.part('resize');
            res.addEventListener('pointerdown', e => this.rDown(e));
            res.addEventListener('pointermove', e => this.rMove(e));
            res.addEventListener('pointerup', e => this.rUp(e));
            res.addEventListener('pointercancel', () => { this.$rz = null; });
            res.addEventListener('keydown', e => this.rKey(e));
        }
        syncDialog(this, dlg);
        this.empty();
    }
    disconnected() { const d = this.part('panel'); if (d.open) d.close(); }
    changed(name) {
        if (name === 'open') { syncDialog(this, this.part('panel')); this.empty(); }
    }
    // The saved width, read when the drawer is first drawn open, so one that starts open gets it too.
    restore() {
        if (!this.open || !this.resizable || !this.resizeKey || this.width > 0) return;
        try { const saved = Number(localStorage.getItem(`pk-drawer-w:${this.resizeKey}`)); if (saved > 0) this.width = saved; } catch (e) { this.log.debug('resizeKey read failed', e); }
    }
    updated() {
        this.restore();
        const dlg = this.part('panel'), res = this.part('resize'), side = normalizeSide(this.side);
        res.hidden = !this.resizable || side === 'bottom';
        const vw = globalThis.innerWidth || 0;
        const lo = Math.max(120, Number(this.minWidth) || 240);
        const hi = Math.min(vw > 0 ? vw : Infinity, Number(this.maxWidth) > 0 ? Number(this.maxWidth) : Infinity);
        if (this.width > 0 && side !== 'bottom') {
            const w = clampDrawerWidth(this.width, this.minWidth, this.maxWidth, vw);
            dlg.style.width = `${w}px`;
            res.setAttribute('aria-valuenow', String(w));
        } else {
            dlg.style.width = '';
            res.setAttribute('aria-valuenow', String(Math.round(dlg.offsetWidth || lo)));
        }
        res.setAttribute('aria-valuemin', String(lo));
        res.setAttribute('aria-valuemax', String(Number.isFinite(hi) ? Math.round(hi) : Math.max(lo, vw || 1200)));
    }
    commitWidth(w) {
        const clamped = clampDrawerWidth(w, this.minWidth, this.maxWidth, globalThis.innerWidth || 0);
        this.width = clamped;
        if (this.resizeKey) try { localStorage.setItem(`pk-drawer-w:${this.resizeKey}`, String(clamped)); } catch (e) { this.log.debug('resizeKey write failed', e); }
        this.emit('pk-width-change', { width: clamped });
    }
    rDown(e) {
        if (!this.resizable || normalizeSide(this.side) === 'bottom' || e.button > 0) return;
        e.stopPropagation(); e.preventDefault();
        const res = this.part('resize'), dlg = this.part('panel');
        res.setPointerCapture?.(e.pointerId);
        this.$rz = { id: e.pointerId, x: e.clientX, w: dlg.offsetWidth || clampDrawerWidth(this.width, this.minWidth, this.maxWidth, globalThis.innerWidth || 0) };
    }
    rMove(e) {
        const r = this.$rz; if (!r) return;
        const side = normalizeSide(this.side);
        const next = side === 'left' ? r.w + (e.clientX - r.x) : r.w - (e.clientX - r.x);
        this.width = clampDrawerWidth(next, this.minWidth, this.maxWidth, globalThis.innerWidth || 0);
    }
    rUp(e) {
        const r = this.$rz; if (!r) return;
        this.$rz = null;
        this.part('resize').releasePointerCapture?.(e.pointerId);
        this.commitWidth(this.width);
    }
    rKey(e) {
        if (!this.resizable || normalizeSide(this.side) === 'bottom') return;
        const side = normalizeSide(this.side), step = e.shiftKey ? 48 : 16, cur = this.width > 0 ? this.width : (this.part('panel').offsetWidth || 384);
        const lo = Math.max(120, Number(this.minWidth) || 240), vw = globalThis.innerWidth || 1200;
        const hi = Math.min(vw, Number(this.maxWidth) > 0 ? Number(this.maxWidth) : vw);
        let next = null;
        if (e.key === 'ArrowLeft') next = cur + (side === 'left' ? -step : step);
        else if (e.key === 'ArrowRight') next = cur + (side === 'left' ? step : -step);
        else if (e.key === 'Home') next = lo;
        else if (e.key === 'End') next = hi;
        if (next === null) return;
        e.preventDefault();
        this.commitWidth(next);
    }
    // Checked a microtask later (#1807): a framework may set open before heading and the children in the same batch.
    empty() { queueMicrotask(() => { if (this.open && !this.heading && !this.childElementCount && !this.textContent.trim()) this.warnOnce('empty', 'was opened with no heading and no content: it will show an empty panel'); }); }
    show() { this.open = true; }
    hide() { if (requestClose(this, 'method')) this.open = false; }
    down(e) { if (e.pointerType === 'mouse' || e.target.closest('[part="body"]')?.scrollTop > 0) return; this.$g = { x: e.clientX, y: e.clientY, t: performance.now(), on: false }; }
    move(e) {
        const g = this.$g; if (!g) return;
        const dx = e.clientX - g.x; const dy = e.clientY - g.y; const side = normalizeSide(this.side);
        const axis = lockedAxis(dx, dy);
        if (axis === null) return;
        if (axis !== axisOf(side)) { this.$g = null; return; }
        g.on = true;
        const off = dragOffset(side, dx, dy); const dlg = this.part('panel');
        dlg.style.transition = 'none'; dlg.style.transform = side === 'bottom' ? `translateY(${off}px)` : `translateX(${side === 'left' ? -off : off}px)`;
    }
    up(e) {
        const g = this.$g; if (!g?.on) { this.$g = null; return; }
        const dlg = this.part('panel'); const side = normalizeSide(this.side);
        const size = side === 'bottom' ? dlg.offsetHeight : dlg.offsetWidth;
        const out = swipeOutcome(side, e.clientX - g.x, e.clientY - g.y, performance.now() - g.t, size);
        this.reset();
        if (out === 'close' && requestClose(this, 'swipe')) this.open = false;
    }
    reset() { this.$g = null; const d = this.part('panel'); d.style.transition = ''; d.style.transform = ''; }
};
