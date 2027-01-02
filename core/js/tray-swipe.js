// pk-tray swipe: the peek strip answers a vertical swipe (up expands, down collapses). Lazy part, loaded only by a tray with launcher-variant="peek".
// Pure: the call is by the tray. Tap and keyboard stay on the handle button; a swipe cancels the click it would otherwise end with.
import { adoptStyle } from './adopt-style.js';
import { PEEK_STYLE } from './tray-peek-style.js';
const LOCK = 8, DIST = 40, FLICK = 0.5, MIN = 10; // px before the axis locks, px that commit, px per ms that commits, px a flick needs at least

// The direction a finished drag asks for: 1 expand (up), -1 collapse (down), 0 none. Distance or speed commits.
export const swipeDirection = (dy, ms) => (Math.abs(dy) >= DIST || (Math.abs(dy) >= MIN && Math.abs(dy) / Math.max(ms, 1) >= FLICK) ? (dy < 0 ? 1 : -1) : 0);

export function swipe(tray, strip) {
    adoptStyle(tray, 'tray-peek', PEEK_STYLE); // the strip's rules (issue 2339), adopted the first time a tray peeks
    if (strip.$swipe) return;
    strip.$swipe = true;
    let g = null, swallow = -1e3;
    strip.addEventListener('pointerdown', e => { if (e.isPrimary && (e.pointerType !== 'mouse' || e.button === 0)) { g = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, lock: false }; swallow = -1e3; } });
    strip.addEventListener('pointermove', e => {
        if (!g || e.pointerId !== g.id) return;
        const dx = e.clientX - g.x, dy = e.clientY - g.y;
        if (!g.lock && Math.max(Math.abs(dx), Math.abs(dy)) >= LOCK) {
            if (Math.abs(dx) > Math.abs(dy)) { g = null; return; } // a horizontal drag is not ours
            g.lock = true;
            try { strip.setPointerCapture(e.pointerId); } catch (error) { tray.log.debug('pointer capture refused (a synthetic pointer is not active): the drag still ends on the strip', { error }); }
        }
    });
    const end = e => {
        const d = g?.lock && e.pointerId === g.id ? swipeDirection(e.clientY - g.y, e.timeStamp - g.t) : 0;
        if (g?.lock) swallow = e.timeStamp; // the click that follows a drag is not a tap on the handle
        g = null;
        if (e.type === 'pointerup' && d && (d > 0) !== tray.open) { tray.ask(d > 0, 'swipe'); tray.requestUpdate(); }
    };
    strip.addEventListener('pointerup', end); strip.addEventListener('pointercancel', end);
    strip.addEventListener('click', e => { if (e.timeStamp - swallow < 100) { swallow = -1e3; e.stopPropagation(); e.preventDefault(); } }, true);
}
