// The bindings runner: a page's declarative behaviour, as data. A node's `on` map is { event: [action, ...] }; each action is one of a CLOSED list of verbs
// (set, call, emit, toast, open, close, navigate, run). No code is ever built from the data: no eval, no Function, no import of user text, no handler string.
// It is the one runner the layout builder's interactive preview and an exported page (`<script type="module" src="./pk-bindings.js">` plus page.bindings.json) share,
// and it is loaded lazily, only by a page that has bindings. The action vocabulary is the page-actions model's: `emit` and `run` carry a `key` (`pk-action { key }`).
//
//   import { runBindings } from './bindings.js';
//   const stop = runBindings(root, { '#toggleBtn': ...  // or the bundle's list: [{ id: 'toggleBtn', on: { click: [{ do: 'set', target: '#side', prop: 'collapsed', value: 'toggle' }] } }]
//   stop();                                                  // removes every listener
//
// Targets: `#name` (the element whose data-pk-id or id is name, inside the root), `self` (the element the listener is on) or `closest(<tag>)` (its nearest ancestor
// with that tag, never above the root). A target outside the root is never touched. A bad binding is logged (scope `bindings`) and skipped; nothing throws into the page.

import { createLogger } from './log.js';
import { safeLink } from './safe-url.js';

const log = createLogger('bindings');

export const VERBS = ['set', 'call', 'emit', 'toast', 'open', 'close', 'navigate', 'run'];
export const BINDING_LIMITS = { actions: 32, nodes: 200, value: 10000 };
export const NAME = /^[A-Za-z][\w-]{0,63}$/;
const TARGET = /^(?:self|#([A-Za-z][\w-]{0,63})|closest\(([a-z][a-z0-9-]*)\))$/;
const EVENT = /^[a-z][a-z0-9-]*$/;
const MEMBER = /^[A-Za-z_$][\w$]*$/;
const TONES = ['info', 'success', 'warning', 'error'];
const FORBIDDEN_MEMBERS = new Set(['constructor', '__proto__', 'prototype', 'inner' + 'HTML', 'outer' + 'HTML', 'insertAdjacent' + 'HTML', 'srcdoc', 'textContent', 'innerText']);
const literal = v => ['string', 'number', 'boolean'].includes(typeof v) && (typeof v !== 'string' || v.length <= BINDING_LIMITS.value);

/** The parsed target ({ self } | { name } | { closest }) or null. */
export function parseTarget(text) {
    const m = typeof text === 'string' ? TARGET.exec(text) : null;
    return m ? (m[1] ? { name: m[1] } : m[2] ? { closest: m[2] } : { self: true }) : null;
}

/** null when `action` is well formed, else the reason. Shape only: the element API and the document's names are checked by the layout validator (and at run time by the target lookup). */
export function actionProblem(action) {
    if (!action || typeof action !== 'object' || Array.isArray(action)) return 'an action must be an object';
    if (!VERBS.includes(action.do)) return `unknown verb "${String(action.do).slice(0, 40)}" (the verbs are ${VERBS.join(', ')})`;
    const allowed = { set: ['target', 'prop', 'value'], call: ['target', 'method', 'args'], emit: ['target', 'key'], toast: ['message', 'tone'], open: ['target'], close: ['target'], navigate: ['url'], run: ['key'] }[action.do];
    for (const k of Object.keys(action)) if (k !== 'do' && !allowed.includes(k)) return `"${action.do}" has no field "${k}"`;
    if (allowed.includes('target') && action.target !== undefined && !parseTarget(action.target)) return 'target must be #name, self or closest(tag)';
    if (['set', 'open', 'close', 'call'].includes(action.do) && action.target === undefined && action.do !== 'set') return `"${action.do}" needs a target`;
    if (action.do === 'set') {
        if (typeof action.prop !== 'string' || !MEMBER.test(action.prop) || FORBIDDEN_MEMBERS.has(action.prop)) return 'set needs a property name';
        if (!literal(action.value)) return 'set needs a literal value (text, number, boolean or "toggle")';
    } else if (action.do === 'call') {
        if (typeof action.method !== 'string' || !MEMBER.test(action.method) || FORBIDDEN_MEMBERS.has(action.method)) return 'call needs a method name';
        if (action.args !== undefined && (!Array.isArray(action.args) || action.args.length > 8 || !action.args.every(literal))) return 'call args must be at most 8 literals';
    } else if (action.do === 'emit' || action.do === 'run') {
        if (typeof action.key !== 'string' || !NAME.test(action.key)) return `${action.do} needs a key (letters, digits, - and _)`;
    } else if (action.do === 'toast') {
        if (typeof action.message !== 'string' || !action.message || action.message.length > 500) return 'toast needs a message of at most 500 characters';
        if (action.tone !== undefined && !TONES.includes(action.tone)) return `toast tone must be one of ${TONES.join('|')}`;
    } else if (action.do === 'navigate') {
        if (typeof action.url !== 'string' || action.url.length > BINDING_LIMITS.value || !safeLink(action.url)) return 'navigate needs a same-site or http(s) address';
    }
    return null;
}

const STYLE_NAME = /^--(?:pk-[a-z0-9]+(?:-[a-z0-9]+)*|(?:color|space|text|radius|shadow|duration|ease)-[a-z0-9-]+)$/;
const STYLE_VALUE = /^var\(--(?:color|space|text|radius|shadow|duration|ease)-[a-z0-9-]+\)$/;

/** [[code, message], ...] for a node's `style` map: names are tokens or the element's own hooks, values are token references (never a raw value). `entry` is the registry entry. */
export function styleProblems(style, entry, tag) {
    if (!style || typeof style !== 'object' || Array.isArray(style)) return [['style', 'style must map a token or hook name to a token reference']];
    const out = [];
    for (const [k, v] of Object.entries(style)) {
        if (!STYLE_NAME.test(k) || (k.startsWith('--pk-') && !entry?.meta?.cssProperties?.some(c => c.name === k))) out.push(['style-name', `${k} is not a token or a hook of <${tag}>`]);
        else if (typeof v !== 'string' || !STYLE_VALUE.test(v)) out.push(['style-value', `${k} must be a token reference like var(--space-4)`]);
    }
    return out;
}

/** [code, message] when an action points at a name, tag or property that does not exist (or a value the property refuses), else null. `names` maps a node name to its tag, `prop(tag, name)` and `check(name, info, text)` come from the model's registry. */
export function refProblem(a, ownTag, names, registry, prop, check) {
    const t = a.target === undefined ? { self: true } : parseTarget(a.target);
    if (t.name && !names.has(t.name)) return ['unknown-target', `no element is named "${t.name}"`];
    if (t.closest && !registry.has(t.closest)) return ['unknown-target', `<${t.closest}> is not an element`];
    const tag = t.self ? ownTag : t.closest ?? names.get(t.name);
    if (a.do !== 'set' || !tag) return null;
    const info = registry.entry(tag) && prop(tag, a.prop);
    if (!info) return ['unknown-prop', `<${tag}> has no prop "${a.prop}"`];
    const bad = a.value === 'toggle' ? info.type !== 'boolean' : info.type === 'boolean' ? typeof a.value !== 'boolean' : check(a.prop, info, String(a.value));
    return bad ? ['bad-value', `${a.prop} cannot be set to ${JSON.stringify(a.value)}`] : null;
}

/** null when the list is fine, else the reason (a list, at most 32 actions, each well formed). */
export function actionsProblem(actions) {
    if (!Array.isArray(actions) || !actions.length) return 'an event needs a list of actions';
    if (actions.length > BINDING_LIMITS.actions) return `more than ${BINDING_LIMITS.actions} actions on one event`;
    for (const a of actions) { const why = actionProblem(a); if (why) return why; }
    return null;
}

const idOf = el => el.getAttribute('data-pk-id') ?? el.getAttribute('id');

function resolve(root, self, text) {
    const t = parseTarget(text ?? 'self');
    if (!t) return null;
    if (t.self) return self;
    if (t.closest) { const el = self.parentElement?.closest(t.closest); return el && root.contains(el) ? el : null; }
    for (const el of root.querySelectorAll('[data-pk-id], [id]')) if (idOf(el) === t.name) return el;
    return null;
}

// Each verb returns nothing; `ctx` is { root, self, event, commands, toast, navigate }.
const DO = {
    set(a, el) {
        const next = a.value === 'toggle' ? !el[a.prop] : a.value;
        if (typeof next === 'boolean' && !(a.prop in el)) { el.toggleAttribute(a.prop.replace(/[A-Z]/g, c => '-' + c.toLowerCase()), next); return; }
        el[a.prop] = next;
    },
    call(a, el) { if (typeof el[a.method] === 'function') el[a.method](...(a.args ?? [])); else log.warn(`call: ${el.localName} has no method "${a.method}"`); },
    emit(a, el) { el.dispatchEvent(new CustomEvent('pk-action', { bubbles: true, composed: true, detail: { key: a.key } })); },
    open(a, el) { if (typeof el.show === 'function') el.show(); else el.open = true; },
    close(a, el) { for (const m of ['close', 'hide', 'dismiss']) if (typeof el[m] === 'function') { el[m](); return; } el.open = false; },
};

function perform(a, ctx) {
    if (a.do === 'toast') return ctx.toast(a.message, a.tone ?? 'info');
    if (a.do === 'navigate') return ctx.navigate(a.url);
    if (a.do === 'run') { const fn = ctx.commands[a.key]; return typeof fn === 'function' ? fn({ key: a.key, event: ctx.event, root: ctx.root }) : log.warn(`run: no command "${a.key}" is registered`); }
    const el = resolve(ctx.root, ctx.self, a.target);
    if (!el) return log.warn(`${a.do}: target "${a.target ?? 'self'}" was not found inside the page`);
    return DO[a.do](a, el);
}

let notifier = null;
async function showToast(message, tone) {
    const { createNotify } = await import('./notify.js');
    notifier ??= createNotify({});
    notifier[{ success: 'success', warning: 'warn', error: 'error' }[tone] ?? 'info'](message);
}

/**
 * Attach a document's bindings. `bindings` is the bundle's list [{ id, on: { event: [action] } }] (id is a data-pk-id or id) or an object { id: { event: [action] } }.
 * Options: `commands` ({ key: fn } for `run`), `toast(message, tone)` and `navigate(url)` to replace the defaults. Returns a function that removes every listener.
 */
export function runBindings(root, bindings, { commands = {}, toast = showToast, navigate = url => { location.assign(url); } } = {}) {
    const stops = [];
    try {
        const list = Array.isArray(bindings) ? bindings : Object.entries(bindings ?? {}).map(([id, on]) => ({ id, on }));
        if (list.length > BINDING_LIMITS.nodes) { log.warn(`more than ${BINDING_LIMITS.nodes} bound nodes: nothing was attached`); return () => {}; }
        for (const entry of list) {
            const el = typeof entry?.id === 'string' && NAME.test(entry.id) ? resolve(root, root, '#' + entry.id) : null;
            if (!el) { log.warn(`binding: no element "${entry?.id}" inside the page`); continue; }
            for (const [event, actions] of Object.entries(entry.on ?? {})) {
                const why = EVENT.test(event) ? actionsProblem(actions) : 'bad event name';
                if (why) { log.warn(`binding ${entry.id} ${event} skipped: ${why}`); continue; }
                const handler = ev => {
                    const ctx = { root, self: el, event: ev, commands, toast, navigate };
                    for (const a of actions) {
                        try { const out = perform(a, ctx); if (out && typeof out.catch === 'function') out.catch(error => log.warn(`${a.do} failed`, { error })); } catch (error) { log.warn(`${a.do} failed`, { error }); }
                    }
                };
                el.addEventListener(event, handler);
                stops.push(() => el.removeEventListener(event, handler));
            }
        }
    } catch (error) { log.warn('bindings could not be attached', { error }); }
    return () => { for (const s of stops.splice(0)) s(); };
}
