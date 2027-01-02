// SDK build: node core/tools/build.mjs   (dependency-free, deterministic; run it after editing any source folder)
//
// The page layer is tokens/ and base/ (base.css, spacing, typography, table-content, utilities, a11y); everything else is a custom element in
// elements/<name>/: <name>.html (template), <name>.css, <name>.js (behaviour, optional), <name>.meta.json (the API). This script generates,
// and you never hand-edit:
//   plainkit.css                     @imports the page layer in cascade order, then the element FOUC guard, then a11y
//   site/gallery/gallery.data.js     the gallery's data: the sample folders and the element API assembled (+ gallery.static.js)
//   site/guides/guides.data.js       the Guides page's content: site/guides/content/*.md converted to sanitised HTML (tools/guides.mjs)
//   site/files/snapshot.json         the Files page's snapshot of core/ (no timestamp; it holds every file above, never itself)
//   dist/plainkit.css, dist/plainkit.min.css, dist/plainkit.js, dist/js/, dist/elements/   the runtime SDK: what a non-Blazor project consumes (manifest: dist/manifest.json; the files the npm package leaves out are listed in dist/manifest.extras.json)
//   dist/modules/<tool>/             the dev-tool modules (code-explorer, ...) from modules/: a unit of their own, with dist/modules/manifest.json (tools/modules-dist.mjs);
//                                    the runtime manifest lists nothing under modules/, and each unit is zipped and hashed on its own

import { hoverOnly } from './hover.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { validateApi, propsObject, deprecationSpec } from './element-api.mjs';
import { allManifests } from './element-manifests.mjs';
import { galleryDist } from './gallery-dist.mjs';
import { modulesDist, MODULES, MODULES_DIR } from './modules-dist.mjs';
import { surface } from './api-surface.mjs';
import { tierReport } from './tier-report.mjs';
import { listElementFolders, existingTierFolders } from './element-folders.mjs';
import { checkFolders } from './tiers.mjs';
import { collectSnapshot, collectFileList } from './snapshot.mjs';
import { guidesModule } from './guides.mjs';
import { loadBreakpoints, resolveCustomMedia, breakpointProperties } from './breakpoints.mjs';
import { manifestText, modulesRequires, extrasRequires } from '../js/custom-sdk-files.js';
import { reportJson as breakpointReport } from './breakpoint-report.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Every generated file goes through w(): kept in `out` (path -> exact text) and written to disk only when build({ write: true }) (the
// default). A test builds with write: false and compares `out` to the files on disk, so it never rewrites files other tests read.
let out = new Map();
let writing = true;
const w = (rel, text) => { const crlf = text.replace(/\r?\n/g, '\r\n'); out.set(rel, crlf); if (!writing) return; const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, crlf); };
const read = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

// Samples live in their own folders, each with a meta file: samples/templates/<id>/, samples/patterns/<id>/ and layouts/<id>/.
// The meta lists the elements the sample uses (a test keeps that list equal to what its markup carries).
export const SAMPLE_GROUPS = [['templates', 'samples/templates'], ['patterns', 'samples/patterns'], ['layouts', 'layouts']];
export function loadSamples(rootDir = root) {
    const groups = {};
    for (const [group, dir] of SAMPLE_GROUPS) {
        const base = path.join(rootDir, dir);
        const list = [];
        for (const e of fs.readdirSync(base, { withFileTypes: true }).filter(d => d.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
            const metaFile = path.join(base, e.name, `${e.name}.meta.json`); const htmlFile = path.join(base, e.name, `${e.name}.html`);
            if (!fs.existsSync(metaFile) || !fs.existsSync(htmlFile)) throw new Error(`${dir}/${e.name} needs ${e.name}.html and ${e.name}.meta.json`);
            const meta = JSON.parse(read(metaFile));
            // A pattern may ship a script beside its markup (<id>.js: export default mount(root) -> { destroy() }); the data names it relative to the patterns folder.
            const script = group === 'patterns' && fs.existsSync(path.join(base, e.name, `${e.name}.js`)) ? { script: `${e.name}/${e.name}.js` } : {};
            list.push({ ...meta, ...(group === 'templates' ? {} : { html: read(htmlFile).trim() }), ...script, file: `${dir}/${e.name}/${e.name}.html` });
        }
        groups[group] = list.sort((a, b) => a.order - b.order);
    }
    return groups;
}

// Custom elements: <tier folder>/<name>/ (elements, components, pages, shells; see element-folders.mjs) holds <name>.html (the template), <name>.css, <name>.meta.json (the API), and <name>.js when the element
// has behaviour (export default Base => class extends Base { ... }). The build validates the API against the template and css and generates
// one module per element with the template and styles inlined, so nothing is fetched at runtime.
export function loadElementSources(rootDir = root) {
    const folders = listElementFolders(rootDir);
    if (!folders.length) return [];
    const problems = []; const list = []; const bps = loadBreakpoints();
    for (const e of folders) {
        const f = ext => path.join(e.dir, `${e.name}.${ext}`); const at = `${e.folder}/${e.name}`;
        for (const need of ['html', 'css', 'meta.json']) if (!fs.existsSync(f(need))) problems.push(`${at} is missing ${e.name}.${need}`);
        if (problems.length) continue;
        const meta = JSON.parse(read(f('meta.json'))); const template = read(f('html')).trim(); const css = read(f('css'));
        const behaviour = fs.existsSync(f('js')) ? read(f('js')) : null;
        problems.push(...validateApi(meta, { template, css, name: at }));
        if (meta.tag !== `pk-${e.name}`) problems.push(`${at}: tag must be pk-${e.name}`);
        // Element CSS names its breakpoints (@media (--phone)); the module gets the real queries (tools/breakpoints.mjs). An unknown name fails the build here.
        list.push({ name: e.name, folder: e.folder, meta, template, css: hoverOnly(resolveCustomMedia(css, bps, `${at}/${e.name}.css`)), behaviour });
    }
    // Inheritance (#1929): meta.extends names another element's tag; its behaviour layers under this element's own (its super calls reach it), and meta.fixed
    // ({ prop: value }) pins props of the parent that this element does not expose. Template, css, props and events stay this element's own files.
    for (const el of list.filter(x => x.meta.extends)) {
        const parent = list.find(x => x.meta.tag === el.meta.extends);
        if (!parent?.behaviour) problems.push(`${el.folder}/${el.name}: extends "${el.meta.extends}", which is not an element with behaviour`);
        else if (parent.meta.extends) problems.push(`${el.folder}/${el.name}: extends one level only (${parent.meta.tag} extends ${parent.meta.extends})`);
        else el.parentBehaviour = parent.behaviour;
    }
    // C2: the tier is the folder, for every tier folder that exists (tiers.mjs).
    if (!problems.length) problems.push(...checkFolders(list.map(e => ({ name: e.name, tier: e.meta.tier, folder: e.folder })), existingTierFolders(rootDir)).map(x => x.message));
    if (problems.length) throw new Error(problems.join('\n'));
    return list;
}

// Real minification (esbuild, transformSync: synchronous, so build.mjs stays sync end-to-end). `minify: true` is minifyWhitespace +
// minifyIdentifiers + minifySyntax (dead-code elimination, constant-folding). Identifier mangling only renames local variables/bindings,
// never object or class property names (mangleProps is not set here), so `$`-prefixed convention-private fields survive verbatim.
const minifyJs = code => transformSync(code, { loader: 'js', minify: true }).code;
// esbuild keeps the spaces inside custom-property values and var() fallbacks verbatim; outside strings they carry no meaning, so drop them (about 4 percent of every shipped stylesheet's gzip).
const minifyCssReal = code => transformSync(code, { loader: 'css', minify: true }).code.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/).map((p, i) => i % 2 ? p : p.replace(/,\s+/g, ',').replace(/(--[\w-]+):\s+/g, '$1:')).join('');

export function elementModule(el, { coreImport, minifyCss = false }) {
    // A behaviour file imports shared modules as '../../js/x.js' (its source location; a static import or a lazy import('../../js/x.js')); the generated module lives elsewhere in dist.
    const jsBase = coreImport.replace(/element\.js$/, '');
    const prep = (src, name) => src.replace(/^[ \t]*\/\/.*\r?\n/gm, '').replace(/^export .*; \/\/ source-only.*\r?\n/gm, '').replace(/(from '|import\(')\.\.\/\.\.\/js\//g, `$1${jsBase}`).replace(/^export default /m, `const ${name} = `).trimEnd().replace(/;?$/, ';');
    // An element that extends another (meta.extends, #1929) inlines the parent's behaviour first, as behaviour0; an import both files make is written once.
    const parentBeh = el.parentBehaviour ? prep(el.parentBehaviour, 'behaviour0') : '';
    const seen = new Set(parentBeh.match(/^import .*;$/gm));
    const own = el.behaviour ? prep(el.behaviour, parentBeh ? 'behaviour1' : 'behaviour').replace(/^import .*;\r?\n?/gm, l => (seen.has(l.trim()) ? '' : l)) : 'const behaviour = Base => Base;';
    const beh = parentBeh ? `${parentBeh}\n${own}\nconst behaviour = Base => behaviour1(behaviour0(Base));` : own;
    const m = el.meta;
    // Only an element that deprecates something imports the helper (js/deprecation.js) and pays for it.
    const spec = deprecationSpec(m);
    const base = spec ? `deprecations(behaviour(PkElement), ${JSON.stringify(spec)})` : 'behaviour(PkElement)';
    const fixed = Object.entries(m.fixed ?? {}).map(([k, v]) => `    get ${k}() { return ${JSON.stringify(v)}; }\n`).join('');
    const code = `// GENERATED by tools/build.mjs from ${el.folder ?? 'elements'}/${el.name}/: do not edit.
import { PkElement, define } from '${coreImport}';${spec ? `\nimport { deprecations } from '${jsBase}deprecation.js';` : ''}
${beh}
export default define(class extends ${base} {
    static tag = ${JSON.stringify(m.tag)};
    static props = ${JSON.stringify(propsObject(m))};
${fixed}${m.delegatesFocus ? '    static delegatesFocus = true;\n' : ''}${m.formAssociated ? '    static formAssociated = true;\n' : ''}    static template = ${JSON.stringify(el.template)};
    static css = ${JSON.stringify(minifyCss ? minifyCssReal(el.css) : el.css)};
});
`;
    return minifyCss ? minifyJs(code) : code;
}

// Files under dist/js that no source in js/ (or a module's own js) produces any more: a rename or a removal leaves the old copy behind, and
// nothing else would ever notice it. Paths are relative to rootDir, with forward slashes; `out` is the build's path -> text map.
const staleUnder = (out, rootDir, sub) => {
    const dir = path.join(rootDir, 'dist', sub);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile())
        .map(e => path.relative(rootDir, path.join(e.parentPath, e.name)).replace(/\\/g, '/'))
        .filter(f => !out.has(f)).sort();
};
export const staleDistJs = (out, rootDir = root) => staleUnder(out, rootDir, 'js');

// The same for the modules unit (dist/modules), and for the folders the modules had before they became a unit (dist/<name>/, next to js/): a checkout that built
// the old layout keeps those otherwise, and the runtime dist must hold no module folder.
export const staleDistModules = (out, rootDir = root) => [...staleUnder(out, rootDir, MODULES_DIR), ...Object.keys(MODULES).flatMap(name => staleUnder(out, rootDir, name))].sort();

// The AGENTS.md/llms.txt/llms-full.txt export of the agent skills (scripts/build-agent-refs.mjs; the skills themselves are in dist-skills/, not in dist), as paths
// relative to core with forward slashes (the build does not produce any of these; see the manifest below).
function agentDocFiles() {
    const out = [];
    for (const name of ['AGENTS.md', 'llms.txt', 'llms-full.txt']) if (fs.existsSync(path.join(root, 'dist', name))) out.push(`dist/${name}`);
    return out;
}

export function build({ write = true } = {}) {
    writing = write; out = new Map();
    const samples = loadSamples();
    const bps = loadBreakpoints();
    const elements = loadElementSources();
    // Tags that live in a built extra (tools/extras.map.json, checked against packages.json) -> the extra's id. The registry's extras export lets js/loader.js name the artifact to add when such a tag is on a page and its module is not in the folder.
    const extrasMap = JSON.parse(read(path.join(root, 'tools', 'extras.map.json'))); // kept inside core/ so a copy of core builds alone; core/tests/loader-extras.test.mjs checks it against packages.json
    const extrasVersion = read(path.join(root, 'VERSION')).trim();
    const hidden = elements.filter(e => e.meta.preUpgrade !== 'visible'); // plain light-DOM content elements opt out with "preUpgrade": "visible" (#1836)
    const foucRule = hidden.length ? `${hidden.map(e => `${e.meta.tag}:not(:defined)`).join(',')}{visibility:hidden}` : '';
    const foucPage = hidden.length ? `:is(${hidden.map(e => e.meta.tag).join(',')}):not(:defined){visibility:hidden}` : ''; // the page layer's copy as one :is() list: the same elements and specificity, about 46 gzip bytes lighter on every page (#1810, #1813)
    // The page layer, in cascade order: tokens, base, then spacing, typography, table-content and utilities, the element FOUC guard, a11y last.
    const layer = ['spacing', 'typography', 'table-content', 'utilities'];
    w('elements/elements.css', `/* GENERATED by tools/build.mjs: hides a pk-* element that renders only through JavaScript until its module has defined it, so there is no flash of unstyled content. */\n${foucRule}\n`);
    for (const el of elements) w(`${el.folder}/${el.name}/${el.name}.element.js`, elementModule(el, { coreImport: '../../js/element.js' }));
    w('elements/registry.js', `// GENERATED by tools/build.mjs: tag -> module, relative to this file. js/loader.js imports only the modules a page uses.\nexport default ${JSON.stringify(Object.fromEntries(elements.map(e => [e.meta.tag, `${e.folder === 'elements' ? '.' : `../${e.folder}`}/${e.name}/${e.name}.element.js`])), null, 4)};\nexport const extras = ${JSON.stringify(extrasMap)};\nexport const extrasVersion = '${extrasVersion}';\n`);
    // The element index stays in gallery.data.js; each element's full meta (props, events, examples, docs) is its own chunk, imported on demand (issue 282: the one file had outgrown the snapshot's per-file cap).
    for (const el of elements) w(`site/gallery/elements/${el.name}.data.js`, `// GENERATED by tools/build.mjs from ${el.name}.meta.json: do not edit. Loaded on demand by gallery.data.js.
export default ${JSON.stringify(el.meta)};
`);
    const elementIndex = elements.map(e => ({ tag: e.meta.tag, name: e.name, title: e.meta.title, group: e.meta.group, summary: e.meta.summary }));
    w('site/gallery/gallery.data.js', `// GENERATED by tools/build.mjs from the sample folders and the element meta files: do not edit. Edit the source folder and run the build.
// Static, hand-maintained parts (breakpoints, text pairs, responsive rules) are in gallery.static.js; samples come from their folders.
// ELEMENTS is the index (tag, name, title, group, summary); an element's full meta is in elements/<name>.data.js: loadElement(tag) or loadAllElements().
export * from './gallery.static.js';

export const TEMPLATES = ${JSON.stringify(samples.templates, null, 4)};

export const PATTERNS = ${JSON.stringify(samples.patterns, null, 4)};

export const LAYOUTS = ${JSON.stringify(samples.layouts, null, 4)};

export const ELEMENTS = ${JSON.stringify(elementIndex, null, 4)};

const loaded = new Map();
export const loadElement = tag => {
    const entry = ELEMENTS.find(e => e.tag === tag);
    if (!entry) return Promise.resolve(undefined);
    if (!loaded.has(tag)) loaded.set(tag, import(\`./elements/\${entry.name}.data.js\`).then(m => m.default));
    return loaded.get(tag);
};
export const loadAllElements = () => Promise.all(ELEMENTS.map(e => loadElement(e.tag)));
`);
    w('site/guides/guides.data.js', guidesModule());

    // dist
    const tokens = read(path.join(root, 'tokens', 'tokens.css')); const base = read(path.join(root, 'base', 'base.css')); const a11y = read(path.join(root, 'base', 'a11y.css'));
    // Source comments are for people reading the source, not for the page layer every page downloads (issue 484): strip them and the blank lines they leave.
    const stripComments = css => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/[ \t]+$/gm, '').replace(/(\r?\n){2,}/g, '\n');
    const page = hoverOnly(stripComments([tokens, breakpointProperties(bps), base, ...layer.map(n => read(path.join(root, 'base', `${n}.css`))), foucPage, a11y].join('\n')));
    // The source-tree entry is the same single file (issue 1076): an @import is found only after its parent downloads, so the old eight-file chain cost eight serial round trips before first paint.
    w('plainkit.css', `/* GENERATED by tools/build.mjs: do not edit. Entry point for a non-Blazor page: the whole page layer in one file. */
${page}`);
    w('dist/plainkit.css', `/* GENERATED by tools/build.mjs: do not edit. Page layer; components load on demand (plainkit.js). */\n${page}`);
    w('dist/plainkit.min.css', minifyCssReal(page) + '\n');
    for (const el of elements) w(`dist/elements/${el.name}.js`, elementModule(el, { coreImport: '../js/element.js', minifyCss: true }));
    // Every element's module is ./<tag without pk->.js, so the shipped registry lists the names once and builds the same { tag: module } object (about 400 bytes gzip lighter, on every page).
    w('dist/elements/registry.js', `export default Object.fromEntries('${elements.map(e => { if (e.meta.tag !== `pk-${e.name}`) throw new Error(`${e.meta.tag}: the dist registry needs the module name to be the tag without pk-`); return e.name; }).join(' ')}'.split(' ').map(n=>['pk-'+n,'./'+n+'.js']));export const extras=${JSON.stringify(extrasMap)};export const extrasVersion='${extrasVersion}'`);
    for (const [name, text] of Object.entries(allManifests(elements.map(e => e.meta)))) w(`dist/${name}`, text);
    w('dist/elements/api.json', JSON.stringify(elements.map(({ meta: { examples, ...rest } }) => rest)) + '\n'); // the API every tool reads (layout builder and console fetch it at runtime), without the usage snippets
    w('dist/elements/api.full.json', JSON.stringify(elements.map(e => e.meta)) + '\n'); // api.json plus `examples`: the package leaves it out; Pages, the release zip and the skills generator use it (#1253)
    // What changes at each named breakpoint (which elements, selectors and properties), from the resolved element CSS and the page layer.
    w('dist/breakpoints.report.json', breakpointReport(elements, root));
    // The version (core/VERSION) is stamped into js/version.js (and its dist copy) and dist/manifest.json, so a file from a CDN, a zip or the
    // NuGet package can say which release it is. tools/versioning.mjs checks every place agrees.
    const version = read(path.join(root, 'VERSION')).trim();
    const versionModule = `// GENERATED by tools/build.mjs from VERSION: do not edit. The Plainkit release this file belongs to.
export const PK_VERSION = '${version}';
`;
    w('js/version.js', versionModule);
    // Left unminified on purpose: core/tools/versioning.mjs and the Blazor package's VersionTests read this file's exact `PK_VERSION = '...'`
    // text (single quotes, spaces) to check every place agrees on the release version. It is four lines; minifying it saves a few bytes and
    // breaks that tooling for no real benefit.
    w('dist/js/version.js', versionModule.slice(versionModule.indexOf('\n') + 1)); // the shipped copy drops the comment line: it is request weight on every page
    // The shipped loader finds a module by name instead of fetching the registry (#1502): flip its marker, and fail if the source stopped carrying it.
    // The shipped init.js carries the version itself instead of importing js/version.js: one request less on every page (the module stays in dist for the modules that import it).
    const inlineVersion = code => { const imp = /^import \{ PK_VERSION \} from '\.\/version\.js';\r?\n/m, exp = /^export \* from '\.\/version\.js';/m; if (!imp.test(code) || !exp.test(code)) throw new Error('js/init.js lost its version.js import or re-export'); return code.replace(imp, `const PK_VERSION = '${version}';\n`).replace(exp, 'export { PK_VERSION };'); };
    const distSource = (f, code) => { if (f === 'init.js') return inlineVersion(code); if (f === 'look-core.js') return code.replace('../tokens/themes/', '../themes/'); if (f !== 'loader.js') return code; if (!code.includes('/*dist*/ false')) throw new Error('js/loader.js lost its /*dist*/ false marker'); return code.replace(/^const BY_NAME = .*\r?\n/m, '').replace(/\bBY_NAME\b/g, 'true'); }; // inlined so the minifier drops the registry-fetching branch, dead in dist
    for (const f of fs.readdirSync(path.join(root, 'js'), { recursive: true })) {
        const src = path.join(root, 'js', f);
        // js/code-explorer/*.js only re-export modules/code-explorer for the old import path: a runtime file must not import from the modules unit, so they stay out of dist.
        // version.js keeps its own unminified write above (versioning.mjs and the Blazor VersionTests read its exact text).
        if (fs.statSync(src).isFile() && f.endsWith('.js') && !/^code-explorer[\\/]/.test(f) && f !== 'version.js') w(`dist/js/${f.replace(/\\/g, '/')}`, minifyJs(distSource(f, read(src)).replace("'../site/gallery/embed.html'", "'../gallery/embed.html'"))); // in dist the gallery sits next to js/, not under site/
    }
    // The sprite and its name list belong to the plainkit.icons package (packages.json, #111); core/package.json does not pack them.
    w('dist/icons.svg', read(path.join(root, 'icons.svg')));
    // The package ships the typed name list only; the search tags are for the gallery's icon browser and live in dist/gallery/icons.json (not in any package).
    const iconData = JSON.parse(read(path.join(root, 'icons/icons.json')));
    w('dist/icons.json', `${JSON.stringify({ names: iconData.names }, null, 2)}
`);
    w('dist/gallery/icons.json', read(path.join(root, 'icons/icons.json')));
    w('dist/icons.d.ts', read(path.join(root, 'icons/icons.d.ts')));
    // Optional themes (tokens/themes/<name>.css): each ships as its own dist/themes/<name>.css, in the manifest, linked by the app on purpose; never imported by plainkit.css and not part of page weight.
    const themesDir = path.join(root, 'tokens/themes');
    if (fs.existsSync(themesDir)) for (const f of fs.readdirSync(themesDir).filter(n => n.endsWith('.css')).sort()) w(`dist/themes/${f}`, read(path.join(themesDir, f)));
    // The conformance-audit CLI (core/package.json's `bin`, issue #629) and the pure strict-module engine it is
    // built on (#605) ship as plain .mjs source, copied verbatim so the folder layout (and therefore every
    // relative import between them) is identical in dist/: a consumer's `npx plainkit audit` runs the same code
    // this repository tests. Test files never ship, and neither does audit/data.mjs: the build step that reads the repository and imports ../element-folders.mjs, which is not in the package (#767).
    for (const sub of ['tools/audit', 'tools/strict', 'tools/dev-host']) { // dev-host: the local dev host of the layout builder (#1997 step 12), claimed by plainkit.tools
        for (const f of fs.readdirSync(path.join(root, sub), { recursive: true })) {
            const src = path.join(root, sub, f);
            if (fs.statSync(src).isFile() && !f.endsWith('.test.mjs') && !(sub === 'tools/audit' && f === 'data.mjs')) w(`dist/${sub}/${f.replace(/\\/g, '/')}`, minifyJs(read(src))); // minified like dist/js (esbuild keeps the shebang and every export name): comments and whitespace were about a quarter of the package's gzip
        }
    }
    // audit.mjs: the entry of the plainkit.audit module (`node audit.mjs <path>`), and plainkit-cli.mjs: core's `bin` stub that says where the module is (packages.json, #1656).
    w('dist/audit.mjs', minifyJs(read(path.join(root, 'tools/audit-entry.mjs'))));
    w('dist/tools/plainkit-cli.mjs', minifyJs(read(path.join(root, 'tools/plainkit-cli.mjs'))));
    // The API surface as it is now, for the scorecard's API section to diff against the baseline (kept current by the build, checked by a test).
    w('site/scorecard/api.current.json', JSON.stringify(surface(), null, 1) + '\n');
    // The scorecard's size-sweep section reads site/scorecard/sweep-report.json, which only a local `scorecard-sweep --write-report` writes: until then an empty marker stands in, so the route never requests a missing file (a 404 in the page's network log). Written outside `out` so the build check stays deterministic, and never over a real report.
    if (write && !fs.existsSync(path.join(root, 'site/scorecard/sweep-report.json'))) fs.writeFileSync(path.join(root, 'site/scorecard/sweep-report.json'), JSON.stringify({ none: true, checked: 0, widths: [], themes: [] }, null, 1) + '\r\n');
    // The same for the scorecard's precomputed quality scores (quality-report.json, written by --write-report, #197).
    if (write && !fs.existsSync(path.join(root, 'site/scorecard/quality-report.json'))) fs.writeFileSync(path.join(root, 'site/scorecard/quality-report.json'), JSON.stringify({ none: true }, null, 1) + '\r\n');
    // The by-tier composition report (element counts and baseline debt per tier and rule) for the scorecard's tiers section (#769).
    w('site/scorecard/tiers.current.json', JSON.stringify(tierReport(elements, JSON.parse(read(path.join(root, 'tools/tiers.baseline.json'))), JSON.parse(read(path.join(root, 'tools/tier-tags.baseline.json'))), fs.existsSync(path.join(root, '..', 'plainkit.audit.modules.baseline.json')) ? JSON.parse(fs.readFileSync(path.join(root, '..', 'plainkit.audit.modules.baseline.json'), 'utf8')) : null), null, 1) + '\n');
    for (const [f, text] of galleryDist(read, root, out.get('site/gallery/gallery.data.js'), [...out].filter(([f]) => f.startsWith('site/gallery/elements/')).map(([f, t]) => [f.slice('site/gallery/'.length), t]))) w(`dist/gallery/${f}`, text);
    for (const [f, text] of modulesDist(read, root)) w(`dist/${f}`, text);
    w('dist/plainkit.js', minifyJs('// GENERATED by tools/build.mjs: one import wires every behaviour.\nexport * from \'./js/plainkit.js\';\n'));
    // Supply-chain manifests, one per unit: the runtime (dist/manifest.json) and the modules (dist/modules/manifest.json), each file with its size and SRI hash. Deterministic (sorted, no timestamps) so a rebuild of the same
    // sources is byte-identical; consumers pin integrity="sha256-..." from here. The SDK has no runtime dependencies.
    // The AGENTS.md/llms.txt/llms-full.txt export of the agent skills is written by
    // scripts/build-agent-refs.mjs, which needs the API this build produces, so the build does not produce them; the manifest lists whatever
    // is on disk (and that script rebuilds the manifest after writing). The skills (dist-skills/) are in no manifest of dist.
    const bytesOf = f => (out.has(f) ? Buffer.from(out.get(f)) : fs.readFileSync(path.join(root, f)));
    const unitFiles = (prefix, own) => [...new Set([...out.keys(), ...agentDocFiles()])].filter(f => f.startsWith(prefix) && own(f)).sort().map(f => { const data = bytesOf(f); return { path: f.slice(prefix.length), bytes: data.length, integrity: 'sha256-' + crypto.createHash('sha256').update(data).digest('base64') }; });
    const modulesPrefix = `dist/${MODULES_DIR}/`;
    // The extras are the files the npm package leaves out (the "!dist/..." entries of package.json "files": the gallery, the exported agent docs, descriptions.json, ...). They are their
    // own manifest, dist/manifest.extras.json, so the manifest the package carries lists only what it holds; the release zip and the Pages site have both (#1253).
    const extra = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).files.filter(p => p.startsWith('!dist/') && p !== `!${modulesPrefix.slice(0, -1)}`).map(p => p.slice(1));
    const isExtra = f => extra.some(p => f === p || f.startsWith(p + '/'));
    const files = unitFiles('dist/', f => !f.startsWith(modulesPrefix) && !isExtra(f) && f !== 'dist/manifest.json' && f !== 'dist/manifest.extras.json');
    const extraFiles = unitFiles('dist/', f => isExtra(f) && f !== 'dist/manifest.extras.json');
    const moduleFiles = unitFiles(modulesPrefix, f => f !== `${modulesPrefix}manifest.json`);
    // The build owns dist/js: whatever it did not just produce is a leftover, and is removed so the folder is exactly the sources.
    if (write) {
        for (const f of [...staleDistJs(out), ...staleDistModules(out)]) fs.rmSync(path.join(root, f));
        for (const name of Object.keys(MODULES)) fs.rmSync(path.join(root, 'dist', name), { recursive: true, force: true }); // the old dist/<name>/ folders, now empty
    }
    // The text is js/custom-sdk-logic.js manifestText(), the same function the theme editor's custom SDK export uses to recompute it in the browser.
    w('dist/manifest.json', manifestText({ version, files }));
    w('dist/manifest.extras.json', manifestText({ version, files: extraFiles, name: 'plainkit-extras', requires: extrasRequires(version) }));
    w(`${modulesPrefix}manifest.json`, manifestText({ version, files: moduleFiles, name: 'plainkit-modules', requires: modulesRequires(version) }));
    // The Files page's snapshot of core/ itself. Written last, from the files on disk with everything generated above laid over them (so a stale
    // generated file never leaks in), no timestamp (deterministic). It skips its own file and dist/, so it never includes itself.
    const snapshotOverlay = new Map([...out].filter(([f]) => !f.startsWith('dist/')));
    w('site/files/snapshot.json', JSON.stringify(collectSnapshot(root, { generated: null, overlay: snapshotOverlay })));
    // The lean file list the live Files page fetches by default (issue 196): path, language and line count only, no content --
    // each file's own text comes same-origin, on demand, from the Pages deploy's copy of core/ (build-pages.mjs's FULL folders).
    w('site/files/index.json', JSON.stringify(collectFileList(root, { overlay: snapshotOverlay })));
    return { out, elements: elements.length, samples: Object.values(samples).reduce((n, g) => n + g.length, 0), pageCssKb: Math.round(Buffer.byteLength(page) / 102.4) / 10 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { const { out: _o, ...summary } = build(); console.log(summary); }
