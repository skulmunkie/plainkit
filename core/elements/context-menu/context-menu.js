import { place, onOutside, unplace } from '../../js/positioning.js';
import { moveFocus } from '../../js/menu-logic.js';
import { isShortcut } from '../../js/shortcuts.js';

// pk-context-menu: a menu opened at the pointer (right click), at the focused element (Shift+F10 or the Menu key), or by a 500ms touch press.
const rows = el => el.slotted('menu').filter(i => i.localName === 'pk-menu-item' && !i.disabled && !['header', 'divider'].includes(i.getAttribute('type')));
// The data-pk-context value of the nearest ancestor carrying it, if any: lets a row be marked once (pk-table does this per <tr>) without
// exposing internal DOM structure to the host, and is the only form of "what was targeted" that crosses the JS-interop boundary to Blazor.
// composedPath(), not e.target.closest: a marked row can live inside another element's shadow tree (pk-table's rows do), where a
// retargeted e.target only ever resolves to that element's host, never the row itself.
const contextFor = e => e.composedPath?.().find(n => n.dataset?.pkContext)?.dataset.pkContext;
// The deepest focused element (through open shadow roots), so focus can go back to it when the menu closes.
const deepActive = () => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a; };
export default Base => class extends Base {
    connected() { this.bind(); if (this.open && !this.$o) this.arm(); }
    arm() { this.$o = onOutside([this], e => this.request(e.type === 'keydown' ? 'escape' : 'outside')); }
    // The element the trigger fired on: in wrapper mode every event that reaches the host; with `for`, the nearest node on the event's path
    // matching the selector (resolved per event, so a target added or removed later just works and nothing needs observing).
    hit(e) {
        if (this.disabled || e.target.closest?.('[slot="menu"]')) return null;
        if (!this.for) return e.target;
        try { return e.composedPath().find(n => n.matches?.(this.for)) ? e.target : null; } catch { return null; }
    }
    // Listeners live on the host (wrapper mode) or on the document (`for`): outside the element's own subtree, so added here and removed in unbind().
    bind() {
        this.unbind();
        const root = this.for ? document : this, on = (t, f, o) => { root.addEventListener(t, f, o); (this.$ls ||= []).push([t, f, o]); };
        this.$g = root; this.$s = { buffer: '', at: 0 };
        if (this.for) { try { document.querySelector(this.for); } catch { this.warnOnce('for-invalid', `for="${this.for}" is not a valid selector`); }
            if (!document.querySelector(this.for)) this.warnOnce('for-empty', `for="${this.for}" matches nothing yet; the menu attaches to matching elements as they appear`); }
        // The Menu key fires a keyboard contextmenu (button 0, at a point the browser picks) after the keydown that already opened the menu under the focused control: keep that placement.
        on('contextmenu', e => { const t = this.hit(e); if (!t) return; e.preventDefault(); if (this.open && e.button !== 2) return; this.showAt(e.clientX, e.clientY, false, t, contextFor(e)); });
        on('keydown', e => {
            if (this.open) { if (!this.contains(e.target) && this.for) return; if (e.key === 'Tab') this.request('tab'); else moveFocus(e, rows(this), this.$s); return; }
            const t = isShortcut('context-menu', e) && this.hit(e);
            // Anchor at the real focused control (composedPath()[0]): e.target is retargeted to the shadow host, whose rect is not the control's. In right-to-left the menu hangs from its inline-start, so from the right edge. pk-open still reports the retargeted target.
            if (t) { e.preventDefault(); const c = e.composedPath?.()[0] ?? t, r = c.getBoundingClientRect(); this.showAt(getComputedStyle(c).direction === 'rtl' ? r.right : r.left, r.bottom, true, t, contextFor(e)); }
        });
        on('pointerdown', e => {
            if (e.pointerType !== 'touch' || !this.hit(e)) return;
            this.$pt = [e.clientX, e.clientY]; clearTimeout(this.$t);
            this.$t = setTimeout(() => { this.$swallow = true; this.showAt(e.clientX, e.clientY, false, e.target, contextFor(e)); }, 500);
        });
        for (const t of ['pointerup', 'pointercancel']) on(t, () => clearTimeout(this.$t));
        on('pointermove', e => { if (this.$pt && Math.hypot(e.clientX - this.$pt[0], e.clientY - this.$pt[1]) > 10) clearTimeout(this.$t); });
        // The click that follows the long press lifts on the target: swallow it once, so the press only opens the menu.
        on('click', e => { if (!this.$swallow) return; this.$swallow = false; if (!this.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true);
        on('pk-select', e => { if (this.open && !e.target?.querySelector?.('[slot="submenu"]')) this.request('select'); });
    }
    unbind() { for (const [t, f, o] of this.$ls ?? []) this.$g.removeEventListener(t, f, o); this.$ls = []; clearTimeout(this.$t); }
    disconnected() { this.stop(); this.unbind(); }
    changed(name) {
        if (name === 'for' && this.isConnected) this.bind();
        if (name === 'open' && !this.open) { this.stop(); unplace(this.part('menu')); this.restore(); }
    }
    hide() { this.open = false; }
    // Back to where focus was when the menu opened (Escape, a choice, a keyboard open), unless the user moved it elsewhere meanwhile;
    // nothing is focused that was not focused before, so a pointer open from an unfocused page leaves focus alone.
    restore() {
        const back = this.$back; this.$back = null;
        if (!back?.isConnected) return;
        const now = deepActive();
        if (!now || now === document.body || now.closest?.('[slot="menu"]')) back.focus({ preventScroll: true });
    }
    showAt(x, y, focusFirst, target, context) {
        if (!this.open) { const a = deepActive(); this.$back = a && a !== document.body && !a.closest?.('[slot="menu"]') ? a : null; }
        this.open = true;
        const menu = this.part('menu');
        place({ x, y }, menu, { placement: 'bottom-start', offset: 0, fit: true });
        this.stop();
        this.arm();
        // Emit before focusing so a host that synchronously swaps the menu slot's content from its pk-open handler
        // gets its new first item focused, not the one captured before the swap.
        this.emit('pk-open', { x, y, target, context });
        if (focusFirst) rows(this)[0]?.focus({ preventScroll: true });
    }
    request(reason) { if (this.emit('pk-close', { reason })) this.open = false; }
    stop() { this.$o?.(); this.$o = null; }
};
