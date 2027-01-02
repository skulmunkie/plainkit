// The SDK scorecard page: a thin host for the scorecard module (modules/scorecard) with every framework section on and this
// repository's own data. The module measures and draws; this file supplies what only the site knows: the scoring definitions, the
// gallery elements as targets, the stylesheets and scripts to weigh, the budgets, the reports the tools write, and the one check that
// belongs to the site's page templates (a workspace must fill the viewport).

import { SCORING, TEXT_PAIRS, PRIMARY_CSS, BUDGETS } from './scoring.data.js';
import { loadAllElements } from '../gallery/gallery.data.js';
import { sampleDoc } from '../gallery/frame.js';
import { mountScorecard } from '../../modules/scorecard/scorecard.js';
import { elementCssPaths } from './css-paths.js';
import { shardTargets } from './shard.js';

const here = path => new URL(path, import.meta.url).href;

// Every element is a target: its examples are rendered at every theme and width and scored together.
const ELEMENTS = await loadAllElements(); // the scorecard reads every element's examples: all the chunks
const elementTargets = () => ELEMENTS.map(m => ({ id: m.tag, name: m.title, kind: m.group || 'Other', samples: m.examples.map(x => ({ srcdoc: ({ theme }) => sampleDoc(x.html, { theme }) })) }));

// The page-level sheets and every element's css.
async function stylesheetFiles() {
    const registry = (await import('../../elements/registry.js')).default;
    return Object.fromEntries([...PRIMARY_CSS, ...Object.keys(elementCssPaths(registry))].map(n => [n, here(`../../${n}`)]));
}
const SCRIPTS = ['theme', 'colour', 'quality', 'scoring', 'audit', 'plainkit', 'code-explorer/element', 'code-explorer/providers', 'code-explorer/tokenize'];
const scriptFiles = () => Object.fromEntries(SCRIPTS.map(n => [n, here(`../../js/${n}.js`)]));

// What the size section weighs: the built files in dist/, each against the budget of tests/budgets.test.mjs.
async function sizeFiles(fetchFn = globalThis.fetch) {
    const res = await fetchFn(here('../../dist/manifest.json'));
    if (!res.ok) return [];
    const { files } = await res.json();
    const dist = p => here(`../../dist/${p}`);
    const modules = ['js/theme', 'js/colour', 'js/quality', 'js/scoring', 'js/audit', 'js/plainkit', 'js/code-explorer/element', 'js/code-explorer/providers', 'js/code-explorer/tokenize'];
    const base = ['js/plainkit', 'js/invokers', 'js/log', 'js/loader', 'js/theme', 'js/colour', 'js/dynamic'];
    return [
        { name: 'plainkit.css (page layer)', url: dist('plainkit.css'), budget: 'pageCssGzKb' },
        ...files.map(f => f.path).filter(p => /^elements\/[^/]+\.js$/.test(p) && p !== 'elements/registry.js').map(p => ({ name: p, url: dist(p), budget: 'elementGzKb' })),
        { name: 'element base runtime (comments stripped)', urls: ['../../js/element.js', '../../js/element-core.js'].map(here), strip: true, budget: 'baseRuntimeGzKb' },
        ...modules.map(m => ({ name: `${m}.js`, url: here(`../../${m}.js`), budget: 'jsModuleGzKb' })),
        { name: 'base script set (what a plain page imports)', urls: base.map(m => here(`../../${m}.js`)), budget: 'baseJsGzKb' },
    ];
}

// Mounts the card into `root` (the site app's scorecard module, modules/scorecard.js, calls this); resolves to { run, results, report, ready, destroy }.
export async function startScorecard(root, concurrency, signal, doc = root.ownerDocument, shard = null) {
    const intro = doc.createElement('pk-text');
    intro.setAttribute('tone', 'muted');
    intro.textContent = `Scores 0-100 for performance, scale, look and accessibility, from the definitions in scorecard/scoring.data.js (every threshold is a setting there). The page opens on the report the last build-time sweep recorded, when there is one; Run live renders every gallery sample at ${SCORING.widths.join(', ')}px in both themes, so it takes a little while.`;
    const host = doc.createElement('div');
    root.replaceChildren(intro, host);
    return mountScorecard(host, {
        sections: ['ranked', 'performance', 'size', 'api', 'tiers', 'sweep', 'security', 'history'],
        targets: shardTargets(elementTargets(), shard), // shard { k, n }: one part of the elements (CI runs the parts in parallel jobs), null: all
        historyKey: SCORING.historyKey,
        historyMax: SCORING.historyMax,
        concurrency, signal, // #/scorecard?concurrency=2 renders fewer frames at once on a slow machine
        link: i => `#/gallery/elements/${i.id}`,
        rankedLabel: 'Element',
        fileLink: (file, line) => `#/files?path=${encodeURIComponent(file)}&line=${line}`,
        data: {
            scoring: SCORING,
            budgets: BUDGETS,
            sizes: await sizeFiles().catch(() => []),
            files: {
                css: await stylesheetFiles(), js: scriptFiles(), tokens: 'tokens/tokens.css', pairs: TEXT_PAIRS, pageCss: PRIMARY_CSS,
                frame: { srcdoc: () => sampleDoc(ELEMENTS.map(m => m.examples.map(x => x.html).join('')).join(''), { theme: 'dark' }) },
                unusedIn: ['base/utilities', 'base/spacing'],
            },
            security: here('security-report.json'),
            apiBaseline: here('api.baseline.json'),
            api: here('api.current.json'),
            tiers: here('tiers.current.json'),
            sweep: here('sweep-report.json'),
            quality: here('quality-report.json'), // the last full sweep's scores: shown first, the Run live button measures again
        },
    });
}
