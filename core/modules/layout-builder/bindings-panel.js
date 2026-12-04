// The builder's Bindings section (#1997 step 7): for the selected element a name (so other elements can target it) and the rows "When [event] -> [action] [target] [property] [value]".
// Loaded the first time an element is selected. Every edit goes to ctx.apply(patch), which runs the model's setBindings (undoable, validated); the reason it refuses comes back as text
// and is shown under the rows, never swallowed. Event, property and target pickers come from the element API (meta events, props) and the page's node names. Built from pk-field,
// pk-select, pk-input and pk-button only; every control is a native tab stop, so the whole section is keyboard reachable.
import { h, on } from '../../js/mount-support.js';
import { VERBS } from '../../js/bindings.js';
import { NATIVE_EVENTS } from '../../js/layout-validate.js';

const FIELDS = { set: ['target', 'prop', 'value'], call: ['target', 'method', 'args'], emit: ['target', 'key'], toast: ['message', 'tone'], open: ['target'], close: ['target'], navigate: ['url'], run: ['key'] };
const LABELS = { target: 'Target', prop: 'Property', value: 'Value', method: 'Method', key: 'Action key', message: 'Message', url: 'Address' };
const DEFAULTS = { toast: { message: 'Hello' }, emit: { key: 'action' }, run: { key: 'action' }, navigate: { url: '/' }, open: { target: 'self' }, close: { target: 'self' }, call: { target: 'self', method: '' }, set: { target: 'self' } };

export function mountBindings(el, ctx) {
    const doc = el.ownerDocument;
    let rows = [];
    let problem = null;

    const compose = () => {
        const on = {};
        for (const r of rows) (on[r.event] ??= []).push(Object.fromEntries([['do', r.do], ...FIELDS[r.do].filter(k => r[k] !== undefined).map(k => [k, r[k]])]));
        return Object.keys(on).length ? on : null;
    };
    const tagOf = (node, target) => (!target || target === 'self' ? node.tag : ctx.names().get(String(target).slice(1)));
    const propInfo = (node, r) => { const entry = ctx.registry.entry(tagOf(node, r.target)); return entry && [...entry.props.values()].find(p => p.name === r.prop); };
    const select = (k, label, values, value) => h(doc, 'pk-field', { label }, h(doc, 'pk-select', { 'data-k': k, value: String(value ?? '') }, ...values.map(([v, text]) => h(doc, 'option', { value: v }, text ?? v))));
    const pairs = list => list.map(v => [v]);

    function fieldsOf(node, r) {
        const out = [];
        for (const k of FIELDS[r.do]) {
            if (k === 'target') out.push(select(k, LABELS[k], [['self', 'this element'], ...[...ctx.names()].map(([n, t]) => ['#' + n, `#${n} (${t})`])], r.target ?? 'self'));
            else if (k === 'prop') {
                const entry = ctx.registry.entry(tagOf(node, r.target)), list = entry ? [...entry.props.values()].map(p => p.name) : [];
                out.push(select(k, LABELS[k], list.length ? pairs(list) : [['', '(none)']], r.prop ?? ''));
            } else if (k === 'value') {
                const info = propInfo(node, r);
                if (info?.type === 'boolean') out.push(select(k, LABELS[k], pairs(['toggle', 'true', 'false']), r.value));
                else if (info?.type === 'enum') out.push(select(k, LABELS[k], pairs(info.values), r.value));
                else out.push(h(doc, 'pk-field', { label: LABELS[k] }, h(doc, 'pk-input', { 'data-k': k, value: String(r.value ?? '') })));
            } else if (k === 'tone') out.push(select(k, 'Tone', pairs(['info', 'success', 'warning', 'error']), r.tone ?? 'info'));
            else if (k !== 'args') out.push(h(doc, 'pk-field', { label: LABELS[k] }, h(doc, 'pk-input', { 'data-k': k, value: String(r[k] ?? '') })));
        }
        return out;
    }

    function render() {
        const node = ctx.node();
        if (!node) { el.replaceChildren(); return; }
        const entry = ctx.registry.entry(node.tag);
        const events = [...new Set([...NATIVE_EVENTS, ...(entry.meta?.events ?? []).map(e => e.name)])];
        const list = rows.map((r, i) => h(doc, 'pk-stack', { gap: 'sm', class: 'lb-binding', 'data-row': i, role: 'group', 'aria-label': `Binding ${i + 1}` },
            select('event', 'When', pairs(events.includes(r.event) ? events : [...events, r.event]), r.event),
            select('do', 'Do', pairs(VERBS), r.do), ...fieldsOf(node, r),
            h(doc, 'pk-button', { 'data-remove': i, size: 'mini', variant: 'ghost', icon: true, 'icon-name': 'trash', label: `Remove binding ${i + 1}` }, 'Remove')));
        el.replaceChildren(h(doc, 'pk-stack', { gap: 'sm' },
            h(doc, 'pk-field', { label: 'Name', help: 'Lets other elements target this one as #name.' }, h(doc, 'pk-input', { 'data-k': 'name', value: node.name ?? '' })),
            ...list, h(doc, 'pk-button', { 'data-add': '', size: 'mini' }, 'Add a binding'),
            h(doc, 'p', { class: 'lb-bind-problem', role: 'alert', ...(problem ? {} : { hidden: true }) }, problem ?? '')));
    }

    // The draft is what the rows show; the model takes it once it is valid, and a refusal is shown under the rows.
    function commit(patch, key) {
        problem = ctx.apply(patch, key);
        const p = el.querySelector('.lb-bind-problem');
        if (p) { p.textContent = problem ?? ''; p.hidden = !problem; }
    }

    function change(e) {
        const ctl = e.target.closest?.('[data-k]'), rowEl = ctl?.closest('[data-row]'), node = ctx.node();
        if (!ctl || !node || !el.contains(ctl)) return;
        const k = ctl.getAttribute('data-k');
        if (k === 'name') return commit({ name: ctl.value }, 'bname');
        const i = Number(rowEl.getAttribute('data-row')), r = rows[i];
        let v = ctl.value;
        if (k === 'value') { const info = propInfo(node, r); v = info?.type === 'boolean' ? (v === 'true' ? true : v === 'false' ? false : 'toggle') : info?.type === 'number' && v !== '' && Number.isFinite(Number(v)) ? Number(v) : v; }
        if (r[k] === v) return;
        r[k] = v;
        const shape = k === 'do' || k === 'target' || (k === 'prop' && r.do === 'set');
        if (k === 'do') Object.assign(r, { target: undefined, prop: undefined, value: undefined, message: undefined, key: undefined, url: undefined, method: undefined }, DEFAULTS[v]);
        if (shape && r.do === 'set') {
            const entry = ctx.registry.entry(tagOf(node, r.target)), list = entry ? [...entry.props.values()] : [];
            if (k !== 'prop' || !propInfo(node, r)) r.prop = (list.find(p => p.type === 'boolean') ?? list[0])?.name;
            if (k !== 'value') r.value = propInfo(node, r)?.type === 'boolean' ? 'toggle' : propInfo(node, r)?.values?.[0] ?? '';
        }
        commit({ on: compose() }, `bind:${i}:${k}`);
        if (shape) { render(); el.querySelector(`[data-row="${i}"] [data-k="${k}"]`)?.focus(); }
    }

    const offs = [on(el, 'change', change), on(el, 'input', change), on(el, 'pk-change', change), on(el, 'pk-value-change', change), on(el, 'click', e => {
        const b = e.target.closest?.('pk-button');
        if (!b || !el.contains(b)) return;
        if (b.hasAttribute('data-add')) rows.push({ event: 'click', do: 'toast', ...DEFAULTS.toast });
        else if (b.hasAttribute('data-remove')) rows.splice(Number(b.getAttribute('data-remove')), 1);
        else return;
        commit({ on: compose() });
        render();
        el.querySelector(b.hasAttribute('data-add') ? `[data-row="${rows.length - 1}"] [data-k="event"]` : '[data-add]')?.focus();
    })];

    return {
        update() {
            const node = ctx.node();
            rows = Object.entries(node?.on ?? {}).flatMap(([event, actions]) => actions.map(a => ({ event, ...a })));
            problem = null;
            render();
        },
        destroy() { offs.forEach(off => off()); },
    };
}
