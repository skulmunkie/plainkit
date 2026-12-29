import { safeLink } from '../../js/menu-logic.js';
import { mediaBelow } from '../../js/breakpoints.js';

// pk-app-shell: the frame. A control marked data-nav-toggle in the header toggles the slotted side nav: the drawer on a phone or tablet (navOpen mirrors
// it), and above the drawer breakpoint it hides and shows the nav (navHidden), which keeps its own expanded or icon-rail state and, when it has a
// persist key, remembers the choice under that key plus ':nav-hidden'.
export default Base => class extends Base {
    connected() {
        // A child hidden by data-show-above or a media query changes the footer's content without a slotchange: look again when a breakpoint is crossed.
        this.$mqf ??= () => this.requestUpdate();
        this.$mqs = ['phone', 'tablet'].map(n => mediaBelow(n));
        for (const q of this.$mqs) q.addEventListener('change', this.$mqf);
        if (this.$w) return;
        this.$w = true;
        this.addEventListener('click', e => {
            const nav = e.target.closest?.('[data-nav-toggle]') && this.nav; if (!nav) return;
            if (mediaBelow('tablet').matches) { nav.open = !nav.open; this.navOpen = nav.open; } else this.navHidden = !this.navHidden;
            this.emit('pk-nav-toggle', { open: nav.open, hidden: this.navHidden });
        });
        // A drawer that opens dismisses a header search's results and collapses its field, so two overlays never show at once (the search looks nowhere upward).
        this.addEventListener('pk-nav-toggle', e => { if (e.detail?.open && e.target === this) for (const f of this.querySelectorAll('pk-app-bar-search')) f.collapse?.(); });
        this.addEventListener('pk-close', e => { if (e.target === this.nav && !e.defaultPrevented) this.navOpen = false; });
        this.addEventListener('pk-open', e => { if (e.target === this.nav) this.navOpen = true; });
        for (const slot of ['header', 'footer']) this.watchSlot(slot, () => this.requestUpdate());
        this.watchSlot('nav', () => this.restoreNav());
    }
    disconnected() { for (const q of this.$mqs ?? []) q.removeEventListener('change', this.$mqf); this.$mqs = null; }
    // Not slotted('nav')[0]: a host framework's own wrapper element (Blazor's generated <span slot="nav"> for a multi-root RenderFragment,
    // issue 212) is the assigned element, not the pk-side-nav inside it, so the unfiltered first assigned element would silently be a span
    // with no `open`. See STANDARDS.md, "Blazor", rule 15.
    get nav() { const a = this.slotted('nav'); return a.find(e => e.localName === 'pk-side-nav') ?? a[0]?.querySelector('pk-side-nav') ?? null; }
    changed(name) {
        if (name === 'navOpen' && this.nav) this.nav.open = this.navOpen;
        else if (name === 'navHidden' && !this.$measuring) { this.slideMain(); this.saveNav(); }
    }
    // The nav column appearing or going changes the main column's x at once (a layout shift, #2215). Play the move back as a transform instead: measure the inline-start edge with the old and the new state (the attribute is flipped back for one forced layout, changed() ignores the echo while $measuring), then slide from the old to the new place. No slide before the first draw, on a drawer (no delta), under reduced motion, or when the host is not laid out.
    slideMain() {
        const main = this.part('main'), v = this.navHidden;
        if (!this.isConnected || !this.$w || !main?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        this.$measuring = true; this.toggleAttribute('nav-hidden', !v); const rtl = getComputedStyle(this).direction === 'rtl', edge = () => { const r = main.getBoundingClientRect(); return rtl ? r.right : r.left; }, from = edge(); this.toggleAttribute('nav-hidden', v); this.$measuring = false; this.$slide?.cancel(); // the old place is where the column looks to be (a slide still running counts), the new one is where it is
        const dx = from - edge(), cs = getComputedStyle(this);
        this.$slide = dx ? main.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: parseFloat(cs.getPropertyValue('--duration-fast')) * 1000 || 0, easing: cs.getPropertyValue('--ease') || 'ease' }) : null;
    }
    get navKey() { const k = this.nav?.getAttribute('persist'); return k ? `${k}:nav-hidden` : ''; }
    saveNav() {
        const k = this.navKey; if (!k) return;
        try { localStorage.setItem(k, this.navHidden ? '1' : '0'); } catch (error) { this.log.debug('storage blocked: the nav visibility is not saved', error); }
    }
    // Once per key: a restore is a change the element makes itself, so it raises the commit event (not cancelable).
    restoreNav() {
        const k = this.navKey; if (!k || this.$rk === k) return;
        this.$rk = k;
        let v = null;
        try { v = localStorage.getItem(k); } catch (error) { this.log.debug('storage blocked: the nav visibility is not restored', error); }
        if (v === null || (v === '1') === this.navHidden) return;
        this.navHidden = v === '1'; this.emit('pk-nav-toggle', { open: this.nav.open, hidden: this.navHidden }, { cancelable: false });
    }
    // The back link goes only to a same-site path or an http(s) address; anything else (a script or data address) is dropped and said once.
    updated() {
        this.restoreNav();
        this.part('footer').hidden = !this.slotted('footer').some(e => getComputedStyle(e).display !== 'none'); // a strip with nothing drawn in it (none slotted, or every child hidden at this breakpoint, #1936) is not drawn (the header's own check is below, once the back link is known)
        const a = this.part('back'), href = this.backHref, go = safeLink(href);
        if (go) a.setAttribute('href', go); else a.removeAttribute('href');
        this.part('header').hidden = !go && this.slotted('header').length === 0;
        if (href && !go) { a.hidden = true; this.warnOnce('back-href', `back-href=${JSON.stringify(href)} is not a same-site path or an http(s) address: no back link`, { href }); }
    }
};
