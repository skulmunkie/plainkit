// .pkscript (#1997 step 11): a tiny declarative test script over the builder's interactive preview. Pure part: parseScript(text) and runScript(text, host). The format is a closed list of steps,
// one per line (# starts a comment), never evaluated:
//   click <name>                                  press the element named <name> (a page node name or data-pk-id)
//   expect <name> <prop> <is|contains|not> <value>   the element's property (or attribute) as text; "text" reads the text content
//   expect <name> attr <attribute> <op> <value>   an attribute as text
//   wait <ms> | wait until expect ...             a pause (at most 5 s) or poll an expectation (at most 5 s)
// Targets are plain names only (letters, digits, - and _): a selector, an address or a handler is refused as text. A script has at most 50 steps and runs at most 30 s. The host decides what a name
// is: { find(name) -> element|null, sleep(ms), now() }; the builder's host looks the name up in the page's own nodes inside the canvas, so nothing outside it can be reached.
import { parseCommand } from './commands-logic.js';

export const LIMITS = { steps: 50, waitMs: 5000, totalMs: 30000, pollMs: 50 };
const NAME = /^[A-Za-z][\w-]{0,63}$/, PROP = /^[A-Za-z][\w-]{0,63}$/, OPS = ['is', 'contains', 'not'];
const HIDDEN = new Set(['constructor', '__proto__', 'prototype']);
const ok = text => ({ level: 'ok', text }), err = text => ({ level: 'error', text });
const show = v => JSON.stringify(String(v).slice(0, 80));

function parseExpect(w) {
    const [target, kind] = w;
    if (!NAME.test(target ?? '')) return { error: `"${String(target ?? '').slice(0, 40)}" is not an element name (a plain name only, no selector)` };
    const attr = kind === 'attr', prop = attr ? w[2] : kind;
    if (!PROP.test(prop ?? '') || (!attr && HIDDEN.has(prop))) return { error: `"${String(prop ?? '').slice(0, 40)}" is not a property name` };
    const op = w[attr ? 3 : 2];
    if (!OPS.includes(op)) return { error: `expect needs ${OPS.join(', ')} (got "${String(op ?? '').slice(0, 20)}")` };
    const rest = w.slice(attr ? 4 : 3);
    if (!rest.length) return { error: 'expect needs a value to compare with' };
    return { step: { do: 'expect', target, attr, prop, op, value: rest.join(' ') } };
}

/** { steps } or { error } (the first problem, with its line number); nothing runs when the script does not parse. */
export function parseScript(text) {
    const steps = [];
    const lines = String(text ?? '').split('\n');
    if (lines.length > 500) return { error: 'a script is at most 500 lines' };
    for (let i = 0; i < lines.length; i++) {
        const raw = lines[i].trim();
        if (!raw || raw.startsWith('#')) continue;
        const { words, error } = parseCommand(raw);
        const bad = why => ({ error: `line ${i + 1}: ${why}` });
        if (error) return bad(error);
        const [verb, ...w] = words;
        let r;
        if (verb === 'click') r = w.length === 1 && NAME.test(w[0]) ? { step: { do: 'click', target: w[0] } } : { error: w.length === 1 ? `"${w[0].slice(0, 40)}" is not an element name (a plain name only, no selector)` : 'usage: click <name>' };
        else if (verb === 'expect') r = parseExpect(w);
        else if (verb === 'wait') {
            if (w[0] === 'until') { r = parseExpect(w.slice(2)); if (w[1] !== 'expect') r = { error: 'usage: wait until expect <name> <prop> <op> <value>' }; else if (r.step) r.step = { ...r.step, until: true }; }
            else { const ms = Number(w[0]); r = w.length === 1 && Number.isInteger(ms) && ms >= 0 && ms <= LIMITS.waitMs ? { step: { do: 'wait', ms } } : { error: `usage: wait <ms> (0 to ${LIMITS.waitMs}) or wait until expect ...` }; }
        } else r = { error: `unknown step "${String(verb).slice(0, 40)}" (the steps are click, expect, wait)` };
        if (r.error) return bad(r.error);
        steps.push({ ...r.step, line: raw.slice(0, 200) });
        if (steps.length > LIMITS.steps) return bad(`a script has at most ${LIMITS.steps} steps`);
    }
    return steps.length ? { steps } : { error: 'the script has no steps' };
}

/** What the element shows as text: the text content, an attribute, or a property (a boolean is "true" or "false"). */
function read(el, s) {
    if (s.attr) return el.getAttribute(s.prop) ?? '';
    if (s.prop === 'text') return String(el.textContent ?? '').trim();
    const v = el[s.prop];
    if (typeof v === 'function') return null;
    return v === undefined ? (el.getAttribute(s.prop) ?? '') : String(v);
}
const holds = (op, actual, value) => (op === 'is' ? actual === value : op === 'not' ? actual !== value : actual.includes(value));

function check(s, host) {
    const el = host.find(s.target);
    if (!el) return { ok: false, text: `no element named "${s.target}" in the preview` };
    const actual = read(el, s);
    if (actual === null) return { ok: false, text: `${s.prop} of ${s.target} is a method, not a value` };
    return { ok: holds(s.op, actual, s.value), actual };
}

/** Run a script against `host`. Resolves to { passed, lines } (lines are { level, text }, one per step then a summary); never throws and never touches the document. */
export async function runScript(text, host) {
    const parsed = parseScript(text);
    if (parsed.error) return { passed: false, lines: [err(`not run: ${parsed.error}`)] };
    const { steps } = parsed, lines = [], start = host.now();
    const fail = (n, why) => { lines.push(err(`${n}. ${why}`), err(`failed at step ${n} of ${steps.length}`)); return { passed: false, lines }; };
    for (let i = 0; i < steps.length; i++) {
        const s = steps[i], n = i + 1;
        if (host.now() - start > LIMITS.totalMs) return fail(n, `the script ran longer than ${LIMITS.totalMs / 1000} s`);
        try {
            if (s.do === 'click') {
                const el = host.find(s.target);
                if (!el) return fail(n, `${s.line}: no element named "${s.target}" in the preview`);
                el.click();
            } else if (s.do === 'wait') await host.sleep(s.ms);
            else {
                let r = check(s, host);
                if (s.until) for (const t0 = host.now(); !r.ok && r.actual !== undefined && host.now() - t0 < LIMITS.waitMs && host.now() - start <= LIMITS.totalMs;) { await host.sleep(LIMITS.pollMs); r = check(s, host); }
                if (!r.ok) return fail(n, r.actual === undefined ? `${s.line}: ${r.text}` : `${s.line}: expected ${s.op === 'not' ? 'not ' : s.op === 'contains' ? 'it to contain ' : ''}${show(s.value)}, got ${show(r.actual)}`);
            }
        } catch (error) { return fail(n, `${s.line}: ${String(error?.message ?? error).slice(0, 120)}`); }
        lines.push(ok(`${n}. ${s.line}`));
    }
    lines.push(ok(`passed: ${steps.length} step${steps.length === 1 ? '' : 's'}`));
    return { passed: true, lines };
}
