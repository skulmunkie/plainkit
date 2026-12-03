// Generates the Pk* Blazor wrappers: one Razor component per SDK element, from core/dist/elements/api.json (props, slots, events and their typed
// details) plus the hand-kept mapping in blazor/mappings/<name>.json (the C# names, types, enums and two-way bindings). Node only, no dependencies.
//
//   node scripts/generate-blazor.mjs           write blazor/src/PlainKit.Blazor/Generated/ (and wwwroot/PlainKit.Blazor.lib.module.js)
//   node scripts/generate-blazor.mjs --check   change nothing; exit 1 when the generated files are out of date (CI)
//   node scripts/generate-blazor.mjs --list    print what is generated, skipped and still to do
//
// Run `node core/tools/build.mjs` first: this reads core/dist. Every generated file is CRLF (.gitattributes). Never edit them by hand: change the
// mapping (or the SDK) and run this again.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPackages, claims } from './packages.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const paths = {
    api: path.join(root, 'core', 'dist', 'elements', 'api.json'),
    mappings: path.join(root, 'blazor', 'mappings'),
    package: path.join(root, 'blazor', 'src', 'PlainKit.Blazor'),
    generated: path.join(root, 'blazor', 'src', 'PlainKit.Blazor', 'Generated'),
    components: path.join(root, 'blazor', 'src', 'PlainKit.Blazor', 'Components'),
    module: path.join(root, 'blazor', 'src', 'PlainKit.Blazor', 'wwwroot', 'PlainKit.Blazor.lib.module.js'),
    schema: path.join(root, 'core', 'js', 'app', 'manifest.schema.json'),
    icons: path.join(root, 'core', 'icons', 'icons.json'),
};
const GENERATOR = 'scripts/generate-blazor.mjs';

// ---------------------------------------------------------------- names

const upper = s => s[0].toUpperCase() + s.slice(1);
/** "datetime-local" -> "DatetimeLocal", "top-end" -> "TopEnd". */
export const pascal = s => String(s).split(/[^A-Za-z0-9]+/).filter(Boolean).map(upper).join('');
/** pk-toast-stack -> PkToastStack (the rule blazor-mappings.test.mjs enforces). */
export const pkName = tag => 'Pk' + pascal(tag.replace(/^pk-/, ''));
export const kebab = n => n.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
const memberName = v => { const p = pascal(v) || 'None'; return /^[0-9]/.test(p) ? 'V' + p : p; };
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\s+/g, ' ').trim();
const lit = s => JSON.stringify(String(s));
/** pk-value-change -> PkValueChangeEventArgs */
export const argsName = eventName => 'Pk' + pascal(eventName.replace(/^pk-/, '')) + 'EventArgs';

// ---------------------------------------------------------------- types

const NUMERIC = new Set(['int', 'long', 'double', 'float', 'decimal']);
const SIMPLE = new Set(['string', 'bool', 'DateOnly', 'object', ...NUMERIC]);
const COLLECTION = /^(IReadOnlyList|IReadOnlyCollection|IReadOnlyDictionary|IEnumerable|List|IDictionary|Dictionary|HashSet)</;
const stripNull = t => t.replace(/\?$/, '');

/**
 * True for a collection or array whose element types are all simple, so it can be sent to the element as a JSON attribute. `known` are the public
 * types PlainKit.Blazor declares (records such as PkChartData): with them a collection of them, or one of them on its own, is a JSON value too.
 */
export function isJsonType(t, known = new Set()) {
    const base = stripNull(t);
    if (!(COLLECTION.test(base) || /\[\]$/.test(base) || known.has(base))) return false;
    const ids = base.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
    return ids.every(i => SIMPLE.has(i) || known.has(i) || COLLECTION.test(i + '<') || i === 'IDictionary');
}

/** The public types (record, class, struct, enum) declared in the .cs files directly in `dir` (and in its DevTools/ folder): what a mapping type may name for a JSON parameter. */
export function knownTypes(dir) {
    const found = new Set();
    const files = fs.readdirSync(dir).filter(x => x.endsWith('.cs')).map(x => path.join(dir, x));
    // DevTools/ holds public data types too (PkGallerySection), in the same namespace.
    const dev = path.join(dir, 'DevTools');
    if (fs.existsSync(dev)) files.push(...fs.readdirSync(dev).filter(x => x.endsWith('.cs')).map(x => path.join(dev, x)));
    for (const f of files)
        for (const m of fs.readFileSync(f, 'utf8').matchAll(/^public\s+(?:(?:sealed|static|abstract|readonly|partial)\s+)*(?:record\s+struct|record|class|struct|enum)\s+(\w+)/gm)) found.add(m[1]);
    return found;
}

/** The C# type of one detail field, from the API's description of it ("string", "bool" or "boolean", "number", "string[]", ...). */
export function fieldType(t) {
    const s = String(t).trim();
    if (s === 'string') return 'string?';
    if (s === 'bool' || s === 'boolean') return 'bool?';
    if (s === 'number') return 'double?';
    if (s === 'string[]' || s === 'IReadOnlyList<string>') return 'string[]?';
    if (s === 'IDictionary<string, string>') return 'Dictionary<string, string>?';
    if (s === 'File[]') return 'PkFileInfo[]?';
    return 'JsonElement?';
}

/** The fields of an event's detail: detailProps, else an object detail, else a string like "{ a: string, b }". Null detail and native events have none. */
export function detailFields(ev) {
    if (ev.detailProps && typeof ev.detailProps === 'object') return Object.entries(ev.detailProps);
    if (ev.detail && typeof ev.detail === 'object') return Object.entries(ev.detail);
    if (typeof ev.detail === 'string' && /^\{.*\}$/.test(ev.detail.trim())) {
        // Split on top-level commas only (a type can hold one: "{ file: File, reason: string }[]").
        const inner = ev.detail.trim().slice(1, -1); const parts = []; let depth = 0, cur = '';
        for (const c of inner) { if ('{[<('.includes(c)) depth++; if ('}]>)'.includes(c)) depth--; if (c === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += c; }
        if (cur.trim()) parts.push(cur);
        return parts.map(p => { const i = p.indexOf(':'); return i < 0 ? [p.trim(), 'object'] : [p.slice(0, i).trim(), p.slice(i + 1).trim()]; }).filter(([n]) => n);
    }
    return [];
}
const isNative = ev => typeof ev.detail === 'string' && ev.detail.startsWith('native ');

/** A converter from an event-args field (its C# type) to the type of the parameter it drives, or null when there is none. */
export function convert(expr, from, to) {
    const t = to.trim();
    if (t === 'string' || t === 'string?') return from === 'string?' ? expr : `${expr}?.ToString()`;
    if (t === 'bool') return from === 'bool?' ? `${expr} == true` : null;
    if (from === 'double?') {
        if (t === 'double') return `${expr} ?? 0`;
        if (t === 'double?') return expr;
        if (t === 'int' || t === 'long') return `(${t})(${expr} ?? 0)`;
        if (t === 'int?' || t === 'long?') return `(${t})${expr}`;
        if (t === 'decimal') return `(decimal)(${expr} ?? 0)`;
        if (t === 'decimal?') return `(decimal?)${expr}`;
        if (t === 'float') return `(float)(${expr} ?? 0)`;
        if (t === 'float?') return `(float?)${expr}`;
    }
    // a string-array field (the keys of a multiple selection) drives a typed list; no keys is an empty list
    if (/^string\[\]\??$/.test(from) && t === 'IReadOnlyList<string>?') return `${expr} ?? []`;
    if (from === 'string?' && (t === 'DateOnly?')) return `PkAttr.ParseDate(${expr})`;
    return null;
}

// ---------------------------------------------------------------- modelling one element

const inferMap = p => p.map ?? (p.prop !== undefined ? 'prop' : p.slot !== undefined ? 'slot' : p.event !== undefined ? 'event' : p.callback !== undefined ? 'callback' : p.cssProperty !== undefined ? 'cssProperty' : p.property !== undefined ? 'property' : p.text !== undefined ? 'text' : 'wrapper');

function enumFrom(name, pairs, owner) { return { name, members: pairs.map(([n, v]) => ({ name: n, value: v })), owners: [owner] }; }

/** The model of one element event (a name, the Blazor attribute, the args type and its fields); native events (click) are marked. */
export function eventModel(api) {
    const name = api.name;
    if (isNative(api)) {
        const args = api.detail === 'native MouseEvent' ? 'MouseEventArgs' : (name === 'input' || name === 'change') ? 'ChangeEventArgs' : 'EventArgs'; // Blazor's oninput/onchange carry the target's value (ChangeEventArgs)
        return { name, attr: 'on' + name.replace(/-/g, ''), native: true, args, fields: [], cancelable: api.cancelable === true, description: api.description };
    }
    const fields = detailFields(api).map(([n, t]) => ({ key: n, cs: fieldType(t), prop: memberName(n), type: t }));
    return { name, attr: 'on' + name, native: false, args: fields.length ? argsName(name) : 'EventArgs', fields, cancelable: api.cancelable === true, description: api.description };
}

/** Record an event's name and args type in the shared registry (the [EventHandler] classes and the browser-side registration come from it). */
export function noteEventInto(reg, ev, owner) {
    if (ev.native) return;
    reg.eventNames.add(ev.name);
    if (!ev.fields.length) return;
    const cur = reg.events.get(ev.args) ?? { name: ev.name, args: ev.args, fields: new Map(), owners: [] };
    for (const f of ev.fields) {
        const have = cur.fields.get(f.prop);
        if (have && have.cs !== f.cs) throw new Error(`${ev.name}: field "${f.key}" is ${have.cs} on one element and ${f.cs} on ${owner}; the shared ${ev.args} cannot hold both`);
        if (!have) cur.fields.set(f.prop, { ...f, description: null });
    }
    if (!cur.owners.includes(owner)) cur.owners.push(owner);
    reg.events.set(ev.args, cur);
}

/**
 * Model one element: the parameters, the attributes, the slots, the event handlers. Pure: the shared enum and event-args registries are
 * passed in and filled. Returns { component, tag, params[], attrs[], slots[], handlers[], todo[], notGenerated[] }.
 */
export function modelElement(el, mapping, reg) {
    const comp = mapping.component;
    const out = { component: comp, tag: el.tag, summary: el.summary, params: [], attrs: [], children: [], handlers: new Map(), callbacks: [], properties: [], methods: [], modifiers: [], configKeys: [], typeparam: mapping.typeparam, inherits: mapping.inherits, location: mapping.location ?? null, listenedNative: mapping.listenedNative === true, todo: [], notGenerated: [], usesClass: false, usesAttributes: false };
    const names = new Set(mapping.params.map(p => p.name));
    const declared = new Set();
    const propParam = {}; // C# name -> resolved prop param (for Changed pairing)
    const todo = (param, reason) => out.todo.push({ component: comp, param, reason });
    const skip = (param, reason) => out.notGenerated.push({ component: comp, param, reason });
    const handler = ev => { if (!out.handlers.has(ev.attr)) out.handlers.set(ev.attr, { ...ev, updates: [], callbacks: [] }); return out.handlers.get(ev.attr); };
    const declare = d => { if (declared.has(d.name)) return false; declared.add(d.name); out.params.push(d); return true; };

    const eventInfo = name => {
        const api = el.events.find(e => e.name === name);
        return api ? eventModel(api) : null;
    };
    const noteEvent = (ev, owner) => noteEventInto(reg, ev, owner);

    // The enum a parameter uses: the mapping's named enum (values from `enum`), or the API prop's values under the mapping's type name.
    const enumType = (typeName, pairs, owner) => {
        const have = reg.enums.get(typeName);
        const next = enumFrom(typeName, pairs, owner);
        if (have) {
            const same = JSON.stringify(have.members) === JSON.stringify(next.members);
            if (!same) throw new Error(`enum ${typeName} is declared with different values by ${have.owners.join(', ')} and ${owner}`);
            if (!have.owners.includes(owner)) have.owners.push(owner);
        } else reg.enums.set(typeName, next);
        return typeName;
    };

    // ---- 1. resolve every parameter's kind and type
    const resolved = [];
    for (const p of mapping.params) {
        const map = inferMap(p);
        const r = { p, map, name: p.name };
        if (map === 'prop' && !p.inherited) resolved.push(resolveProp(el, p, r, comp, enumType, todo, reg.types)); else resolved.push(r);
    }
    for (const r of resolved) if (r.map === 'prop' && r.cs) propParam[r.name] = r;

    // ---- 2. emit
    for (const r of resolved) {
        const { p, map } = r;
        // `inherited`: the parameter is declared by the component's own base class (`inherits`); the generated markup only binds it (an attribute from prop, a slot child from slot).
        if (p.inherited) {
            skip(p.name, `declared by the base class ${mapping.inherits}`);
            if (p.prop !== undefined) out.attrs.push({ attr: kebab(p.prop), expr: p.attrExpr ?? `@${p.name}` });
            else if (p.slot !== undefined) out.children.push({ slot: p.slot, name: p.name, tag: p.slotTag, plain: p.slotPlain, when: p.when });
            continue;
        }
        if (map === 'prop') {
            if (!r.cs) { skip(p.name, r.reason); continue; }
            const api = r.api;
            declare({ name: p.name, kind: 'param', cs: r.cs, init: r.init, doc: p.doc ?? api.description, note: p.note });
            out.attrs.push({ attr: kebab(p.prop), expr: r.expr, boolean: r.attr === 'bool' });
            if (r.todo) todo(p.name, r.todo);
            // `slotted`: the value is also a light-DOM child of its own, { tag, slot, attrs } (an attribute value starting with @ is a Razor expression, else a literal):
            // a title that is both the element's heading attribute and a real <pk-heading slot="title"> a router can focus (FocusOnNavigate cannot reach into a shadow tree, #773).
            if (p.slotted) out.children.push({ slotted: p.slotted, name: p.name });
            // `bind` is one event or a list of them (PkCommandPalette.Open follows pk-open and pk-close).
            for (const b of [p.bind].flat().filter(Boolean)) addBind(r, { event: b.event, literal: typeof b.value !== 'string' && b.field === undefined ? b.value : undefined, path: typeof b.value === 'string' ? b.value.replace(/^detail\./, '') : b.field, json: b.json === true });
        } else if (map === 'slot' || map === 'text') {
            const slot = map === 'text' ? '' : p.slot;
            if (/[<>]/.test(slot)) { skip(p.name, `dynamic slot name "${slot}": the wrapper has to render one slot per item, which needs a hand-written component`); continue; }
            const t = (p.type ?? 'RenderFragment?').trim();
            if (/^RenderFragment<.*>\??$/.test(t)) { skip(p.name, `${t} is a templated fragment; needs a hand-written component`); continue; }
            const text = t === 'string' || t === 'string?';
            const api = el.slots.find(s => s.name === slot);
            declare({ name: p.name, kind: 'param', cs: text ? 'string?' : 'RenderFragment?', doc: p.doc ?? api?.description ?? (slot === '' ? 'The content.' : `The ${slot} slot.`), note: p.note });
            out.children.push({ slot, name: p.name, text, unless: p.unless, tag: p.slotTag, plain: p.slotPlain, when: p.when }); // slotTag: the wrapper element when it is not a span (the empty slot's div) // unless: another (list) parameter that, once it has items, replaces this slot (a custom trail only when no Crumbs)
        } else if (map === 'event') {
            const ev = eventInfo(p.event);
            if (!ev) { skip(p.name, `the element has no event ${p.event}`); continue; }
            noteEvent(ev, comp);
            // `custom`: the typed callback is raised by the component's own generated handler (`tableModel`); the mapping states its type and doc.
            if (p.custom) { if (!p.type || !p.doc) { skip(p.name, 'a custom event needs type and doc in the mapping'); continue; } declare({ name: p.name, kind: 'param', cs: p.type, doc: p.doc, note: p.note }); continue; }
            const m =/^EventCallback<(.+)>$/.exec((p.type ?? '').trim());
            const inner = m ? m[1].trim() : null;
            const baseName = p.name.endsWith('Changed') ? p.name.slice(0, -'Changed'.length) : null;
            const base = baseName && propParam[baseName];
            let cs, call;
            if (base && !ev.native) {
                const src = pickField(ev, mapping.model && base.p.prop === mapping.model.prop ? mapping.model.key : null);
                const conv = src && convert(`e.${src.prop}`, src.cs, base.cs);
                if (!conv) { skip(p.name, `cannot turn the ${p.event} detail into ${base.cs}`); continue; }
                declare({ name: p.name, kind: 'param', cs: `EventCallback<${base.cs}>`, doc: `Raised with the new value of ${baseName} (two-way: ${baseName} follows it).`, note: p.note });
                addBind(base, { event: p.event, conv }, p.name, true);
                continue;
            }
            if (p.plain === true && !ev.native) { cs = 'EventCallback'; call = 'none'; } // `plain`: the callback takes no argument (OnAdd) though the event carries a detail
            else if (ev.native) { cs = `EventCallback<${ev.args === 'MouseEventArgs' || p.type?.includes('MouseEventArgs') ? 'MouseEventArgs' : ev.args === 'ChangeEventArgs' ? 'ChangeEventArgs' : 'EventArgs'}>`; call = 'args'; }
            else if (inner && !/EventArgs$/.test(inner) && (SIMPLE.has(stripNull(inner)))) {
                const src = pickField(ev, null);
                const conv = src && convert(`e.${src.prop}`, src.cs, inner);
                if (!conv) { skip(p.name, `cannot turn the ${p.event} detail into ${inner}`); continue; }
                cs = `EventCallback<${inner}>`; call = `value:${conv}`;
            } else if (!ev.fields.length) { cs = 'EventCallback'; call = 'none'; }
            else { cs = `EventCallback<${ev.args}>`; call = 'args'; }
            if (declare({ name: p.name, kind: 'param', cs, doc: ev.description, note: p.note, cancelable: ev.cancelable })) { const hh = handler(ev); hh.callbacks.push({ name: p.name, call }); if (p.stopPropagation) hh.stop = true; if (p.listened) hh.listened = p.listened; if (p.before) (hh.before ??= []).push(p.before); }
            // `shows`: a boolean prop of the element that is on exactly when the host listens (OnCancel set shows the Cancel button: cancellable).
            if (p.shows) out.attrs.push({ attr: kebab(p.shows), expr: `@${p.name}.HasDelegate`, boolean: true });
        } else if (map === 'callback') {
            // A callback property of the element (set from script, not an attribute): the component hands it a .NET reference (PkCallbackSlot) that calls the delegate parameter.
            // callback: the element property; type: the delegate; arg: what JavaScript passes (deserialised); args: the delegate's arguments, from a (default a); result: false for a Task with
            // no result; argNames: the element passes several arguments, handed over as one object keyed by these names (arg is then a Dictionary<string, JsonElement>); returns: a C# expression over r (the delegate's result) for what JavaScript gets back; refresh: ask the element to redraw once the callback is set; abort: the element's abort
            // signal as a CancellationToken, passed last (the call is cancelled when the element aborts it, and on dispose); userFacing: the name of a Func<Exception, bool>? parameter that decides which exception messages reach the browser besides IPkUserFacingException (#1599).
            if (!p.type || !p.arg || !p.doc) { skip(p.name, 'a callback needs type, arg and doc in the mapping'); continue; }
            declare({ name: p.name, kind: 'param', cs: p.type, doc: p.doc, note: p.note });
            // `updates`: a string prop parameter that follows the callback's argument once the delegate succeeds: it becomes the argument as JSON and its Changed callback is raised (@bind-Values).
            if (p.updates) {
                const tgt = propParam[p.updates];
                if (!tgt || !(/^string\??$/.test(tgt.cs.trim()) || (tgt.p?.jsonText && tgt.cs.trim() === 'object?'))) { skip(p.name, `updates ${p.updates} must name a string prop parameter`); continue; }
                const changed = `${p.updates}Changed`;
                if (!names.has(changed)) declare({ name: changed, kind: 'param', cs: tgt.p?.jsonText ? 'EventCallback<string?>' : `EventCallback<${tgt.cs}>`, doc: `Raised when ${p.updates} changes (two-way binding: <c>@bind-${p.updates}</c>).` });
            }
            out.callbacks.push({ updates: p.updates, name: p.name, prop: p.callback, arg: p.arg, args: p.args ?? 'a', result: p.result !== false, returns: p.returns, refresh: p.refresh === true, abort: p.abort === 'args' ? 'args' : p.abort === true, names: p.argNames, userFacing: p.userFacing });
        } else if (map === 'property') {
            // A property of the element that has no attribute (items, segments): the typed value is serialised (camelCase JSON) and set as el[property] through the bridge after each
            // render in which it changed (PkAttr.Json), the way a JSON attribute re-syncs. property: the element property; type: a collection or record of simple types or of types
            // PlainKit.Blazor declares; doc: the parameter's summary.
            if (!p.type || !p.doc) { skip(p.name, 'a property needs type and doc in the mapping'); continue; }
            declare({ name: p.name, kind: 'param', cs: stripNull(p.type) + '?', doc: p.doc, note: p.note });
            out.properties.push({ name: p.name, prop: p.property });
        } else if (map === 'ref') {
            // A property that holds an element (selected, dropTarget, chipFor, listbox, controls): the parameter is the element's id (a string; space-separated ids give an array), resolved
            // in the element's own root by the bridge (setRef) after each render in which it changed. property: the element property; doc: the parameter's summary.
            if (!p.doc) { skip(p.name, 'a ref needs a doc in the mapping'); continue; }
            declare({ name: p.name, kind: 'param', cs: 'string?', doc: p.doc, note: p.note });
            out.properties.push({ name: p.name, prop: p.property, ref: true });
        } else if (map === 'cssProperty') {
            skip(p.name, `sets the ${p.cssProperty} custom property; an inline style is blocked by the CSP, so it needs a CSSOM helper`);
        } else if (map === 'slotMap') {
            // A dictionary of templates by name: each fills the element's `<prefix><key>` slot (the record page's field-<name> value slots, #1000).
            if (!p.slotPrefix || !p.type || !p.doc) { skip(p.name, 'a slotMap needs slotPrefix, type and doc in the mapping'); continue; }
            declare({ name: p.name, kind: 'param', cs: p.type, doc: p.doc });
            (out.slotMaps ??= []).push({ name: p.name, prefix: p.slotPrefix });
        } else if (map === 'columns') {
            // Typed columns of the element (a PkTableColumn<TItem> list): the parameter is turned into the element's columns JSON attribute (ToColumn of each column).
            if (!p.prop || !p.doc) { skip(p.name, 'a columns parameter needs prop and doc in the mapping'); continue; }
            declare({ name: p.name, kind: 'param', cs: 'IReadOnlyList<PkTableColumn<TItem>>', init: '[]', required: p.required === true, doc: p.doc, note: p.note });
            out.attrs.push({ attr: kebab(p.prop), expr: `@PkAttr.Json(${p.name}.Select(c => c.ToColumn()))` });
        } else if (map === 'fieldGroup') {
            // `fieldGroupModel` (the typed field group, #1473): role fields (the PkFieldSpec<TItem> list, sent as the element's fields), model (the bound record, sent as its values), changed (raised after a commit).
            if (!p.doc) { skip(p.name, 'a fieldGroup parameter needs a doc in the mapping'); continue; }
            if (p.role === 'fields') { declare({ name: p.name, kind: 'param', cs: 'IReadOnlyList<PkFieldSpec<TItem>>', init: '[]', required: true, doc: p.doc }); out.attrs.push({ attr: 'fields', expr: '@PkAttr.Json(Defs())' }); }
            else if (p.role === 'model') { declare({ name: p.name, kind: 'param', cs: 'TItem', init: 'default!', required: true, doc: p.doc }); out.attrs.push({ attr: 'values', expr: '@Values()' }); }
            else declare({ name: p.name, kind: 'param', cs: 'EventCallback', doc: p.doc });
        } else if (map === 'param') {
            // A plain parameter the generated code reads (type, doc, optional init and required): no attribute of its own.
            if (!p.type || !p.doc) { skip(p.name, 'a param needs type and doc in the mapping'); continue; }
            declare({ name: p.name, kind: 'param', cs: p.type, init: p.csDefault, required: p.required === true, doc: p.doc, note: p.note });
            // `modifier` (#1770): a bool parameter bound to Blazor's @on<event>:stopPropagation or :preventDefault directive on the element (`modifier` names it, `of` the event).
            if (p.modifier) { if (!['stopPropagation', 'preventDefault'].includes(p.modifier) || !p.of) throw new Error(`${comp}.${p.name}: modifier must be stopPropagation or preventDefault, with "of" naming the event`); out.modifiers.push({ name: p.name, event: p.of, modifier: p.modifier }); }
            // `configKey`: the parameter is also written into the config JSON under that key (an initial search, filter or page of a list page; needs a cells mapping with columns, which writes the config); `when` and `value` are C# expressions, by default 'is set' and the parameter itself.
            if (p.configKey) {
                out.configKeys.push({ name: p.name, key: p.configKey, when: p.when ?? `${p.name} is not null`, value: p.value ?? p.name, json: p.configJson === true });
            }
            if (p.prop !== undefined && p.attrExpr) out.attrs.push({ attr: kebab(p.prop), expr: p.attrExpr });
        } else if (map === 'dataTable') {
            // `dataTableModel` (the typed data table, #1473): the parameters the generated load, selection and row-click code reads, by role.
            const roles = { load: ['Func<PkListRequest, Task<PkListResult<TItem>>>', 'default!', true], rowClick: ['EventCallback<TItem>'], loadError: ['EventCallback<Exception>'], select: ['EventCallback<PkSelectEventArgs>'], selectedChanged: ['EventCallback<IReadOnlyList<string>?>'] };
            const role = roles[p.role];
            if (!role || !p.doc) { skip(p.name, 'a dataTable parameter needs a known role (' + Object.keys(roles).join(', ') + ') and a doc in the mapping'); continue; }
            declare({ name: p.name, kind: 'param', cs: role[0], init: role[1], required: role[2] === true, doc: p.doc });
            // Setting the row click callback makes the rows clickable.
            if (p.role === 'rowClick') out.attrs.push({ attr: 'clickable', expr: `@${p.name}.HasDelegate`, boolean: true });
        } else if (map === 'cells') {
            // Cells and IdOf of a `cells` mapping: plain parameters the generated code reads (see 2a); the generator renders the slots.
            declare({ name: p.name, kind: 'param', cs: p.type, doc: p.doc });
        } else if (map === 'wrapper') {
            if (p.name === 'ExtraClass') { declare({ name: 'ExtraClass', kind: 'param', cs: 'string?', doc: 'Extra CSS classes for the element.' }); out.usesClass = true; }
            else if (p.name === 'AdditionalAttributes') out.usesAttributes = true; // every component has it, from PkElementBase
            else skip(p.name, p.todo ? `${p.todo}` : `wrapper behaviour, not a property of the element (${p.note})`);
        }
    }

    // `staticAttrs`: attributes that are not parameters (a literal, a Razor expression starting with @, or true for a bare marker attribute such as data-pk-ranges).
    for (const [attr, v] of Object.entries(mapping.staticAttrs ?? {})) out.attrs.push(v === true ? { attr, bare: true } : { attr, expr: String(v) });

    // ---- 2a. `cells`: { load, doc }: typed per-column cell templates. Cells (column key -> template) and IdOf (the row key of an item) fill the element's
    // `cell-<id>-<key>` slots for the rows the `load` callback just returned.
    if (mapping.cells) {
        out.cells = { load: mapping.cells.load };
        // `columns: true`: the mapping's Columns parameter (map cells, PkTableColumn<TItem>) replaces config.columns, and each column's Cell template fills its cell slots.
        if (mapping.cells.columns) out.cells.columns = true;
        // `slotsOnly`: the Columns parameter is the element's own columns attribute (map columns) and IdOf names the rows; only the cell slots of the loaded rows are rendered (the lookup picker).
        if (mapping.cells.slotsOnly) out.cells.slotsOnly = true;
    }

    // ---- 2a'. `recordModel`: a typed record. The mapping's Fields (PkFieldSpec<TItem>) and Model (the new record) parameters (map cells) become config.fields and config.values
    // (PkFieldSpecs.RecordConfig), the load callback keeps the loaded item and answers its values, and the save callback receives the item with the saved values applied.
    if (mapping.recordModel) out.recordModel = true;
    // `fieldGroupModel`: the typed field group. The element's search and commit callbacks answer through the specs (Search by key, SetAsync), pk-field-change goes back to each spec's Set, and each spec's label action and editor are slotted.
    if (mapping.fieldGroupModel) out.fieldGroup = true;
    // `dataTableModel`: the typed data table. Load runs through a callback slot and fills the rows (and the cell and header slots of the typed columns), pk-select and pk-row-click go back to the typed callbacks.
    if (mapping.dataTableModel) out.dataTable = true;
    // `tableModel`: the typed table over rows the host holds (Items, Columns, IdOf): JSON attributes rebuilt only when they change, cell and detail templates per row, sort, filter, selection, expansion and edit handlers, and a raw mode (ChildContent).
    if (mapping.tableModel) out.table = true;

    // ---- 2b. `events`: a callback for each listed element event, named On<Event> ("pk-property-change" -> OnPropertyChange), typed from the meta's
    // detail (the shared PkXxxEventArgs; no detail is a plain EventCallback). "pk" lists every pk-* event of the element. An event that has an
    // `event` parameter already is left to it; a native event (click) is not generated, use the normal Blazor syntax (@onclick) for those.
    if (mapping.events) {
        const listed = mapping.events === 'pk' ? el.events.filter(e => e.name.startsWith('pk-')).map(e => e.name) : [mapping.events].flat();
        const covered = new Set(mapping.params.filter(p => inferMap(p) === 'event').map(p => p.event));
        for (const name of listed) {
            const ev = eventInfo(name);
            if (!ev) throw new Error(`${comp}: "events" lists ${name}, which the element does not have`);
            if (covered.has(name) || ev.native) continue;
            const pname = 'On' + pascal(name.replace(/^pk-/, ''));
            if (names.has(pname)) throw new Error(`${comp}: "events" would generate ${pname} for ${name}, but the mapping already has a parameter of that name`);
            noteEvent(ev, comp);
            const call = ev.fields.length ? 'args' : 'none';
            if (declare({ name: pname, kind: 'param', cs: ev.fields.length ? `EventCallback<${ev.args}>` : 'EventCallback', doc: ev.description, cancelable: ev.cancelable })) handler(ev).callbacks.push({ name: pname, call });
        }
    }

    // ---- 2c. `methods`: [{ name, method, args?: [{ name, type }], returns?, doc }] an awaitable C# method that calls the element's own method (ShowAsync -> show()) through PkElementBase.CallAsync.
    for (const x of mapping.methods ?? []) {
        const api = el.methods?.find(e => e.name.replace(/\(.*$/, '') === x.method);
        if (!api) throw new Error(`${comp}: "methods" lists ${x.method}, which the element does not have`);
        out.methods.push({ name: x.name, method: x.method, args: x.args ?? [], returns: x.returns, doc: x.doc ?? api.description });
    }

    // ---- 3. the model block: the param whose prop is model.prop is two-way through model.event
    if (mapping.model) {
        const r = resolved.find(x => x.map === 'prop' && x.p.prop === mapping.model.prop && x.cs);
        if (r) {
            const ev = eventInfo(mapping.model.event);
            if (ev) {
                noteEvent(ev, comp);
                const src = ev.fields.find(f => f.key === mapping.model.key);
                const conv = src && convert(`e.${src.prop}`, src.cs, r.cs);
                if (conv) addBind(r, { event: mapping.model.event, field: src, conv }, `${r.name}Changed`, false);
                else skip(`${r.name}Changed`, `the model event ${mapping.model.event} has no field "${mapping.model.key}" convertible to ${r.cs}`);
            }
        }
        // `model.field`: a form control. <Param>Expression names the bound field for an EditContext (the base class PkFormControlBase does the rest:
        // the field is marked modified when the control changes, and the element shows the field's validation state through `invalid`).
        if (r && mapping.model.field && [...out.handlers.values()].some(h => h.updates.some(u => u.param === r.name))) {
            declare({ name: `${r.name}Expression`, kind: 'param', cs: `Expression<Func<${r.cs}>>?`, doc: `The expression that names the bound field (<c>@bind-${r.name}</c> sets it); lets the control take part in an <c>EditForm</c>: validation state and modified tracking.` });
            out.field = { param: r.name, expr: `${r.name}Expression`, cs: r.cs };
            const inv = out.attrs.find(a => a.attr === 'invalid');
            if (inv) inv.expr = '@(IsInvalid || FieldInvalid)';
            const val = out.attrs.find(a => a.attr === 'valid');
            if (val) val.expr = '@(IsValid || FieldValid)';
        }
        // `model.valuesParam`: the typed list parameter (bound through its own event, as its prop's `bind`) names the EditContext field with <Name>Expression in place of ValueExpression.
        if (out.field && mapping.model.valuesParam) {
            const vp = mapping.model.valuesParam;
            declare({ name: `${vp}Expression`, kind: 'param', cs: `Expression<Func<${propParam[vp].cs}>>?`, doc: `The expression that names the bound list (<c>@bind-${vp}</c> sets it); it names the EditContext field in place of ValueExpression.` });
            out.field.values = `${vp}Expression`; out.field.valuesParam = vp;
        }
        // `model.multi`: the element has a `values` array prop and an event field `values` next to the comma-joined string model prop (core owns the
        // encoding, #850). Values / ValuesChanged (and ValuesExpression on a form control) are the typed form, sent as the element's JSON `values` attribute.
        // Values wins while it is set (the string attribute is then left off) and is written back only when the host bound ValuesChanged.
        if (r && mapping.model.multi) {
            const h = [...out.handlers.values()].find(x => x.name === mapping.model.event);
            if (!h || r.cs.replace('?', '') !== 'string') throw new Error(`${comp}: model.multi needs a string model prop driven by ${mapping.model.event}`);
            const vf = eventInfo(mapping.model.event).fields.find(f => f.key === 'values');
            if (!vf || !el.props.some(x => x.name === 'values')) throw new Error(`${comp}: model.multi needs a values prop and a values event field`);
            const list = 'IReadOnlyList<string>?';
            declare({ name: 'Values', kind: 'param', cs: list, doc: `${r.name} as a list (typed: no comma-joining or escaping in the host); when set it is used instead of ${r.name}.` });
            declare({ name: 'ValuesChanged', kind: 'param', cs: `EventCallback<${list}>`, doc: 'Raised when the list changes (two-way binding: <c>@bind-Values</c>).' });
            const a = out.attrs.find(x => x.attr === kebab(mapping.model.prop));
            if (a) { a.expr = `@(Values is null ? ${r.name} : null)`; out.attrs.push({ attr: 'values', expr: '@PkAttr.Json(Values)' }); }
            h.multi = { value: `e.${vf.prop}` };
            if (out.field) {
                declare({ name: 'ValuesExpression', kind: 'param', cs: `Expression<Func<${list}>>?`, doc: 'The expression that names the bound list (<c>@bind-Values</c> sets it); it names the EditContext field in place of ValueExpression.' });
                out.field.values = 'ValuesExpression';
            }
        }
    }
    return out;

    // bind: a param follows an event. `changedName`: the callback that reports it (declared here when the mapping did not list it).
    function addBind(r, b, changedName = `${r.name}Changed`, declaredAlready = false) {
        const ev = eventInfo(b.event);
        if (!ev) return;
        noteEvent(ev, comp);
        const h = handler(ev);
        let assign;
        if (b.literal !== undefined) assign = typeof b.literal === 'boolean' ? String(b.literal) : JSON.stringify(b.literal);
        else if (b.conv) assign = b.conv;
        else if (b.json) {
            // `json`: the event's object field is kept as its raw JSON text in a string parameter (PkPropertyGrid.Values), so @bind round-trips it.
            const src = ev.fields.find(f => f.key.toLowerCase() === String(b.path).toLowerCase());
            if (!src || src.cs !== 'JsonElement?' || !(/^string\??$/.test(r.cs.trim()) || (r.p.jsonText && r.cs.trim() === 'object?'))) { out.todo.push({ component: comp, param: r.name, reason: `cannot bind ${r.name} to ${b.event} (${b.path}) as JSON text` }); return; }
            assign = r.cs.trim() === 'string' ? `e.${src.prop}?.GetRawText() ?? ${JSON.stringify(r.p.default ?? '')}` : `e.${src.prop}?.GetRawText()`;
        }
        else if (reg.enums.has(r.cs.trim().replace(/\?$/, ''))) {
            // an enum parameter follows a string field of the event: the wire value is parsed back to the member (a value the enum does not list keeps the current one).
            const src = ev.fields.find(f => f.key.toLowerCase() === String(b.path).toLowerCase());
            if (!src || !/^string\??$/.test(src.cs)) { out.todo.push({ component: comp, param: r.name, reason: `cannot bind ${r.name} to ${b.event} (${b.path}) as ${r.cs}: the field is not a string` }); return; }
            const en = reg.enums.get(r.cs.trim().replace(/\?$/, ''));
            en.parse = true;
            assign = `e.${src.prop}.To${en.name}()${r.cs.trim().endsWith('?') ? '' : ` ?? ${r.name}`}`;
        }
        else {
            const src = ev.fields.find(f => f.key.toLowerCase() === String(b.path).toLowerCase());
            const conv = src && convert(`e.${src.prop}`, src.cs, r.cs);
            if (!conv) { out.todo.push({ component: comp, param: r.name, reason: `cannot bind ${r.name} to ${b.event} (${b.path}) as ${r.cs}` }); return; }
            assign = conv;
        }
        if (h.updates.some(u => u.param === r.name)) return;
        // a jsonText parameter is an object (JSON text or a typed value) but its two-way callback reports the raw JSON text
        h.updates.push({ param: r.name, assign, changed: changedName, arg: r.p.jsonText ? `${r.name} as string` : undefined });
        if (!declaredAlready && !declared.has(changedName)) {
            if (names.has(changedName)) { /* the mapping lists it as its own parameter; it is declared when that entry is reached */ }
            else declare({ name: changedName, kind: 'param', cs: r.p.jsonText ? 'EventCallback<string?>' : `EventCallback<${r.cs}>`, doc: `Raised when ${r.name} changes (two-way binding: <c>@bind-${r.name}</c>).` });
        }
    }
}

function pickField(ev, key) {
    if (key) { const f = ev.fields.find(x => x.key === key); if (f) return f; }
    if (ev.fields.length === 1) return ev.fields[0];
    return ev.fields.find(f => f.key === 'value') ?? null;
}

/** The C# type and the attribute expression of a prop parameter. */
function resolveProp(el, p, r, comp, enumType, todo, types = new Set()) {
    const api = el.props.find(x => x.name === p.prop);
    if (!api) return { ...r, reason: `the element has no prop ${p.prop}` };
    r.api = api;
    const t = p.type?.trim();
    const hasDefault = p.default !== undefined;
    const enumValues = () => p.enum ? Object.entries(p.enum).map(([n, v]) => [n, v]) : (api.type === 'enum' ? api.values.map(v => [memberName(v), v]) : null);
    let cs, attr, init, note;

    if (p.existingEnum && t) {
        // An enum the package already defines by hand (PkTheme, PkChrome...): not generated again; the hand-written Attr() gives its attribute value.
        cs = p.nullable ? t : stripNull(t); attr = 'enum'; r.expr = `@(${p.name}.Attr())`;
    } else if (p.enum || (api.type === 'enum' && t === undefined)) {
        const typeName = t && !SIMPLE.has(stripNull(t)) ? stripNull(t) : `${comp}${pascal(p.name)}`;
        enumType(typeName, enumValues(), comp);
        const members = enumValues();
        const def = hasDefault ? members.find(([n, v]) => n.toLowerCase() === String(p.default).toLowerCase() || String(v).toLowerCase() === String(p.default).toLowerCase()) : null;
        cs = def ? typeName : typeName + '?';
        if (def) init = `${typeName}.${def[0]}`;
        attr = 'enum';
        r.expr = def ? `@(${p.name}.ToAttr())` : `@(${p.name}?.ToAttr())`;
        if (p.todo) note = `${p.todo} (generated from the mapping's enum)`;
    } else if (p.jsonText) {
        // `jsonText`: a JSON-valued prop that takes the JSON text (a string, sent as it is) or any typed value (record, dictionary, JsonElement), serialised camelCase with nulls skipped (#1417).
        cs = 'object?'; attr = 'jsonText'; if (hasDefault) init = lit(p.default);
    } else if (t === undefined) {
        // No mapping type: derive from the SDK prop.
        if (api.type === 'boolean') { cs = 'bool'; attr = 'bool'; }
        else if (api.type === 'number') { cs = 'double?'; attr = 'num'; }
        else if (api.type === 'json') { cs = 'object?'; attr = 'json'; r.todo = p.todo ?? 'a JSON prop with no mapping type: give it a public record in PlainKit.Blazor and name it as the mapping type (issue #77)'; }
        else { cs = 'string?'; attr = 'str'; }
    } else {
        const base = stripNull(t);
        if (base === 'string') { cs = p.nonNull ? 'string' : 'string?'; attr = 'str'; if (hasDefault) init = lit(p.default); }
        else if (base === 'bool') {
            cs = 'bool'; attr = 'bool'; if (p.default === true) init = 'true';
            // `invert`: the parameter says the opposite of the prop (Boxed is not plain, ShowCloseButton is not hideClose); it is sent negated, still as a plain attribute.
            if (p.invert) r.expr = `@(!${p.name})`;
        }
        else if (NUMERIC.has(base)) {
            // A plain `int` is non-nullable and starts at the element's own default (the mapping's, else the API's), so binding it needs no cast and
            // sending it always changes nothing; `int?` stays nullable and is sent only when set.
            const start = typeof p.default === 'number' ? p.default : typeof api.default === 'number' ? api.default : null;
            if (t.endsWith('?') || start === null) { cs = base + '?'; } else { cs = base; init = String(start); }
            attr = 'num';
        }
        else if (base === 'DateOnly') { cs = 'DateOnly?'; attr = 'date'; }
        else if (isJsonType(t, api.type === 'json' || p.json === true ? types : undefined)) { cs = base + '?'; attr = 'json'; }
        else if (api.type === 'enum' && /^[A-Z][A-Za-z0-9]*$/.test(base)) {
            enumType(base, api.values.map(v => [memberName(v), v]), comp);
            const def = hasDefault ? api.values.find(v => v.toLowerCase() === String(p.default).toLowerCase() || memberName(v).toLowerCase() === String(p.default).toLowerCase()) : null;
            cs = def !== undefined && def !== null ? base : base + '?'; attr = 'enum';
            if (def !== undefined && def !== null) init = `${base}.${memberName(def)}`;
            r.expr = def !== undefined && def !== null ? `@(${p.name}.ToAttr())` : `@(${p.name}?.ToAttr())`;
        } else {
            // A type this repository does not define (issue #9): keep the value as an object, sent as JSON, and list it.
            cs = 'object?'; attr = 'json';
            r.todo = p.todo ?? `type not yet defined in PlainKit.Blazor (issue #9): ${base}`;
        }
    }
    if (p.todo && !r.todo && attr !== 'enum') r.todo = p.todo;
    // `csDefault`: a C# initializer for a parameter the mapping types (an int[] with its default sizes); `attrExpr`: the attribute value as a Razor expression when it is not just the parameter.
    if (p.csDefault) init = p.csDefault;
    r.cs = cs; r.attr = attr; r.init = init; r.note = note;
    if (p.attrExpr) r.expr = p.attrExpr;
    r.expr ??= attr === 'bool' || attr === 'str' ? `@${p.name}` : attr === 'num' ? `@PkAttr.Num(${p.name})` : attr === 'date' ? `@PkAttr.Date(${p.name})` : attr === 'jsonText' ? `@PkAttr.JsonText(${p.name})` : `@PkAttr.Json(${p.name})`;
    return r;
}

// ---------------------------------------------------------------- rendering

const doc = (text, indent = '    ') => `${indent}/// <summary>${esc(text) || '&#160;'}</summary>`;

/** The lines that set a `property` parameter on the element after a render, only when its JSON changed (and not before it was ever set). */
const propSync = x => [`        var json${x.name} = ${x.ref ? x.name : `PkAttr.Json(${x.name})`};`,
    `        if (json${x.name} != _sent${x.name})`, '        {',
    `            _sent${x.name} = json${x.name};`,
    `            await (await Runtime.BridgeAsync(Assets)).InvokeVoidAsync("${x.ref ? 'setRef' : 'setProperty'}", Element, ${lit(x.prop)}, json${x.name});`, '        }'];

/** The C# namespace a generated component lives in: its tier (from the element's meta.json, via api.json) decides. Base elements stay in the root (#768). */
export const TIER_NAMESPACES = { element: 'PlainKit.Blazor', component: 'PlainKit.Blazor.Components', page: 'PlainKit.Blazor.Pages', shell: 'PlainKit.Blazor.Shells' };
export function tierNamespace(el) {
    const ns = TIER_NAMESPACES[el.tier];
    if (!ns) throw new Error(`${el.tag}: tier "${el.tier}" has no Blazor namespace (expected ${Object.keys(TIER_NAMESPACES).join(', ')})`);
    return ns;
}

/** Global using aliases so C# code written against the old root names (typeof, @ref types, OpenComponent) still compiles for one minor version. Razor markup needs the @using. */
export function renderAliases(moved) {
    const L = ['// Generated by ' + GENERATOR + ' from the element tiers. Do not edit.', '// Deprecated (#768): a component of a higher tier moved from PlainKit.Blazor to its tier namespace. These aliases keep C# code on the old names compiling',
        '// for one minor version; they do not help Razor markup, which needs one @using PlainKit.Blazor.<Tier> per tier in _Imports.razor. Use the tier namespace.', ''];
    for (const { component, ns } of moved) L.push(`global using ${component} = ${ns}.${component};`);
    return L.join('\n') + '\n';
}

/**
 * The NuGet package's buildTransitive/PlainKit.Blazor.targets (#768): the tier namespaces as <Using> items and, for one minor version, the old root names as aliases, so a consumer's C#
 * resolves the moved types without edits (a namespace using alone already resolves every short name; the aliases are the owner's explicit old-name list). A .targets, not a .props: the SDK's static
 * web assets pack already writes buildTransitive/PlainKit.Blazor.props. Razor tags do not resolve through <Using> (RZ10012): _Imports.razor needs one @using per tier. Only the C# SDK targets
 * (GenerateGlobalUsings, .NET 6 SDK and later) read <Using> items; an older SDK and other languages ignore them.
 */
export function renderTargets(moved, options = []) {
    const L = ['<!-- Generated by ' + GENERATOR + ' from the element tiers. Do not edit. Shipped as buildTransitive/PlainKit.Blazor.targets (#768). -->', '<Project>', '  <ItemGroup>'];
    for (const ns of Object.values(TIER_NAMESPACES).filter(n => n !== TIER_NAMESPACES.element)) L.push(`    <Using Include="${ns}" />`);
    L.push('  </ItemGroup>', '  <!-- Deprecated: the old root names of the components that moved, for one minor version. -->', '  <ItemGroup>');
    for (const { component, ns } of moved) L.push(`    <Using Include="${ns}.${component}" Alias="${component}" />`);
    // #1656: the project's PlainKitExtras reaches the compiler (an analyzer, phase 2) and the app's assembly (read by AddPlainKit, which checks it against o.Extras and hands it to the bridge).
    L.push('  </ItemGroup>', '  <ItemGroup>', '    <CompilerVisibleProperty Include="PlainKitExtras" />', '  </ItemGroup>', '  <ItemGroup Condition="\'$(PlainKitExtras)\' != \'\'">', '    <AssemblyAttribute Include="System.Reflection.AssemblyMetadataAttribute">', '      <_Parameter1>PlainKitExtras</_Parameter1>', '      <_Parameter2>$(PlainKitExtras)</_Parameter2>', '    </AssemblyAttribute>', '  </ItemGroup>', '</Project>');
    if (options.length) {
        L.pop();
        L.push('  <ItemGroup>', '    <CompilerVisibleProperty Include="PlainKitStrictExtras" />', '  </ItemGroup>');
        // #1656 phase 2: an extra the project did not declare is not served (nothing declared, or full, keeps everything). The loader then fails to import the element and says which package it is in.
        L.push('  <PropertyGroup>', "    <_PkExtras>;$([System.String]::Copy('$(PlainKitExtras)').ToLowerInvariant().Replace(',', ';').Replace(' ', ''));</_PkExtras>", '  </PropertyGroup>');
        L.push('  <ItemGroup Condition="\'$(PlainKitExtras)\' != \'\' and !$(_PkExtras.Contains(\';full;\'))">');
        for (const o of options.filter(x => x.files.length)) {
            const cond = `Condition="!$(_PkExtras.Contains(';${o.name};'))"`;
            const rel = f => 'plainkit/' + (f.endsWith('/') ? f + '**' : f);
            L.push(`    <StaticWebAsset Remove="${o.files.map(f => '$(MSBuildThisFileDirectory)..\\staticwebassets\\' + rel(f).replaceAll('/', '\\')).join(';')}" ${cond} />`);
            L.push(`    <StaticWebAssetEndpoint Remove="${o.files.map(f => '_content/PlainKit.Blazor/' + rel(f)).join(';')}" ${cond} />`);
        }
        L.push('  </ItemGroup>', '</Project>');
    }
    return L.join('\n') + '\n';
}

/** The Blazor options of packages.json (blazorOption set): { name, id, tags } in file order; a package that is not built has no tags yet. */
export function extraOptions(pkgs) {
    return (pkgs?.packages ?? []).filter(p => p.blazorOption).map(p => ({ name: p.blazorOption, id: p.id, tags: p.built ? [...(p.elements ?? [])] : [], files: p.built ? claims(p) : [] }));
}

/** enum PkExtra: one member per Blazor option, in packages.json order (#1656). */
export function renderExtraEnum(options) {
    return `// Generated by ${GENERATOR} from packages.json (blazorOption). Do not edit.
namespace PlainKit.Blazor;

/// <summary>An optional part of Plainkit that a project can choose (<c>&lt;PlainKitExtras&gt;</c> or <c>o.Extras</c>); see <see cref="PkRequiresExtraAttribute"/>.</summary>
public enum PkExtra
{
${options.map(o => `    /// <summary>The <c>${o.id}</c> package.</summary>\n    ${pascal(o.name)},`).join('\n')}
}
`;
}

/** plainkit.extras.json: option name -> { package, tags }, embedded in the assembly; the asset-dropping target (phase 2) reads the same table. */
export function renderExtrasJson(options) {
    return JSON.stringify(Object.fromEntries(options.map(o => [o.name, { package: o.id, tags: o.tags, files: o.files }])), null, 2) + '\n';
}

export function renderComponent(m, mappingName, ns = 'PlainKit.Blazor') {
    const L = [];
    L.push(`@* Generated by ${GENERATOR} from core/dist/elements/api.json and blazor/mappings/${mappingName}.json. Do not edit: change the mapping or the SDK and run it again. *@`);
    L.push(`@namespace ${ns}`, ...(m.typeparam ? [`@typeparam ${m.typeparam}`] : []), ...(ns === 'PlainKit.Blazor' ? [] : ['@using PlainKit.Blazor']), '@using Microsoft.AspNetCore.Components.Web', ...(m.location ? ['@using Microsoft.AspNetCore.Components.Routing'] : []), ...(m.callbacks.length || m.fieldGroup ? ['@using System.Text.Json'] : []), ...(m.table ? ['@using System.Globalization', '@using System.Text.Json.Nodes'] : []), ...(m.properties.length || m.dataTable ? ['@using Microsoft.JSInterop'] : []), ...(m.field ? ['@using System.Linq.Expressions'] : []), `@inherits ${m.field ? `PkFormControlBase<${m.field.cs}>` : m.inherits ?? 'PkElementBase'}`, ...(m.callbacks.length || m.location || m.fieldGroup || m.dataTable ? ['@implements IDisposable'] : []), ...(m.extra ? [`@attribute [PkRequiresExtra(PkExtra.${pascal(m.extra)})]`] : []), '');
    // The element. Blazor's own `@onclick` syntax cannot name an event with a hyphen (`@onpk-close` is taken as a plain attribute), so the pk-* events
    // go in a dictionary that is splatted on the element; the value is an EventCallback and the name is the on-prefixed event (registered in
    // PkGeneratedEvents.cs). Native events (click) use the normal syntax.
    const live = [...m.handlers.values()].filter(h => h.updates.length || h.callbacks.length);
    // `listenedNative` (mapping): a native handler that only raises callbacks is attached (in AddEventHandlers, once) only while the host listens: a native input event is a round trip per keystroke on Blazor Server.
    // `listened` on an event parameter does the same for a pk-* event: attached only while the host listens (OnNavigate), evaluated once like the native ones.
    const listened = h => (m.listenedNative && h.native && !h.updates.length) || (h.listened && !h.native && !h.updates.length);
    const custom = live.filter(h => !h.native || listened(h));
    const attrs = [];
    for (const a of m.attrs) if (a.bare) attrs.push(a.attr); else attrs.push(`${a.attr}="${m.cells?.columns && a.attr === 'config' ? '@ConfigWithColumns()' : m.configKeys.length && !m.cells && !m.recordModel && a.attr === 'config' ? '@ConfigWithKeys()' : m.recordModel && a.attr === 'config' ? '@ConfigWithFields()' : a.attr === 'row-href-template' && m.params.some(d => d.name === 'RowHrefOf') ? '@(string.IsNullOrEmpty(RowHrefTemplate) && RowHrefOf is not null ? "/{id}" : RowHrefTemplate)' : a.expr}"`);
    // The element itself (PkElementBase.Element), for PkRuntime.ReadFormValuesAsync and any host that needs a JavaScript handle.
    attrs.push('@ref="Element"');
    // `location` (mapping): the parameter (location.param) wins; unset, the path tracked from NavigationManager is sent (see the code block).
    if (m.location?.prop) { const a = kebab(m.location.prop); const i = attrs.findIndex(x => x.startsWith(a + '="')); if (i < 0) throw new Error(`${m.component}: location.prop ${m.location.prop} is not a generated attribute`); attrs[i] = `${a}="@(${m.location.param} ?? _locationPath)"`; }
    for (const h of live.filter(x => x.native && !listened(x))) attrs.push(`@${h.attr}="${handlerName(h)}"`);
    // stopPropagation: Blazor's own bubbling (it walks the ancestors for onpk-* handlers), so an event the element owns does not reach an enclosing component's handler of the same name.
    for (const h of live.filter(x => x.stop)) attrs.push(`@${h.attr}:stopPropagation="true"`);
    for (const d of m.modifiers ?? []) attrs.push(`@on${d.event}:${d.modifier}="@${d.name}"`);
    // Every component takes the attributes it has no parameter for (PkElementBase.AdditionalAttributes): `class` is merged with ExtraClass, the rest
    // is splatted after the generated attributes together with the pk-* event handlers (built once per component, see PkElementBase).
    attrs.push(`class="@Css(${m.usesClass ? 'ExtraClass' : ''})"`);
    attrs.push('@attributes="Splat"');
    // A named slot's wrapper span carries u-contents (core/base/utilities.css) so it never breaks the host element's own flex/grid layout of
    // its slotted content (issue 211): Razor cannot put a slot attribute on multiple root elements from one RenderFragment independently, so
    // this element is the assigned element for the slot, and its own box must dissolve the way a single-root fragment's would.
    const slottedChild = c => `@if (!string.IsNullOrEmpty(${c.name})) {<${c.slotted.tag} slot=${lit(c.slotted.slot)}${Object.entries(c.slotted.attrs ?? {}).map(([k, v]) => ` ${k}=${String(v).startsWith('@') ? `"${v}"` : lit(v)}`).join('')}>@${c.name}</${c.slotted.tag}>}`;
    const children0 = m.children.map(c => (c.slotted ? slottedChild(c) : c.slot === '' ? `@${c.name}` : `@if (${c.name} is not null${c.unless ? ` && ${c.unless} is not { Count: > 0 }` : ''}${c.when ? ` && ${c.when}` : ''}) {<${c.tag ?? 'span'} slot=${lit(c.slot)}${c.plain ? '' : ' class="u-contents"'}>@${c.name}</${c.tag ?? 'span'}>}`)).join('');
    const colCells = m.cells?.columns || m.cells?.slotsOnly ? '@if (Columns is not null) {foreach (var row in _cellRows) {foreach (var col in Columns) {if (col.Cell is not null) {<span slot="@($"cell-{row.Id}-{col.Key}")" class="u-contents" @key="@($"cell-{row.Id}-{col.Key}")">@col.Cell(row.Item)</span>}}}}' : '';
    const cells = colCells + (m.cells && !m.cells.slotsOnly ? '@if (Cells is not null) {foreach (var row in _cellRows) {foreach (var cell in Cells) {<span slot="@($"cell-{row.Id}-{cell.Key}")" class="u-contents" @key="@($"cell-{row.Id}-{cell.Key}")">@cell.Value(row.Item)</span>}}}' : '');
    const slotMaps = (m.slotMaps ?? []).map(s => `@if (${s.name} is not null) {foreach (var item in ${s.name}) {<span slot="@($"${s.prefix}{item.Key}")" class="u-contents" @key="@($"${s.prefix}{item.Key}")">@item.Value</span>}}`).join('');
    // recordModel: a spec's Editor template is the body of its custom field in edit mode (the element forwards slot editor-<key> into its field group).
    const editors = m.recordModel ? '@if (Fields is not null && (_loaded ?? Model) is { } editing) {foreach (var f in Fields) {if (f.Editor is not null) {<span slot="@($"editor-{f.Key}")" class="u-contents" @key="@($"editor-{f.Key}")">@f.Editor(editing)</span>}}}' : '';
    // fieldGroup: each spec's label action and editor fill the element's label-action-<key> and editor-<key> slots.
    const groupSlots = m.fieldGroup ? '@foreach (var f in Visible()) {if (f.LabelAction is not null) {<span slot="@($"label-action-{f.Key}")">@f.LabelAction(Model)</span>} if (f.Editor is not null) {<div slot="@($"editor-{f.Key}")">@f.Editor(Model)</div>}}' : '';
    // dataTable: the header template of each column and the cell template of each column in each loaded row fill the element's header-<key> and cell-<id>-<key> slots.
    const tableSlots = m.dataTable ? '@foreach (var c in Columns.Where(c => c.Header is not null)) {<span slot="@($"header-{c.Key}")" class="u-contents" @key="@($"header-{c.Key}")">@c.Header</span>}@foreach (var row in _rows) {foreach (var column in Columns.Where(c => c.Cell is not null)) {<span slot="@($"cell-{row.Id}-{column.Key}")" class="u-contents" @key="@($"cell-{row.Id}-{column.Key}")">@column.Cell!(row.Item)</span>}@if (Expandable && DetailTemplate is not null) {<div slot="@($"detail-{row.Id}")" @key="@($"detail-{row.Id}")">@DetailTemplate(row.Item)</div>}@if (Expandable && DetailPanels is not null) {@foreach (var panel in DetailPanels) {<div slot="@($"detail-{row.Id}.{panel.Key}")" @key="@($"detail-{row.Id}.{panel.Key}")">@panel.Value(row.Item)</div>}}}' : '';
    // table: the header template of each column, then the raw table (ChildContent) or, per row, the cell templates and the detail.
    const rowSlots = m.table ? '@foreach (var c in _heads) {<span slot="@($"header-{c.Key}")" class="u-contents" @key="@($"header-{c.Key}")">@c.Header</span>}@if (ChildContent is not null || BodyContent is not null) {<table class="@TableClass">@if (HeadContent is not null) { <thead>@HeadContent</thead> }@if (BodyContent is not null) {@BodyContent} else {<tbody>@ChildContent</tbody>}@if (FootContent is not null) { <tfoot>@FootContent</tfoot> }</table>} else {@foreach (var row in _items) {@foreach (var column in _cells) {<span slot="@($"cell-{row.Id}-{column.Key}")" class="u-contents" @key="@($"cell-{row.Id}-{column.Key}")">@column.Cell!(row.Item)</span>}@if (Expandable && DetailTemplate is not null) {<div slot="@($"detail-{row.Id}")" @key="@($"detail-{row.Id}")">@DetailTemplate(row.Item)</div>}@if (Expandable && DetailPanels is not null) {@foreach (var panel in DetailPanels) {<div slot="@($"detail-{row.Id}.{panel.Key}")" @key="@($"detail-{row.Id}.{panel.Key}")">@panel.Value(row.Item)</div>}}}}' : '';
    // cells with a DetailTemplate (the list page): each loaded row's detail fills the element's detail-<id> slot (and a named panel its detail-<id>.<name> slot).
    const details = m.cells && m.params.some(d => d.name === 'DetailTemplate') ? '@if (Expandable) {foreach (var row in _cellRows) {@if (DetailTemplate is not null) {<div slot="@($"detail-{row.Id}")" @key="@($"detail-{row.Id}")">@DetailTemplate(row.Item)</div>}@if (DetailPanels is not null) {@foreach (var panel in DetailPanels) {<div slot="@($"detail-{row.Id}.{panel.Key}")" @key="@($"detail-{row.Id}.{panel.Key}")">@panel.Value(row.Item)</div>}}}}' : '';
    const children = children0 + cells + details + slotMaps + editors + groupSlots + tableSlots + rowSlots;
    // table: raw mode with no rows shows the empty state instead of the table.
    if (m.table) L.push('@if ((ChildContent is not null || BodyContent is not null) && IsEmpty && (EmptyContent is not null || EmptyText is not null))', '{', '    <div class="u-contents">@if (EmptyContent is not null) { @EmptyContent } else { @EmptyText }</div>', '}', 'else', '{');
    if (attrs.length === 0) L.push(`<${m.tag}>${children}</${m.tag}>`);
    else {
        const pad = ' '.repeat(m.tag.length + 2);
        L.push(`<${m.tag} ${attrs[0]}${attrs.length > 1 ? '' : `>${children}</${m.tag}>`}`);
        for (let i = 1; i < attrs.length; i++) L.push(`${pad}${attrs[i]}${i === attrs.length - 1 ? `>${children}</${m.tag}>` : ''}`);
    }
    if (m.table) L.push('}');
    L.push('', '@code {');
    if (m.callbacks.length || m.properties.length || m.fieldGroup || m.dataTable) L.push('    [Inject] private PkRuntime Runtime { get; set; } = default!;', ...m.callbacks.map(c => `    private readonly PkCallbackSlot ${slotName(c)} = new(${lit(c.prop)});`), ...(m.fieldGroup ? ['    private readonly PkCallbackSlot _search = new("search"), _commit = new("commit");'] : []), '');
    L.push(...paramLines(m));
    for (const x of m.properties) L.push('', `    private string? _sent${x.name};`);
    if (m.properties.length && !m.callbacks.length) {
        L.push('', '    /// <inheritdoc />', '    protected override async Task OnAfterRenderAsync(bool firstRender)', '    {', '        await base.OnAfterRenderAsync(firstRender);');
        for (const x of m.properties) L.push(...propSync(x));
        L.push('    }');
    }
    const customHandlerLines = () => custom.map(h => `        ${listened(h) ? `if (${[...h.callbacks.map(c => `${c.name}.HasDelegate`), ...(typeof h.listened === 'string' ? [h.listened] : [])].join(' || ')}) ` : ''}handlers[${lit(h.attr)}] = EventCallback.Factory.Create<${h.args}>(this, ${handlerName(h)});`);
    if (m.fieldGroup) {
        L.push('', '    /// <inheritdoc />', '    protected override async Task OnAfterRenderAsync(bool firstRender)', '    {', '        await base.OnAfterRenderAsync(firstRender);',
            '        var bridge = await Runtime.BridgeAsync(Assets);',
            '        await _search.SyncAsync<PkFieldSearch>(bridge, Element, Fields.Any(f => f.Search is not null), async a => (object?)await Fields.First(f => f.Key == a.Key).Search!(a.Query), refresh: true);',
            '        await _commit.SyncAsync<PkFieldChangeEventArgs>(bridge, Element, Fields.Any(f => f.SetAsync is not null), Commit);', '    }',
            '', '    private IEnumerable<PkFieldSpec<TItem>> Visible() => PkFieldSpecs.Visible(Fields, Model);',
            '    private IReadOnlyList<PkFieldDef> Defs() => PkFieldSpecs.Defs(Fields, Model);',
            '    private string Values() => JsonSerializer.Serialize(PkFieldSpecs.Values(Fields, Model));',
            '', '    // The commit callback of the element (busy, last wins and the field error are its): the async Set runs here; the answer is null or the exception message.',
            '    private async Task<object?> Commit(PkFieldChangeEventArgs e) { try { await (Fields.First(f => f.Key == e.Key).SetAsync?.Invoke(Model, PkFieldSpecs.Text(e.Value)) ?? Task.CompletedTask); return null; } catch (Exception ex) { return ex.Message; } }',
            '', '    /// <inheritdoc />', '    protected override void AddEventHandlers(Dictionary<string, object> handlers)', '    {', '        handlers["onpk-field-change"] = EventCallback.Factory.Create<PkFieldChangeEventArgs>(this, Changed);', ...customHandlerLines(), '    }',
            '', '    private async Task Changed(PkFieldChangeEventArgs e)', '    {', '        if (e.Value is null || Fields.FirstOrDefault(f => f.Key == e.Key) is not { } f) return;', '        f.Set(Model, PkFieldSpecs.Text(e.Value));', '        await ModelChanged.InvokeAsync();', '    }',
            '', '    /// <inheritdoc />', '    public void Dispose() { _search.Dispose(); _commit.Dispose(); Untrack(); }');
    }
    if (m.dataTable) {
        L.push('', '    private sealed record Row(string Id, TItem Item);', '', '    private readonly PkCallbackSlot _load = new("load");', '    private List<Row> _rows = [];',
            '', '    /// <summary>Loads the current page again (search, sort and page stay), for example after the host saved something.</summary>', '    public async Task ReloadAsync() => await (await Runtime.BridgeAsync(Assets)).InvokeVoidAsync("refresh", Element);',
            '', '    /// <inheritdoc />', '    protected override async Task OnAfterRenderAsync(bool firstRender)', '    {', '        await base.OnAfterRenderAsync(firstRender);',
            '        await _load.SyncAsync<PkListPageQuery>(await Runtime.BridgeAsync(Assets), Element, Load is not null, LoadPageAsync, refresh: true);', '    }',
            '', '    // The element drops a superseded answer; its abort signal (and Dispose) cancels the token (PkCallbackSlot), and a superseded answer is not drawn (stale cell slots).',
            '    private async Task<object?> LoadPageAsync(PkListPageQuery query, CancellationToken cancel)', '    {', '        PkListResult<TItem> result;', '        try', '        {',
            '            result = await Load(query.ToRequest() with { CancellationToken = cancel });', '        }', '        catch (Exception ex) when (!cancel.IsCancellationRequested)', '        {',
            '            await InvokeAsync(() => OnLoadError.InvokeAsync(ex));', "            throw; // the rejection is the element's error state with Retry", '        }',
            '        if (cancel.IsCancellationRequested) return new { rows = Array.Empty<object>(), total = 0 };',
            '        var rows = new System.Text.Json.Nodes.JsonArray();', '        var shown = new List<Row>(result.Items.Count);', '        foreach (var item in result.Items)', '        {',
            '            var id = IdOf(item);', '            var node = PkTableRows.Serialize(item, Columns);', '            node["id"] = id;', '            rows.Add(node);', '            shown.Add(new Row(id, item));', '        }',
            '        await InvokeAsync(() => { _rows = shown; StateHasChanged(); });', '        return new { rows, total = result.Total, filterOptions = result.FilterOptions };', '    }',
            '', '    private async Task HandleSelectAsync(PkTableSelectEventArgs e)', '    {',
            '        // A selection of 64 rows or more arrives as runs of row indexes into the page the element shows: back to ids.',
            '        if (e.Ranges is not null && !PkTableRows.TryExpand(e, _rows.Select(r => r.Id).ToList())) return;',
            '        if (e.Selected is null) return; // pk-select also bubbles from menus and trees in the cell slots', '        Selected = e.Selected;', '        SelectScope = e.Scope ?? "page";',
            '        await SelectedChanged.InvokeAsync(Selected);', '        await OnSelect.InvokeAsync(e);', '    }',
            '', '    private Task HandleRowClickAsync(PkRowClickEventArgs e) => _rows.Find(r => r.Id == e.Id) is { } row ? OnRowClick.InvokeAsync(row.Item) : Task.CompletedTask;',
            '', ...rowActionHandler('_rows', m.params.some(d => d.name === 'OnAction')), '', '    private async Task HandleRowExpandAsync(PkRowExpandEventArgs e)', '    {', '        if (e.Id is null) return;', '        Expanded = (Expanded ?? []).Where(x => x != e.Id).Concat(e.Expanded == true ? [e.Id] : []).ToList();', '        await ExpandedChanged.InvokeAsync(Expanded);',
            '        if (_rows.Find(r => r.Id == e.Id) is { } row) await OnRowExpand.InvokeAsync(new PkTableRowExpandArgs<TItem>(e.Id, row.Item, e.Expanded == true));', '    }',
            '', '    /// <inheritdoc />', '    public void Dispose() => _load.Dispose();');
    }
    if (m.table) {
        L.push('', '    private sealed record Row(string Id, TItem Item);', '', '    private string _columns = "[]";', '    private string _rows = "[]";', '    private List<Row> _items = [];',
            '    private List<PkTableColumn<TItem>> _cells = [], _heads = [];', '    private readonly Dictionary<string, TItem> _byId = new();',
            '    private bool _built; // the rows and columns above were built once', '    private IReadOnlyList<TItem>? _builtItems;', '    private int _builtCount;', '    private Func<TItem, string>? _builtIdOf;', '    private PkTableColumn<TItem>[] _builtColumns = [];',
            '', '    [Inject] private IPkLog Log { get; set; } = default!;',
            '', '    /// <inheritdoc />', '    protected override void OnParametersSet()', '    {', '        base.OnParametersSet();',
            '        // The columns and rows are serialised only when Items (reference or count), Columns (by value) or IdOf changed; an item changed inside the same list needs a new list or Refresh().',
            '        var columns = Columns ?? [];', '        var items = Items ?? [];',
            '        if (_built && ReferenceEquals(_builtItems, items) && _builtCount == items.Count && _builtIdOf == IdOf && SameColumns(columns)) return;', '        Rebuild(columns, items);', '    }',
            '', '    /// <summary>Serialises the rows again from <see cref="Items"/> as they are now and re-renders. Call it after changing an item, or adding or removing items, inside the list that <see cref="Items"/> already holds (a new list needs nothing: it is picked up when the parameters are set).</summary>',
            '    public void Refresh()', '    {', '        Rebuild(Columns ?? [], Items ?? []);', '        StateHasChanged();', '    }',
            '', '    private bool SameColumns(IReadOnlyList<PkTableColumn<TItem>> columns) => columns.Count == _builtColumns.Length && !columns.Where((c, i) => !_builtColumns[i].Equals(c)).Any();',
            '', '    /// <summary>How many times the rows were serialised (a test reads it).</summary>', '    internal int RebuildCount { get; private set; }',
            '', '    private void Rebuild(IReadOnlyList<PkTableColumn<TItem>> columns, IReadOnlyList<TItem> items)', '    {', '        RebuildCount++;', '        _built = true;', '        _builtItems = items;', '        _builtCount = items.Count;', '        _builtIdOf = IdOf;', '        _builtColumns = columns.ToArray();',
            '        _cells = columns.Where(c => c.Cell is not null).ToList(); _heads = columns.Where(c => c.Header is not null).ToList();', '        _columns = PkAttr.Json(columns.Select(c => c.ToColumn()).ToList())!;',
            '        _items = new List<Row>(items.Count);', '        _byId.Clear();', '        var rows = new JsonArray();', '        for (var i = 0; i < items.Count; i++)', '        {', '            var item = items[i];',
            '            var id = IdOf?.Invoke(item) ?? i.ToString(CultureInfo.InvariantCulture);', '            var node = PkTableRows.Serialize(item, columns);', '            node["id"] = id;', '            rows.Add(node);', '            _items.Add(new Row(id, item));', '            _byId.TryAdd(id, item);', '        }',
            '        _rows = PkTableRows.ToJson(rows);', '    }',
            '', '    private async Task HandleSort(PkSortEventArgs e)', '    {', '        // The element commits a sort by key; an empty key would mean "no sort" (the element does not send one today).',
            '        Sort = string.IsNullOrEmpty(e.Key) ? null : e.Key;', '        SortDirection = e.Direction == "descending" ? PkSortDirection.Descending : PkSortDirection.Ascending;',
            '        await SortChanged.InvokeAsync(Sort);', '        await SortDirectionChanged.InvokeAsync(SortDirection);', '        await OnSort.InvokeAsync(e);', '    }',
            '', '    private async Task HandleFilter(PkFilterEventArgs e)', '    {', '        Filters = e.Filters ?? new Dictionary<string, string>();', '        await FiltersChanged.InvokeAsync(Filters);', '        await OnFilter.InvokeAsync(e);', '    }',
            '', '    private async Task HandleSelect(PkTableSelectEventArgs e)', '    {', '        // A big selection arrives as runs of row indexes (see PkTableSelectEventArgs): back to the ids of the rows this table sent.',
            '        if (e.Ranges is not null && !PkTableRows.TryExpand(e, _items.Select(r => r.Id).ToList()))', '        {',
            '            await Log.WriteAsync(PkLogLevel.Debug, "pk-table", $"A selection for {e.RowCount} rows arrived while the table holds {_items.Count} rows; it was ignored (the next event carries the selection).");', '            return;', '        }',
            '        // pk-select also bubbles up from menus, calendars and trees in the table\'s own slots: only the table\'s carries "selected".', '        if (e.Selected is null) return;', '        Selected = e.Selected;',
            '        SelectScope = "page"; // any change of the ids leaves scope all', '        await SelectedChanged.InvokeAsync(Selected);', '        await OnSelect.InvokeAsync(e);', '    }',
            '', '    private async Task HandleSelectAll(PkSelectAllEventArgs e)', '    {', '        SelectScope = e.Scope;', '        await OnSelectAll.InvokeAsync(e);', '    }',
            '', '    private async Task HandleRowClick(PkRowClickEventArgs e)', '    {', '        if (e.Id is null || !_byId.TryGetValue(e.Id, out var item)) return;', '        await OnRowClick.InvokeAsync(new PkTableRowClickArgs<TItem>(e.Id, item));', '    }',
            '', '    private async Task HandleCellEdit(PkCellEditEventArgs e)', '    {', '        if (e.Id is null || e.Key is null || !_byId.TryGetValue(e.Id, out var item)) return;', '        await OnCellEdit.InvokeAsync(new PkTableCellEditArgs<TItem>(e.Id, item, e.Key, e.Value, e.Previous));', '    }',
            '', '    private async Task HandleRowExpand(PkRowExpandEventArgs e)', '    {', '        if (e.Id is null) return;', '        var open = (Expanded ?? []).Where(x => x != e.Id).ToList();', '        var expanded = e.Expanded == true;', '        if (expanded) open.Add(e.Id);',
            '        Expanded = open;', '        await ExpandedChanged.InvokeAsync(Expanded);', '        if (_byId.TryGetValue(e.Id, out var item)) await OnRowExpand.InvokeAsync(new PkTableRowExpandArgs<TItem>(e.Id, item, expanded));', '    }');
    }
    if (m.callbacks.length) {
        // Only set versus unset matters: the slot delegates to the current parameter, so a new delegate needs no new setup.
        L.push('', '    /// <inheritdoc />', '    protected override async Task OnAfterRenderAsync(bool firstRender)', '    {', '        await base.OnAfterRenderAsync(firstRender);');
        for (const x of m.properties) L.push(...propSync(x));
        for (let c of m.callbacks) {
            const call = `${c.name}!(${c.args}${c.abort === true ? ', ct' : ''})`;
            if (m.cells?.load === c.name) c = { ...c, returns: `await ShowCellsAsync(r.Items) ?? ${c.returns}` };
            L.push(`        await ${slotName(c)}.SyncAsync<${c.arg}>(await Runtime.BridgeAsync(Assets), Element, ${c.name} is not null, async ${c.abort ? '(a, ct)' : 'a'} => ${c.returns ? `{ var r = await ${call}; return ${c.returns}; }` : c.result ? `(object?)await ${call}` : `{ await ${call};${c.updates ? ` await InvokeAsync(async () => { ${c.updates} = JsonSerializer.Serialize(a); await ${c.updates}Changed.InvokeAsync(${c.updates} as string); });` : ''} return null; }`}${c.refresh ? ', refresh: true' : ''}${c.names ? `, names: new[] { ${c.names.map(lit).join(', ')} }` : ''}${c.userFacing ? `, userFacing: e => ${c.userFacing}?.Invoke(e) == true` : ''});`);
        }
        L.push('    }');
    }
    if (m.location) L.push('', '    [Inject] private NavigationManager LocationNav { get; set; } = default!;', '', ...(m.location.closes ? [] : ['    private string? _locationPath;', '']),
        '    /// <inheritdoc />', '    protected override void OnInitialized()', '    {', ...(m.location.closes ? [] : ['        _locationPath = new Uri(LocationNav.Uri).AbsolutePath;']), '        LocationNav.LocationChanged += HandleLocationChanged;', '    }', '',
        ...(m.location.closes
            // `closes`: a bool parameter (two-way) that is cleared when the route changes (a search that expanded over the header row).
            ? ['    private async void HandleLocationChanged(object? sender, LocationChangedEventArgs e)', '    {', `        if (!${m.location.closes}) return;`, `        ${m.location.closes} = false;`, `        await InvokeAsync(async () => { await ${m.location.closes}Changed.InvokeAsync(false); StateHasChanged(); });`, '    }']
            : ['    private void HandleLocationChanged(object? sender, LocationChangedEventArgs e)', '    {', '        _locationPath = new Uri(e.Location).AbsolutePath;', `        if (${m.location.param} is null) InvokeAsync(StateHasChanged);`, '    }']));
    if (m.callbacks.length || m.location) {
        L.push('', '    /// <inheritdoc />', `    public ${m.field ? "new " : ""}void Dispose() { ${m.callbacks.map(c => slotName(c) + ".Dispose();").join(" ")}${m.location ? " LocationNav.LocationChanged -= HandleLocationChanged;" : ""}${m.field ? " base.Dispose();" : ""} }`);
    }
    if (m.cells) L.push('', '    private List<(string Id, TItem Item)> _cellRows = [];', '',
        '    private async Task<object?> ShowCellsAsync(IReadOnlyList<TItem> items)', '    {',
        `        if ((${m.cells.slotsOnly ? 'Columns is null' : `Cells is null${m.cells.columns ? ' && Columns is null' : ''}`}${m.params.some(d => d.name === 'DetailTemplate') ? ' && DetailTemplate is null && DetailPanels is null' : ''}${m.params.some(d => d.name === 'RowActions') ? ' && !(RowActions?.Count > 0)' : ''}) || IdOf is null) return null;`,
        '        await InvokeAsync(() => { _cellRows = items.Select(i => (IdOf!(i), i)).ToList(); StateHasChanged(); });',
        '        return null;', '    }', ...(m.cells && !m.dataTable && m.params.some(d => d.name === 'OnRowAction') ? ['', ...rowActionHandler('_cellRows', m.params.some(d => d.name === 'OnAction'))] : []));
    // Typed columns: a column's Text (and the property fallback, as PkDataTable) fills the row it names, so the rows the callback returns are built through the same PkTableRows as PkDataTable's.
    if (m.cells?.columns && !m.cells.slotsOnly) L.push('', '    private object RowsOf(IReadOnlyList<TItem> items)', '    {', ...(m.params.some(d => d.name === 'RowHrefOf')
        // RowHrefOf (#2086): the address of each row travels as its `_href` (null: no link); the element lets it win over RowHrefTemplate.
        ? ['        if (Columns is null && RowHrefOf is null) return items;', '        var rows = new System.Text.Json.Nodes.JsonArray();', '        foreach (var item in items)', '        {', '            var row = PkTableRows.Serialize(item, (IEnumerable<PkTableColumn<TItem>>?)Columns ?? []);', '            if (RowHrefOf is not null) row["_href"] = RowHrefOf(item);', '            rows.Add(row);', '        }']
        : ['        if (Columns is null) return items;', '        var rows = new System.Text.Json.Nodes.JsonArray();', '        foreach (var item in items) rows.Add(PkTableRows.Serialize(item, Columns));']), '        return rows;', '    }');
    if (m.cells?.columns && !m.cells.slotsOnly) L.push('', '    private string ConfigWithColumns()', '    {',
        `        if (Columns is null${m.configKeys.map(k => ` && !(${k.when})`).join('')}) return PkAttr.JsonText(Config) ?? "{}";`,
        '        var node = System.Text.Json.Nodes.JsonNode.Parse(PkAttr.JsonText(Config) ?? "{}") as System.Text.Json.Nodes.JsonObject ?? new System.Text.Json.Nodes.JsonObject();',
        '        if (Columns is not null) node["columns"] = System.Text.Json.Nodes.JsonNode.Parse(PkAttr.Json(Columns.Select(c => c.ToColumn()))!);',
        ...m.configKeys.map(k => k.json ? `        if (${k.when}) node[${lit(k.key)}] = System.Text.Json.Nodes.JsonNode.Parse(PkAttr.Json(${k.value})!);` : `        if (${k.when}) node[${lit(k.key)}] = System.Text.Json.JsonSerializer.SerializeToNode(${k.value});`),
        '        return node.ToJsonString();', '    }');
    // Typed keys of a page without a cells mapping (#1943): the parameters are written into the config JSON, as for the list page.
    if (m.configKeys.length && !m.cells && !m.recordModel) L.push('', '    private string ConfigWithKeys()', '    {',
        `        if (${m.configKeys.map(k => `!(${k.when})`).join(' && ')}) return PkAttr.JsonText(Config) ?? "{}";`,
        '        var node = System.Text.Json.Nodes.JsonNode.Parse(PkAttr.JsonText(Config) ?? "{}") as System.Text.Json.Nodes.JsonObject ?? new System.Text.Json.Nodes.JsonObject();',
        ...m.configKeys.map(k => k.json ? `        if (${k.when}) node[${lit(k.key)}] = System.Text.Json.Nodes.JsonNode.Parse(PkAttr.Json(${k.value})!);` : `        if (${k.when}) node[${lit(k.key)}] = System.Text.Json.JsonSerializer.SerializeToNode(${k.value});`),
        '        return node.ToJsonString();', '    }');
    if (m.recordModel) L.push('', '    private TItem? _loaded;', '    private TItem? _draft;', '    private bool _isNew;', '',
        ...(m.configKeys.length ? ['    private string ConfigWithFields()', '    {', `        var json = PkFieldSpecs.RecordConfig(PkAttr.JsonText(Config), Fields, _draft ?? _loaded ?? Model, out _isNew, Sections, Sidebar, TitleOf, _loaded ?? Model);`, '        var node = System.Text.Json.Nodes.JsonNode.Parse(json) as System.Text.Json.Nodes.JsonObject ?? new System.Text.Json.Nodes.JsonObject();', ...m.configKeys.map(k => k.json ? `        if (${k.when}) node[${lit(k.key)}] = System.Text.Json.Nodes.JsonNode.Parse(PkAttr.Json(${k.value})!);` : `        if (${k.when}) node[${lit(k.key)}] = System.Text.Json.JsonSerializer.SerializeToNode(${k.value});`), '        return node.ToJsonString();', '    }'] : [`    private string ConfigWithFields() => PkFieldSpecs.RecordConfig(PkAttr.JsonText(Config), Fields, _draft ?? _loaded ?? Model, out _isNew, Sections, Sidebar, TitleOf, _loaded ?? Model);`]), '',
        '    private object? KeepLoaded(TItem? item)', '    {', '        _loaded = item;', '        _draft = default;', '        _ = InvokeAsync(StateHasChanged);', '        return item is null ? null : PkFieldSpecs.Values(Fields ?? [], item);', '    }', '',
        '    private async Task<TItem> ApplySavedAsync(IReadOnlyDictionary<string, JsonElement> values)', '    {',
        '        var item = (_isNew ? Model : _loaded) ?? throw new InvalidOperationException("A new record needs the Model parameter (the instance to fill); a loaded one is what Load returned.");',
        '        await PkFieldSpecs.ApplyAsync(Fields ?? [], item, values);', '        if (TitleOf is not null) _ = InvokeAsync(StateHasChanged);', '        return item;', '    }', '',
        // FollowEdits: the typed When/Disabled/ReadOnly/LabelWhen/HelpWhen are read from a draft copy the committed changes are applied to; the loaded item is not touched before Save (#1641).
        '    private static readonly System.Reflection.MethodInfo MemberwiseCloneOf = typeof(object).GetMethod("MemberwiseClone", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic)!;', '',
        '    private async Task FollowAsync(PkRecordChangeEventArgs e)', '    {',
        '        if (!FollowEdits || Fields is null || e.Key is null || (_isNew ? Model : _loaded) is not { } source) return;',
        '        _draft ??= CopyOf is not null ? CopyOf(source) : (TItem)MemberwiseCloneOf.Invoke(source, null)!;',
        '        await PkFieldSpecs.ApplyAsync(Fields, _draft, new Dictionary<string, JsonElement> { [e.Key] = e.Value ?? default });', '    }');
    for (const x of m.methods) L.push('', doc(x.doc), `    public ${x.returns ? `Task<${x.returns}>` : 'Task'} ${x.name}(${x.args.map(a => `${a.type} ${a.name}`).join(', ')}) => CallAsync${x.returns ? `<${x.returns}>` : ''}(${[lit(x.method), ...x.args.map(a => a.name)].join(', ')});`);
    if (m.field) L.push('', '    /// <inheritdoc />', `    protected override Expression<Func<${m.field.cs}>>? FieldExpression => ${m.field.expr};`);
    if (m.field?.values) L.push('', '    /// <inheritdoc />', `    protected override Expression<Func<IReadOnlyList<string>?>>? ValuesFieldExpression => ${m.field.values};`);
    if ((custom.length && !m.fieldGroup) || m.dataTable || m.table || m.params.some(d => d.name === 'OnRowAction')) {
        // Called once by PkElementBase, not on every parameter change: the handlers do not depend on the parameters.
        L.push('', '    /// <inheritdoc />', '    protected override void AddEventHandlers(Dictionary<string, object> handlers)', '    {');
        if (m.params.some(d => d.name === 'OnRowAction')) L.push('        handlers["onpk-action"] = EventCallback.Factory.Create<PkActionEventArgs>(this, HandleRowActionAsync);');
        if (m.dataTable) L.push('        handlers["onpk-select"] = EventCallback.Factory.Create<PkTableSelectEventArgs>(this, HandleSelectAsync);', '        handlers["onpk-row-click"] = EventCallback.Factory.Create<PkRowClickEventArgs>(this, HandleRowClickAsync);', '        handlers["onpk-row-expand"] = EventCallback.Factory.Create<PkRowExpandEventArgs>(this, HandleRowExpandAsync);');
        if (m.table) for (const [ev, h, t] of [['sort', 'Sort', 'PkSortEventArgs'], ['filter', 'Filter', 'PkFilterEventArgs'], ['select', 'Select', 'PkTableSelectEventArgs'], ['select-all', 'SelectAll', 'PkSelectAllEventArgs'], ['row-click', 'RowClick', 'PkRowClickEventArgs'], ['row-expand', 'RowExpand', 'PkRowExpandEventArgs'], ['cell-edit', 'CellEdit', 'PkCellEditEventArgs']]) L.push(`        handlers["onpk-${ev}"] = EventCallback.Factory.Create<${t}>(this, Handle${h});`);
        for (const h of custom) L.push(`        ${listened(h) ? `if (${[...h.callbacks.map(c => `${c.name}.HasDelegate`), ...(typeof h.listened === 'string' ? [h.listened] : [])].join(' || ')}) ` : ''}handlers[${lit(h.attr)}] = EventCallback.Factory.Create<${h.args}>(this, ${handlerName(h)});`);
        L.push('    }');
    }
    L.push(...handlerLines(m, live));
    L.push('}');
    return L.join('\n') + '\n';
}

/** The handler of a row action: the typed OnRowAction, from the pk-action a row's button raises (the title bar's pk-action has no id and is not a row action). `rows` is the list of the loaded (Id, Item) pairs. */
function rowActionHandler(rows, toolbar) {
    return ['    private async Task HandleRowActionAsync(PkActionEventArgs e)', '    {', ...(toolbar ? ['        if (e.Key is null) return;', '        if (e.Id is null) { await OnAction.InvokeAsync(e); return; }'] : ['        if (e.Key is null || e.Id is null) return;']), `        var at = ${rows}.FindIndex(r => r.Id == e.Id);`,
        '        var item = at >= 0 ? ' + rows + '[at].Item : e.Row is { ValueKind: System.Text.Json.JsonValueKind.Object } row ? System.Text.Json.JsonSerializer.Deserialize<TItem>(row, new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web)) : default;',
        '        if (item is null) return;', '        await OnRowAction.InvokeAsync(new PkRowActionArgs<TItem>(e.Key, e.Id, item));', '    }'];
}

/** The [Parameter] properties of a model, with their docs. */
function paramLines(m) {
    const L = [];
    m.params.forEach((d, i) => {
        if (i) L.push('');
        L.push(doc(d.doc));
        if (d.note) L.push(`    /// <remarks>${esc(d.note)}</remarks>`);
        if (d.cancelable) L.push('    /// <remarks>The event can be cancelled in the browser (preventDefault); a callback cannot cancel it.</remarks>');
        L.push(`    [Parameter${d.required ? ', EditorRequired' : ''}] public ${d.cs} ${d.name} { get; set; }${d.init ? ` = ${d.init};` : d.cs === 'string' ? ' = "";' : ''}`);
    });
    return L;
}

/** The private handler method of each live event: it applies the binds, tells the EditContext, then raises the callbacks. */
function handlerLines(m, live) {
    const L = [];
    for (const h of live) {
        L.push('');
        L.push(`    private async Task ${handlerName(h)}(${h.args} e)`, '    {');
        for (const b of h.before ?? []) L.push(`        ${b}`);
        for (const u of h.updates) L.push(`        ${u.param} = ${u.assign};`);
        for (const u of h.updates) L.push(`        await ${u.changed}.InvokeAsync(${u.arg ?? u.param});`);
        if (h.multi) L.push('        if (ValuesChanged.HasDelegate)', '        {', `            Values = ${h.multi.value};`, '            await ValuesChanged.InvokeAsync(Values);', '        }');
        if (m.field && h.updates.some(u => u.param === m.field.param || u.param === m.field.valuesParam)) L.push('        NotifyFieldChanged();');
        for (const c of h.callbacks) {
            if (c.call === 'args') L.push(`        await ${c.name}.InvokeAsync(e);`);
            else if (c.call === 'none') L.push(`        await ${c.name}.InvokeAsync();`);
            else L.push(`        await ${c.name}.InvokeAsync(${c.call.slice('value:'.length)});`);
        }
        L.push('    }');
    }
    return L;
}

/**
 * The companion of a hand-written ("existing") component (#1407): the mapping entries marked "extra": true, generated as a partial class beside the hand-written
 * razor. Parameters, handlers and one OnParametersSet that adds the extra attributes and event handlers to Splat (the caller's own attributes still win); the razor changes nothing.
 */
export function renderExtras(m, mappingName, ns, className, hook) {
    const live = [...m.handlers.values()].filter(h => h.updates.length || h.callbacks.length);
    const cs = e => (e.startsWith('@(') && e.endsWith(')') ? e.slice(2, -1) : e.slice(1));
    const L = ['// Generated by ' + GENERATOR + ` from the "extra" entries of blazor/mappings/${mappingName}.json (the hand-written component keeps only its logic). Do not edit.`, '',
        'using System.Text.Json;', 'using Microsoft.AspNetCore.Components;', 'using Microsoft.AspNetCore.Components.Web;', '', `namespace ${ns};`, '', `public partial class ${className}`, '{'];
    // `extrasHook` (a mapping key): the hand-written component already overrides OnParametersSet, so the companion writes a private method of that name, which that override calls.
    L.push(...paramLines(m), '', ...(hook ? [`    private void ${hook}()`, '    {'] : ['    /// <inheritdoc />', '    protected override void OnParametersSet()', '    {', '        base.OnParametersSet();']),
        '        var handlers = new Dictionary<string, object>();',
        // A handler that only raises callbacks is attached only while the host listens (a native input event is a round trip per keystroke on Blazor Server); one that binds a parameter always is.
        ...live.map(h => `        ${h.updates.length ? '' : `if (${h.callbacks.map(c => `${c.name}.HasDelegate`).join(' || ')}) `}handlers[${lit(h.attr)}] = EventCallback.Factory.Create<${h.args}>(this, ${handlerName(h)});`),
        '        Splat = PkExtras.Merge(Splat, new Dictionary<string, object?>', '        {', ...m.attrs.map(a => `            [${lit(a.attr)}] = ${cs(a.expr)},`), '        }, handlers);', '    }');
    L.push(...handlerLines(m, live), '}', '');
    return L.join('\n');
}

/** The one helper every companion calls: extras never replace what the caller or the component already put on the element; an unset (null or false) value leaves its attribute off. */
export function renderExtrasHelper() {
    return `// Generated by ${GENERATOR}. Do not edit.
namespace PlainKit.Blazor;

internal static class PkExtras
{
    internal static Dictionary<string, object> Merge(Dictionary<string, object> splat, Dictionary<string, object?> attributes, Dictionary<string, object> handlers)
    {
        var merged = new Dictionary<string, object>();
        foreach (var (name, value) in attributes) if (value is not null && value is not false) merged[name] = value;
        foreach (var (name, value) in handlers) merged[name] = value;
        foreach (var (name, value) in splat) merged[name] = value;
        return merged;
    }
}
`;
}
const slotName = c => '_' + c.prop;
const handlerName = h => 'Handle' + pascal(h.attr.replace(/^on/, ''));

export function renderEnums(enums) {
    const L = ['// Generated by ' + GENERATOR + ' from the element API and blazor/mappings. Do not edit.', '', 'namespace PlainKit.Blazor;', ''];
    const list = [...enums.values()].sort((a, b) => a.name.localeCompare(b.name));
    for (const e of list) {
        L.push(`/// <summary>The values of the ${esc(e.owners.join(', '))} parameter${e.owners.length > 1 ? 's' : ''} that use it. Each member is one attribute value of the element.</summary>`, `public enum ${e.name}`, '{');
        for (const m of e.members) L.push(`    /// <summary><c>${esc(m.value)}</c></summary>`, `    ${m.name},`);
        L.push('}', '');
    }
    L.push('internal static class PkGeneratedEnumAttributes', '{');
    for (const e of list) {
        L.push(`    internal static string ToAttr(this ${e.name} value) => value switch`, '    {');
        for (const m of e.members) L.push(`        ${e.name}.${m.name} => ${lit(m.value)},`);
        L.push('        _ => throw new ArgumentOutOfRangeException(nameof(value)),', '    };', '');
        if (e.parse) {
            // the reverse, for a two-way bound enum parameter: the wire string the element reports back to the member (null when it is not one)
            L.push(`    internal static ${e.name}? To${e.name}(this string? value) => value switch`, '    {');
            for (const m of e.members) L.push(`        ${lit(m.value)} => ${e.name}.${m.name},`);
            L.push('        _ => null,', '    };', '');
        }
    }
    if (list.length) L.pop();
    L.push('}');
    return L.join('\n') + '\n';
}

export function renderEvents(events, names) {
    const list = [...events.values()].sort((a, b) => a.args.localeCompare(b.args));
    const L = ['// Generated by ' + GENERATOR + ' from the element API and blazor/mappings. Do not edit.', '', 'using System.Text.Json;', 'using Microsoft.AspNetCore.Components;', '', 'namespace PlainKit.Blazor;', ''];
    L.push('/// <summary>A file the user chose or dropped, as the element reports it. The bytes stay in the browser: read a file with the Blazor <c>InputFile</c> component.</summary>', 'public sealed class PkFileInfo', '{',
        '    /// <summary>The file name.</summary>', '    public string? Name { get; set; }', '',
        '    /// <summary>The size in bytes.</summary>', '    public long? Size { get; set; }', '',
        '    /// <summary>The MIME type the browser reported.</summary>', '    public string? Type { get; set; }', '}', '');
    for (const e of list) {
        L.push(`/// <summary>The detail of <c>${e.name}</c>, raised by ${esc(e.owners.join(', '))}. A field is set only when the element sends it.</summary>`, `public class ${e.args} : EventArgs`, '{');
        [...e.fields.values()].forEach((f, i) => { if (i) L.push(''); L.push(`    /// <summary>The <c>${esc(f.key)}</c> field of the detail (<c>${esc(f.type)}</c>).</summary>`, `    public ${f.cs} ${f.prop} { get; set; }`); });
        L.push('}', '');
    }
    L.push('/// <summary>Registers every pk-* custom event of every element with Blazor (an <c>[EventHandler]</c> each), so <c>@onpk-...</c> works on a component and on a raw element such as <c>&lt;pk-table @onpk-sort="..."&gt;</c>; the browser side is <c>PlainKit.Blazor.lib.module.js</c>.</summary>');
    const argsOf = new Map(list.map(e => [e.name, e.args]));
    for (const n of [...names].sort()) L.push(`[EventHandler(${lit('on' + n)}, typeof(${argsOf.get(n) ?? 'EventArgs'}), enableStopPropagation: true, enablePreventDefault: true)]`);
    L.push('// The Razor compiler only discovers [EventHandler] attributes on a class named exactly EventHandlers (import the namespace: @using PlainKit.Blazor).', 'public static class EventHandlers', '{', '}');
    return L.join('\n') + '\n';
}

export function renderModule(names) {
    const list = [...names].sort();
    return `// Generated by ${GENERATOR} from the element API and blazor/mappings. Do not edit.
// A Razor class library initializer: Blazor loads it by name and calls it once it has started. It registers every pk-* custom event of every
// element (not only the ones a component listens for), so @onpk-... works in raw markup too (<pk-table @onpk-sort="...">): Blazor listens for the
// event and hands the handler its detail as a plain object. EventHandlers (PkGeneratedEvents.cs; the Razor compiler only finds a class NAMED EventHandlers) maps each one to its PkXxxEventArgs type.
const events = [
${list.map(n => `    '${n}',`).join('\n')}
];

// The detail, made safe to serialize: files become { name, size, type }, DOM nodes are dropped, depth is capped.
function plain(v, depth = 0) {
    if (v === null || v === undefined || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v ?? undefined;
    if (typeof File !== 'undefined' && v instanceof File) return { name: v.name, size: v.size, type: v.type };
    if (typeof Node !== 'undefined' && v instanceof Node) return undefined;
    if (depth > 4) return undefined;
    if (Array.isArray(v)) return v.map(x => plain(x, depth + 1));
    if (typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x, depth + 1)]));
    return undefined;
}

// A selection is the ids of the rows, and every id of a big table would travel back in one SignalR message (SignalR closes the circuit above
// MaximumReceiveMessageSize, 32 KB: about 800 GUIDs, 5,000 numbers). A PkTable or PkDataTable component marks its element with data-pk-ranges; the selection of such
// a pk-table (or the table inside a pk-data-table, whose scope and query go along) then goes as runs of row indexes ([first, last, first, last, ...] into its rows, so select all is one run) with the row count and the first and
// last row id as a check. PkTable turns it back into ids from the rows it sent. Any other pk-select, and a selection that names a row the element does not have, goes as is.
function compact(e, d) {
    const el = e.target, sel = d && d.selected;
    if (!Array.isArray(sel) || sel.length < 64 || !el || !el.hasAttribute || !el.hasAttribute('data-pk-ranges')) return d;
    const rows = el.rows ?? el.part?.('table')?.rows;
    if (!Array.isArray(rows)) return d;
    const key = el.rowKey || 'id', at = new Map();
    rows.forEach((r, i) => at.set(String(r && r[key] !== undefined && r[key] !== null ? r[key] : i), i));
    const ix = [];
    for (const id of sel) { const i = at.get(String(id)); if (i === undefined) return d; ix.push(i); }
    ix.sort((a, b) => a - b);
    const ranges = [];
    for (const i of ix) { const n = ranges.length; if (n && ranges[n - 1] === i - 1) ranges[n - 1] = i; else ranges.push(i, i); }
    const idAt = i => String(rows[i][key] !== undefined && rows[i][key] !== null ? rows[i][key] : i);
    return { ranges, rowCount: rows.length, firstId: idAt(0), lastId: idAt(rows.length - 1), scope: d.scope, query: d.query };
}

function register(blazor) {
    for (const name of events) {
        try { blazor.registerCustomEventType(name, { createEventArgs: e => { const d = plain(name === 'pk-select' ? compact(e, e.detail) : e.detail); return d && typeof d === 'object' && !Array.isArray(d) ? d : {}; } }); }
        catch { /* registered already (the page started Blazor twice, or registered it itself): the existing registration stays */ }
    }
}

export function afterStarted(blazor) { register(blazor); }
export function afterWebStarted(blazor) { register(blazor); }
`;
}


/**
 * The members PkFieldDef (what the element reads) and PkFieldSpec<TItem> (what the app writes) share, from `fieldMembers` of blazor/mappings/field-group.json:
 * both records get the property, and PkFieldGroupMembers.Pass copies spec to def. A new member of the field-group meta is one mapping entry, not three hand edits.
 */
function renderFieldMembers(members, specMembers = [], factories = []) {
    const prop = m => [`    /// <summary>${esc(m.doc)}</summary>`, ...(m.json ? [`    [System.Text.Json.Serialization.JsonPropertyName("${m.json}")]`] : []), `    public ${m.type} ${m.name} { get; init; }`];
    const L = ['// Generated by ' + GENERATOR + ' from fieldMembers in blazor/mappings/field-group.json. Do not edit.', 'using Microsoft.AspNetCore.Components;', '', 'namespace PlainKit.Blazor;', ''];
    L.push('public sealed partial record PkFieldDef', '{', ...members.flatMap(prop), '}', '');
    // specMembers exist on the typed spec only (they mention TItem); fieldFactories are static helpers that build a spec: `init` is their object initializer.
    const factory = f => [`    /// <summary>${esc(f.doc)}</summary>`, `    public static PkFieldSpec<TItem> ${f.name}(string key, string label, ${f.params}) => new()`, '    {', '        Key = key,', '        Label = label,', ...f.init.map(i => `        ${i},`), '    };'];
    L.push('public sealed partial record PkFieldSpec<TItem>', '{', ...[...members, ...specMembers].flatMap(prop), ...factories.flatMap(factory), '}', '');
    L.push('internal static class PkFieldGroupMembers', '{', '    /// <summary>The def with every shared member copied from the spec; the caller overrides the ones it computes.</summary>',
        '    internal static PkFieldDef Pass<TItem>(PkFieldSpec<TItem> f) => new()', '    {', '        Key = f.Key,', '        Label = f.Label,',
        ...members.map(m => `        ${m.name} = f.${m.name},`), '    };', '}', '');
    return L.join('\n');
}

/**
 * The table column records and their enums (#1580), from the `columns` description of core/elements/table/table.meta.json (the single list of what a column
 * may carry) and `columnMembers`/`columnEnums` of blazor/mappings/table.json (the C# type and the words). The meta and the mapping must name the same keys
 * and the same enum values, or the generator stops: a new column property is one meta edit plus one mapping entry, never a hand edit of a record.
 */
function renderTableColumn(api, mapping) {
    const text = api.find(e => e.tag === 'pk-table')?.props?.find(p => p.name === 'columns')?.description ?? '';
    const list = /\{ key, label, ([^}]*)\}\[\]/.exec(text)?.[1];
    if (!list) throw new Error('table.meta.json: the columns description no longer starts with "{ key, label, ... }[]"');
    const listed = new Map(list.split(/,\s*(?![^()]*\))/).filter(Boolean).map(x => { const [k, v] = x.trim().split('?: '); return [k.replace(/\?$/, ''), v?.split('|')]; }));
    const members = mapping.columnMembers, enums = mapping.columnEnums;
    const have = members.map(m => m.json ?? m.name[0].toLowerCase() + m.name.slice(1)).filter(k => k !== 'key' && k !== 'label');
    const missing = [...listed.keys()].filter(k => !have.includes(k)), extra = have.filter(k => !listed.has(k));
    if (missing.length || extra.length) throw new Error(`blazor/mappings/table.json columnMembers disagree with the columns description of table.meta.json: missing ${missing.join(', ') || '-'}, not in the meta ${extra.join(', ') || '-'}`);
    const L = ['// Generated by ' + GENERATOR + ' from the columns description of core/elements/table/table.meta.json and columnMembers in blazor/mappings/table.json. Do not edit.',
        'using System.Text.Json;', 'using System.Text.Json.Serialization;', '', 'namespace PlainKit.Blazor;', ''];
    for (const [name, e] of Object.entries(enums)) {
        const values = listed.get(e.key);
        if (!values) throw new Error(`columnEnums.${name}: the meta lists no values for ${e.key}`);
        const noDoc = values.filter(v => !(v in e.members)), stale = Object.keys(e.members).filter(v => !values.includes(v));
        if (noDoc.length || stale.length) throw new Error(`columnEnums.${name} disagrees with the meta: undocumented ${noDoc.join(', ') || '-'}, not in the meta ${stale.join(', ') || '-'}`);
        L.push(`/// <summary>${esc(e.doc)}</summary>`, `[JsonConverter(typeof(JsonStringEnumConverter<${name}>))]`, `public enum ${name}`, '{');
        for (const v of values) L.push(`    /// <summary>${esc(e.members[v])}</summary>`, `    [JsonStringEnumMemberName(${lit(v)})] ${pascal(v)},`);
        L.push('}', '');
    }
    const ignore = m => (m.type.endsWith('?') ? 'WhenWritingNull' : m.type === 'bool' ? 'WhenWritingDefault' : null);
    const prop = (m, typed) => [`    /// <summary>${esc(typed && m.typedDoc ? m.typedDoc : m.doc)}</summary>`, ...(ignore(m) && !typed ? [`    [JsonIgnore(Condition = JsonIgnoreCondition.${ignore(m)})]`] : []),
        `    public ${m.type} ${m.name} { get; init; }${m.init ? ' = ' + m.init + ';' : ''}`];
    L.push('/// <summary>A column of a <c>pk-table</c>.</summary>', '/// <remarks>Sent to the element\'s <c>columns</c> attribute (JSON, camelCase).</remarks>',
        'public sealed record PkTableColumn', '{', ...members.flatMap(m => prop(m, false)), '}', '');
    L.push('/// <summary>', '/// A typed column of a <see cref="PkTable{TItem}"/>: the JSON column of <see cref="PkTableColumn"/> plus what fills its cells. A cell shows, in this order: the <see cref="Cell"/> template',
        '/// (rendered into the element\'s <c>cell-&lt;rowId&gt;-&lt;key&gt;</c> slot), else the text <see cref="Text"/> returns, else the property of the item that <see cref="Key"/> names (any casing).',
        '/// The key is used exactly as given everywhere: in the column definition, the row, the cell slot and the keys of <c>Sort</c>, <c>OnSort</c>, <c>Filters</c> and <c>PkListRequest.SortKey</c>.', '/// </summary>',
        '/// <typeparam name="TItem">The type of a row.</typeparam>', 'public sealed partial record PkTableColumn<TItem>', '{', ...members.flatMap(m => prop(m, true)), '',
        '    // Text fills the row under Key verbatim (the same key the column definition carries); PkTableRows.Serialize adds the property fallback.',
        '    internal PkTableColumn ToColumn() => new()', '    {', ...members.map(m => `        ${m.name} = ${m.copy ?? m.name},`), '    };', '}', '');
    L.push(...tableBound());
    return L.join('\n') + '\n';
}

/** PkTableBound: the min or max of a column, a number for a number editor and an ISO 8601 date string for a date editor. */
function tableBound() {
    return ['/// <summary>The <c>Min</c> or <c>Max</c> of a <see cref="PkTableColumn"/>: a number (a number editor) or an ISO 8601 date such as <c>2026-01-07</c> (a date editor). Assign a number, a <see cref="DateOnly"/> or a string; each converts implicitly.</summary>',
        '[JsonConverter(typeof(PkTableBoundConverter))]', 'public readonly record struct PkTableBound(object Value)', '{',
        '    /// <summary>A numeric bound.</summary>', '    public static implicit operator PkTableBound(double value) => new(value);',
        '    /// <summary>A date bound, written as <c>yyyy-MM-dd</c>.</summary>', '    public static implicit operator PkTableBound(DateOnly value) => new(value.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture));',
        '    /// <summary>A bound as text (an ISO 8601 date).</summary>', '    public static implicit operator PkTableBound(string value) => new(value);',
        '    /// <inheritdoc />', '    public override string ToString() => System.FormattableString.Invariant($"{Value}");', '}', '',
        'internal sealed class PkTableBoundConverter : JsonConverter<PkTableBound>', '{',
        '    public override PkTableBound Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) => reader.TokenType == JsonTokenType.Number ? reader.GetDouble() : reader.GetString() ?? "";',
        '    public override void Write(Utf8JsonWriter writer, PkTableBound value, JsonSerializerOptions options) { if (value.Value is double d) writer.WriteNumberValue(d); else writer.WriteStringValue((string)value.Value); }', '}'];
}

/**
 * The module manifest DTOs (#364) from core/js/app/manifest.schema.json, the single source: PkModuleManifest and its nav, route and footer records, with FromJson
 * (unknown members are an error, like readManifest) and the id check. Nothing is hand-written.
 */
export function renderManifest(schema) {
    const defs = schema.$defs ?? {};
    const name = ref => ({ navItem: 'PkManifestNavItem', route: 'PkManifestRoute', footer: 'PkManifestFooter', footerLink: 'PkManifestFooterLink', contribution: 'PkManifestContribution' })[ref.split('/').pop()];
    const type = p => (p.$ref ? name(p.$ref) : p.type === 'array' ? `IReadOnlyList<${type(p.items)}>` : p.type === 'number' ? 'double' : 'string');
    const record = (n, def, doc, extra = []) => {
        const L = [`/// <summary>${esc(doc)}</summary>`, `public sealed record ${n}`, '{'];
        for (const [k, p] of Object.entries(def.properties)) {
            const req = (def.required ?? []).includes(k);
            if (p.description) L.push(`    /// <summary>${esc(p.description)}</summary>`);
            L.push(`    public ${req ? 'required ' : ''}${type(p)}${req ? '' : '?'} ${pascal(k)} { get; init; }`);
        }
        return [...L, ...extra, '}', ''];
    };
    const idRule = schema.properties.id.pattern;
    const from = ['', '    private static readonly System.Text.Json.JsonSerializerOptions Options = new(System.Text.Json.JsonSerializerDefaults.Web) { UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow };',
        `    private static readonly System.Text.RegularExpressions.Regex IdPattern = new(${lit(idRule)});`, '',
        '    /// <summary>Reads manifest JSON (the schema in core/js/app/manifest.schema.json); throws for an unknown member or an id the SDK would refuse.</summary>',
        '    public static PkModuleManifest FromJson(string json)',
        '    {', '        var m = System.Text.Json.JsonSerializer.Deserialize<PkModuleManifest>(json, Options) ?? throw new System.Text.Json.JsonException("manifest is null");',
        '        if (!IdPattern.IsMatch(m.Id)) throw new System.Text.Json.JsonException($"module id {m.Id} must match {IdPattern}");', '        return m;', '    }'];
    return ['// Generated by ' + GENERATOR + ' from core/js/app/manifest.schema.json. Do not edit.', '', 'namespace PlainKit.Blazor;', '',
        ...record('PkModuleManifest', schema, schema.description, from), ...record('PkManifestNavItem', defs.navItem, 'A side nav entry.'),
        ...record('PkManifestRoute', defs.route, 'A module-relative route.'), ...record('PkManifestFooter', defs.footer, 'A module footer.'),
        ...record('PkManifestFooterLink', defs.footerLink, 'A footer link.'), ...record('PkManifestContribution', defs.contribution, 'A dashboard widget the module offers.')].join('\n');
}

/** The records of the row actions surface (#2046): the action item of `rowActions` and the typed args of OnRowAction. Nothing is hand-written. */
export function renderRowActionTypes() {
    const ignore = '[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ';
    return ['// Generated by ' + GENERATOR + ' from rowActionTypes in blazor/mappings/data-table.json. Do not edit.', 'using System.Text.Json.Serialization;', '', 'namespace PlainKit.Blazor;', '',
        '/// <summary>The words of a confirmation a <see cref="PkRowAction"/> asks for before it is raised; <c>{title}</c> in the text stands for the row title.</summary>',
        `public sealed record PkRowActionConfirm(${ignore}string? Heading = null, ${ignore}string? Message = null, ${ignore}string? ConfirmLabel = null);`, '',
        '/// <summary>One action of the icon column of a <c>PkDataTable</c> or <c>PkListPage</c> (<c>RowActions</c>), the shared action item of the title bar. The own state of a row (disabled, hidden, a hint) is the row property <c>_actions</c>, keyed by <see cref="Key"/>. <see cref="Confirm"/> is true, false or a <see cref="PkRowActionConfirm"/> (a <c>warn</c> action asks by default).</summary>',
        `public sealed record PkRowAction(string Key, string Label, ${ignore}string? Icon = null, ${ignore}string? Variant = null, ${ignore}bool? Disabled = null, ${ignore}string? Group = null, ${ignore}string? Hint = null, ${ignore}object? Confirm = null);`, '',
        '/// <summary>A row action was pressed (and confirmed, when it asks).</summary>', '/// <typeparam name="TItem">The type of a row.</typeparam>', '/// <param name="Key">The key of the <see cref="PkRowAction"/>.</param>', '/// <param name="Id">The row id, as <c>IdOf</c> gave it.</param>', '/// <param name="Item">The item of that row.</param>',
        'public sealed record PkRowActionArgs<TItem>(string Key, string Id, TItem Item);', ''].join('\n');
}

/** The page action item (#1943): a record of the `shape` entry on a `config` prop of an element's meta.json (core/pages/list-page), nothing hand-written. */
export function renderActionTypes(shape) {
    const ignore = '[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ';
    const cs = { string: 'string', boolean: 'bool' };
    const fields = shape.fields.map(f => `${f.required ? '' : ignore}${cs[f.type] ?? 'string'}${f.required ? '' : '?'} ${pascal(f.name)}${f.required ? '' : ' = null'}`);
    return ['// Generated by ' + GENERATOR + ' from the shape of the config prop in core/pages/list-page/list-page.meta.json. Do not edit.', 'using System.Text.Json.Serialization;', '', 'namespace PlainKit.Blazor;', '',
        `/// <summary>${shape.doc}</summary>`, `public sealed record ${shape.name}(${fields.join(', ')});`, ''].join('\n');
}

// ---------------------------------------------------------------- the whole run

/**
 * Everything the generator writes: Map(relative path from the repository root -> LF text), plus the report.
 * `mappings` is { name: mapping }, `handWritten` the component names that already exist as .razor files by hand.
 */
export function generate(api, mappings, handWritten = new Set(), types = new Set(), handInfo = new Map(), schema = null, pkgs = null, handExtras = new Map()) {
    const options = extraOptions(pkgs), optionOf = new Map(options.flatMap(o => o.tags.map(t => [t, o.name])));
    const byTag = new Map(api.map(e => [e.tag, e]));
    // The records of rowActionTypes are generated (renderRowActionTypes), so a JSON parameter may name them.
    if (mappings['data-table']?.rowActionTypes) types = new Set([...types, 'PkRowAction', 'PkRowActionConfirm']);
    const actionShape = mappings['list-page']?.actionTypes ? byTag.get('pk-list-page')?.props.find(x => x.shape)?.shape : null;
    if (mappings['list-page']?.actionTypes && !actionShape) throw new Error('list-page.json asks for actionTypes but no prop of pk-list-page has a shape in its meta.json');
    if (actionShape) types = new Set([...types, actionShape.name]);
    const reg = { enums: new Map(), events: new Map(), eventNames: new Set(), types };
    const files = new Map();
    const moved = [], genericMoved = [], generated = [], skipped = [], todo = [], notGenerated = [];
    let usesExtras = false;
    for (const name of Object.keys(mappings).sort()) {
        const mapping = mappings[name];
        const el = byTag.get('pk-' + name);
        if (!el) throw new Error(`blazor/mappings/${name}.json has no element pk-${name} in api.json`);
        if (mapping.component !== pkName(el.tag)) throw new Error(`${name}: component ${mapping.component} is not ${pkName(el.tag)}`);
        const hand = handWritten.has(mapping.component);
        if (hand && !mapping.existing) throw new Error(`${mapping.component} exists by hand in Components/ but blazor/mappings/${name}.json is not marked "existing": true; mark it so the generator skips it`);
        if (mapping.existing) {
            if (optionOf.has(el.tag)) throw new Error(`${mapping.component}: its element belongs to the ${optionOf.get(el.tag)} extra (packages.json) but the component is kept by hand: add [PkRequiresExtra(PkExtra.${pascal(optionOf.get(el.tag))})] to it`);
            skipped.push({ component: mapping.component, tag: el.tag, reason: hand ? 'hand-written in Components/' : 'existing: true in the mapping (kept by hand, not in this package yet)', handWritten: hand });
            // A hand-written component listens for the element's pk-* events too: register them (and their args classes) so Blazor delivers them.
            // Only the event registry is shared; the model itself is thrown away.
            if (hand) {
                // It lives in its tier's namespace like a generated one (#768): the file's own @namespace must say so. A generic component cannot be aliased (a using alias names a closed type).
                const ns = tierNamespace(el), info = handInfo.get(mapping.component);
                if (info && info.namespace !== ns) throw new Error(`${mapping.component}: Components/${mapping.component}.razor says @namespace ${info.namespace} but its element is of the ${el.tier} tier: change it to @namespace ${ns}`);
                if (ns !== TIER_NAMESPACES.element) (info?.generic ? genericMoved : moved).push({ component: mapping.component, ns });
            }
            if (hand) modelElement(el, mapping, { enums: new Map(), events: reg.events, eventNames: reg.eventNames, types });
            // `extra`: true on a parameter entry: the generator writes it into a partial companion of the hand-written class (#1407), so the razor does not grow.
            const extras = mapping.params.filter(p => p.extra === true);
            if (extras.length) {
                const info = handInfo.get(mapping.component);
                if (!hand || !info) throw new Error(`${mapping.component}: "extra" entries need the component to exist by hand in Components/ (it is generated otherwise)`);
                const m = modelElement(el, { component: mapping.component, params: extras.map(({ extra, declared, ...p }) => p) }, reg);
                // `declared`: true: the hand-written component already has the parameter and sends its attribute; only its bind (the Changed callback and the handler) is generated.
                const own = extras.filter(p => p.declared === true);
                m.params = m.params.filter(d => !own.some(p => p.name === d.name));
                m.attrs = m.attrs.filter(a => !own.some(p => kebab(p.prop) === a.attr));
                files.set(`${mapping.component}.Extra.cs`, renderExtras(m, name, tierNamespace(el), mapping.component + (info.typeparam ? `<${info.typeparam}>` : ''), mapping.extrasHook));
                todo.push(...m.todo);
                notGenerated.push(...m.notGenerated);
                usesExtras = true;
            }
            continue;
        }
        const m = modelElement(el, mapping, reg);
        m.extra = optionOf.get(el.tag);
        const ns = tierNamespace(el);
        files.set(`${mapping.component}.razor`, renderComponent(m, name, ns));
        if (ns !== TIER_NAMESPACES.element) (mapping.typeparam ? genericMoved : moved).push({ component: mapping.component, ns });
        generated.push({ component: mapping.component, tag: el.tag, parameters: m.params.length });
        todo.push(...m.todo);
        notGenerated.push(...m.notGenerated);
    }
    // Every pk-* event of every element is registered and mapped, not only the ones a component listens for: raw markup such as
    // <pk-table @onpk-sort="..."> needs the [EventHandler] class and the browser-side registration too (issue #49).
    for (const el of api) for (const e of el.events ?? []) if (e.name.startsWith('pk-')) noteEventInto(reg, eventModel(e), pkName(el.tag));
    const extra = [...api].filter(e => !(e.tag.replace(/^pk-/, '') in mappings));
    if (extra.length) throw new Error(`elements without a mapping: ${extra.map(e => e.tag).join(', ')}`);
    moved.sort((a, b) => a.component.localeCompare(b.component));
    if (usesExtras) files.set('PkExtras.cs', renderExtrasHelper());
    files.set('PkGeneratedAliases.cs', renderAliases(moved));
    files.set('PlainKit.Blazor.targets', renderTargets(moved, options));
    // Hand-written components of an extra (handwritten.json "extra"): the attribute goes on a generated partial declaration, so the .razor and the hand-written budgets stay as they are.
    if (handExtras.size) {
        const names = new Set(options.map(o => o.name));
        const parts = [...handExtras].sort(([a], [b]) => a.localeCompare(b)).map(([component, extra]) => {
            const info = handInfo.get(component);
            if (!info || info.generic) throw new Error(`handwritten.json: ${component} has "extra": "${extra}" but is not a hand-written, non-generic component in Components/`);
            if (!names.has(extra)) throw new Error(`handwritten.json: ${component} names the extra "${extra}", which no package in packages.json has as blazorOption`);
            return `namespace ${info.namespace}\n{\n    [PkRequiresExtra(PkExtra.${pascal(extra)})]\n    public partial class ${component} { }\n}`;
        });
        files.set('PkExtraRequirements.cs', `// Generated by ${GENERATOR} from blazor/handwritten.json ("extra"). Do not edit.\nusing PlainKit.Blazor;\n\n${parts.join('\n\n')}\n`);
    }
    if (options.length) { files.set('PkExtra.cs', renderExtraEnum(options)); files.set('plainkit.extras.json', renderExtrasJson(options)); }
    if (mappings['field-group']?.fieldMembers) files.set('PkFieldGroupMembers.cs', renderFieldMembers(mappings['field-group'].fieldMembers, mappings['field-group'].specMembers, mappings['field-group'].fieldFactories));
    if (mappings.table?.columnMembers) files.set('PkTableColumn.cs', renderTableColumn(api, mappings.table));
    if (mappings['data-table']?.rowActionTypes) files.set('PkRowAction.cs', renderRowActionTypes());
    if (actionShape) files.set('PkAction.cs', renderActionTypes(actionShape));
    if (schema) files.set('PkModuleManifest.cs', renderManifest(schema));
    files.set('PkGeneratedEnums.cs', renderEnums(reg.enums));
    files.set('PkGeneratedEvents.cs', renderEvents(reg.events, reg.eventNames));
    const manifest = {
        generator: GENERATOR,
        note: 'Generated. Lists what was generated and what was not, so a change to either shows in review; node scripts/generate-blazor.mjs --check compares it.',
        generated: generated.map(g => g.component),
        movedGeneric: genericMoved.map(g => `${g.ns}.${g.component}`),
        skipped,
        enums: [...reg.enums.values()].map(e => ({ name: e.name, members: e.members.map(x => x.name), usedBy: e.owners })).sort((a, b) => a.name.localeCompare(b.name)),
        events: [...reg.eventNames].sort(),
        typesToDefine: todo.sort((a, b) => (a.component + a.param).localeCompare(b.component + b.param)),
        notGenerated: notGenerated.sort((a, b) => (a.component + a.param).localeCompare(b.component + b.param)),
    };
    files.set('generated.manifest.json', JSON.stringify(manifest, null, 2) + '\n');
    return { files, moduleText: renderModule(reg.eventNames), report: { generated, skipped, todo, notGenerated, enums: reg.enums.size, events: reg.eventNames.size } };
}

/** "arrow-left" -> "ArrowLeft"; a leading digit is not a C# identifier start, so "3d-rotate" -> "V3dRotate". */
export function iconMember(name) { const p = pascal(name); return /^[0-9]/.test(p) ? 'V' + p : p; }

/** Generated/PkIconName.cs: one const string per symbol of the icon sprite (core/icons/icons.json), so a mistyped icon name is a compile error. */
export function renderIconNames(names) {
    const seen = new Map();
    const lines = [];
    for (const n of names) {
        const m = iconMember(n);
        if (!m || seen.has(m)) throw new Error('icon names "' + (seen.get(m) ?? n) + '" and "' + n + '" both become PkIconName.' + m + ': rename one icon');
        seen.set(m, n);
        lines.push('    /// <summary>The "' + n + '" icon.</summary>\n    public const string ' + m + ' = ' + lit(n) + ';');
    }
    return '// Generated by ' + GENERATOR + ' from core/icons/icons.json. Do not edit.\nnamespace PlainKit.Blazor;\n\n/// <summary>The names of the icons in the plainkit.icons sprite. Pass one to <c>Name</c>, <c>IconName</c> or any icon parameter; the parameters stay strings, so a custom icon name still works.</summary>\npublic static class PkIconName\n{\n' + lines.join('\n') + '\n}\n';
}

export const crlf = s => s.replace(/\r?\n/g, '\r\n');

/** component name -> extra name, from the "extra" field of blazor/handwritten.json (a hand-written wrapper of an optional package, such as the tools). */
function handExtras() {
    const j = JSON.parse(fs.readFileSync(path.join(root, 'blazor', 'handwritten.json'), 'utf8'));
    return new Map(Object.entries(j.files).filter(([f, v]) => v.extra && /^Components\/[^/]+\.razor$/.test(f)).map(([f, v]) => [path.basename(f, '.razor'), v.extra]));
}

export function load() {
    const api = JSON.parse(fs.readFileSync(paths.api, 'utf8'));
    const mappings = Object.fromEntries(fs.readdirSync(paths.mappings).filter(f => f.endsWith('.json')).sort().map(f => [f.replace(/\.json$/, ''), JSON.parse(fs.readFileSync(path.join(paths.mappings, f), 'utf8'))]));
    const handWritten = new Set(fs.existsSync(paths.components) ? fs.readdirSync(paths.components).filter(f => f.endsWith('.razor') && !f.startsWith('_')).map(f => f.replace(/\.razor$/, '')) : []);
    const handInfo = new Map([...handWritten].map(n => {
        const text = fs.readFileSync(path.join(paths.components, n + '.razor'), 'utf8');
        return [n, { namespace: /^@namespace\s+(\S+)/m.exec(text)?.[1] ?? 'PlainKit.Blazor', generic: /^@typeparam\s/m.test(text), typeparam: /^@typeparam\s+(\S+)/m.exec(text)?.[1] }];
    }));
    const result = generate(api, mappings, handWritten, knownTypes(paths.package), handInfo, JSON.parse(fs.readFileSync(paths.schema, 'utf8')), loadPackages(root), handExtras());
    if (!fs.existsSync(paths.icons)) throw new Error('core/icons/icons.json does not exist: run node scripts/bootstrap.mjs first');
    result.files.set('PkIconName.cs', renderIconNames(JSON.parse(fs.readFileSync(paths.icons, 'utf8')).names));
    return result;
}

/** The files as they belong on disk: absolute path -> CRLF text. */
export function outputs(result) {
    const out = new Map();
    for (const [f, text] of result.files) out.set(path.join(paths.generated, f), crlf(text));
    out.set(paths.module, crlf(result.moduleText));
    return out;
}

/** What differs between the outputs and the disk: missing, changed, or extra files in Generated/. */
export function differences(out) {
    const d = [];
    for (const [f, text] of out) {
        const rel = path.relative(root, f).replaceAll('\\', '/');
        if (!fs.existsSync(f)) d.push(`missing: ${rel}`);
        else if (fs.readFileSync(f, 'utf8') !== text) d.push(`changed: ${rel}`);
    }
    if (fs.existsSync(paths.generated)) for (const f of fs.readdirSync(paths.generated)) if (!out.has(path.join(paths.generated, f))) d.push(`extra: blazor/src/PlainKit.Blazor/Generated/${f}`);
    return d;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    if (!fs.existsSync(paths.api)) { console.error('core/dist/elements/api.json does not exist: run node scripts/bootstrap.mjs first'); process.exit(2); }
    let result;
    try { result = load(); } catch (e) { console.error(`generate-blazor: ${e.message}`); process.exit(2); }
    const out = outputs(result);
    const r = result.report;
    if (process.argv.includes('--list')) {
        console.log(`generated ${r.generated.length}: ${r.generated.map(g => g.component).join(' ')}`);
        console.log(`skipped ${r.skipped.length}: ${r.skipped.map(s => `${s.component} (${s.reason})`).join('; ')}`);
        console.log(`types to define (issue #9) ${r.todo.length}:\n${r.todo.map(t => `  ${t.component}.${t.param}: ${t.reason}`).join('\n')}`);
        console.log(`parameters not generated ${r.notGenerated.length}:\n${r.notGenerated.map(t => `  ${t.component}.${t.param}: ${t.reason}`).join('\n')}`);
    } else if (process.argv.includes('--check')) {
        const d = differences(out);
        if (d.length) { console.error(`the generated Blazor wrappers are out of date (${d.length} differences); run node scripts/generate-blazor.mjs\n${d.slice(0, 15).join('\n')}`); process.exit(1); }
        console.log(`Generated/ matches the API and the mappings (${r.generated.length} components, ${r.skipped.length} skipped)`);
    } else {
        fs.mkdirSync(paths.generated, { recursive: true });
        for (const f of fs.readdirSync(paths.generated)) if (!out.has(path.join(paths.generated, f))) fs.rmSync(path.join(paths.generated, f));
        for (const [f, text] of out) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
        console.log(`${r.generated.length} components generated, ${r.skipped.length} skipped, ${r.enums} enums, ${r.events} events, ${r.todo.length} types to define, ${r.notGenerated.length} parameters not generated`);
    }
}
