// The dev tools' Quality, Inspector and Theme panels, in the shape mountDevTools takes: { id, title, mount(element, context) }.
// Quality runs the SDK's own page checks (js/quality.js) on the live page and shows a score and every finding. Inspector lists the pk-*
// elements on the page with the attributes that configure them and highlights one when its row is chosen. Quality and Inspector are built only from
// SDK components (pk-stat, pk-table, pk-button, pk-cluster); Theme mounts the theme editor module against the live document, so a token edit restyles
// the page at once (its overrides persist under the same key as the SDK theme editor page). context.whileHidden(fn) runs fn with the dev tools out of the way, so they are not measured.

import { describeForInspector } from '../../js/inspect-logic.js';
import { loadElements } from '../../js/loader.js';
import { createLogger } from '../../js/log.js';
import { mountThemeEditor } from '../theme-editor/theme-editor.js';
import { mountQuality } from '../quality/quality.js';
import { h, on, later } from '../../js/mount-support.js';
import { applyDynamic } from '../../js/dynamic.js';

const log = createLogger('devtools');

// The layout builder is the optional package plainkit.builder, which requires plainkit.tools: this package never imports it by a literal path (packages.json keeps the
// dependency one way). The tab loads it when it first opens; without the package the load fails with a logged hint.
const LAYOUT_BUILDER = '../layout-builder/layout-builder.js';

// The Quality tab is the standalone quality module (modules/quality) mounted in the dock; the dock hides itself while it measures.
export const qualityPanel = {
    id: 'quality',
    title: 'Quality',
    async mount(el, { whileHidden }) {
        const q = await mountQuality(el, { around: whileHidden });
        return { destroy: () => q.destroy() };
    },
};

export const inspectorPanel = {
    id: 'inspector',
    title: 'Inspector',
    async mount(el, { doc, win, isTool }) {
        const refresh = h(doc, 'pk-button', { size: 'mini', variant: 'ghost', 'icon-name': 'refresh', collapse: 'phone' }, 'Refresh');
        const status = h(doc, 'span', { class: 'muted', role: 'status' });
        const table = h(doc, 'pk-table', {
            label: 'pk-* elements on this page', density: 'compact', stickyHeader: true, clickable: true, maxHeight: '18rem',
            columns: JSON.stringify([{ key: 'tag', label: 'Element' }, { key: 'domId', label: 'Id' }, { key: 'props', label: 'Set with' }, { key: 'size', label: 'Size', align: 'end' }]),
        });
        el.append(h(doc, 'pk-cluster', {}, refresh, status), h(doc, 'div', { class: 'u-mt-3' }, table));
        loadElements(el).catch(err => log.debug('elements did not load (loadElements reports it)', err));

        let found = [];
        let outlined = null;
        function list() {
            found = [...doc.querySelectorAll('*')].filter(e => e.localName.startsWith('pk-') && !isTool(e));
            table.setAttribute('rows', JSON.stringify(found.map((e, id) => ({ id, ...describeForInspector(e) }))));
            status.textContent = `${found.length} elements. Choose a row to highlight it on the page.`;
        }
        // The outline is a dynamic value (temporary, never in a copy-paste snippet), so it goes through
        // data-dyn/applyDynamic() (core/js/dynamic.js) rather than target.style directly - same convention
        // theme-editor.js and code-explorer.js use. `before` is target's own data-dyn text (if any), owned by
        // whatever mounted it; restoring puts that text back once the outline entries are removed, instead of
        // reading/writing target.style to snapshot a prior manual outline (not a pattern any pk-* element uses).
        function highlight(e) {
            outlined?.restore();
            const target = found[Number(e.detail?.id)];
            if (!target) return;
            target.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
            const before = target.dataset.dyn;
            const withOutline = (before ? `${before.replace(/;\s*$/, '')}; ` : '') + 'outline:3px solid var(--color-accent); outline-offset:2px';
            target.dataset.dyn = withOutline;
            applyDynamic(target);
            const restore = () => {
                target.dataset.dyn = (before ? `${before.replace(/;\s*$/, '')}; ` : '') + 'outline:; outline-offset:';
                applyDynamic(target);
                if (before) target.dataset.dyn = before; else delete target.dataset.dyn;
            };
            const cancel = later(win, () => { restore(); outlined = null; }, 2000);
            outlined = { restore: () => { cancel(); restore(); } };
        }
        on(refresh, 'click', list);
        on(table, 'pk-row-click', highlight);
        return {
            activate: list,
            destroy() { outlined?.restore(); refresh.removeEventListener('click', list); table.removeEventListener('pk-row-click', highlight); },
        };
    },
};

export const themePanel = {
    id: 'theme',
    title: 'Theme',
    async mount(el, { doc }) {
        const editor = await mountThemeEditor(el, { target: doc, preview: false, storageKey: 'pk-theme-overrides' });
        return { destroy: () => editor.destroy() };
    },
};

// The Layout builder tab is a scratch instance of the module (an empty page): mounted once like every other panel, so it keeps whatever the
// visitor built for as long as the dock stays in the page, but nothing is persisted (the module itself stores no page; a host that wants a
// draft kept across reloads passes its own onchange, the way site/modules/layout-builder.js does). It is built when its tab first opens, not at startup:
// the builder reads the 120 KB elements/api.json to know the elements, and the dock mounts every panel up front (#1125).
export const layoutBuilderPanel = {
    id: 'layout-builder',
    title: 'Layout builder',
    mount(el, { theme }) {
        let builder = null;
        let gone = false;
        let starting = null;
        return {
            activate() { starting ??= import(LAYOUT_BUILDER).then(m => m.mountLayoutBuilder(el, { height: '100%', theme })).then(b => { if (gone) b.destroy(); else builder = b; }, err => { starting = null; log.error('the layout builder could not start (it ships in the plainkit.builder package: unzip it over the plainkit folder)', err); }); },
            destroy() { gone = true; builder?.destroy(); },
        };
    },
};
