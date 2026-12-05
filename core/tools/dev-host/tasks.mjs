// The allow-listed task runner (#1997 step 12). The host app supplies a registry: name -> { argv: [exe, ...fixed args], cwd?, args? }.
// A task is started with spawn(argv[0], rest, { shell: false }): no shell, and client text is never part of a command line except as the value of an
// argument the registry declares, validated against the declared `pattern` (a RegExp) or `oneOf` list, and never starting with "-".
import { spawn } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';

const NAME = /^[a-z][a-z0-9-]{0,31}$/;
const DEFAULT_ARG = /^[A-Za-z0-9._/-]{1,64}$/;

export function checkRegistry(reg) {
    const out = new Map();
    for (const [name, def] of Object.entries(reg || {})) {
        if (!NAME.test(name)) throw new Error(`task name "${name}" must match ${NAME}`);
        if (!Array.isArray(def.argv) || !def.argv.length || def.argv.some(a => typeof a !== 'string')) throw new Error(`task "${name}": argv must be a non-empty array of strings`);
        const args = {};
        for (const [k, spec] of Object.entries(def.args || {})) {
            if (!NAME.test(k) || !spec || (!spec.oneOf && !spec.pattern)) throw new Error(`task "${name}": argument "${k}" needs a pattern or a oneOf list`);
            args[k] = { ...spec, pattern: typeof spec.pattern === 'string' ? new RegExp(`^(?:${spec.pattern})$`) : spec.pattern }; // a JSON registry gives the pattern as a string: it must match the whole value
        }
        out.set(name, { ...def, args });
    }
    return out;
}

// Returns { argv } or { error } for a client's `args` object ({ declaredName: "value" }).
export function buildArgv(def, args) {
    const given = args === undefined ? {} : args;
    if (!given || typeof given !== 'object' || Array.isArray(given)) return { error: 'args must be an object' };
    const declared = def.args || {};
    const argv = [...def.argv];
    for (const key of Object.keys(given)) {
        const spec = declared[key];
        if (!Object.hasOwn(declared, key) || !spec) return { error: `argument "${key}" is not declared` };
        const v = given[key];
        const ok = typeof v === 'string' && !v.startsWith('-') && (spec.oneOf ? spec.oneOf.includes(v) : (spec.pattern || DEFAULT_ARG).test(v));
        if (!ok) return { error: `argument "${key}" is not valid` };
        argv.push(...(spec.flag ? [spec.flag, v] : [v]));
    }
    return { argv };
}

// Written as strings so the file holds no raw control or bidi characters: CSI and OSC sequences, then C0 (but not \n and \t), DEL, C1 and the bidi overrides.
const ESCAPES = new RegExp('\\u001b(?:\\[[0-?]*[ -/]*[@-~]|\\][^\\u0007\\u001b]*(?:\\u0007|\\u001b\\\\)?|[@-Z\\\\-_])', 'g');
const CONTROLS = new RegExp('[\\u0000-\\u0008\\u000b-\\u001f\\u007f-\\u009f\\u202a-\\u202e\\u2066-\\u2069]', 'g');
// Control bytes, escape sequences and bidi overrides out; newline and tab stay. The client renders the result with textContent.
export function neutralise(s) {
    return s.replace(/\r\n?/g, '\n').replace(ESCAPES, '').replace(CONTROLS, '');
}

// Starts a task; send(frame) gets { type: 'out', data } frames (each at most chunk characters, at most cap characters in all) and a last { type: 'exit' }.
export function runTask(def, argv, { cap, chunk, send }) {
    const child = spawn(argv[0], argv.slice(1), { shell: false, cwd: def.cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let sent = 0, truncated = false, done = false;
    const emit = text => {
        const clean = neutralise(text);
        for (let i = 0; i < clean.length && !truncated; i += chunk) {
            const piece = clean.slice(i, i + chunk).slice(0, cap - sent);
            sent += piece.length;
            if (piece) send({ type: 'out', data: piece });
            if (sent >= cap) { truncated = true; child.kill(); }
        }
    };
    for (const stream of [child.stdout, child.stderr]) {
        const dec = new StringDecoder('utf8');
        stream.on('data', b => emit(dec.write(b)));
        stream.on('end', () => emit(dec.end()));
    }
    const finish = (code, reason) => { if (!done) { done = true; send({ type: 'exit', code, reason, truncated }); } };
    child.on('error', e => finish(null, e.code || 'spawn-failed'));
    child.on('close', code => finish(code, ''));
    return { cancel: () => child.kill() };
}
