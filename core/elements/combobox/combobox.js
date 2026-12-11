// pk-combobox behaviour (see meta.json for the API).
import { place, autoUpdate } from '../../js/positioning.js';
import { nextIndex, typeaheadIndex } from '../../js/menu-logic.js';
import { highlightRow } from '../../js/listbox.js';
export function filterOptions(labels, query) {
    const q = String(query ?? '').trim().toLowerCase();
    return labels.map(l => q === '' || l.toLowerCase().includes(q));
}
export default Base => class extends Base {
    connected() {
        if (this.$init) return;
        this.$init = true; this.$initial = this.value; this.$opts = true; this.$type = { text: '', at: 0 };
        const rebuild = () => { this.$opts = true; this.requestUpdate(); };
        this.watchSlot('', rebuild);
        new MutationObserver(rebuild).observe(this,{ childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['value', 'disabled', 'label'] });
        const inp = this.part('control'), tr = this.part('trigger'), pop = this.part('popup');
        inp.addEventListener('input', () => { this.$typing = true; this.$query = inp.value; if (this.free) this.value = inp.value; this.setOpen(true); this.query(inp.value); this.filter(); });
        inp.addEventListener('click', () => { if (!this.open) this.show(); });
        tr.addEventListener('click', () => { if (this.open) this.hide(); else this.show(); });
        this.part('clear').addEventListener('click', () => this.clear());
        pop.addEventListener('mousedown', e => e.preventDefault());
        pop.addEventListener('click', e => { const o = e.target.closest('.op, .cr'); if (o && o.getAttribute('aria-disabled') !== 'true') this.pick(o); });
        this.addEventListener('focusout', e => {
            const rt = e.relatedTarget;
            if (rt && (rt === this || this.contains(rt))) return;
            this.hide();
            if (this.mode !== 'select' && !this.free) { this.$typing = false; this.requestUpdate(); }
        });
        this.addEventListener('keydown', e => this.keys(e));
    }
    // pk-combo-query, after a pause in typing when debounce is set (the latest text only); the client filter does not wait.
    query(text) {
        clearTimeout(this.$qt); this.$ac?.abort();
        const send = () => { this.emit('pk-combo-query', { query: text }); this.lookup(text); };
        if (this.debounce > 0) this.$qt = setTimeout(send, this.debounce); else send();
    }
    // search(query, { signal }) => [{ value, label }] (a property, like load on pk-data-table): its answer is the list; a newer query or disconnecting aborts the signal and a stale answer is dropped.
    async lookup(text) {
        if (typeof this.search !== 'function') return;
        const { signal } = (this.$ac = new AbortController());
        let found;
        try { found = await this.search(text, { signal }); } catch (e) { if (!signal.aborted) this.log.warn('search failed', e); return; }
        if (signal.aborted) return;
        this.$found = found ?? []; this.$opts = true; this.requestUpdate();
    }
    ops() { return [...this.part('popup').querySelectorAll('.op')]; }
    rows() { return [...this.part('popup').querySelectorAll('.op, .cr')]; }
    live() { return this.rows().filter(o => !o.hidden && o.getAttribute('aria-disabled') !== 'true'); }
    ctl() { return this.mode === 'select' ? this.part('trigger') : this.part('control'); }
    chosen() { return this.ops().find(o => o.dataset.value === this.value && this.value !== ''); }
    highlight(op) { highlightRow(this.rows(), op, this.ctl(), 'hl'); }
    // The one way the element opens or closes itself: it says so, so a host that mirrors `open` hears it.
    setOpen(open) { if (this.open !== open) this.emit('pk-combo-toggle', { open: this.open = open }, { cancelable: false }); }
    show() { this.$query = ''; this.setOpen(true); this.filter(); const c = this.chosen(); this.highlight(c?.hidden ? null : c); }
    hide() { this.setOpen(false); this.highlight(null); }
    // The Add row of a creatable combobox: listed while text is typed that no option matches exactly.
    syncCreate() {
        const row = this.part('create'), q = String(this.$query ?? '').trim().toLowerCase(), cr = this.creatable && this.mode !== 'select' && q !== '' && !this.ops().some(o => o.textContent.trim().toLowerCase() === q);
        row.hidden = !cr;
        if (cr) { row.id = 'cr'; row.textContent = `${this.createLabel} \u201c${String(this.$query).trim()}\u201d`; row.setAttribute('aria-disabled', String(this.busy)); row.setAttribute('aria-busy', String(this.busy)); }
        return cr;
    }
    filter() {
        const ops = this.ops();
        if (this.filtering === 'off' || typeof this.search === 'function') { this.part('empty').hidden = ops.length > 0 || this.syncCreate(); this.highlight(this.live()[0] ?? null); this.float(); return; }
        const match = this.mode === 'select' ? ops.map(() => true) : filterOptions(ops.map(o => o.textContent), this.$query);
        ops.forEach((o, i) => { o.hidden = !match[i]; });
        this.part('empty').hidden = match.some(Boolean) || this.syncCreate();
        this.highlight(this.live()[0] ?? null); this.float();
    }
    // The list is position:fixed and placed from the box, so no overflow-hidden card, form or table cell can clip it.
    float() {
        const pop = this.part('popup'), box = this.part('box');
        if (!this.open) { this.$au?.(); this.$au = null; return; }
        const o = { placement: 'bottom-start', offset: 0 };
        pop.style.minWidth = `${box.getBoundingClientRect().width}px`;
        place(box, pop, o);
        this.$au ??= autoUpdate(box, pop, o);
    }
    pick(op) {
        if (op.classList.contains('cr')) { if (!this.busy) { this.hide(); this.emit('pk-combo-create', { query: String(this.$query).trim() }); } return; }
        this.$typing = false; this.value = op.dataset.value;
        this.hide(); this.ctl().focus();
        this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        this.emit('pk-combo-select', { value: this.value, label: op.textContent });
    }
    // The clear button: an empty value is a commit like a pick (change and pk-combo-select), so a host that mirrors the value hears it.
    clear() {
        this.$typing = false; this.value = ''; this.hide(); this.ctl().focus();
        this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        this.emit('pk-combo-select', { value: '', label: '' });
    }
    keys(e) {
        const src = e.composedPath()[0];
        if (src !== this.part('control') && src !== this.part('trigger')) return;
        const select = this.mode === 'select', items = this.live(), at = items.findIndex(o => o.classList.contains('hl')), k = e.key;
        if (k === 'ArrowDown' || k === 'ArrowUp' || (select && this.open && (k === 'Home' || k === 'End'))) {
            e.preventDefault();
            if (!this.open) { this.show(); if (!this.chosen()) this.highlight(this.live()[k === 'ArrowUp' ? this.live().length - 1 : 0] ?? null); } else this.highlight(items[nextIndex(at, items.length, k)]);
        } else if (k === 'Enter' || select && k === ' ') {
            if (this.open && at >= 0) { e.preventDefault(); this.pick(items[at]); } else if (select) { e.preventDefault(); if (this.open) this.hide(); else this.show(); }
        } else if (k === 'Escape' && this.open) { e.preventDefault(); e.stopPropagation(); this.hide(); }
        else if (k === 'Tab') {
            if (!this.noCommitOnTab && this.open && at >= 0) this.pick(items[at]);
            else this.hide();
        }
        else if (select && k.length === 1 && k !== ' ') {
            const t = this.$type, now = Date.now(), buffer =now - t.at < 700 ? t.text + k : k;
            this.$type = { text: buffer, at: now };
            const cur = at >= 0 ? at : items.indexOf(this.chosen());
            const i = typeaheadIndex(items.map(o => o.textContent), cur, buffer);
            if (i < 0) return;
            if (this.open) this.highlight(items[i]); else this.pick(items[i]);
        }
    }
    updated() {
        const pop = this.part('popup'), inp = this.part('control'), tr = this.part('trigger');
        if (this.$opts ?? true) {
            this.$opts = false;
            const prev = this.ops().find(o => o.classList.contains('hl'))?.dataset.value;
            for (const o of this.ops()) o.remove();
            const tpl = this.shadowRoot.querySelector('template');
            (this.$found ?? [...this.children].filter(c => c.localName === 'option').map(c => ({ value: c.getAttribute('value') ?? c.textContent.trim(), label: c.textContent.trim(), disabled: c.disabled }))).forEach((c, i) => {
                const el = tpl.content.firstElementChild.cloneNode(true);
                el.id = `o${i}`; el.dataset.value = c.value; el.textContent = c.label ?? c.value;
                if (c.disabled) el.setAttribute('aria-disabled', 'true');
                pop.append(el);
            });
            pop.append(this.part('empty')); pop.append(this.part('create'));
            if (this.open && this.$query && this.mode !== 'select') this.filter();
            else if (this.open) { // options replaced while open (an async search): keep the highlight on a live option
                const live = this.live(); this.part('empty').hidden = this.ops().length > 0 || this.mode === 'select' || this.syncCreate();
                this.highlight(live.find(o => o.dataset.value === prev) ?? live[0] ?? null);
            }
        }
        if (this.open) this.syncCreate();
        const chosen = this.chosen();
        for (const o of this.ops()) o.setAttribute('aria-selected', String(o === chosen));
        if (this.mode === 'select') { tr.textContent = chosen ? chosen.textContent : ''; tr.dataset.placeholder = this.placeholder; }
        else if (!this.$typing) inp.value = chosen ? chosen.textContent : this.free ? this.value : '';
        this.part('clear').hidden = !(this.clearable && this.mode !== 'select' && !this.disabled && this.value !== '');
        pop.hidden = !this.open;
        for (const c of [inp, tr]) c.setAttribute('aria-expanded', String(this.open));
        this.float();
        this.setValidity(this.required && this.value === '' ? { valueMissing: true } : {}, 'Choose an option.', this.ctl());
        this.setFormValue(this.value);
    }
    onReset() { this.value = this.$initial ?? ''; this.$typing = false; }
    onRestore(state) { this.value = state ?? ''; }
    disconnected() { clearTimeout(this.$qt); this.$ac?.abort(); this.$au?.(); this.$au = null; }
    focus(o) { this.ctl().focus(o); }
};
