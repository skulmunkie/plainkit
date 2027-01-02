import { place, autoUpdate, onOutside, unplace } from '../../js/positioning.js';
import { moveFocus } from '../../js/menu-logic.js';
import { triggerControl, focusTrigger } from '../../js/overlay.js';

// pk-dropdown: a menu opened from a slotted trigger. Items are pk-menu-item children. The menu layer is fixed and placed beside the trigger.
const rows = el => el.slotted().filter(i => i.localName === 'pk-menu-item' && !['header', 'divider'].includes(i.getAttribute('type')) && !i.disabled);
export default Base => class extends Base {
    connected() {
        if (!this.$w) {
            this.$w = true; this.$s = { buffer: '', at: 0 };
            this.addEventListener('click', e => {
                const t = this.trigger;
                if (t && t.contains(e.target)) { this.$kb = e.detail === 0; this.request(this.open ? 'toggle' : null); return; }
            });
            this.addEventListener('pk-select', () => { if (!this.keepOpen && this.open) this.request('select'); });
            this.addEventListener('keydown', e => this.key(e));
            this.watchSlot('trigger', () => this.aria2());
            this.watchSlot('', () => this.empty());
        }
        this.aria2(); this.apply(); this.empty();
    }
    disconnected() { this.stop(); }
    get trigger() { return this.slotted('trigger')[0]; }
    aria2() { const t = triggerControl(this.trigger); if (t) { t.setAttribute('aria-haspopup', 'menu'); t.setAttribute('aria-expanded', String(this.open)); } }
    // hideEmpty (#1773): no choosable item, no trigger (the slot is ours; the host's trigger element is untouched).
    empty() { const s = this.shadowRoot?.querySelector('slot[name="trigger"]'); if (s) s.hidden = this.hideEmpty && !this.slotted().some(i => i.localName === 'pk-menu-item' && !['header', 'divider'].includes(i.getAttribute('type'))); }
    changed(name) { if (name === 'open') this.apply(); if (name === 'hideEmpty') this.empty(); }
    show() { this.open = true; }
    hide() { this.open = false; }
    request(reason) {
        if (reason === null) { this.open = true; return; }
        if (this.emit('pk-close', { reason })) { this.open = false; if (reason !== 'outside') focusTrigger(this.trigger); }
    }
    apply() {
        const menu = this.part('menu');
        this.stop(); this.aria2();
        if (!this.open) { unplace(menu); return; }
        const t = this.trigger; const options = { placement: this.placement, offset: 4, fit: true };
        if (t) { place(t, menu, options); this.$au = autoUpdate(t, menu, options); }
        this.$o = onOutside([this], e => this.request(e.type === 'keydown' ? 'escape' : 'outside'));
        if (this.$kb) rows(this)[0]?.focus({ preventScroll: true });
        this.$kb = false;
        this.emit('pk-open', {});
    }
    stop() { this.$au?.(); this.$o?.(); this.$au = this.$o = null; }
    key(e) {
        const t = this.trigger;
        if (t && t.contains(e.target)) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); this.open = true; const r = rows(this); (e.key === 'ArrowUp' ? r[r.length - 1] : r[0])?.focus({ preventScroll: true }); }
            return;
        }
        if (!this.open) return;
        if (e.key === 'Tab') { this.request('tab'); return; }
        moveFocus(e, rows(this), this.$s, undefined, el => { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest' }); });
    }
};
