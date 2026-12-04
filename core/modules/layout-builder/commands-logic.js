// The builder's Commands tab, pure part (#1997 step 10): a closed table of commands over js/layout-ops.js and the bindings vocabulary. runCommand(line, env) never throws and never
// evaluates the text: it returns { lines, doc?, id?, select?, history? } where every line is { level: 'ok'|'info'|'error', text } and is shown as text only. A refused command (unknown
// command, unknown node, a placement or value the model refuses) is an error line, so the same rules as the panels apply (placement, validation, undo).
import { findNode, flatten, insertNode, moveNode, removeNode, setProp, setText, setBindings, setStyle, validateDoc, ModelError } from '../../js/layout-model.js';
import { bundleOf, seedSpec, needsReplace, replaceRoot, insertionCandidates, nodeLabel } from '../../js/layout-builder-logic.js';
import { NATIVE_EVENTS } from '../../js/layout-validate.js';
import { VERBS } from '../../js/bindings.js';

const MAX_LINE = 1000, MAX_TOKENS = 40, MAX_OUT = 200;
const ok = text => ({ level: 'ok', text }), info = text => ({ level: 'info', text }), err = text => ({ level: 'error', text });

/** Words of a line; "double" or 'single' quotes keep spaces. Returns { words } or { error }. */
export function parseCommand(line) {
    const text = String(line ?? '');
    if (text.length > MAX_LINE) return { error: `a command is at most ${MAX_LINE} characters` };
    const words = [];
    const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
    for (let m; (m = re.exec(text));) words.push(m[1] ?? m[2] ?? m[3]);
    if (words.length > MAX_TOKENS) return { error: `a command has at most ${MAX_TOKENS} words` };
    return { words };
}

const HELP = [
    ['select <name|id>', 'select an element'], ['insert <tag> [into <name|id>]', 'add an element (next to the selection when no target)'], ['remove <name|id>', 'delete an element'],
    ['move <name|id> into <name|id>', 'move an element into another'], ['set <name|id> <prop> <value>', 'set an attribute ("text" sets the text, "name" the page name, "false" removes)'],
    ['bind <name|id> <event> <verb> ...', `add an action (${VERBS.join(', ')}), e.g. bind btn click set #side collapsed toggle`], ['style <name|id> <hook> <token>', 'a --pk-* hook or token to a token, e.g. style n2 --pk-card-radius radius-lg ("-" removes)'],
    ['export html|css|bindings', 'print the page files'], ['script', 'show or hide the Script box: run a .pkscript test on the preview (click, expect, wait)'], ['undo', 'undo the last edit'], ['redo', 'redo it'], ['problems', 'list what the validator reports'], ['help', 'this list'],
];
export const COMMANDS = HELP.map(([usage]) => usage.split(' ')[0]);

const resolveNode = (doc, ref) => {
    const all = flatten(doc);
    return all.find(n => n.name === ref) ?? all.find(n => n.id === ref) ?? null;
};
const literal = v => (v === 'true' ? true : v === 'false' ? false : v);
const refTarget = t => (/^(self|#|closest\()/.test(t) ? t : `#${t}`);

function action(verb, a) {
    const need = (n, shape) => (a.length < n ? `bind ... ${verb} needs ${shape}` : null);
    switch (verb) {
        case 'set': return need(3, '<target> <prop> <value>') ?? { do: 'set', target: refTarget(a[0]), prop: a[1], value: literal(a.slice(2).join(' ')) };
        case 'call': return need(2, '<target> <method> [args...]') ?? { do: 'call', target: refTarget(a[0]), method: a[1], ...(a.length > 2 ? { args: a.slice(2).map(literal) } : {}) };
        case 'emit': return need(2, '<target> <key>') ?? { do: 'emit', target: refTarget(a[0]), key: a[1] };
        case 'toast': return need(1, '<message> [tone]') ?? { do: 'toast', message: a[0], ...(a[1] ? { tone: a[1] } : {}) };
        case 'open': case 'close': return need(1, '<target>') ?? { do: verb, target: refTarget(a[0]) };
        case 'navigate': return need(1, '<url>') ?? { do: 'navigate', url: a[0] };
        case 'run': return need(1, '<key>') ?? { do: 'run', key: a[0] };
        default: return `unknown verb "${String(verb).slice(0, 40)}" (the verbs are ${VERBS.join(', ')})`;
    }
}

const tokenValue = t => { const m = /^(?:var\()?(?:--)?([a-z0-9-]+)\)?$/.exec(t); return m ? `var(--${m[1]})` : t; };

const fileLines = (name, text) => [info(`${name}:`), ...String(text).trimEnd().split('\n').slice(0, MAX_OUT).map(t => ({ level: 'out', text: t }))];

/** Run one command line against { doc, registry, selected }. */
export function runCommand(line, { doc, registry, selected = null } = {}) {
    const parsed = parseCommand(line);
    if (parsed.error) return { lines: [err(parsed.error)] };
    const [name, ...a] = parsed.words;
    if (!name) return { lines: [] };
    const usage = u => ({ lines: [err(`usage: ${u}`)] });
    const need = ref => resolveNode(doc, ref);
    const missing = ref => ({ lines: [err(`no element is named or numbered "${String(ref).slice(0, 60)}"`)] });
    try {
        switch (name) {
            case 'help': return { lines: HELP.map(([u, d]) => info(`${u}  ${d}`)) };
            case 'script': return { script: true, lines: [info('Script box shown or hidden: Run script runs its steps on the preview')] };
            case 'undo': case 'redo': return { history: name, lines: [] };
            case 'problems': {
                const list = validateDoc(doc, registry);
                return { lines: list.length ? list.slice(0, MAX_OUT).map(p => (p.severity === 'error' ? err : info)(`${p.severity}: ${p.message}`)) : [ok('no problems: the page is valid')] };
            }
            case 'select': {
                if (a.length !== 1) return usage('select <name|id>');
                const n = need(a[0]);
                return n ? { select: n.id, lines: [ok(`selected ${nodeLabel(n)} (${n.id})`)] } : missing(a[0]);
            }
            case 'insert': {
                const into = a.indexOf('into');
                if (!a.length || (into !== -1 && (into !== 1 || a.length !== 3))) return usage('insert <tag> [into <name|id>]');
                const tag = a[0], entry = registry.entry(tag);
                if (!entry) return { lines: [err(`<${tag.slice(0, 60)}> is not an element the builder knows`)] };
                const seed = seedSpec(tag, entry.meta);
                if (into === -1 && needsReplace(doc, registry, tag)) { const r = replaceRoot(doc, seed, registry); return { doc: r.doc, id: r.id, select: r.id, lines: [ok(`replaced the page with <${tag}> (${r.id})`)] }; }
                const where = into === -1 ? insertionCandidates(doc, selected, registry) : (n => (n ? [{ parent: n.id, slot: '', index: undefined, where: `into ${a[2]}` }] : null))(need(a[2]));
                if (!where) return missing(a[2]);
                let last = null;
                for (const c of where) {
                    try { const r = insertNode(doc, { parent: c.parent, slot: c.slot, index: c.index, node: seed }, registry); return { doc: r.doc, id: r.id, select: r.id, lines: [ok(`added <${tag}> ${c.where} (${r.id})`)] }; } catch (e) { if (!(e instanceof ModelError)) throw e; last = e; }
                }
                return { lines: [err(`<${tag}> cannot go there: ${last?.message ?? 'no place found'}`)] };
            }
            case 'remove': {
                if (a.length !== 1) return usage('remove <name|id>');
                const n = need(a[0]);
                if (!n) return missing(a[0]);
                return { doc: removeNode(doc, { id: n.id }).doc, select: null, lines: [ok(`removed ${nodeLabel(n)} (${n.id})`)] };
            }
            case 'move': {
                if (a.length !== 3 || a[1] !== 'into') return usage('move <name|id> into <name|id>');
                const [n, to] = [need(a[0]), need(a[2])];
                if (!n) return missing(a[0]);
                if (!to) return missing(a[2]);
                return { doc: moveNode(doc, { id: n.id, parent: to.id, slot: '' }, registry).doc, lines: [ok(`moved ${n.id} into ${to.id}`)] };
            }
            case 'set': {
                if (a.length < 3) return usage('set <name|id> <prop> <value>');
                const n = need(a[0]);
                if (!n) return missing(a[0]);
                const value = a.slice(2).join(' ');
                const r = a[1] === 'text' ? setText(doc, { id: n.id, text: value }) : a[1] === 'name' ? setBindings(doc, { id: n.id, name: value === '-' ? null : value }, registry) : setProp(doc, { id: n.id, name: a[1], value: literal(value) }, registry);
                return { doc: r.doc, lines: [ok(`${n.id} ${a[1]} = ${value}`)] };
            }
            case 'bind': {
                if (a.length < 3) return usage('bind <name|id> <event> <verb> ...');
                const n = need(a[0]);
                if (!n) return missing(a[0]);
                const act = action(a[2], a.slice(3));
                if (typeof act === 'string') return { lines: [err(act)] };
                const r = setBindings(doc, { id: n.id, on: { ...(n.on ?? {}), [a[1]]: [...(n.on?.[a[1]] ?? []), act] } }, registry);
                return { doc: r.doc, lines: [ok(`${n.id} on ${a[1]}: ${a[2]}`)] };
            }
            case 'style': {
                if (a.length !== 3) return usage('style <name|id> <hook> <token>');
                const n = need(a[0]);
                if (!n) return missing(a[0]);
                const hook = a[1].startsWith('--') ? a[1] : `--${a[1]}`, next = { ...(n.style ?? {}) };
                if (a[2] === '-') delete next[hook]; else next[hook] = tokenValue(a[2]);
                return { doc: setStyle(doc, { id: n.id, style: next }, registry).doc, lines: [ok(`${n.id} ${hook}: ${next[hook] ?? '(default)'}`)] };
            }
            case 'export': {
                if (!['html', 'css', 'bindings'].includes(a[0]) || a.length !== 1) return usage('export html|css|bindings');
                const file = { html: 'page.html', css: 'page.css', bindings: 'page.bindings.json' }[a[0]];
                const text = bundleOf(doc).files[file];
                return { lines: text ? fileLines(file, text) : [info(`${file}: the page has none`)] };
            }
            default: return { lines: [err(`unknown command "${name.slice(0, 40)}"; try help`)] };
        }
    } catch (e) {
        if (e instanceof ModelError) return { lines: [err(`refused: ${e.message}`)] };
        throw e;
    }
}

/** Completions for the last word of `line`: [{ value, label }]; the command names, then what each command takes in that position. */
export function complete(line, { doc, registry, selected = null } = {}) {
    const trailing = /\s$/.test(line);
    const words = (parseCommand(line).words ?? []);
    const prefix = trailing ? '' : words.pop() ?? '';
    const pos = words.length, cmd = words[0];
    const nodes = () => flatten(doc).flatMap(n => (n.name ? [n.name, n.id] : [n.id]));
    let pool = [];
    if (pos === 0) pool = COMMANDS;
    else if (cmd === 'insert' && pos === 1) pool = registry.tags();
    else if (cmd === 'insert' && pos === 2) pool = ['into'];
    else if (cmd === 'insert' && pos === 3) pool = nodes();
    else if (cmd === 'export' && pos === 1) pool = ['html', 'css', 'bindings'];
    else if (['select', 'remove', 'set', 'bind', 'style', 'move'].includes(cmd) && pos === 1) pool = nodes();
    else if (cmd === 'move' && pos === 2) pool = ['into'];
    else if (cmd === 'move' && pos === 3) pool = nodes();
    else if (cmd === 'set' && pos === 2) { const n = resolveNode(doc, words[1]); pool = n ? ['text', 'name', ...(registry.entry(n.tag)?.props.keys() ?? [])] : []; }
    else if (cmd === 'bind' && pos === 2) { const n = resolveNode(doc, words[1]); pool = n ? [...(registry.entry(n.tag)?.meta?.events?.map(e => e.name) ?? []), ...NATIVE_EVENTS] : []; }
    else if (cmd === 'bind' && pos === 3) pool = VERBS;
    else if (cmd === 'style' && pos === 2) { const n = resolveNode(doc, words[1]); pool = (registry.entry(n?.tag)?.meta?.cssProperties ?? []).map(p => p.name ?? p); }
    return [...new Set(pool)].filter(v => String(v).startsWith(prefix)).sort().map(value => ({ value, label: value }));
}
