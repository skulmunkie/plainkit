// Browser cases for pk-dock (issue 432). Same contract as cases.js: [name, async (t) => void]. The width cases render in a sample frame (the same srcdoc the gallery uses),
// because media queries answer to the frame: 1200px wide for the tree, 375px for the phone strip.
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what) => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await wait(50); } throw new Error(`timed out waiting for ${what}`); };

async function frame(t, html, width, height = 420) {
    const { sampleDoc } = await import('../../site/gallery/frame.js');
    const host = t.stage('');
    const f = document.createElement('iframe');
    f.title = 'sample'; f.style.width = `${width}px`; f.style.height = `${height}px`; f.style.border = '0';
    const loaded = new Promise(r => f.addEventListener('load', r, { once: true }));
    host.append(f); f.srcdoc = sampleDoc(html); await loaded;
    const win = f.contentWindow;
    await until(() => win.customElements.get('pk-splitter') && (!html.includes('<pk-dock') || (win.customElements.get('pk-dock') && win.customElements.get('pk-tabs'))), 'the dock elements to be defined in the frame');
    await t.settle(); await wait(120);
    return { doc: f.contentDocument, win };
}

const DOCK = `<pk-dock label="Editor">
  <div slot="tools" data-heading="Toolbox" data-group="left"><input id="probe" aria-label="Probe"></div>
  <div slot="assets" data-heading="Assets" data-group="left">Assets</div>
  <div slot="canvas" data-heading="Canvas">Canvas</div>
  <div slot="props" data-heading="Properties" data-group="right">Properties</div>
</pk-dock>`;
const rect = e => e.getBoundingClientRect();
const ctl = b => b.shadowRoot.querySelector('[part=control]'); // the pk-button's inner <button>: it carries aria-expanded, the label and the focus ring
const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }));

export const dockCases = [
    ['dock: three columns sit side by side and fill the dock width, the left group is tabs, and a slotted input keeps its value when the tab changes', async t => {
        const { doc } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        const groups = [...root.querySelectorAll('[part=group]')].map(g => rect(g));
        t.eq(groups.length, 3);
        t.ok(groups[0].right <= groups[1].left + 1 && groups[1].right <= groups[2].left + 1, 'the groups are in one row, in order');
        t.ok(Math.abs(groups[0].top - groups[2].top) < 1 && Math.abs(groups[0].height - groups[2].height) < 1, 'they share the row height');
        const sum = groups.reduce((s, g) => s + g.width, 0), total = rect(dock).width;
        t.ok(total - sum < 30, 'the groups and the two separators account for the dock width within the separators');
        const rem = parseFloat(getComputedStyle(doc.documentElement).fontSize);
        t.ok(Math.abs(rect(dock).height - 28 * rem) < 2, `the default height is 28rem (got ${rect(dock).height}, rem ${rem})`);
        const tabs = [...root.querySelectorAll('pk-tab')];
        t.eq(tabs.map(x => x.textContent).join(), 'Toolbox,Assets');
        const probe = doc.getElementById('probe'); probe.value = 'kept';
        tabs[1].click(); await t.settle(); await wait(60);
        t.eq(probe.value, 'kept', 'the slotted panel is never moved or re-created');
        t.ok(rect(doc.querySelector('[slot=assets]')).width > 0 && rect(probe).width === 0, 'the chosen tab shows and the other is out of layout');
    }],

    ['dock: a separator resizes by keyboard, the model follows, pk-layout-change is raised once per press with the new layout, and the inner pk-resize does not escape', async t => {
        const { doc } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        const seen = [], leaked = [];
        dock.addEventListener('pk-layout-change', e => seen.push(e.detail)); dock.addEventListener('pk-resize', e => leaked.push(e));
        const split = root.querySelector('pk-splitter'), handle = split.part('handle');
        t.eq(handle.getAttribute('role'), 'separator'); t.eq(handle.getAttribute('aria-label'), 'Resize panels');
        const first = rect(root.querySelector('[part=group]')).width;
        key(handle, 'ArrowRight'); await t.settle();
        t.eq(seen.length, 1); t.eq(seen[0].reason, 'resize');
        t.eq(seen[0].layout.root.size, 22); t.eq(dock.layout.root.size, 22, 'the layout property is the new document');
        t.ok(rect(root.querySelector('[part=group]')).width > first, 'the left group grew');
        t.eq(leaked.length, 0, 'the splitter event is stopped at the dock');
        key(handle, 'Home'); await t.settle(); t.eq(seen.at(-1).layout.root.size, 5, 'Home goes to the minimum the model allows');
    }],

    ['dock: a layout the host sets is validated and drawn without an event; right-to-left mirrors the row', async t => {
        const { doc } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        let raised = 0; dock.addEventListener('pk-layout-change', () => raised++);
        dock.layout = { version: 1, seq: 3, root: { id: 'd1', type: 'tabs', active: 'canvas', panels: ['canvas', 'nope', 'props'] } };
        await t.settle(); await wait(60);
        t.eq(raised, 0);
        t.eq(root.querySelectorAll('pk-splitter').length, 0, 'one group of the declared panels only');
        t.eq(root.querySelectorAll('pk-tab').length, 4, 'the undeclared id is dropped and the declared panels the layout lacked are added');
        dock.layout = null; await t.settle(); await wait(60);
        const ltr = rect(root.querySelector('[part=group]')).left;
        doc.documentElement.dir = 'rtl'; await t.settle(); await wait(60);
        const first = rect(root.querySelector('[part=group]'));
        t.ok(first.left > ltr + 100, 'the first group moves to the right edge in rtl');
        doc.documentElement.dir = 'ltr';
    }],

    ['dock: a single-panel header\'s collapse-toggle folds and restores its body, moves aria-expanded, and raises pk-layout-change reason collapse', async t => {
        const { doc } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), root = () => dock.shadowRoot.querySelector('[part=root]');
        const seen = []; dock.addEventListener('pk-layout-change', e => seen.push(e.detail));
        const toggle = () => [...root().querySelectorAll('[part=collapse-toggle]')].find(b => b.getAttribute('data-panel') === 'canvas');
        t.eq(ctl(toggle()).getAttribute('aria-expanded'), 'true');
        const bodyId = 'b-canvas';
        if ('ariaControlsElements' in ctl(toggle())) t.eq(ctl(toggle()).ariaControlsElements?.[0]?.id, 'b-canvas', 'the toggle controls the body it hides (aria-controls, reflected across the shadow boundary)');
        toggle().click(); await t.settle();
        t.eq(seen.length, 1); t.eq(seen[0].reason, 'collapse'); t.ok(seen[0].layout.collapsed.includes('canvas'));
        t.eq(ctl(toggle()).getAttribute('aria-expanded'), 'false');
        const body = root().querySelector(`#${bodyId}`);
        t.ok(body.hidden, 'the panel\'s body is hidden while collapsed');
        t.ok(rect(doc.querySelector('[slot=canvas]')).width === 0, 'the slotted panel content is out of layout too');
        toggle().click(); await t.settle();
        t.eq(seen.length, 2); t.eq(seen[1].reason, 'collapse'); t.ok(!seen[1].layout.collapsed.includes('canvas'));
        t.eq(ctl(toggle()).getAttribute('aria-expanded'), 'true');
        t.ok(!root().querySelector(`#${bodyId}`).hidden, 'expanding restores the body');
    }],

    ['dock: the header collapse-toggle keeps its part name, takes focus, and its focus ring sits inside the header (not clipped by the dock)', async t => {
        const { doc } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), toggle = [...dock.shadowRoot.querySelectorAll('[part=collapse-toggle]')].find(b => b.getAttribute('data-panel') === 'canvas');
        t.eq(toggle.localName, 'pk-button'); t.ok(toggle.disclosure, 'a disclosure button, so its own chevron and aria-expanded');
        toggle.focus(); await t.settle();
        t.eq(dock.shadowRoot.activeElement, toggle, 'the toggle takes focus');
        t.eq(getComputedStyle(ctl(toggle)).outlineOffset, '-2px', 'the ring is drawn inside the control');
        const h = rect(toggle.closest('[part=header]')), c = rect(ctl(toggle));
        t.ok(c.height >= h.height - 1 && c.left >= h.left - 1 && c.right <= h.right + 1, 'the control fills the header height and stays within it');
    }],

    ['dock: collapsing an edge group (right column) folds it to a narrow rail button; activating it opens the panel as a flyout that closes on Escape and returns focus', async t => {
        const { doc, win } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), root = () => dock.shadowRoot.querySelector('[part=root]');
        const chevron = () => [...root().querySelectorAll('[part=collapse-toggle]')].find(b => b.getAttribute('data-panel') === 'props');
        const before = rect([...root().querySelectorAll('[part=group]')].at(-1)).width;
        chevron().click(); await t.settle();
        const rail = () => root().querySelector('[part=rail-button]');
        t.ok(rail(), 'the collapsed right column is a rail button, not a header');
        t.ok(rect(rail().closest('[part=group]')).width < before, 'the column narrows to the rail width');
        t.eq(ctl(rail()).getAttribute('aria-expanded'), 'false');
        t.eq(ctl(rail()).getAttribute('aria-haspopup'), 'true', 'the rail button says it opens a popup');
        if ('ariaControlsElements' in ctl(rail())) t.eq(ctl(rail()).ariaControlsElements?.[0]?.getAttribute('part'), 'flyout', 'the rail button controls the flyout');
        const rc = rect(ctl(rail())), rg = rect(rail().closest('[part=group]'));
        t.ok(rc.height > 60 && rc.height >= rg.height - 2, `the rail control fills the rail's height (not clipped to a square): control ${Math.round(rc.height)}, rail ${Math.round(rg.height)}`);
        t.ok(rc.width >= rg.width - 2 && rc.width <= rg.width + 1, `the rail control spans the rail width: ${Math.round(rc.width)} of ${Math.round(rg.width)}`);
        t.ok(ctl(rail()).scrollHeight <= ctl(rail()).clientHeight + 1, 'the vertical label is not clipped');
        rail().click(); await t.settle(); await wait(60);
        const flyout = dock.shadowRoot.querySelector('[part=flyout]');
        t.ok(!flyout.hidden, 'activating the rail button opens the flyout');
        t.eq(ctl(rail()).getAttribute('aria-expanded'), 'true');
        t.ok(rect(doc.querySelector('[slot=props]')).width > 0, 'the panel content is shown inside the flyout');
        const fr = rect(flyout), rr = rect(rail());
        t.ok(fr.left >= rr.right - 1 || fr.right <= rr.left + 1, `the flyout is positioned over the content, beside the rail button (opening toward the content, so to its left for a right column), not on top of it: flyout ${Math.round(fr.left)}-${Math.round(fr.right)}, rail ${Math.round(rr.left)}-${Math.round(rr.right)}`);
        (doc.activeElement ?? doc.body).dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true })); // Escape reaches the document the way a real key does (a keydown fired at the window never does)
        await t.settle(); await wait(60);
        t.ok(flyout.hidden, 'Escape closes the flyout');
        t.eq(dock.shadowRoot.activeElement, rail(), 'focus returns to the rail button');
        rail().click(); await t.settle(); await wait(60);
        dock.shadowRoot.querySelector('[part=flyout] pk-button').focus(); doc.querySelector('#probe').focus(); // focus leaves the flyout (its focusout is what closes it); button.click() alone never focuses anything
        await t.settle(); await wait(60);
        t.ok(dock.shadowRoot.querySelector('[part=flyout]').hidden, 'moving focus elsewhere also closes the flyout');
    }],

    ['dock: on a phone the tree is one tab strip of every panel with one panel showing, no horizontal overflow, and the layout is untouched', async t => {
        const { doc } = await frame(t, DOCK, 375);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        t.eq(root.querySelectorAll('pk-splitter').length, 0, 'no separators on a phone');
        const tabs = [...root.querySelectorAll('pk-tab')];
        t.eq(tabs.map(x => x.textContent).join(), 'Toolbox,Assets,Canvas,Properties', 'reading order');
        const visible = ['tools', 'assets', 'canvas', 'props'].filter(id => rect(doc.querySelector(`[slot=${id}]`)).width > 0);
        t.eq(visible.length, 1, 'exactly one panel shows');
        t.ok(rect(dock).width <= 375 && doc.documentElement.scrollWidth <= 375, 'no horizontal overflow');
        tabs[3].click(); await t.settle(); await wait(60);
        t.ok(rect(doc.querySelector('[slot=props]')).width > 0, 'choosing a tab shows that panel');
        t.eq(dock.layout, null, 'a phone render writes no layout');
    }],

    ['dock: a group with company gets a keyboard-reachable Move button; choosing "Add as tab" from its menu moves the panel with moveTab, commits reason move, and the moved tab keeps focus', async t => {
        const { doc } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        const seen = []; dock.addEventListener('pk-layout-change', e => seen.push(e.detail));
        const leftGroup = [...root.querySelectorAll('[part=group]')][0];
        const move = leftGroup.querySelector('pk-dropdown');
        t.ok(move, 'the left group (more than one panel, more than one group total) has a Move dropdown');
        const trigger = move.querySelector('[slot=trigger]');
        t.eq(trigger.tagName.toLowerCase(), 'pk-button'); t.ok(trigger.getAttribute('label').endsWith('panel menu'));
        trigger.focus(); trigger.click(); await t.settle(); await wait(60);
        t.eq(move.open, true, 'Enter/click on the trigger opens the menu (keyboard-reachable, no drag)');
        const items = [...move.querySelectorAll('pk-menu-item')];
        const addAsTab = items.find(i => i.textContent === 'Add as tab');
        t.ok(addAsTab, 'an "Add as tab" item is offered for the other group');
        addAsTab.click(); await t.settle(); await wait(60);
        t.eq(seen.length, 1); t.eq(seen[0].reason, 'move');
        t.ok(seen[0].layout.root, 'a new layout was committed');
        const movedTab = [...root.querySelectorAll('pk-tab')].find(x => x.textContent === 'Toolbox');
        t.ok(movedTab && movedTab.getAttribute('selected') !== null, 'the moved panel is the active tab of its new group');
        const status = dock.shadowRoot.querySelector('[part=status]');
        t.ok(status && /Toolbox/.test(status.textContent), 'the move is announced in the visually hidden status region');
    }],

    ['dock: closing a panel from its panel menu removes it from the tree and shows the toolbar\'s Panels menu; reopening puts it back and hides the toolbar again, in session only', async t => {
        const { doc } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        const toolbar = dock.shadowRoot.querySelector('[part=toolbar]');
        t.eq(toolbar.hidden, true, 'nothing closed yet');
        // Find the Canvas group by its own title (a single-panel header), not by textContent: a group's panel menu also names Canvas as a Move
        // target, so a plain textContent search can match the wrong group.
        const hasCanvasTitle = g => g.querySelector('[part=title]')?.textContent === 'Canvas';
        const canvasGroup = [...root.querySelectorAll('[part=group]')].find(hasCanvasTitle);
        t.ok(canvasGroup, 'the Canvas group (a single panel, so a titled header) is found by its own title');
        const menu = canvasGroup.querySelector('pk-dropdown');
        menu.querySelector('[slot=trigger]').click(); await t.settle(); await wait(60);
        const close = [...menu.querySelectorAll('pk-menu-item')].find(i => i.textContent === 'Close');
        t.ok(close, 'the panel menu offers Close');
        close.click(); await t.settle(); await wait(60);
        t.ok(![...root.querySelectorAll('[part=group]')].some(hasCanvasTitle), 'canvas is gone from the tree');
        t.eq(toolbar.hidden, false, 'the toolbar appears with something to reopen');
        const status = dock.shadowRoot.querySelector('[part=status]');
        t.ok(status && /Canvas closed/.test(status.textContent), 'the close is announced');
        const panels = toolbar.querySelector('pk-dropdown');
        panels.querySelector('[slot=trigger]').click(); await t.settle(); await wait(60);
        const open = [...panels.querySelectorAll('pk-menu-item')].find(i => i.textContent === 'Open Canvas');
        t.ok(open, 'the toolbar\'s Panels menu offers to reopen it');
        open.click(); await t.settle(); await wait(60);
        // Reopening adds it back to the first group (this smallest version keeps no memory of its last group, see #432), so it may now be a tab
        // rather than its own titled section: look for its name either way.
        const hasCanvas = el => el.textContent === 'Canvas';
        t.ok([...root.querySelectorAll('[part=title]')].some(hasCanvas) || [...root.querySelectorAll('pk-tab')].some(hasCanvas), 'canvas is back in the tree');
        t.eq(toolbar.hidden, true, 'nothing closed any more');
        t.ok(/Canvas opened/.test(status.textContent), 'the reopen is announced too');
        t.eq(dock.layout.version, 1, 'still a plain layout document: closing/reopening keeps no separate persisted state');
    }],

    ['dock: dragging a single-panel header onto another group\'s center shows a center drop-zone highlight and, on drop, adds it as a tab (moveTab), same as the Move menu', async t => {
        const { doc, win } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        const seen = []; dock.addEventListener('pk-layout-change', e => seen.push(e.detail));
        const hasCanvasTitle = g => g.querySelector('[part=title]')?.textContent === 'Canvas';
        const canvasHeader = [...root.querySelectorAll('[part=group]')].find(hasCanvasTitle).querySelector('[part=header]');
        const propsGroup = [...root.querySelectorAll('[part=group]')].find(g => g.querySelector('[part=title]')?.textContent === 'Properties');
        const from = rect(canvasHeader), to = rect(propsGroup);
        const ptr = (type, x, y) => canvasHeader.dispatchEvent(new win.PointerEvent(type, { pointerId: 9, clientX: x, clientY: y, button: 0, bubbles: true, composed: true }));
        ptr('pointerdown', from.left + from.width / 2, from.top + from.height / 2);
        ptr('pointermove', to.left + to.width / 2, to.top + to.height / 2); // dead center of Properties: the "add as tab" zone
        await t.settle();
        t.eq(propsGroup.getAttribute('drop-zone'), 'center', 'the target group is marked with the zone the pointer is over');
        ptr('pointerup', to.left + to.width / 2, to.top + to.height / 2);
        await t.settle(); await wait(60);
        t.eq(propsGroup.getAttribute('drop-zone'), null, 'the highlight clears once the drag ends');
        t.eq(seen.length, 1); t.eq(seen[0].reason, 'move');
        const movedTab = [...root.querySelectorAll('pk-tab')].find(x => x.textContent === 'Canvas');
        t.ok(movedTab && movedTab.getAttribute('selected') !== null, 'canvas is now a tab of the Properties group, and the active one');
    }],

    ['dock: dragging a header onto another group\'s left edge shows an edge drop-zone highlight and, on drop, docks it there (dockPanel) rather than adding it as a tab, same as "Dock left of" in the Move menu', async t => {
        const { doc, win } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        const seen = []; dock.addEventListener('pk-layout-change', e => seen.push(e.detail));
        const hasCanvasTitle = g => g.querySelector('[part=title]')?.textContent === 'Canvas';
        const canvasHeader = [...root.querySelectorAll('[part=group]')].find(hasCanvasTitle).querySelector('[part=header]');
        const propsGroup = [...root.querySelectorAll('[part=group]')].find(g => g.querySelector('[part=title]')?.textContent === 'Properties');
        const from = rect(canvasHeader), to = rect(propsGroup);
        const ptr = (type, x, y) => canvasHeader.dispatchEvent(new win.PointerEvent(type, { pointerId: 10, clientX: x, clientY: y, button: 0, bubbles: true, composed: true }));
        ptr('pointerdown', from.left + from.width / 2, from.top + from.height / 2);
        ptr('pointermove', to.left + 2, to.top + to.height / 2); // the outer left edge of Properties: a dockPanel zone, not the tab center
        await t.settle();
        t.eq(propsGroup.getAttribute('drop-zone'), 'left');
        ptr('pointerup', to.left + 2, to.top + to.height / 2);
        await t.settle(); await wait(60);
        t.eq(seen.length, 1); t.eq(seen[0].reason, 'move');
        // A left-edge drop is dockPanel, not moveTab: canvas keeps its own titled header (never becomes a Properties tab), same as choosing "Dock
        // left of" from the Move menu would. (Canvas's old middle split also collapses away as it is lifted out, so the splitter count alone would
        // not tell dockPanel and moveTab apart here - checking what canvas became does.)
        t.ok([...root.querySelectorAll('[part=group]')].some(hasCanvasTitle), 'canvas still has its own titled header, not merged into a tab strip');
        t.ok(![...root.querySelectorAll('pk-tab')].some(x => x.textContent === 'Canvas'), 'canvas is not a tab of the Properties group');
        const status = dock.shadowRoot.querySelector('[part=status]');
        t.ok(status && /Canvas docked left of Properties/.test(status.textContent), 'the dock is announced');
    }],

    ['dock: a pointerdown/up with no movement in between is a plain click, not a drag: only the tab\'s own selection fires, with no extra "move" layout change', async t => {
        const { doc, win } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        const seen = []; dock.addEventListener('pk-layout-change', e => seen.push(e.detail));
        const assets = [...root.querySelectorAll('pk-tab')].find(x => x.textContent === 'Assets'), r = rect(assets);
        const ptr = (type, x, y) => assets.dispatchEvent(new win.PointerEvent(type, { pointerId: 11, clientX: x, clientY: y, button: 0, bubbles: true, composed: true }));
        ptr('pointerdown', r.left + r.width / 2, r.top + r.height / 2);
        ptr('pointerup', r.left + r.width / 2, r.top + r.height / 2); // no move at all: never becomes a drag
        assets.click(); // the browser's own click selects the tab, exactly as before this feature existed; pointerdown/up alone do not
        await t.settle(); await wait(60);
        t.eq(seen.length, 1, 'exactly the tab\'s own activate, no extra move from the click-sized pointer gesture');
        t.eq(seen[0].reason, 'activate');
        t.ok(assets.getAttribute('selected') !== null, 'the plain click still selects the tab');
    }],

    ['dock: a floating panel moves and resizes by arrow keys on its focused frame (Alt resizes, Shift takes a bigger step), is announced, and raises on focus', async t => {
        const { doc } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        const { floatPanel } = await import('../../js/dock-model.js');
        const box = rect(root), bounds = { w: box.width, h: box.height };
        let r = floatPanel(dock.$doc, { panel: 'tools', rect: { x: 40, y: 24, w: 220, h: 160 }, bounds });
        r = floatPanel(r.doc, { panel: 'props', rect: { x: 120, y: 60, w: 220, h: 160 }, bounds });
        dock.layout = r.doc; await t.settle(); await wait(60);
        const frames = [...root.querySelectorAll('[data-floater]')];
        t.eq(frames.length, 2, 'both panels float as frames inside the dock');
        const [a, b] = frames, seen = []; dock.addEventListener('pk-layout-change', e => seen.push(e.detail));
        a.focus(); await t.settle();
        const z = n => Number(getComputedStyle(n).zIndex) || 0;
        t.ok(z(a) > z(b), 'focus raised the first frame above the second');
        const before = rect(a), press = (k, o = {}) => a.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, ...o }));
        press('ArrowRight'); await t.settle();
        t.ok(Math.abs(rect(a).left - before.left - 8) < 1.5 && Math.abs(rect(a).top - before.top) < 1.5, `ArrowRight moves 8px (moved ${rect(a).left - before.left})`);
        press('ArrowDown', { shiftKey: true }); await t.settle();
        t.ok(Math.abs(rect(a).top - before.top - 32) < 1.5, 'Shift+ArrowDown moves 32px');
        const sized = rect(a);
        press('ArrowRight', { altKey: true }); await t.settle();
        t.ok(Math.abs(rect(a).width - sized.width - 8) < 1.5 && Math.abs(rect(a).left - sized.left) < 1.5, 'Alt+ArrowRight widens by 8px without moving');
        t.ok(seen.some(s => s.reason === 'move') && seen.some(s => s.reason === 'resize'), 'pk-layout-change reports move and resize');
        t.ok(/moved to|resized to/.test(dock.shadowRoot.querySelector('[part=status]').textContent), 'the change is announced');
        for (let i = 0; i < 200; i++) press('ArrowLeft', { shiftKey: true });
        await t.settle(); t.ok(rect(a).left >= box.left - 1, 'a floater cannot be moved out of the dock bounds');
    }],

    ['dock: a floating panel is dragged by its header with the pointer, stays inside the dock, and a click without movement leaves it where it was', async t => {
        const { doc, win } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        const { floatPanel } = await import('../../js/dock-model.js');
        const box = rect(root);
        dock.layout = floatPanel(dock.$doc, { panel: 'props', rect: { x: 60, y: 40, w: 240, h: 180 }, bounds: { w: box.width, h: box.height } }).doc;
        await t.settle(); await wait(60);
        const fl = root.querySelector('[data-floater]'), head = fl.querySelector('[part=header], pk-tab');
        t.ok(fl && head, 'the floater has a header to grab');
        const seen = []; dock.addEventListener('pk-layout-change', e => seen.push(e.detail));
        const ptr = (type, x, y) => head.dispatchEvent(new win.PointerEvent(type, { pointerId: 21, clientX: x, clientY: y, button: 0, bubbles: true, composed: true, cancelable: true }));
        const h = rect(head), x0 = h.left + h.width / 2, y0 = h.top + h.height / 2, start = rect(fl);
        ptr('pointerdown', x0, y0); ptr('pointerup', x0, y0); await t.settle();
        t.ok(Math.abs(rect(fl).left - start.left) < 1, 'a click-sized gesture does not move it');
        ptr('pointerdown', x0, y0); ptr('pointermove', x0 + 50, y0 + 30); ptr('pointermove', x0 + 90, y0 + 50); ptr('pointerup', x0 + 90, y0 + 50); await t.settle();
        const end = rect(fl);
        t.ok(Math.abs(end.left - start.left - 90) < 2 && Math.abs(end.top - start.top - 50) < 2, `dragged by the pointer delta (${end.left - start.left}, ${end.top - start.top})`);
        t.ok(seen.some(s => s.reason === 'floater'), 'pk-layout-change reports the floater change on release');
        ptr('pointerdown', x0 + 90, y0 + 50); ptr('pointermove', x0 + 5000, y0 + 5000); ptr('pointerup', x0 + 5000, y0 + 5000); await t.settle();
        const out = rect(fl);
        t.ok(out.right <= box.right + 1 && out.bottom <= box.bottom + 1, 'a drag far outside is clamped to the dock bounds');
    }],

    ['splitter phone: collapsible starts collapsed, expanding stacks the end pane full width under the start pane with a 44px icon-only toggle, none of it is stored, and a host collapsed attribute wins', async t => {
        const key = 'pk-test-' + Math.random().toString(36).slice(2), area = 'pk-splitter:' + key + '.state';
        const sp = a => `<pk-splitter ${a} collapsible size="40" toggle-label="Toggle the inspector"><div slot="start">A</div><div slot="end">B</div></pk-splitter>`;
        try {
            const { doc, win } = await frame(t, sp(`id="a" persist-key="${key}"`) + sp('id="b" collapsed') + sp('id="d" orientation="vertical"'), 375, 600);
            const a = doc.getElementById('a'), w = p => rect(a.part(p)), tg = a.part('toggle');
            t.ok(a.collapsed && w('end').height < 1 && w('start').width > 300, 'on a phone the end pane starts collapsed (no height) and the start pane fills');
            t.eq(tg.getAttribute('aria-expanded'), 'false');
            t.eq(win.localStorage.getItem(area), null, 'a phone default writes nothing');
            t.ok(rect(tg).width >= 43.5 && rect(tg).height >= 43.5, 'the toggle is a 44px target'); t.eq(tg.textContent.trim(), '', 'icon only'); t.ok(tg.getAttribute('aria-label'));
            const b = doc.getElementById('b'); t.ok(b.collapsed && rect(b.part('end')).height < 1, 'a host collapsed attribute is kept');
            t.ok(rect(doc.getElementById('d').part('end')).height > 10, 'a vertical (already stacked) splitter is not collapsed by the phone');
            tg.click(); await t.settle(); await wait(400);
            t.ok(!a.collapsed, 'the toggle expands'); t.ok(w('end').height > 10 && w('end').top >= w('start').bottom - 1, 'expanded: the end pane stacks below the start pane');
            t.ok(Math.abs(w('end').width - w('start').width) < 1 && w('end').width > 300, 'expanded: the end pane is full width');
            t.eq(JSON.parse(win.localStorage.getItem(area)).data.collapsed, false, 'a user change is stored');
        } finally { localStorage.removeItem(area); }
    }],

    ['splitter: a change made before the lazy persist-key store loads is kept, not overwritten by the stored state', async t => {
        const key = 'pk-test-' + Math.random().toString(36).slice(2), area = 'pk-splitter:' + key + '.state';
        localStorage.setItem(area, JSON.stringify({ v: 1, data: { size: 30, collapsed: false } }));
        try {
            const host = t.stage(`<pk-splitter collapsible persist-key="${key}"><div slot="start">A</div><div slot="end">B</div></pk-splitter>`);
            const el = host.firstElementChild; await t.load(host);
            el.part('toggle').click(); await t.settle(); await wait(400); await t.settle();
            t.ok(el.collapsed, 'the early toggle is kept'); t.eq(JSON.parse(localStorage.getItem(area)).data.collapsed, true, 'and stored');
        } finally { localStorage.removeItem(area); }
    }],
];
const DECL = `<pk-dock label="Declared">
  <div slot="palette" data-heading="Palette" data-group="left" data-open="false"><input id="probe" aria-label="Probe"></div>
  <div slot="layers" data-heading="Layers" data-group="left">Layers</div>
  <div slot="files" data-heading="Files" data-group="left">Files</div>
  <div slot="canvas" data-heading="Canvas" data-group="center">Canvas</div>
  <div slot="props" data-heading="Properties" data-group="right" data-closable="false" data-collapsible="false">Properties</div>
  <div slot="notes" data-heading="Notes" data-group="right" data-float>Notes</div>
</pk-dock>`;
const items = (dock, part) => [...dock.shadowRoot.querySelectorAll(`${part} pk-menu-item[value]`)].map(i => i.getAttribute('value'));

export const dockDeclCases = [
    ['dock: data-open=false starts closed and data-float starts floating inside the dock; Panels offers the closed one and opening it adds it back', async t => {
        const { doc } = await frame(t, DECL, 1200);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        t.ok(dock.$closed.has('palette') && !dock.$doc.collapsed.includes('palette'), 'Palette starts closed');
        t.ok(rect(doc.querySelector('[slot=palette]')).width < 1, 'a closed panel draws nothing');
        t.ok(items(dock, '[part=toolbar]').includes('open:palette'), 'the Panels menu offers it');
        const fl = root.querySelector('[data-floater]'), rr = rect(root), fr = fl && rect(fl);
        t.ok(fl && fr.left >= rr.left - 1 && fr.right <= rr.right + 1 && fr.top >= rr.top - 1 && fr.bottom <= rr.bottom + 1, 'Notes floats inside the dock bounds');
        dock.openPanel('palette'); await t.settle(); await wait(60);
        t.ok(!dock.$closed.has('palette') && !items(dock, '[part=toolbar]').includes('open:palette') && dock.shadowRoot.querySelector('pk-tab[value=palette]'), 'opening Palette adds its tab and drops it from the Panels menu');
    }],

    ['dock: data-closable=false removes Close, the centre panel has neither Close nor Float, and data-collapsible=false hides the collapse toggle', async t => {
        const { doc } = await frame(t, DECL, 1200);
        const dock = doc.querySelector('pk-dock'), menu = id => dock.shadowRoot.querySelector(`pk-button[label="${id} panel menu"]`)?.closest('pk-dropdown');
        const vals = id => [...menu(id).querySelectorAll('pk-menu-item[value]')].map(i => i.getAttribute('value'));
        t.ok(!vals('Canvas').some(v => v.startsWith('close:') || v.startsWith('float:')), 'the centre panel offers no Close and no Float');
        t.ok(!vals('Properties').some(v => v.startsWith('close:')) && vals('Properties').some(v => v.startsWith('float:')), 'Properties offers Float but no Close');
        dock.closePanel('props'); dock.closePanel('canvas'); await t.settle();
        t.ok(!dock.$closed.has('props') && !dock.$closed.has('canvas'), 'closePanel refuses both');
        t.ok(dock.shadowRoot.querySelector('[data-panel=props]')?.hidden, 'the collapse toggle of a data-collapsible=false panel is hidden');
    }],

    ['dock: resetLayout() reopens closed panels, docks floaters, restores the default arrangement and fires reset', async t => {
        const { doc } = await frame(t, DECL, 1200);
        const dock = doc.querySelector('pk-dock'), seen = []; dock.addEventListener('pk-layout-change', e => seen.push(e.detail.reason));
        dock.openPanel('palette'); dock.closePanel('notes'); await t.settle();
        dock.resetLayout(); await t.settle(); await wait(60);
        t.ok(seen.includes('reset'), 'pk-layout-change reports reset');
        t.ok(dock.$closed.has('palette') && dock.$closed.has('notes') === false, 'the declared start state returns (Palette closed, Notes open)');
        t.ok(dock.shadowRoot.querySelector('[data-floater]'), 'Notes floats again');
    }],

    ['dock: getLayout() returns the drawn layout as JSON, setLayout() applies one without an event and returns the repairs, and closePanel/openPanel take a panel out and back (#432 D2)', async t => {
        const { doc } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        let raised = 0; dock.addEventListener('pk-layout-change', () => raised++);
        const before = JSON.parse(dock.getLayout());
        t.eq(before.version, 1); t.ok(before.root && root.querySelectorAll('pk-splitter').length > 0, 'the default tree, drawn');
        const problems = dock.setLayout(JSON.stringify({ version: 1, seq: 3, root: { id: 'd1', type: 'tabs', active: 'canvas', panels: ['canvas', 'nope', 'props'] } }));
        await t.settle(); await wait(60);
        t.eq(raised, 0, 'no event, as when the layout property is set');
        t.ok(Array.isArray(problems) && problems.length >= 1, `the repairs are returned (${JSON.stringify(problems)})`);
        t.eq(root.querySelectorAll('pk-splitter').length, 0, 'one group is drawn');
        const now = JSON.parse(dock.getLayout());
        t.eq(now.root.type, 'tabs', 'getLayout reads the applied layout back');
        t.ok(!now.root.panels.includes('nope') && now.root.panels.includes('assets'), 'repaired: the unknown id dropped, the missing panels added');
        t.eq(JSON.stringify(dock.setLayout(dock.getLayout())), '[]', 'a clean layout has no repairs');
        dock.closePanel('assets'); await t.settle();
        t.ok(!JSON.parse(dock.getLayout()).root.panels.includes('assets'), 'closePanel takes it out of the layout');
        dock.openPanel('assets'); await t.settle(); await wait(60);
        t.ok(JSON.parse(dock.getLayout()).root.panels.includes('assets'), 'openPanel puts it back');
    }],

    ['dock: floatPanel, dockPanel, collapsePanel and raisePanel drive the dock from code with the menus\' reasons and refusals (#432 D2 commands)', async t => {
        const { doc } = await frame(t, DOCK, 1200);
        const dock = doc.querySelector('pk-dock'), seen = [];
        dock.addEventListener('pk-layout-change', e => seen.push(e.detail.reason));
        const L = () => JSON.parse(dock.getLayout());
        const groupOf = id => { let g = null; const walk = n => { if (!n) return; if (n.type === 'split') { walk(n.a); walk(n.b); } else if (n.panels.includes(id)) g = n; }; walk(L().root); return g; };
        const zOf = id => L().floating.find(f => f.group.panels.includes(id))?.z;
        dock.collapsePanel('props'); await t.settle(); await wait(60);
        t.ok(L().collapsed.includes('props'), 'props (alone in its group) collapses'); t.eq(seen.at(-1), 'collapse');
        dock.collapsePanel('tools'); await t.settle();
        t.ok(!L().collapsed.includes('tools'), 'a panel in a tab group does not');
        dock.dockPanel('assets', { target: groupOf('canvas').id, zone: 'center' }); await t.settle(); await wait(60);
        t.eq(groupOf('assets')?.id, groupOf('canvas')?.id, 'assets joins the canvas group as a tab'); t.eq(seen.at(-1), 'move');
        dock.floatPanel('assets', { x: 40, y: 40, w: 300, h: 200 }); await t.settle(); await wait(60);
        const f = L().floating.find(x => x.group.panels.includes('assets'));
        t.ok(f && f.x === 40 && f.y === 40, `assets floats at the given rect (${JSON.stringify(f)})`); t.eq(seen.at(-1), 'float');
        dock.floatPanel('tools'); await t.settle(); await wait(60);
        t.ok(zOf('tools') > zOf('assets'), 'the newer floater is on top');
        dock.raisePanel('assets'); await t.settle();
        t.ok(zOf('assets') > zOf('tools'), 'raisePanel brings assets to the front'); t.eq(seen.at(-1), 'raise');
        const n = seen.length; dock.raisePanel('canvas'); await t.settle();
        t.eq(seen.length, n, 'raising a docked panel does nothing');
        const d2 = (await frame(t, DECL, 1200)).doc.querySelector('pk-dock');
        d2.floatPanel('canvas'); await t.settle(); await wait(60);
        t.ok(!JSON.parse(d2.getLayout()).floating.some(x => x.group.panels.includes('canvas')), 'the centre panel cannot float');
    }],

    ['dock: on a phone the strip starts on the centre panel and shows one panel with no horizontal overflow', async t => {
        const { doc } = await frame(t, DECL.replace('data-open="false"', ''), 375);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        const sel = root.querySelector('pk-tab[aria-selected="true"], pk-tab[selected]');
        t.ok(rect(doc.querySelector('[slot=canvas]')).width > 100, 'Canvas is the visible panel');
        t.ok(rect(doc.querySelector('[slot=palette]')).width < 1, 'the first-declared panel is not');
        t.ok(root.scrollWidth <= root.clientWidth + 1, 'no horizontal overflow');
        t.ok(sel === null || sel.textContent.trim() === 'Canvas', 'the selected tab is Canvas');
    }],

    ['dock: a panel built on first show (#590): an empty declared panel is filled when its tab is first active, and a panel node appended after first draw repairs the layout and keeps its slot', async t => {
        const LAZY = `<pk-dock label="Lazy">
  <div slot="files" data-heading="Files" data-group="left">Files</div>
  <div slot="editor" data-heading="Editor">Editor</div>
  <div slot="log" data-heading="Log" data-group="bottom" id="log"></div>
  <div slot="out" data-heading="Output" data-group="bottom" id="out"></div>
</pk-dock>`;
        const { doc } = await frame(t, LAZY, 1200);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        // The documented pattern: collect the active panel of every tab group from the layout, and build a panel's content the first time it is active.
        const activeIds = n => n.type === 'tabs' ? [n.active] : [...activeIds(n.a), ...activeIds(n.b)];
        const built = [], build = id => { const el = doc.querySelector('[slot="' + id + '"]'); if (el && !el.dataset.built) { el.dataset.built = '1'; el.append(doc.createTextNode(id + ' built')); built.push(id); } };
        const show = layout => activeIds(layout.root).forEach(build);
        dock.addEventListener('pk-layout-change', e => show(e.detail.layout));
        show(JSON.parse(dock.getLayout()));
        t.ok(built.includes('log') && !built.includes('out'), 'at first draw only the active tab of the bottom group is built (' + built.join(',') + ')');
        t.eq(doc.getElementById('out').childNodes.length, 0, 'the hidden panel stayed empty');
        [...root.querySelectorAll('pk-tab')].find(x => x.textContent === 'Output').click();
        await t.settle(); await wait(60);
        t.ok(built.includes('out'), 'choosing the Output tab builds it');
        t.eq(built.filter(id => id === 'out').length, 1, 'built once');
        // A panel node added after the first draw: the dock picks it up and repairs the layout, and the node keeps its slot.
        const late = doc.createElement('div'); late.slot = 'notes'; late.dataset.heading = 'Notes'; late.dataset.group = 'right'; late.textContent = 'Late';
        dock.append(late); await t.settle(); await wait(120);
        t.ok(late.slot === 'notes' && late.parentElement === dock, 'the appended node keeps its slot and its place');
        t.ok(JSON.stringify(JSON.parse(dock.getLayout()).root).includes('"notes"'), 'the layout now holds the panel');
        [...root.querySelectorAll('pk-tab')].find(x => x.textContent === 'Notes').click(); await t.settle(); await wait(60);
        t.ok(rect(late).width > 20, 'a new panel joins an existing group as a tab, and draws once its tab is chosen');
    }],

    ['dock: a six-panel bottom group at 600px hides tabs that do not fit behind a "..." menu (#2159) and the selected tab stays visible', async t => {
        // a 600px container in a wide viewport: the dock is a tree there (a 600px viewport is the phone strip, which keeps sliding)
        const SIX = `<div style="inline-size: 600px"><pk-dock label="Workbench">
  <div slot="editor" data-heading="Editor" data-group="center">Editor</div>
  ${['problems', 'output', 'debug-console', 'terminal', 'ports', 'comments'].map(id => `<div slot="${id}" data-heading="${id[0].toUpperCase() + id.slice(1)} panel" data-group="bottom">${id}</div>`).join('')}
</pk-dock></div>`;
        const { doc } = await frame(t, SIX, 1200, 520);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        const tabs = [...root.querySelectorAll('pk-tabs')].find(x => x.querySelector('pk-tab[value=terminal]'));
        const more = () => tabs.shadowRoot.querySelector('[part=more]');
        await until(() => more() && !more().hidden, 'the overflow button');
        const visible = () => [...tabs.querySelectorAll('pk-tab')].filter(x => !x.hasAttribute('data-overflow-hidden'));
        t.ok(visible().length < 6 && visible().length >= 1, `some tabs are hidden (${visible().length} of 6 visible)`);
        const mt = tabs.shadowRoot.querySelector('[part=more-trigger]');
        t.ok(rect(mt).width > 0 && rect(mt).right <= rect(tabs).right + 1, `the "..." button sits inside the strip (${JSON.stringify(rect(mt))} in ${JSON.stringify(rect(tabs))})`);
        const last = tabs.querySelector('pk-tab[value=comments]');
        t.ok(last.hasAttribute('data-overflow-hidden'), 'the last tab is hidden');
        tabs.value = 'comments'; await t.settle(); await wait(150);
        t.ok(!last.hasAttribute('data-overflow-hidden') && rect(last).width > 0, 'the selected tab is pinned visible');
    }],

    ['dock: a panel header action sits inside the header rect and a maximise action fills the dock region, restore returns it (#2159)', async t => {
        const H = `<pk-dock label="Actions">
  <div slot="editor" data-heading="Editor" data-group="center">Editor</div>
  <div slot="log" data-heading="Log" data-group="bottom">Log</div>
  <pk-button slot="log:actions" id="add" variant="ghost" size="mini" icon icon-name="plus" label="Add log"></pk-button>
</pk-dock><pk-tabs hidden></pk-tabs>`;
        const { doc } = await frame(t, H, 900, 520);
        const dock = doc.querySelector('pk-dock'), root = dock.shadowRoot.querySelector('[part=root]');
        const groupOf = id => [...root.querySelectorAll('[part=group]')].find(g => g.querySelector(`slot[name="${id}"]`));
        const log = groupOf('log'), header = log.querySelector('[part=header]');
        const add = doc.getElementById('add'), a = rect(add), h = rect(header);
        t.ok(a.width > 0 && a.left >= h.left - 1 && a.right <= h.right + 1 && a.top >= h.top - 1 && a.bottom <= h.bottom + 1, 'the action button is inside the header rect');
        const before = rect(log);
        t.ok(before.height < rect(root).height * 0.8, 'the log group is a part of the region before maximising');
        const btn = log.querySelector('[data-maximize]'); t.ok(btn, 'a maximise button is drawn');
        btn.click(); await t.settle(); await wait(250);
        const g2 = groupOf('log'), r = rect(g2), area = rect(root);
        t.ok(Math.abs(r.left - area.left) < 2 && Math.abs(r.top - area.top) < 2 && Math.abs(r.width - area.width) < 2 && Math.abs(r.height - area.height) < 2, `the panel fills the dock region (${JSON.stringify(r)} vs ${JSON.stringify(area)})`);
        g2.querySelector('[data-maximize]').click(); await t.settle(); await wait(250);
        const back = rect(groupOf('log'));
        t.ok(Math.abs(back.height - before.height) < 2 && Math.abs(back.width - before.width) < 2, 'restore returns the group to its old size');
    }],
];
