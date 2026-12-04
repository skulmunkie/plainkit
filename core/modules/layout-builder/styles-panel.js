// The builder's Styles section (#1997 step 8): for the selected element its own hooks (`cssProperties` of its meta.json, the --pk-<element>-<part> contract) and the global tokens as
// pick lists, tokens only. Loaded the first time an element is selected, like the Bindings section it sits next to, and built from the same pieces (pk-field, pk-select, pk-input,
// pk-button). Every edit goes to ctx.apply({ style }), which runs the model's setStyle (undoable, validated); the reason it refuses (a raw value, an unknown hook) comes back as text
// and is shown under the rows. The canvas carries the result in an adopted stylesheet, never a style attribute. Every control is a native tab stop: keyboard reachable.
import { h, on } from '../../js/mount-support.js';

// The global token scales a style may reference (guarded against tokens/tokens.css by core/tests/layout-styles.test.mjs).
export const TOKENS = {
    color: ['bg', 'panel', 'flyout', 'input', 'input-border', 'surface', 'surface-alt', 'text', 'muted', 'muted-strong', 'accent', 'accent-hover', 'accent-fill', 'accent-fill-hover', 'border', 'link', 'link-hover', 'critical', 'warning', 'positive'],
    space: ['1', '2', '3', '4', '5', '6', '8', '12', '2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl'],
    radius: ['xs', 'sm', 'md', 'lg', 'xl', 'pill', 'round'],
    shadow: ['card', 'flyout', 'modal', 'pop'],
    text: ['xs', 'sm', 'base', 'md', 'lg', 'meta', 'read', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
    duration: ['fast', 'base', 'slow'],
};
const ALL = Object.entries(TOKENS).flatMap(([kind, list]) => list.map(n => `--${kind}-${n}`));

// Which scale a name draws from (null: any token), read from the name of the hook or token.
export function kindOf(name) {
    const n = name.replace(/^--pk-[a-z0-9]+-/, '');
    if (/^--(color|space|radius|shadow|text|duration)-/.test(name)) return name.slice(2, name.indexOf('-', 2));
    return /radius/.test(n) ? 'radius' : /shadow/.test(n) ? 'shadow' : /duration|transition/.test(n) ? 'duration' : /padding|gap|margin|inset/.test(n) ? 'space'
        : /(^|-)(bg|fg|color|border|background|accent|fill|stroke)(-|$)/.test(n) ? 'color' : null;
}
const choices = kind => (kind ? TOKENS[kind].map(n => `--${kind}-${n}`) : ALL);

export function mountStyles(el, ctx) {
    const doc = el.ownerDocument, win = doc.defaultView;
    let problem = null;
    const resolved = name => (win.getComputedStyle(doc.documentElement).getPropertyValue(name) || '').trim();

    // One row: a pick list of the tokens the name may use; "(default)" removes the entry.
    function row(name, label, help, value, kind) {
        const list = choices(kind), current = /^var\((--[a-z0-9-]+)\)$/.exec(value ?? '')?.[1] ?? '';
        const opts = [['', '(default)'], ...(current && !list.includes(current) ? [[current, current]] : []), ...list.filter(t => t !== name).map(t => [t, resolved(t) ? `${t.slice(2)} (${resolved(t)})` : t.slice(2)])];
        return h(doc, 'pk-field', { label, ...(help ? { help } : {}) }, h(doc, 'pk-select', { 'data-hook': name, value: current }, ...opts.map(([v, text]) => h(doc, 'option', { value: v }, text))));
    }

    function render() {
        const node = ctx.node();
        if (!node) { el.replaceChildren(); return; }
        const hooks = ctx.registry.entry(node.tag)?.meta?.cssProperties ?? [], style = node.style ?? {};
        const own = Object.keys(style).filter(k => !hooks.some(c => c.name === k));
        const kids = [
            ...hooks.map(c => row(c.name, c.name, `${c.description ?? ''} Default: ${c.default ?? 'none'}`.trim(), style[c.name], kindOf(c.name))),
            ...own.map(k => row(k, k, '', style[k], kindOf(k))),
            h(doc, 'pk-field', { label: 'Add a token override', help: 'Changes a global token for this element and what is inside it.' },
                h(doc, 'pk-select', { 'data-add-token': '', value: '' }, h(doc, 'option', { value: '' }, '(choose a token)'), ...ALL.filter(t => !(t in style)).map(t => h(doc, 'option', { value: t }, t.slice(2))))),
            h(doc, 'pk-field', { label: 'Custom property', help: 'A token or hook name and a token reference such as var(--space-4). Raw values are refused.' },
                h(doc, 'pk-stack', { gap: 'xs' }, h(doc, 'pk-input', { 'data-custom': 'name', placeholder: '--pk-card-radius' }), h(doc, 'pk-input', { 'data-custom': 'value', placeholder: 'var(--radius-lg)' }),
                    h(doc, 'pk-button', { 'data-set-custom': '', size: 'mini' }, 'Set'))),
            h(doc, 'p', { class: 'lb-bind-problem lb-style-problem', role: 'alert', ...(problem ? {} : { hidden: true }) }, problem ?? ''),
        ];
        el.replaceChildren(h(doc, 'pk-stack', { gap: 'sm' }, ...(hooks.length ? [] : [h(doc, 'p', { class: 'lb-style-note' }, 'This element declares no style hooks; global tokens can still be overridden below.')]), ...kids));
    }

    // The model takes the edit or refuses it with a reason, shown under the rows.
    function commit(style, key) {
        problem = ctx.apply({ style: Object.keys(style).length ? style : null }, key);
        const p = el.querySelector('.lb-style-problem');
        if (p) { p.textContent = problem ?? ''; p.hidden = !problem; }
        return !problem;
    }

    function change(e) {
        const ctl = e.target.closest?.('[data-hook], [data-add-token]'), node = ctx.node();
        if (!ctl || !node || !el.contains(ctl)) return;
        const next = { ...node.style };
        if (ctl.hasAttribute('data-add-token')) {
            const name = ctl.value;
            if (!name) return;
            const first = choices(kindOf(name)).find(t => t !== name);
            next[name] = `var(${first})`;
            if (commit(next, `style:${name}`)) { render(); el.querySelector(`[data-hook="${name}"]`)?.focus(); }
            return;
        }
        const name = ctl.getAttribute('data-hook');
        if (ctl.value) next[name] = `var(${ctl.value})`; else delete next[name];
        if (commit(next, `style:${name}`) && !ctl.value) render();
    }

    const offs = [on(el, 'change', change), on(el, 'pk-change', change), on(el, 'pk-value-change', change), on(el, 'click', e => {
        const b = e.target.closest?.('[data-set-custom]'), node = ctx.node();
        if (!b || !node || !el.contains(b)) return;
        const name = el.querySelector('[data-custom="name"]').value.trim(), value = el.querySelector('[data-custom="value"]').value.trim();
        if (commit({ ...node.style, [name]: value }, `style:${name}`)) render();
    })];

    return {
        update() { problem = null; render(); },
        destroy() { offs.forEach(off => off()); },
    };
}
