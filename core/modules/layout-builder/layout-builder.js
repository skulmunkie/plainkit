// The layout builder as a module: mountLayoutBuilder(container, options) is an editor for a page built from Plainkit elements. A palette lists every element of the
// element API (grouped like the gallery, with search), the canvas shows the page live, a structure tree and the Edit menu select and rearrange it, and an inspector edits
// the selected element's props from its API metadata. The page is a JSON document (js/layout-model.js) that round-trips to CSP-safe HTML; the host owns persistence.
//
//   const builder = await mountLayoutBuilder(el, { model, onchange: ({ model, reason }) => draft(model), onsave: ({ model, html }) => store(model, html) });
//   builder.getModel(); builder.toHtml(); builder.setModel(doc); builder.select('n3'); builder.undo(); builder.destroy();
//
// Options: registry (the element API: an array, or a URL of api.json; default ../elements/api.json next to the module), model (a starting document, or its JSON text;
// default an empty page), html (a starting page as markup instead: sanitised, what is refused is logged; setHtml(markup) loads one later), onchange({ model, reason }) (every edit, undo, redo and load; reason: insert, move, remove, duplicate, wrap, prop, text, slot, undo, redo, load),
// onsave({ model, html }) (adds a File menu with Save; the Examples menu always holds Load example (#2328: a picker of the SDK's own element, component, page type, template and layout examples, loaded lazily from examples.js); a returned promise is awaited, a failure is logged and shown), exporters ({ name: (model, helpers) => text }: extra export
// formats a host contributes, for example Razor from the Blazor side; used by exportAs(name)), height (any CSS length; default 40rem), theme ('dark' | 'light').
// Returns { element, getModel(), setModel(model) -> { ok, problems }, setHtml(markup) -> { ok, problems }, toHtml(options), exportAs(name), select(id), selection(), preview(on?) -> boolean, insert(tag), undo(), redo(), on(event, fn) -> off, destroy() };
// events: change ({ model, reason }), select ({ id }), problem ({ message }).
//
// Keyboard (canvas or structure tree focused): arrows select (Up and Down walk the page, Left the parent, Right the first child), Alt+arrows move the selection (Up and
// Down reorder, Left moves it out of its parent, Right into the element before it), Delete removes, Ctrl+D duplicates, Ctrl+Z undoes, Ctrl+Y or Ctrl+Shift+Z redoes,
// Ctrl+S saves. The toolbar's File and Edit menus (and the canvas's right-click menu) run the same functions and show these keys: neither is replaced by drag-and-drop (issue #174).
//
// Nesting (#1997): a palette button or the Move chip drags with the zone under the pointer (dropZone/dropIndex in js/layout-builder-logic.js: the innermost container, in the
// slot the pointer is over, any depth; Alt takes the zone one level out), an overlay line marks the insertion, and the properties form has a Move into list as the keyboard and
// touch path. The older text below (issue #174) describes the top-level pk-sortable, which still orders the page rows.
//
// Pointer/touch drag-and-drop (issue #174, built on pk-sortable, core/elements/sortable/): the top-level page order is a real pk-sortable of pk-sortable-item rows,
// each with its own 44px drag handle; dragging one reorders the page for real (a pk-reorder event drives M.moveNode, same as Alt+arrows). A palette button is a second
// drag source, using pk-sortable's external-drop API (beginExternalDrag/externalDragOver/endExternalDrag): dropped between top-level rows it inserts there; dropped on
// a container (hit-tested, not nested pk-sortable: wrapping arbitrary slotted content would break the many elements whose shadow CSS keys off ::slotted() directly, for
// example pk-stack's dividers or pk-card's [slot="media"]) it inserts inside that container's default slot, which is the "slot-aware" half of the drop. Moving a node
// into or out of a container is the keyboard/menu path (Alt+Left/Right, Alt+Up/Down, Move out/in) or a drag in the structure tree (its rows are plain pk-tree-items
// driven through M.moveNode; named slots are rows too), never nested sortables (#174).
//
// Each canvas element also gets an Edit/Delete icon chip (issue #174) that follows whichever node is hovered or, since touch has no hover, selected -- a tap already
// selects (the canvas is inert), so touch reaches the chip through selection alone, with no separate gesture needed. Edit focuses the properties form for that node;
// Delete removes it. Up/Down/Out/In/Duplicate/Wrap are Edit menu items, canvas context-menu items and keyboard shortcuts rather than more icons (a decision recorded on #174).
//
// The chrome is a pk-dock (issue #432): Palette, Structure and HTML are tabs of its left group, the canvas the center, Properties the right; any of them can be
// resized, moved or closed and reopened from the dock's own Panels menu. Its toolbar-start slot holds the File (Save, only with onsave) and Edit menus. Below the
// phone breakpoint the dock draws every panel as one tab strip and the menus stay in its toolbar, so Save and every edit stay reachable by touch.
// Right click (or Shift+F10, or a touch long press, all pk-context-menu) on the canvas opens the element menu for the element under the pointer; on a palette
// button it offers Add.
//
// Bindings (#1997 step 7): Properties has a Bindings section (a name, and rows "When [event] -> [action] [target] [property] [value]", lazy file bindings-panel.js; every edit is M.setBindings,
// undoable and refused with the model's reason). The Preview toggle above the canvas runs the page's bindings with the real runner (js/bindings.js, imported when Preview is first turned on); leaving it
// restores the design state because the canvas is rebuilt from the model. Design mode stays inert.
// Export (#1997 step 9): the HTML tab's Download button saves the page as static files, page.html (data-pk-id handles, no style or on* attribute), page.css (token and hook rules) and
// page.bindings.json with the runner's script reference, the last two only when there is something in them (js/layout-builder-logic.js bundleOf / docFromBundle).
// The canvas is a pk-design-surface rendering the model inside its inert page (a built page cannot act on the builder); selection is from element rectangles and drawn as a mark.
// Its width buttons narrow the canvas but media queries still see the real viewport: the iframe device preview is a follow-up (DESIGN.md).
// Built only from SDK components (pk-dock, pk-dropdown, pk-menu-item, pk-context-menu, pk-accordion, pk-tree, pk-button, pk-button-group, pk-input, pk-select, pk-checkbox, pk-textarea, pk-code-block,
// pk-empty-state, pk-design-surface, pk-sortable, pk-sortable-item, pk-icon) and the element inspector. The pure logic is js/layout-builder-logic.js and js/layout-model.js. Logging scope: layout-builder.

import * as M from '../../js/layout-model.js';
import * as L from '../../js/layout-builder-logic.js';
import { createElementInspector } from '../../js/element-inspector.js';
import { ensureStyles, styleUrls, loadJsonOnce, runtimeUrl, h, later, on as listen } from '../../js/mount-support.js';
import { loadElements } from '../../js/loader.js';
import { setTheme } from '../../js/theme.js';
import { applyDynamic } from '../../js/dynamic.js';
import { createLogger } from '../../js/log.js';
import { MOVE_KEYS } from '../../js/tree-reorder.js';
const log = createLogger('layout-builder');

const STYLES = ['../../plainkit.css'];
const OWN_STYLES = ['./layout-builder.css'];
const DEFAULT_API = '../../dist/elements/api.json';
const isText = c => typeof c === 'string';
const EDIT_EVENTS = ['input', 'change', 'pk-value-change', 'pk-change'];

export async function mountLayoutBuilder(container, options = {}) {
    if (!container) { log.error('mountLayoutBuilder needs a container element'); throw new TypeError('mountLayoutBuilder: container is required'); }
    const doc = container.ownerDocument;
    await ensureStyles([...styleUrls(STYLES, import.meta.url), ...styleUrls(OWN_STYLES, import.meta.url)], doc);
    const api = await loadJsonOnce(options.registry ?? runtimeUrl(DEFAULT_API, import.meta.url)).catch(err => { log.error('elements/api.json could not be read: it ships in the plainkit.tools package (unzip plainkit.tools over the plainkit folder) or pass options.registry', err); throw err; });
    if (!Array.isArray(api)) { log.error('the registry must be the element API array (dist/elements/api.json)'); throw new TypeError('mountLayoutBuilder: registry must be an array or the URL of one'); }
    const registry = M.createRegistry(api);
    if (options.blocks) log.info('reusable blocks are not part of this version of the builder yet: the option is ignored', { blocks: options.blocks.length });
    if (options.theme) setTheme(container, options.theme);

    // ---- state
    let history = M.createHistory(M.emptyDoc());
    const state = { selected: null, hover: null, dropTarget: null, zone: null, chip: null, query: '', internal: false, preview: false };
    const elements = new Map();
    const listeners = new Map();
    const cleanups = [];
    let destroyed = false;
    const feed = { console: [], events: [] };   // what the bottom panel's Console and Events tabs show (read lazily, see showBottom)
    const bottomLive = new Map();
    const note = (list, level, text) => { list.push({ level, text, at: Date.now() }); if (list.length > 200) list.shift(); bottomLive.forEach(v => v.then(x => x.update())); };
    const emit = (type, detail) => { note(feed.events, 'info', `${type} ${JSON.stringify(detail, (k, v) => (k === 'model' ? undefined : v))}`); for (const fn of listeners.get(type) ?? []) { try { fn(detail); } catch (error) { log.error(`a "${type}" listener threw`, error); } } };
    const current = () => history.doc;

    // ---- interface
    // Menus (issue #432): the dock's toolbar-start slot holds File (Save, only with onsave) and Edit; the canvas has the Edit menu's element actions as
    // its context menu. Every item's value is an action name that run() maps to the same function the keyboard handler calls. The dock's own Panels
    // menu already reopens a closed panel; View holds the one toggle for the bottom group, a tab group having no fold of its own.
    const KEYS = { undo: 'Ctrl+Z', redo: 'Ctrl+Y', save: 'Ctrl+S', duplicate: 'Ctrl+D', remove: 'Delete', up: 'Alt+Up', down: 'Alt+Down', out: 'Alt+Left', in: 'Alt+Right' };
    const item = (action, label, extra = {}) => h(doc, 'pk-menu-item', { value: action, 'data-action': action, ...extra }, label, KEYS[action] && h(doc, 'span', { slot: 'suffix' }, KEYS[action]));
    const divider = () => h(doc, 'pk-menu-item', { type: 'divider' });
    const nodeItems = () => [item('duplicate', 'Duplicate'), item('wrap', 'Wrap in a stack'), item('remove', 'Delete', { danger: true }), divider(),
        item('up', 'Move up'), item('down', 'Move down'), item('out', 'Move out'), item('in', 'Move in')];
    const menu = (name, ...items) => h(doc, 'pk-dropdown', { slot: 'toolbar-start', 'data-menu': name.toLowerCase() }, h(doc, 'pk-button', { slot: 'trigger', variant: 'ghost', size: 'mini' }, name), ...items);
    const menus = [...(options.onsave ? [menu('File', item('save', 'Save'))] : []), menu('Edit', item('undo', 'Undo'), item('redo', 'Redo'), divider(), ...nodeItems()), menu('View', item('bottom', 'Hide bottom panel')), menu('Examples', item('examples', 'Load example...'))];
    const status = h(doc, 'p', { class: 'lb-status', role: 'status' });
    const hint = h(doc, 'p', { class: 'lb-hint muted' }, 'Arrows select. Alt+arrows move. Delete removes. Ctrl+Z undoes. Right-click an element for its menu.');

    const search = h(doc, 'pk-input', { type: 'search', label: 'Find an element', placeholder: 'e.g. card, button, form', clearable: true });
    const paletteList = h(doc, 'div', { class: 'lb-palette' });
    const tree = h(doc, 'pk-tree', { label: 'Page structure' });
    const code = h(doc, 'pk-code-block', { label: 'page.html', wrap: true });
    // A palette button's context menu: Add, the same insert() a click runs. Its target is remembered when the menu opens (pointer or Shift+F10).
    const paletteMenu = h(doc, 'pk-context-menu', { class: 'lb-palette-menu' }, paletteList, h(doc, 'pk-menu-item', { slot: 'menu', value: 'add' }, 'Add to the page'));

    const empty = h(doc, 'pk-empty-state', { heading: 'An empty page', description: 'Add an element from the palette, or load a page with setModel().', tone: 'compact' });
    // The canvas is a pk-design-surface: it frames the page (inert, width frames), draws the selection, drop-target, hidden and empty marks from the node
    // rectangles and places the Edit/Delete chip (slot chip) beside the hovered node or, since touch has no hover, the selected one. Up/Down/Out/In/Duplicate/Wrap
    // stay Edit menu items, context-menu items and keyboard shortcuts rather than more icons (a decision recorded on #174).
    const canvas = h(doc, 'pk-design-surface', { label: 'Page preview. Select with the arrow keys or the structure tree; the page itself is not interactive here.' }, empty,
        h(doc, 'pk-button', { slot: 'chip', size: 'mini', variant: 'ghost', icon: true, 'icon-name': 'edit', 'data-node-action': 'edit', label: 'Edit' }, 'Edit'),
        h(doc, 'pk-button', { slot: 'chip', size: 'mini', variant: 'ghost', icon: true, 'icon-name': 'sort', 'data-node-action': 'drag', label: 'Move: drag onto a container or between elements' }, 'Move'),
        h(doc, 'pk-button', { slot: 'chip', size: 'mini', variant: 'warn', icon: true, 'icon-name': 'trash', 'data-node-action': 'trash', label: 'Delete' }, 'Delete'));
    const widths = h(doc, 'pk-button-group', { label: 'Canvas width', mode: 'single' },
        h(doc, 'pk-button', { 'data-width': 'phone', size: 'mini', variant: 'ghost', toggle: true, value: 'phone' }, '375px'),
        h(doc, 'pk-button', { 'data-width': 'tablet', size: 'mini', variant: 'ghost', toggle: true, value: 'tablet' }, '768px'),
        h(doc, 'pk-button', { 'data-width': 'full', size: 'mini', variant: 'ghost', toggle: true, pressed: true, value: 'full' }, 'Full'));
    // The canvas's context menu wraps it from outside: the surface has contain: paint, which would clip a fixed-position menu placed inside it.
    const canvasMenu = h(doc, 'pk-context-menu', { class: 'lb-canvas-menu' }, canvas, ...nodeItems().map(i => { i.setAttribute('slot', 'menu'); return i; }));
    const actionItems = () => root.querySelectorAll('pk-menu-item[data-action]');

    const form = h(doc, 'div', { class: 'lb-form' });
    const inspectorBox = h(doc, 'div', { class: 'lb-inspector' });
    const inspector = createElementInspector(inspectorBox, { emptyHeading: 'Nothing selected', emptyText: 'Select an element on the canvas or in the structure tree to edit it and to see its documentation and markup.' });
    // Five pk-dock panels: Palette, Structure and HTML share the left group (the dock draws them as tabs), the canvas is the center, Properties the right.
    const panel = (id, heading, group, ...kids) => h(doc, 'div', { slot: id, 'data-heading': heading, 'data-group': group, class: 'lb-panel' }, ...kids);
    // Bindings (#1997 step 7): the section is built by a lazy module the first time an element is selected; Preview runs the page's bindings in the canvas (design stays inert).
    const bindBody = h(doc, 'div', { class: 'lb-bind' });
    const styleBody = h(doc, 'div', { class: 'lb-bind lb-styles' });
    const bindBox = h(doc, 'pk-accordion', { hidden: true, class: 'lb-bindings' }, h(doc, 'pk-accordion-item', { heading: 'Bindings' }, bindBody), h(doc, 'pk-accordion-item', { heading: 'Styles' }, styleBody));
    const previewBtn = h(doc, 'pk-button', { 'data-preview': '', size: 'mini', variant: 'ghost', toggle: true, value: 'preview', title: 'Run the page\'s bindings in the canvas. Leaving Preview restores the design state.' }, 'Preview');
    // Export (#1997 step 9): the HTML tab shows the page's markup and Download offers the bundle (page.html, page.css, page.bindings.json) as same-origin Blob downloads.
    const downloadBtn = h(doc, 'pk-button', { 'data-download': '', size: 'mini', variant: 'ghost', 'icon-name': 'download', title: 'Download the page as static files: page.html, page.css (styles) and page.bindings.json and pk-bindings.js (bindings), the last ones only when the page has any.' }, 'Download page files');
    const props = panel('properties', 'Properties', 'right', bindBox, form, inspectorBox);
    const dock = h(doc, 'pk-dock', { label: 'Layout builder panels' }, ...menus,
        panel('palette', 'Palette', 'left', search, paletteMenu), panel('structure', 'Structure', 'left', tree), panel('html', 'HTML', 'left', downloadBtn, code),
        panel('canvas', 'Canvas', 'center', h(doc, 'div', { class: 'lb-canvas-bar' }, widths, previewBtn), canvasMenu), props,
        panel('problems', 'Problems', 'bottom'), panel('console', 'Console', 'bottom'), panel('events', 'Events', 'bottom'), panel('commands', 'Commands', 'bottom'), panel('terminal', 'Terminal', 'bottom'));
    // The insertion mark of a drag (a line between elements, or a bar in an empty container): the builder's own overlay, never part of the page.
    const dropLine = h(doc, 'div', { class: 'lb-drop-line', hidden: true });
    const root = h(doc, 'section', { class: 'lb', 'aria-label': 'Layout builder' }, status, hint, dock, dropLine);
    if (options.height) { root.dataset.dyn = `height:${options.height}`; applyDynamic(root); }
    container.replaceChildren(root);
    // The dock stops pk-tab-change inside its shadow tree, so it is caught there in the capture phase once the dock has upgraded (the Problems tab is the bottom group's first).
    loadElements(root).then(() => (customElements.get('pk-dock') ? null : customElements.whenDefined('pk-dock'))).then(() => { if (!destroyed && dock.shadowRoot) cleanups.push(listen(dock.shadowRoot, 'pk-tab-change', e => showBottom(e.detail?.value), true)); if (!destroyed) tallBottom(); showBottom('problems'); });

    // The dock's default gives the bottom group a quarter of the height (about 85px of content): too short to read a table. The layout the dock reports carries the root split's size (percent
    // for the part above), so the builder sets it once, to about 45 percent of this short dock (a table needs three rows); Hide/Show saves and restores the layout, so the size survives.
    function tallBottom() {
        const json = dock.getLayout?.();
        const layout = json ? JSON.parse(json) : null;
        if (layout?.root?.type === 'split' && layout.root.orientation === 'vertical') dock.setLayout(JSON.stringify({ ...layout, root: { ...layout.root, size: 56 } }));
    }

    const say = (text, kind = 'info') => { note(feed.console, kind === 'warn' ? 'warn' : 'info', text); status.textContent = text; status.setAttribute('data-kind', kind); };

    // Whether the model accepts a move of the node to the end of that parent (null: the page) and slot.
    function canPlace(id, parent, slot) {
        try { M.moveNode(current(), { id, parent: parent || null, slot, index: undefined }, registry); return true; } catch (error) { if (error instanceof M.ModelError) return false; throw error; }
    }

    // Run an edit; a refused edit is logged, shown and reported instead of throwing into the page.
    function attempt(label, fn) {
        try { return fn(); } catch (error) {
            if (!(error instanceof M.ModelError)) throw error;
            log.warn(`${label}: ${error.message}`, { code: error.code, problems: error.problems.map(p => p.message) });
            say(`${label}: ${error.message}`, 'warn');
            emit('problem', { message: error.message, code: error.code });
            return null;
        }
    }

    // ---- painting
    function renderNode(node) {
        const el = doc.createElement(node.tag);
        el.setAttribute('data-lb-id', node.id);
        if (node.name || node.on) el.setAttribute('data-pk-id', node.name ?? node.id);   // the handle the bindings runner finds a node by (#name)
        for (const [k, v] of Object.entries(node.props)) {
            if (k === 'id') continue;   // the page's own ids would collide with the builder's: the canvas addresses nodes by data-lb-id
            if (k === 'hidden') { el.setAttribute('data-surface-hidden', ''); continue; }
            el.setAttribute(k, v === true ? '' : v);
        }
        const kids = Object.entries(node.slots);
        if (!kids.length && registry.entry(node.tag)?.void !== true) el.setAttribute('data-surface-empty', '');
        for (const [slot, list] of kids) for (const c of list) {
            if (isText(c)) { el.append(doc.createTextNode(c)); continue; }
            const child = renderNode(c);
            if (slot) child.setAttribute('slot', slot);
            el.append(child);
        }
        elements.set(node.id, el);
        return el;
    }

    // The top-level page order is wired to pk-sortable (its own children are plain divs, not a custom element's shadow slot, so wrapping
    // them costs nothing: unlike a slot inside a pk-* element, nothing here relies on ::slotted() seeing the wrapped tag directly). A node
    // nested inside a container (a card's default slot, say) is rendered exactly as before, unwrapped: pk-sortable-item's own content part
    // would sit between a container and its ::slotted() rules and break the 34-odd element stylesheets that key off the slotted tag or
    // attribute directly (pk-stack's dividers, pk-card's [slot="media"], and so on). So canvas drag reorders the top level for real; moving
    // a node into or out of a container, or reordering inside one, stays the keyboard fallback (Alt+Left/Right, Alt+Up/Down) and the
    // Edit menu's Move items. A palette element dragged onto a container (not between top-level rows) still inserts inside it
    // (see startExternalDrag/updateExternalHover): that is the "slot-aware" half of the drop, done by hit-testing rather than nesting
    // pk-sortable, so it does not pay the same ::slotted cost.
    function paintCanvas() {
        elements.clear();
        const d = current();
        const sortable = doc.createElement('pk-sortable');
        sortable.toggleAttribute('data-lb-canvas', true);
        sortable.toggleAttribute('accept-external', true);
        sortable.setAttribute('label', 'Page');
        for (const node of d.nodes) {
            const item = doc.createElement('pk-sortable-item');
            item.value = node.id;
            item.append(renderNode(node));
            sortable.append(item);
        }
        sortable.toggleAttribute('disabled', state.preview);
        canvasSortable()?.remove();
        canvas.append(sortable);
        paintStyles(d);
        empty.hidden = d.nodes.length > 0;
        loadElements(canvas);
        paintSelection(false);
        startPreview();
    }

    // Styles (#1997 step 8): the page's per-node styles (tokens and hooks) live in one constructable stylesheet adopted by the canvas's root, keyed [data-lb-id]. There is no style attribute
    // on any element (the page runs under style-src 'self'); the sheet is rebuilt on every paint and dropped on destroy.
    let styleSheet = null, sheetRoot = null;
    function paintStyles(d) {
        const text = L.styleSheetText(d), view = doc.defaultView;
        if (!text && !styleSheet) return;
        const rootNode = canvas.getRootNode();
        if (!styleSheet) styleSheet = new view.CSSStyleSheet();
        if (sheetRoot !== rootNode && rootNode.adoptedStyleSheets) { dropStyles(); sheetRoot = rootNode; sheetRoot.adoptedStyleSheets = [...sheetRoot.adoptedStyleSheets, styleSheet]; }
        styleSheet.replaceSync(text);
    }
    function dropStyles() { if (sheetRoot && styleSheet) sheetRoot.adoptedStyleSheets = sheetRoot.adoptedStyleSheets.filter(s => s !== styleSheet); sheetRoot = null; }

    // Preview (#1997 step 7): the surface is interactive and the lazy bindings runner (js/bindings.js) listens on the freshly built elements. The document is never touched:
    // every repaint rebuilds the elements from the model, so whatever the runner set (collapsed, open ...) is gone when Preview is left or the page is edited.
    let stopRunner = null, runnerToken = 0, runnerReady = Promise.resolve();
    function startPreview() {
        stopRunner?.(); stopRunner = null;
        const token = ++runnerToken;
        canvas.interactive = state.preview;
        if (!state.preview) return;
        const list = [];
        M.walk(current(), n => { if (n.on) list.push({ id: n.name ?? n.id, on: n.on }); });
        runnerReady = import('../../js/bindings.js').then(({ runBindings }) => {
            if (token !== runnerToken || !state.preview) return;
            stopRunner = runBindings(canvas, list, { toast: (message, tone) => say(`Preview toast (${tone}): ${message}`), navigate: url => say(`Preview: would go to ${url}`), commands: {} });
        }).catch(error => log.error('the bindings runner could not be loaded', error));
    }
    function setPreview(on) {
        if (state.preview === on) return;
        state.preview = on;
        previewBtn.pressed = on;
        state.hover = null;
        paintCanvas(); updateControls();
        say(on ? 'Preview on: the page runs its bindings; editing the page still works' : 'Preview off: back to design');
        emit('preview', { on });
    }
    const canvasSortable = () => canvas.querySelector(':scope > [data-lb-canvas]');

    function paintSelection(scroll) {
        if (state.selected && !M.findNode(current(), state.selected)) state.selected = null;
        const el = state.selected ? elements.get(state.selected) : null;
        canvas.selected = el ?? null;
        if (el && scroll) canvas.reveal(el);
        if (state.selected && tree.value !== state.selected) tree.value = state.selected;
        if (!state.selected && tree.value) tree.value = '';
        updateControls();
    }

    // The chip follows the hovered node, falling back to the selected one (the only thing touch can reach): whichever id `pointerTarget()` resolves to.
    function pointerTarget() { return state.hover ?? state.selected; }
    function updateControls() {
        state.chip = state.preview ? null : pointerTarget();
        canvas.chipFor = (state.chip && elements.get(state.chip)) || null;
    }

    // A container's named slots are rows one level in (an empty one reads "(empty)" and is a drop target); the default slot's children sit directly under it.
    function treeItem(node) {
        const item = h(doc, 'pk-tree-item', { label: L.nodeLabel(node), value: node.id, expanded: true });
        for (const c of node.slots[''] ?? []) if (!isText(c)) item.append(treeItem(c));
        const entry = registry.entry(node.tag);
        const names = new Set([...(entry && !entry.native ? entry.slots.filter(s => !s.dynamic && s.name).map(s => s.name) : []), ...Object.keys(node.slots).filter(Boolean)]);
        for (const name of names) {
            const kids = (node.slots[name] ?? []).filter(c => !isText(c));
            const row = h(doc, 'pk-tree-item', { label: kids.length ? name : `${name} (empty)`, value: `slot:${node.id}|${name}`, expanded: true, 'data-lb-slot': name, 'data-lb-owner': node.id });
            for (const c of kids) row.append(treeItem(c));
            item.append(row);
        }
        return item;
    }
    function paintTree() {
        const hadFocus = tree.contains(doc.activeElement);
        tree.replaceChildren(...current().nodes.map(treeItem));
        if (state.selected) tree.value = state.selected;
        if (hadFocus) queueMicrotask(() => tree.querySelector(`pk-tree-item[value="${state.selected}"]`)?.focus());
    }

    function paintPalette() {
        const groups = L.paletteGroups(api, state.query);
        const acc = h(doc, 'pk-accordion', {});
        groups.forEach((g, i) => {
            const items = g.items.map(it => h(doc, 'pk-button', { 'data-tag': it.tag, size: 'mini', variant: 'ghost', block: true, title: it.summary, label: `Add ${it.title} (${it.tag})` }, it.title, ...(it.badge ? [h(doc, 'span', { class: 'lb-badge' }, it.badge)] : [])));
            acc.append(h(doc, 'pk-accordion-item', { heading: `${g.group} (${g.items.length})`, open: i === 0 || state.query !== '' }, h(doc, 'div', { class: 'lb-items' }, ...items)));
        });
        paletteList.replaceChildren(groups.length ? acc : h(doc, 'p', { class: 'muted' }, 'No element matches.'));
        loadElements(paletteList);
    }

    function paintToolbar() {
        const d = current();
        const sel = state.selected;
        const can = { undo: history.canUndo, redo: history.canRedo, duplicate: Boolean(sel), remove: Boolean(sel), wrap: Boolean(sel) };
        for (const dir of ['up', 'down', 'out', 'in']) can[dir] = Boolean(sel && L.moveTarget(d, sel, dir));
        for (const i of actionItems()) i.toggleAttribute('disabled', !['save', 'examples', 'bottom'].includes(i.dataset.action) && !can[i.dataset.action]);
    }

    // The properties form is rebuilt when the selection or the page changed from outside it; an edit made in the form leaves it alone (so typing keeps its focus).
    function paintForm() {
        const node = state.selected ? M.findNode(current(), state.selected) : null;
        paintBindings(node);
        if (!node) { form.replaceChildren(); return; }
        const entry = registry.entry(node.tag);
        const at = M.locate(current(), node.id);
        const rows = [h(doc, 'h3', {}, `Properties of <${node.tag}>`)];
        // Each control sits in a pk-field, which draws the label and the help and hands them to the control.
        const field = (label, help, control) => h(doc, 'pk-field', { label, help }, control);
        if (!entry.void) rows.push(field('Text', 'The text of this element (its child elements are kept).', h(doc, 'pk-input', { 'data-role': 'text', value: (node.slots[''] ?? []).find(isText) ?? '' })));
        const parentEntry = at.parent ? registry.entry(at.parent.tag) : null;
        if (parentEntry && !parentEntry.native) {
            const names = parentEntry.slots.filter(s => !s.dynamic).map(s => s.name);
            if (!names.includes(at.slot ?? '')) names.push(at.slot ?? '');
            if (names.length > 1) rows.push(field(`Slot in <${at.parent.tag}>`, 'Which slot of the parent this element fills.', h(doc, 'pk-select', { 'data-role': 'slot', value: at.slot ?? '' }, ...names.map(n => h(doc, 'option', { value: n }, n || '(default)')))));
        }
        // Move into: the keyboard, touch and screen-reader way of the drop (every container and slot the element may go into, or the page).
        const here = `${at.parent?.id ?? ''}|${at.slot ?? ''}`;
        const zones = L.moveZones(current(), registry, node.id).filter(z => z.value === here || canPlace(node.id, ...z.value.split('|')));
        if (zones.length > 1) rows.push(field('Move into', 'Put this element inside another one, or back on the page.', h(doc, 'pk-select', { 'data-role': 'parent', value: here }, ...zones.map(z => h(doc, 'option', { value: z.value }, z.label)))));
        for (const f of L.fieldsFor(entry, node)) {
            const meta = { 'data-attr': f.attr, 'data-type': f.type };
            const help = f.description.split('. ')[0].slice(0, 110);
            if (f.type === 'enum') {
                const fallback = f.default !== undefined && f.default !== '' ? `: ${f.default}` : '';
                rows.push(field(f.attr, help, h(doc, 'pk-select', { ...meta, value: f.value ?? '' }, h(doc, 'option', { value: '' }, `(default${fallback})`), ...f.values.map(v => h(doc, 'option', { value: v }, v)))));
            } else if (f.type === 'boolean') rows.push(h(doc, 'pk-checkbox', { ...meta, label: f.attr, description: help, checked: f.value === true }, f.attr));
            else if (f.type === 'json') rows.push(field(f.attr, help, h(doc, 'pk-textarea', { ...meta, rows: 3, value: f.value ?? '' })));
            else rows.push(field(f.attr, help, h(doc, 'pk-input', { ...meta, type: f.type === 'number' ? 'number' : 'text', value: f.value ?? '' })));
        }
        form.replaceChildren(h(doc, 'pk-stack', { gap: 'sm' }, ...rows));
        loadElements(form);
    }

    // The Bindings section (modules/layout-builder/bindings-panel.js, loaded on the first selection). Its edits are M.setBindings: one undo step each, refused with the model's own reason.
    let bindLive = null;
    const bindCtx = {
        registry,
        node: () => (state.selected ? M.findNode(current(), state.selected) : null),
        names: () => { const out = new Map(); M.walk(current(), n => { if (n.name) out.set(n.name, n.tag); }); return out; },
        apply(patch, key) {
            const id = state.selected;
            const r = attempt('Cannot set the binding', () => M.setBindings(current(), { id, ...patch }, registry));
            if (!r) return status.textContent;
            commit(r.doc, 'bindings', { key: key ? `${key}:${id}` : null, keepForm: true });
            return null;
        },
    };
    // The Styles section (modules/layout-builder/styles-panel.js): its edits are M.setStyle, one undo step each, refused with the model's reason (a raw value never gets in).
    let styleLive = null;
    const styleCtx = { ...bindCtx, apply(patch, key) {
        const id = state.selected;
        const r = attempt('Cannot set the style', () => M.setStyle(current(), { id, ...patch }, registry));
        if (!r) return status.textContent;
        commit(r.doc, 'style', { key: key ? `${key}:${id}` : null, keepForm: true });
        return null;
    } };
    function paintBindings(node) {
        bindBox.hidden = !node;
        if (!node) return;
        if (node.on) bindBox.firstElementChild.open = true;   // closed until the element has bindings (or the user opens it): the properties form stays the first thing seen
        bindLive ??= import('./bindings-panel.js').then(m => m.mountBindings(bindBody, bindCtx));
        bindLive.then(v => v.update()).catch(error => log.error('the bindings section could not be built', error));
        if (node.style) bindBox.lastElementChild.open = true;
        styleLive ??= import('./styles-panel.js').then(m => m.mountStyles(styleBody, styleCtx));
        styleLive.then(v => v.update()).catch(error => log.error('the styles section could not be built', error));
    }

    function paintInspector() {
        const node = state.selected ? M.findNode(current(), state.selected) : null;
        if (!node) { inspector.show(null); return; }
        const entry = registry.entry(node.tag);
        const meta = entry.meta ?? L.nativeMeta(node.tag, entry);
        if (inspector.tag === node.tag) inspector.setElement(elements.get(node.id));
        else inspector.show({ meta, element: elements.get(node.id) });
    }

    function paintAll({ formToo = true } = {}) {
        paintCanvas(); paintTree(); paintToolbar(); paintInspector();
        if (formToo) paintForm();
        try { code.textContent = L.bundleOf(current()).files['page.html']; } catch (error) { code.textContent = M.toHtml(current()); log.debug('the HTML tab shows the plain markup', { reason: error.message }); }
        bottomLive.forEach(v => v.then(x => x.update()));
    }

    // The bottom group (#1997 step 5): each tab's module is imported and its content built the first time the tab is shown (the dock reports a tab change, also on the phone strip).
    const BOTTOM = {
        problems: () => import('./bottom-problems.js').then(m => m.mountProblems),
        console: () => import('./bottom-log.js').then(m => m.mountConsole),
        events: () => import('./bottom-log.js').then(m => m.mountEvents),
        commands: () => import('./bottom-commands.js').then(m => m.mountCommands),
        terminal: () => import('./bottom-terminal.js').then(m => m.mountTerminal),
    };
    // A command's result (commands-logic.js): the new document is one commit (one undo step) and the selection it names; undo and redo are the toolbar's.
    function applyCommand(r) {
        if (r.history) { (r.history === 'undo' ? undo : redo)(); return; }
        if (r.doc) commit(r.doc, 'command', { select: r.select });
        else if (r.select) selectNode(r.select, { scroll: true });
    }
    // .pkscript (#1997 step 11): a script runs on the preview canvas only. begin() turns Preview on (when it is off) and waits for the runner; find() maps a name or node id to the built element
    // inside the canvas (never a selector); end() repaints the canvas from the model, so whatever the script changed is gone and the document was never touched.
    let wasPreview = false;
    const scriptHost = {
        async begin() { wasPreview = state.preview; if (!state.preview) setPreview(true); await runnerReady; },
        end() { if (wasPreview) paintCanvas(); else setPreview(false); },
        find(name) { let id = null; M.walk(current(), n => { if (id === null && (n.name === name || n.id === name)) id = n.id; }); return id ? elements.get(id) ?? null : null; },
        sleep: ms => new Promise(r => later(doc.defaultView, r, ms)), now: () => Date.now(),
    };

    function showBottom(id) {
        const node = BOTTOM[id] && !bottomLive.has(id) && dock.querySelector(`:scope > [slot="${id}"]`);
        if (!node) return;
        const ctx = { feed, problems: () => M.validateDoc(current(), registry), label: nid => { const n = M.findNode(current(), nid); return n ? L.nodeLabel(n) : nid; }, select: nid => selectNode(nid, { scroll: true }), doc: current, registry, selected: () => state.selected, log, apply: applyCommand, script: scriptHost };
        const live = BOTTOM[id]().then(mount => { const v = mount(node, ctx); loadElements(node); v.update(); node.setAttribute('data-ready', ''); return v; });
        live.catch(error => log.error(`the ${id} tab could not be built`, error));
        bottomLive.set(id, live);
    }

    // ---- editing
    function commit(next, reason, { key = null, select, keepForm = false } = {}) {
        if (next === current()) return;
        history.push(next, key);
        if (select !== undefined) state.selected = select;
        paintAll({ formToo: !keepForm });
        emit('change', { model: next, reason });
        options.onchange?.({ model: next, reason });
    }

    function selectNode(id, { scroll = false, from = '' } = {}) {
        const next = id && M.findNode(current(), id) ? id : null;
        if (next === state.selected) return;
        state.selected = next;
        paintSelection(scroll); paintToolbar(); paintForm(); paintInspector();
        const node = next && M.findNode(current(), next);
        if (node) say(`Selected ${L.nodeLabel(node)}`);
        emit('select', { id: next });
        if (from === 'canvas') canvas.part('frame').focus({ preventScroll: true });
    }

    // A page root (app frame or page construct) on a page that has content replaces the root: one undo step, and the status line says so.
    function replaceWith(tag, seed) {
        const r = attempt(`Cannot add <${tag}>`, () => L.replaceRoot(current(), seed, registry));
        if (!r) return null;
        commit(r.doc, 'insert', { select: r.id });
        say(`Replaced the page with <${tag}> (${r.removed} top-level element${r.removed === 1 ? '' : 's'} removed; Undo restores them)${L.isInteractive(registry.entry(tag)) ? '; its gestures do not run in the design surface' : ''}`);
        return r.id;
    }

    function insert(tag) {
        const entry = registry.entry(tag);
        if (!entry) { log.warn(`insert: <${tag}> is not an element the builder knows`); say(`<${tag}> is not an element the builder knows`, 'warn'); return null; }
        const seed = L.seedSpec(tag, entry.meta);
        if (L.needsReplace(current(), registry, tag)) return replaceWith(tag, seed);
        let last = null;
        for (const c of L.insertionCandidates(current(), state.selected, registry)) {
            let done = null;
            try { done = M.insertNode(current(), { parent: c.parent, slot: c.slot, index: c.index, node: seed }, registry); } catch (error) { if (!(error instanceof M.ModelError)) throw error; last = error; }
            if (done) { commit(done.doc, 'insert', { select: done.id }); say(`Added <${tag}> ${c.where}`); return done.id; }
        }
        log.warn(`insert: <${tag}> cannot go there: ${last?.message}`, { problems: last?.problems.map(p => p.message) });
        say(`<${tag}> cannot go there: ${last?.message ?? 'no place found'}`, 'warn');
        return null;
    }

    function move(direction) {
        const id = state.selected;
        const target = id && L.moveTarget(current(), id, direction);
        if (!target) { say(`Cannot move ${direction}`); return; }
        const r = attempt(`Cannot move ${direction}`, () => M.moveNode(current(), target, registry));
        if (r) { commit(r.doc, 'move', { select: id }); say(`Moved ${direction}`); }
    }

    function remove() {
        const id = state.selected;
        if (!id) return;
        const after = L.selectionAfterRemove(current(), id);
        const r = attempt('Cannot delete', () => M.removeNode(current(), { id }));
        if (r) { commit(r.doc, 'remove', { select: after }); say('Deleted'); }
    }
    function duplicate() {
        if (!state.selected) return;
        const r = attempt('Cannot duplicate', () => M.duplicateNode(current(), { id: state.selected }));
        if (r) { commit(r.doc, 'duplicate', { select: r.id }); say('Duplicated'); }
    }
    function wrap() {
        if (!state.selected) return;
        const r = attempt('Cannot wrap', () => M.wrapNode(current(), { id: state.selected, wrapper: 'pk-stack' }, registry));
        if (r) { commit(r.doc, 'wrap', { select: r.id }); say('Wrapped in a stack'); }
    }
    function undo() { if (history.canUndo) { history.undo(); state.selected = state.selected && M.findNode(current(), state.selected) ? state.selected : null; paintAll(); emitHistory('undo'); say('Undone'); } }
    function redo() { if (history.canRedo) { history.redo(); paintAll(); emitHistory('redo'); say('Redone'); } }
    function emitHistory(reason) { emit('change', { model: current(), reason }); options.onchange?.({ model: current(), reason }); }

    // The bundle is built by the pure L.bundleOf; each file is a Blob behind an anchor with the download attribute (a blob: address, same-origin; no data: navigation, no inline script).
    // Three files rather than a zip: a zip would need a writer in this package, and a page with no styles or bindings is just one file.
    function download() {
        const made = attempt('Cannot export', () => L.bundleOf(current()));
        if (!made) return null;
        const { files } = made;
        const view = doc.defaultView;
        for (const [name, text] of Object.entries(files)) {
            const a = doc.createElement('a');
            a.href = view.URL.createObjectURL(new view.Blob([text], { type: name.endsWith('.json') ? 'application/json' : name.endsWith('.css') ? 'text/css' : name.endsWith('.js') ? 'text/javascript' : 'text/html' }));
            a.download = name;
            a.click();
            view.URL.revokeObjectURL(a.href);
        }
        say(`Downloaded ${Object.keys(files).join(', ')}`);
        return files;
    }

    async function save() {
        try { await options.onsave({ model: current(), html: M.toHtml(current()) }); say('Saved'); }
        catch (error) { log.error('onsave failed: the page was not saved', error); say('The page was not saved. See the log for the reason.', 'warn'); }
    }

    // ---- events
    const on = (el, type, fn, opts) => { cleanups.push(listen(el, type, fn, opts)); };

    // ---- the properties form
    function onControl(e) {
        const ctl = e.target.closest?.('[data-attr], [data-role]');
        const id = state.selected;
        if (!ctl || !id || !form.contains(ctl)) return;
        const node = M.findNode(current(), id);
        if (!node) return;
        const role = ctl.getAttribute('data-role');
        const raw = ctl.localName === 'pk-checkbox' ? ctl.checked : ctl.value;
        state.internal = true;
        try {
            if (role === 'text') {
                if (M.normalizeText(raw) === ((node.slots[''] ?? []).find(isText) ?? '')) return;
                const r = attempt('Cannot set the text', () => M.setText(current(), { id, text: raw }));
                if (r) commit(r.doc, 'text', { key: `text:${id}`, keepForm: true });
            } else if (role === 'parent') {
                const [parent, slot] = String(raw).split('|'), at = M.locate(current(), id);
                if (raw === `${at.parent?.id ?? ''}|${at.slot ?? ''}`) return;
                const r = attempt('Cannot move', () => M.moveNode(current(), { id, parent: parent || null, slot, index: undefined }, registry));
                if (r) { commit(r.doc, 'move', { select: id }); say(parent ? `Moved inside <${M.findNode(current(), parent)?.tag}>` : 'Moved to the page'); }
            } else if (role === 'slot') {
                if (raw === (M.locate(current(), id).slot ?? '')) return;
                const r = attempt('Cannot change the slot', () => M.setSlot(current(), { id, slot: raw }, registry));
                if (r) commit(r.doc, 'slot', { select: id });
            } else {
                const attr = ctl.getAttribute('data-attr');
                const value = L.propFromControl(ctl.getAttribute('data-type'), raw);
                if ((node.props[attr] ?? undefined) === value) return;
                const r = attempt(`Cannot set ${attr}`, () => M.setProp(current(), { id, name: attr, value }, registry));
                if (r) { ctl.removeAttribute('invalid'); ctl.removeAttribute('title'); commit(r.doc, 'prop', { key: `prop:${id}:${attr}`, keepForm: true }); }
                else { ctl.setAttribute('invalid', ''); ctl.setAttribute('title', status.textContent); }
            }
        } finally { state.internal = false; }
    }
    for (const type of EDIT_EVENTS) on(form, type, onControl);

    // The page is inert, so a click lands on the canvas: the node is the deepest element under the pointer (the surface's nodeAt).
    const hit = (x, y) => canvas.nodeAt(x, y)?.closest('[data-lb-id]')?.getAttribute('data-lb-id') ?? null;
    on(canvas, 'click', e => { if (!state.preview && !e.target.closest?.('[slot=chip]')) selectNode(hit(e.clientX, e.clientY), { from: 'canvas' }); });
    // Hover tracking for the chip: moving over the chip itself (not over the underlying element) leaves the target alone, so the buttons don't vanish on the way to them.
    on(canvas, 'pointermove', e => {
        if (state.preview || e.target.closest?.('[slot=chip]') || canvas.dragging) return;
        const id = hit(e.clientX, e.clientY);
        if (id !== state.hover) { state.hover = id; updateControls(); }
    });
    on(canvas, 'pointerleave', () => { if (state.hover) { state.hover = null; updateControls(); } });
    on(canvas, 'click', e => {
        const b = e.target.closest?.('pk-button[data-node-action]');
        const id = state.chip;
        if (!b || !id) return;
        const action = b.getAttribute('data-node-action');
        if (action === 'edit') { selectNode(id, { scroll: true }); queueMicrotask(() => props.querySelector('input, select, textarea, pk-input, pk-select, pk-switch, pk-textarea')?.focus()); }
        else if (action === 'trash') { selectNode(id); remove(); }
    });
    // A menu choice runs the same function as its keyboard shortcut (the keydown handler below).
    // Examples > Load example (#2328): the picker and its catalog are imported on first use.
    const registryUrl = typeof options.registry === 'string' ? options.registry : runtimeUrl(DEFAULT_API, import.meta.url);
    const openExamples = () => import('./examples.js').then(m => m.openExamples({ doc, root, registryUrl, check: markup => M.fromHtml(markup, { registry }).doc?.nodes.length ?? 0, load: markup => loadHtml(markup, true), say })).catch(error => { log.error('the examples picker could not be opened', error); say('The examples could not be opened (see the Console tab).', 'warn'); });
    // Hide or show the bottom panel: its three tabs are closed or reopened together (the dock's own Panels menu still reopens them one by one).
    let bottomHidden = false, arranged = null;   // arranged: the layout before hiding, so the tabs return to the bottom group (a reopened panel alone has no memory of its group)
    function toggleBottom() {
        bottomHidden = !bottomHidden;
        if (bottomHidden) arranged = dock.getLayout();
        for (const id of Object.keys(BOTTOM)) dock[bottomHidden ? 'closePanel' : 'openPanel'](id);
        if (!bottomHidden && arranged) dock.setLayout(arranged);
        root.querySelector('pk-menu-item[data-action=bottom]').textContent = bottomHidden ? 'Show bottom panel' : 'Hide bottom panel';
        say(bottomHidden ? 'Bottom panel hidden' : 'Bottom panel shown');
    }
    const run = action => ({ undo, redo, duplicate, wrap, remove, save, examples: openExamples, bottom: toggleBottom, up: () => move('up'), down: () => move('down'), out: () => move('out'), in: () => move('in') })[action]?.();
    for (const m of [...menus, canvasMenu]) on(m, 'pk-select', e => { if (e.target.localName === 'pk-menu-item' && !e.target.disabled) run(e.target.dataset.action); });
    // A right click on the canvas selects the element under the pointer first, so its menu acts on that element (Shift+F10 acts on the selection).
    on(canvas, 'contextmenu', e => selectNode(hit(e.clientX, e.clientY)));
    let paletteTag = null;
    on(paletteMenu, 'pk-open', e => { paletteTag = e.detail?.target?.closest?.('pk-button[data-tag]')?.getAttribute('data-tag') ?? null; paletteMenu.querySelector('pk-menu-item').toggleAttribute('disabled', !paletteTag); });
    on(paletteMenu, 'pk-select', e => { if (e.target.localName === 'pk-menu-item' && paletteTag) insert(paletteTag); });
    on(paletteList, 'click', e => { const b = e.target.closest?.('pk-button[data-tag]'); if (b) insert(b.getAttribute('data-tag')); });

    // ---- drag-and-drop (nesting): the top-level page order is a pk-sortable; a palette button and the Move chip drag with the zone under the pointer
    // (js/layout-builder-logic.js dropZone: the innermost container, in the slot the pointer is in, any depth; Alt takes the zone one level out). The insertion mark is
    // the builder's own overlay line, not a wrapper around the page's nodes, so the elements' ::slotted() stylesheets stay intact.
    function clearDropTarget() { state.dropTarget = null; canvas.dropTarget = null; state.zone = null; dropLine.hidden = true; }
    function setDropTarget(id) {
        if (id === state.dropTarget) return;
        state.dropTarget = id;
        canvas.dropTarget = (id && elements.get(id)) || null;
    }
    function zoneAt(x, y, skip, up) {
        const d = current(), z = L.dropZone(d, registry, hit(x, y), { skip, up });
        const list = z.parent ? M.findNode(d, z.parent).slots[z.slot] ?? [] : d.nodes;
        const rectOf = id => { const r = elements.get(id)?.getBoundingClientRect(); return r && r.width + r.height > 0 ? r : null; };
        return { ...z, list, rectOf, index: L.dropIndex(list, rectOf, x, y, skip) };
    }
    // The mark: a line before the child the drop lands in front of, after the last one, or across an empty container.
    function drawZone(z, skip, ok) {
        const kept = z.list.filter(c => isText(c) || c.id !== skip), rects = kept.map(c => (isText(c) ? null : z.rectOf(c.id)));
        const known = rects.filter(Boolean), row = known.length > 1 && known.every(r => Math.abs(r.top - known[0].top) < 2);
        const next = rects[z.index] ?? null, prev = rects.slice(0, z.index).reverse().find(Boolean) ?? null, box = elements.get(z.parent)?.getBoundingClientRect();
        let at = null;
        if (next) at = row ? { left: next.left - 2, top: next.top, width: 3, height: next.height } : { left: next.left, top: next.top - 2, width: next.width, height: 3 };
        else if (prev) at = row ? { left: prev.right - 1, top: prev.top, width: 3, height: prev.height } : { left: prev.left, top: prev.bottom - 1, width: prev.width, height: 3 };
        else if (box) at = { left: box.left + 4, top: box.top + box.height / 2 - 1, width: Math.max(box.width - 8, 8), height: 3 };
        if (!at) { dropLine.hidden = true; return; }
        const o = root.getBoundingClientRect();
        dropLine.dataset.dyn = `left:${at.left - o.left}px; top:${at.top - o.top}px; width:${at.width}px; height:${at.height}px`;
        dropLine.toggleAttribute('data-invalid', !ok);
        dropLine.hidden = false;
        applyDynamic(dropLine);
    }
    on(canvas, 'pk-reorder', e => {
        const { order, item, to, external, payload } = e.detail;
        if (external) { handleExternalInsert(payload, to); return; }
        if (order === null || !item) return;
        const target = { id: item, parent: null, slot: '', index: to };
        const r = attempt('Cannot move', () => M.moveNode(current(), target, registry));
        if (r) { commit(r.doc, 'move', { select: item }); say('Moved'); }
    });
    // A palette drop between top-level rows (pk-sortable reports where).
    function handleExternalInsert(payload, at) {
        const tag = payload?.tag;
        if (!tag) return;
        const entry = registry.entry(tag);
        if (!entry) { log.warn(`insert: <${tag}> is not an element the builder knows`); say(`<${tag}> is not an element the builder knows`, 'warn'); return; }
        if (L.needsReplace(current(), registry, tag)) { replaceWith(tag, L.seedSpec(tag, entry.meta)); return; }
        const r = attempt(`Cannot add <${tag}>`, () => M.insertNode(current(), { parent: null, slot: '', index: at, node: L.seedSpec(tag, entry.meta) }, registry));
        if (r) { commit(r.doc, 'insert', { select: r.id }); say(`Added <${tag}>`); }
    }
    // source: { tag } (a palette button: a new element) or { id } (the Move chip: a node of the page).
    function startDrag(source) {
        const sortable = canvasSortable(), win = doc.defaultView ?? window, skip = source.id ?? null;
        let dragging = false, live = false, last = '';
        const place = z => ({ parent: z.parent, slot: z.slot, index: z.index });
        const run = z => (skip ? M.moveNode(current(), { id: skip, ...place(z) }, registry) : M.insertNode(current(), { ...place(z), node: L.seedSpec(source.tag, registry.entry(source.tag)?.meta) }, registry));
        // null when the drop is valid, else the model's reason.
        const refusal = z => { try { run(z); return null; } catch (error) { if (error instanceof M.ModelError) return error.message; throw error; } };
        // The page's own pk-sortable draws the top-level insertion for a palette element (its external-drop API); inside a container this overlay does.
        const sortableOn = yes => {
            if (!sortable || yes === live || !source.tag) return;
            live = yes;
            if (yes) sortable.beginExternalDrag({ tag: source.tag }); else sortable.endExternalDrag(false);
        };
        const over = ev => {
            dragging = true;
            canvas.dragging = true;
            // The listeners are on the window (a drag started outside the canvas is tracked past its bounds): geometry decides whether the pointer is over the canvas.
            const r = canvas.getBoundingClientRect();
            if (!(ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom)) { clearDropTarget(); return; }
            const z = zoneAt(ev.clientX, ev.clientY, skip, ev.altKey);
            state.zone = z;
            if (z.parent === null && source.tag) { setDropTarget(null); dropLine.hidden = true; sortableOn(true); sortable?.externalDragOver(ev.clientX, ev.clientY); return; }
            sortableOn(false);
            setDropTarget(z.parent);
            const why = refusal(z), ok = !why;
            drawZone(z, skip, ok);
            const key = `${z.parent}|${z.slot}|${z.index}|${ok}`;
            if (key !== last) { last = key; say(`${ok ? 'Drop' : 'Cannot drop'} ${z.parent ? `inside <${M.findNode(current(), z.parent)?.tag}>${z.slot ? ` (${z.slot})` : ''}` : 'on the page'}${why ? `: ${why}` : ''}`, ok ? 'info' : 'warn'); }
        };
        const end = (ev, cancelled) => {
            win.removeEventListener('pointermove', over);
            win.removeEventListener('pointerup', up);
            win.removeEventListener('pointercancel', cancel);
            const z = state.zone;
            canvas.dragging = false;
            if (dragging && !cancelled && live && !z?.parent) { sortable.endExternalDrag(true); clearDropTarget(); return; }
            sortableOn(false);
            clearDropTarget();
            if (!dragging || cancelled || !z) return;
            const r = attempt(skip ? 'Cannot move' : `Cannot add <${source.tag}>`, () => run(z));
            if (!r) return;
            commit(r.doc, skip ? 'move' : 'insert', { select: r.id });
            say(`${skip ? 'Moved' : `Added <${source.tag}>`} ${z.parent ? `inside <${M.findNode(current(), z.parent)?.tag}>${z.slot ? ` (${z.slot})` : ''}` : 'on the page'}`);
        };
        const up = ev => end(ev, false);
        const cancel = ev => end(ev, true);
        if (source.tag) sortableOn(true);
        on(win, 'pointermove', over);
        on(win, 'pointerup', up, { once: true });
        on(win, 'pointercancel', cancel, { once: true });
    }
    on(paletteList, 'pointerdown', e => {
        if (e.button > 0) return;
        const b = e.target.closest?.('pk-button[data-tag]');
        if (b) startDrag({ tag: b.getAttribute('data-tag') });
    });
    // The Move chip drags the hovered or selected node (touch-action none in the stylesheet keeps a touch drag from scrolling the page).
    on(canvas, 'pointerdown', e => {
        if (e.button > 0 || !e.target.closest?.('pk-button[data-node-action="drag"]') || !state.chip) return;
        e.preventDefault();
        startDrag({ id: state.chip });
    });
    on(search, 'input', () => { state.query = search.value ?? ''; paintPalette(); });
    on(search, 'pk-search', () => { state.query = search.value ?? ''; paintPalette(); });
    on(tree, 'pk-select', e => {
        const id = e.target.value;
        if (id.startsWith('slot:')) { tree.value = state.selected ?? ''; return; }   // a slot row is a drop target, not a selection
        if (id) selectNode(id);
    });
    // Tree drag: a node's row dragged onto a container's row (into its default slot), a slot row (into that slot) or another node (before it). It runs the same
    // M.moveNode as the canvas, so the same placement rules refuse it, with their reason on the status line.
    on(tree, 'pointerdown', e => {
        const row = e.button ? null : e.target.closest?.('pk-tree-item');
        if (row && !row.hasAttribute('data-lb-slot')) startTreeDrag(row, e);
    });
    function startTreeDrag(row, down) {
        const win = doc.defaultView ?? window, id = row.value;
        let hover = null, moved = false;
        const target = at => {
            if (at.hasAttribute('data-lb-slot')) return { id, parent: at.dataset.lbOwner, slot: at.dataset.lbSlot };
            if (at.value === id) return null;
            const node = M.findNode(current(), at.value), where = M.locate(current(), at.value);
            if (L.isContainer(registry.entry(node.tag))) return { id, parent: node.id, slot: '' };
            const own = M.locate(current(), id), same = own && own.parent?.id === where.parent?.id && (own.slot ?? '') === (where.slot ?? '');
            return { id, parent: where.parent?.id ?? null, slot: where.slot ?? '', index: same && own.index < where.index ? where.index - 1 : where.index };
        };
        const problem = t => { try { M.moveNode(current(), t, registry); return null; } catch (error) { if (error instanceof M.ModelError) return error.message; throw error; } };
        const mark = (at, bad) => {
            if (hover && hover !== at) { hover.removeAttribute('data-lb-drop'); hover.removeAttribute('data-invalid'); }
            hover = at;
            at?.toggleAttribute('data-lb-drop', true);
            at?.toggleAttribute('data-invalid', Boolean(bad));
        };
        const move = e => {
            if (!moved && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 5) return;
            moved = true;
            const at = doc.elementFromPoint(e.clientX, e.clientY)?.closest?.('pk-tree-item');
            const t = at && tree.contains(at) ? target(at) : null;
            const bad = t ? problem(t) : null;
            mark(t ? at : null, bad);
            if (bad) say(`Cannot move: ${bad}`, 'warn');
        };
        const end = e => {
            for (const off of offs) off();
            const t = hover && e.type === 'pointerup' ? target(hover) : null;
            mark(null);
            if (!moved || !t) return;
            const r = attempt('Cannot move', () => M.moveNode(current(), t, registry));
            if (r) { commit(r.doc, 'move', { select: id }); say('Moved'); }
        };
        const offs = [listen(win, 'pointermove', move), listen(win, 'pointerup', end), listen(win, 'pointercancel', end)];
    }
    on(downloadBtn, 'click', download);
    on(previewBtn, 'pk-toggle', e => setPreview(e.detail.pressed));
    on(widths, 'click', e => {
        const b = e.target.closest?.('pk-button[data-width]');
        if (!b) return;
        canvas.width = b.getAttribute('data-width');
    });

    function isEditing(e) {
        const t = e.composedPath?.()[0] ?? e.target;
        return ['input', 'textarea', 'select'].includes(t.localName) || t.isContentEditable === true;
    }
    on(root, 'keydown', e => {
        if (isEditing(e)) return;
        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
        if (mod && key === 'y') { e.preventDefault(); redo(); return; }
        if (mod && key === 's') { e.preventDefault(); if (options.onsave) save(); return; }
        const inCanvas = canvas.contains(e.target), inTree = tree.contains(e.target);
        if (!inCanvas && !inTree) return;
        if (e.altKey && MOVE_KEYS[e.key]) { e.preventDefault(); move(MOVE_KEYS[e.key]); return; }
        if (mod && key === 'd') { e.preventDefault(); duplicate(); return; }
        if (e.key === 'Delete' || e.key === 'Backspace') { if (state.selected) { e.preventDefault(); remove(); } return; }
        if (inCanvas && !e.altKey && !mod && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
            e.preventDefault();
            const next = L.nextSelection(current(), state.selected, e.key);
            if (next) selectNode(next, { scroll: true });
        } else if (inCanvas && e.key === 'Escape') selectNode(null);
    });

    // ---- the public interface
    function loadModel(input, reason, notify = true) {
        const registryDoc = M.fromJson(input, { registry });
        if (!registryDoc.doc) {
            log.error('the model could not be loaded', { problems: registryDoc.problems.slice(0, 5).map(p => `${p.code}: ${p.message}`) });
            say(`The page could not be loaded: ${registryDoc.problems[0]?.message ?? 'invalid model'}`, 'warn');
            return { ok: false, problems: registryDoc.problems };
        }
        history = M.createHistory(registryDoc.doc);
        state.selected = null;
        paintAll();
        emit('change', { model: registryDoc.doc, reason });
        if (notify) options.onchange?.({ model: registryDoc.doc, reason });
        return { ok: true, problems: registryDoc.problems };
    }

    // Markup in: sanitised by fromHtml (scripts, styles, handlers and unknown tags are refused and logged); what is kept becomes the page.
    function loadHtml(markup, notify) {
        const read = M.fromHtml(markup, { registry });
        const errors = M.errorsOf(read.problems);
        if (errors.length) log.warn(`the markup was loaded without ${errors.length} refused part(s)`, { problems: errors.slice(0, 8).map(p => `${p.code}: ${p.message}`) });
        const result = loadModel(read.doc, 'load', notify);
        if (errors.length) say(`Loaded, with ${errors.length} refused part(s): ${errors[0].message}`, 'warn');
        return { ok: result.ok, problems: read.problems };
    }

    const builder = {
        element: root,
        getModel: () => current(),
        setModel: model => loadModel(model, 'load'),
        setHtml: markup => loadHtml(markup, true),
        toHtml: opts => M.toHtml(current(), opts),
        exportBundle: () => L.bundleOf(current()).files,
        download,
        exportAs(name) {
            if (name === 'html') return M.toHtml(current());
            const fn = options.exporters?.[name];
            if (typeof fn !== 'function') { log.warn(`exportAs: no exporter named "${name}"`, { known: Object.keys(options.exporters ?? {}) }); throw new Error(`no exporter named "${name}"`); }
            return fn(current(), { walk: M.walk, flatten: M.flatten, toHtml: M.toHtml });
        },
        select: id => selectNode(id, { scroll: true }),
        selection: () => state.selected,
        preview: on => { if (on !== undefined) setPreview(Boolean(on)); return state.preview; },
        insert,
        undo, redo,
        on(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); return () => listeners.get(type)?.delete(fn); },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            for (const off of cleanups) off();
            dropStyles();
            inspector.destroy();
            listeners.clear();
            root.remove();
        },
    };

    paintPalette();
    if (options.model) loadModel(options.model, 'load', false);
    else if (typeof options.html === 'string') loadHtml(options.html, false);
    else paintAll();
    log.debug('mounted', { module: 'layout-builder', elements: api.length });
    return builder;
}

// The dev tools' Layout builder tab (#1125): a scratch instance of the module, built when its tab first opens (it reads the 120 KB elements/api.json, and the dock
// mounts every panel up front). Loading this module registers it with the dev tools (modules/devtools/devtools.js reads the list when it mounts); the dev tools never
// import this package. Nothing is persisted: a host that wants a draft kept passes its own onchange, the way site/modules/layout-builder.js does.
const PANELS = Symbol.for('plainkit.devtools.panels');
const panels = (globalThis[PANELS] ??= []);
if (!panels.some(p => p.id === 'layout-builder')) {
    panels.push({
        id: 'layout-builder',
        title: 'Layout builder',
        mount(el, { theme }) {
            let builder = null, gone = false, starting = null;
            return {
                activate() { starting ??= mountLayoutBuilder(el, { height: '100%', theme }).then(b => { if (gone) b.destroy(); else builder = b; }, err => { starting = null; log.error('the layout builder could not start', err); }); },
                destroy() { gone = true; builder?.destroy(); },
            };
        },
    });
}
