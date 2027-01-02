import { safeHref } from '../../js/safe-url.js';

export default Base => class extends Base {
    connected() {
        if (!this.$sel) { this.$sel = () => { this.selected = !this.selected; this.emit('pk-card-select', { selected: this.selected }); }; this.part('select').addEventListener('click', this.$sel); }
 for (const s of ['actions', 'footer', 'media']) this.watchSlot(s, () => this.requestUpdate()); }
    updated() {
        const link = this.part('link');
        const href = safeHref(this.href);
        if (this.href && !href) this.warnOnce('href', `href=${JSON.stringify(this.href)} is not a same-site path, http(s), mailto, tel or sms address: the card has no link`, { href: this.href });
        if (this.selectable && this.href) this.warnOnce('selectable-href', 'selectable and href are both set: the card is a toggle button and href is ignored');
        this.part('select').setAttribute('aria-pressed', this.selected ? 'true' : 'false');
        if (href && !this.selectable) link.setAttribute('href', href); else link.removeAttribute('href');
        this.part('header').hidden = !this.heading && this.slotted('actions').length === 0;
        this.part('media').hidden = this.slotted('media').length === 0;
        this.part('footer').hidden = this.slotted('footer').length === 0;
    }
};
