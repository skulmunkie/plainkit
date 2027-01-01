export const flagsOf = v => { const o = {}; for (const k in v) o[k] = v[k]; return o; };

export { parseMoney, formatMoney, moneyProblem } from '../../js/input-money.js'; // source-only: the build drops this line, so the element loads the file only for format=money
const decimalsOf = n => (String(n).split('.')[1] ?? '').length;
export function stepValue(current, step, direction, min = -Infinity, max = Infinity) {
    const s = step > 0 ? step : 1;
    const base = Number.isFinite(current) ? current : 0;
    return Math.min(max, Math.max(min, Number((base + direction * s).toFixed(Math.max(decimalsOf(s), decimalsOf(base))))));
}
const num = (s, d = null) => (s === '' || isNaN(s) ? d : Number(s));

// True once on the clipboard; false when unavailable (a missing clipboard throws inside the try) or refused. Never throws.
export async function copyValue(text, clip = globalThis.navigator?.clipboard) {
    try { await clip.writeText(text); return true; } catch { return false; }
}

export default Base => class extends Base {
    connected() {
        if (this.$init) return;
        this.$init = true; this.$initial = this.value;
        const i = this.part('control');
        i.addEventListener('input', () => this.fromInner());
        i.addEventListener('change', () => this.fire(['change']));
        i.addEventListener('focus', () => { this.edit(true); if (this.selectOnFocus) { this.$sel = true; i.select(); } });
        i.addEventListener('mouseup', e => { if (this.$sel) { e.preventDefault(); this.$sel = false; } });
        i.addEventListener('blur', () => this.edit(false));
        i.addEventListener('keydown', e => this.keys(e));
        for (const [p, fn] of [['clear', () => this.clear()], ['reveal', () => this.extra(m => m.reveal(this, !this.$rev))], ['copy', () => this.extra(m => m.copy(this, copyValue))], ['step-down', () => this.stepBy(-1)], ['step-up', () => this.stepBy(1)]]) this.part(p).addEventListener('click', fn);
    }
    money() { return this.format === 'money'; }
    n() { return Number(this.value || NaN); }
    // A lazy part (#2340): loaded once, then the field draws again; fn runs at once when the part is already here.
    part_(key, load, fn) { if (this[key]) return fn?.(this[key]); this[key + 'p'] ??= load().then(m => { this[key] = m; this.requestUpdate(); return m; }, e => this.log.error(key, e)); if (fn) this[key + 'p'].then(m => m && fn(m)); }
    extra(fn) { this.part_('$x', () => import('../../js/input-extras.js'), fn); }
    // null until the money part is here: the control is left as it is, so a raw number never shows first.
    show() { if (this.$badMoney) return this.part('control').value; if (this.money() && !this.$editing && this.value) return this.$m ? this.$m.formatMoney(this.n(), { decimals: this.decimals, locale: this.locale }) : null; return this.value; }
    updated() {
        // width: xs to 2xl (4 to 24rem) or a CSS length, set as the host's inline-size; an unknown word is ignored by the browser.
        const w = this.width, r = { xs: 4, sm: 6, md: 8, lg: 12, xl: 16, '2xl': 24 }[w]; this.style.inlineSize = r ? r + 'rem' : w;
        const i = this.part('control');
        if (this.money()) this.part_('$m', () => import('../../js/input-money.js'), m => m.adopt(this));
        if (this.copyable || this.reveal) this.extra();
        if (this.floating) this.part_('$s', () => import('../../js/input-style.js'), m => m.adopt(this)); // the floating label's rules are a lazy sheet (issue 2340)
        i.type = this.$rev || this.money() ? 'text' : this.type;
        if (this.money()) i.inputMode = 'decimal';
        i.placeholder = this.floating ? ' ' : this.placeholder;
        const s = this.show();
        if (!this.$typing && s !== null && i.value !== s) i.value = s;
        this.$typing = false;
        this.toggleAttribute('has-value', !!this.value);
        this.$m?.symbol(this);
        if (this.stepper) { this.part('step-down').disabled = this.disabled || this.n() <= num(this.min, -Infinity); this.part('step-up').disabled = this.disabled || this.n() >= num(this.max, Infinity); }
        if (this.copyable) this.part('copy').disabled = this.disabled || !this.value;
        // A combobox: the listbox lives in the host's tree, which the inner input reaches through element reflection (an older browser just ignores the two element references).
        const l = this.listbox;
        i.role = l && 'combobox'; i.ariaExpanded = l && '' + !l.hidden; i.ariaAutoComplete = l && 'list';
        i.ariaControlsElements = l && [l]; i.ariaActivedescendantElement = l && l.querySelector('[aria-selected=true]');
        this.check();
    }
    check() {
        const i = this.part('control');
        if (this.money() && this.$m) { i.setCustomValidity(this.$m.moneyProblem(this.$badMoney ? null : this.n(), this.$badMoney ? 'x' : this.value, num(this.min), num(this.max))); }
        this.setValidity(i.willValidate ? flagsOf(i.validity) : {}, i.validationMessage, i);
        this.setFormValue(this.value);
    }
    fromInner() {
        const raw = this.part('control').value;
        this.$typing = true; this.$badMoney = false;
        let v = raw;
        // Typed before the money part arrived: read it again once it is here.
        if (this.money() && !this.$m) return this.part_('$m', () => import('../../js/input-money.js'), () => this.fromInner());
        if (this.money()) { const n = this.$m.parseMoney(raw); this.$badMoney = raw.trim() !== '' && n === null; v = n === null ? '' : String(n); }
        this.value = v;
        this.search(!v); // an emptied box (the browser's own clear button, or deleting every character) searches at once, in enter mode too (#1798)
    }
    edit(on) {
        this.$editing = on;
        if (this.money()) { const i = this.part('control'); if (on && this.value) { i.value = +this.value; i.select(); } this.requestUpdate(); }
    }
    fire(types = ['input', 'change']) { for (const t of types) this.dispatchEvent(new Event(t, { bubbles: true, composed: true })); this.emit('pk-value-change', { value: this.value }); }
    clear() { const i = this.part('control'); i.value = ''; this.value = ''; this.$badMoney = false; i.focus(); this.fire(); this.search(true); }
    stepBy(dir) {
        this.value = '' + (stepValue(this.n(), num(this.step, 1), dir, num(this.min, -Infinity), num(this.max, Infinity)));
        this.part('control').value = this.show() ?? this.value; this.fire();
    }
    search(now) {
        if (this.type !== 'search') return;
        clearTimeout(this.$t);
        const send = () => this.emit('pk-search', { value: this.value });
        // #1769: with search-on="enter" typing never searches; Enter and clear (now) do.
        if (now) send(); else if (this.searchOn !== 'enter') { if (this.debounce > 0) this.$t = setTimeout(send, this.debounce); else send(); }
    }
    keys(e) {
        if (this.type !== 'search') return;
        if (e.key === 'Escape' && this.value) { e.preventDefault(); e.stopPropagation(); this.clear(); }
        else if (e.key === 'Enter') this.search(true);
    }
    onReset() { this.value = this.$initial ?? ''; this.$badMoney = false; }
    onRestore(state) { this.value = state ?? ''; }
};
