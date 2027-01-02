// Browser cases for the overlays, feedback and navigation elements. Same contract as cases.js: [name, async (t) => void].
import { mediaBelow } from '../../js/breakpoints.js';
const wait = ms => new Promise(r => setTimeout(r, ms));
const focus = (el, t) => { el.focus(); return t.settle(); };
// Waits for the entry animation of a panel to finish, so a position is read after the transition and not in the middle of it.
const arrived = async (panel, t) => { await t.settle(); await Promise.all(panel.getAnimations().map(a => a.finished.catch(() => {}))); await wait(30); };
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;

export const overlaysCases = [
    ['tooltip: focus shows it, the target gets aria-description and no node is added, Escape hides it', async t => {
        const el = await t.mount('<pk-tooltip text="Saves the draft"><button>Save</button></pk-tooltip>');
        const b = el.querySelector('button');
        b.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true })); await wait(30);
        t.ok(el.hasAttribute('shown'), 'shown on focus');
        t.eq(b.getAttribute('aria-description'), 'Saves the draft'); t.ok(!b.hasAttribute('aria-describedby') && el.children.length === 1, 'nothing is added to the light DOM');
        t.eq(el.part('tip').textContent, 'Saves the draft');
        t.ok(getComputedStyle(el.part('tip')).display !== 'none', 'visible');
        t.key(b, 'Escape'); await t.settle();
        t.ok(!el.hasAttribute('shown'), 'Escape hides it');
    }],

    ['tooltip: a hint card draws its own help button, a touch tap toggles it, and its links live in the panel', async t => {
        const el = await t.mount('<pk-tooltip help interactive heading="Wave account" text="Where this posts."><a slot="links" href="#docs">Docs</a></pk-tooltip>');
        const help = el.part('help');
        t.ok(help && help.getAttribute('aria-label') === 'Help', 'built-in button is labelled');
        help.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, composed: true })); await t.settle();
        t.ok(el.hasAttribute('shown'), 'tap opens'); t.eq(getComputedStyle(el.part('tip')).pointerEvents, 'auto');
        t.eq(el.part('heading').textContent, 'Wave account'); t.eq(el.slotted('links').length, 1);
        el.part('tip').dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, composed: true })); await t.settle();
        t.ok(el.hasAttribute('shown'), 'a tap inside the panel keeps it open');
        help.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, composed: true })); await t.settle();
        t.ok(!el.hasAttribute('shown'), 'a second tap closes it');
    }],

    ['popover: a click on the trigger opens it, Escape closes it and returns focus, confirm fires pk-confirm', async t => {
        const el = await t.mount('<pk-popover heading="Details"><button slot="trigger">Open</button>Body</pk-popover>');
        const trig = el.querySelector('button');
        trig.click(); await t.settle();
        t.ok(el.open && el.hasAttribute('open'), 'open reflected'); t.eq(trig.getAttribute('aria-expanded'), 'true');
        t.eq(getComputedStyle(el.part('panel')).position, 'fixed');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await t.settle(); t.ok(!el.open, 'Escape closes');
        const c = await t.mount('<pk-popover variant="confirm" heading="Delete?" confirm-label="Delete"><button slot="trigger">X</button></pk-popover>');
        let got = 0; c.addEventListener('pk-confirm', () => got++);
        c.querySelector('button').click(); await t.settle();
        c.part('panel').querySelector('[data-action="confirm"]').click(); await t.settle();
        t.eq(got, 1); t.ok(!c.open);
    }],

    ['badge-popover: the pill is a disclosure button, opens an anchored panel, Escape closes and returns focus, an outside press closes without moving it, data-close closes', async t => {
        const host = await t.mount('<div><pk-badge-popover variant="warn" heading="5 failing checks">5 failing<div slot="details">Price is missing</div><pk-button slot="actions" data-close>Dismiss</pk-button></pk-badge-popover><button id="pk-bp-out">Elsewhere</button></div>');
        const el = host.querySelector('pk-badge-popover'), pill = el.part('trigger'), panel = el.part('panel');
        t.eq(pill.localName, 'button'); t.eq(pill.getAttribute('aria-expanded'), 'false'); t.eq(pill.getAttribute('aria-controls'), panel.id);
        t.eq(getComputedStyle(panel).display, 'none');
        t.ok(getComputedStyle(pill).backgroundColor !== 'rgba(0, 0, 0, 0)', 'the pill is filled');
        pill.focus(); pill.click(); await t.settle();
        t.ok(el.open && el.hasAttribute('open'), 'open reflected'); t.eq(pill.getAttribute('aria-expanded'), 'true');
        t.eq(getComputedStyle(panel).position, 'fixed'); t.eq(panel.getAttribute('aria-labelledby'), el.part('title').id); t.eq(el.part('title').textContent, '5 failing checks');
        t.ok(!el.part('actions').hidden, 'actions shown when slotted');
        await arrived(panel, t);
        const a = pill.getBoundingClientRect(), b = panel.getBoundingClientRect();
        t.ok(near(b.top, a.bottom + 6, 8), `directly under the pill (${Math.round(a.bottom)}, ${Math.round(b.top)})`);
        t.key(document, 'Escape'); await t.settle();
        t.ok(!el.open, 'Escape closes'); t.eq(el.shadowRoot.activeElement, pill, 'focus returns to the pill');
        pill.click(); await t.settle(); t.ok(el.open);
        host.querySelector('pk-button').click(); await t.settle();
        t.ok(!el.open, 'a slotted data-close closes it'); t.eq(el.shadowRoot.activeElement, pill);
        pill.click(); await t.settle(); t.ok(el.open);
        let reason; el.addEventListener('pk-close', e => { reason = e.detail.reason; });
        document.getElementById('pk-bp-out').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true })); await t.settle();
        t.ok(!el.open && reason === 'outside', 'an outside press closes it');
        pill.click(); pill.click(); await t.settle(); t.ok(!el.open, 'a second press on the pill closes it');
    }],

    ['badge-popover: a cancelable pk-close vetoes closing, and no heading names the panel by label or pill text', async t => {
        const el = await t.mount('<pk-badge-popover open>Stale<div slot="details">Body</div></pk-badge-popover>');
        await t.settle(); t.eq(el.part('panel').getAttribute('aria-label'), 'Stale');
        el.addEventListener('pk-close', e => e.preventDefault());
        t.key(document, 'Escape'); await t.settle(); t.ok(el.open, 'vetoed');
        t.ok(el.part('actions').hidden, 'no actions, no row');
    }],

    ['popover: a cancelable pk-close lets the host veto closing', async t => {
        const el = await t.mount('<pk-popover open><button slot="trigger">Open</button>Body</pk-popover>');
        el.addEventListener('pk-close', e => e.preventDefault());
        el.part('panel').dispatchEvent(new Event('x'));
        el.request('outside'); await t.settle();
        t.ok(el.open, 'vetoed');
    }],

    ['dropdown hide-empty: no choosable item, no trigger; adding an item draws it, removing it hides it again; without hide-empty an empty menu keeps its trigger (#1773)', async t => {
        const host = t.stage('<pk-dropdown id="a" hide-empty><pk-button slot="trigger">More actions</pk-button><pk-menu-item type="header">Stock</pk-menu-item></pk-dropdown><pk-dropdown id="b"><pk-button slot="trigger">Plain</pk-button></pk-dropdown>'); await t.load(host); await t.settle();
        const a = host.querySelector('#a'), b = host.querySelector('#b'), w = el => el.querySelector('[slot=trigger]').getBoundingClientRect().width;
        t.eq(w(a), 0, 'a header alone is nothing to choose: no trigger');
        t.ok(w(b) > 0, 'without hide-empty the trigger stays');
        const item = document.createElement('pk-menu-item'); item.textContent = 'Receive'; a.append(item); await t.settle();
        t.ok(w(a) > 0, 'an item draws the trigger');
        item.remove(); await t.settle(); t.eq(w(a), 0, 'the last item gone hides it again');
    }],
    ['dropdown and popover: a display: contents trigger wrapper still anchors the menu next to the trigger', async t => {
        const host = await t.mount('<div><pk-dropdown><span slot="trigger" style="display: contents"><button>Actions</button></span><pk-menu-item>Edit</pk-menu-item></pk-dropdown><pk-popover><span slot="trigger" style="display: contents"><button>Info</button></span><p>Body</p></pk-popover></div>');
        for (const b of host.querySelectorAll('button')) b.style.marginTop = '200px';
        for (const el of host.children) el.open = true;
        await t.settle();
        for (const [el, name] of [[host.querySelector('pk-dropdown'), 'dropdown'], [host.querySelector('pk-popover'), 'popover']]) {
            const b = el.querySelector('button').getBoundingClientRect();
            const panel = el.part(name === 'dropdown' ? 'menu' : 'panel'); await arrived(panel, t);
            const m = panel.getBoundingClientRect();
            t.ok(b.top > 150 && near(m.top, b.bottom + 4, 8), `${name} sits next to its trigger (trigger ${Math.round(b.left)},${Math.round(b.bottom)} panel ${Math.round(m.left)},${Math.round(m.top)})`);
        }
    }],

    ['dropdown: opens, arrows and typeahead move focus, checkbox toggles and reports, Escape returns focus to the trigger', async t => {
        const el = await t.mount('<pk-dropdown><button slot="trigger">Actions</button><pk-menu-item>Edit</pk-menu-item><pk-menu-item disabled>Copy</pk-menu-item><pk-menu-item type="checkbox" checked>Archived</pk-menu-item><pk-menu-item>Delete</pk-menu-item></pk-dropdown>');
        const trig = el.querySelector('button'); const items = [...el.querySelectorAll('pk-menu-item')];
        t.key(trig, 'ArrowDown'); await t.settle();
        t.ok(el.open); t.eq(document.activeElement, items[0], 'first item focused');
        t.key(items[0], 'ArrowDown'); await t.settle(); t.eq(document.activeElement, items[2], 'disabled item skipped');
        t.key(items[2], 'd'); await t.settle(); t.eq(document.activeElement, items[3], 'typeahead');
        let seen; el.addEventListener('pk-select', e => { seen = e.detail; });
        items[2].click(); await t.settle();
        t.eq(items[2].checked, false); t.eq(seen.checked, false); t.eq(seen.value, 'Archived');
        t.ok(!el.open, 'closes after choosing');
        t.eq(items[2].internals.role, 'menuitemcheckbox');
        trig.click(); await t.settle(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await t.settle();
        t.ok(!el.open); t.eq(document.activeElement, trig, 'focus returned');
    }],

    ['menu-item: a description (attribute or slot) wraps under the label, is the accessible description and stays out of the value and typeahead', async t => {
        const el = await t.mount('<pk-dropdown open><button slot="trigger">Actions</button><pk-menu-item description="Additive; nothing is deleted, and every existing row keeps its current value so you can undo it later.">Import</pk-menu-item><pk-menu-item>Rebuild<span slot="description">Takes a minute.</span></pk-menu-item><pk-menu-item>Plain</pk-menu-item></pk-dropdown>');
        const [a, b, c] = el.querySelectorAll('pk-menu-item'); await t.settle();
        t.ok(!a.part('description').hidden && !b.part('description').hidden && c.part('description').hidden, 'only items with a description show the line');
        t.eq(a.internals.ariaDescription, a.description); t.eq(b.internals.ariaDescription, 'Takes a minute.'); t.ok(!c.internals.ariaDescription, 'no description, no aria-description');
        t.eq(a.part('description').getAttribute('aria-hidden'), 'true', 'the line is not part of the name');
        a.style.width = '14rem'; await t.settle(); const row = a.getBoundingClientRect(); const line = a.part('description').getBoundingClientRect();
        t.ok(line.height > parseFloat(getComputedStyle(a.part('description')).fontSize) * 1.5, 'a long description wraps onto more lines'); t.ok(line.right <= row.right + 0.5 && a.scrollWidth <= a.clientWidth + 1, 'and stays inside the item');
        a.focus(); t.key(a, 't'); await t.settle(); t.ok(document.activeElement !== b, 'typeahead ignores the description text');
        b.querySelector('[slot="description"]').textContent = 'Changed.'; b.focus(); t.eq(b.internals.ariaDescription, 'Changed.', 'focus refreshes the description');
        let seen; el.addEventListener('pk-select', e => { seen = e.detail; }); b.click(); await t.settle(); t.eq(seen.value, 'Rebuild', 'the value is the label alone');
    }],

    ['menu-item: a prefix icon and a badge lay out like a pk-nav-item row (fixed icon cell, pill pushed to the end)', async t => {
        const el = await t.mount('<pk-dropdown open><button slot="trigger">A</button><pk-menu-item><span slot="prefix">*</span>Inbox<span slot="badge">12</span></pk-menu-item><pk-menu-item>Plain</pk-menu-item></pk-dropdown>');
        const [a] = el.querySelectorAll('pk-menu-item'); await t.settle();
        const row = a.getBoundingClientRect(), badge = a.querySelector('[slot="badge"]'), pill = badge.getBoundingClientRect(), icon = a.querySelector('[slot="prefix"]').getBoundingClientRect();
        t.ok(pill.width > 0 && row.right - pill.right <= parseFloat(getComputedStyle(a).paddingRight) + 1, 'the badge sits at the end of the row');
        t.ok(getComputedStyle(badge).borderRadius !== '0px' && getComputedStyle(badge).backgroundColor !== 'rgba(0, 0, 0, 0)', 'and is a filled pill');
        t.ok(icon.width >= 16 && icon.right < a.part('label').getBoundingClientRect().left, 'the icon is a cell before the label');
    }],

    ['dropdown: a submenu opens with Right and closes with Left', async t => {
        const el = await t.mount('<pk-dropdown open><button slot="trigger">A</button><pk-menu-item>More<pk-menu-item slot="submenu">One</pk-menu-item><pk-menu-item slot="submenu">Two</pk-menu-item></pk-menu-item></pk-dropdown>');
        const parent = el.querySelector('pk-menu-item'); const [one, two] = parent.querySelectorAll('pk-menu-item');
        const toggles = []; parent.addEventListener('pk-submenu-toggle', e => toggles.push(e.detail.open));
        parent.focus(); t.key(parent, 'ArrowRight'); await t.settle();
        t.ok(parent.open, 'submenu open'); t.eq(document.activeElement, one); t.eq(JSON.stringify(toggles), JSON.stringify([true]), 'opening it itself raises pk-submenu-toggle');
        t.key(one, 'ArrowDown'); await t.settle(); t.eq(document.activeElement, two);
        t.key(two, 'ArrowLeft'); await t.settle(); t.ok(!parent.open); t.eq(document.activeElement, parent); t.eq(JSON.stringify(toggles), JSON.stringify([true, false]), 'closing raises it too');
        parent.open = true; parent.open = false; await t.settle(); t.eq(JSON.stringify(toggles), JSON.stringify([true, false]), 'a change the host makes raises nothing');
    }],

    ['table: the row checkboxes commit selected through pk-select; a host change raises nothing', async t => {
        const el = await t.mount('<pk-table selectable label="T"></pk-table>'); el.columns = [{ key: 'n', label: 'N' }]; el.rows = [{ id: 'a', n: 1 }, { id: 'b', n: 2 }]; await t.settle();
        const seen = []; el.addEventListener('pk-select', e => seen.push(e.detail.selected));
        el.selected = ['a']; await t.settle(); t.eq(JSON.stringify(seen), JSON.stringify([]), 'host change is silent');
        const box = el.shadowRoot.querySelector('[data-select="b"]'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); await t.settle();
        t.eq(JSON.stringify(seen), JSON.stringify([['a', 'b']])); t.eq(JSON.stringify([...el.selected]), '["a","b"]');
    }],

    ['context menu: contextmenu opens it at the pointer; choosing an item closes it', async t => {
        const el = await t.mount('<pk-context-menu><div>Area</div><pk-menu-item slot="menu">Rename</pk-menu-item></pk-context-menu>');
        let opened; el.addEventListener('pk-open', e => { opened = e.detail; });
        el.firstElementChild.dispatchEvent(new MouseEvent('contextmenu', { clientX: 40, clientY: 50, bubbles: true, composed: true, cancelable: true }));
        await t.settle();
        t.ok(el.open); t.eq(getComputedStyle(el.part('menu')).position, 'fixed');
        t.eq(opened.target, el.firstElementChild, 'pk-open names the element that was right-clicked'); t.eq(opened.context, undefined, 'no ancestor carries data-pk-context');
        el.querySelector('pk-menu-item').click(); await t.settle(); t.ok(!el.open);
    }],

    ['context menu: a long menu uses the viewport height, moves up to fit and every item is reachable (#2290)', async t => {
        const vh = document.documentElement.clientHeight;
        for (const n of [14, 60]) {
            const items = Array.from({ length: n }, (_, i) => '<pk-menu-item slot="menu">Item ' + i + '</pk-menu-item>').join('');
            const el = await t.mount('<pk-context-menu><div>Area</div>' + items + '</pk-context-menu>');
            el.showAt(40, vh - 30, true); await t.settle(); await wait(50);
            const m = el.part('menu'), r = m.getBoundingClientRect();
            t.ok(r.top >= 0 && r.bottom <= vh + 1, n + ' items: the menu stays inside the viewport (' + r.top + '..' + r.bottom + ' of ' + vh + ') style=' + m.style.cssText + ' mh=' + getComputedStyle(m).maxHeight);
            if (n === 14) t.ok(m.scrollHeight <= m.clientHeight + 1 || r.height > 384, '14 items are not cut at the old fixed height (' + r.height + ')');
            const rows = [...el.querySelectorAll('pk-menu-item')];
            rows.at(-1).focus(); await t.settle();
            m.scrollTop = m.scrollHeight; await wait(30);
            const lr = rows.at(-1).getBoundingClientRect(), mr = m.getBoundingClientRect();
            t.ok(lr.bottom <= mr.bottom + 1 && lr.top >= mr.top - 1, n + ' items: the last item is reachable');
            el.hide();
        }
    }],

    ['context menu: Shift+F10 names data-pk-context, and a synchronous slot swap from the pk-open handler is what gets focused', async t => {
        const el = await t.mount('<pk-context-menu><div data-pk-context="row-2"><button type="button">cell</button></div><pk-menu-item slot="menu">Old</pk-menu-item></pk-context-menu>');
        let opened;
        el.addEventListener('pk-open', e => {
            opened = e.detail;
            el.querySelectorAll('[slot="menu"]').forEach(n => n.remove());
            const swapped = el.ownerDocument.createElement('pk-menu-item'); swapped.slot = 'menu'; swapped.textContent = 'New'; el.append(swapped);
        });
        const button = el.querySelector('button'); button.focus();
        button.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, composed: true, cancelable: true }));
        await t.settle();
        t.ok(el.open); t.eq(opened.context, 'row-2', 'pk-open names the row via data-pk-context');
        t.eq(document.activeElement.textContent, 'New', 'the item focused is the one the pk-open handler just swapped in, not the pre-swap "Old" one');
    }],

    ['context menu: pk-list items, nested pk-tree items and a pk-card report their data-pk-context; elsewhere reports none; Shift+F10 on a focused tree item names it', async t => {
        const host = t.stage('<div><pk-context-menu id="cm"><pk-list label="L"><li data-pk-context="li-1">One</li><li data-pk-context="li-2">Two</li></pk-list><pk-tree label="T"><pk-tree-item label="Root" expanded data-pk-context="root"><pk-tree-item label="Leaf" data-pk-context="leaf"></pk-tree-item></pk-tree-item></pk-tree><pk-card data-pk-context="card-1"><p id="cbody">Card</p></pk-card><p id="plain">Plain</p><pk-menu-item slot="menu">Open</pk-menu-item></pk-context-menu></div>'); await t.load(host);
        const el = host.querySelector('#cm'); await t.settle();
        let got; el.addEventListener('pk-open', e => { got = e.detail; });
        const fire = n => { got = undefined; n.dispatchEvent(new MouseEvent('contextmenu', { clientX: 20, clientY: 20, button: 2, bubbles: true, composed: true, cancelable: true })); };
        const [i1, i2] = host.querySelectorAll('li'), leaf = host.querySelector('[data-pk-context="leaf"]');
        fire(i2); t.eq(got?.context, 'li-2', 'a list item names itself');
        fire(leaf.shadowRoot.querySelector('[part="row"]')); t.eq(got?.context, 'leaf', 'a nested tree item, right-clicked inside its own shadow row, names itself, not its parent');
        fire(host.querySelector('#cbody')); t.eq(got?.context, 'card-1', 'content inside a card names the card');
        fire(host.querySelector('#plain')); t.eq(got?.context, undefined, 'a click outside any marked node names none');
        el.open = false; await t.settle(); const a = leaf.shadowRoot.querySelector('a'); a.focus(); got = undefined;
        a.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, composed: true, cancelable: true })); await t.settle();
        t.eq(got?.context, 'leaf', 'Shift+F10 on the focused tree item names it'); t.ok(el.open);
    }],

    ['context menu: for attaches to unwrapped targets, prevents the native menu, follows added and removed targets, takes no layout space', async t => {
        const host = t.stage('<div><p id="a" class="cx">A</p><p id="b" class="cx">B</p><p id="c">C</p><pk-context-menu for=".cx"><pk-menu-item slot="menu">Rename</pk-menu-item></pk-context-menu></div>'); await t.load(host);
        const el = host.querySelector('pk-context-menu'); await t.settle();
        t.eq(getComputedStyle(el).display, 'contents', 'no layout space');
        const fire = (n, x, y) => { const ev = new MouseEvent('contextmenu', { clientX: x, clientY: y, bubbles: true, composed: true, cancelable: true }); n.dispatchEvent(ev); return ev; };
        let seen; el.addEventListener('pk-open', e => { seen = e.detail; });
        const ev = fire(host.querySelector('#a'), 40, 50); await t.settle();
        t.ok(ev.defaultPrevented && el.open, 'native menu prevented, ours open'); t.eq(seen.target.id, 'a');
        el.hide(); await t.settle(); fire(host.querySelector('#b'), 60, 70); await t.settle(); t.eq(seen.target.id, 'b', 'second target');
        el.hide(); await t.settle(); const c = fire(host.querySelector('#c'), 5, 5); await t.settle(); t.ok(!c.defaultPrevented && !el.open, 'an unmatched element keeps the native menu');
        const d = document.createElement('p'); d.className = 'cx'; d.id = 'd'; host.firstElementChild.append(d); fire(d, 9, 9); await t.settle(); t.eq(seen.target.id, 'd', 'a target added later');
        el.hide(); await t.settle(); d.remove(); const gone = fire(host.firstElementChild, 9, 9); t.ok(!gone.defaultPrevented, 'a removed target is gone');
        el.remove(); await t.settle(); const after = fire(host.querySelector('#a'), 1, 1); t.ok(!after.defaultPrevented, 'disconnect removes the listeners');
    }],

    ['context menu: Shift+F10 opens at the focused target and focuses the first item; Escape returns focus to the trigger', async t => {
        const el = await t.mount('<pk-context-menu><button type="button">cell</button><pk-menu-item slot="menu">One</pk-menu-item><pk-menu-item slot="menu">Two</pk-menu-item></pk-context-menu>');
        const b = el.querySelector('button'); b.focus();
        b.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, composed: true, cancelable: true })); await t.settle();
        t.ok(el.open); t.eq(document.activeElement, el.querySelector('pk-menu-item'), 'first item focused');
        const r = b.getBoundingClientRect(), m = el.part('menu').getBoundingClientRect(); t.ok(near(m.top, r.bottom, 2), 'opens under the focused target');
        t.key(document.activeElement, 'Escape'); await t.settle(); await wait(30);
        t.ok(!el.open); t.eq(document.activeElement, b, 'focus is back on the trigger');
    }],

    ['context menu: a pointer open does not steal focus; the touch long press swallows its click; moving cancels it', async t => {
        const host = t.stage('<div><pk-context-menu for="#tg"><pk-menu-item slot="menu">One</pk-menu-item></pk-context-menu><button id="tg" type="button">Target</button></div>'); await t.load(host);
        const el = host.querySelector('pk-context-menu'), b = host.querySelector('#tg'); await t.settle();
        b.dispatchEvent(new MouseEvent('contextmenu', { clientX: 10, clientY: 10, bubbles: true, composed: true, cancelable: true })); await t.settle();
        el.hide(); await t.settle(); t.ok(document.activeElement !== b, 'nothing was focused before, nothing is after');
        let clicks = 0; b.addEventListener('click', () => clicks++);
        const pd = (type, x) => b.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', clientX: x, clientY: 10, bubbles: true, composed: true }));
        pd('pointerdown', 10); await wait(560); t.ok(el.open, 'long press opens'); pd('pointerup', 10); b.click(); t.eq(clicks, 0, 'the follow-up click is swallowed');
        el.hide(); await t.settle(); b.click(); t.eq(clicks, 1, 'later clicks work again');
        pd('pointerdown', 10); pd('pointermove', 40); await wait(560); t.ok(!el.open, 'moving beyond the threshold cancels the press');
    }],

    ['context menu: a keyboard open anchors under the focused control inside a shadow root (table sort button, tree leaf) as under a light-DOM button, LTR and RTL', async t => {
        const stage = document.getElementById('stage'), was = stage.style.left; stage.style.left = '0'; // the stage sits at left -10000px and a menu is kept inside the viewport
        try {
        const rows = '[{"id":1,"sku":"AC-001","stock":12}]', cols = '[{"key":"sku","label":"SKU","sortable":true},{"key":"stock","label":"Stock","sortable":true}]';
        const probes = {
            plain: ['<button type="button" id="p">Plain</button>', h => h.querySelector('#p')],
            table: ['<pk-table label="P" columns=\'' + cols + '\' rows=\'' + rows + '\'></pk-table>', h => h.querySelector('pk-table').shadowRoot.querySelector('thead th[data-key="stock"] button')],
            tree: ['<pk-tree label="Nav"><pk-tree-item label="Leaf" href="#/a"></pk-tree-item></pk-tree>', h => { const i = h.querySelector('pk-tree-item'); return i.shadowRoot.querySelector('a, button, [tabindex]') ?? i; }],
        };
        for (const dir of ['ltr', 'rtl']) for (const [name, [markup, find]] of Object.entries(probes)) {
            const host = await t.mount('<div dir="' + dir + '"><pk-context-menu>' + markup + '<pk-menu-item slot="menu">One</pk-menu-item></pk-context-menu></div>');
            const el = host.querySelector('pk-context-menu'); await t.settle(); await wait(50);
            const ctl = find(host); ctl.focus();
            ctl.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, composed: true, cancelable: true }));
            ctl.dispatchEvent(new MouseEvent('contextmenu', { button: 0, clientX: 3, clientY: 3, bubbles: true, composed: true, cancelable: true })); // the browser's own contextmenu after the Menu key
            await t.settle(); await wait(30);
            const c = ctl.getBoundingClientRect(), m = el.part('menu').getBoundingClientRect(), tag = dir + ' ' + name + ': ';
            t.ok(el.open, tag + 'opened');
            t.ok(m.top >= c.bottom - 3 && m.top <= c.bottom + 6, tag + 'the menu top (' + Math.round(m.top) + ') is at the control bottom (' + Math.round(c.bottom) + ')');
            const clamped = m.right >= innerWidth - 10 || m.left <= 10; // viewport clamping keeps an 8px margin
            t.ok(clamped || Math.abs(dir === 'rtl' ? m.right - c.right : m.left - c.left) <= 6, tag + 'inline-start matches (menu ' + Math.round(m.left) + '-' + Math.round(m.right) + ', control ' + Math.round(c.left) + '-' + Math.round(c.right) + ')');
            el.hide(); await t.settle();
        }
        } finally { stage.style.left = was; }
    }],

    ['context menu: stays inside the viewport at the bottom-right corner, in RTL too, and a submenu opens with the keyboard', async t => {
        for (const dir of ['ltr', 'rtl']) {
            const host = t.stage('<div dir="' + dir + '"><pk-context-menu for="#z"><pk-menu-item slot="menu">One</pk-menu-item><pk-menu-item slot="menu">Two</pk-menu-item><pk-menu-item slot="menu">Three</pk-menu-item></pk-context-menu><p id="z">Z</p></div>'); await t.load(host);
            const el = host.querySelector('pk-context-menu'); await t.settle();
            host.querySelector('#z').dispatchEvent(new MouseEvent('contextmenu', { clientX: innerWidth - 2, clientY: innerHeight - 2, bubbles: true, composed: true, cancelable: true })); await t.settle(); await wait(30);
            const m = el.part('menu').getBoundingClientRect();
            t.ok(m.left >= 0 && m.top >= 0 && m.right <= innerWidth + 1 && m.bottom <= innerHeight + 1, dir + ': the menu rect stays in the viewport');
            el.hide(); await t.settle();
        }
        const el = await t.mount('<pk-context-menu><p>Area</p><pk-menu-item slot="menu">More<pk-menu-item slot="submenu">Inner</pk-menu-item></pk-menu-item></pk-context-menu>');
        el.firstElementChild.dispatchEvent(new MouseEvent('contextmenu', { clientX: 30, clientY: 30, bubbles: true, composed: true, cancelable: true })); await t.settle();
        const item = el.querySelector('pk-menu-item'); item.focus(); t.key(item, 'ArrowRight'); await t.settle(); await wait(30);
        t.ok(el.open && item.open === true, 'ArrowRight opens the submenu inside the context menu'); t.key(item.querySelector('pk-menu-item'), 'ArrowLeft'); await t.settle(); t.ok(item.open === false && el.open, 'ArrowLeft closes only the submenu');
    }],

    ['select-menu: reads its options, opens, chooses with the keyboard, reports pk-change and joins the form', async t => {
        const host = t.stage('<form><pk-select-menu name="s" value="b"><option value="a">Alpha</option><option value="b">Beta</option><option value="c">Gamma</option></pk-select-menu></form>');
        await t.load(host);
        const el = host.querySelector('pk-select-menu'); await t.settle();
        t.eq(el.part('value').textContent, 'Beta'); t.eq(new FormData(host.firstElementChild).get('s'), 'b');
        const trig = el.part('trigger'); t.key(trig, 'ArrowDown'); await t.settle(); t.ok(el.open);
        let ch; el.addEventListener('pk-change', e => { ch = e.detail; });
        t.key(trig, 'ArrowDown'); t.key(trig, 'Enter'); await t.settle();
        t.eq(el.value, 'c'); t.eq(ch.value, 'c'); t.eq(ch.previous, 'b'); t.ok(!el.open);
        t.eq(new FormData(host.firstElementChild).get('s'), 'c');
    }],

    ['drawer: open reflects to a native modal dialog; Escape asks first and can be vetoed; a backdrop click closes unless persistent', async t => {
        const el = await t.mount('<pk-drawer heading="Filters">Body</pk-drawer>');
        const dlg = el.part('panel');
        el.open = true; await t.settle(); t.ok(dlg.open, 'dialog open');
        t.eq(getComputedStyle(dlg).position, 'fixed');
        let veto = true; el.addEventListener('pk-close', e => { if (veto) e.preventDefault(); });
        dlg.dispatchEvent(new Event('cancel', { cancelable: true })); await t.settle(); t.ok(el.open, 'vetoed');
        veto = false; dlg.click(); await t.settle(); t.ok(!el.open && !dlg.open, 'backdrop click closes');
        el.persistent = true; el.open = true; await t.settle(); dlg.click(); await t.settle(); t.ok(el.open, 'persistent ignores the backdrop');
        el.remove(); t.ok(!dlg.open, 'closed on disconnect');
    }],

    ['drawer: docked is non-modal, sits inside its positioned ancestor, and Escape still asks before closing', async t => {
        const host = t.stage('<div><div data-rel><pk-drawer docked heading="Inspector">Body</pk-drawer></div><button id="outside">outside</button></div>');
        host.querySelector('[data-rel]').setAttribute('data-x', '1');
        const rel = host.querySelector('[data-rel]'); rel.style.position = 'relative'; rel.style.height = '200px'; rel.style.width = '400px';
        await t.load(host);
        const el = host.querySelector('pk-drawer'); el.open = true; await t.settle();
        const dlg = el.part('panel');
        t.ok(dlg.open && !dlg.matches(':modal'), 'open but not modal');
        const box = dlg.getBoundingClientRect(); const rbox = rel.getBoundingClientRect();
        t.ok(box.right <= rbox.right + 1 && box.top >= rbox.top - 1 && box.height <= rbox.height + 1, 'contained by the positioned ancestor');
        let asked = 0; el.addEventListener('pk-close', () => { asked++; });
        dlg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true })); await t.settle();
        t.eq(asked, 1); t.ok(!el.open, 'closed after the request');
    }],

    ['drawer: sides, the wide flag and the actions slot are part of the API', async t => {
        const el = await t.mount('<pk-drawer side="left" wide heading="H"><button slot="actions">Save</button>x</pk-drawer>');
        t.eq(el.side, 'left'); t.ok(el.wide); t.eq(el.slotted('actions').length, 1);
    }],

    ['drawer and dialog: close-label names the close button, "Close" by default (#1809)', async t => {
        const box = await t.mount('<div><pk-drawer heading="Warenkorb" close-label="Schliessen">x</pk-drawer><pk-dialog heading="Hallo" close-label="Schliessen">y</pk-dialog><pk-drawer heading="Cart">z</pk-drawer></div>'); await t.settle();
        const [d, g, plain] = box.querySelectorAll('pk-drawer,pk-dialog');
        t.eq(d.part('close').getAttribute('aria-label'), 'Schliessen', 'the drawer close button takes close-label');
        t.eq(g.part('close').getAttribute('aria-label'), 'Schliessen', 'the dialog close button takes close-label');
        t.eq(plain.part('close').getAttribute('aria-label'), 'Close', 'the default stays Close');
        d.closeLabel = 'Fermer'; await t.settle(); t.eq(d.part('close').getAttribute('aria-label'), 'Fermer', 'it follows a change');
    }],

    ['drawer and dialog: opening one adds no banner or contentinfo landmark (#1815)', async t => {
        const box = await t.mount('<div><pk-drawer heading="Cart" open><button slot="footer">Pay</button>x</pk-drawer><pk-dialog heading="Hello" open><button slot="footer">OK</button>y</pk-dialog></div>');
        await t.settle();
        for (const el of box.querySelectorAll('pk-drawer,pk-dialog')) {
            const root = el.shadowRoot;
            t.eq(root.querySelector('[part=header]').tagName, 'DIV', el.localName + ' header is a plain div');
            t.eq(root.querySelector('[part=footer]').tagName, 'DIV', el.localName + ' footer is a plain div');
            t.eq(root.querySelectorAll('header, footer').length, 0, el.localName + ' has no header or footer element in its shadow tree');
        }
    }],

    ['dialog: once open (after its entry animation) it is centred in the viewport, full screen on a phone, and never taller than the viewport', async t => {
        const el = await t.mount('<pk-dialog heading="Where am I?" size="sm">Text</pk-dialog>');
        const dlg = el.part('dialog'); el.open = true; await arrived(dlg, t);
        const r = dlg.getBoundingClientRect(); const vw = document.documentElement.clientWidth; const vh = window.innerHeight;
        t.ok(getComputedStyle(dlg).transform === 'none' || /^matrix\(1, 0, 0, 1, 0, 0\)$/.test(getComputedStyle(dlg).transform), 'the entry transform is gone');
        if (mediaBelow('phone').matches) {
            t.ok(near(r.left, 0) && near(r.top, 0) && near(r.width, vw) && near(r.height, vh), `full screen on a phone (${r.left},${r.top} ${r.width}x${r.height} in ${vw}x${vh})`);
        } else {
            t.ok(near(r.left + r.width / 2, vw / 2), `centred horizontally (${r.left + r.width / 2} vs ${vw / 2})`);
            t.ok(near(r.top + r.height / 2, vh / 2), `centred vertically (${r.top + r.height / 2} vs ${vh / 2})`);
            t.ok(r.width <= 26 * 16 + 1 && r.height <= vh, 'size sm stays within 26rem and the viewport');
        }
        el.open = false; await t.settle();
    }],

    ['drawer: once open (after its slide) it is flush with its edge and spans the viewport: right, left and bottom', async t => {
        const vw = document.documentElement.clientWidth; const vh = window.innerHeight;
        for (const side of ['right', 'left', 'bottom']) {
            const el = await t.mount(`<pk-drawer side="${side}" heading="Edge">Body</pk-drawer>`);
            const panel = el.part('panel'); el.open = true; await arrived(panel, t);
            const r = panel.getBoundingClientRect();
            t.ok(getComputedStyle(panel).transform === 'none' || /^matrix\(1, 0, 0, 1, 0, 0\)$/.test(getComputedStyle(panel).transform), `${side}: the slide transform is gone`);
            if (side === 'right') t.ok(near(r.right, vw) && near(r.top, 0) && near(r.height, vh), `right drawer at the right edge, full height (${r.right} of ${vw}, ${r.top}, ${r.height} of ${vh})`);
            if (side === 'left') t.ok(near(r.left, 0) && near(r.top, 0) && near(r.height, vh), `left drawer at the left edge, full height (${r.left}, ${r.top}, ${r.height} of ${vh})`);
            if (side === 'bottom') t.ok(near(r.bottom, vh) && near(r.left, 0) && near(r.width, vw), `bottom drawer at the bottom edge, full width (${r.bottom} of ${vh}, ${r.left}, ${r.width} of ${vw})`);
            if (side !== 'bottom') t.ok(r.width <= Math.min(24 * 16, vw * 0.9) + 1, `${side}: width is min(24rem, 90vw) at most (${r.width})`);
            el.open = false; await t.settle();
        }
    }],

    ['dialog: the backdrop never closes it; Escape and the close button do; confirm resolves a promise', async t => {
        const el = await t.mount('<pk-dialog heading="Sure?" size="sm">Text</pk-dialog>');
        const dlg = el.part('dialog');
        el.open = true; await t.settle(); t.ok(dlg.open);
        dlg.click(); await t.settle(); t.ok(el.open, 'backdrop click does nothing');
        el.part('close').click(); await t.settle(); t.ok(!el.open, 'close button closes');
        const cls = customElements.get('pk-dialog');
        const p = cls.confirm({ heading: 'Delete?', message: 'Gone.', danger: true });
        await wait(30);
        const d = document.body.querySelector(':scope > pk-dialog:last-of-type');
        t.ok(d.open && d.part('dialog').open, 'built and opened');
        d.querySelector('[data-result="ok"]').click();
        t.eq(await p, true); t.ok(!d.isConnected, 'removed afterwards');
        const q = cls.confirm({ heading: 'x' }); await wait(30);
        document.body.querySelector(':scope > pk-dialog:last-of-type').querySelector('[data-result="cancel"]').click();
        t.eq(await q, false);
    }],

    ['drawer and dialog: open set before heading and content in the same turn does not warn "empty"; really opened empty still warns once (#1807)', async t => {
        const log = await import('../../js/log.js');
        const box = await t.mount('<div><pk-drawer heading="Warm"></pk-drawer><pk-dialog heading="Warm"></pk-dialog></div>'); await t.settle();
        const empties = () => log.getLogBuffer().filter(e => e.level === 'warn' && /no heading and no content/.test(e.message)).map(e => e.scope);
        log.clearLogBuffer();
        for (const tag of ['pk-drawer', 'pk-dialog']) {
            const el = document.createElement(tag); box.append(el);
            el.open = true; el.heading = 'Cart'; el.append('Two items'); // the order a framework batch may use
        }
        await t.settle();
        t.eq(empties().join(), '', 'heading and content set in the same turn: no warning');
        box.querySelectorAll('pk-drawer[heading="Cart"],pk-dialog[heading="Cart"]').forEach(el => { el.open = false; });
        await t.settle();
        const bare = document.createElement('pk-drawer'); box.append(bare); bare.open = true; await t.settle();
        t.eq(empties().join(), 'pk-drawer', 'a drawer opened with nothing still warns, once');
        bare.open = false; await t.settle();
    }],

    ['dialog, drawer and popover: data-open, data-toggle and data-close work from the elements alone (the openers install when one connects)', async t => {
        const box = await t.mount('<div><pk-button data-open="#pk-inv-d">Open</pk-button><pk-button data-open="#pk-inv-w">Drawer</pk-button><pk-button data-toggle="#pk-inv-p">Toggle</pk-button><pk-dialog id="pk-inv-d" heading="Hi" size="sm">Text<pk-button data-close>Cancel</pk-button></pk-dialog><pk-drawer id="pk-inv-w" heading="Side">Body</pk-drawer><pk-popover id="pk-inv-p" heading="Pop">Body</pk-popover></div>');
        const [openD, openW, toggleP] = box.querySelectorAll('pk-button');
        const dialog = box.querySelector('pk-dialog'); const drawer = box.querySelector('pk-drawer'); const pop = box.querySelector('pk-popover');
        openD.click(); await t.settle(); t.ok(dialog.open, 'data-open opens the dialog');
        dialog.querySelector('[data-close]').click(); await t.settle(); t.ok(!dialog.open, 'data-close closes it');
        openW.click(); await t.settle(); t.ok(drawer.open, 'data-open opens the drawer');
        toggleP.click(); await t.settle(); t.ok(pop.open, 'data-toggle opens the popover');
        toggleP.click(); await t.settle(); t.ok(!pop.open, 'data-toggle closes it again');
    }],

    ['data-open on a link: with the drawer defined it opens and the link does not navigate; with the target not upgraded the link navigates (#1811)', async t => {
        const before = location.href;
        const box = await t.mount('<div><a id="pk-1811-a" href="#pk-1811-cart" data-open="#pk-1811-d">Cart</a><pk-drawer id="pk-1811-d" heading="Cart">Items</pk-drawer><a id="pk-1811-b" href="#pk-1811-fallback" data-open="#pk-1811-u">Later</a><x-pk-1811-later id="pk-1811-u"></x-pk-1811-later></div>');
        const drawer = box.querySelector('pk-drawer'); await customElements.whenDefined('pk-drawer'); await t.settle();
        try {
            box.querySelector('#pk-1811-a').click(); await t.settle();
            t.ok(drawer.open, 'the drawer opened'); t.eq(location.hash, new URL(before).hash, 'the link did not navigate');
            drawer.open = false; await t.settle();
            box.querySelector('#pk-1811-b').click(); await t.settle();
            t.eq(location.hash, '#pk-1811-fallback', 'an opener whose target is not defined is a plain link');
        } finally { history.replaceState(history.state, '', before); }
    }],

    ['toast: kind sets its role, the timer dismisses it, hover pauses it', async t => {
        const el = await t.mount('<pk-toast kind="danger" heading="Failed" duration="80">Sync error.</pk-toast>');
        t.eq(el.internals.role, 'alert');
        let reason; el.addEventListener('pk-dismiss', e => { reason = e.detail.reason; });
        await wait(160); t.eq(reason, 'timeout'); t.ok(!el.isConnected);
        const h = await t.mount('<pk-toast duration="120">Hi</pk-toast>');
        h.dispatchEvent(new PointerEvent('pointerenter')); await wait(220); t.ok(h.isConnected, 'paused while hovered');
        h.remove();
    }],

    ['toast stack: a toast pushed before pk-toast is upgraded still times out once it upgrades (#2282)', async t => {
        const st = await t.mount('<pk-toast-stack position="top"></pk-toast-stack>'); await t.load(st); await t.settle();
        const inert = document.implementation.createHTMLDocument('');
        const toast = inert.createElement('pk-toast'); toast.setAttribute('duration', '80'); toast.textContent = 'Saved';
        let reason; toast.addEventListener('pk-dismiss', e => { reason = e.detail.reason; });
        st.push(document.adoptNode(toast)); // upgrades when it connects, after the stack already ran layout
        await t.load(toast); await wait(240);
        t.eq(reason, 'timeout'); t.ok(!toast.isConnected, 'the toast removed itself');
        st.remove();
    }],

    ['toast stack: shows at most max toasts and reveals the next as one is dismissed', async t => {
        const st = await t.mount('<pk-toast-stack max="2" position="top"><pk-toast duration="0">1</pk-toast><pk-toast duration="0">2</pk-toast><pk-toast duration="0">3</pk-toast></pk-toast-stack>');
        await t.load(st); await t.settle();
        const vis = () => [...st.querySelectorAll('pk-toast')].filter(x => !x.hidden).length;
        t.eq(vis(), 2); t.eq(st.internals.role, 'region');
        st.querySelector('pk-toast').dismiss('method'); await t.settle(); await t.settle();
        t.eq(vis(), 2, 'the third appeared');
        const made = customElements.get('pk-toast-stack').show('Saved', { kind: 'success', position: 'bottom', duration: 0 });
        t.ok(made.isConnected); t.eq(made.parentElement.getAttribute('position'), 'bottom'); made.parentElement.remove();
    }],

    ['toast stack: --pk-toast-stack-offset-block-end lifts a bottom stack above a 40px bar, and without it nothing moves (#2136)', async t => {
        const host = await t.mount('<div><div data-bar>Status</div><pk-toast-stack position="bottom-end"><pk-toast duration="0">Saved</pk-toast></pk-toast-stack></div>');
        const bar = host.querySelector('[data-bar]'), st = host.querySelector('pk-toast-stack');
        for (const [k, v] of [['position', 'fixed'], ['inset-inline', '0'], ['inset-block-end', '0'], ['height', '40px']]) bar.style.setProperty(k, v);
        await t.load(st); await t.settle();
        const toast = st.querySelector('pk-toast'), bottom = () => toast.getBoundingClientRect().bottom;
        const plain = bottom(); t.ok(plain > bar.getBoundingClientRect().top, `without the hook the toast (bottom ${plain}) sits over the bar`);
        st.style.setProperty('--pk-toast-stack-offset-block-end', '40px'); await t.settle();
        const lifted = bottom(), top = bar.getBoundingClientRect().top;
        t.ok(lifted <= top, `with the hook the toast bottom (${lifted}) is above the bar top (${top})`);
        t.ok(Math.abs((plain - lifted) - 40) <= 1, `the stack moved by the offset: ${plain - lifted}px`);
        const topStack = await t.mount('<pk-toast-stack position="top"><pk-toast duration="0">Hi</pk-toast></pk-toast-stack>'); await t.load(topStack); await t.settle();
        const y = topStack.getBoundingClientRect().top; topStack.style.setProperty('--pk-toast-stack-offset-block-end', '40px'); await t.settle();
        t.eq(topStack.getBoundingClientRect().top, y, 'a top stack ignores the bottom offset'); topStack.remove();
    }],

    ['toast stack: --pk-toast-stack-offset-block-start drops a top stack below a header, and the end hook does not move it (#2255)', async t => {
        const host = await t.mount('<div><div data-bar>Header <button>Save</button></div><pk-toast-stack position="top"><pk-toast duration="0">Saved</pk-toast></pk-toast-stack></div>');
        const bar = host.querySelector('[data-bar]'), st = host.querySelector('pk-toast-stack');
        for (const [k, v] of [['position', 'fixed'], ['inset-inline', '0'], ['inset-block-start', '0'], ['height', '56px']]) bar.style.setProperty(k, v);
        await t.load(st); await t.settle();
        const toast = st.querySelector('pk-toast'), y = () => st.getBoundingClientRect().top;
        const plain = y(); t.eq(plain, 0, 'without the hook a top stack starts at the viewport top');
        st.style.setProperty('--pk-toast-stack-offset-block-start', '56px'); await t.settle();
        t.ok(Math.abs((y() - plain) - 56) <= 1, `the stack moved by the offset: ${y() - plain}px`);
        t.ok(toast.getBoundingClientRect().top >= bar.getBoundingClientRect().bottom, 'the toast starts below the header, clear of its buttons');
        st.style.removeProperty('--pk-toast-stack-offset-block-start'); st.style.setProperty('--pk-toast-stack-offset-block-end', '40px'); await t.settle();
        t.eq(y(), plain, 'the end hook does not move a top stack');
    }],

    ['alert: role follows the kind and dismiss hides it unless vetoed', async t => {
        const el = await t.mount('<pk-alert kind="warning" heading="Low" dismissible>Three left.</pk-alert>');
        t.eq(el.internals.role, 'alert');
        el.addEventListener('pk-dismiss', e => e.preventDefault()); el.dismiss(); t.ok(!el.hidden, 'vetoed');
        const b = await t.mount('<pk-alert kind="info" dismissible>x</pk-alert>');
        t.eq(b.internals.role, 'status'); b.part('close').click(); await t.settle(); t.ok(b.hidden);
    }],

    ['loading overlay: busy makes the content inert and announces the label', async t => {
        const el = await t.mount('<pk-loading-overlay label="Loading orders"><button>Inside</button></pk-loading-overlay>');
        t.ok(!el.part('content').inert); el.busy = true; await t.settle();
        t.ok(el.part('content').inert); t.eq(getComputedStyle(el.part('overlay')).display, 'flex'); t.eq(el.part('label').textContent, 'Loading orders');
        el.busy = false; await t.settle(); t.ok(!el.part('content').inert);
    }],

    ['loading overlay: delay keeps a fast action from flashing it, and min-time keeps it from flickering (the one busy rule)', async t => {
        const el = await t.mount('<pk-loading-overlay delay="60" min-time="150" label="Loading"><button>Inside</button></pk-loading-overlay>');
        // Every wait is on a state change, never on a wall-clock guess (#1247): a loaded runner fires timers late, so a fixed 20 ms or 110 ms wait could land on the wrong side of
        // delay=60 / min-time=150. The ordering rules below hold however late the timers fire; only "too early" can fail them.
        const overlay = el.part('overlay'), shown = () => getComputedStyle(overlay).display === 'flex';
        const flipped = on => new Promise(r => { if (overlay.hasAttribute('data-on') === on) return r(); const o = new MutationObserver(() => { if (overlay.hasAttribute('data-on') === on) { o.disconnect(); r(); } }); o.observe(overlay, { attributes: true, attributeFilter: ['data-on'] }); });
        const state = (on, what) => Promise.race([flipped(on), wait(5000).then(() => { throw new Error('timed out waiting for ' + what); })]);
        el.busy = true; t.ok(!shown(), 'not shown inside the delay'); t.ok(el.hasAttribute('aria-busy') && el.part('content').hasAttribute('aria-busy'), 'aria-busy follows busy at once'); t.ok(!el.part('content').inert);
        el.busy = false; t.ok(!shown() && !el.hasAttribute('aria-busy'), 'a fast action ends before the delay');
        await wait(120); t.ok(!shown(), 'a fast action never flashes it (the delay timer was cancelled)'); t.ok(!overlay.hasAttribute('data-on'));
        el.busy = true; const asked = performance.now(); await state(true, 'the overlay to show'); const at = performance.now();
        t.ok(at - asked >= 55, 'shown only after the delay (' + Math.round(at - asked) + ' ms)'); t.ok(shown() && el.part('content').inert, 'shown after the delay, content inert');
        el.busy = false; t.ok(shown(), 'stays for the minimum time (released in the same task it appeared)');
        await state(false, 'the overlay to hide'); t.ok(performance.now() - at >= 145, 'hidden no earlier than min-time after it showed (' + Math.round(performance.now() - at) + ' ms)'); t.ok(!shown() && !el.part('content').inert, 'hidden after it');
        el.busy = true; await state(true, 'the overlay to show again'); el.busy = false; el.busy = true; await wait(250); t.ok(shown(), 'busy again during the hold keeps it shown');
    }],

    ['loading overlay: the label sits on a solid panel over a strong scrim, in view, for short and tall regions (issue 374)', async t => {
        const rgba = c => { const m = /(-?[\d.]+)[ ,]+(-?[\d.]+)[ ,]+(-?[\d.]+)(?:\s*[,/]\s*([\d.]+))?\)/.exec(c); const k = c.startsWith('color(') ? 255 : 1; return m && { r: m[1] * k, g: m[2] * k, b: m[3] * k, a: m[4] === undefined ? 1 : +m[4] }; };
        const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const rows = Array.from({ length: 50 }, (_, i) => `<p>Row ${i + 1} of a long report.</p>`).join('');
        const host = t.stage(`<div id="lo-scroll"><pk-loading-overlay id="lo-tall" busy label="Loading the report"><div>${rows}</div></pk-loading-overlay></div><pk-loading-overlay id="lo-short" busy label="Saving"><p>Saved 3 orders.</p></pk-loading-overlay>`);
        await t.load(host);
        const scroll = host.querySelector('#lo-scroll'), tall = host.querySelector('#lo-tall'), short = host.querySelector('#lo-short');
        scroll.style.setProperty('height', '300px'); scroll.style.setProperty('overflow', 'auto'); await t.settle();
        const legible = (el, what) => {
            const panel = el.part('panel'); t.ok(panel, `${what}: there is a panel behind the spinner and label`); if (!panel) return;
            const bg = rgba(getComputedStyle(panel).backgroundColor), fg = rgba(getComputedStyle(el.part('label')).color), scrim = rgba(getComputedStyle(el.part('overlay')).backgroundColor);
            t.ok(bg && bg.a === 1, `${what}: the panel is opaque`); t.ok(scrim && scrim.a >= 0.8, `${what}: the scrim hides the covered content (${scrim?.a})`);
            const [x, y] = [lum(fg), lum(bg)].sort((a, b) => b - a); t.ok((x + 0.05) / (y + 0.05) >= 4.5, `${what}: the label contrast on the panel is ${((x + 0.05) / (y + 0.05)).toFixed(2)}, AA needs 4.5`);
            const p = panel.getBoundingClientRect(), l = el.part('label').getBoundingClientRect(); t.ok(l.left >= p.left - 0.5 && l.right <= p.right + 0.5 && l.top >= p.top - 0.5 && l.bottom <= p.bottom + 0.5, `${what}: the label is inside the panel`);
        };
        legible(short, 'short region'); legible(tall, 'tall region');
        const inside = (el, box, what) => { const p = el.part('panel').getBoundingClientRect(); t.ok(p.top >= box.top - 1 && p.bottom <= box.bottom + 1, `${what}: the panel [${Math.round(p.top)}-${Math.round(p.bottom)}] is inside [${Math.round(box.top)}-${Math.round(box.bottom)}]`); };
        t.ok(scroll.scrollHeight > scroll.clientHeight + 500, 'the tall region is taller than its scroller');
        for (const top of [0, 700, 1300]) { scroll.scrollTop = top; await t.settle(); inside(tall, scroll.getBoundingClientRect(), `tall region scrolled to ${top}`); }
        const p = short.part('panel').getBoundingClientRect(), r = short.getBoundingClientRect(); t.ok(Math.abs((p.left + p.right) / 2 - (r.left + r.right) / 2) <= 1, 'the panel is centred across the short region');
        t.ok(getComputedStyle(short.part('overlay')).position === 'absolute' && short.part('content').inert, 'still covers and inerts the region');
    }],

    ['breadcrumb: a long trail folds the middle crumbs behind a button that expands them', async t => {
        const el = await t.mount('<pk-breadcrumb max="3"><a href="#">A</a><a href="#">B</a><a href="#">C</a><a href="#">D</a><a href="#">E</a></pk-breadcrumb>');
        await t.settle();
        const folded = () => [...el.querySelectorAll('a')].filter(a => a.hasAttribute('data-folded')).map(a => a.textContent);
        t.eq(folded().join(''), 'BC'); t.eq(el.querySelector('a:last-child').getAttribute('aria-current'), 'page');
        el.part('more').click(); await t.settle(); t.eq(folded().length, 0);
    }],

    ['stepper: states follow current; a linear stepper blocks skipping ahead; events are cancelable', async t => {
        const el = await t.mount('<pk-stepper current="1" clickable><pk-step heading="A"></pk-step><pk-step heading="B"></pk-step><pk-step heading="C"></pk-step></pk-stepper>');
        await t.settle();
        const steps = [...el.querySelectorAll('pk-step')];
        t.eq(steps.map(s => s.state).join(), 'done,active,todo'); t.ok(steps[2].last);
        t.eq(steps[1].internals.ariaCurrent, 'step'); t.ok(steps[2].disabled, 'cannot skip ahead');
        let n = 0; el.addEventListener('pk-step-change', e => { n++; e.preventDefault(); });
        steps[0].click(); await t.settle(); t.eq(n, 1); t.eq(el.current, 1, 'vetoed');
        el.removeEventListener('pk-step-change', () => {}); el.next(); await t.settle();
    }],

    ['toc: lists the headings of its target with generated ids and marks the current one', async t => {
        const host = t.stage('<article id="toc-x"><h2>Overview</h2><p>a</p><h2>Getting started</h2><h3>Options</h3></article><pk-toc for="#toc-x" heading="On this page"></pk-toc>');
        await t.load(host); await t.settle();
        const toc = host.querySelector('pk-toc'); const links = [...toc.shadowRoot.querySelectorAll('a')];
        t.eq(links.map(a => a.textContent).join('|'), 'Overview|Getting started|Options');
        t.eq(host.querySelector('h2').id, 'overview'); t.eq(links.filter(a => a.hasAttribute('aria-current')).length, 1);
    }],

    ['side nav: filter shows matches and opens their branch, tree keys walk the rows, the rail marks items', async t => {
        const el = await t.mount('<pk-side-nav open filterable><a slot="brand" href="#">App</a><pk-nav-item href="#">Orders</pk-nav-item><pk-nav-item>Products<pk-nav-item slot="children" href="#">Drafts</pk-nav-item><pk-nav-item slot="children" href="#">Archive</pk-nav-item></pk-nav-item></pk-side-nav>');
        await t.settle();
        const [orders, products, drafts] = el.querySelectorAll('pk-nav-item');
        const input = el.part('filter-input'); input.value = 'draft'; input.dispatchEvent(new Event('input')); await t.settle();
        t.ok(orders.hidden, 'non-match hidden'); t.ok(!products.hidden && products.expanded, 'branch open'); t.ok(!drafts.hidden);
        input.value = ''; input.dispatchEvent(new Event('input')); await t.settle(); t.ok(!orders.hidden); t.ok(!products.expanded, 'state restored');
        orders.focusRow(); t.key(orders, 'ArrowDown'); await t.settle(); t.eq(document.activeElement, products, 'walks to the branch');
        t.key(products, 'ArrowRight'); await t.settle(); t.ok(products.expanded);
        t.key(products, 'ArrowRight'); await t.settle(); t.eq(document.activeElement, drafts, 'enters the branch');
        t.key(drafts, 'ArrowLeft'); await t.settle(); t.eq(document.activeElement, products, 'back to the parent');
        el.collapsed = true; await t.settle(); t.eq(orders.rail, !mediaBelow('tablet').matches, 'items know they are in the rail (only on wide screens; a drawer ignores collapse)');
    }],

    ['side nav rail: flyout children keep their labels and the flyout is named by its branch (issue 299)', async t => {
        if (mediaBelow('tablet').matches) return;
        const el = await t.mount('<pk-side-nav open collapsed><pk-nav-item href="#">Orders</pk-nav-item><pk-nav-item>Products<pk-nav-item slot="children" href="#">Drafts</pk-nav-item><pk-nav-item slot="children" href="#">Archive</pk-nav-item></pk-nav-item></pk-side-nav>');
        await t.settle();
        const [orders, products, drafts] = el.querySelectorAll('pk-nav-item');
        t.ok(orders.rail && products.rail, 'top-level rows are in the rail'); t.ok(!drafts.rail, 'a child is not in the rail');
        products.part('link').click(); await t.settle();
        t.ok(products.flyout, 'the branch opens as a flyout');
        t.ok(getComputedStyle(drafts.part('label')).display !== 'none', 'the child shows its label');
        t.eq(products.part('sub-title').textContent, 'Products'); t.ok(getComputedStyle(products.part('sub-title')).display !== 'none', 'the flyout heading shows');
        t.eq(products.part('sub').getAttribute('aria-label'), 'Products', 'the flyout is a group named by the branch');
        t.key(products.part('link'), 'ArrowRight'); await t.settle(); t.eq(document.activeElement, drafts, 'ArrowRight enters the flyout');
        t.key(drafts, 'ArrowLeft'); await t.settle(); t.eq(document.activeElement, products, 'ArrowLeft returns to the branch');
    }],

    ['side nav rail: a branch with a current descendant shows an indicator on its own row (issue 387)', async t => {
        if (mediaBelow('tablet').matches) return;
        const el = await t.mount('<pk-side-nav open collapsed><pk-nav-item href="#">Orders</pk-nav-item><pk-nav-item>Products<pk-nav-item slot="children" href="#">Drafts</pk-nav-item><pk-nav-item slot="children" href="#" current>Archive</pk-nav-item></pk-nav-item></pk-side-nav>');
        await t.settle();
        const [orders, products] = el.querySelectorAll('pk-nav-item');
        t.ok(products.hasAttribute('data-current-branch'), 'the collapsed branch is marked: one of its flyout children is current');
        t.ok(!orders.hasAttribute('data-current-branch'), 'a leaf with no current descendant is not marked');
        const link = products.shadowRoot.querySelector('[part="link"]');
        t.ok(getComputedStyle(link).boxShadow !== 'none', 'the rail row itself gets the current visual treatment');
        products.querySelector('[current]').removeAttribute('current'); await t.settle();
        t.ok(!products.hasAttribute('data-current-branch'), 'clearing current on the descendant clears the branch indicator');
    }],

    ['side nav: the brand hides in the icon rail even inside a Blazor-style display: contents wrapper (issue 297)', async t => {
        const el = await t.mount('<pk-side-nav open><span slot="brand" class="u-contents"><a href="#">App</a></span><pk-nav-item href="#">Orders</pk-nav-item></pk-side-nav>');
        const brand = el.querySelector('span[slot="brand"]'); await t.settle();
        t.ok(brand.firstElementChild.getBoundingClientRect().width > 0, 'expanded: the brand shows');
        el.collapsed = true; await t.settle();
        t.eq(brand.firstElementChild.getBoundingClientRect().width, 0, 'collapsed: the brand has no box in the rail although its wrapper is display: contents');
        t.ok(el.part('collapse').getBoundingClientRect().right <= el.getBoundingClientRect().right, 'the collapse button stays inside the rail');
    }],

    ['side nav: an empty footer takes no space and a filled one shows (issue 552)', async t => {
        const el = await t.mount('<pk-side-nav open><pk-nav-item href="#">Orders</pk-nav-item></pk-side-nav>'); await t.settle();
        t.eq(el.part('foot').getBoundingClientRect().height, 0, 'no footer content: the footer row has no box');
        const foot = el.ownerDocument.createElement('span'); foot.slot = 'footer'; foot.textContent = 'v1'; el.append(foot); await t.settle();
        t.ok(el.part('foot').getBoundingClientRect().height > 0, 'a slotted footer shows its row');
    }],

    ['side nav: collapsed state and open branches persist under the persist key', async t => {
        const key = 'pk-test-nav';
        try { localStorage.removeItem(key); } catch { /* blocked */ }
        const a = await t.mount(`<pk-side-nav open persist="${key}"><pk-nav-item>Products<pk-nav-item slot="children" href="#">Drafts</pk-nav-item></pk-nav-item></pk-side-nav>`);
        a.collapsed = true; a.querySelector('pk-nav-item').expanded = true; a.querySelector('pk-nav-item').emit('pk-toggle', { expanded: true }); await t.settle();
        const b = await t.mount(`<pk-side-nav open persist="${key}"><pk-nav-item>Products<pk-nav-item slot="children" href="#">Drafts</pk-nav-item></pk-nav-item></pk-side-nav>`);
        await t.settle(); t.ok(b.collapsed, 'collapsed restored'); t.ok(b.querySelector('pk-nav-item').expanded, 'branch restored');
        try { localStorage.removeItem(key); } catch { /* blocked */ }
    }],

    ['nav item: a branch button toggles expanded; current and disabled set ARIA on the row', async t => {
        const el = await t.mount('<pk-nav-item>Products<pk-nav-item slot="children" href="#" current>All</pk-nav-item></pk-nav-item>');
        el.part('sub'); const branch = el.part('link');
        let got; el.addEventListener('pk-toggle', e => { got = e.detail; });
        branch.click(); await t.settle(); t.ok(el.expanded); t.eq(got.expanded, true); t.eq(branch.getAttribute('aria-expanded'), 'true');
        const child = el.querySelector('pk-nav-item'); await t.settle();
        t.eq(child.shadowRoot.querySelector('a').getAttribute('aria-current'), 'page');
    }],

    ['command palette: opens on Ctrl+K, filters as you type, Enter fires pk-select with the item and records a recent', async t => {
        localStorage.removeItem('pk-test-recents');
        const el = await t.mount('<pk-command-palette recents-key="pk-test-recents"></pk-command-palette>');
        el.items = [{ id: 'o', label: 'Go to Orders', group: 'Navigate' }, { id: 'p', label: 'Go to Products', group: 'Navigate' }, { id: 'n', label: 'New purchase order', group: 'Create' }];
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })); await t.settle();
        t.ok(el.open && el.part('dialog').open, 'Ctrl+K opens');
        t.eq(el.part('list').querySelectorAll('[role="option"]').length, 3);
        const input = el.part('input'); input.value = 'products'; input.dispatchEvent(new Event('input')); await t.settle();
        const opts = el.part('list').querySelectorAll('[role="option"]');
        t.eq(opts.length, 1); t.ok(opts[0].querySelector('mark'), 'matched letters are marked');
        t.eq(input.getAttribute('aria-activedescendant'), opts[0].id);
        let item; el.addEventListener('pk-select', e => { item = e.detail.item; });
        t.key(input, 'Enter'); await t.settle();
        t.eq(item.id, 'p'); t.ok(!el.open); t.eq(JSON.parse(localStorage.getItem('pk-test-recents'))[0], 'p');
        localStorage.removeItem('pk-test-recents');
    }],

    ['lightbox: shows the item at an index, steps with wrap-around, refuses unsafe sources', async t => {
        const el = await t.mount('<pk-lightbox><button>Open</button></pk-lightbox>');
        el.items = [{ src: '../../icons.svg', alt: 'One', caption: 'First' }, { src: 'java' + 'script:alert(1)', alt: 'Two' }, { src: '../../icons.svg', alt: 'Three' }];
        el.querySelector('button').click(); await t.settle();
        t.ok(el.open && el.part('dialog').open); t.eq(el.part('image').alt, 'One'); t.eq(el.part('counter').textContent, '1 / 3');
        el.go(-1); await t.settle(); t.eq(el.index, 2, 'wraps backwards');
        el.go(1); el.go(1); await t.settle(); t.eq(el.index, 1); t.ok(!el.part('image').hasAttribute('src'), 'unsafe src is not shown');
        el.hide(); await t.settle(); t.ok(!el.open);
    }],

    ['navbar: the hamburger toggles open and Escape closes it; app shell toggles its nav drawer', async t => {
        const nb = await t.mount('<pk-navbar><a slot="brand" href="#">A</a><a href="#">One</a></pk-navbar>');
        nb.part('toggle').click(); await t.settle(); t.ok(nb.open); t.eq(nb.part('toggle').getAttribute('aria-expanded'), 'true');
        t.key(nb.part('toggle'), 'Escape'); await t.settle(); t.ok(!nb.open);
        const sh = await t.mount('<pk-app-shell><pk-side-nav slot="nav"><pk-nav-item href="#">Home</pk-nav-item></pk-side-nav><button slot="header" data-nav-toggle>Menu</button>Body</pk-app-shell>');
        sh.querySelector('button').click(); await t.settle();
        if (mediaBelow('tablet').matches) { t.ok(sh.querySelector('pk-side-nav').open); t.ok(sh.navOpen); } // a drawer below the breakpoint
        else { t.ok(sh.navHidden, 'wide: the toggle hides the nav (issue 298)'); t.ok(!sh.navOpen); }
    }],

    ['app shell: a Blazor-style wrapper span in the nav slot (issue 212) still gets found and toggled', async t => {
        const sh = await t.mount('<pk-app-shell><span slot="nav" class="u-contents"><pk-side-nav><pk-nav-item href="#">Home</pk-nav-item></pk-side-nav></span><button slot="header" data-nav-toggle>Menu</button>Body</pk-app-shell>');
        const nav = sh.querySelector('pk-side-nav'); sh.querySelector('button').click(); await t.settle();
        if (mediaBelow('tablet').matches) { t.ok(nav.open, 'the wrapper span must not hide the side nav from the shell'); t.ok(sh.navOpen); }
        else { t.ok(sh.navHidden, 'the wrapper span must not hide the side nav from the shell'); t.eq(nav.getBoundingClientRect().width, 0, 'the wrapped nav is gone although its wrapper is display: contents'); }
    }],

    ['app shell: on a wide screen the nav toggle hides and shows the nav, keeps its icon-rail state and remembers the choice under the nav persist key (issue 298)', async t => {
        if (mediaBelow('tablet').matches) return;
        const key = 'pk-test-shell-nav';
        try { localStorage.removeItem(key + ':nav-hidden'); } catch { /* blocked */ }
        const html = `<pk-app-shell><pk-side-nav slot="nav" persist="${key}" collapsed><pk-nav-item href="#">Home</pk-nav-item></pk-side-nav><button slot="header" data-nav-toggle>Menu</button><p>Body</p></pk-app-shell>`;
        const sh = await t.mount(html); await t.settle();
        const nav = sh.querySelector('pk-side-nav'), main = sh.part('main'), full = sh.getBoundingClientRect().width;
        t.ok(nav.getBoundingClientRect().width > 0 && main.getBoundingClientRect().width < full, 'the nav shows beside the body');
        let ev = null; sh.addEventListener('pk-nav-toggle', e => { ev = e.detail; });
        sh.querySelector('button').click(); await t.settle();
        t.ok(sh.navHidden && sh.hasAttribute('nav-hidden')); t.eq(ev?.hidden, true, 'the commit event carries the new state');
        t.eq(nav.getBoundingClientRect().width, 0, 'the nav is hidden'); t.eq(Math.round(main.getBoundingClientRect().width), Math.round(full), 'the body takes the full width');
        t.ok(nav.collapsed, 'the nav keeps its icon-rail state');
        const b = sh.querySelector('button'); b.focus(); t.eq(document.activeElement, b, 'the toggle stays reachable by keyboard while the nav is hidden');
        const again = await t.mount(html); await t.settle();
        t.ok(again.navHidden, 'a new shell restores the hidden state'); t.eq(again.querySelector('pk-side-nav').getBoundingClientRect().width, 0);
        again.querySelector('button').click(); await t.settle();
        t.ok(!again.navHidden, 'the toggle shows the nav again');
        t.ok(again.querySelector('pk-side-nav').collapsed && again.querySelector('pk-side-nav').getBoundingClientRect().width > 0, 'shown again in its previous icon-rail state');
        try { localStorage.removeItem(key + ':nav-hidden'); localStorage.removeItem(key); } catch { /* blocked */ }
    }],

    ['app-bar-search: typing debounces pk-query, items render as results, arrows and Enter pick one and raise pk-select, Escape closes', async t => {
        const el = await t.mount('<pk-app-bar-search debounce="10" label="Search"></pk-app-bar-search>');
        const input = el.part('control');
        await customElements.whenDefined('pk-input'); // the loader imports pk-input on demand; the native combobox below lives in its shadow root
        for (let i = 0; i < 200 && !input.shadowRoot?.querySelector('input'); i++) await new Promise(r => setTimeout(r, 25));
        let queries = 0; el.addEventListener('pk-query', () => queries++);
        input.value = 'wid'; input.dispatchEvent(new Event('input', { bubbles: true }));
        t.ok(el.part('popup').hidden === false, 'the popup opens while typing, before results arrive');
        await new Promise(r => setTimeout(r, 60));
        t.eq(queries, 1, 'one debounced pk-query, not one per keystroke');
        el.items = [{ id: 'a', label: 'Widget A', group: 'Products', sub: 'AC-1001' }, { id: 'b', label: 'Widget B', group: 'Products', badge: 'New' }];
        await t.settle();
        const rows = [...el.part('popup').querySelectorAll('[role="option"]')];
        t.eq(rows.length, 2); t.eq(rows[0].querySelector('[part="row-label"]').textContent, 'Widget A'); t.eq(rows[0].querySelector('[part="row-sub"]').textContent, 'AC-1001');
        t.ok(!rows[1].querySelector('[part="badge"]').hidden, 'a badge shows when the item has one');
        t.ok(el.part('popup').querySelector('[role="presentation"]'), 'a group heading renders once for the shared group');
        let picked = null; el.addEventListener('pk-select', e => { picked = e.detail.item; });
        // The combobox is the native input inside the pk-input; the listbox is in this element's tree, so the references cross the shadow boundary through element reflection (Chrome 135, Safari 16.4, Firefox 136).
        const native = input.shadowRoot.querySelector('input'), reflects = 'ariaControlsElements' in native;
        t.ok(native.role === 'combobox' && native.ariaAutoComplete === 'list' && native.ariaExpanded === 'true' && native.getAttribute('aria-label') === 'Search', 'the inner input is a combobox with its accessible name, expanded while the results show');
        if (reflects) t.ok(native.ariaControlsElements?.length === 1 && native.ariaControlsElements[0] === el.part('popup'), 'aria-controls names the listbox across the shadow boundary');
        t.key(input, 'ArrowDown'); t.key(input, 'ArrowDown'); await t.settle();
        t.ok(rows[1].getAttribute('aria-selected') === 'true' && !rows[0].hasAttribute('aria-selected'), 'the highlighted row is the one aria-selected option');
        if (reflects) t.ok(native.ariaActivedescendantElement === rows[1], 'the highlighted row is the aria-activedescendant, across the shadow boundary');
        t.key(input, 'ArrowUp'); await t.settle();
        if (reflects) t.ok(native.ariaActivedescendantElement === rows[0], 'ArrowUp moves the active descendant to the first row');
        t.key(input, 'ArrowDown'); await t.settle();
        t.key(input, 'Enter');
        t.eq(picked?.id, 'b', 'two ArrowDown from nothing highlighted lands on the second row');
        await t.settle();
        t.ok(el.part('popup').hidden && native.ariaExpanded === 'false' && !native.ariaActivedescendantElement, 'picking a result closes the popup: collapsed, no active descendant');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        t.key(input, 'Escape'); t.ok(el.part('popup').hidden, 'Escape closes the results');
    }],

    ['app-bar-search: the shell collapses it (and its results) when the nav drawer opens, without the element looking up to the shell', async t => {
        const sh = await t.mount('<pk-app-shell><pk-side-nav slot="nav"><pk-nav-item href="#">Home</pk-nav-item></pk-side-nav><pk-app-bar-search slot="header" label="Search" debounce="10"></pk-app-bar-search><p>Body</p></pk-app-shell>');
        const el = sh.querySelector('pk-app-bar-search'), input = el.part('control');
        input.value = 'w'; input.dispatchEvent(new Event('input', { bubbles: true }));
        el.expanded = true;
        t.ok(!el.part('popup').hidden, 'the results are open');
        sh.emit('pk-nav-toggle', { open: false, hidden: true }); t.ok(!el.part('popup').hidden && el.expanded, 'a nav toggle that does not open the drawer leaves it alone');
        sh.emit('pk-nav-toggle', { open: true, hidden: false });
        t.ok(el.part('popup').hidden && !el.expanded && input.value === '', 'the drawer opening closes the results, collapses the field and clears it');
    }],

    ['app-bar-search: a pill that grows to the room it is given, and compact keeps the icon button at any width', async t => {
        const row = await t.mount('<div><pk-app-bar-search label="Search" placeholder="Search products, orders"></pk-app-bar-search></div>');
        await Promise.all(['pk-button', 'pk-input'].map(n => customElements.whenDefined(n))); await t.settle(); // the element loads the pk-button and pk-input in its shadow tree itself, not awaited by t.load: wait for them (#2311)
        row.style.display = 'flex'; row.style.width = '900px';
        const el = row.firstElementChild, box = el.part('box'), r = box.getBoundingClientRect();
        t.ok(r.width > 300 && r.width <= 34 * 16 + 1, 'the field fills the row up to 34rem, not a fixed 14rem');
        el.style.setProperty('--pk-app-bar-search-radius', 'var(--radius-pill)'); t.ok(getComputedStyle(box).borderTopLeftRadius === '999px' && getComputedStyle(box).borderTopLeftRadius !== '50%', 'themed to a pill (#1706), a length radius, not an oval');
        el.compact = true; await t.settle();
        t.ok(el.part('expand').getBoundingClientRect().width > 0 && box.getBoundingClientRect().width === 0, 'compact shows only the icon button on a wide row');
        el.part('expand').click(); await t.settle();
        t.ok(el.expanded && box.getBoundingClientRect().width > 0, 'pressing it expands the field over the header row');
        t.key(el.part('control'), 'Escape'); t.ok(!el.expanded, 'Escape collapses it');
    }],
    ['app-bar-search: centred in the free space of the shell header on a wide screen, and --pk-app-bar-search-align moves it (issue 295)', async t => {
        if (mediaBelow('phone').matches) return;
        const sh = await t.mount('<pk-app-shell><pk-side-nav slot="nav"><pk-nav-item href="#">Home</pk-nav-item></pk-side-nav><button slot="header" data-nav-toggle>Menu</button><pk-app-bar-search slot="header" label="Search"></pk-app-bar-search><button slot="header">Account</button><p>Body</p></pk-app-shell>');
        await t.settle();
        const [menu, account] = sh.querySelectorAll('button'), el = sh.querySelector('pk-app-bar-search');
        const free = () => { const a = menu.getBoundingClientRect().right, b = account.getBoundingClientRect().left, r = el.getBoundingClientRect(); return { mid: (a + b) / 2, centre: (r.left + r.right) / 2, gapL: r.left - a, gapR: b - r.right, w: r.width }; };
        let f = free();
        t.ok(f.w > 300, 'the field is still a wide pill'); t.ok(Math.abs(f.mid - f.centre) <= 2, 'centred between the toggle and the actions');
        el.style.setProperty('--pk-app-bar-search-width', '16rem'); el.style.setProperty('--pk-app-bar-search-align', '0 auto'); await t.settle(); f = free();
        t.ok(f.w <= 16 * 16 + 1, 'the width hook still caps it'); t.ok(f.gapL < 20 && f.gapR > 40, 'the hook keeps it at the start (only the header gap after the toggle)');
        el.compact = true; await t.settle(); f = free();
        t.ok(f.gapL < 20, 'the icon button is not centred');
    }],

    ['app-bar-search: the popup is wider than a narrow field, a footer slot shows, and an item without an id is an unselectable note', async t => {
        const row = await t.mount('<div><pk-app-bar-search label="Search"><a slot="footer" href="#all">Full search</a></pk-app-bar-search></div>');
        row.style.display = 'flex'; row.style.width = '120px';
        const el = row.firstElementChild, pop = el.part('popup'), input = el.part('control');
        el.items = [{ id: 'a', label: 'A comic title with a long variant', group: 'Comics' }, { label: '+12 more' }];
        input.value = 'x'; input.dispatchEvent(new Event('input', { bubbles: true })); await t.settle();
        t.ok(el.part('box').getBoundingClientRect().width < 300 && pop.getBoundingClientRect().width >= 300, 'the panel keeps its minimum width though the field is narrow');
        t.ok(!el.part('footer').hidden && el.part('footer').getBoundingClientRect().height > 0, 'the footer slot shows');
        t.eq(pop.querySelectorAll('[role="option"]').length, 1); t.ok(pop.querySelector('[part="note"]')?.textContent === '+12 more', 'the id-less item is a note, not an option');
        t.key(input, 'ArrowDown'); t.key(input, 'ArrowDown'); t.eq(el.$a, 0, 'the note is skipped by the arrow keys');
    }],
    ['app-bar-search: the expand and close icons are still parts a page can style (::part(expand-icon), ::part(collapse-icon))', async t => {
        const el = await t.mount('<pk-app-bar-search label="Search"></pk-app-bar-search>');
        await customElements.whenDefined('pk-button'); await t.settle();
        const sheet = new CSSStyleSheet(); sheet.replaceSync('pk-app-bar-search::part(expand-icon) { opacity: 0.37; } pk-app-bar-search::part(collapse-icon) { opacity: 0.41; }');
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
        try {
            const icon = n => el.part(n).shadowRoot.querySelector('[part="icon"]');
            t.eq(getComputedStyle(icon('expand')).opacity, '0.37', 'the expand icon takes ::part(expand-icon)');
            t.eq(getComputedStyle(icon('collapse')).opacity, '0.41', 'the close icon takes ::part(collapse-icon)');
        } finally { document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== sheet); }
    }],
    ['dialog (375px, #1756): max-width does not leave a strip, a phone dialog is always full screen; the archived and product tints are dark in the dark theme and still read (contrast 7:1)', async t => {
        const { sampleDoc } = await import('../../site/gallery/frame.js');
        const host = t.stage(''), f = document.createElement('iframe');
        f.title = 'sample'; f.style.width = '375px'; f.style.height = '600px'; f.style.border = '0';
        const loaded = new Promise(r => f.addEventListener('load', r, { once: true })); host.append(f); f.srcdoc = sampleDoc('<pk-dialog id="d" heading="Archive?" tint="archived" max-width="420"><p>Body</p></pk-dialog>'); await loaded;
        const until = async fn => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 50)); } throw new Error('did not upgrade'); };
        const el = await until(() => f.contentDocument.querySelector('#d')?.shadowRoot?.querySelector('[part="dialog"]') && f.contentDocument.querySelector('#d'));
        const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
        const d = f.contentDocument; el.show(); await t.settle(); await new Promise(r => setTimeout(r, 250));
        const dlg = el.part('dialog'), r = dlg.getBoundingClientRect();
        t.ok(r.left <= 0.5 && r.width >= 374.5, `on a phone the dialog fills the width despite max-width (left ${r.left}, width ${r.width})`);
        for (const tint of ['archived', 'product']) for (const theme of ['dark', 'light']) {
            el.setAttribute('tint', tint); d.documentElement.setAttribute('data-theme', theme); await t.settle();
            const cs = getComputedStyle(dlg), bg = cs.backgroundColor, fg = cs.color;
            t.ok(ratio(fg, bg) >= 7, `${tint} tint in ${theme}: text ${fg} on ${bg} is ${ratio(fg, bg).toFixed(1)}:1`);
            if (theme === 'dark') t.ok(lum(bg) < 0.1, `${tint} tint in dark is a dark card (${bg})`); else t.ok(lum(bg) > 0.8, `${tint} tint in light is a pale card (${bg})`);
        }
    }],

    ['app-bar-search (375px): collapses to an icon button, expands to a full-width field, and the shell drawer opening collapses it', async t => {
        const { sampleDoc } = await import('../../site/gallery/frame.js');
        const html = '<pk-app-shell><pk-side-nav slot="nav"><pk-nav-item href="#">Home</pk-nav-item></pk-side-nav><pk-app-bar-search slot="header" label="Search"></pk-app-bar-search><button slot="header" data-nav-toggle>Menu</button></pk-app-shell>';
        const host = t.stage(''), f = document.createElement('iframe');
        f.title = 'sample'; f.style.width = '375px'; f.style.height = '400px'; f.style.border = '0';
        const loaded = new Promise(r => f.addEventListener('load', r, { once: true })); host.append(f); f.srcdoc = sampleDoc(html); await loaded;
        const until = async fn => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 50)); } throw new Error('did not upgrade'); };
        const search = await until(() => f.contentDocument.querySelector('pk-app-bar-search')?.shadowRoot?.querySelector('[part="expand"]') && f.contentDocument.querySelector('pk-app-bar-search'));
        await new Promise(r => setTimeout(r, 100));
        t.eq(f.contentWindow.innerWidth, 375);
        const expandBtn = search.part('expand'), box = search.part('box');
        t.ok(expandBtn.getBoundingClientRect().width > 0, 'the icon button shows on a phone'); t.ok(box.getBoundingClientRect().width === 0, 'the pill is hidden');
        expandBtn.click(); await t.settle();
        t.ok(search.expanded, 'expand() sets expanded'); t.ok(box.getBoundingClientRect().width > 0, 'the pill shows once expanded');
        const shell = f.contentDocument.querySelector('pk-app-shell');
        shell.querySelector('button').click(); await t.settle();
        t.ok(!search.expanded, 'the drawer opening collapses the search field, so two overlays never show at once');
    }],

    ['app shell: the back link fills the top bar; a real 44px link named by back-label, and an unsafe address is dropped', async t => {
        const sh = await t.mount('<pk-app-shell back-href="#list" back-label="Back to Things"><pk-button slot="header" variant="ghost" size="mini" icon data-nav-toggle label="Toggle the menu"><pk-icon name="menu"></pk-icon></pk-button>Body</pk-app-shell>'); await t.settle();
        const back = sh.part('back'); const box = back.getBoundingClientRect();
        t.ok(!back.hidden && back.getAttribute('href') === '#list', 'a real link to the parent'); t.eq(back.getAttribute('aria-label'), 'Back to Things');
        t.ok(box.width >= 43.5 && box.height >= 43.5, 'a 44px target'); back.focus(); t.eq(sh.shadowRoot.activeElement, back, 'reachable by keyboard');
        sh.backHref = ['javascript', 'void(0)'].join(':'); await t.settle(); t.ok(back.hidden, 'a script address is not linked');
        const bare = await t.mount('<pk-app-shell><button slot="header">Menu</button>Body</pk-app-shell>'); await t.settle(); t.ok(bare.part('back').hidden, 'no link: the header slot keeps its place at the start'); t.ok(bare.querySelector('button').getBoundingClientRect().left < bare.getBoundingClientRect().left + 100);
    }],

    ['scroll aids: progress starts at 0, back-to-top is hidden until scrolled, the skip link points at a same-page fragment', async t => {
        const p = await t.mount('<pk-scroll-progress></pk-scroll-progress>'); await t.settle();
        t.ok(Number(p.style.getPropertyValue('--pk-progress')) >= 0);
        const b = await t.mount('<pk-back-to-top></pk-back-to-top>'); await t.settle();
        t.ok(!b.visible || document.scrollingElement.scrollTop > 400);
        const s = await t.mount('<pk-skip-link href="#main">Skip</pk-skip-link>'); await t.settle();
        t.eq(s.part('link').getAttribute('href'), '#main');
        s.href = 'https://evil.example/#x'; await t.settle(); t.ok(!s.part('link').hasAttribute('href'), 'a non-fragment target is refused');
    }],

    ['pager and step render their slots', async t => {
        const p = await t.mount('<pk-pager><a slot="prev" href="#">Prev</a><span>2 of 5</span><a slot="next" href="#">Next</a></pk-pager>');
        t.eq(p.slotted('prev').length, 1); t.eq(p.slotted('next').length, 1);
    }],

    ['page busy: a framework-owned overlay appears after the delay, stays the minimum time, shifts no layout, and never flashes for a fast action', async t => {
        const { createPage } = await import('../../js/page.js');
        const host = t.stage('<div><main id="pb-body"><h2>Orders</h2><p>Row one</p><button>Inside</button></main></div>');
        await t.load(host);
        const body = host.querySelector('#pb-body');
        const before = body.getBoundingClientRect();
        let cls = 0;
        const po = new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) cls += e.value; });
        po.observe({ type: 'layout-shift', buffered: false });
        const page = createPage({ body, delay: 80, minTime: 200 });
        const ov = body.parentElement;
        t.eq(ov.localName, 'pk-loading-overlay'); await t.load(host);
        const same = () => { const r = body.getBoundingClientRect(); return r.x === before.x && r.y === before.y && r.width === before.width && r.height === before.height; };
        t.ok(same(), 'wrapping does not move the body');
        const fast = page.begin('Quick'); await wait(20); t.eq(body.getAttribute('aria-busy'), 'true'); fast(); await wait(140);
        t.ok(getComputedStyle(ov.part('overlay')).display === 'none', 'an action shorter than the delay never shows the overlay'); t.ok(!body.hasAttribute('aria-busy'));
        const slow = page.begin('Saving <b>x</b>'); await wait(30); t.ok(getComputedStyle(ov.part('overlay')).display === 'none', 'not yet, inside the delay');
        await wait(90); t.ok(getComputedStyle(ov.part('overlay')).display === 'flex', 'shown after the delay'); t.eq(getComputedStyle(ov.part('overlay')).display, 'flex');
        t.eq(ov.part('label').textContent, 'Saving <b>x</b>', 'the label is text'); t.eq(ov.part('label').children.length, 0);
        t.ok(ov.part('overlay').getAttribute('aria-live') === 'polite' && ov.part('overlay').getAttribute('role') === 'status', 'announced politely');
        t.ok(same(), 'showing the overlay moves nothing');
        slow(); await wait(20); t.ok(getComputedStyle(ov.part('overlay')).display === 'flex', 'still shown inside the minimum time'); await wait(260); t.ok(getComputedStyle(ov.part('overlay')).display === 'none', 'hidden after the minimum time');
        await wait(50); po.disconnect(); t.ok(cls < 0.001, `layout shift while the overlay showed and hid: ${cls}`);
        page.destroy(); t.ok(body.parentElement === host.firstElementChild, 'destroy puts the body back'); t.ok(!host.querySelector('pk-loading-overlay'));
    }],

    ['page busy: overlapping actions keep the overlay up until the last one finishes; a rejection releases only its own token', async t => {
        const { createPage } = await import('../../js/page.js');
        const host = t.stage('<pk-alert id="pb-alert" hidden></pk-alert><div><main id="pb2"><button>Inside</button></main></div>');
        await t.load(host);
        const page = createPage({ body: host.querySelector('#pb2'), alert: host.querySelector('#pb-alert'), delay: 0, minTime: 0 });
        const ov = host.querySelector('pk-loading-overlay'); await t.load(host);
        let endA; const a = page.busy(() => new Promise(r => { endA = r; }), 'First');
        let endB; const b = page.busy(() => new Promise(r => { endB = r; }), 'Second'); await t.settle();
        t.ok(ov.busy); t.eq(ov.part('label').textContent, 'Second'); t.ok(ov.part('content').inert);
        endB(); await b; await t.settle(); t.ok(ov.busy, 'the first is still running'); t.eq(ov.part('label').textContent, 'First');
        await page.busy(async () => { throw new Error('boom'); }, 'Bad').catch(() => { /* the case only checks the token */ }); await t.settle(); t.ok(ov.busy, 'the failure released only its own token');
        t.eq(host.querySelector('#pb-alert').kind, 'danger');
        endA(); await a; await t.settle(); t.ok(!ov.busy && !ov.part('content').inert, 'idle after the last');
        page.destroy();
    }],

    ['tasks: a task toast is composed from pk-toast, text and pk-progress, updated in place, cancellable with Retry after a failure, and sits at the bottom end', async t => {
        const { createTasks } = await import('../../js/tasks.js');
        const host = t.stage('<div></div>');
        const tasks = createTasks({ container: host, concurrency: 1, doneDelay: 60, load: el => t.load(el) });
        let g; const gate = () => new Promise((r, no) => { g = { r, no }; });
        let attempts = 0;
        const h = tasks.run({ title: 'Import <b>x</b>', details: 'Reading', cancellable: true, run: async ctx => { ctx.progress(30); await gate(); } });
        const queued = tasks.run({ title: 'Second', retry: true, run: async () => { if (++attempts === 1) throw new Error('secret detail'); } });
        await t.load(host); await t.settle(); await wait(300);
        const stack = host.querySelector('pk-toast-stack[position="bottom-end"]'); t.ok(stack, 'a bottom-end stack');
        const toasts = [...stack.querySelectorAll('pk-toast')]; t.eq(toasts.length, 2);
        const [a, b] = toasts;
        t.eq(a.heading, 'Import <b>x</b>'); t.eq(a.querySelector('b'), null, 'the title is text, never markup');
        t.eq(a.duration, 0); t.eq(a.querySelector('pk-progress').value, 30); t.ok(!a.querySelector('pk-progress').indeterminate);
        t.eq(b.querySelector('pk-progress').part('label').textContent, 'Queued');
        const r = a.getBoundingClientRect(); t.ok(r.right <= innerWidth && r.bottom <= innerHeight && r.left > innerWidth / 3, 'at the bottom end, inside the viewport');
        t.ok(a.noClose && getComputedStyle(a.part('close')).display === 'none', 'a running toast has no close button');
        t.eq(host.querySelectorAll('pk-toast').length, 2); a.querySelector('pk-button').click(); await t.settle();
        t.eq(h.state, 'cancelled'); t.ok(a.isConnected, 'the toast stays to say cancelled'); t.eq(a.kind, 'warning');
        await h.promise; await wait(150); t.ok(!a.isConnected, 'and goes shortly after');
        const rb = await queued.promise; t.eq(rb.state, 'failed'); await t.settle();
        t.eq(b.kind, 'danger'); t.eq(b.querySelector('div').textContent, 'This task failed. Try again, or check the log.', 'the raw error message is not shown');
        b.querySelector('pk-button').click(); await t.settle(); await wait(50);
        t.ok(!b.isConnected, 'Retry replaces the failed toast'); t.eq(attempts, 2);
        tasks.destroy(); t.ok(!host.querySelector('pk-toast-stack'), 'destroy removes the stack it created');
    }],

    ['tasks: 100 run, complete, fail, cancel and dismiss cycles leave no toast, node or timer', async t => {
        const { createTasks } = await import('../../js/tasks.js');
        const host = t.stage('<div></div>');
        const tasks = createTasks({ container: host, doneDelay: 5, load: el => t.load(el) });
        const open = new Set(); const st = window.setTimeout, ct = window.clearTimeout;
        window.setTimeout = (fn, ms, ...a) => { const id = st(() => { open.delete(id); fn(...a); }, ms); open.add(id); return id; };
        window.clearTimeout = id => { open.delete(id); ct(id); };
        try {
            for (let i = 0; i < 100; i++) {
                const k = i % 4;
                const x = tasks.run({ title: `t${i}`, cancellable: k === 2, timeout: k === 3 ? 30 : 0, run: async ctx => { ctx.progress(1, 2); ctx.details('x'); if (k === 1) throw new Error('boom'); if (k >= 2) await new Promise(() => {}); } });
                if (k === 2) x.cancel();
                await x.promise;
                if (i === 0) await t.load(host); // pk-toast loads on demand: wait for it, so dismiss() exists when the case runs alone
                if (k === 1 || k === 3) for (const e of host.querySelectorAll('pk-toast')) e.dismiss('close');
                if (i % 10 === 9) await wait(20);
            }
            await wait(50);
            t.eq(host.querySelectorAll('pk-toast').length, 0, 'no toast is left');
            t.eq(host.querySelector('pk-toast-stack').children.length, 0);
            t.eq(open.size, 0, `${open.size} timers are pending`);
            tasks.destroy();
            t.eq(host.querySelectorAll('*').length, 1, 'only the stage div is left');
        } finally { window.setTimeout = st; window.clearTimeout = ct; }
    }],
    ['glass surfaces (#1814): solid by default, frosted and tinted when a theme sets the surface tokens, solid again without them', async t => {
        const glass = [['<pk-dialog heading="G">x</pk-dialog>', 'dialog', '::before'], ['<pk-command-palette></pk-command-palette>', 'dialog', '::before'], ['<pk-drawer heading="G">x</pk-drawer>', 'panel', '::before'],
            ['<pk-popover heading="G"><button slot="trigger">Open</button>x</pk-popover>', 'panel', null], ['<pk-dropdown><button slot="trigger">Open</button></pk-dropdown>', 'menu', null], ['<pk-navbar sticky></pk-navbar>', null, '::before']];
        for (const [html, part, pseudo] of glass) {
            const el = await t.mount(html), box = part ? el.part(part) : el, name = el.localName;
            const filter = () => getComputedStyle(box, pseudo).backdropFilter, bg = () => getComputedStyle(box).backgroundColor;
            const solid = bg();
            t.eq(filter(), 'none', `${name}: no blur by default`);
            el.style.setProperty('--surface-blur', '8px'); el.style.setProperty('--surface-tint', 'rgba(0, 0, 0, 0.5)'); await t.settle();
            t.ok(filter().includes('blur(8px)'), `${name}: the theme's blur reaches the surface (${filter()})`);
            t.eq(bg(), 'rgba(0, 0, 0, 0.5)', `${name}: the tint replaces the solid colour`);
            el.style.removeProperty('--surface-blur'); el.style.removeProperty('--surface-tint'); await t.settle();
            t.eq(bg(), solid, `${name}: solid again`); t.eq(filter(), 'none', `${name}: no blur again`);
        }
    }],
];

// Issue 837: the card-menu pattern (PkCardMenu) is a pk-dropdown whose trigger is an icon pk-button inside the display: contents span the Blazor wrapper adds (a span cannot take focus). The button's real <button> is in its shadow root, so the
// focus the dropdown gives back must land inside it (walking shadow roots), not on the body.
const deepActive = () => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a; };
const cardMenu = '<pk-dropdown placement="bottom-end"><span slot="trigger" class="u-contents"><pk-button variant="ghost" size="mini" icon icon-name="more" label="Orders actions"></pk-button></span><pk-menu-item value="export">Export</pk-menu-item><pk-menu-item value="archive">Archive</pk-menu-item></pk-dropdown>';
overlaysCases.push(
    ['dropdown with a pk-button trigger: Escape returns focus to the button inside it (issue 837)', async t => {
        const el = await t.mount(cardMenu); const btn = el.querySelector('pk-button');
        btn.focus(); await t.settle(); const inner = deepActive(); t.eq(inner?.localName, 'button', 'the trigger takes focus');
        t.key(inner, 'ArrowDown'); await t.settle(); t.ok(el.open, 'opens');
        t.eq(document.activeElement, el.querySelector('pk-menu-item'), 'first item focused');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await t.settle();
        t.ok(!el.open, 'closed'); t.eq(deepActive(), inner, 'focus is back on the real button, not the body');
    }],
    ['dropdown with a pk-button trigger: choosing an item returns focus to the button inside it (issue 837)', async t => {
        const el = await t.mount(cardMenu); const btn = el.querySelector('pk-button');
        btn.focus(); await t.settle(); const inner = deepActive();
        t.key(inner, 'ArrowDown'); await t.settle();
        const items = el.querySelectorAll('pk-menu-item'); t.key(items[0], 'ArrowDown'); await t.settle();
        t.key(items[1], 'Enter'); await t.settle();
        t.ok(!el.open, 'closed'); t.eq(deepActive(), inner, 'focus is back on the real button, not the body');
    }],
);

// Issues 839 and 840: a trigger slot that holds a wrapper (the span Blazor adds) must still give focus back, and carry aria-haspopup/aria-expanded, on the real control inside it.
overlaysCases.push(
    ['popover with a wrapper-span trigger: Escape returns focus to the button inside it (issue 839)', async t => {
        const el = await t.mount('<pk-popover heading="Info"><span slot="trigger" class="u-contents"><button>Info</button></span><button id="in">Inside</button></pk-popover>');
        const btn = el.querySelector('span button'); btn.focus(); btn.click(); await t.settle(); t.ok(el.open, 'opens');
        el.querySelector('#in').focus();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await t.settle();
        t.ok(!el.open, 'closed'); t.eq(document.activeElement, btn, 'focus is back on the real button, not the body');
    }],
    ['dropdown and popover with a wrapper-span trigger: aria-haspopup and aria-expanded sit on the real control (issue 840)', async t => {
        const host = await t.mount('<div><pk-dropdown><span slot="trigger" class="u-contents"><button>Actions</button></span><pk-menu-item>Edit</pk-menu-item></pk-dropdown><pk-popover><span slot="trigger" class="u-contents"><button>Info</button></span>Body</pk-popover></div>');
        for (const [el, popup] of [[host.querySelector('pk-dropdown'), 'menu'], [host.querySelector('pk-popover'), 'dialog']]) {
            const btn = el.querySelector('button'), wrap = el.querySelector('span');
            t.eq(btn.getAttribute('aria-haspopup'), popup, `${el.localName}: haspopup on the button`); t.eq(btn.getAttribute('aria-expanded'), 'false', `${el.localName}: collapsed on the button`);
            t.ok(!wrap.hasAttribute('aria-haspopup') && !wrap.hasAttribute('aria-expanded'), `${el.localName}: none on the wrapper`);
            el.open = true; await t.settle(); t.eq(btn.getAttribute('aria-expanded'), 'true', `${el.localName}: expanded on the button`);
        }
    }],
);


// Issue 728: pk-card-menu is the element behind the card-menu pattern: the dropdown's keyboard and focus return come through it, its open prop follows the menu, and pk-select from an item reaches the host.
const mountDeep = async (t, html) => { const el = await t.mount(html); await t.load(el.shadowRoot); return el; }; // the element's own shadow tree holds a dropdown and a button: define them too, so the case passes on its own (#1156)
overlaysCases.push(
    ['card-menu: opens from the keyboard, an item raises pk-select at the host once, the menu closes and focus returns to the real button; Escape does the same (issue 728)', async t => {
        const el = await mountDeep(t, '<pk-card-menu label="Orders actions"><pk-menu-item value="export">Export</pk-menu-item><pk-menu-item value="archive">Archive</pk-menu-item></pk-card-menu>');
        const picks = []; el.addEventListener('pk-select', e => picks.push(e.detail.value));
        const btn = el.part('button'); btn.focus(); await t.settle(); const inner = deepActive(); t.eq(inner?.localName, 'button', 'the trigger takes focus');
        t.key(inner, 'ArrowDown'); await t.settle(); t.ok(el.open, 'open follows the dropdown'); t.eq(document.activeElement, el.querySelector('pk-menu-item'), 'first item focused');
        t.key(el.querySelector('pk-menu-item'), 'ArrowDown'); await t.settle(); t.key(el.querySelectorAll('pk-menu-item')[1], 'Enter'); await t.settle();
        t.eq(picks.join(), 'archive', 'one pk-select with the value'); t.ok(!el.open, 'closed'); t.eq(deepActive(), inner, 'focus is back on the real button');
        t.key(inner, 'ArrowDown'); await t.settle(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await t.settle();
        t.ok(!el.open, 'Escape closes'); t.eq(deepActive(), inner, 'focus is back on the real button after Escape');
    }],
    ['card-menu: the open prop opens and closes the menu, and a click on the button toggles it and keeps open in step (issue 728)', async t => {
        const el = await mountDeep(t, '<pk-card-menu icon-name="settings" placement="bottom-start"><pk-menu-item value="a">A</pk-menu-item></pk-card-menu>');
        const dd = el.part('menu'); t.eq(dd.placement, 'bottom-start', 'placement reaches the dropdown'); t.eq(el.part('button').iconName, 'settings', 'iconName reaches the button');
        el.open = true; await t.settle(); t.ok(dd.open, 'open=true opens the dropdown');
        el.part('button').click(); await t.settle(); t.ok(!dd.open && !el.open, 'a click on the button closes it and open follows');
        el.part('button').click(); await t.settle(); t.ok(dd.open && el.open, 'a click opens it and open follows');
        el.open = false; await t.settle(); t.ok(!dd.open, 'open=false closes the dropdown');
    }],
);

// Issue 1810: not-yet-upgraded overlays take no room (an iframe with no script never upgrades them); a defined closed drawer takes none either.
overlaysCases.push(
    ['drawer, dialog and popover before upgrade: their content takes no room, a docked drawer keeps its place, a popover keeps its trigger; a defined closed drawer takes none (#1810)', async t => {
        const host = t.stage('');
        const f = document.createElement('iframe'); f.title = 'no script'; f.style.width = '800px'; f.style.height = '600px'; f.style.border = '0';
        const loaded = new Promise(r => f.addEventListener('load', r, { once: true }));
        f.srcdoc = `<!DOCTYPE html><html lang="en"><head><link rel="stylesheet" href="${new URL('../../plainkit.css', import.meta.url).href}"></head><body><pk-drawer id="d" heading="Cart"><p>Item one</p><p>Item two</p></pk-drawer><pk-dialog id="g" heading="Hi"><p>Body</p></pk-dialog><pk-popover id="p"><button slot="trigger" id="trig">Open</button><p id="pb">Pop body</p></pk-popover><pk-drawer id="k" docked heading="Inspector"><p>Docked body</p></pk-drawer></body></html>`;
        host.append(f);
        await loaded;
        const d = f.contentDocument, h = id => d.getElementById(id).getBoundingClientRect().height;
        t.ok(!f.contentWindow.customElements.get('pk-drawer'), 'nothing upgrades in the frame');
        t.eq(h('d'), 0, 'an unupgraded drawer takes no room');
        t.eq(h('g'), 0, 'an unupgraded dialog takes no room');
        t.eq(h('pb'), 0, 'the popover body takes no room');
        t.ok(h('trig') > 0, 'the popover trigger keeps its place');
        t.ok(h('k') > 0, 'a docked drawer keeps its place');
        const el = await t.mount('<pk-drawer heading="Cart"><p>Item one</p><p>Item two</p></pk-drawer>'); await t.settle();
        t.eq(Math.round(el.getBoundingClientRect().height), 0, 'once defined, a closed drawer still takes no room');
    }],

    ['drawer resizable (#2229): the handle sits on the inner edge and the keyboard and a drag change the width, within min and max', async t => {
        for (const [side, grow] of [['right', 'ArrowLeft'], ['left', 'ArrowRight']]) {
            const el = await t.mount(`<pk-drawer side="${side}" heading="Filters" resizable min-width="300" max-width="500">Body</pk-drawer>`);
            el.open = true; await t.settle(); await new Promise(r => setTimeout(r, 250));
            const panel = el.part('panel'), handle = el.part('resize'), got = [];
            el.addEventListener('pk-width-change', e => got.push(e.detail.width));
            const p = panel.getBoundingClientRect(), h = handle.getBoundingClientRect();
            t.ok(Math.abs(side === 'right' ? h.left - p.left : p.right - h.right) <= 2 && Math.abs(h.height - p.height) <= 2, `${side}: the handle runs the full inner edge`);
            const press = key => handle.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
            const width = () => Math.round(panel.getBoundingClientRect().width);
            press('Home'); await t.settle(); t.eq(width(), 300, `${side}: Home is the minimum`);
            press(grow); await t.settle(); t.eq(width(), 316, `${side}: the arrow toward the page widens`);
            press('End'); await t.settle(); t.eq(width(), 500, `${side}: End is the maximum`);
            press('Home'); await t.settle();
            const x = handle.getBoundingClientRect().left + 3, dir = side === 'right' ? -1 : 1;
            const at = (type, clientX) => handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX, clientY: 100 }));
            at('pointerdown', x); at('pointermove', x + dir * 80); at('pointerup', x + dir * 80); await t.settle();
            t.eq(width(), 380, `${side}: dragging 80px widens by 80px`);
            t.eq(got.at(-1), 380, `${side}: the event carries the width`);
            t.eq(handle.getAttribute('aria-valuenow'), '380');
            el.open = false; el.remove();
        }
    }],

    ['drawer resizable (#2229): a saved width is restored, also when the drawer starts open', async t => {
        localStorage.setItem('pk-drawer-w:case-2229', '420');
        const el = await t.mount('<pk-drawer open heading="Filters" resizable resize-key="case-2229">Body</pk-drawer>');
        await new Promise(r => setTimeout(r, 250));
        t.eq(Math.round(el.part('panel').getBoundingClientRect().width), 420);
        el.open = false; localStorage.removeItem('pk-drawer-w:case-2229');
    }],
);
