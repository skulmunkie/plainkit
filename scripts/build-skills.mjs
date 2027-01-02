// Builds the agent skills bundle for developer agents that build their own apps on Plainkit: dist-skills/<skill>/ (beside core, not in core/dist; Pages serves it at skills/) with a thin SKILL.md
// (the Claude Code wrapper: valid frontmatter, short workflows) and references/*.md (plain, format-neutral markdown, so other agent formats can
// be exported from the same files later, issue #36). Node only, no dependencies.
//
//   node scripts/build-skills.mjs           write dist-skills/ (the manifest of the Pages copy, with hashes, is written by scripts/skills-site.mjs)
//   node scripts/build-skills.mjs --check   change nothing; exit 1 when the skills on disk are stale (CI)
//
// Order: node core/tools/build.mjs, node scripts/generate-blazor.mjs, node scripts/build-skills.mjs, node scripts/publish-dist.mjs. The skills are not in core/dist, so they are in no package or SRI manifest of it.
//
// Everything in a skill is generated from a source of truth, nothing is invented: core/dist/elements/api.json (elements), blazor/mappings and
// Generated/generated.manifest.json plus the C# sources (Blazor), the sample folders (templates, patterns, layouts), the header comments of the tool
// modules and of js/log.js and js/invokers.js, tokens/tokens.css, PUBLISHING.md and the rules in STANDARDS.md. The only hand-written parts are the
// short workflows in scripts/skills/<skill>/SKILL.md, and scripts/tests/skills.test.mjs verifies every code sample in them and in the references.
// The version comes from core/VERSION and is stamped into every file, so a version bump regenerates the bundle.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pkName, kebab } from './generate-blazor.mjs';
import { loadSamples } from '../core/tools/build.mjs';
import { MODULES } from '../core/tools/modules-dist.mjs';
import { parseTokenBlocks } from '../core/js/theme.js';
import { loadBreakpoints } from '../core/tools/breakpoints.mjs';
import { RULES } from '../core/tools/audit/rules.mjs';
import { EXAMPLES, MANUALLY_TESTED } from '../core/tools/audit/examples.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, '..');
const core = path.join(root, 'core');
const pkg = path.join(root, 'blazor', 'src', 'PlainKit.Blazor');
export const SKILLS_DIR = path.join(root, 'dist-skills'); // generated, not in git, and not part of core/dist: Pages serves it at skills/ (scripts/build-pages.mjs), the release attaches it as plainkit-skills-<version>.zip
export const SKILL_NAMES = ['plainkit-sdk', 'plainkit-blazor'];
const GENERATOR = 'scripts/build-skills.mjs';

const lf = s => s.replace(/\r\n/g, '\n');
const read = f => lf(fs.readFileSync(f, 'utf8'));
const readJson = f => JSON.parse(read(f));
export const crlf = s => s.replace(/\r?\n/g, '\r\n');
const list = (dir, test = () => true) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(test).sort() : []);

// ---------------------------------------------------------------- markdown helpers

const cell = s => String(s ?? '').replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
const code = s => '`' + String(s).replace(/`/g, "'") + '`';
const fence = (lang, text) => '```' + lang + '\n' + String(text).replace(/\n+$/, '') + '\n```';
function table(head, rows) {
    if (!rows.length) return '';
    return [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map(r => `| ${r.map(cell).join(' | ')} |`)].join('\n');
}
const firstSentence = (s, max = 170) => { const t = String(s).replace(/\s+/g, ' ').trim(); const m = /^(.+?[.!?])(\s|$)/.exec(t); const x = m ? m[1] : t; return x.length > max ? x.slice(0, max - 1).trimEnd() + '…' : x; };
const showValue = v => (v === null ? 'null' : typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v));

// ---------------------------------------------------------------- sources

/** The element groups the API uses, folded into a few reference files (a new group not listed here gets a file of its own). */
export const GROUP_FILES = {
    'Form controls': 'form-controls', 'Forms & inputs': 'form-controls', 'Forms': 'form-controls', 'Form layout': 'form-layout',
    'Layout': 'layout', 'Layout & structure': 'layout', 'Containers': 'layout', 'Page types': 'layout',
    'Feedback': 'feedback', 'Feedback & status': 'feedback',
    'Data display': 'data-display', 'Media': 'data-display', 'Code': 'data-display',
    'Navigation': 'navigation', 'Actions': 'actions', 'Overlays': 'overlays',
};
export const groupSlug = g => GROUP_FILES[g] ?? g.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const GROUP_TITLES = { 'form-controls': 'Form controls', 'form-layout': 'Form layout', layout: 'Layout, structure and containers', feedback: 'Feedback and status', 'data-display': 'Data display, media and code', navigation: 'Navigation', actions: 'Actions', overlays: 'Overlays' };
const groupTitle = slug => GROUP_TITLES[slug] ?? slug;

const DOC_TAGS = /<\/?(summary|para|code|inheritdoc|remarks)\b[^>]*>/g;
const docCode = s => s.replace(/<see cref="([^"]+)"\s*\/>/g, (_, c) => c.replace(/^[A-Z]:/, '').replace(/^.*\./, '')).replace(/<paramref name="([^"]+)"\s*\/>/g, '$1').replace(/<c>(.*?)<\/c>/g, '`$1`');
const cleanDoc = s => docCode(docCode(lf(String(s))).replace(DOC_TAGS, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')).replace(/\s*\n\s*(\/\/\/)?\s*/g, ' ').replace(/\s+/g, ' ').trim();

/** Members of a C# type: the doc comment and the declaration line, from the text. */
export function csMembers(text, typeName) {
    const lines = lf(text).split('\n');
    const start = lines.findIndex(l => new RegExp(`^\\s*public\\b.*\\b(class|record|interface|enum|struct)\\s+${typeName}\\b`).test(l));
    if (start < 0) return [];
    let depth = 0, begun = false, doc = [];
    const out = [];
    for (let i = start; i < lines.length; i++) {
        const l = lines[i];
        const inside = begun && depth === 1;
        if (inside) {
            const t = l.trim();
            if (t.startsWith('///')) doc.push(t.replace(/^\/\/\/\s?/, ''));
            else if (t && !t.startsWith('[') && !t.startsWith('//')) {
                if (doc.length && !/inheritdoc/.test(doc.join('')) && !/^(internal|private|protected)\b/.test(t) && (/^public\b/.test(t) || /^[A-Za-z_][\w<>?,\s\[\]]*\s\w+\(.*\);$/.test(t) || /^[A-Z]\w*,?$/.test(t))) {
                    const m = /^(.+?)\s*(\{|=>|;|$)/.exec(t.replace(/\)\s*=>.*$/, ')'));
                    out.push({ decl: (m ? m[1] : t).replace(/[,;]$/, '').trim(), doc: cleanDoc(doc.join('\n').replace(/<\/?summary>/g, '')) });
                }
                doc = [];
            }
        }
        for (const ch of l) { if (ch === '{') { depth++; begun = true; } else if (ch === '}') depth--; }
        if (begun && depth === 0) break;
    }
    return out;
}

/** The [Parameter] members of a Razor component: { name, type, default, doc }. */
export function razorParams(text) {
    const src = lf(text);
    const out = [];
    // A parameter's doc is its <summary>, then an optional <remarks> line. A summary may not run past its own closing tag, or it swallows the
    // parameter before it (a parameter with a <remarks> line used to vanish and hand its text to the next one).
    const re = /(?:\/\/\/ <summary>((?:(?!<\/summary>)[\s\S])*)<\/summary>\s*\n(?:\s*\/\/\/ <remarks>((?:(?!<\/remarks>)[\s\S])*)<\/remarks>\s*\n)?\s*)?\[Parameter[^\]]*\]\s*public\s+(.+?)\s+(\w+)\s*\{\s*get;\s*set;\s*\}(?:\s*=\s*([^;]+);)?/g;
    for (const m of src.matchAll(re)) out.push({ name: m[4], type: m[3].trim(), default: m[5]?.trim() ?? null, doc: [m[1], m[2]].filter(Boolean).map(cleanDoc).join(' ') });
    return out;
}

/** The public enums of a C# file: { name, members[] }. */
export function csEnums(text) {
    const out = [];
    for (const m of lf(text).matchAll(/public enum (\w+)\s*\{([\s\S]*?)\n\}/g)) {
        out.push({ name: m[1], members: [...m[2].matchAll(/^\s*([A-Z]\w*),?\s*$/gm)].map(x => x[1]) });
    }
    return out;
}

/** The event-args classes of Generated/PkGeneratedEvents.cs: { name, event, raisedBy[], fields[{ name, type, doc }] }. */
export function csEventArgs(text) {
    const out = [];
    for (const m of lf(text).matchAll(/\/\/\/ <summary>The detail of <c>([\w-]+)<\/c>, raised by ([^.]*)\.[^\n]*\n(?:public class|public sealed class) (\w+) : EventArgs\s*\{([\s\S]*?)\n\}/g)) {
        const fields = [...m[4].matchAll(/\/\/\/ <summary>The <c>([^<]+)<\/c> field of the detail \(<c>([^<]+)<\/c>\)[^\n]*\n\s*public ([^\n]+?) (\w+) \{/g)].map(f => ({ name: f[4], key: f[1], type: f[3], json: f[2] }));
        out.push({ name: m[3], event: m[1], raisedBy: m[2].split(',').map(s => s.trim()).filter(Boolean), fields });
    }
    return out;
}

/** The header comment of a JavaScript file: the leading `//` lines, without the slashes. */
export function headerComment(text) {
    const out = [];
    for (const l of lf(text).split('\n')) { if (!l.startsWith('//')) break; out.push(l.replace(/^\/\/ ?/, '')); }
    return out.join('\n').trimEnd();
}

/** The names a module file exports, following `export * from './x.js'`. */
export function exportsOf(file, seen = new Set()) {
    if (seen.has(file) || !fs.existsSync(file)) return [];
    seen.add(file);
    const text = read(file);
    const names = new Set();
    // dist/**/*.js is real-minified (esbuild, issue #600) into one line, so `export ...` no longer starts its own physical line: matched
    // after a real line start OR a statement boundary (`;`, `{`, `}`), not with the `m` flag's per-line anchor alone. The minifier also
    // merges separate `export const`/`export let` statements that share the same declaration keyword into one comma-separated statement
    // (`export const a=1,b=2`), so every top-level-comma-separated declarator name is collected, not just the one right after the keyword.
    for (const m of text.matchAll(/(?:^|[;{}])\s*export\s+(?:async\s+)?function\*?\s+(\w+)/gm)) names.add(m[1]);
    for (const m of text.matchAll(/(?:^|[;{}])\s*export\s+class\s+(\w+)/gm)) names.add(m[1]);
    for (const m of text.matchAll(/(?:^|[;{}])\s*export\s+(?:const|let)\s+/gm)) for (const n of declaratorNames(text, m.index + m[0].length)) names.add(n);
    for (const m of text.matchAll(/(?:^|[;{}])\s*export\s*\{([^}]*)\}/gm)) for (const n of m[1].split(',')) { const x = n.trim().split(/\s+as\s+/).pop(); if (x) names.add(x); }
    for (const m of text.matchAll(/(?:^|[;{}])\s*export\s+\*\s+from\s+['"]([^'"]+)['"]/gm)) for (const n of exportsOf(path.resolve(path.dirname(file), m[1]), seen)) names.add(n);
    return [...names].sort();
}

// The top-level-comma-separated declarator names of a `const`/`let` statement starting at `i` (right after the keyword and its space),
// tracking bracket/quote depth so a comma inside an initializer (an array, an object, a call, a string) does not split the list.
function declaratorNames(text, i) {
    const names = []; let depth = 0, quote = null, atStart = true;
    for (; i < text.length; i++) {
        const c = text[i];
        if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
        if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
        if ('([{'.includes(c)) { depth++; continue; }
        if (')]}'.includes(c)) { depth--; continue; }
        if (depth === 0 && c === ';') break;
        if (depth === 0 && c === ',') { atStart = true; continue; }
        if (atStart) {
            if (/\s/.test(c)) continue;
            const m = /^[A-Za-z_$][\w$]*/.exec(text.slice(i));
            if (m) names.push(m[0]);
            atStart = false;
        }
    }
    return names;
}

/** A `## heading` section of a markdown file: its body without the heading. */
export function section(text, heading) {
    const lines = lf(text).split('\n');
    const i = lines.findIndex(l => l.trim() === `## ${heading}`);
    if (i < 0) return '';
    const j = lines.findIndex((l, k) => k > i && /^## /.test(l));
    return lines.slice(i + 1, j < 0 ? undefined : j).join('\n').trim();
}

export function collect() {
    const version = read(path.join(core, 'VERSION')).trim();
    const apiFile = path.join(core, 'dist', 'elements', 'api.full.json'); // api.json plus the usage examples the skills print (#1253)
    if (!fs.existsSync(apiFile)) throw new Error('core/dist/elements/api.full.json does not exist: run node core/tools/build.mjs first');
    const api = readJson(apiFile);
    const mappings = Object.fromEntries(list(path.join(root, 'blazor', 'mappings'), f => f.endsWith('.json')).map(f => [f.replace(/\.json$/, ''), readJson(path.join(root, 'blazor', 'mappings', f))]));
    const manifest = readJson(path.join(pkg, 'Generated', 'generated.manifest.json'));
    const razor = {};
    const inherits = {};
    for (const [dir, kind] of [['Generated', 'generated'], ['Components', 'hand-written']]) {
        for (const f of list(path.join(pkg, dir), f => f.endsWith('.razor') && !f.startsWith('_'))) {
            const text = read(path.join(pkg, dir, f));
            const name = f.replace(/\.razor$/, '');
            razor[name] = { kind, params: razorParams(text), typeParams: [...text.matchAll(/^@typeparam (\w+)/gm)].map(m => m[1]), routes: [...text.matchAll(/^@page "([^"]+)"/gm)].map(m => m[1]) };
            const m = text.match(/^@inherits (\w+)/m);
            if (m) inherits[name] = m[1];
        }
    }
    // A component's own params plus, first, the ones it inherits from a plain C# base class in Components/ (for example PkTableBase, the
    // chrome pk-table's data-driven and raw modes share, issue 228): the base has no markup of its own so it is never a razor[] entry,
    // but its [Parameter]s are real API surface and belong in the generated docs.
    for (const [name, baseName] of Object.entries(inherits)) {
        const baseFile = path.join(pkg, 'Components', `${baseName}.cs`);
        if (!fs.existsSync(baseFile)) continue;
        const baseParams = razorParams(read(baseFile));
        if (!baseParams.length) continue;
        const own = new Set(razor[name].params.map(p => p.name));
        razor[name].params = [...baseParams.filter(p => !own.has(p.name)), ...razor[name].params];
    }
    const cs = f => read(path.join(pkg, f));
    const enums = [...csEnums(cs('PkEnums.cs')), ...csEnums(cs('PkLogging.cs'))];
    const dist = f => path.join(core, 'dist', f);
    const modules = Object.keys(MODULES).map(name => {
        const file = dist(`modules/${name}/${name}.js`);
        const text = read(file);
        // dist/modules/**/*.js is real-minified (esbuild, issue #600) into one line, so `export ...` no longer necessarily starts its own
        // physical line: matched after a real line start OR a statement boundary (`;`, `{`, `}`), not with the `m` flag's per-line anchor alone.
        // The header comment (the option docs the skill needs) does not survive minification at all, so it is read from the source file
        // (core/modules/<name>/<name>.js), which the build inlines into dist/modules/<name>/<name>.js verbatim before minifying.
        return { name, header: headerComment(read(path.join(core, 'modules', name, `${name}.js`))), mount: /(?:^|[;{}])\s*export\s+async\s+function\s+(mount\w+)/m.exec(text)?.[1] ?? null };
    });
    const gallery = { name: 'gallery', header: headerComment(read(path.join(core, 'site', 'gallery', 'gallery.js'))), mount: /(?:^|[;{}])\s*export\s+(?:async\s+)?function\s+(mount\w+)/m.exec(read(dist('gallery/gallery.js')))?.[1] ?? null };
    const samples = loadSamples();
    const templates = samples.templates.map(t => {
        const dir = path.join(core, 'samples', 'templates', t.id);
        const page = read(path.join(dir, `${t.id}.html`));
        // The page content: the body without the script tags, and without the <main id="content"> wrapper the demo shell fills.
        const body = (/<body>\n?([\s\S]*?)<\/body>/.exec(page)?.[1] ?? '').replace(/<script[\s\S]*?<\/script\s*>/gi, '').trim();
        const main = /^<main id="content">\n?([\s\S]*?)<\/main>$/.exec(body)?.[1].trim() ?? body;
        const jsFile = path.join(dir, `${t.id}.js`);
        // The script imports the SDK modules by their place in the repository (../../../js/, ../../../elements/x/x.element.js); in an app they sit under the copy of dist (./plainkit/js/, ./plainkit/elements/x.js).
        const script = fs.existsSync(jsFile) ? read(jsFile).split('\n').filter(l => !/^import \{ mountChrome \}/.test(l) && !/^mountChrome\(/.test(l)).join('\n').trim().replace(/from '\.\.\/\.\.\/\.\.\/js\//g, "from './plainkit/js/").replace(/from '\.\.\/\.\.\/\.\.\/elements\/([\w-]+)\/\1\.element\.js'/g, "from './plainkit/elements/$1.js'") : '';
        return { ...t, main, script };
    });
    const tokenCss = read(path.join(core, 'tokens', 'tokens.css'));
    // dist/**/*.js is real-minified (esbuild, issue #600), which strips every comment, so a header comment (the human documentation the
    // skill quotes) is read from the source file it was generated from, never from its dist copy.
    const srcHeader = f => headerComment(read(path.join(core, f)));
    return {
        version, api, mappings, manifest, razor, enums,
        events: csEventArgs(read(path.join(pkg, 'Generated', 'PkGeneratedEvents.cs'))),
        cs: { options: csMembers(cs('PkOptions.cs'), 'PkOptions'), logging: csMembers(cs('PkLogging.cs'), 'PkLoggingOptions'), ipklog: csMembers(cs('PkLogging.cs'), 'IPkLog'), scoreTarget: csMembers(cs('PkScoreTarget.cs'), 'PkScoreTarget'), runtime: csMembers(cs('PkRuntime.cs'), 'PkRuntime'), assets: csMembers(cs('PkAssets.cs'), 'PkAssets'), snapshot: csMembers(cs('DevTools/PkSnapshot.cs'), 'PkSnapshot'), listRequest: csMembers(cs('PkListTypes.cs'), 'PkListRequest'), tableColumn: csMembers(cs('PkTableTypes.cs'), 'PkTableColumn'), listTypesText: cs('PkListTypes.cs'), inputFormat: csMembers(cs('PkInputFormat.cs'), 'PkInputFormat'), timeZoneOptions: csMembers(cs('PkTimeZone.cs'), 'PkTimeZoneOptions'), timeZoneResolver: csMembers(cs('PkTimeZone.cs'), 'IPkTimeZoneResolver'), store: csMembers(cs('PkStore.cs'), 'IPkStore'), storeModule: csMembers(cs('PkStore.cs'), 'IPkStoreModule'), storeSpec: csMembers(cs('PkStore.cs'), 'PkStoreSpec'), settings: csMembers(cs('PkSharedState.cs'), 'IPkSettings'), theme: csMembers(cs('PkSharedState.cs'), 'IPkTheme'), notifications: csMembers(cs('PkNotifications.cs'), 'IPkNotifications'), dialogs: csMembers(cs('PkNotifications.cs'), 'IPkDialogs'), dialogOptions: csMembers(cs('PkNotifications.cs'), 'PkDialogOptions') },
        modules: [...modules, gallery],
        // A pattern that ships a script: its source, with the SDK import paths as they are in an app (a copy of dist at ./plainkit/).
        samples: { templates, patterns: samples.patterns.map(p => (p.script ? { ...p, scriptSource: read(path.join(core, 'samples', 'patterns', p.script)).replace(/from '(?:\.\.\/){3}js\//g, "from './plainkit/js/").trim() } : p)), layouts: samples.layouts },
        breakpoints: loadBreakpoints(), breakpointReport: readJson(dist('breakpoints.report.json')),
        tokens: parseTokenBlocks(tokenCss), tokenCount: [...tokenCss.matchAll(/(--[a-z0-9-]+)\s*:/g)].length,
        logHeader: srcHeader('js/log.js'),
        invokersHeader: srcHeader('js/invokers.js'),
        inspectorHeader: srcHeader('js/element-inspector.js'),
        pageHeader: srcHeader('js/page.js'),
        routerHeader: srcHeader('js/router.js'),
        zipStoreHeader: srcHeader('js/zip-store.js'),
        measureHeader: srcHeader('js/measure.js'),
        entryHeader: srcHeader('js/plainkit.js'),
        entryExports: exportsOf(dist('js/plainkit.js')),
        logExports: exportsOf(dist('js/log.js')),
        storeHeader: srcHeader('js/store.js'),
        storeExtrasHeader: srcHeader('js/store-extras.js'),
        storeExports: ['js/store.js', 'js/store-extras.js', 'js/settings.js'].map(f => [f, exportsOf(dist(f))]),
        appModuleHeader: srcHeader('js/app/module.js'),
        appHostHeader: srcHeader('js/app/host.js'),
        tasksHeader: srcHeader('js/tasks.js'),
        notifyHeader: srcHeader('js/notify.js'),
        dialogsHeader: srcHeader('js/dialogs.js'),
        appExports: ['js/app.js', 'js/app/module.js', 'js/app/host.js', 'js/app/app.js', 'js/app/config.js', 'js/app/nav.js', 'js/tasks.js', 'js/notify.js', 'js/dialogs.js'].map(f => [f, exportsOf(dist(f))]),
        loaderExports: exportsOf(dist('js/loader.js')),
        themeExports: exportsOf(dist('js/theme.js')),
        standards: read(path.join(core, 'STANDARDS.md')),
        publishing: read(path.join(root, 'PUBLISHING.md')),
        blazorReadme: read(path.join(pkg, 'README.md')),
    };
}

// ---------------------------------------------------------------- the bundle

const stamp = (src, from) => `> Plainkit ${src.version}. Generated by ${GENERATOR} from ${from}. Do not edit: change the source and run the generator.`;
const stampLine = src => `Plainkit ${src.version}. Generated by ${GENERATOR}; do not edit.`;

const attrName = p => kebab(p.name);
const typeText = p => p.type;
const detailText = d => (d === null || d === undefined ? 'none' : typeof d === 'string' ? d : '{ ' + Object.entries(d).map(([k, v]) => `${k}: ${v}`).join(', ') + ' }');

/** Examples in the element meta that the samples test proves wrong (a test also fails when one of these becomes valid, so the entry gets removed). */
export const EXAMPLE_ISSUES = [];

/** An element keeps its first example here; the others go to `more` (references/full/, left out of the npm package, #1253). */
function elementSection(e, more) {
    const also = e.aliases?.length ? ` Also known as: ${e.aliases.join(', ')}.` : '';
    const out = [`## ${code(e.tag)}`, '', `**${e.title}** (${e.group}).${also} ${e.summary}`];
    const flags = [e.formAssociated && 'form-associated (takes part in a `<form>` by its `name`)', e.delegatesFocus && 'delegates focus to its inner control'].filter(Boolean);
    if (flags.length) out.push('', `It is ${flags.join(' and ')}.`);
    const deprecated = [[e.deprecated, 'the element'], ...[['prop', 'props'], ['event', 'events'], ['slot', 'slots']].flatMap(([k, l]) => e[l].map(x => [x.deprecated, `${k} ${code(x.name || '(default)')}`]))].filter(([d]) => d);
    if (deprecated.length) out.push('', '**Deprecated: do not use in new code** (it logs a warning and is removed in the release shown)', '', table(['What', 'Since', 'Removed in', 'Use instead'], deprecated.map(([d, what]) => [what, d.since, d.remove, d.message])));
    if (e.props.length) {
        const withValues = e.props.some(p => p.values);
        out.push('', '**Props**', '', table(['Attribute', 'Type', 'Default', ...(withValues ? ['Values'] : []), 'Description'], e.props.map(p => [code(attrName(p)) + (attrName(p) === p.name ? '' : ` (property ${code(p.name)})`), typeText(p), code(showValue(p.default)), ...(withValues ? [p.values ? p.values.map(code).join(' ') : ''] : []), p.description])));
    }
    else out.push('', '**Props**: none.');
    if (e.slots.length) out.push('', '**Slots**', '', table(['Slot', 'Description'], e.slots.map(s => [s.name ? code(s.name) : '(default)', s.description])));
    if (e.events.length) out.push('', '**Events**', '', table(['Event', 'Detail', 'Description'], e.events.map(v => [code(v.name), code(detailText(v.detail)), v.description])));
    if (e.methods.length) out.push('', '**Methods**', '', table(['Method', 'Description'], e.methods.map(m => [code(m.name), m.description])));
    if (e.parts.length) out.push('', '**CSS parts**', '', table(['Part', 'Description'], e.parts.map(p => [code(p.name), p.description])));
    if (e.cssProperties.length) out.push('', '**CSS custom properties**', '', table(['Property', 'Default', 'Description'], e.cssProperties.map(c => [code(c.name), c.default ? code(c.default) : '', c.description])));
    if (e.writes?.length) out.push('', '**Writes to host nodes**', '', table(['Target', 'Writes', 'Why'], e.writes.map(w => [w.target, w.attributes.map(code).join(', '), w.why])));
    out.push('', `**Accessibility.** ${e.a11y}`);
    for (const [i, x] of e.examples.entries()) {
        if (i > 0 && more) { more.push(x); continue; }
        const issue = EXAMPLE_ISSUES.find(i => i.tag === e.tag && i.title === x.title);
        if (issue) out.push('', `Example "${x.title}" is left out: ${issue.reason}`);
        else out.push('', `Example: ${x.title}`, '', fence('html', x.html));
    }
    return out.join('\n');
}

function sdkElementFiles(src) {
    const bySlug = new Map();
    for (const e of src.api) { const s = groupSlug(e.group); if (!bySlug.has(s)) bySlug.set(s, []); bySlug.get(s).push(e); }
    const files = new Map();
    const index = [];
    for (const [slug, els] of [...bySlug].sort((a, b) => a[0].localeCompare(b[0]))) {
        els.sort((a, b) => a.tag.localeCompare(b.tag));
        const name = `references/elements-${slug}.md`;
        const more = new Map();
        const sections = els.map(e => { const m = []; const t = elementSection(e, m); if (m.length) more.set(e, m); return t; });
        files.set(name, [`# Elements: ${groupTitle(slug)}`, '', stamp(src, 'core/dist/elements/api.json'), '', 'How to read these tables: see `elements-index.md`. Each element shows its first example; the others are in `references/full/examples-' + slug + '.md` (kept apart so the group files stay short).', '', sections.join('\n\n')].join('\n') + '\n');
        if (more.size) files.set(`references/full/examples-${slug}.md`, [`# Elements: ${groupTitle(slug)}, further examples`, '', stamp(src, 'core/dist/elements/api.full.json'), '', 'The element sections in `elements-' + slug + '.md` show the first example of each element; these are the rest.', '', [...more].map(([e, xs]) => [`## ${code(e.tag)}`, ...xs.flatMap(x => ['', `Example: ${x.title}`, '', fence('html', x.html)])].join('\n')).join('\n\n')].join('\n') + '\n');
        for (const e of els) index.push({ e, file: name });
    }
    const byFile = new Map();
    for (const x of index) { if (!byFile.has(x.file)) byFile.set(x.file, []); byFile.get(x.file).push(x); }
    const groups = [...byFile].map(([file, xs]) => {
        const aka = xs.some(({ e }) => e.aliases?.length);
        return [`## ${xs[0].e.group} (${code(file.replace('references/', ''))})`, '', table(aka ? ['Tag', 'Also known as', 'What it is'] : ['Tag', 'What it is'], xs.map(({ e }) => [code(e.tag), ...(aka ? [e.aliases?.join(', ') ?? ''] : []), firstSentence(e.summary)]))].join('\n');
    });
    files.set('references/elements-index.md', [`# Elements: index`, '', stamp(src, 'core/dist/elements/api.json'), '', `${src.api.length} elements by group. Open the file named in a group heading for a tag's props, slots, events, parts, CSS properties, methods and examples.`, '', 'Every element also takes the usual HTML global attributes (`id`, `class`, `slot`, `hidden`, `aria-*`, `data-*`). Never use a `style` attribute (the CSP blocks it): use props, parts and CSS custom properties.', '', 'Reading the tables: a prop is set as an attribute in kebab-case or as a property in camelCase (the same name unless a property is shown), and a boolean is present or absent; a `json` prop is a JSON attribute, or set the property. A slot is used as `slot="name"` on a child. Events are for `addEventListener`; `pk-*` events are CustomEvents whose `detail` is shown. Parts are styled with `::part(name)`; CSS custom properties are set on the element or a parent, from a stylesheet. "Writes to host nodes" lists attributes and props the element sets on nodes it does not own.', '', groups.join('\n\n'), ''].join('\n'));
    return { files, slugs: [...bySlug.keys()].sort() };
}

const LONG_SAMPLE = 3000;
/** A sample's markup and script stay in the reference when short; a long one goes to references/full/<file>.md (left out of the npm package, #1253) and leaves a pointer. */
function sampleBody(body, full, file, id) {
    const text = body.join('\n');
    if (text.length <= LONG_SAMPLE) return body;
    full.push(`## ${id}`, '', text, '');
    return [`The full text is long (${text.length} characters): it is in \`references/full/${file}.md\`, section \`${id}\` (kept apart so the group files stay short).`];
}
function templatesMd(src, full) {
    const out = ['# Page templates', '', stamp(src, 'core/samples/templates and the element API'), '',
        'Full-page starting points, one folder each in `gallery/templates/<id>/` (on the Pages site at https://skulmunkie.github.io/plainkit/dist/gallery/templates/ and in the release zip; the npm package leaves the gallery out). The markup below is the page content (the demo pages put it inside `<main id="content">`, or use a `pk-workspace` with that id); the demo pages wrap it in a demo shell (`chrome.js`), which you should not copy: build your own frame from `pk-app-shell` with `pk-side-nav` or `pk-navbar` (see `elements-navigation.md`, and the `overlays-nav` template, which shows one). To start from a template: put its markup in your page, keep the page script if one is shown (it is what the demo runs after the shell; its imports assume `plainkit/` is a copy of `dist` next to your page), and change the text and data.', ''];
    for (const t of src.samples.templates) {
        out.push(`## ${t.id}: ${t.title}`, '', t.summary, '', ...(t.notes ? [t.notes, ''] : []), `Elements used: ${t.used.map(u => code('pk-' + u)).join(' ')}.`, '', ...sampleBody([fence('html', t.main), ...(t.script ? ['', 'Page script:', '', fence('js', t.script)] : [])], full, 'templates', t.id), '');
    }
    return out.join('\n');
}
function patternsMd(src, kind, full) {
    const isLayout = kind === 'layouts';
    const list = src.samples[kind];
    const out = [isLayout ? '# Page layouts' : '# Composed patterns', '', stamp(src, isLayout ? 'core/layouts and the element API' : 'core/samples/patterns and the element API'), '',
        isLayout ? 'Page anatomies: the skeleton of a kind of page, as markup. Put the markup inside your page frame and replace the text and data.' : 'Small compositions of elements for a common job (confirming a delete, filtering a table, forms, notifications). The elements bring their behaviour; a pattern whose wiring is not declarative (a toast on demand, an unsaved bar, results that filter, steps that advance, a selection that fills a detail) also ships a script, shown after its markup, that you adapt to your data. Patterns without a script are markup only.', ''];
    for (const t of list) {
        out.push(`## ${t.id}: ${t.title}`, '', t.summary, '');
        if (t.built) out.push(`Built from: ${t.built}`, '');
        if (t.mobile) out.push(`On a phone: ${t.mobile}`, '');
        out.push(`Elements used: ${t.used.map(u => code('pk-' + u)).join(' ')}.`, '');
        const body = [fence('html', t.html)];
        if (t.scriptSource) body.push('', 'Script (the gallery runs it after the markup is on the page, in the full-page view and in the inline views alike: `mount(root)` gets the element that holds the markup, works only inside it, and returns `{ destroy() }` (call it when the markup is removed, so its listeners go); its imports assume `plainkit/` is a copy of `dist`):', '', fence('js', t.scriptSource));
        out.push(...sampleBody(body, full, kind, t.id), '');
    }
    if (!isLayout) out.push(...listsMd(), '');
    return out.join('\n');
}

function toolsMd(src, full) {
    const out = ['# Tool modules', '', stamp(src, 'the header comments of dist/modules/<tool>/<tool>.js'), '',
        'The tools are the modules unit, separate from the runtime: each is a module in `dist/modules/<tool>/<tool>.js` (its own zip, `plainkit-modules-<version>.zip`, and its own manifest, `dist/modules/manifest.json`; the runtime `dist/` holds no tool). Keep the unit at `dist/modules/` next to the runtime, or host it apart and name the runtime once (`<meta name="plainkit-runtime" content="https://host/plainkit/">` plus an import map for the `../../js/*.js` imports; see core/README.md). Each tool has one entry point, `mountX(container, options)`, that returns a handle (with `destroy()` at least). The module adds `plainkit.css` to the document if it is missing and loads the elements it needs, so a page needs no other setup. The text under each heading is the module\'s own documentation, verbatim.',
        '', table(['Tool', 'Import', 'Entry point'], src.modules.map(m => [m.name, code(`dist/modules/${m.name}/${m.name}.js`), m.mount ? code(m.mount) : ''])), ''];
    for (const m of src.modules) out.push(`## ${m.name}`, '', ...sampleBody([fence('text', m.header)], full, 'tools', m.name), '');
    out.push('## element inspector', '', 'File `dist/js/element-inspector.js`, entry point `createElementInspector(container)`.', '', fence('text', src.inspectorHeader), '');
    out.push('## The code explorer element', '', 'The code explorer is also a custom element, `<pk-code-explorer>`, defined by `dist/modules/code-explorer/element.js` (events `pk-code-explorer-open` and `pk-code-explorer-error`, height hook `--pk-code-explorer-height`). `mountCodeExplorer` creates it for you.', '');
    out.push('## Dev tools workspace', '', '`mountDevToolsWorkspace(container, options)` (`./plainkit/modules/devtools/workspace.js`, same unit as `mountDevTools`) is the toolkit\'s own dev tools page in one call: a `pk-tabs` strip (Gallery, Files, Scorecard) over the chosen workspace, plus the dev tools dock. The workspaces are the `<pk-gallery>` element, `mountCodeExplorer` and `mountScorecard`; each loads on first use, so opening on one loads only that one. Data comes in as options: `gallery` (`{ sections, src, chrome, height }`; `sections` are the Details drawer sections of `pk-gallery`), `files` (`{ snapshot | provider | load, height, file, line, count }`), `scorecard` (`{ targets, checks, historyKey, autorun, height }`), and `workspace` (the first tab), `workspaces` (which tabs), `tool` (the dock tab), `dock` (false to leave the dock out), `open`, `panels`, `theme`, `onworkspace(key)`. A workspace with no data shows an empty state. It returns `{ ready, select(key), workspace(), update(patch), dock, destroy() }`; `update({ files: { snapshot } })` hands data over after the mount.', '', '## Tool dock and tray', '','`mountDevTools` is itself a thin consumer of `mountToolDock` (`./plainkit/modules/tool-dock/tool-dock.js`), the generic floating/docked tabbed panel underneath it — a single tool panel that docks to the bottom of the page or fills a container, toggled by a hotkey, resizable between named sizes, given its own `panels` (`{ id, title, mount(el, context) }`, same shape as `mountDevTools`\'s). Point it at your own app content (`mountToolDock(null, { mode: \'dock\', panels, label: \'My tools\', launcherLabel: \'Tools\' })`) when you want that pattern — a canvas/record/page as the main surface with tool-type panels (properties, history, an outline, a console, a chat) docked around it — for something other than the dev tools. It is not `pk-dock`: `pk-dock` is the multi-pane workspace element (Palette | Canvas | Properties, drag-to-dock, layout builder\'s own chrome above), while `mountToolDock` is one floating tabbed panel, not a workspace of panes. In your own markup the same job is the `pk-tray` element: `<pk-tray label="Tools" launcher-label="Open tools" hotkey="Ctrl+`" sizes>...</pk-tray>` pins a non-modal panel to a viewport edge (`edge`: bottom, top, start, end; `size`: small, medium, large) with a floating launcher and no focus trap, closes on Escape inside it, Close or the launcher, and reports `pk-open`, `pk-close` (cancelable) and `pk-size-change` (Blazor: `PkTray`, `@bind-Open`, `@bind-Size`); use `pk-drawer` instead when the panel should be modal.', '', 'For the canvas of a page editor,`pk-design-surface` frames the page being edited: `<pk-design-surface label="Page canvas" width="tablet">...</pk-design-surface>` is a scrolling ground with full, tablet or phone width frames and an inert page (`interactive` lifts that). You set the properties `selected`, `dropTarget` and `chipFor` to page nodes, flag nodes `data-surface-hidden` or `data-surface-empty`, and the surface draws the marks as overlay boxes and places the action chip (slot `chip`, real buttons you own) beside `chipFor`; `dragging` hides the chip during an external drag. It reports `pk-surface-pick`, `pk-surface-hover` and `pk-surface-key` and never changes the selection itself; `reveal(node)` scrolls a node into view (Blazor: `PkDesignSurface`, with `Chip` and `Empty` fragments; the node properties are set by script).', '', 'For a design tool\'s canvas, `pk-canvas` is the pan and zoom ground: `<pk-canvas label="Artboard" grid="20">...</pk-canvas>` lays its content out in a world you drag, scroll or pinch around and zoom (Ctrl and the wheel, the plus and minus buttons, `+`, `-`, `0`) over an optional grid, converts between screen and world units with `pointToWorld` (snapped to the grid) and `worldToPoint`, frames any descendant you flag `data-surface-selected`, and reports `pk-view-change`, `pk-canvas-pick` and `pk-canvas-key` while the page keeps ownership of the selection (Blazor: `PkCanvas`, `@bind-Zoom`).', '');
    out.push('## Mounting the layout builder', '', 'Examples > Load example opens a picker of the SDK\'s own examples (elements, components, page types, templates, layouts; read lazily from `elements/api.full.json` and `gallery/` next to the registry) and replaces the page with the chosen one. Pages built by your users from the SDK\'s own elements, kept as JSON and exported as CSP-safe markup; the host stores the page, the builder stores nothing.', '', '```js', 'import { mountLayoutBuilder } from \'./plainkit/modules/layout-builder/layout-builder.js\';', '', 'const builder = await mountLayoutBuilder(document.getElementById(\'editor\'), {', '    html: startingMarkup,   // or model: a saved document', '    onchange: ({ model, reason }) => keepDraft(model),', '    onsave: ({ model, html }) => savePage(model, html),', '});', '```', '');
    out.push('## Terminal and the local dev host', '', 'The layout builder has an optional Terminal tab (`modules/layout-builder/bottom-terminal.js`, loaded only when the tab is opened). It is a client of the local dev host, a small Node program in `core/tools/dev-host/` that you start yourself on your own machine: `node dev-host.mjs --origin <page origin> [--terminal] [--tasks registry.json]`.', '', 'The host listens on loopback only and prints a fresh token at every launch. It accepts browser connections only from the origin you name with `--origin`. A shell is off unless you pass `--terminal`; `--tasks` limits what can run to the named tasks in your registry file.', '', 'In the Terminal tab you paste the host address and the token. They are kept in memory only, never stored, and a non-loopback address is refused. The host app\'s Content-Security-Policy needs an opt-in `connect-src` that adds `\'self\'` and a `ws:` source for the host\'s loopback address and port; without it the tab cannot connect, by design.', '', 'Treat the host as a development tool: do not expose it to a network or use it in production. The limits and what it does not protect against are in `docs/dev-host-threat-model.md`; the setup is in `docs/tool-modules.md` ("Local dev host" and "Terminal").');
    return out.join('\n');
}

function loggingMd(src) {
    const std = section(src.standards, 'Logging');
    const bullets = std.split('\n').filter(l => l.startsWith('- **')).join('\n');
    return ['# Logging', '', stamp(src, 'dist/js/log.js and STANDARDS.md'), '',
        'The SDK has one logger. Its own messages and yours go through it, so one viewer (the dev tools Logs tab, or `mountLogs`) shows everything. The default level is `warn`, so a production page is quiet. The header of `js/log.js`, verbatim:', '', fence('text', src.logHeader), '',
        '## Exports of `dist/js/log.js`', '', src.logExports.map(code).join(', ') + '.', '',
        '## Scopes and levels', '', bullets, '',
        '## Turn it on', '', 'Without touching code: add `?pk-log=debug` to the address, or `data-pk-log="debug"` on `<html>`. In code:', '',
        fence('js', "import { createLogger, configureLogging } from './plainkit/js/log.js';\n\nconfigureLogging({ level: 'info', scopes: { checkout: 'debug' }, routes: { error: ['console', 'toast'] } });\nconst log = createLogger('checkout');\nlog.info('order placed', { id: 42 });"), '',
        'From the browser console: `PkLog.setLogLevel(\'debug\')`. Settings saved with `configureLogging(settings, { persist: true })` survive a reload; `resetLogging()` forgets them. See `tools.md` for `mountLogs` (the viewer) and `mountLogSettings` (an editor for these settings).', '',
        '## Measure your own page', '', 'The header of `js/measure.js`, verbatim:', '', fence('text', src.measureHeader), '',
        fence('js', "import { measurePage } from './plainkit/js/measure.js';\n\nconst { loadMs, nodes, lcp, cls, longTasks, inp } = await measurePage('/checkout');"), '',
        '`measurePage(url)` loads a same-origin page off-screen and resolves those numbers; `watchVitals(window)` and `recalcMs(document)` are the live pieces it is built from.', ''].join('\n');
}

function stateMd(src) {
    return ['# State: the store', '', stamp(src, 'dist/js/store.js, dist/js/store-extras.js and dist/js/settings.js'), '',
        'Per-module state that is namespaced, versioned, validated, subscribable and optionally saved in `localStorage`. Saved and cross-tab data is untrusted: a corrupt, oversized, wrong-type, unknown-key, newer or unmigratable value falls back to the defaults with one logged warning and never throws. A module sees only its own keys; other modules read its `publish` keys through `store.read(id)`, as a read-only copy. Never store secrets in it. The header of `js/store.js`, verbatim:', '', fence('text', src.storeHeader), '',
        '## Opt-in helpers', '', 'They wrap a module spec, so a page that needs neither ships neither. The header of `js/store-extras.js`, verbatim:', '', fence('text', src.storeExtrasHeader), '',
        '## Exports', '', src.storeExports.map(([f, names]) => `- \`dist/${f}\`: ${names.map(code).join(', ')}`).join('\n'), '',
        '## Use it', '',
        fence('js', "import { createStore } from './plainkit/js/store.js';\nimport { syncTabs } from './plainkit/js/store-extras.js';\n\nconst store = createStore({ prefix: 'myapp', version: 1 });\nconst prefs = store.module('prefs', syncTabs({\n    defaults: { scale: 1, density: 'comfortable' },\n    schema: { scale: { min: 0.5, max: 2 }, density: { enum: ['comfortable', 'compact'] } },\n    persist: ['scale', 'density'],\n    publish: ['density'],\n}));\nprefs.set('scale', 1.25);                          // false (and a warning) when the value is invalid\nconst off = prefs.subscribe(state => paint(state)); // call off() to unsubscribe\nstore.read('prefs').density;                         // what another module may read"), '',
        '## Change the saved shape', '', 'Raise `version` and give the module a `migrate(data, fromVersion)` that returns the new data; its result is validated like any saved value. Without a working `migrate` an older saved copy falls back to the defaults.', '',
        '## Blazor', '', 'The Blazor store (`IPkStore`) is a later step of the app-framework work and will read and write the same `{ v, data }` envelope. Nothing in this reference applies to Blazor yet.', ''].join('\n');
}

function appMd(src) {
    return ['# The app framework: mountApp, defineModule, moduleFromMount and the module host', '', stamp(src, 'dist/js/app.js, dist/js/app/*.js and dist/js/tasks.js'), '',
        'The app framework (tracker 346) is built in steps; this is step 4 (`mountApp`) plus step 5 (page types 1, tracker 351). A module is what one part of an app is: business logic plus the configs of existing page types, with an id, a title, its own routes, optional `nav`, `state` (a `createStore` module spec, `references/state.md`), `can` and `mount`/`unmount`. `createModuleHost` runs modules one at a time with a fixed lifecycle, tracked listeners, observers and timers that are removed on unmount, and a boundary around every step that can fail: a loading state, a danger alert with Retry, a forbidden state and a not-found state. Built-in page types so far: `custom`, `states` (`pk-states-page`), `tool` (`pk-tool-page`), `settings` (`pk-settings-page`: sections of fields with a sticky Save/Discard bar; `config.nav` is `true`, `false` or `auto` (default: on from three sections), a sticky list of the sections beside the cards that scrolls to one and marks the one in view, replaced by the tab strip of pk-detail-layout on a phone; the optional `key` of a section is its anchor), `not-found` (`pk-not-found-page`) and `workspace` (`pk-workspace-page`: nav, main and aside panes; your `mount(panes, ctx)` callback draws into them and returns cleanup or a `{ destroy() }` handle), `master-detail` (`pk-master-detail-page`: a list beside the record `ctx.route.params.id` selects; `load(query, ctx)`, `rowHref(row)`, `listHref`, `mountDetail(pane, id, ctx)`), `record` (`pk-record-page`: one record read or edited beside summary cards; `config.fields`, your `load(id, ctx)`, `save(values, ctx)` and optional `delete(id, ctx)` callbacks (a Delete button that asks first), dirty tracking, inline validation and server errors; outcomes are toasted through `ctx.notify` by default, \"Saved\", \"Could not save\", \"Deleted\", \"Could not delete\", and bulk actions of the `list` page \"Done\" or \"Could not complete\": `config.toasts: false` silences them and `{ saved: \"Order saved\", failed: err => err.message, deleted: false }` words or drops one, so do not also toast the same outcome yourself), `wizard` (`pk-wizard-page`: a `pk-stepper` over one validated form per step, Back, Next and Submit, an optional Review step; `config.steps` and `review`, your `validate(stepId, values, ctx)`, `submit(values, ctx)`, `load(ctx)` and `mountStep(pane, step, ctx)` callbacks, `{ errors: { field: message } }` for inline errors, dirty tracking) and `doc` (`pk-doc-page`: long-form documents with a filterable nav, table of contents and pager; `config.items`, the route param `id` and query `anchor` select the item and heading, your `loadItem(id, ctx)` and `href(id, anchor, ctx)` callbacks) and `print` (`pk-print-page`: a document that is the only thing that prints, with a screen-only `toolbar` slot and `data-screen-only` parts, `size` and `margin` for `@page`, cards, field lists and table rows kept whole; `config.heading`, `size`, `margin`, `toolbar: [{ key, label }] (key back goes back, any other key prints)` and your `render(el, ctx)` callback that fills the document); the rest arrive in later steps. `mountPage(container, page, options)` mounts one page type with no module or app around it, for a consumer who wants exactly one page. Blazor: no surface yet (`IPkModule` and `PkApp` are later steps). The header of `js/app/module.js`, verbatim (it also documents the `ctx` every module and page receives):', '', fence('text', src.appModuleHeader), '',
        '## The app: mountApp', '', '`mountApp(container, config)` owns ALL the chrome: the header bar (hamburger, brand, search, settings menu with the theme switch), the side navigation, breadcrumbs, footer (`config.footer`; a module can set its own `footer: { text, links }` (or `false` for none) that replaces it while that module is active), skip links, landmarks, focus and a live announcement on every route change, the document title, the theme and its persistence, the app-level busy overlay (`app.page`), a toast stack region and a dialog host region (filled by a later step), and the hash routing `#/<moduleId>/...`. A consumer writes a config (a default-exported object, checked when it is mounted: a bad value throws, an unknown key is one warning) and modules, and no chrome, no CSS, no class and no `style` attribute of its own. The side nav is the own nav of the active module and nothing else; the modules are switched with the module picker, a button in the header showing the title of the active module (on a narrow screen the first row of the ONE drawer, opened by the one hamburger; absent with a single module). There is no layout option. The header of `js/app/app.js`, verbatim:', '', fence('text', src.appMountHeader), '',
        'The config, the header of `js/app/config.js`:', '', fence('text', src.appConfigHeader), '',
        '## The module nav is structure', '', '**A nav is a small, stable set of destinations, never one entry per record.** A collection of records (orders, users) is a LIST page whose rows link to a record route; keep that record route in the `children` of its list in the route tree, so the nav entry of the list stays current for it and the breadcrumbs read `App > Orders > Order 8` (give the route a `label`). More than 12 top-level or 40 total entries is logged once with this advice. The header of `js/app/nav.js`:', '', fence('text', src.appNavHeader), '',
        '## The host', '', 'The header of `js/app/host.js`, verbatim:', '', fence('text', src.appHostHeader), '',
        '## Rules', '', '- The module list is the allow-list: the only code the host ever imports is the `load` function of an entry in `modules`, written as a literal `() => import(\'./modules/orders.js\')`. A module id from an address is only a key; an unknown one shows not-found and calls no loader.',
        '- A failed or slow import is retried once, then shows the danger alert with Retry and leaves the previous module mounted. A throwing `mount`, page or `unmount` is logged (scope `app:<id>`) and shown by the boundary; the other modules and the page keep working. The alert text is never the raw exception message (it can carry internal detail): it shows a generic "Something went wrong loading this part of the app. Try again." unless the error is marked `err.userFacing = true` (the same idea as PlainKit.Blazor\'s `IPkUserFacingException`) or the `app` log scope is at `debug`; the full detail is always logged.',
        '- Register listeners, observers and timers only through `ctx.on`, `ctx.observe` and `ctx.after`: they end with the module or page, so it cannot leak. Never poll; use events.',
        '- Long work is a task, never a hand-built toast: `ctx.tasks.run({ title, details, cancellable, retry, blocking, run(ctx) })` (`js/tasks.js`, `references/app.md`) shows it as a progress toast at the bottom end; when the page or module unmounts its cancellable tasks are cancelled and the others continue with their toast. The app passes `createTasks({ container })` to the host as `tasks`.',
        '- Tell the user with `ctx.notify.info|success|warn|error(title, details?)` (`js/notify.js`: toasts in the same stack, error sticky, duplicates merged) and ask with `ctx.dialogs.confirm|alert|prompt|open(config)` (`js/dialogs.js`: a promise, one modal at a time, composed over pk-dialog); never hand-build a toast or dialog markup. Both are null in a host given no `notify` / `dialogs`.',
        '- Access: `can` (app, entry, module, route) is checked at the router (`host.guard` as the router `guard`) and again at mount; only `true` allows, a throw denies. It is UX only: authorization stays on the server.',
        '- Values from the address (`ctx.route.params`, `query`), storage and search are untrusted text: put them in the page with `textContent` or attributes, never as markup.', '',
        '## Page context', '', 'Issue 670. The app works out where the reader is from the address and the route tree (nav row, breadcrumbs, title). When the address alone is ambiguous, a route declares it: `context: { ids?, crumbs?, title? }` or `({ path, params, query }) => that`. `ids` are nav ids from the top section to the current row, `crumbs` is `[{ label, href? }]` with module-relative hrefs, `title` names the page (alone it also renames the last crumb). Parts left out keep the address default; a throwing function is logged and the address decides. Standalone `pk-side-nav`/`pk-breadcrumb` and Blazor do not read it yet.', '',
        '## Tasks', '', 'Long work runs through the task manager, shown as progress toasts (issue 372). The app passes `createTasks({ container })` to `createModuleHost` as `tasks` and a module uses `ctx.tasks.run(spec)`; a page without a module uses `createTasks({ busy: page.begin })` itself. It is not in `js/plainkit.js` (the base closure stays small): import `js/tasks.js`. Blazor: `IPkTasks` is a later step. The header of `js/tasks.js`, verbatim:', '', fence('text', src.tasksHeader), '',
        '## Notifications and dialogs', '', 'Issue 373. `mountApp` passes `createNotify({ container })` and `createDialogs({ container })` to the host as `notify` and `dialogs`; a module uses `ctx.notify` and `ctx.dialogs`. Import `js/notify.js` and `js/dialogs.js` on their own for a page without the framework. Blazor: a later step. The header of `js/notify.js`, verbatim:', '', fence('text', src.notifyHeader), '', 'The header of `js/dialogs.js`, verbatim:', '', fence('text', src.dialogsHeader), '',
        '## Exports', '', src.appExports.map(([f, names]) => `- \`dist/${f}\`: ${names.map(code).join(', ')}`).join('\n'), '',
        '## Use it', '',
        fence('js', "import { createModuleHost, defineModule, moduleFromMount } from './plainkit/js/app.js';\nimport { mountLogSettings } from './plainkit/modules/log-settings/log-settings.js';\n\nconst orders = defineModule({\n    id: 'orders', title: 'Orders',\n    routes: [{ path: '/', page: 'custom', config: { mount: (host, ctx) => { host.textContent = 'Orders'; ctx.on(window, 'resize', () => {}); } } }, { path: '*', page: 'not-found' }],\n});\n// An existing mountX tool module becomes a module unchanged:\nconst logging = moduleFromMount(mountLogSettings, { id: 'logging', title: 'Logging', options: { height: 'fill' } });\n\nconst host = createModuleHost(document.getElementById('app'), {\n    modules: [\n        { id: 'orders', title: 'Orders', load: async () => orders },\n        { id: 'logging', title: 'Logging', load: async () => logging },\n    ],\n});\nhost.open('/orders');   // show(id, { path, query }) is the same by module id"), '',
        'One page, no module or app at all: `mountPage`.', '',
        fence('js', "import { mountPage } from './plainkit/js/app.js';\n\nconst page = await mountPage(document.getElementById('app'), {\n    type: 'not-found',\n    config: { label: 'Go home', action: () => { location.hash = '#/'; } },\n});\npage.destroy();   // unmounts the page type and undoes anything its ctx.on/observe/after registered"), '',
        '## Blazor', '', 'No Blazor surface in this step. The Blazor mapping (`IPkModule`, `PkApp`) is a later step of the app-framework work.', ''].join('\n');
}

function openersMd(src) {
    return ['# Declarative openers', '', stamp(src, 'dist/js/invokers.js'), '',
        'Open, toggle and close a `pk-dialog`, `pk-drawer` or `pk-popover` from markup, with no script. The three elements install the one delegated click listener the first time one connects; `initPlainkit()` installs it too (idempotent). Mistakes (an empty, invalid or unmatched selector, a `data-close` outside an overlay) are logged as warnings by the `invokers` scope. The header of `js/invokers.js`, verbatim:', '', fence('text', src.invokersHeader), '',
        fence('html', '<pk-button data-open="#confirm">Delete</pk-button>\n<pk-dialog id="confirm" heading="Delete this item?" size="sm">\n  <p>This cannot be undone.</p>\n  <pk-button slot="footer" variant="ghost" data-close>Cancel</pk-button>\n  <pk-button slot="footer" variant="warn" data-close>Delete</pk-button>\n</pk-dialog>'), '',
        '`data-close` only hides the dialog; run your own work from the button\'s `click` listener. Exports of `dist/js/invokers.js`: ' + exportsOf(path.join(core, 'dist', 'js', 'invokers.js')).map(code).join(', ') + '.', ''].join('\n');
}

function canvasEditorMd(src) {
    return ['# Build an editor: a canvas in a dock', '', stamp(src, 'pk-canvas and pk-dock'), '',
        "An editor is a `pk-dock` with a toolbox panel, a centre panel holding a `pk-canvas`, and a properties panel (`plainkit.canvas` and `plainkit.dock` packages). The host owns the model; the canvas only reports geometry and never writes to your items.",
        '',
        fence('html', "<pk-dock label=\"Editor\" fill>\n  <div slot=\"tools\" data-heading=\"Toolbox\" data-group=\"left\">...</div>\n  <div slot=\"canvas\" data-heading=\"Canvas\" data-group=\"center\">\n    <pk-canvas label=\"Drawing\" selectable auto-grid snap=\"grid edges\">\n      <div dir=\"ltr\"><svg width=\"400\" height=\"200\"><rect data-id=\"a\" x=\"20\" y=\"40\" width=\"60\" height=\"40\" tabindex=\"0\" role=\"button\" aria-label=\"Shape a\"/></svg></div>\n    </pk-canvas>\n  </div>\n  <div slot=\"props\" data-heading=\"Properties\" data-group=\"right\">...</div>\n</pk-dock>"), '',
        "- Selection: an item is a child with `data-id` and a world rect (`data-x`, `data-y`, `data-w`, `data-h`, or an SVG child's own x, y, width, height). `selectable` turns it on, `selection` is the array of ids you own, `readonly` shows without moving.",
        "- Events: `pk-canvas-select` (ids), `pk-canvas-move` ({ moves, done }) and `pk-canvas-resize` ({ id, x, y, w, h, done }) and `pk-canvas-rotate` ({ id, r, done }; the item's `data-r`) are cancelable asks: write the new numbers back to your model and items, or call preventDefault to refuse. `pk-canvas-key` carries Delete and Escape; `pk-view-change` the pan and zoom.",
        "- Snapping: `snap` lists grid, guides, edges, centres; `guides` is an array of { axis, at }; `targets` is a JS-only array of extra { x, y, w, h } boxes (for example the bounds of items outside the canvas).",
        "- Keyboard: arrows move the selection, Ctrl or Cmd with an arrow resizes the one selected item, Shift makes the step ten.",
        "- Undo: keep your own history of the model (`js/history.js`); a drag sends done false while it runs and done true once, so record only done true.",
        "- Dock panels with many tabs and actions: a tab group hides the tabs that do not fit behind a \"...\" menu and keeps the shown tab visible (the same as `pk-tabs overflow=\"menu\"`; the phone strip still slides). A panel's own header buttons (add, split, clear) are children with `slot=\"<panel id>:actions\"`, drawn in its group's header before the built-in Maximize button; `maximizePanel(id)` and `restorePanel()` do what that button does (view state, no layout change).", ''].join('\n');
}

function pageMd(src) {
    return ['# Building a page: createPage, the router, panels that load on their own and the property grid', '', stamp(src, 'dist/js/page.js and dist/js/router.js'), '',
        '`createPage` gives a page the bookkeeping it always needs — a title, a status/error notice, a busy overlay around an action, a breadcrumb trail — built from elements already in your markup: it never creates or owns them, only drives the props they already have (the one exception is the loading overlay, so you write no overlay markup). The header of `js/page.js`, verbatim:', '', fence('text', src.pageHeader), '',
        '## Busy state', '', 'Busy is counted: every action holds a token, so two overlapping `page.busy(fn, label)` calls never clear each other. `page.isBusy` stays true until the last one ends and `page.busyLabel` is the most recent one still running. For work that is not a promise use `const end = page.begin(\'Saving…\'); try { … } finally { end(); }` (`end` is safe to call twice); `page.onBusyChange(({ busy, label }) => …)` returns its unsubscribe. A rejection releases only its own token. The overlay created for `body` appears only after `BUSY_DELAY` (150 ms, so a fast action never flashes it) and stays at least `BUSY_MIN_TIME` (300 ms); pass `delay` and `minTime` to change them. It wraps `body` without moving it (no layout shift), sets `aria-busy` on it while any action runs, announces the label politely and never traps focus. `createPage({ fullscreen: true })` is the app-scope variant (a fullscreen overlay, nothing wrapped). An `overlay` element you placed yourself still works, driven at once (no delay) unless you pass `delay`. Labels are text, never markup. `page.destroy()` releases every token and timer and puts `body` back.', '',
        '## Drive breadcrumbs and the title from a route tree', '', 'Do not hand-build the trail on every page: declare a route tree once with the vanilla router module and pass it in. The header of `js/router.js`, verbatim:', '', fence('text', src.routerHeader), '',
        fence('js', "import { mountRouter } from './plainkit/js/router.js';\nimport { createPage } from './plainkit/js/page.js';\n\nconst router = mountRouter(document.body, {\n    routes: [{ path: '/', label: 'Home', children: [{ path: '/orders/:id', label: p => `Order ${p.id}` }] }],\n    intercept: true,\n});\nconst page = createPage({ breadcrumb: crumbsEl, router });   // sets breadcrumbs and title on every route change"), '',
        '`label` is a string or `(params) => string`, `crumb: false` skips a route, and `router.navigate(path)`, `crumbs()`, `current()`, `subscribe(fn)` and `destroy()` (which also stops `createPage` following it) are the handle. For an app on static hosting use hash mode, `mountRouter(el, { routes, mode: \'hash\' })`: addresses are `#/<path>?<query>`, an unknown address is a normal match with `status` 404 (never null, never an exception), and `current()` is `{ path, url, params, query, label, status }`. `guard: route => true | { allow: false, redirect }` runs before anything is rendered and denies (status 403) on anything but `true` or a throw; a redirect is followed only when it is an app-relative path. `aliases: { \'/elements/:name\': \'/gallery/elements/:name\' }` keeps old addresses working (params and query carry over), `notFound` or a `{ path: \'*\' }` route sets the not-found page, and `navigate(to, { replace })` refuses anything that is not an app-relative path. Route params and query are untrusted text: put them in with `textContent`. A Blazor app keeps `NavigationManager`; this is for the vanilla SDK.', '',
        '## A panel that loads on its own', '', '`pk-card` has no loading, empty or error state of its own (it renders no other element). A single panel that loads on its own (a dashboard widget) is a `pk-card` whose body the page draws into: `import { showState } from \'./plainkit/js/page-shell.js\'` (or `renderState` from `js/page-states.js`), then `const box = document.createElement(\'div\'); card.replaceChildren(box); showState(box, \'loading\', { label: \'Loading revenue\' })`, later `showState(box, \'error\', { error: err, retry: () => reload() })` for a danger alert with Retry or `\'empty\'` with `{ heading, description }`, and finally `card.replaceChildren(content)`. The card\'s heading, actions and footer are unchanged in every state. Migrating from `<pk-card state="loading">`, `stateHeading`, `stateDescription` and `card.retry`: draw the state yourself as above; `pk-dashboard-page` already does this for its widgets.', '',
        '## A live property inspector', '', 'A property inspector is `pk-property-grid`: `grid.config = { groups: [{ heading, collapsed?, fields: [{ key, type: \'text\'|\'number\'|\'unit\'|\'range\'|\'color\'|\'select\'|\'switch\', label, required?, min?, max?, options?, units?, visibleWhen?: { key, equals } }] }] }`, `grid.values = {...}` for the starting values, and `pk-property-change` (`detail.key`, `value`, `values`, `valid`) per edit. Drive it live without a rebuild (focus, scroll and open groups stay): `grid.setValue(\'width\', 640)`, `grid.errors = { width: \'Taken\' }`, and `grid.state = { note: { disabled: true }, seed: { hidden: true } }`; `visibleWhen` shows a property only while another has a given value. A `unit` property is a number with a unit picker (`units: [\'px\', \'%\']`, the first is the default): its value and the event\'s `value` are `{ value, unit }`, and `min`/`max` apply to the number. Keyboard across properties: Ctrl+Up/Down move to the previous or next enabled, visible property (Ctrl+Home/End the first or last); a switch takes the plain arrows and Home/End as well. Tab is never trapped.', ''].join('\n');
}

function listsMd() {
    return [
        '## Lists: select rows across the pages of a `pk-table`', '', "A `manual` table shows one page, so select-all has two meanings. Set `total` to the number of rows that match the current query (all pages) and the selection spans pages: `selected` keeps its ids when you replace `rows` for paging, search or sort (clear it yourself when the query changes). Once every loaded row is selected the bulk bar offers a \"Select all N rows\" button (a real, named button inside the polite status); choosing it sets `selectScope` to `\"all\"` and raises `pk-select-all` with `{ scope: 'all', count: total }`. The event never carries the ids: the host expands \"all\" by asking its data source again with the query it already holds. Selecting the loaded rows raises `pk-select-all` with `{ scope: 'page', count }` (and `pk-select` with the ids); any change of the selection, or clearing it (\"Clear selection\" in the same button), returns `selectScope` to `\"page\"`.", '',
        '## Lists: page, search and select with `pk-data-table`', '', "Do not wire `pk-table`, `pk-table-filters` and `pk-pagination` together by hand: one `pk-data-table` owns the query, the load and the states. Set its plain props (`columns`, `filters`, `empty`, `noResults`, `loadError`, `page-size`, `page-size-options`, `sort`, `sort-dir`, `hide-search`, `search`, `search-label`, `search-debounce`, `pager-label`, `label`, `caption`, `add-label`) and the `load(query)` callback property (`query` is `{ page, pageSize, sort, sortDir, search, filters }`, return `{ rows, total }`; a second argument `{ signal }` is an `AbortSignal` aborted when a newer request replaces it, so pass it to `fetch`); it shows loading, an error with Retry and the empty state, and drops a response that a newer request has overtaken. `refresh()` reloads, `query` reads the current query. With `selectable` the ids in `selected` survive paging and searching and `pk-select` carries `{ selected, scope, query }`: for scope `\"all\"` (\"Select all N rows\") run the bulk action on the server against `query`, never against `selected`; a new search or filter returns the scope to `\"page\"`. Custom cell content is a child with `slot=\"cell-<rowId>-<key>\"` (as in `pk-table`). Per-row commands are `rowActions` (one item shape `{ key, label, icon, variant?, group?, hint?, confirm? }`, an icon column at the inline end named with the row title; one `pk-action { key, id, row }` per press; a `warn` action asks first; more than `rowActionsMax` (3) or a `group` folds into a menu; a row's `_actions { key: { disabled?, hidden?, hint? } }` is per-row state): slot a cell only for custom content. Rows open through `clickable` (or a `rowHref(row)` callback): a click or Enter on the focused row raises `pk-row-click` with `{ id, row }` on the table, and `currentRow` (a row id) marks the row open elsewhere. `cards`, `striped`, `density`, `maxHeight` and `stickyHeader` go straight to the table as on `pk-table`. Bulk-action buttons go in a child with `slot=\"bulk\"` (shown in the selection bar). A child with `slot=\"empty\"` replaces the built-in empty state (when no search is active); `no-results` words the empty state while searching and `load-error` the error heading; a rejected load also raises `pk-load-error` with `{ error }`. A reader's sort, search, filter, page or page-size change raises `pk-query-change` with `{ sortKey, descending, search, page, pageSize, filters }` (not for props set from script). A list page is `pk-list-page` (title bar, actions, route wiring) on top of it; its `list` page type takes `selectable`, `rowKey`, `bulkActions: [{ id, label, variant? }]` and the callbacks `onSelect(detail, ctx)` (the `pk-select` detail) and `onBulk({ action, selected, scope, query }, ctx)` (return a promise: the list reloads and the selection clears when it settles)."];
}

function customSdkMd(src) {
    return ['# Ship a custom SDK: theme and breakpoint exports', '', stamp(src, 'the theme editor\'s Custom SDK tab and dist/js/zip-store.js'), '',
        'A consumer\'s theme and breakpoint widths are two independent choices, both made in the theme editor\'s **Custom SDK** tab (`mountThemeEditor(el)`; the Theme page of the site has it, and `PkThemeEditor` shows the same tab in Blazor). Do not hand-edit `dist` to change a width: the tab does it with checked transforms.', '',
        '1. **Only colours and styles (the common case):** tick Theme, untick Breakpoints, export. The zip is `plainkit-theme.css` (load it after `plainkit.css`: `<link rel="stylesheet" href="plainkit-theme.css">`), `plainkit.custom.json` and a `README.md`; no SDK file changes. Blazor: put the file in `wwwroot` and link it after the PlainKit stylesheet in `App.razor` or `_Host.cshtml`. The Download plainkit-theme.css button gives just the stylesheet.',
        '2. **Different breakpoint widths:** tick Breakpoints (whole px 320 to 2560, ascending, at least 64 apart; `phone`, `tablet`, `wide` keep their names). The table shows which elements and properties change at each and which viewport widths flip. The export is a zip of `dist/` with every `@media` width, `--pk-bp-*` and the report rewritten and `manifest.json` recomputed (size and SHA-384 per file), (with `dist/modules/` too when the modules are deployed next to the runtime; each unit has its own recomputed manifest), plus `plainkit.custom.json` and a `README.md` naming the version and the settings. Tick Theme as well and the theme is also baked into `plainkit.css` and `plainkit.min.css`.',
        '2b. **Breakpoints of your own:** the breakpoint ruler in the same tab adds a breakpoint from a device preset (large phone 480, tablet 768, laptop 1366, desktop 1536, ultrawide 1920) or by hand, and renames or removes it (lowercase letters and digits, 64 px or more from every other). The zip then holds `plainkit-breakpoints.css` (load it after `plainkit.css`) with `data-show-above="name"` (hidden at and below the width) and `data-hide-above="name"` (hidden above it) for each; the elements of the SDK keep their three. Every rewrite must find its target the expected number of times or the export stops with a message.',
        '3. **Change it again later:** paste `plainkit.custom.json` into the tab\'s Import box.',
        '4. Use the exported `dist/` wherever the release `dist` is used and keep scripts on `js/breakpoints.js` (it reads `--pk-bp-*`), never a literal width. It all runs in the browser with same-origin reads of the shipped files, each checked against its release hash; nothing leaves the page. Blazor: `PkThemeEditor` raises an event after each export carrying the zip name and bytes, so the app can save it; to serve a custom `dist`, unzip its `dist/` into `wwwroot/_content/PlainKit.Blazor/plainkit/` (a file in the app wwwroot at the package static-asset path replaces the package one; there is no option). A page that wants the breakpoints of your own from `plainkit.custom.json` without the stylesheet file calls `applyBreakpointClasses` in `js/breakpoint-classes.js` (the same two attributes, written into an adopted stylesheet; `update` swaps widths, `remove` undoes it). Elements keep their compiled widths: only a custom build changes those.', '',
        '## The zip writer underneath', '', 'The export above is written by a general, dependency-free, store-only `.zip` builder; reuse it for your own export/download feature. The header of `js/zip-store.js`, verbatim:', '', fence('text', src.zipStoreHeader), '',
        fence('js', "import { zipStore } from './plainkit/js/zip-store.js';\n\nconst blob = await zipStore([{ path: 'report.csv', data: csvText }]);"), ''].join('\n');
}

function themingMd(src) {
    const { dark, light, root: shared } = src.tokens;
    const names = [...new Set([...Object.keys(dark), ...Object.keys(light), ...Object.keys(shared)])];
    const groups = [['color', /^--color-/], ['space', /^--space-/], ['text', /^--text-/], ['radius', /^--radius-/], ['shadow', /^--shadow-/], ['font', /^--font-/], ['z-index', /^--z-/]];
    const val = n => (n in dark || n in light ? [dark[n] ?? '', light[n] ?? ''] : [shared[n] ?? '', shared[n] ?? '']);
    const out = ['# Theming and tokens', '', stamp(src, 'core/tokens/tokens.css'), '',
        `Two themes and three densities are token sets, not separate stylesheets (an optional theme may be one: \`dist/themes/<name>.css\`, linked after \`plainkit.css\` on purpose, never part of it): set ${code('data-theme="dark"')} or ${code('data-theme="light"')} (and optionally ${code('data-density="compact"')} or ${code('data-density="spacious"')}) on \`<html>\` or on any element to theme only that subtree. Every colour, size, space and shadow is a CSS custom property (${src.tokenCount} declarations in the token stylesheet); use them, never literal colours. \`dist/js/theme.js\` exports ${src.themeExports.map(code).join(', ')}. To change a token, override it in a stylesheet you load after \`plainkit.css\` (an inline \`style\` attribute is blocked by the CSP; setting properties from script through \`element.style.setProperty\` is fine). \`mountThemeEditor\` (see \`tools.md\`) edits and exports these overrides.`, '',
        fence('css', ':root[data-theme="dark"] {\n    --color-accent: #7c3aed;\n}\n:root[data-theme="light"] {\n    --color-accent: #6d28d9;\n}'), ''];
    for (const [title, re] of groups) {
        const rows = names.filter(n => re.test(n)).map(n => { const [d, l] = val(n); return [code(n), d === l ? code(d) : code(d), d === l ? '(same)' : code(l)]; });
        if (rows.length) out.push(`## ${title} tokens`, '', table(['Token', 'Dark (or shared)', 'Light'], rows), '');
    }
    const used = new Set(groups.flatMap(([, re]) => names.filter(n => re.test(n))));
    const other = names.filter(n => !used.has(n)).sort();
    out.push('## Other tokens', '', 'Element and layout tokens (chart, code viewer, control heights, field states, ...). Names only; the values are in `dist/plainkit.css`.', '', other.map(code).join(' '), '');
    out.push(...breakpointsMd(src));
    return out.join('\n');
}

// The named breakpoints, from tokens/breakpoints.json and the build's analysis (dist/breakpoints.report.json), so the numbers here are the shipped ones.
function breakpointsMd(src) {
    const rows = src.breakpoints.map(b => { const r = src.breakpointReport.byBreakpoint[b.name]; return [code(b.name), `${b.width}px`, code(`(max-width: ${b.width}px)`), code(`(min-width: ${b.width + 1}px)`), code(`--pk-bp-${b.name}`), `${r.elementCount} element${r.elementCount === 1 ? '' : 's'}, ${r.ruleCount} rule${r.ruleCount === 1 ? '' : 's'}`]; });
    return ['## Breakpoints', '',
        'The page and the elements respond at named widths, desktop-first: a rule for a breakpoint applies at that width **and below**. Custom properties cannot be used inside `@media`, so the widths are resolved when the SDK is built (`core/tokens/breakpoints.json`); a prebuilt `dist` has these values, and other widths need a rebuild. The elements already respond on their own: do not restyle them at these widths.', '',
        table(['Name', 'Width', 'At or below', 'Above', 'Custom property', 'What changes there'], rows), '',
        'The SDK\'s own element CSS writes these as `(--phone)` and `(--above-phone)`, which its build resolves; that syntax works only inside the SDK, not in your stylesheet.', '',
        `In **your own** stylesheet write the literal query with the same width (${src.breakpoints.map(b => code(`(max-width: ${b.width}px)`)).join(', ')}); a variable does not work in \`@media\`. In a script read the width from the page, never repeat the number: ${code("import { mediaBelow } from './plainkit/js/breakpoints.js'")} then ${code("mediaBelow('phone').matches")} (also ${code('mediaAbove(name)')}, ${code('breakpoint(name)')} for the number, ${code('belowQuery(name)')} and ${code('aboveQuery(name)')} for the query text). What each breakpoint changes, element by element, is in \`dist/breakpoints.report.json\`.`, ''];
}

function loadingMd(src) {
    // The table from PUBLISHING.md; "below" (a later section of that file) is named.
    const rows = section(src.publishing, 'How people get the SDK').replace('(below)', '(see PUBLISHING.md)');
    return ['# Loading Plainkit', '', stamp(src, 'PUBLISHING.md, dist/js/plainkit.js and dist/js/loader.js'), '',
        `This bundle is for Plainkit ${src.version}. Pinned versions come from the GitHub release zips (\`plainkit-dist-${src.version}.zip\` is the runtime; \`plainkit-modules-${src.version}.zip\` is the dev tools, unzipped into the same folder, so it lands at \`dist/modules/\`) or the NuGet package (both units); the Pages site is the latest \`main\` and is not pinned.`, '',
        '## Ways to get it', '', rows, '',
        '## Wire a page', '', 'Link one stylesheet and start the elements from a script file (an inline script is blocked under a strict CSP). `plainkit/` below is wherever you copied or serve `dist`. Importing the entry module is not enough: `initPlainkit()` must be called (a `<script src="plainkit/plainkit.js">` alone defines no element). `dist/js/init.js` is the small entry, `initPlainkit` alone; `dist/js/plainkit.js` (also reachable as `dist/plainkit.js`) is the same plus the dynamic-value, theming and colour helpers, in case a page uses those too. `modulepreload` links for the loader, its logger, the element registry and the base every element shares let the browser fetch them in parallel instead of one round trip at a time as each is discovered; worth adding on a page that uses `pk-*` elements.', '',
        fence('html', '<link rel="stylesheet" href="plainkit/plainkit.min.css">\n<link rel="modulepreload" href="plainkit/js/loader.js">\n<link rel="modulepreload" href="plainkit/js/log.js">\n<link rel="modulepreload" href="plainkit/elements/registry.js">\n<link rel="modulepreload" href="plainkit/js/element.js">\n<link rel="modulepreload" href="plainkit/js/element-core.js">\n<script type="module" src="app.js"></script>\n<pk-alert kind="info" heading="It works">No framework, no build.</pk-alert>'), '',
        fence('js', "import { initPlainkit } from './plainkit/js/init.js';\ninitPlainkit();"), '',
        'The full entry module `dist/js/plainkit.js` (also reachable as `dist/plainkit.js`), verbatim:', '', fence('text', src.entryHeader), '',
        `Exports of the full entry module: ${src.entryExports.map(code).join(', ')}.`, '',
        '## How elements load', '', `\`initPlainkit(root = document)\` installs the declarative openers, imports the modules of the \`pk-*\` tags found under \`root\` (each element is its own module, \`dist/elements/<name>.js\`, found by name: \`pk-card\` is \`dist/elements/card.js\`) and watches for tags added later. A tag with no module (usually a typo, checked against \`registry.js\`) is logged as a warning by the \`loader\` scope and stays inert. Exports of \`dist/js/loader.js\`: ${src.loaderExports.map(code).join(', ')}.`, '',
        '`dist/manifest.json` lists the runtime files with their size and SRI hash (`dist/modules/manifest.json` does the same for the modules unit, `dist/manifest.extras.json` for the files the npm package leaves out, which is also where the agent docs are); the SDK makes no runtime request to another origin. Editor support is generated into `dist/`: `custom-elements.json`, `vscode.html-custom-data.json`, `web-types.json`, `elements.d.ts`, `elements.vue.d.ts`. The npm package does not carry them; they are the package `plainkit.ide` (`plainkit.ide-<version>.zip`, the Pages folder `packages/plainkit.ide/`, and the full `plainkit-dist-<version>.zip` and `dist/`). `elements/api.json` (the element API the dev tools read) is in `plainkit.tools`, not in the npm package.', ''].join('\n');
}

const SDK_GAPS = [
    'Class-based components are gone. The old `.btn`, `.card`, `.modal-*`, `.notice`, `.dg-*` and similar CSS classes no longer exist; every component is a `pk-*` element (the page layer, `plainkit.css`, holds tokens, base styles, spacing, typography, table content and utilities).',
    'No inline `style` attributes, `<style>` elements, inline event handlers or inline scripts: the toolkit is built for `script-src \'self\'; style-src \'self\'`. Use props, `::part()` and CSS custom properties from a stylesheet, and scripts from files.',
    'Use only elements that exist (see `elements-index.md`). If a component you need is missing, say so instead of building a one-off; the missing-components list is tracked as an issue in the repository.',
    'The Guides (the Guides module of the site app, from Markdown in core/site/guides/content) are a first set of eight: getting started with the SDK and with Blazor, choosing what to build with, building an app (`mountApp`, modules and the page types), theming and tokens, responsive design and breakpoints, logging, migrating from the compat classes. The Guides have a search box (title and full-text, from a build-time word index), but no versions and no HTML/Blazor tabs yet, so the references in this skill remain the full documentation.',
    'The planned reactive layers (templates with expressions, `defineElement`, app islands, single-file components) are not built. Behaviour is plain: props are attributes or properties, events are `addEventListener`, forms and `data-theme` work natively.',
    'The layout builder (`mountLayoutBuilder`, `dist/modules/layout-builder/`) has pointer/touch drag-and-drop at any depth: a palette element or an existing node (the Move chip) drops into the innermost container under the pointer, in the slot it is over, at the position an insertion line shows (Alt: one container out); the keyboard and touch path is the Move into list in Properties and Alt+arrows, Edit > Move out/in. Its chrome is a `pk-dock`; at phone width that becomes one tab strip with the File and Edit menus still in its toolbar, so Save stays reachable by touch alone. A bottom group of Problems (what the validator reports; a click selects the node), Console and Events tabs (what the builder said and emitted) is built on first show; View > Hide bottom panel closes the three and Show restores them. The dock opens on the Palette tab on a phone (no way yet to open on the canvas). The saved page JSON is version 2 when a node carries `name`, `on` (event to at most 32 actions of the closed verbs set, call, emit, toast, open, close, navigate, run) or `style` (token references only): the validator refuses anything else, and `js/bindings.js` (`runBindings(root, bindings)`, loaded lazily) runs the actions inside a root without evaluating text. Properties has a Bindings section (a name, and rows "When [event] -> [action] [target] [property] [value]" with the pickers taken from the element API and the page\'s names; each edit is `setBindings`, undoable and refused with the model\'s reason shown under the rows), and the Preview toggle above the canvas runs the bindings on the real elements (design stays inert; leaving Preview restores the page); `builder.preview(on?)` reads or sets it. Properties also has a Styles section: for the selected element one pick list per `cssProperties` hook (the `--pk-<element>-<part>` contract) offering the global tokens (colour, space, radius, shadow, text, duration), an "Add a token override" list and a custom property row; styles are tokens only (a raw value such as `10px` is refused with the model\'s reason, shown under the rows), each edit is `setStyle` (undoable, saved as `style` on the node), and the canvas shows them through one adopted stylesheet keyed `[data-lb-id]`, so no `style` attribute is written anywhere (canvas, `toHtml`, the HTML tab) and the page runs under a strict CSP. The Download action in the HTML tab saves the page as static files (`page.html` with `data-pk-id` handles, `page.css` with the token and hook rules, and `page.bindings.json` plus a `pk-bindings.js` entry (imports `js/bindings.js` from the SDK dist folder it sits in) only when the page has bindings; no `style` or `on*` attribute, no inline script), and `docFromBundle` reads them back into an equal document. A Commands tab in the bottom group is a command line over the page (`select <name|id>`, `insert <tag> [into <name|id>]`, `remove`, `move <x> into <y>`, `set <x> <prop> <value>`, `bind <x> <event> <verb> ...`, `style <x> <hook> <token>`, `export html|css|bindings`, `undo`, `redo`, `problems`, `help`): every command goes through the same model operations as the panels (so placement rules, validation and undo apply), prints structured text lines, shows a refusal or an unknown command as an error line, recalls history with the arrow keys and completes with Tab. The `script` command shows a Script box that runs a `.pkscript` test over the preview (`click <name>`, `expect <name> <prop|text|attr x> <is|contains|not> <value>`, `wait <ms>`, `wait until expect ...`, one step per line, plain node names only, at most 50 steps and 30 s): a passing run prints one line per step and a summary, a failing `expect` prints expected and actual and stops, and the page is left unchanged. An exported page with `pk-*` elements and no bindings also gets `pk-load.js` (the loader alone) so it is upgraded and styled. The iframe device preview, reusable blocks and the Blazor `PkLayoutBuilder` wrapper are not built yet.',
    'Sample layouts are markup only. A sample pattern or template that needs behaviour ships a script of its own (a pattern\'s is shown in `patterns.md`, a template\'s in `templates.md`). Their data is placeholder text.',
    '`PkDialog` (`confirm`, `alert`, `prompt`) becomes a global when a `pk-dialog` has connected, and `PkToast` (`show`) when a `pk-toast-stack` has, so the page must contain one before you call them.',
    'Loading `dist/plainkit.js` as a script does not define any element by itself: the page has to call `initPlainkit()` (see `loading.md`).',
];
// Lines of a STANDARDS.md section that are about the toolkit's own development (its scan allow-list, budgets, module folders) are left out.
const appFacing = text => text.split('\n').filter(l => !/security\.allow|budget|module folder|innerHTML/.test(l)).join('\n');
function sdkGapsMd(src) {
    return ['# Known gaps and rules', '', stamp(src, 'CHANGELOG.md, core/README.md, core/STANDARDS.md and the element sources'), '', `Plainkit ${src.version} is a pre-release. Things an agent should not assume:`, '', SDK_GAPS.map(g => `- ${g}`).join('\n'), '',
        '## Rules from the standards', '', appFacing(section(src.standards, 'Security (CSP)')), '', appFacing(section(src.standards, 'Styling')), ''].join('\n');
}

// issue 768: the tier namespace move, a Blazor-only step of the upgrading recipe.
const BLAZOR_NAMESPACE_STEP = ['## 5b. Moving from an earlier release: tier namespaces (Blazor)', '',
    'In this release the generated components of the component, page and shell tiers live in `PlainKit.Blazor.Components` (`PkTabs`, `PkKanban`, `PkDetailLayout`, `PkDataTable<TItem>` ...), `PlainKit.Blazor.Pages` (`PkWizardPage`, `PkRecordPage`, `PkListPage<TItem>` ...) and `PlainKit.Blazor.Shells` (`PkAppShell`); base elements (`PkButton`, `PkCard`, `PkInput` ...) stay in `PlainKit.Blazor`. Razor resolves a tag only through an `@using`, so a build full of RZ10012 ("add a @using directive"; a *warning*, so the build may still succeed and render nothing) means: add `@using PlainKit.Blazor.Components`, `@using PlainKit.Blazor.Pages` and `@using PlainKit.Blazor.Shells` to `_Imports.razor` (keep `@using PlainKit.Blazor`). This is mechanical; do it first. The generic `PkDataTable<TItem>` and `PkListPage<TItem>` need these lines for every tag.', '',
    'C# needs nothing for the common cases: the package ships `buildTransitive/PlainKit.Blazor.targets`, which adds the three namespaces as global usings, so `typeof(PkTabs)`, `@ref` fields, code-behind and `OpenComponent` resolve through the namespace alone (generic components included). The same file adds an explicit alias per moved non-generic component (`PkTabs` for `PlainKit.Blazor.Components.PkTabs`); the aliases are redundant with the namespace usings, kept for explicitness for one minor version and then removed. If a C# file still does not resolve a moved type, add `using PlainKit.Blazor.Components;` (or `.Pages`, `.Shells`) to it.', ''];

// Names removed or renamed between versions, as a lookup: the changelog's Breaking entries say it per release, this is the same list in one place so an app on an old version can search it for what it uses.
const BLAZOR_REMOVED_STEP = ['## 5c. Names that were removed or renamed (Blazor)', '',
    'A removed name has no obsolete alias. In C# the app stops compiling (CS0103, CS0115, CS0117), which is the signal. A removed component used as a Razor tag is only a *warning*: RZ10012 "Found markup element with unexpected name", the build can look green and the page renders an unknown element, so turn RZ10012 into an error while you upgrade (`<WarningsAsErrors>RZ10012</WarningsAsErrors>` in the .csproj) and search the app for each name in the left column; the right column is the replacement.', '',
    '| Old | Now |', '| --- | --- |',
    '| `PkDataList<TItem>`, its `Items`, `CurrentId` and `LoadAllIds` | `PkDataTable<TItem>` with `Load` (a `PkListRequest` in, a `PkListResult<TItem>` of the page and the total out; a list you already hold goes in `PkListResult`), `CurrentRow`; for `LoadAllIds` run the bulk action against the query that `OnSelect` carries when the scope is `all` (`args.ToRequest()`) |',
    '| `<PkRawTable>` | `<PkTable TItem="object">` with `HeadContent`, `ChildContent`, `FootContent` (same parameter names; see `table-raw-mode.md`) |',
    '| `<PkFieldListRow>` (`Label`, `Value`, `SkipEmpty`, `When`) | plain `<dt>`/`<dd>` in `PkFieldList`: an empty `dd` hides its pair; `ShowEmpty` on the list for `SkipEmpty="false"`; `@if` for `When` |',
    '| `PageBase.ShowBusyOverlay`, `BusyDelay`, `BusyMinTime`, `Clock` | `<PkLoadingOverlay Busy="@IsBusy" Delay="150" MinTime="300" Label="@BusyLabel">`: the overlay owns the timing; `PageBase` keeps only the busy count and label |',
    '| `PkEmptyState.DescriptionContent` | `ChildContent` (a link back or a button goes in `ActionContent`) |',
    '| `PkPageHeader` `Crumbs` drawing a `pk-breadcrumb` child | the same `Crumbs` parameter, but the `pk-breadcrumb` is now inside the header\'s shadow tree: a bUnit `Find("pk-breadcrumb")`, a browser test or a style that looks for it in the page DOM finds nothing (assert on the `crumbs` attribute, a JSON array of `{ label, href }`, instead) |',
    '| `PkCardMenu` built by hand from `PkDropdown` and an icon `PkButton` | `PkCardMenu` (generated from `pk-card-menu`); the generated components now live in tier namespaces, see the previous step |', ''];

const SDK_REMOVED_STEP = ['## 5b. Names and behaviour that changed (SDK)', '',
    'Nothing is removed without a Breaking entry in the changelog; these are the ones that need a search of the app:', '',
    '- `createPage` no longer runs its own busy timers: `pk-loading-overlay` owns the rule (`delay`, `min-time`, both default 0 on the element; the page hands it 150 and 300). An app that sets `busy` on its own overlay now sets `delay` and `min-time` there when it needs them.',
    '- `pk-data-table` and `pk-lookup-picker` take plain props only (`columns`, `page-size`, `label`, `filters`, `empty` ...); there is no `config` (removed: a one-key-per-prop migration is in the changelog). A leftover `config` is ignored, with a one-time console warning: search the app, plain HTML and JS-only pages included, for `config=` and `.config =` on these two tags. `pk-data-table` also has `add-label` and `pk-add`.',
    '- `pk-field-list` hides a slotted `dt`/`dd` pair whose `dd` is empty (`show-empty` keeps it): an app that kept empty pairs for layout adds `show-empty`. A light-DOM content element opts out of the hidden-until-defined rule with `"preUpgrade": "visible"` in its meta.',
    '- `pk-page-header` draws a breadcrumb from `crumbs` (JSON), `home-href` and `back-link`; the `breadcrumb` slot still works. The `pk-breadcrumb` it draws is inside the header\'s shadow tree, no longer a child in the page DOM: a test, script or style that queries `pk-page-header pk-breadcrumb` (or `pk-breadcrumb` on the page) for the trail finds nothing now; read `crumbs`, or reach through `header.shadowRoot`.', ''];

// issue 237: a blast-radius recipe for moving a consuming app from an older Plainkit version to a newer one. `findVersion` is the
// skill-specific step (a NuGet PackageReference for Blazor, dist/manifest.json or js/version.js for the vanilla SDK); the rest of the
// recipe (read the changelog, cross-reference the app, checklist, mechanical vs. judgment) is identical for both.
function upgradingMd(src, findVersion, testingNote = '', extraSteps = []) {
    return ['# Upgrading', '', stamp(src, 'CHANGELOG.md and core/tools/api-surface.mjs'), '',
        `This is a blast-radius recipe, not a changelog readout: the goal is a checklist of what to change in *this app*, not a summary of what Plainkit changed in the abstract.`, '',
        '## 1. Find the two versions', '', findVersion, '',
        '## 2. Pull what changed between them', '',
        `\`CHANGELOG.md\` (${code('https://github.com/skulmunkie/plainkit/blob/main/CHANGELOG.md')}, not shipped in the package) has one section per released version, with \`### Breaking\`, \`### Removed\`, \`### Changed\`, \`### Fixed\`, \`### Added\` and \`### Notes\` subsections; every entry names the affected element, component or export and its issue number. Read every version's section between the installed one and the target (a target that is an unreleased build of \`main\` or \`next\` has its newest entries only as the fragments in the repository's \`changelog/unreleased/\` folder: read those too), and pull out ${code('Breaking')}/${code('Removed')}/${code('Changed')} entries first (these are the ones that can break a build or change behaviour silently) and ${code('Added')} second (opportunities, not urgent). A running app already surfaces one more signal for free: an element or a Blazor component that is deprecated but not yet removed logs a one-time console/ILogger warning (\`js/deprecation.js\`) naming what to use instead — check the app's own logs, not just the changelog, for anything still on borrowed time.`, '',
        '## 3. Cross-reference against this app\'s own code', '',
        'A changelog entry only matters if the app uses what it names. For every tag, component, parameter, event or slot the step above turned up, search the app itself (not the Plainkit source) for it — grep for the Razor component name or the element tag, the parameter name, the event name. The output of this step is specific: "this app uses `PkTable`\'s `EmptyContent` in 3 files, and the changelog says it was renamed," not "`EmptyContent` was renamed."', '',
        '## 3b. Let the app tell you about removed CSS classes', '',
        `Removed classes (retired class-based components, removed \`u-*\` utilities) are silent: nothing fails, the styling just disappears, and a grep for names you did not know to look for misses them. \`js/compat-warn.js\` is an opt-in module (zero cost unless imported): \`import { checkCompatClasses } from './plainkit/js/compat-warn.js'; checkCompatClasses();\` in a dev build logs each retired or removed class it finds in the running app, once, with a replacement (scope \`compat\`, warn level). Load the app's main pages with it on and add every warning to the checklist. Do not ship the call to production.`, '',
        '## 4. Produce a checklist, most severe first', '',
        'Group the matches from step 3 by severity (breaking first), each with the file(s) it appears in — the shape a person or another agent can work through and tick off, not a wall of prose.', '',
        '## 5. Say what is mechanical and what needs a judgment call', '',
        'A renamed parameter or component is a mechanical find-and-replace: make the change yourself. A removed component with no direct replacement, or a behaviour change with no compile-time signal, needs a person to decide: flag it on the checklist instead of guessing.', '',
        ...extraSteps,
        '## 6. Report what you found back upstream', '',
        `An upgrade often turns up something Plainkit itself should fix. File it on ${code('https://github.com/skulmunkie/plainkit/issues')} instead of leaving it as a private workaround. File when you find: a bug during or after the upgrade; a gap or missing feature the app works around; a deprecation with no clear replacement; or an inaccuracy in the docs or these skills. A common upgrade-time enhancement is a supported way to test code that depends on an element.${testingNote}`, '',
        'Before you file, search the existing issues, open and closed, for the same problem. If one exists, add a comment with your case and version instead of opening a duplicate; a closed one may be fixed in a newer version than you have.', '',
        'Write it so a stranger can act on it: a generic, reusable title that names the element, component or export and not your app; the smallest repro you can make (a few lines, not your page); actual versus expected behaviour; and the affected Plainkit version. Leave out app-specific names, data, page paths and any other internal details. Give the type in the title or as a label (bug, enhancement or docs) so triage is quick.', '',
        'Record the stopgap in the app next to the code that needs it, with the issue link, and remove it in the pull request that bumps Plainkit to the version containing the fix.', ''].join('\n');
}

// The "Choose before you build" reference: the Guide "Choosing what to build with" (core/site/guides/content) is the one source of the decision path,
// the use-case table and the anti-patterns; this flattens its links (a skill has no Guides page), drops the Blazor section from the SDK skill, and
// appends the catalogue of templates, layouts and patterns from their own meta files so the names cannot go stale.
export const CHOOSING_GUIDE = 'core/site/guides/content/choosing-what-to-build-with.md';
function choosingMd(src, skill) {
    let body = lf(fs.readFileSync(path.join(root, CHOOSING_GUIDE), 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '').trim();
    body = body.replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1');
    if (skill === 'plainkit-sdk') body = body.replace(/^## In Blazor\n[\s\S]*?(?=^## )/m, '');
    const cat = (title, list) => [`## Catalogue: ${title}`, '', ...list.map(t => `- ${code(t.id)}: ${t.summary}`), ''];
    return ['# Choose before you build', '', stamp(src, `${CHOOSING_GUIDE} and the template, layout and pattern meta files`), '',
        'Before you write markup for a page: (1) name the page type or job, (2) look it up in the use-case table below, (3) open the template, layout, pattern or element it names, (4) copy it and change content, slots, props and tokens only. Prefer a template over a layout, a layout over a pattern, a pattern over your own composition, an element over a `<div>`. If nothing fits, say so and record the gap; do not invent a tag or a component.', '',
        body, '',
        ...cat('templates (full pages, templates.md)', src.samples.templates), ...cat('layouts (page anatomies, layouts.md)', src.samples.layouts), ...cat('patterns (small compositions, patterns.md)', src.samples.patterns)].join('\n');
}

// ---------------------------------------------------------------- conformance audit (issue #518, A-8)
//
// The rule table (core/tools/audit/rules.mjs) is the single source (design "Where the rules live in the
// skills"): the CLI (`plainkit audit`), `--list-rules`, `--explain <id>` and this reference all read the same
// RULES array, so the skill documentation cannot describe a rule the engine does not implement. The wrong/right
// snippet for each rule comes from core/tools/audit/examples.mjs, the same table core/tools/audit/rules.test.mjs
// runs through the engine (a "wrong" snippet must produce the rule's id, a "right" one must not), so a rendered
// example is also a tested one. scripts/tests/audit-rules.test.mjs is the parity test that fails when a rule has
// no example, when an id in this file has no RULES entry (or the reverse), or when the CLI and this file disagree.
const FAMILY_TITLES = {
    S: 'S — strict-module standards (security, styling, structure) carried over for a consumer app',
    D: 'D — duplicating an element or its interaction logic instead of using the one that exists',
    P: 'P — pages and app structure: mountApp/defineModule usage versus a hand-built page',
    T: 'T — tokens and standards: literal colours/sizes/fonts, deprecated names, the wrong import path',
    A: 'A — accessibility attributes an element needs to have an accessible name or state',
    B: 'B — Blazor and Razor only: a raw tag or a hand-styled/unknown Pk* component, a Razor-only syntax shape',
};
const exampleFor = id => EXAMPLES.find(e => e.id === id);

/** references/conformance-rules.md: the full rule catalogue, sorted by family, id, category, normal/strict
 * severity, what it detects, the doc anchor, and (when the rule has one) the wrong/right snippet from examples.mjs. */
function conformanceRulesMd(src) {
    const byFamily = new Map();
    for (const rule of RULES) { const list = byFamily.get(rule.category) ?? []; list.push(rule); byFamily.set(rule.category, list); }
    const sections = [...byFamily.keys()].sort().flatMap(fam => {
        const rules = byFamily.get(fam);
        const rows = table(['id', 'normal', 'strict', 'detects'], rules.map(r => [r.id, r.severity.normal, r.severity.strict, r.detects]));
        const perRule = rules.flatMap(r => {
            const ex = exampleFor(r.id);
            const lines = [`### ${r.id}`, '', r.detects, '', `Docs: ${code(r.docs)}`];
            // Fenced as `text`, not `html`/`js`/`css`: several "wrong" snippets are deliberately invalid or use a
            // typo'd tag/import on purpose (that is what the rule catches), and scripts/tests/skills.test.mjs
            // runs every real html/js/css fence in the bundle through the sample checkers, which would reject
            // them. `text` keeps them out of that pass while still rendering as code for a reader.
            if (ex) lines.push('', 'Wrong:', '', fence('text', ex.wrong), '', 'Right:', '', fence('text', ex.right));
            else if (!MANUALLY_TESTED.has(r.id)) lines.push('', '_No wrong/right example yet._');
            lines.push('');
            return lines;
        });
        return [`## ${FAMILY_TITLES[fam] ?? fam}`, '', rows, '', ...perRule];
    });
    return ['# Conformance rules', '', stamp(src, 'core/tools/audit/rules.mjs and core/tools/audit/examples.mjs'), '',
        `Every rule \`npx plainkit audit\` can report, one row per id: the CLI is the same rule table, so \`--list-rules\` lists these exact ids and \`--explain <id>\` shows the same detects/severity/docs. "normal" and "strict" are the finding's severity in the two modes (\`off\` means the rule does not run at all in that mode); run \`--strict\` before finishing to see errors and warnings both.`, '',
        ...sections].join('\n');
}

const CONFORMANCE_INTRO = 'Before you finish, run `npx plainkit audit --strict` from the app root and fix each finding by its rule id (`references/conformance-rules.md` explains the id; `npx plainkit audit --explain <id>` shows the same thing from the command line). A finding that is a real gap in the SDK — nothing else does the job — goes to the tracker (issue #336 in this repository, or the app\'s own tracker for a consumer project), never a local workaround. For an agent that cannot run Node, the rule families below are the checklist: read the ones that apply to what you just wrote.';

/** The "Check your work" workflow step, filled into {{conformanceChecklist}} in both SKILL.md templates: the
 * `npx plainkit audit --strict` instruction plus the rule families as an inline checklist for an agent that
 * cannot run the CLI (design "for an agent that cannot run Node, the top 10 rules inline as a checklist" —
 * done here per family, since a family is the unit an agent reasons in, not an arbitrary top-10 cut). */
function conformanceChecklistMd() {
    const byFamily = new Map();
    for (const rule of RULES) { const list = byFamily.get(rule.category) ?? []; list.push(rule); byFamily.set(rule.category, list); }
    const lines = [...byFamily.keys()].sort().map(fam => `- **${FAMILY_TITLES[fam] ?? fam}**: ${byFamily.get(fam).map(r => code(r.id)).join(', ')}`);
    return [CONFORMANCE_INTRO, '', ...lines].join('\n');
}

// The "Build an app" reference: the Guide "Build an app" (core/site/guides/content) is the one source, flattened like the choosing guide (a skill has no Guides page).
export const BUILD_AN_APP_GUIDE = 'core/site/guides/content/build-an-app.md';
function buildAnAppMd(src) {
    let body = lf(fs.readFileSync(path.join(root, BUILD_AN_APP_GUIDE), 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '').trim();
    body = body.replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1');
    return ['# Build an app', '', stamp(src, BUILD_AN_APP_GUIDE + ' and the sample in samples/app/'), '', body, ''].join('\n');
}

// ---------------------------------------------------------------- Blazor

const componentOfTag = tag => pkName(tag);

function paramSets(mapParam, apiEl) {
    if (!mapParam) return '';
    const kind = mapParam.map ?? (mapParam.prop !== undefined ? 'prop' : mapParam.slot !== undefined ? 'slot' : mapParam.event !== undefined ? 'event' : mapParam.cssProperty !== undefined ? 'cssProperty' : mapParam.text !== undefined ? 'text' : 'wrapper');
    if (kind === 'prop') return `attribute ${code(kebab(mapParam.prop))}`;
    if (kind === 'slot') return mapParam.slot ? `slot ${code(mapParam.slot)}` : 'default slot';
    if (kind === 'event') return `event ${code(mapParam.event)}`;
    if (kind === 'cssProperty') return `CSS property ${code(mapParam.cssProperty)}`;
    if (kind === 'text') return 'text content';
    return '';
}

function componentSection(src, tag, enumMap) {
    const comp = componentOfTag(tag);
    const el = src.api.find(e => e.tag === tag);
    const razor = src.razor[comp];
    const mapping = src.mappings[tag.replace(/^pk-/, '')];
    const out = [`## ${code(comp)}`, '', `${code('<' + tag + '>')}: **${el.title}** (${el.group}). ${el.summary}`, ''];
    if (!razor) {
        out.push(`**Not available as a component in this package.** Use the element directly in markup: ${code('<' + tag + '>')} with its props, slots and events as documented in the \`plainkit-sdk\` skill (\`elements-${groupSlug(el.group)}.md\`). See \`known-gaps.md\`.`);
        return out.join('\n');
    }
    if (razor.kind === 'hand-written') out.push('Hand-written component (not generated).', '');
    const mp = new Map((mapping?.params ?? []).map(p => [p.name, p]));
    const names = new Set(razor.params.map(p => p.name));
    const rows = razor.params.map(p => {
        const base = p.type.replace(/\?$/, '');
        const en = enumMap.get(base);
        const twoWay = p.name.endsWith('Changed') && names.has(p.name.slice(0, -7)) ? `two-way pair of ${code(p.name.slice(0, -7))}` : paramSets(mp.get(p.name), el);
        return [code(p.name), code(p.type), en ? `${en.members.map(code).join(' ')}` : '', twoWay, p.doc];
    });
    out.push('**Parameters**', '', table(['Parameter', 'Type', 'Enum values', 'Sets', 'Description'], rows));
    const binds = razor.params.filter(p => p.name.endsWith('Changed') && names.has(p.name.slice(0, -7))).map(p => code('@bind-' + p.name.slice(0, -7)));
    if (binds.length) out.push('', `Two-way binding: ${binds.join(', ')}.`);
    const named = razor.params.filter(p => /^RenderFragment/.test(p.type) && p.name !== 'ChildContent');
    if (named.length && names.has('ChildContent')) out.push('', `When you set a named fragment (${named.map(f => code(f.name)).join(', ')}), write the body as an explicit ${code('<ChildContent>')} tag too: Razor does not allow an implicit body next to a named fragment.`);
    const events = src.events.filter(x => x.raisedBy.includes(comp));
    if (events.length) out.push('', '**Event args**', '', table(['Event', 'Args class', 'Fields'], events.map(x => [code(x.event), code(x.name), x.fields.map(f => `${f.name}: ${f.type}`).join(', ')])));
    const skipped = src.manifest.notGenerated.filter(n => n.component === comp);
    if (skipped.length) out.push('', '**Not available as parameters** (they do not exist; do not use them)', '', table(['Parameter', 'Why'], skipped.map(n => [code(n.param), n.reason])));
    const todo = src.manifest.typesToDefine.filter(n => n.component === comp);
    if (todo.length) out.push('', '**Type not defined yet**', '', table(['Parameter', 'Why'], todo.map(n => [code(n.param), n.reason])));
    out.push('', `Element details (parts, CSS custom properties, methods, accessibility): ${code(tag)} in the \`plainkit-sdk\` skill.`);
    return out.join('\n');
}

/** What the pk-table element does today, as sentences derived from its meta (so they cannot go stale): the current-row prop, keyboard rows, a sort that clears. */
function tableFacts(src) {
    const el = src.api.find(e => e.tag === 'pk-table');
    if (!el) return [];
    const prop = n => el.props.find(p => p.name === n);
    const event = n => el.events.find(e => e.name === n);
    const facts = [];
    if (prop('currentRow')) facts.push('The table marks the open record with `CurrentRow` (the row id: tinted, an accent bar and `aria-current`); `PkDataTable` passes it through.');
    if (/tab stop/.test(prop('clickable')?.description ?? '')) facts.push('`Clickable` rows are keyboard stops (Enter or Space activates).');
    if (/cleared/.test(event('pk-sort')?.description ?? '')) facts.push('A third activation of a sortable header clears the sort (`OnSort` reports a null key and direction).');
    if (/in the cards layout too/.test(el.props.find(p => p.name === 'columns')?.description ?? '')) facts.push('A `HidePhone` column is hidden in the `cards` layout too.');
    if (prop('editable')) facts.push('`Editable` edits cells in place (columns with an `Editor`); it has no column resize yet; editors are text, number, select and date (an ISO date string). At 500 rows or more it windows like any table (the active and the edited row stay drawn, arrows, PageUp/PageDown and Ctrl+Home/End move by row, paste and undo reach rows that are not drawn), unless the table is expandable.');
    return facts;
}

const TOOL_COMPONENTS = ['PkGallery', 'PkCodeExplorer', 'PkScorecard', 'PkPerformance', 'PkConsole', 'PkLogs', 'PkLogSettings', 'PkQuality', 'PkThemeEditor', 'PkDevTools', 'PkStyles', 'PkScripts', 'PkReconnect', 'PkDevToolsWorkspace', 'PkToolDock', 'PkToolDockPanel'];

function blazorFiles(src) {
    const files = new Map();
    const enumMap = new Map([...src.manifest.enums.map(e => [e.name, { name: e.name, members: e.members }]), ...src.enums.map(e => [e.name, e])]);
    const bySlug = new Map();
    for (const e of src.api) { const s = groupSlug(e.group); if (!bySlug.has(s)) bySlug.set(s, []); bySlug.get(s).push(e); }
    const index = [];
    for (const [slug, els] of [...bySlug].sort((a, b) => a[0].localeCompare(b[0]))) {
        els.sort((a, b) => a.tag.localeCompare(b.tag));
        files.set(`references/components-${slug}.md`, [`# Components: ${groupTitle(slug)}`, '', stamp(src, 'Generated/*.razor, blazor/mappings, generated.manifest.json and core/dist/elements/api.json'), '', 'Every component renders its element with the parameters you set as attributes. An attribute that is not a parameter (`id`, `class`, `data-*`, `aria-*`, ...) is put on the element as it is, and a `class` is added to the component\'s own (`ExtraClass` on a component that lists it). Names are `Pk` plus the tag in PascalCase.', '', els.map(e => componentSection(src, e.tag, enumMap)).join('\n\n')].join('\n') + '\n');
        for (const e of els) { const c = componentOfTag(e.tag); const r = src.razor[c]; index.push([code(c), code(e.tag), e.group, r ? (r.kind === 'generated' ? 'generated' : 'hand-written') : 'not available', code(`components-${slug}.md`)]); }
    }
    index.sort((a, b) => a[0].localeCompare(b[0]));
    files.set('references/components-index.md', ['# Components: index', '', stamp(src, 'Generated/*.razor and generated.manifest.json'), '', `${index.length} elements; ${index.filter(r => r[3] !== 'not available').length} have a component. Open the file in the last column for the parameters.`, '', table(['Component', 'Element', 'Group', 'Status', 'File'], index), ''].join('\n'));

    const enumsUsed = src.manifest.enums;
    files.set('references/enums.md', ['# Enums', '', stamp(src, 'generated.manifest.json, PkEnums.cs and PkLogging.cs'), '', 'A parameter whose element prop has a fixed set of values is an enum; each member is one attribute value (`ButtonVariant.Primary` is `primary`). A null enum leaves the element\'s own default.', '',
        '## Generated (from the element API)', '', table(['Enum', 'Members', 'Used by'], enumsUsed.map(e => [code(e.name), e.members.map(code).join(' '), e.usedBy.map(code).join(' ')])), '',
        '## Hand-written', '', table(['Enum', 'Members'], src.enums.map(e => [code(e.name), e.members.map(code).join(' ')])), ''].join('\n'));

    const evRows = src.events.map(x => [code(x.event), code(x.name), x.raisedBy.map(code).join(' '), x.fields.map(f => `${f.name}: ${f.type}`).join(', ')]);
    files.set('references/events.md', ['# Events', '', stamp(src, 'Generated/PkGeneratedEvents.cs'), '', 'An event with a detail gives `EventCallback<PkXxxEventArgs>`; the args class has one nullable property per field of the element\'s detail (set only when the element sends it). An event with no detail gives `EventCallback`; `click` gives `MouseEventArgs`. A change event that drives a value is also exposed as a two-way `@bind-` parameter. **Every** `pk-*` event of every element is registered with Blazor and mapped to its args class (the generated `EventHandlers` class; Razor only finds a class with that exact name), so raw markup works too: `<pk-table @onpk-sort="OnSort">` with `void OnSort(PkSortEventArgs e)`, no JavaScript needed (add `@using PlainKit.Blazor`).', '', '**Calling element methods.** The mapped elements expose their documented methods as awaitable calls on an `@ref` to the component: `await _dialog.ShowAsync()` / `HideAsync()` / `ToggleAsync()` (dialog, drawer, popover, tooltip, select-menu, split-button, dropdown, tray, combobox, ...), `await _input.FocusAsync()` (input, select, textarea, checkbox, range, rating, ...), `await _table.RefreshAsync()`, `await _lightbox.ShowAsync(index)`, `await _menu.ShowAtAsync(x, y)`, `bool ok = await _form.ValidateAllAsync()`, `_fieldGroup.FocusFieldAsync(key)` / `SetErrorAsync(key, message)`, `_toastStack.PushAsync(toast)`. Any other method of the element: `await _el.CallAsync("name", arg1, arg2)` or `CallAsync<T>(...)` (arguments and results travel as JSON, camelCase). A method the element lacks does nothing; a call made before the element is defined waits for it. Each call needs the component to have rendered (the `@ref` is set after the first render), so call from an event handler or `OnAfterRenderAsync`, not `OnInitialized`. Static helpers (`PkDialog.confirm`: use `IPkDialogs`), properties and methods taking nodes or functions are not wrapped.', '', table(['Element event', 'Args class', 'Raised by', 'Fields'], evRows), '',
        `Events without a detail (${src.manifest.events.filter(n => !src.events.some(x => x.event === n)).map(code).join(' ')}) use \`EventArgs\`.`, ''].join('\n'));

    // the data table: a typed wrapper over pk-data-table, which is the only place the query, the load and the selection live (#801)
    const dl = src.razor.PkDataTable;
    if (dl) {
        const sig = name => new RegExp('public sealed record ' + name + '(<\\w+>)?\\(([^)]*)\\)').exec(src.cs.listTypesText);
        const req = sig('PkListRequest'), res = sig('PkListResult');
        files.set('references/data-table.md', ['# PkDataTable: a searchable, sortable, server-paged table', '', stamp(src, 'Components/PkDataTable.razor, PkListTypes.cs and PkTableTypes.cs'), '',
            'A hand-written component, a thin typed wrapper over the `pk-data-table` element (`plainkit-sdk` skill). The element owns the query (search text, sort key and direction, page, page size), the loading, empty and error states, the pager and the selection; the component turns your typed `Columns` and options into its plain props, hands it `Load` as its `load(query)` callback, renders each loaded row\'s `Cell` templates into the element\'s `cell-<id>-<key>` slots and raises your callbacks from its events. You own the data: `Load` returns one page. Use it for any list you load from a database a page at a time. For a table you fill yourself, use `PkTable`.', '',
            `Request: ${code('record PkListRequest(' + (req?.[2] ?? '') + ')')}, with ${src.cs.listRequest.map(m => code(m.decl) + ' (' + m.doc + ')').join(' and ')}. Result: ${code('record PkListResult<T>(' + (res?.[2] ?? '') + ')')}.`, '',
            'Rules the element follows: a new search, sort or page size goes back to page 1; the search box debounces itself (`SearchDebounceMs`, no .NET timer); `Search` presets the box and the first request, for example from a query string (a later change replaces the term); a request that a newer one replaces has its `CancellationToken` cancelled (when the newer request or the component\'s disposal arrives) and its result ignored, so no stale rows appear; while a request is in flight the table shows a loading state; a thrown `Load` shows an error with a Retry button (`OnLoadError` reports the exception). `ReloadAsync()` loads the current page again (after the host saved something). Rows are keyboard stops when `OnRowClick` is set (Enter or Space activates); put a link in a `Cell` if the first column should look like one. A column `Key` is used exactly as you write it: in the column definition, the row, the cell slot and the keys reported back, so `PkListRequest.SortKey` is the `Key` of the sorted column verbatim (PascalCase in, PascalCase out; nothing is camelCased). Map it to your repository column yourself, and match it case-insensitively if you like. A column without `Text` or `Cell` finds the item property in any casing. Per-row commands: `RowActions` (`PkRowAction(key, label, Icon:, Variant:, Group:, Hint:, Confirm:)`, also on `PkListPage`) draws an icon column named per row ("Edit Order 1042"), a `warn` action asks first, more than `RowActionsMax` (3) fold into a menu, and `OnRowAction` gives `Key`, `Id` and `Item` once; a row property `_actions` ({ key: { disabled, hidden, hint } }) is the per-row state. Prefer it to a `Cell` of hand-made buttons. Page actions: `PkAction(key, label, Icon:, Href:, Variant:, Disabled:, Busy:, Group:, Hint:)` in `NewAction`, `ToolbarActions` (list), `Actions` (tool, settings, sections pages), `FooterActions` (wizard) and the bar-wide `ActionsCollapse`; one `OnAction` gives the `Key` (switch on it, no per-item callback).', '',
            tableFacts(src).length ? tableFacts(src).join(' ') : '',
            '',
            '## Selecting rows and "Select all N rows"', '', 'Set `Selectable`. `@bind-Selected` (the ids, `IdOf`) and `OnSelect` follow every change: a box, select-all for the page, "Select all N rows", clear. The selection is kept by id across paging, sort and search, so `Selected` can hold ids of rows that are not loaded. "Select all N rows" is offered when the whole page is selected and the searched list has more rows; it is the **query**, not a list of ids: `OnSelect` then has `Scope == "all"`, `Selected` holds only the loaded page, and `args.ToRequest()` (`PkSelectQuery`) returns the search and sort the selection means (ignore its `Page` and `PageSize`). Run the bulk action on the server against that request (`WHERE name LIKE ...`), so a selection of thousands of rows never travels through the browser. A new search narrows scope `all` back to `page` (the ids stay selected). `SelectScope` follows the element (`page` or `all`). There is no `LoadAllIds` any more. Set `SelectPageOnly` when the bulk action works only on explicit ids: the offer is never shown, the header box still selects the page and `SelectScope` stays `page`.', '',
            '```razor', '<PkDataTable TItem="Order" Load="LoadAsync" Columns="_columns" IdOf="o => o.Id.ToString()" Label="Orders" Selectable @bind-Selected="_ids" OnSelect="Picked">', '    <BulkContent><PkButton OnClick="Archive">Archive</PkButton></BulkContent>', '</PkDataTable>', '', '@code {', '    private IReadOnlyList<string>? _ids;', '    private PkSelectEventArgs? _pick;', '', '    private void Picked(PkSelectEventArgs e) => _pick = e;', '    // Archive: when _pick.Scope == "all" run the update against _pick.ToRequest() (Search, SortKey) on the server; otherwise against _pick.Selected.', '}', '```', '',
            'A selection of 64 loaded rows or more crosses the wire as runs of row indexes and the component expands it to ids (`Selected` and `OnSelect` still get the ids, in row order), so it stays under SignalR\'s 32 KB message limit (about 5,000 numeric ids or 800 GUIDs). Keep the pages at 10 to 100 rows.', '',
            '## Editing cells in place', '', 'Cell editing is a `PkTable` feature, not a `PkDataTable` one. Give `PkTable` `Editable` and set `Editor` (a `PkTableEditor`: `Text`, `Number`, `Select` with `Options`, `Date` (a native date input; the item value is an ISO date string such as `2026-01-07`, and `Min`/`Max` do not bound it yet); `Required`, `Min`, `Max`, `MaxLength` are checked first) on each `PkTableColumn<TItem>` that may change (a column with a `Cell` template stays read-only, and is where a switch goes: a `PkSwitch` with `tabindex="-1"` and its own name (its text, in a `u-sr-only` span) in the `Cell` template, updating your item from its `CheckedChanged`). `OnCellEdit` gets `Id`, `Item`, `Key`, `Value` and `Previous` for each accepted value: update your item there, then `Refresh()`. The event cannot be cancelled from the server, so to refuse a value put a message in `CellErrors["<id>:<key>"]` and put the old value back. `OnCellsPaste` (`PkCellsPasteEventArgs`: `Cells`, `Rejected`) summarises a paste from a spreadsheet; each accepted cell has already raised `OnCellEdit`. The asynchronous commit state of the element (`event.detail.wait(promise)`) needs a JavaScript handler, because the browser does not wait for a server callback: in Blazor, refuse through `CellErrors` as above. Column layout: `Resizable` gives each header a resize handle (drag, or Arrow keys on the focused handle; Shift for bigger steps) and `Reorderable` lets a header be dragged or moved with Alt+Arrow. Give a column a starting `Width` (px) on its `PkTableColumn`. `OnColumnResize` (`PkColumnResizeEventArgs`: `Key`, `Width` in px) and `OnColumnReorder` (`PkColumnReorderEventArgs`: `Key`, `From`, `To`, `Order`, the new key order) tell the app what the user did; the table keeps the layout itself while it is on screen, so persist the widths and the order yourself (per user, in your own store) and feed them back as `Width` and the order of `Columns` on the next visit. A reorder cannot be cancelled from Blazor.', '',
            '## A list that opens a record page', '', '`OnRowClick` calls `Nav.NavigateTo($"/locations/{item.Id}")`, `OnAdd` navigates to `/locations/new`, and the record page is `PkRecordPage<TItem>` on its own route: typed `Fields` (`PkFieldSpec<TItem>`), `Load` returning the item, `Save` receiving it, `OnDelete`, `Busy` and `Error` bound to a `PageBase` page; the route is the only state (the guide "A routed list and record page in Blazor"). For a form that needs tabs, a sidebar or sections of your own markup, `PkRecordForm` (`references/record-form.md`) is the composable alternative, with the load, validate and save state in `PkRecordEditor` (`references/record-editor.md`).', '',
            '## `PkDataTable`', '', table(['Parameter', 'Type', 'Description'], dl.params.map(p => [code(p.name), code(p.type), p.doc])), '',
            '## `PkTableColumn<TItem>` (the columns of `PkDataTable` and `PkTable`)', '', table(['Member', 'Description'], src.cs.tableColumn.map(m => [code(m.decl), m.doc])), ''].join('\n'));
    }

    // the app frame over the module catalog (#364): no element of its own, it drives pk-app-frame
    const app = src.razor.PkApp;
    if (app) {
        files.set('references/app.md', ['# PkApp: the app frame over the module catalog', '', stamp(src, 'Components/PkApp.razor'), '',
            'A hand-written component that wraps `PkAppFrame`. Register modules with `services.AddPlainKitApp(a => a.Brand("Demo").Module<OrdersModule>().Home("orders").Footer("..."))` (each module is an `IPkModule` whose `Manifest` is a `PkModuleManifest`; a bad or duplicate id throws at startup) and put the router body inside `PkApp`. It draws the brand, the module picker (with more than one module), the side nav of the active module, search over its nav titles, the breadcrumb (`PkNavModel.Locate`), the footer and a theme toggle (`IPkTheme`). On each route change, once the new page has rendered, it makes one bridge call (`routeChanged`) that sets the document title (`<page> - <brand>`), moves focus to the page `h1` (else `#pk-main`) and announces "<page>, page loaded" in a polite live region it creates: the SDK app own behaviour, so give each page one `h1`. Pages stay ordinary `@page` components under `/<moduleId>/...`.', '',
            '```razor', '<Router AppAssembly="typeof(App).Assembly">', '    <Found Context="route"><PkApp><RouteView RouteData="route" /></PkApp></Found>', '</Router>', '```', '',
            '## `PkApp`', '', table(['Parameter', 'Type', 'Description'], app.params.map(p => [code(p.name), code(p.type), p.doc])), '',
            '## `PkRouteGuard`', '', 'Wrap the router body: `<PkModuleBoundary><PkRouteGuard><RouteView RouteData="route" /></PkRouteGuard></PkModuleBoundary>` (the boundary outside, so it also catches a failed module download). Each new page asks the module of the address (`IPkModuleGuard.CanAsync(PkModuleContext)`, implemented by the module; a UX guard only, authorization stays `[Authorize]` on the server) and shows a not-allowed state when it answers false. A registered `IPkModuleLoader` runs first (WebAssembly lazy assemblies: `PkLazyModuleLoader` over `LazyAssemblyLoader` for an `IPkLazyModule`, also wired as the router\'s `OnNavigateAsync` through `LoadForPathAsync`; a failed load throws to the boundary and is retried on the next navigation). `PkModuleBoundary` shows an error with a Try again button when a page throws, and the frame stays.', '',
            table(['Parameter', 'Type', 'Description'], src.razor.PkRouteGuard.params.map(p => [code(p.name), code(p.type), p.doc])), '',
            '## `PkModuleDashboard`', '', 'A dashboard composed from what the modules contribute (#1296). A module lists widgets under `contributes` in its manifest JSON (`key`, `for` surfaces, `tab`, `label`, `kind` stat or chart, `size`, `order`, `needs`) and implements `IPkWidgets.LoadWidget(key)` on its class, returning the data a stat or chart draws (never markup; a throw shows that card\'s error state). The page names only the surface: `<PkModuleDashboard Surface="overview" Heading="Overview" Tabs="@tabs" />`. `PkDashboardSurface.Compose` orders the widgets (`order`, then module position, then declaration) and adds an implicit tab for one the route did not declare; `PkDashboardPage` owns the cards, tabs, filters and lazy start. Only a composed widget of a registered module is answered. Route curation (`order`, `allow`, `deny`) is not carried over yet.', '',
            table(['Parameter', 'Type', 'Description'], src.razor.PkModuleDashboard.params.map(p => [code(p.name), code(p.type), p.doc])), ''].join('\n'));
    }

    // a plain field bound to a model property, from a list of specs: no element of its own (issue 222)
    const fg = src.razor.PkFieldGroup;
    if (fg) {
        files.set('references/field-group.md', ['# PkFieldGroup: a plain field bound to a model property, from a list of specs', '', stamp(src, 'Components/PkFieldGroup.razor and PkFieldGroupTypes.cs'), '',
            'A hand-written component with no element of its own. Renders a `PkField` plus the right control (`PkInput`, `PkSelect`, `PkTextarea` or `PkCheckbox`) for each `PkFieldSpec<TItem>`, reading and writing `Model` through the spec\'s `Get`/`Set` (`Func<TItem, string?>`/`Action<TItem, string?>`: every control\'s own value-shaped parameter is a string, so a field spec deals in the same currency; `PkInput.Min`/`Max`/`Step`/`MaxLength` are strings for the same reason). A field can gate its own rendering with `When` (`Func<TItem, bool>`), re-evaluated on every render; a field whose value is computed rather than a plain mirror still stays hand-written next to it, the same `PkField` plus control you would already write. Composes with `PkForm`\'s own validation with no extra wiring: every control it renders is the same real element a hand-written field would use, and a field hidden by `When` renders no markup at all, so a hidden `Required` field never blocks submission.', '',
            '```razor', '<PkForm>', '    <PkFieldGroup TItem="Order" Fields="_fields" Model="_order" ModelChanged="Save" />', '</PkForm>', '', '@code {', '    private Order _order = new();', '    private IReadOnlyList<PkFieldSpec<Order>> _fields =', '    [', '        new() { Key = "name", Label = "Name", Required = true, Get = order => order.Name, Set = (order, v) => order.Name = v ?? "" },', '        new() { Key = "qty", Label = "Quantity", Kind = PkFieldKind.Number, Min = "1", Get = order => order.Qty.ToString(), Set = (order, v) => order.Qty = int.Parse(v ?? "0") },', '        new() { Key = "status", Label = "Status", Kind = PkFieldKind.Select, Options = [new("open", "Open"), new("closed", "Closed")], Get = order => order.Status, Set = (order, v) => order.Status = v ?? "" },', '        new() { Key = "note", Label = "Closing note", Required = true, When = order => order.Status == "closed", Get = order => order.Notes, Set = (order, v) => order.Notes = v ?? "" },', '    ];', '}', '```', '',
            '## `PkFieldGroup`', '', table(['Parameter', 'Type', 'Description'], fg.params.map(p => [code(p.name), code(p.type), p.doc])), '',
            '## `PkFieldSpec<TItem>`', '', 'One field: `Key`, `Label`, `Get` (`Func<TItem, string?>`), `Set` (`Action<TItem, string?>`), `Kind` (`PkFieldKind`, default `Text`), `Hint`, `Required`, `Min`, `Max`, `Step`, `MaxLength`, `Pattern`, `Placeholder` (`PkInput`/`PkTextarea`), `Rows` (`int?`, `Textarea` only), `Help` (text in a help `PkTooltip` beside the label), `Options` (`IReadOnlyList<PkFieldOption>`, `Select` only), `Key` is also emitted as each control\'s `name`. For a `bool` property use `PkFieldSpec<TItem>.Bool(key, label, item => item.Active, (item, v) => item.Active = v)` (a `Checkbox` spec wrapping the string `Get`/`Set`; add other members with `with { ... }`). `When` (`Func<TItem, bool>`, unset means always rendered; re-run for every field on every render, since one field\'s value can gate another\'s visibility).', '',
            '`Disabled` and `ReadOnly` (`Func<TItem, bool>`, per render: a code editable while the record is new and locked after; `ReadOnly` keeps the value selectable, on `PkSelect`/`PkCheckbox` it disables), `Span` (`bool`: the field takes every column of the `pk-form-section` grid, the `form-span` class, and the whole row of a `PkFieldGroup` with `Columns`), `ColumnSpan` (`int?`, 2 or 3: the field takes that many columns of a `PkFieldGroup` with `Columns="3"`, one column when the group is narrow; set `Columns` on the group so short related fields share a row, one column on a phone), `Cols` (`int?`, 1 to 12: the width in twelfths of the row; one field with it puts the group on a 12-column grid where short fields share a row and wrap, a field without it fills the row, two small fields per row on a phone), `OptionsSource` (`Func<IReadOnlyList<PkFieldOption>>`, read at every render, wins over `Options`; for lists that load later), `HideLabel` (`bool`: the label is not shown but is the control\'s accessible name) `HelpWhen` (`Func<TItem, string?>`: help per record, used instead of `Help` when non-empty) and `LabelWhen` (`Func<TItem, string?>`: the label per record, e.g. one naming another field\'s value; used instead of `Label` when non-empty) `SuffixAction` (`PkFieldAction?`: `new("search", "Find SKU", "find")` draws an icon button inside the end of an input control, `Icon` an icon name, `Label` its accessible name; it follows `Disabled` and `ReadOnly`, and a press raises `OnFieldAction` on the group (`PkFieldActionEventArgs`: `Key` of the field, `Action` of the button); other kinds ignore it) and `LabelAction` (`RenderFragment<TItem>`: extra content in the label-action slot beside the label, after the Help tooltip and re-evaluated each render; for adopt-from-source buttons and flag badges, on every kind including Custom; `LabelActionEnd` (bool) pins it to the end of the label row; never replaces the label text). The help button\'s accessible name is "Help for <Label>"; for a `Checkbox` the tooltip sits beside the field label, like any other field. `Format`, `Decimals`, `Currency` and `Locale` (on a number input: `Format = "money"` shows currency while the value stays the plain number). `Editor` (`RenderFragment<TItem>`, built with `PkFieldSpec<TItem>.Custom(key, label, o => ...)`: your own content in the field body instead of a control, for an input with an inline action or a read-only summary; no value, no part in the form or validation, `Get`/`Set` never called). `PkFieldSpec<TItem>.Decimal(key, label, get, set, min, max, step)` is a number spec over a `decimal?` property with invariant-culture text for the value and for `Min`/`Max`/`Step`. A text field that suggests values but accepts any text is `Kind = PkFieldKind.Combobox` with `Free = true` and `Options`. A change that must call a service or reload dependent data is `PkFieldSpec<T>.Async(key, label, get, async (o, v) => ...)` (`SetAsync`): the field shows busy while it runs, a newer edit of the field replaces a pending one (last wins; a stale completion changes nothing), an exception shows its message as that field\'s error and keeps the typed text, and `ModelChanged` is raised only after it succeeds (the element does this through its `commit` callback; in plain JS set `el.commit = ({ key, value, values }) => promise`, a rejection or a returned string is the error).', '',
            '`ModelChanged` is raised after `Set` has updated the model. It is an `EventCallback`, so a handler on the parent re-renders the parent and the group with it; give the group a handler (even an empty method) when other UI on the page depends on a field.', '',
            '## `PkFieldKind`', '', 'Text, Number, Email, Password, Date, DateTime (`type="datetime-local"`: a date and a time of day with no time zone, the value text `yyyy-MM-ddTHH:mm`; use `PkFieldSpec<TItem>.DateTime(key, label, get, set, min, max)` over a `DateTime?` property, which reads and writes that text in invariant culture and sets null for an empty or unreadable one; a `DateTimeOffset` or UTC property is converted in your own `Get`/`Set`, the field never shifts a zone), Time, Url, Tel (all `PkInput`, `Type` set from the member), Textarea, Select, Checkbox (`Get`/`Set` still deal in strings: checked is a non-empty value other than "false"), Combobox (a `PkCombobox`: options from `Options`/`OptionsSource` or, as the user types, the async `Search` callback `Func<string, Task<IReadOnlyList<PkFieldOption>>>` (the element then does not filter them again; a newer query supersedes an older pending one); `Free` accepts the typed text as the value).', ''].join('\n'));
    }

// The routed list and record page recipe of references/record-form.md (issue 261). Plain strings, so no escaping and the samples checker reads them like any other Razor.
const RECORD_LIST_SAMPLE = String.raw`@* Locations.razor: the list *@
@page "/locations"
@inject NavigationManager Nav

<PkPageHeader Crumbs="_crumbs" />
<PkDataTable TItem="Location" Load="LoadAsync" Columns="_columns" IdOf="l => l.Id.ToString()" Label="Locations"
             AddLabel="+ Add location" OnAdd="Add" OnRowClick="Open" />

@code {
    private readonly PkCrumb[] _crumbs = [new PkCrumb("Locations")];
    private readonly IReadOnlyList<PkTableColumn<Location>> _columns = [new() { Key = "name", Label = "Name" }];

    private void Add() => Nav.NavigateTo("/locations/new");
    private void Open(Location location) => Nav.NavigateTo($"/locations/{location.Id}");
    // LoadAsync as in the server-paged list workflow of the skill.
}`;

const RECORD_PAGE_SAMPLE = String.raw`@* LocationEdit.razor: the record page, one component for both routes *@
@page "/locations/new"
@page "/locations/{Id:int}"
@inject NavigationManager Nav
@inject ILocationRepository Repo
@inject ILogger<LocationEdit> Log

<PkPageHeader Crumbs="_crumbs" Title="@_title" />
<PkRecordForm OnValid="SaveAsync" OnCancel="Back" OnDelete="_delete" Busy="_busy" Error="@_error" SaveLabel="Save location">
    <form @onsubmit:preventDefault>
        <PkStack>
            <PkCard Heading="Details">
                <PkField Label="Name" Required>
                    <PkInput @bind-Value="_form.Name" Name="name" Required />
                </PkField>
            </PkCard>
        </PkStack>
    </form>
    <Sidebar>
        <PkCard Heading="Status"><PkBadge>@_status</PkBadge></PkCard>
    </Sidebar>
</PkRecordForm>

@code {
    [Parameter] public int? Id { get; set; }

    private LocationForm _form = new();
    private EventCallback _delete;      // unset means no Delete button: only an existing record has one
    private bool _busy;
    private string? _error;
    private string _title = "New location";
    private string _status = "New";
    private readonly PkCrumb[] _crumbs = [new PkCrumb("Locations", "/locations"), new PkCrumb("Location")];

    protected override async Task OnParametersSetAsync()
    {
        _error = null;
        if (Id is not { } id)
        {
            _form = new LocationForm();
            _delete = default;
            return;
        }
        var location = await Repo.GetAsync(id);
        if (location is null) { Nav.NavigateTo("/locations", replace: true); return; }
        _form = LocationForm.From(location);
        _title = location.Name;
        _status = "Saved";
        _delete = EventCallback.Factory.Create(this, DeleteAsync);
    }

    private Task SaveAsync() => RunAsync(() => Repo.SaveAsync(Id, _form));
    private Task DeleteAsync() => RunAsync(() => Repo.DeleteAsync(Id!.Value));
    private void Back() => Nav.NavigateTo("/locations");

    // Busy while it runs, back to the list on success, a fixed line in the form's alert on failure (the exception goes to the log).
    private async Task RunAsync(Func<Task> action)
    {
        if (_busy) return;
        _busy = true;
        _error = null;
        try { await action(); Back(); }
        catch (Exception ex) { Log.LogError(ex, "Location save or delete failed"); _error = "Could not complete that. See the log for details."; }
        finally { _busy = false; }
    }
}`;

    // the page template of a create-or-edit record page: no element of its own (issue 261)
    const rf = src.razor.PkRecordForm;
    if (rf) {
        files.set('references/record-form.md', ['# PkRecordForm: the page template of a create-or-edit record page', '', stamp(src, 'Generated/PkRecordForm.razor and blazor/mappings/record-form.json'), '',
            'A generated wrapper of the `pk-record-form` element (issue 999), which draws the page: a toolbar, your `Tabs`, the error alert and a `pk-form` (summary of the problems, focus on the first, live checks) around the `<form>` you put in `ChildContent`. The toolbar (Cancel, your `Actions`, Delete, Save) is right-aligned under the page\'s breadcrumbs (your `PkPageHeader`) and above any tabs; on a phone the buttons fold to their icons. `ChildContent` is your own `<form @onsubmit:preventDefault>` holding the fields (a `PkStack` of `PkCard`s); when `Sidebar` is given the status cards sit beside it, one column on a phone. Cancel shows only with `OnCancel`, Delete only with `OnDelete` (warn variant, disabled while `Busy`). The load, validate and save state is yours, or `PkRecordEditor`\'s (`references/record-editor.md`): this draws the page, it does not own the record. Use it for every page that edits one record; for a settings form with no toolbar use `PkForm` and `PkFormActions`.', '',
            '`OnDelete` is an `EventCallback`, and an unset one (`default`) hides Delete: to offer it only for an existing record keep a field, `private EventCallback _delete;`, assign `_delete = EventCallback.Factory.Create(this, DeleteAsync);` when the record is loaded, and pass `OnDelete="_delete"`.', '',
            '`ActionsInHeader` drops the toolbar row so the buttons can live in the page\'s own `PkPageHeader` (`ActionsContent`) and stay in the sticky title bar. Put your own Save button there and have it call `await _form!.SubmitAsync()` on an `@ref` to `PkRecordForm`: pk-form checks the form first and `OnValid` runs when it is valid (a `form` attribute cannot reach into the element). There is no `HeaderActions` property any more.', '',
            '## Routed list and record page', '',
            'A list page and a record page are two routes, and the route is the only state. The list navigates on a row click and on Add; the record page loads by the route parameter, draws itself with `PkRecordForm`, and navigates back to the list after Save, Cancel and Delete. This is a full page per record; the `routed-list-detail` template of the `plainkit-sdk` skill (`PkWorkspace`) is the list and record side by side.', '',
            '```razor', RECORD_LIST_SAMPLE, '```', '', '```razor', RECORD_PAGE_SAMPLE, '```', '',
            '`PkForm` blocks a submit the browser\'s own validation rejects (its summary lists why), so `OnValid` only runs for a valid form. A caught exception\'s text is not for the user: log it and show a fixed line, unless it is your own domain error meant to be shown. Give the list a `CurrentId` when the record page is shown beside it. The alert, toolbar and layout come with the component: do not add another error `PkAlert` or a `PkFormActions` inside it.', '',
            '## `PkRecordForm`', '', table(['Parameter', 'Type', 'Description'], rf.params.map(p => [code(p.name), code(p.type), p.doc])), ''].join('\n'));
    }

    // pk-table's raw/slotted default slot (one complete table) composed from three RenderFragments: a mode of PkTable (issues 228, 801)
    const rt = src.razor.PkTable;
    if (rt) {
        const raw = ['ChildContent', 'BodyContent', 'HeadContent', 'FootContent', 'TableClass', 'IsEmpty'];
        files.set('references/table-raw-mode.md', ['# PkTable raw mode: HeadContent/ChildContent/FootContent composed into pk-table\'s raw slot', '', stamp(src, 'Components/PkTable.razor'), '',
            'Set `ChildContent` on `PkTable<TItem>` (write `TItem="object"`; `Columns` and `Items` are then ignored) to author the table markup yourself: the element\'s default slot takes one complete table (`thead`, `tbody`, `tfoot`), which Blazor composes from `HeadContent`, `ChildContent` and `FootContent`, so a static header and a `@foreach` body over your own collection need no wrapper. The scroll frame, `ToolbarContent`/`FooterContent` and sticky header/column are shared with the data-driven mode.', '',
            '```razor', '<PkTable TItem="object" Label="Orders" Caption="Recent orders">', '    <HeadContent><tr><th>Number</th><th>Total</th></tr></HeadContent>', '    <ChildContent>', '        @foreach (var order in _orders)', '        {', '            <tr><td>@order.Number</td><td>@order.Total.ToString("C")</td></tr>', '        }', '    </ChildContent>', '</PkTable>', '```', '',
            '`class` and other attributes go to the `pk-table` frame, `TableClass` to the inner table. A column width needs no class: put `width="fit"` (shrink to the content, no wrap) or `width="sm"`, `"md"`, `"lg"` (6, 10 or 16rem) on a `th` or `td`. Set `IsEmpty` with `EmptyText` or `EmptyContent` to show that instead of a header over no rows.', '', 'Grouped rows: when each group must be its own `tbody` (a block of rows with `rowspan` cells, a two-sided comparison), set `BodyContent` instead of `ChildContent` and write the `tbody` elements yourself; every `tbody` after the first is ruled off from the one before. `data-tone="warning"`, `"positive"` or `"critical"` on a `tr`, or on a `tbody` for the whole group, tints the rows and draws the leading rule.', '', '```razor', '<PkTable TItem="object" Label="Compare">', '    <HeadContent><tr><th>Left</th><th>Match</th><th>Right</th></tr></HeadContent>', '    <BodyContent>', '        <tbody data-tone="warning"><tr><td>a1</td><td rowspan="2">Group 1</td><td>b1</td></tr><tr><td>a2</td><td>b2</td></tr></tbody>', '        <tbody><tr><td>a3</td><td>Group 2</td><td>b3</td></tr></tbody>', '    </BodyContent>', '</PkTable>', '```', '', '## Raw-mode parameters of `PkTable`', '', table(['Parameter', 'Type', 'Description'], rt.params.filter(p => raw.includes(p.name)).map(p => [code(p.name), code(p.type), p.doc])), ''].join('\n'));
    }

    // reading picked files: PkDropzone and PkImageGallery with Blazor's InputFile (issue #83, then #201 for the gallery); a workflow, so no element table
    files.set('references/file-upload.md', ['# Reading picked files: PkDropzone and PkImageGallery with InputFile', '', stamp(src, 'the pk-dropzone and pk-image-gallery elements and their generated components'), '',
        'Both elements keep their files in their own shadow-tree input, which Blazor cannot read. To read the bytes use the Blazor `InputFile`: put it in the `input` slot and the element only draws the target. There is no `IBrowserFile` marshalling in Plainkit and no interop per render; `InputFileChangeEventArgs`, `IBrowserFile` and `OpenReadStream` belong to Blazor and work the same in Blazor Server and Blazor WebAssembly.', '',
        '## `PkDropzone`', '',
        '```razor', '@using Microsoft.AspNetCore.Components.Forms', '',
        '<PkDropzone Label="Files to upload" BrowseLabel="Choose files" Multiple="true">',
        '    <ChildContent>',
        '        <InputFile slot="input" multiple OnChange="OnChange" />',
        '        Drop files here or click to choose',
        '    </ChildContent>',
        '    <HintContent>Text files, up to 1 MB each</HintContent>',
        '</PkDropzone>', '',
        '@code {',
        '    private async Task OnChange(InputFileChangeEventArgs e)',
        '    {',
        '        foreach (var file in e.GetMultipleFiles(10))',
        '        {',
        '            using var stream = file.OpenReadStream(1024 * 1024); // the limit is yours; the default is 500 KB',
        '            // read or copy the stream',
        '        }',
        '    }',
        '}', '```', '',
        'Rules:', '',
        '- `slot="input"` goes on the `InputFile` itself (it passes unknown attributes to the `<input>`), as a direct child of `PkDropzone`, so the input covers the whole zone. When any named fragment (`HintContent`) is used, wrap the title and the `InputFile` in an explicit `<ChildContent>`.',
        '- A drop and the picker (the zone itself, or the `BrowseLabel` button) both end in the `OnChange` of the `InputFile`: a drop puts the dropped files into that input and raises its `change` event. A single-file input (no `multiple`) keeps the first dropped file; a drop without files does nothing.',
        '- `OnChange` is the source of truth. In this mode the zone does not check `Accept`, `MaxFileSizeBytes` or `MaxFiles`, does not draw a file list and does not raise `OnFiles`: use `accept` and `multiple` on the `InputFile`, check `IBrowserFile.Size` and `ContentType` in `OnChange`, and set `maxAllowedSize` in `OpenReadStream` (it throws `IOException` past the limit).',
        '- `BrowseLabel` and `Disabled` keep working (`Disabled` blocks the button and drops). Render the file list yourself from the `IBrowserFile`s.',
        '- Without an `InputFile` (no slot), `OnFiles` reports counts and the accepted and rejected files stay in the browser: use it for client-side checks, not for reading bytes.', '',
        '## `PkImageGallery`', '',
        'The add tile works the same way, through its own `InputContent` parameter (a dedicated named slot, not `ChildContent`: `PkImageGallery` has no default slot). The wrapper sets `slot="input"` for you, so the `InputFile` itself needs none.', '',
        '```razor', '@using Microsoft.AspNetCore.Components.Forms', '',
        '<PkImageGallery Images="@_images" Editable="true">',
        '    <InputContent>',
        '        <InputFile multiple OnChange="OnChange" />',
        '    </InputContent>',
        '</PkImageGallery>', '',
        '@code {',
        '    private IReadOnlyList<PkGalleryImage> _images = [];',
        '',
        '    private async Task OnChange(InputFileChangeEventArgs e)',
        '    {',
        '        foreach (var file in e.GetMultipleFiles(10))',
        '        {',
        '            using var stream = file.OpenReadStream(5 * 1024 * 1024);',
        '            // read or copy the stream, then append a PkGalleryImage to _images',
        '        }',
        '    }',
        '}', '```', '',
        '`OnAdd` (the `pk-add` event) does not fire for a pick made on the slotted `InputFile` — `OnChange` is the only read path, the same split as `PkDropzone`\'s `OnFiles`. Without an `InputFile`, `OnAdd` still reports the chosen files\' names, but never their bytes.', ''].join('\n'));

    // the state half of a create-or-edit record page: a plain C# class, no razor entry (issue 261)
    const RECORD_EDITOR_SAMPLE = String.raw`@* LocationEdit.razor: the record page over PkRecordEditor; the list page is the one in record-form.md *@
@page "/locations/new"
@page "/locations/{Id:int}"
@inject NavigationManager Nav
@inject ILocationRepository Repo
@inject ILogger<LocationEdit> Log

@if (_editor.Form is { } form)
{
    <PkPageHeader Crumbs="_crumbs" Title="@Title" />
    <PkRecordForm OnValid="SaveAsync" OnCancel="Back" OnDelete="_delete" Busy="_editor.Busy" Error="@_editor.Error">
        <form @onsubmit:preventDefault>
            <PkStack>
                <PkCard Heading="Details">
                    <PkField Label="Name" Required><PkInput @bind-Value="form.Name" Name="name" Required /></PkField>
                </PkCard>
            </PkStack>
        </form>
    </PkRecordForm>
}

@code {
    [Parameter] public int? Id { get; set; }

    private PkRecordEditor<Location, LocationForm, int> _editor = default!;
    private EventCallback _delete;
    private readonly PkCrumb[] _crumbs = [new PkCrumb("Locations", "/locations"), new PkCrumb("Location")];
    private string Title => _editor.IsNew ? "New location" : _editor.Record!.Name;

    protected override void OnInitialized() =>
        _editor = new(Log, "location", Repo.GetAsync, l => l is null ? new LocationForm() : LocationForm.From(l),
                      (form, location) => Repo.SaveAsync(location?.Id, form), location => Repo.DeleteAsync(location.Id));

    protected override async Task OnParametersSetAsync()
    {
        if (Id is { } id) await _editor.LoadAsync(id); else _editor.StartNew();
        if (_editor.NotFound) Nav.NavigateTo("/locations", replace: true);
        _delete = _editor.CanDelete ? EventCallback.Factory.Create(this, DeleteAsync) : default;
    }

    private async Task SaveAsync() { if (await _editor.SaveAsync()) Back(); }
    private async Task DeleteAsync() { if (await _editor.DeleteAsync()) Back(); }
    private void Back() => Nav.NavigateTo("/locations");
}`;

    files.set('references/record-editor.md', ['# PkRecordEditor: the state of a create-or-edit record page', '', stamp(src, 'PkRecordEditor.cs'), '',
        'A plain C# class (no component, no element) holding what every record page repeats: load a record by id or start a blank one, a not-found flag, DataAnnotations validation, save, delete, `Busy` and `Error`. The page declares what is specific to its record with delegates; it pairs with `PkRecordForm`, which draws the page (`references/record-form.md`), but neither needs the other. `PkRecordEditor<TRecord, TForm, TKey>`: `TRecord` is the stored thing (null while adding), `TForm` the editable copy the fields bind to, `TKey` the id type (`int`, `Guid`, `string`). Write the three type arguments once, on the field, and construct with target-typed `new(...)`.', '',
        '```razor', RECORD_EDITOR_SAMPLE, '```', '',
        '## Constructor', '', table(['Argument', 'Description'], [['`ILogger logger`', 'receives unexpected failures (the app\'s own logger; this is not `IPkLog`, the browser-side log)'], ['`string noun`', 'what the record is called in the log ("location")'], ['`Func<TKey, Task<TRecord?>> load`', 'loads a record by id; null when there is none'], ['`Func<TRecord?, TForm> toForm`', 'makes the form, from the record or from null for a new one'], ['`Func<TForm, TRecord?, Task> save`', 'stores the form; the record is null for a new one'], ['`Func<TRecord, Task>? delete`', 'deletes a record; without it `CanDelete` stays false']]), '',
        '## Members', '', table(['Member', 'Description'], [['`StartNew()`', 'a blank form for a new record'], ['`LoadAsync(TKey id)`', 'loads a record into the form; none found sets `NotFound` and clears `Form` and `Record` (redirect to the list). A `load` that throws propagates: it is a page error, not a form error'], ['`SaveAsync()`', 'validates `Form` with DataAnnotations (`IValidatableObject` too; the messages are joined into `Error`), then calls `save`; true when saved. A second call while `Busy` is refused'], ['`DeleteAsync()`', 'calls `delete` for the loaded record; true when deleted'], ['`Form`, `Record`, `IsNew`, `NotFound`, `Busy`, `Error`, `CanDelete`', 'the state the page reads; `CanDelete` is a delete delegate and a loaded record'], ['`ClearError()`', 'clears `Error`']]), '',
        '## Which errors the user sees', '', 'An exception thrown by `save` or `delete` that implements the marker interface `IPkUserFacingException` (no members) shows its `Message` as it is: a domain rule written for the person ("Only one location can be primary."). Put the marker on the exception base type the app already has (`class AppException(string message) : Exception(message), IPkUserFacingException;`), so every rule that derives from it is shown. When the domain layer must not reference PlainKit.Blazor, set the optional `IsUserFacing` (`Func<Exception, bool>`, an init property: `new PkRecordEditor<...>(...) { IsUserFacing = ex => ex is AppException }`); it is consulted in addition to the marker, so either one shows the message, and a predicate that throws is logged and counts as false. Any other exception is logged (`LogError` with the verb and noun) and the user sees "Unexpected error while saving. See log for details." (or "deleting"): an exception message is not written for users and can leak internals.', ''].join('\n'));

    // typed round-trip helpers for pk-input type="date"/"number" (issue #208); PkInput's own Value stays plain text, so no razor entry
    const members2 = (title, ms) => ms.length ? [`## ${title}`, '', table(['Member', 'Description'], ms.map(m => [code(m.decl), m.doc])), ''].join('\n') : '';
    if (src.cs.inputFormat.length) {
        files.set('references/input-format.md', ['# PkInputFormat: typed round-trip for pk-input type="date"/"number"', '', stamp(src, 'PkInputFormat.cs'), '',
            '`PkInput`\'s `Value` stays plain `string` (the same text the element exchanges with the DOM: `yyyy-MM-dd` for `type="date"`, invariant-culture numeric text for `type="number"`) — it is not generic, so it takes no typed `DateTime`/`decimal`/`int` directly. `PkInputFormat` is a small set of pure static helpers for the format/parse glue every consumer of a typed date or amount otherwise re-derives by hand. Each parse method\'s contract: empty or invalid text becomes `null` (or the documented fallback for `ParseInt`), never the previous value — a static method that only takes the text cannot reach for "the previous value" even by accident.', '',
            '```razor', '<PkInput Type="date" Value="@PkInputFormat.FormatDate(_dueDate)"',
            '         ValueChanged="@(text => _dueDate = PkInputFormat.ParseDate(text))" />', '',
            '<PkInput Type="number" Value="@PkInputFormat.FormatNumber(_amount)"',
            '         ValueChanged="@(text => _amount = PkInputFormat.ParseNumber(text))" />', '```', '',
            members2('PkInputFormat', src.cs.inputFormat)].join('\n'));
    }

    // tools and setup
    const toolRows = TOOL_COMPONENTS.filter(c => src.razor[c]).map(c => {
        const r = src.razor[c];
        return [`## ${code(c)}`, '', r.routes.length ? `Routable page: ${r.routes.map(code).join(', ')}.` : '', r.params.length ? table(['Parameter', 'Type', 'Description'], r.params.map(p => [code(p.name), code(p.type), (enumMap.get(p.type.replace(/\?$/, '')) ? `Values: ${enumMap.get(p.type.replace(/\?$/, '')).members.join(', ')}. ` : '') + p.doc])) : 'No parameters.'].filter(x => x !== '').join('\n\n');
    });
    const members = (title, ms) => ms.length ? [`## ${title}`, '', table(['Member', 'Description'], ms.map(m => [code(m.decl), m.doc])), ''].join('\n') : '';
    files.set('references/devtools.md', ['# Dev tools and tool components', '', stamp(src, 'Components/*.razor and the C# sources'), '',
        'In the Development environment, `/_plainkit` serves the toolkit\'s own tools: the Gallery, Files and Scorecard workspaces, and the SDK\'s dev tools dock (`PkDevTools`: Console, Logs, Logging, Performance, Quality, Inspector, Theme, plus the Blazor and Components tabs of PlainKit.Blazor). Serve it elsewhere with `AddPlainKit(o => o.DevTools = true)`. The Files tab reads a folder on the server (`PkOptions.SourceRoot`), so it does not work in a browser-only app. `PkDevTools` is built on the same generic shell (`mountToolDock`) that `PkToolDock`/`PkToolDockPanel` wrap for an app\'s own tool-type panels (properties, history, an outline, a console, a chat) - see `PkToolDock` below. Each tool is also a component you can place on a page of your own:', '',
        toolRows.join('\n\n'), '', members('PkScoreTarget', src.cs.scoreTarget), members('PkSnapshot', src.cs.snapshot), ''].join('\n'));
    files.set('references/setup-and-options.md', ['# Setup, options and services', '', stamp(src, 'PkOptions.cs, PkLogging.cs, PkTimeZone.cs, PkRuntime.cs, PkAssets.cs and the extension methods'), '',
        'Register the services, add `<PkStyles />` once, first in the `<head>` of `App.razor` (a plain in-place link: it must come before the app\'s own stylesheets), add `<PkScripts />` at the end of `<body>` (one external module script that starts the elements, CSP-safe, no hand-written import), and add the assembly to the router only when you serve the dev tools page. `AddPlainKit(Action<PkOptions>?)` registers `PkRuntime`, `IPkLog`, the options and the dev tools services. `AddPlainKitDevTools()` (chained after `MapRazorComponents`) makes `/_plainkit` routable. At startup the runtime compares the JavaScript version with `PkAssets.Version` and logs one warning (`ILogger` category `PlainKit.blazor`, SDK scope `blazor`) when they differ. The toolkit is served as static web assets under `' + (src.cs.assets.find(m => /Root/.test(m.decl)) ? '_content/PlainKit.Blazor/plainkit/' : '') + '`.', '',
        members('PkOptions', src.cs.options), members('PkLoggingOptions', src.cs.logging), members('IPkLog', src.cs.ipklog), members('PkRuntime', src.cs.runtime), members('PkAssets', src.cs.assets),
        '## Reconnect banner', '', 'The framework\'s own reconnect dialog is unthemed and, after a server restart or deploy, stays on "Rejoin failed" because the old circuit can never be resumed. Set `PkOptions.Reconnect` (`AddPlainKit(o => o.Reconnect = new())`) and `PkApp` starts a themed `pk-alert` banner, or place `<PkReconnect />` once directly in `<body>` of `App.razor` (it writes the `#components-reconnect-modal` element the framework drives and one external module script, so it passes a strict CSP). It needs .NET 10, the only version the package targets, which raises `components-reconnect-state-changed`. States: reconnecting (spinner, attempt number, Reload), failed ("Cannot reach the server": Retry now and Reload), rejected or resume-failed ("This session ended": a visible 5 s countdown with Cancel, then an automatic reload), paused (Resume). `PkReconnectOptions`: `AutoReload` (`Never`, `Gone` the default, or `Always`, which after a failure also probes the same-origin `ProbeUrl` with growing pauses for about five minutes and reloads when it answers), `CountdownSeconds` (5), `Modal` (everything behind the banner becomes inert), `Overlay` (a desktop banner floats over the page instead of reserving its height, so nothing moves), `Strings` (`PkReconnectStrings`: translate any text; `{0}` is the number). On a desktop (wider than 640 px) the banner reserves its own height at the top, so it never covers the app bar (the app frame gives that height up); on a phone it is a layer over the page, and its buttons show only an icon (the label stays as the accessible name), with the text beside the icon on a desktop, every button a 44 px touch target. At most three automatic reloads per minute, so a server that keeps dropping circuits cannot loop. The policy is `plainkit/js/reconnect.js`; the C# side only passes the options.', '',
        '## Reading form values after a native reset', '', 'A form reset (`<button type="reset">`, or `PkForm`\'s own Reset) raises no change event, so a two-way-bound value stays stale afterwards: in the form\'s `OnReset` callback, call `await Runtime.ReadFormValuesAsync(form.Element)` (inject `PkRuntime`, keep the `PkForm` with `@ref`, and name every control) and copy the returned values back into your model.', '',
        '## Display timezone', '', 'Inject `IPkTimeZoneResolver` to render every timestamp in one fixed, configured zone regardless of the host\'s own OS timezone. Set `PkOptions.TimeZone.IanaId` (tried first) and `WindowsId` (tried when the IANA id does not resolve, e.g. on a trimmed or globalization-invariant host); set `BaseUtcOffset`, `StandardName`, `DaylightName` and `AdjustmentRules` to describe a synthetic fallback zone used when neither id resolves, so the feature degrades instead of throwing. `Resolution.Source` (`Iana`, `Windows`, `Fallback`) says which path was taken, and a `Windows` or `Fallback` resolution is also logged as a warning. `ToConfiguredZone(DateTime)` converts, treating `DateTimeKind.Unspecified` as UTC (the common case for a timestamp read back from a database column with no kind attached), not the host\'s local kind.', '',
        members('PkTimeZoneOptions', src.cs.timeZoneOptions), members('IPkTimeZoneResolver', src.cs.timeZoneResolver),
        '## Shared state: store, settings, theme', '', 'Inject `IPkStore`, `IPkSettings` or `IPkTheme` (scoped; `AddPlainKit()` registers them) for per-viewer state in browser storage. Values are strings, booleans or numbers (the type of a key is the type of its default). It is persisted as JSON `{"v":1,"data":{...}}` under `pk.<moduleId>`, the same envelope and key format as the JavaScript `createStore` (js/store.js), so a JavaScript app and a Blazor app on one origin read each other\'s data; the theme is `pk.theme` (key `theme`), settings are `pk.settings-<module>`. Stored data is untrusted: corrupt, oversized (64 KB), wrong-type, unknown-key or other-version data gives the defaults and one logged warning, never an exception. A module sees only its own keys; other modules see its `Publish` keys through `IPkStore.Read`, a copy. Nothing reaches JavaScript until you open a module, so open them in `OnAfterRenderAsync(firstRender)`; unavailable storage keeps the state in memory. Never store secrets here: it is plain `localStorage`. There is no migration hook yet: data of another version falls back to the defaults.', '',
        '```csharp', '@inject IPkTheme Theme', '@inject IPkSettings Settings', '@inject IPkStore Store', '', 'protected override async Task OnAfterRenderAsync(bool firstRender)', '{', '    if (!firstRender) return;', '    await Theme.InitializeAsync();                                   // reads pk.theme, applies data-theme', '    var size = await Settings.GetAsync("reports", "page-size", 25);  // the fallback when unset or invalid', '    await Settings.SetAsync("reports", "page-size", 50);', '    var m = await Store.OpenAsync("reports", new PkStoreSpec { Defaults = new Dictionary<string, object?> { ["density"] = "cozy" }, Persist = ["density"] });', '    m.Changed += _ => InvokeAsync(StateHasChanged);', '}', '```', '',
        members('IPkStore', src.cs.store), members('PkStoreSpec', src.cs.storeSpec), members('IPkStoreModule', src.cs.storeModule), members('IPkSettings', src.cs.settings), members('IPkTheme', src.cs.theme),
        '## Notifications and dialogs', '', 'Inject `IPkNotifications` (toasts: `InfoAsync`, `SuccessAsync`, `WarnAsync`, `ErrorAsync`) and `IPkDialogs` (modals: `ConfirmAsync`, `AlertAsync`, `PromptAsync`, `OpenAsync`), the Blazor side of `ctx.notify` and `ctx.dialogs` (js/notify.js, js/dialogs.js) over the existing `pk-toast` and `pk-dialog`. Info and success last 4 s, warn 8 s, error stays until dismissed (`duration` overrides, zero = sticky); the same kind and title within 2 s is merged. One dialog is open at a time and the rest queue; Escape and the close button cancel, the backdrop only with `Backdrop`; cancelled is `false` or `null`. Disposing the dialogs service (leaving the page) cancels its dialogs. A page that derives from `PageBase` runs an event-handler action with `await TryBusyAsync(action, label)` (busy, log and danger status like `BusyAsync`, but nothing is rethrown; it returns whether it succeeded, so no empty catch; override `DescribeError(Exception)` to word the status, for example from the inner exception) and has `ShowSuccess(title, details?)`, `ShowWarning(...)` and `ShowError(...)` over the same service (`ShowError(exception, title?)` logs and shows the message of a user-facing exception as it is, any other as a generic line). A `PkRecordEditor` toasts \"Saved\", \"Deleted\" and \"Could not save\" or \"Could not delete\" (the error as details) when it is given `Notify = notifications`; `Messages = new PkRecordMessages(Saved: \"Order saved\", Deleted: \"\")` words them or silences one with an empty string. Without `Notify` it toasts nothing. A component that derives from `PkComponentBase` repeats work (a live elapsed-time label, a poll) with `await RunEveryAsync(period, async cancel => ...)` from `OnAfterRenderAsync(firstRender)` or an event handler: it re-renders after each tick, never overlaps a slow tick, logs a failing tick and keeps going, and stops when the component or the returned handle is disposed (the timer is `js/tick.js`; do not keep a timer or a `CancellationTokenSource` of your own). Text is shown as text, never markup. A confirm, prompt or open dialog takes `OnConfirm` (`Func<Task<string?>>`): it runs when the confirming button is pressed while the dialog stays open with that button busy and the rest inert; return null to close (the call answers as confirmed) or a message to keep the dialog open and show it inside (cancel or retry); an exception shows a generic message and is logged. When the action needs what was typed, set `OnConfirmValues` (`Func<PkDialogResult, Task<string?>>`) instead: it gets the trimmed values by name (a prompt text is `Values["value"]`) and the pressed button in `Action`, and a returned message keeps the dialog open with the typed text, so a server-side rejection never loses the input. A `PkDialogField` with `Type = "checkbox"` is a checkbox whose value comes back in `PkDialogResult.Values` as "true" or "false" (a prompt that also needs a toggle is an `OpenAsync` with a text field and a checkbox field). Not supported from C#: a dialog `template` or a `validate` callback (use `Required` and `MaxLength`). Call from an event handler or `OnAfterRenderAsync`: prerendering has no page, so a call does nothing and logs one warning.', '',
        '```csharp', '@inject IPkNotifications Notify', '@inject IPkDialogs Dialogs', '', 'async Task Delete()', '{', '    if (!await Dialogs.ConfirmAsync(new() { Heading = "Delete order 1042?", Message = "This cannot be undone.", ConfirmLabel = "Delete", Danger = true })) return;', '    await Notify.SuccessAsync("Order deleted");', '}', '```', '',
        members('IPkNotifications', src.cs.notifications), members('IPkDialogs', src.cs.dialogs), members('PkDialogOptions', src.cs.dialogOptions),
        '## Page types with callbacks: `PkToolPage`, `PkSettingsPage` and `PkListPage<TItem>`', '', 'The Blazor side of `pk-tool-page`, `pk-settings-page` and `pk-list-page` (the `tool`, `settings` and `list` page types). `Config` (JSON) is data; the business logic is a C# delegate the component hands to the element, so a page is a config string plus one callback. `PkToolPage` `Run` gets the input values keyed by field key (`JsonElement`: `GetString()`, `GetDouble()`) and returns what the outcome shows (text, `{ value, label }` for a stat, `{ columns, rows }` for a table, code). `PkSettingsPage` `Save` gets the values the same way; set `Values` again once loaded values arrive to refresh the fields. A delegate that throws shows the element\'s own error state (Retry on the tool and list pages, the exception message in the settings status bar). `PkListPage<TItem>` `Load` gets a `PkListRequest` (`Page`, `PageSize`, `SortKey`, `Descending`, `Search`, `Filters`, `Skip`) and returns a `PkListResult<TItem>` (`Items`, `Total`), the types `PkDataTable` uses; column keys in `Config` are camel-case property names; it reloads on every sort, search, filter or page change; `rowHref` is not available yet. `PkListPage` `BeforeListContent` renders your markup (a status alert, a summary card) between the title bar and the list; it scrolls with the page and `stickyHeader` still pins the column header and pager. SettingsPage` `SectionContent` (a dictionary of `RenderFragment` by the section `key` in `Config`) shows your own markup inside that section card after its fields, covered by the section nav and the save bar (a control in it that raises `pk-value-change` marks the form changed; its values are not in `Save`, keep them in your own state); `PkToolPage` `ChildContent` replaces the generated input, Run button and outcome with your own content `PkDashboardPage` `Load` gets a widget key (`config.widgets[].key`), once per widget and independently, and returns what that widget draws (an object with `value` for a stat, the chart properties for a chart); `PkDocPage` `LoadItem` gets the item id and returns `{ title, summary, html }` (null shows the not-found state); a delegate that throws shows that card or the page body\'s error state with Retry. For selection set `selectable` (and `rowKey`, `bulkActions`: [{ id, label }]) in `Config` and handle `OnSelect` (`PkSelectEventArgs`: `Selected`, `Scope`, `Query`, `ToRequest()`) and `OnBulk` (`PkBulkEventArgs`: `Action` plus the same, and `ToRequest()`); for scope `all` act on the query, never the ids. `PkDataTable` adds `Selected`, `BulkContent` and large-selection compaction. Page events: every page with a title bar raises `OnAction` (`PkActionEventArgs.Key`, a `config.actions` entry without an href: dashboard, master-detail, record, settings, wizard, workspace); `PkRecordPage` and `PkMasterDetailPage` take the typed `Actions`, `NewAction` (`PkAction`) and `ActionsCollapse` like the tool page; `PkRecordPage` adds `OnDirty` (`Dirty`, for an unsaved-changes guard) and `OnSave`, `PkWizardPage` `OnDirty` and `OnSubmit`; `PkWizardPage.Submit` gets the answers keyed by field name and may return `new { errors = new { field = "message" } }` to mark fields inline; `TitleContent` fills the `title` slot of `PkToolPage`, `PkNotFoundPage` and `PkStatesPage`. Not wrapped yet: the wizard Validate, Load and MountStep, the workspace Mount, the doc page `pk-navigate` and slots, typed Config and Values. `PkDocPage.Href` and the app and module components are later steps (#364, #366).', '',
        '```razor', '<PkToolPage Config="@_config" RunLabel="Count" Run="CountAsync" />', '<PkSettingsPage Config="@_sections" Values="@_values" Save="SaveAsync" />', '<PkListPage TItem="Order" Config="@_list" Load="LoadAsync" />', '', '@code {', '    // Config: { "input": [{ "key": "text", "type": "textarea", "label": "Text" }], "outcome": "stat" }', '    Task<object?> CountAsync(IReadOnlyDictionary<string, JsonElement> v) => Task.FromResult<object?>(new { value = v["text"].GetString()!.Split(\' \').Length, label = "Words" });', '    async Task SaveAsync(IReadOnlyDictionary<string, JsonElement> v) => await Settings.SetAsync("app", "density", v["density"].GetString());', '    async Task<PkListResult<Order>> LoadAsync(PkListRequest r) => await Orders.PageAsync(r.Search, r.SortKey, r.Descending, r.Skip, r.PageSize);', '}', '```', ''].join('\n'));
    const cats = { wrapper: src.manifest.notGenerated.filter(n => n.reason.startsWith('wrapper behaviour')), css: src.manifest.notGenerated.filter(n => n.reason.startsWith('sets the ')), type: [...src.manifest.notGenerated.filter(n => n.reason.startsWith('type not yet defined')), ...src.manifest.typesToDefine] };
    const missing = src.manifest.skipped.filter(s => !s.handWritten);
    files.set('references/known-gaps.md', ['# Not yet available and known gaps', '', stamp(src, 'generated.manifest.json, the pk-table element meta and the "Alpha status" section of the package README'), '', `PlainKit.Blazor ${src.version} is an alpha.`, '',
        '- **Blazor Server is verified** in a live host (the Playground app: the `/generated` page, the dev tools page, `IPkLog` and the `ILogger` forwarder).',
        '- **Standalone Blazor WebAssembly is verified** in a live host (the `PlainKit.WasmPlayground` sample in headless Chrome: assets, `pk-*` events, two-way binds, `PkTable`/`PkDataTable`, `ILogger` forwarding, `IPkLog`, the dev tools page). The Files tool needs a server folder, so in a browser-only app it shows "No source to browse". Not run: AOT and the Web App `InteractiveWebAssembly` render mode.', '',
        `## Components that do not exist yet (${missing.length})`, '', (missing.length ? missing.map(m => `- ${code(m.component)}: use the element ${code('<' + m.tag + '>')} directly in markup (raw \`pk-*\` tags work; see the SKILL for how they get loaded).`).join('\n') : 'None: every element has a component.'), '',
        ...(tableFacts(src).length ? ['## Table and list behaviour today (from the `pk-table` element)', '', ...tableFacts(src).map(x => '- ' + x), ''] : []),
        `## Wrapper-only parameters that do not exist (${cats.wrapper.length})`, '', 'Behaviour of the old wrappers that is not a property of the element. They are not generated; do not use them.', '', table(['Component', 'Parameter', 'Why'], cats.wrapper.map(n => [code(n.component), code(n.param), n.reason])), '',
        `## Parameters set through a CSS custom property (${cats.css.length}), not generated`, '', table(['Component', 'Parameter', 'Why'], cats.css.map(n => [code(n.component), code(n.param), n.reason])), '',
        `## Parameters whose type is not defined yet (${cats.type.length})`, '', 'Not generated until the type exists.', '', table(['Component', 'Parameter', 'Why'], cats.type.map(n => [code(n.component), code(n.param), n.reason])), '',
        ''].join('\n'));
    // logging
    files.set('references/logging.md', ['# Logging from Blazor', '', stamp(src, 'PkLogging.cs, PkOptions.cs, PkRuntime.cs and the package README'), '',
        section(src.blazorReadme, 'Logging'), '',
        '## How the bridge works', '', '- `PkOptions.Logging` (a `PkLoggingOptions`) is applied to the SDK logger (`configureLogging`) when the first PlainKit component (or an `IPkLog` call) runs on a circuit or page.',
        '- With `ForwardToILogger = true`, a JavaScript sink sends each SDK entry to .NET, which writes it to `ILogger` with the category `PlainKit.<scope>` (an empty scope is `PlainKit`). `debug`, `info`, `warn`, `error` map to Debug, Information, Warning, Error; `silent` is never forwarded. The forwarder filters by `ForwardMinimumLevel` (default Warn), `ForwardScopes` (empty means all; a trailing `*` matches a prefix) and `ForwardExcludeScopes` (wins).',
        '- `IPkLog` writes into the SDK log from .NET (so `PkLogs` and the dev tools Logs tab show your entries beside the SDK\'s). Entries written this way are not echoed back to `ILogger`. Its calls never throw while prerendering or after the circuit disconnects (they are dropped).', '',
        members('PkLoggingOptions', src.cs.logging), members('IPkLog', src.cs.ipklog), ''].join('\n'));
    return { files, slugs: [...bySlug.keys()].sort() };
}

// ---------------------------------------------------------------- SKILL.md wrappers

function fill(template, vars) { return lf(template).replace(/\{\{([\w-]+)\}\}/g, (_, k) => { if (!(k in vars)) throw new Error(`skill template uses {{${k}}} which the generator does not provide`); return vars[k]; }); }

export const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;
export function parseFrontmatter(text) {
    const m = FRONTMATTER.exec(lf(text));
    if (!m) return null;
    const out = {};
    for (const line of m[1].split('\n')) { const i = line.indexOf(':'); if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
    return out;
}

/** The whole bundle: Map(path relative to dist/skills -> LF text). */
export function generate(src = collect()) {
    const out = new Map();
    const sdk = sdkElementFiles(src);
    const blazor = blazorFiles(src);
    const put = (skill, rel, text) => out.set(`${skill}/${rel}`, text.replace(/\n*$/, '\n'));
    for (const [rel, text] of sdk.files) put('plainkit-sdk', rel, text);
    const long = { templates: [], patterns: [], layouts: [], tools: [] };
    put('plainkit-sdk', 'references/tools.md', toolsMd(src, long.tools));
    put('plainkit-sdk', 'references/templates.md', templatesMd(src, long.templates));
    put('plainkit-sdk', 'references/patterns.md', patternsMd(src, 'patterns', long.patterns));
    put('plainkit-sdk', 'references/layouts.md', patternsMd(src, 'layouts', long.layouts));
    for (const [name, title] of [['templates', 'Page templates'], ['patterns', 'Composed patterns'], ['layouts', 'Page layouts'], ['tools', 'Tool modules']]) {
        if (long[name].length) put('plainkit-sdk', `references/full/${name}.md`, [`# ${title}, the long samples`, '', stamp(src, `core/samples and ${name}.md`), '', `The sections of \`../${name}.md\` that are too long to keep in the npm package (markup, script or module header), by id.`, '', ...long[name]].join('\n'));
    }
    put('plainkit-sdk', 'references/logging.md', loggingMd(src));
    put('plainkit-sdk', 'references/openers.md', openersMd(src));
    put('plainkit-sdk', 'references/page.md', pageMd(src));
    put('plainkit-sdk', 'references/canvas-editor.md', canvasEditorMd(src));
    put('plainkit-sdk', 'references/custom-sdk.md', customSdkMd(src));
    put('plainkit-sdk', 'references/state.md', stateMd(src));
    put('plainkit-sdk', 'references/app.md', appMd(src));
    put('plainkit-sdk', 'references/build-an-app.md', buildAnAppMd(src));
    put('plainkit-sdk', 'references/theming.md', themingMd(src));
    put('plainkit-sdk', 'references/loading.md', loadingMd(src));
    put('plainkit-sdk', 'references/known-gaps.md', sdkGapsMd(src));
    put('plainkit-sdk', 'references/upgrading.md', upgradingMd(src, 'The installed version is `dist/manifest.json`\'s `version` field, or the `PK_VERSION` export of `dist/js/version.js`. The target is the version you are moving to (latest release unless the user names one).', '', SDK_REMOVED_STEP));
    put('plainkit-sdk', 'references/choosing.md', choosingMd(src, 'plainkit-sdk'));
    put('plainkit-sdk', 'references/conformance-rules.md', conformanceRulesMd(src));
    for (const [rel, text] of blazor.files) put('plainkit-blazor', rel, text);
    put('plainkit-blazor', 'references/choosing.md', choosingMd(src, 'plainkit-blazor'));
    put('plainkit-blazor', 'references/upgrading.md', upgradingMd(src, 'The installed version is the `Version` of the `PackageReference Include="PlainKit.Blazor"` in the app\'s `.csproj`. The target is the version you are moving to (latest release unless the user names one).', ' For Blazor, `PlainKit.Blazor.Testing` is already that seam for `PkDataTable` (see the Blazor skill).', [...BLAZOR_NAMESPACE_STEP, ...BLAZOR_REMOVED_STEP]));
    put('plainkit-blazor', 'references/conformance-rules.md', conformanceRulesMd(src));
    const CHOOSING_DESC = 'choose before you build: decision path, use-case table (page type to template, layout, pattern, element, component), anti-patterns, how to ask for a missing component';
    const CONFORMANCE_DESC = 'the audit CLI\'s full rule catalogue (id, normal/strict severity, what it detects, a wrong/right snippet) - what `npx plainkit audit --explain <id>` also shows';
    const describe = { 'choosing.md': CHOOSING_DESC, 'conformance-rules.md': CONFORMANCE_DESC, 'elements-index.md': 'every tag by group, with the file that documents the group (start here to find an element). `references/full/` holds the long form (further `examples-<group>.md`, and the templates, patterns and tool headers over 3,000 characters, by id)', 'templates.md': 'full-page starting points', 'patterns.md': 'composed patterns (confirm delete, filter table, forms, ...), and the paged list and cross-page selection (`pk-data-table`, `pk-table` `total`)', 'layouts.md': 'page anatomies (list, record, setup, tool, wizard)', 'tools.md': 'dev tools dock, logs, logging settings, scorecard, performance, console, quality, theme editor, layout builder, code explorer, gallery: `mountX(container, options)` and events', 'logging.md': 'the SDK logger: levels, scopes, routes, `?pk-log=`, `PkLog`, measuring a page (`measurePage`, `watchVitals`)', 'openers.md': '`data-open`, `data-toggle`, `data-close`', 'canvas-editor.md': 'an editor: a pk-dock with a toolbox, a pk-canvas and a properties panel (selection, move and resize events, snapping, keyboard, undo)', 'page.md': '`createPage`: busy overlay, breadcrumbs from a route tree, a `pk-card` whose body a page draws loading, empty and error states into, `pk-property-grid`', 'custom-sdk.md': 'exporting a themed or re-breakpointed `dist` from the theme editor, and the `.zip` builder underneath', 'state.md': 'the state store: `createStore`, namespaced validated versioned state, `readSetting`/`writeSetting`', 'build-an-app.md': 'build an app: `mountPage` or `mountApp`, a module, every page type with a running example, routes, nav, state, guards, the speed, reliability and security tenets', 'app.md': 'app modules: `defineModule`, `moduleFromMount`, `createModuleHost` (lifecycle, boundaries, ctx, custom page types and layouts)', 'theming.md': 'tokens and themes', 'loading.md': 'ways to load Plainkit, `initPlainkit`, the element loader', 'known-gaps.md': 'what is not built, what not to assume', 'upgrading.md': 'moving this app to a newer Plainkit version: a blast-radius checklist, not a changelog readout' };
    const listRefs = (skill, extra) => [...[...out.keys()].filter(k => k.startsWith(skill + '/references/') && !k.includes('/references/full/')).map(k => k.split('/').pop())].sort().map(f => `- \`references/${f}\`${extra[f] ? `: ${extra[f]}` : ''}`).join('\n');
    const sdkGroupFiles = sdk.slugs.map(s => `- \`references/elements-${s}.md\`: ${groupTitle(s)}`).join('\n');
    const bzGroupFiles = blazor.slugs.map(s => `- \`references/components-${s}.md\`: ${groupTitle(s)}`).join('\n');
    const bzDescribe = { 'choosing.md': CHOOSING_DESC, 'conformance-rules.md': CONFORMANCE_DESC, 'components-index.md': 'every element, its component, status and file (start here to find a component; for parts, CSS custom properties, methods and a11y notes, open the same tag in the plainkit-sdk skill instead)', 'data-table.md': '`PkDataTable`: a searchable, sortable, server-paged table (`Load`, `PkListRequest`, `PkListResult`, selection with the query)', 'app.md': '`PkApp`: the app frame over the module catalog (brand, module picker, side nav, search, breadcrumb, footer, theme)', 'field-group.md': '`PkFieldGroup`: a plain field bound to a model property, from a list of `PkFieldSpec<TItem>`', 'record-editor.md': '`PkRecordEditor`: the load, validate, save and delete state of a record page, and `IPkUserFacingException`', 'record-form.md': '`PkRecordForm`: the page template of a create-or-edit record page (toolbar, tabs, error, cards and sidebar)', 'table-raw-mode.md': '`PkTable` raw mode: HeadContent/ChildContent/FootContent composed into pk-table\'s raw slot', 'file-upload.md': '`PkDropzone`/`PkImageGallery` with `InputFile`: reading picked and dropped files', 'input-format.md': '`PkInputFormat`: typed round-trip for pk-input type="date"/"number"', 'setup-and-options.md': '`AddPlainKit`, `PkOptions`, `PkRuntime`, `PkAssets`', 'devtools.md': '`/_plainkit` and the tool components', 'logging.md': '`IPkLog` and the `ILogger` bridge', 'events.md': 'event args classes', 'enums.md': 'enum values', 'known-gaps.md': 'what does not exist yet, WebAssembly status', 'upgrading.md': 'moving this app to a newer PlainKit.Blazor version: a blast-radius checklist, not a changelog readout' };
    for (const skill of SKILL_NAMES) {
        const tpl = fs.readFileSync(path.join(here, 'skills', skill, 'SKILL.md'), 'utf8');
        const isSdk = skill === 'plainkit-sdk';
        const text = fill(tpl, {
            version: src.version, stamp: stampLine(src), elementCount: String(src.api.length),
            references: isSdk ? [listRefs(skill, describe).split('\n').filter(l => !/references\/elements-(?!index)/.test(l)).join('\n'), sdkGroupFiles].join('\n') : [listRefs(skill, bzDescribe).split('\n').filter(l => !/references\/components-(?!index)/.test(l)).join('\n'), bzGroupFiles].join('\n'),
            missing: src.manifest.skipped.filter(s => !s.handWritten).map(s => '`' + s.component + '`').join(', ') || 'none (every element has a component)',
            breakpoints: src.breakpoints.map(b => `\`${b.name}\` ${b.width}`).join(', '),
            wrapperCount: String(src.manifest.notGenerated.filter(n => n.reason.startsWith('wrapper behaviour')).length),
            conformanceChecklist: conformanceChecklistMd(),
        });
        out.set(`${skill}/SKILL.md`, text.replace(/\n*$/, '\n'));
    }
    return out;
}

export function diskFiles(dir = SKILLS_DIR) {
    const out = new Map();
    if (!fs.existsSync(dir)) return out;
    for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) if (e.isFile()) out.set(path.relative(dir, path.join(e.parentPath, e.name)).replaceAll('\\', '/'), fs.readFileSync(path.join(e.parentPath, e.name), 'utf8'));
    return out;
}

export function differences(gen = generate(), dir = SKILLS_DIR) {
    const disk = diskFiles(dir);
    const d = [];
    for (const [f, text] of gen) { if (!disk.has(f)) d.push(`missing: ${f}`); else if (disk.get(f) !== crlf(text)) d.push(`changed: ${f}`); }
    for (const f of disk.keys()) if (!gen.has(f)) d.push(`extra: ${f}`);
    return d.sort();
}

export function write(gen = generate(), dir = SKILLS_DIR) {
    fs.rmSync(dir, { recursive: true, force: true });
    for (const [f, text] of gen) { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, crlf(text)); }
    return gen.size;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    let gen;
    try { gen = generate(); } catch (e) { console.error(`build-skills: ${e.message}`); process.exit(2); }
    if (process.argv.includes('--check')) {
        const d = differences(gen);
        if (d.length) { console.error(`dist-skills is out of date (${d.length} differences); run node scripts/build-skills.mjs\n${d.slice(0, 15).join('\n')}`); process.exit(1); }
        console.log(`dist-skills matches its sources (${gen.size} files)`);
    } else {
        const n = write(gen);
        console.log(`${n} skill files written to dist-skills`);
    }
}
