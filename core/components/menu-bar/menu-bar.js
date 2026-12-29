import { loadElements } from '../../js/loader.js';
import { mediaBelow } from '../../js/breakpoints.js';
import { triggerControl } from '../../js/overlay.js';

// pk-menu-bar: pk-dropdown menus tied into one application menu bar. It only reads each dropdown's trigger, open prop and pk-open / pk-close events.
// One tab stop (roving tabindex on the triggers); Left/Right move between menus (reversed in right-to-left) and, with one open, open the next;
// hovering another top-level item opens it only while a menu is open. Below the phone breakpoint the row folds behind a Menu button.
export default Base => class extends Base {
    connected() {
        if (!this.$w) {
            this.$w = true;
            if (this.shadowRoot) loadElements(this.shadowRoot);
            this.addEventListener('keydown', e => this.key(e));
            this.addEventListener('pointerover', e => this.hover(e));
            this.addEventListener('focusin', e => { const i = this.tops.indexOf(e.target); if (i >= 0) this.rove(i); });
            this.addEventListener('pk-open', e => { for (const d of this.menus) if (d !== e.target && d.open) d.hide(); });
            this.part('toggle').addEventListener('click', () => this.fold());
            this.$mq = mediaBelow('phone'); this.$ph = () => this.phone();
            this.watchSlot('', () => this.sync());
        }
        this.$mq.addEventListener('change', this.$ph); this.phone(); this.sync();
    }
    disconnected() { this.$mq?.removeEventListener('change', this.$ph); }
    // The phone breakpoint is read here (a media query list, as pk-button does) and shown to the stylesheet as data-phone on both parts.
    phone() { for (const n of ['toggle', 'bar']) this.part(n).toggleAttribute('data-phone', this.$mq.matches); }
    get menus() { return this.slotted().filter(d => d.localName === 'pk-dropdown'); }
    get tops() { return this.menus.map(d => triggerControl(d.querySelector(':scope > [slot="trigger"]'))); }
    // Roving tabindex: the current top-level item is the one tab stop; the triggers are menuitems of the menubar.
    sync() {
        const tops = this.tops;
        const at = Math.max(0, tops.findIndex(t => t?.tabIndex === 0));
        tops.forEach((t, i) => { if (t) { t.setAttribute('role', 'menuitem'); t.tabIndex = i === at ? 0 : -1; } });
    }
    rove(i) { this.tops.forEach((t, j) => { if (t) t.tabIndex = j === i ? 0 : -1; }); }
    fold() {
        const bar = this.part('bar'), on = !bar.hasAttribute('data-open');
        bar.toggleAttribute('data-open', on); this.part('toggle').setAttribute('aria-expanded', String(on));
    }
    // Move to menu `i`: with one open, that one opens and the first closes; otherwise only focus moves.
    go(i, openIt) {
        const menus = this.menus, to = menus[(i + menus.length) % menus.length];
        if (!to) return;
        const t = this.tops[menus.indexOf(to)];
        t.focus({ preventScroll: true });
        if (openIt) { to.show(); this.firstRow(to); }
    }
    firstRow(d) { const r = d.slotted().find(x => x.localName === 'pk-menu-item' && !x.disabled && !['header', 'divider'].includes(x.getAttribute('type'))); r?.focus({ preventScroll: true }); }
    key(e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const menus = this.menus, i = menus.findIndex(d => d.contains(e.target));
        if (i < 0) return;
        const rtl = getComputedStyle(this).direction === 'rtl', step = (e.key === 'ArrowRight') !== rtl ? 1 : -1;
        const inMenu = !e.target.closest('[slot="trigger"]');
        e.preventDefault();
        this.go(i + step, menus[i].open || inMenu);
    }
    hover(e) {
        if (e.pointerType !== 'mouse') return;
        const i = this.tops.findIndex(t => t?.contains(e.target)), menus = this.menus;
        if (i < 0 || menus[i].open || !menus.some(d => d.open)) return;
        const t = this.tops[i]; t.focus({ preventScroll: true }); menus[i].show();
    }
};
