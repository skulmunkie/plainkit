// <pk-table-filters> behaviour: a debounced search box plus a Filters trigger (with an active-count badge) that opens a panel
// around the host's own filter fields (the default slot). Meant to sit in pk-table's toolbar slot (issue 203), but standalone:
// nothing here reads or writes pk-table itself. The element never searches, filters or clears anything itself — it only reports
// the interactions (pk-search, pk-toggle, pk-clear-filters) for the host to act on, the same shape pk-app-bar-search and
// pk-table's own pk-sort/pk-filter already use. :host { display: contents } in the css means these controls flow into
// whatever flex/grid row the host places <pk-table-filters> in (pk-table's toolbar), and the panel (flex-basis: 100%) wraps
// onto its own line there when open, without pk-table needing to know anything about it.

import { drawIcon } from '../../js/icon-sprite.js';

export default Base => class extends Base {
    connected() {
        // A flyout panel fills the list area, the toolbar's next sibling (its body scrolls, the header and Clear filters stay in view); the area is measured as it opens and when the window resizes.
        this.$f = () => { const a = this.open && this.placement !== 'inline' && this.parentElement?.nextElementSibling; a && this.part('panel').style.setProperty('--pk-table-filters-max', a.clientHeight + 'px'); };
        this.ownerDocument.defaultView.addEventListener('resize', this.$f);
        if (this.$c) return;
        this.$c = 1;
        this.part('search').addEventListener('input', () => {
            this.value = this.$v = this.part('search').value;
            clearTimeout(this.$t);
            this.$t = setTimeout(() => this.emit('pk-search', { query: this.part('search').value }), this.debounce);
        });
        this.part('trigger').addEventListener('click', () => this.toggle(!this.open));
        this.part('close').addEventListener('click', () => this.toggle(false));
        this.part('clear').addEventListener('click', () => this.emit('pk-clear-filters'));
        // The flyout is non-modal, so Escape is the keyboard way out: it closes the panel and gives focus back to the Filters trigger.
        this.addEventListener('keydown', e => { if (e.key === 'Escape' && this.open && this.placement !== 'inline') { e.stopPropagation(); this.toggle(false); this.part('trigger').focus(); } });
        this.watchSlot('', () => this.requestUpdate());
    }
    toggle(open) { if (this.emit('pk-toggle', { open })) this.open = open; }
    updated() {
        // `value` is two-way: the box follows when the host changes it, and typing writes it (pk-search then reports the debounced text).
        this.part('search').placeholder = this.placeholder || this.label; // a hint that differs from the accessible name when set
        if (this.value !== this.$v) this.part('search').value = this.$v = this.value ?? '';
        const has = this.slotted().length > 0;
        this.part('trigger').hidden = !has;
        drawIcon(this.part('trigger-icon').firstChild, 'filter', (k, m, d) => this.warnOnce(k, m, d));
        this.part('trigger').title = this.iconOnly ? this.part('trigger-label').textContent : ''; // the tooltip of the icon-only trigger; the word stays the accessible name
        this.part('trigger').setAttribute('aria-expanded', String(!!this.open));
        this.part('count').hidden = !this.filterCount;
        this.part('count').textContent = String(this.filterCount ?? 0);
        this.part('panel').hidden = !has || !this.open;
        this.$f?.();
    }
    disconnected() { this.ownerDocument.defaultView.removeEventListener('resize', this.$f); }
};
