// Browser cases for pk-tray (issue: pk-tray for the tool dock, spec 2026-10-08). Same contract as cases.js: [name, async (t) => void].
// Every layout expectation is a measurement in a sample frame (the same srcdoc the gallery uses): the viewport the tray pins to is the frame's.
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what) => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await wait(50); } throw new Error(`timed out waiting for ${what}`); };

async function frame(t, html, width, height = 600, dir = '') {
    const { sampleDoc } = await import('../../site/gallery/frame.js');
    const host = t.stage('');
    const f = document.createElement('iframe');
    f.title = 'sample'; f.style.width = `${width}px`; f.style.height = `${height}px`; f.style.border = '0';
    const loaded = new Promise(r => f.addEventListener('load', r, { once: true }));
    host.append(f); f.srcdoc = sampleDoc(dir ? `<div dir="${dir}">${html}</div>` : html); await loaded;
    const win = f.contentWindow;
    await until(() => win.customElements.get('pk-tray') && win.customElements.get('pk-button'), 'the tray elements to be defined in the frame');
    await t.settle(); await wait(60);
    const doc = f.contentDocument;
    await landed(doc);
    return { doc, win, tray: doc.querySelector('pk-tray'), launcher: () => doc.querySelector('pk-tray').part('launcher'), panel: () => doc.querySelector('pk-tray').part('panel') };
}
// The entry slide is a CSS animation: a rectangle is read once every animation in the frame has finished.
const landed = async doc => { for (const el of doc.querySelectorAll('pk-tray')) await Promise.all(el.part('panel').getAnimations().map(a => a.finished.catch(() => {}))); await wait(30); };
const rect = e => e.getBoundingClientRect();
const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;
const win = doc => doc.defaultView;
const press = (win, doc, init) => doc.dispatchEvent(new win.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));

const PEEK = (attrs = '') => `<pk-tray label="Tools" launcher-label="Open tools" launcher-variant="peek" ${attrs}><pk-button slot="peek" id="main-action" size="mini">Apply</pk-button><p id="row1">First row</p></pk-tray>`;
const PAGE = '<button id="page-btn">Page button</button><div id="tall" data-tall></div>';
const TRAY = (attrs = '', body = '<p id="row1">First row</p>') => `<pk-tray label="Tools" launcher-label="Open tools" ${attrs}>${body}</pk-tray>`;

export const trayCases = [
    ['tray: defaults; closed it draws only the launcher, at the bottom end of the viewport', async t => {
        const { tray, win, launcher, panel } = await frame(t, TRAY(), 800, 600);
        t.eq(tray.open, false); t.eq(tray.size, 'medium'); t.eq(tray.edge, 'bottom'); t.eq(tray.sizes, false);
        t.eq(getComputedStyle(panel()).display, 'none', 'the panel is not drawn while closed');
        const l = rect(launcher());
        t.ok(l.width > 0 && l.right <= win.innerWidth + 1 && l.bottom <= win.innerHeight + 1, 'the launcher is on screen');
        t.ok(near(l.right, win.innerWidth - 12, 6) && near(l.bottom, win.innerHeight - 12, 6), 'bottom end corner');
        t.eq(launcher().shadowRoot.querySelector('button').getAttribute('aria-pressed'), 'false');
        t.eq(panel().getAttribute('aria-label'), 'Tools');
    }],

    ['tray: bottom edge, the three sizes are 25, 40 and 65 percent of the viewport height and the panel spans the width, flush with the bottom', async t => {
        const { tray, win, panel } = await frame(t, TRAY('open'), 800, 600);
        for (const [size, share] of [['small', 0.25], ['medium', 0.4], ['large', 0.65]]) {
            tray.size = size; await t.settle(); await wait(260);
            const r = rect(panel());
            t.ok(near(r.height, win.innerHeight * share, 2), `${size}: height ${r.height} is ${share} of ${win.innerHeight}`);
            t.ok(near(r.left, 0) && near(r.right, win.innerWidth) && near(r.bottom, win.innerHeight), `${size}: full width, flush bottom`);
            t.eq(tray.getAttribute('size'), size, 'size is reflected');
        }
    }],

    ['tray: it stays pinned to the viewport after the page scrolls, and the page behind is not inert: a page button under no part of the tray is clickable', async t => {
        const { doc, win, tray, panel } = await frame(t, `${PAGE}${TRAY('open')}`, 800, 600);
        doc.querySelector('#tall').style.height = '3000px';
        let clicks = 0; doc.querySelector('#page-btn').addEventListener('click', () => clicks++);
        win.scrollTo(0, 800); await t.settle(); await wait(60);
        t.ok(win.scrollY > 700, 'the page scrolled');
        t.ok(near(rect(panel()).bottom, win.innerHeight), 'the panel is still at the bottom of the viewport');
        t.ok(!tray.hasAttribute('inert') && !doc.body.hasAttribute('inert') && !doc.querySelector('#page-btn').closest('[inert]'), 'nothing is inert');
        win.scrollTo(0, 0); await t.settle();
        const b = rect(doc.querySelector('#page-btn'));
        t.eq(doc.elementFromPoint(b.left + 5, b.top + 5), doc.querySelector('#page-btn'), 'the page button is reachable above the panel');
        doc.querySelector('#page-btn').click();
        t.eq(clicks, 1, 'and clickable');
    }],

    ['tray: top, start and end edges pin to their side; end is the left side in a right-to-left page', async t => {
        const top = await frame(t, TRAY('open edge="top"'), 800, 600);
        let r = rect(top.panel());
        t.ok(near(r.top, 0) && near(r.left, 0) && near(r.right, 800) && near(r.height, 240, 2), `top: ${JSON.stringify(r)}`);
        const end = await frame(t, TRAY('open edge="end" size="small"'), 800, 600);
        r = rect(end.panel());
        t.ok(near(r.right, 800) && near(r.top, 0) && near(r.bottom, 600), 'end (ltr): right side, full height');
        const rem = parseFloat(getComputedStyle(end.doc.documentElement).fontSize) || 16;
        t.ok(near(r.width, 20 * rem, 2), `small width is 20rem (${20 * rem}), got ${r.width}`);
        const start = await frame(t, TRAY('open edge="start"'), 800, 600);
        r = rect(start.panel());
        t.ok(near(r.left, 0) && near(r.top, 0) && near(r.bottom, 600), 'start (ltr): left side');
        t.ok(near(r.width, 28 * rem, 2), `medium width is 28rem (${28 * rem}), got ${r.width}`);
        const rtl = await frame(t, TRAY('open edge="start"'), 800, 600, 'rtl');
        r = rect(rtl.panel());
        t.ok(near(r.right, 800), 'start (rtl): the right side');
        t.ok(rect(rtl.launcher()).left < 100 || rect(rtl.launcher()).right > 700, 'the launcher is in a corner');
    }],

    ['tray: the launcher floats above the open panel and the content scrolls clear of it', async t => {
        const rows = Array.from({ length: 60 }, (_, i) => `<p class="row">Row ${i}</p>`).join('');
        const { doc, tray, panel, launcher } = await frame(t, TRAY('open', rows), 800, 600);
        const l = rect(launcher()), p = rect(panel());
        t.ok(l.top >= p.top && l.bottom <= p.bottom && l.right <= p.right, 'the launcher sits inside the panel box, at its bottom end');
        const hit = doc.elementFromPoint(l.left + l.width / 2, l.top + l.height / 2);
        t.eq(hit, tray, 'and it is the top element there (the tray host, retargeted)');
        const body = tray.part('body');
        t.ok(body.scrollHeight > body.clientHeight + 50, 'long content scrolls inside the panel');
        body.scrollTop = body.scrollHeight; await t.settle();
        const last = rect(tray.querySelector('.row:last-child'));
        t.ok(last.bottom <= l.top + 0.5, `the last row (bottom ${last.bottom}) ends above the launcher (top ${l.top})`);
    }],

    ['tray: the launcher opens it and focus moves into the panel; Close and Escape return focus to the launcher; pk-open and pk-close carry the reason', async t => {
        const { doc, win, tray, launcher } = await frame(t, `${PAGE}${TRAY('sizes')}`, 800, 600);
        const seen = []; tray.addEventListener('pk-open', e => seen.push(['open', e.detail.reason])); tray.addEventListener('pk-close', e => seen.push(['close', e.detail.reason]));
        launcher().click(); await t.settle();
        t.eq(tray.open, true); t.ok(tray.hasAttribute('open'), 'open is reflected');
        t.eq(launcher().shadowRoot.querySelector('button').getAttribute('aria-pressed'), 'true');
        t.ok(tray.shadowRoot.activeElement && tray.part('header').contains(tray.shadowRoot.activeElement), 'focus moved to the first control in the panel');
        tray.part('close').click(); await t.settle();
        t.eq(tray.open, false); t.eq(tray.shadowRoot.activeElement, launcher(), 'Close returns focus to the launcher');
        launcher().click(); await t.settle();
        tray.part('close').focus();
        tray.part('panel').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })); await t.settle();
        t.eq(tray.open, false, 'Escape inside closes'); t.eq(tray.shadowRoot.activeElement, launcher(), 'and focus returns to the launcher');
        t.eq(JSON.stringify(seen), JSON.stringify([['open', 'launcher'], ['close', 'close'], ['open', 'launcher'], ['close', 'escape']]));
    }],

    ['tray: Escape outside the panel is not taken; a page keydown handler still sees it', async t => {
        const { doc, win, tray } = await frame(t, `${PAGE}${TRAY('open')}`, 800, 600);
        const seen = []; doc.addEventListener('keydown', e => seen.push(e.key));
        const btn = doc.querySelector('#page-btn'); btn.focus();
        btn.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })); await t.settle();
        t.eq(tray.open, true, 'a page-level Escape leaves the tray open'); t.eq(seen.length, 1);
    }],

    ['tray: pk-close is cancelable, the tray stays open and the launcher reads open again', async t => {
        const { tray, launcher } = await frame(t, TRAY('open'), 800, 600);
        tray.addEventListener('pk-close', e => e.preventDefault());
        launcher().click(); await t.settle();
        t.eq(tray.open, true, 'a vetoed close keeps it open');
        t.eq(launcher().shadowRoot.querySelector('button').getAttribute('aria-pressed'), 'true', 'the launcher did not stay flipped');
    }],

    ['tray: the hotkey toggles it from anywhere and leaves focus where it was; no hotkey, no toggle; removing the tray removes the listener', async t => {
        const { doc, win, tray } = await frame(t, `${PAGE}${TRAY('hotkey="Ctrl+`"')}`, 800, 600);
        const btn = doc.querySelector('#page-btn'); btn.focus();
        press(win, doc, { key: '`', ctrlKey: true }); await t.settle();
        t.eq(tray.open, true, 'opened'); t.eq(doc.activeElement, btn, 'focus stayed on the page button');
        press(win, doc, { key: '`', ctrlKey: true }); await t.settle();
        t.eq(tray.open, false, 'closed'); t.eq(doc.activeElement, btn);
        press(win, doc, { key: '`' }); await t.settle();
        t.eq(tray.open, false, 'the modifier is required');
        t.ok(/Ctrl\+`/.test(tray.part('launcher').getAttribute('title')), 'the launcher names the chord');
        tray.hotkey = ''; press(win, doc, { key: '`', ctrlKey: true }); await t.settle();
        t.eq(tray.open, false, 'an empty hotkey is off');
        tray.hotkey = 'Ctrl+`'; tray.remove(); press(win, doc, { key: '`', ctrlKey: true }); await t.settle();
        t.eq(tray.open, false, 'a removed tray ignores it');
    }],

    ['tray: the built-in size choice shows the size, changing it fires pk-size-change and resizes the panel; the choice is hidden unless sizes is set', async t => {
        const { tray, win, panel } = await frame(t, TRAY('open sizes'), 800, 600);
        const sizes = tray.part('sizes');
        t.ok(rect(sizes).width > 0, 'the size choice is drawn');
        const buttons = [...sizes.querySelectorAll('pk-button')];
        t.eq(buttons.map(b => b.pressed).join(), 'false,true,false', 'medium is pressed');
        let got = null; tray.addEventListener('pk-size-change', e => { got = e.detail.size; });
        let leaked = 0; tray.addEventListener('pk-toggle', () => leaked++);
        buttons[2].click(); await t.settle(); await wait(260);
        t.eq(got, 'large'); t.eq(tray.size, 'large');
        t.ok(near(rect(panel()).height, win.innerHeight * 0.65, 2), 'the panel grew');
        t.eq(leaked, 0, 'the internal pk-toggle does not leave the element');
        tray.sizes = false; await t.settle();
        t.eq(rect(sizes).width, 0, 'hidden when sizes is off');
    }],

    ['tray: on a phone the bottom panel leaves the launcher reachable and the end panel fills the width above it', async t => {
        const a = await frame(t, TRAY('open size="large"'), 375, 667);
        let r = rect(a.panel());
        t.ok(near(r.width, 375) && near(r.bottom, 667), 'bottom: full width');
        t.ok(r.top >= 0 && r.height <= 667 - 44 - 24 + 1, `bottom: leaves room (height ${r.height})`);
        const b = await frame(t, TRAY('open edge="end"'), 375, 667);
        r = rect(b.panel());
        const l = rect(b.launcher());
        t.ok(near(r.width, 375) && near(r.left, 0), `end: fills the width (${r.left}, ${r.width}; inner ${b.win.innerWidth})`);
        t.ok(r.bottom <= l.top + 0.5, `end: the panel (bottom ${r.bottom}) stops above the launcher (top ${l.top})`);
        t.ok(l.width >= 44 || rect(b.launcher()).height >= 24, 'the launcher is a real target');
    }],

    ['tray: a custom height overrides the size, and the header title, trailing slot and Close share one row', async t => {
        const { tray, panel } = await frame(t, TRAY('open sizes', '<p>x</p>').replace('<p>x</p>', '<button slot="trailing" id="extra">Extra</button><p>x</p>'), 800, 600);
        tray.style.setProperty('--pk-tray-height', '100px');
        await t.settle();
        t.ok(near(rect(panel()).height, 100, 1), 'height follows --pk-tray-height');
        const h = tray.part('header');
        const title = rect(tray.part('title')), extra = rect(tray.querySelector('#extra')), close = rect(tray.part('close'));
        t.ok(near(title.top + title.height / 2, close.top + close.height / 2, 6) && near(extra.top + extra.height / 2, close.top + close.height / 2, 6), 'one row');
        t.ok(extra.right <= close.left + 1 && rect(tray.part('sizes')).right <= close.left + 1, 'Close is last');
        t.ok(h.getBoundingClientRect().height < 60, 'the header is compact');
    }],
    ['tray launcher-variant="icon" (#1908): the launcher is a bare circle about the icon size (padding hook honoured by the mini button), transparent while closed and filled while open, and the inset hooks move it', async t => {
        const { doc, tray, launcher } = await frame(t, '<pk-tray label="Help" launcher-label="Help" launcher-variant="icon"><pk-icon slot="launcher" name="search"></pk-icon><p>Help content.</p></pk-tray>', 900, 600);
        const l = launcher(), ctl = () => l.shadowRoot.querySelector('[part="control"]'), cs = () => getComputedStyle(ctl()), icon = doc.querySelector('pk-icon');
        const box = rect(ctl()), ib = rect(icon);
        t.ok(box.width <= ib.width + 14 && box.height <= ib.height + 14, `the closed launcher is about the icon (${Math.round(box.width)}x${Math.round(box.height)} around ${Math.round(ib.width)}x${Math.round(ib.height)})`);
        t.ok(cs().borderTopColor === 'rgba(0, 0, 0, 0)' && cs().backgroundColor === 'rgba(0, 0, 0, 0)', `closed: no border and a transparent fill (${cs().borderTopColor}, ${cs().backgroundColor})`);
        t.ok(parseFloat(cs().borderTopLeftRadius) >= box.height / 2 - 1, `the launcher is a circle (radius ${cs().borderTopLeftRadius} on ${Math.round(box.height)}px)`);
        const to = rect(l); t.ok(near(win(doc).innerWidth - to.right, 12, 4) && near(win(doc).innerHeight - to.bottom, 12, 4), `by default it sits one --space-3 from the corner (${Math.round(win(doc).innerWidth - to.right)}, ${Math.round(win(doc).innerHeight - to.bottom)})`);
        tray.style.setProperty('--pk-tray-launcher-padding', '12px'); await wait(60); t.ok(rect(ctl()).width >= ib.width + 22, `--pk-tray-launcher-padding reaches the mini button (${Math.round(rect(ctl()).width)}px around ${Math.round(ib.width)}px)`); tray.style.removeProperty('--pk-tray-launcher-padding'); await wait(60);
        l.click(); await wait(80); await landed(doc);
        t.ok(tray.open && cs().backgroundColor !== 'rgba(0, 0, 0, 0)', `open (by a click): the launcher is filled (${cs().backgroundColor}, pressed ${l.hasAttribute('pressed')})`);
        l.click(); await wait(80);
        tray.style.setProperty('--pk-tray-launcher-inset-block-end', '40px'); tray.style.setProperty('--pk-tray-launcher-inset-inline-end', '30px'); await wait(60);
        const moved = rect(l); t.ok(near(win(doc).innerWidth - moved.right, 30, 4) && near(win(doc).innerHeight - moved.bottom, 40, 4), `the inset hooks move it (${Math.round(win(doc).innerWidth - moved.right)}, ${Math.round(win(doc).innerHeight - moved.bottom)})`);
        t.ok(l.getAttribute('label') === 'Help' || l.getAttribute('aria-label') === 'Help', 'the launcher keeps its name');
    }],
    ['tray launcher-variant="icon" (#1970): the corner radius is never a percentage: square icon stays a circle, a wider slotted glyph or padding gives a pill, not an ellipse', async t => {
        const { doc, tray, launcher } = await frame(t, '<pk-tray label="Help" launcher-label="Help" launcher-variant="icon"><pk-icon slot="launcher" name="search"></pk-icon><p>Help content.</p></pk-tray>', 900, 600);
        const ctl = () => launcher().shadowRoot.querySelector('[part="control"]'), check = what => {
            const b = rect(ctl()), br = getComputedStyle(ctl()).borderTopLeftRadius;
            t.ok(br.indexOf('%') < 0 ? parseFloat(br) >= Math.min(b.width, b.height) / 2 - 1 : Math.abs(b.width - b.height) < 0.5, what + ': radius ' + br + ' on ' + b.width.toFixed(0) + 'x' + b.height.toFixed(0) + ' is a circle (square) or a pill, never a percentage ellipse');
        };
        check('default');
        const icon = doc.querySelector('pk-icon'); icon.style.inlineSize = '56px'; await wait(60); check('with a wide slotted icon (' + Math.round(rect(ctl()).width) + 'px wide)');
        tray.style.setProperty('--pk-tray-launcher-padding', '12px 24px'); await wait(60); check('with a wider padding');
    }],
    ['tray launcher-variant="peek" (#2253): closed it is a strip on the bottom edge (handle, peek slot), the body is inert, no launcher', async t => {
        const { doc, win, tray, panel, launcher } = await frame(t, PAGE + PEEK(), 400, 700);
        const h = tray.part('handle'), p = rect(panel());
        const hc = h.shadowRoot.querySelector('[part=control]'); t.eq(hc.tagName, 'BUTTON', 'the handle control is a native button (Enter and Space activate it)');
        t.ok(getComputedStyle(panel()).display !== 'none' && near(p.bottom, win.innerHeight) && near(p.width, win.innerWidth), 'the strip is pinned to the bottom edge across the viewport');
        t.ok(p.height >= 44 && p.height < 90, `the strip is a touch target tall, not a sheet (${Math.round(p.height)}px)`);
        t.ok(getComputedStyle(launcher()).display === 'none', 'no floating launcher in peek mode');
        t.eq(hc.getAttribute('aria-expanded'), 'false'); t.eq(hc.getAttribute('aria-label'), 'Open tools');
        t.ok(tray.part('body').inert, 'the collapsed body is inert');
        t.ok(rect(doc.querySelector('#main-action')).width > 0, 'the peek slot is visible');
    }],
    ['tray launcher-variant="peek" (#2253): the handle button controls the body (aria-controls resolves to it) (#2305)', async t => {
        const { tray } = await frame(t, PAGE + PEEK(), 400, 700);
        const h = tray.part('handle'), body = tray.part('body');
        t.ok(Array.isArray(h.controls) && h.controls[0] === body, 'the handle controls property is the body');
        const hc = h.shadowRoot.querySelector('[part=control]');
        t.ok(hc.ariaControlsElements?.length === 1 && hc.ariaControlsElements[0] === body, 'the inner button aria-controls elements resolve to the body');
    }],
    ['tray launcher-variant="peek" (#2253): the handle expands it to the size, focus stays on the handle, Escape collapses back to it, a veto keeps it open', async t => {
        const { doc, win, tray, panel } = await frame(t, PAGE + PEEK('size="small"'), 400, 700);
        const h = tray.part('handle'), seen = [];
        tray.addEventListener('pk-open', e => seen.push('open:' + e.detail.reason)); tray.addEventListener('pk-close', e => seen.push('close:' + e.detail.reason));
        h.focus(); h.click(); await wait(300); await landed(doc);
        t.eq(tray.open, true); t.eq(h.shadowRoot.querySelector('[part=control]').getAttribute('aria-expanded'), 'true'); t.ok(!tray.part('body').inert, 'the body is reachable once open');
        t.ok(near(rect(panel()).height, 0.25 * win.innerHeight, 3), `the panel is the small size (${Math.round(rect(panel()).height)}px of ${win.innerHeight})`);
        t.ok(near(rect(panel()).bottom, win.innerHeight), 'still on the bottom edge');
        t.eq(tray.shadowRoot.activeElement, h, 'focus stays on the handle');
        t.eq(doc.elementFromPoint(20, 20)?.id, 'page-btn', 'no backdrop: the page behind receives the pointer'); t.ok(!doc.querySelector('[inert]'), 'nothing else is inert');
        let veto = true; tray.addEventListener('pk-close', e => { if (veto) e.preventDefault(); });
        tray.part('body').querySelector('slot').assignedElements()[0].focus?.();
        panel().dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true })); await wait(60);
        t.eq(tray.open, true, 'a vetoed close keeps it open');
        veto = false;
        panel().dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true })); await wait(300);
        t.eq(tray.open, false); t.eq(tray.shadowRoot.activeElement, h, 'Escape returns focus to the handle'); t.ok(tray.part('body').inert);
        t.ok(seen.includes('open:handle') && seen.includes('close:escape'), 'events carry the reasons: ' + seen.join());
    }],
    ['tray launcher-variant="peek" (#2253 step 3): a drag up past the threshold on the strip expands it (reason swipe), a short drag and a horizontal drag do nothing, a drag down collapses it, and the drag does not click the handle', async t => {
        const { doc, win, tray, panel } = await frame(t, PAGE + PEEK('size="small"'), 400, 700);
        for (let i = 0; i < 80 && !tray.$sw; i++) await wait(50);
        await tray.$sw; await wait(60);
        const strip = tray.part('peek'), seen = [];
        tray.addEventListener('pk-open', e => seen.push('open:' + e.detail.reason)); tray.addEventListener('pk-close', e => seen.push('close:' + e.detail.reason));
        const drag = async (dx, dy, ms = 400) => {
            const r = rect(tray.part('handle')), x = r.left + 40, y = r.top + r.height / 2, at = (type, ex, ey) => strip.dispatchEvent(new win.PointerEvent(type, { pointerId: 7, isPrimary: true, bubbles: true, composed: true, button: 0, clientX: ex, clientY: ey }));
            at('pointerdown', x, y); at('pointermove', x + dx / 2, y + dy / 2); await wait(ms); at('pointermove', x + dx, y + dy); at('pointerup', x + dx, y + dy);
            await wait(320); await landed(doc);
        };
        const peekH = rect(panel()).height;
        await drag(0, -20); t.eq(tray.open, false, 'a short drag (20px, slow) does not expand');
        await drag(80, -10); t.eq(tray.open, false, 'a horizontal drag does not expand');
        await drag(0, -60); t.eq(tray.open, true, 'a drag up of 60px expands');
        t.ok(near(rect(panel()).height, 0.25 * win.innerHeight, 3) && rect(panel()).height > peekH + 40, 'to the small size, measured');
        t.ok(near(rect(panel()).bottom, win.innerHeight), 'still on the bottom edge');
        await drag(0, 15, 400); t.eq(tray.open, true, 'a short drag down keeps it open');
        await drag(0, 60); t.eq(tray.open, false, 'a drag down of 60px collapses it');
        t.ok(near(rect(panel()).height, peekH, 2), 'back to the strip');
        t.eq(seen.join(), 'open:swipe,close:swipe', 'one open and one close, both with the reason swipe (a drag is not a handle tap)');
        tray.part('handle').click(); await wait(300);
        t.eq(tray.open, true, 'a tap on the handle still expands it');
    }],
    ['tray launcher-variant="peek" (#2253): the peek slot action does not toggle; right-to-left keeps the strip full width; another edge is ignored', async t => {
        const { doc, tray } = await frame(t, PAGE + PEEK(), 400, 700, 'rtl');
        let clicks = 0; doc.querySelector('#main-action').addEventListener('click', () => clicks++);
        doc.querySelector('#main-action').click(); await wait(80);
        t.eq(clicks, 1); t.eq(tray.open, false, 'the action is outside the handle');
        const p = rect(tray.part('panel')), v = doc.defaultView.innerWidth;
        t.ok(near(p.left, 0) && near(p.right, v), 'full width in rtl');
        const g = rect(tray.part('grip')); t.ok(g.left > v / 2, 'the grip sits at the inline start, the right side in rtl');
        const other = await frame(t, PAGE + TRAY('launcher-variant="peek" edge="end"'), 400, 700);
        t.ok(getComputedStyle(other.panel()).display === 'none' && getComputedStyle(other.launcher()).display !== 'none', 'peek needs the bottom edge: with edge=end it behaves as the default tray');
    }],
    ['tray launcher-variant="peek" (#2253 step 2): open-on-focus opens it when a field in the peek slot takes focus and leaves the focus there; off by default', async t => {
        const FIELD = '<input slot="peek" id="q" aria-label="Search">';
        const on = await frame(t, PAGE + `<pk-tray label="Tools" launcher-label="Open tools" launcher-variant="peek" open-on-focus>${FIELD}<p>Rows</p></pk-tray>`, 400, 700);
        const seen = []; on.tray.addEventListener('pk-open', e => seen.push(e.detail.reason));
        on.doc.querySelector('#q').focus(); await wait(300);
        t.eq(on.tray.open, true, 'focusing the field opens the sheet'); t.eq(seen.join(), 'focus'); t.eq(on.doc.activeElement.id, 'q', 'the focus stays on the field');
        t.ok(!on.tray.part('body').inert, 'the body is reachable');
        const off = await frame(t, PAGE + `<pk-tray label="Tools" launcher-label="Open tools" launcher-variant="peek">${FIELD}<p>Rows</p></pk-tray>`, 400, 700);
        off.doc.querySelector('#q').focus(); await wait(200);
        t.eq(off.tray.open, false, 'without open-on-focus focusing a field does not open it');
    }],
    ['tray launcher-variant="peek" (#2253 step 2): when the on-screen keyboard shrinks the visual viewport the strip rides above it, and returns when it goes', async t => {
        const { win, tray, panel } = await frame(t, PAGE + PEEK(), 400, 700);
        const at = rect(panel()).bottom; t.ok(near(at, win.innerHeight), 'at rest on the bottom edge');
        const vv = { height: win.innerHeight - 260, offsetTop: 0, addEventListener() {}, removeEventListener() {} };
        Object.defineProperty(win, 'visualViewport', { configurable: true, value: vv });
        tray.syncViewport(); await wait(80);
        t.ok(near(rect(panel()).bottom, win.innerHeight - 260, 2), `the strip sits on top of the keyboard (${Math.round(rect(panel()).bottom)} of ${win.innerHeight})`);
        vv.height = win.innerHeight; tray.syncViewport(); await wait(80);
        t.ok(near(rect(panel()).bottom, win.innerHeight), 'back on the bottom edge once the keyboard is gone');
    }],
    ['tray launcher-variant="peek" (#2253 step 2): inside a pk-app-shell with the bottom bar the strip and the open sheet stack above the bar, and sit on the edge when the bar is off', async t => {
        const ROWS = Array.from({ length: 3 }, (_, i) => `<pk-nav-item href="#r${i}"${i === 0 ? ' current' : ''}><pk-icon slot="icon" name="document"></pk-icon>Row ${i}</pk-nav-item>`).join('');
        const { doc, win, tray, panel } = await frame(t, `<pk-app-shell bottom-nav="labels"><pk-side-nav slot="nav" label="Main">${ROWS}</pk-side-nav><p>Page</p>${PEEK('size="small"')}</pk-app-shell>`, 400, 700);
        const shell = doc.querySelector('pk-app-shell');
        await until(() => shell.shadowRoot.querySelector('[part="bottom-nav"]:not([hidden]) > *'), 'the bottom bar'); await wait(300);
        const bar = rect(shell.shadowRoot.querySelector('[part="bottom-nav"]'));
        t.ok(near(rect(panel()).bottom, bar.top, 2), `the strip rests on the bar (strip bottom ${Math.round(rect(panel()).bottom)}, bar top ${Math.round(bar.top)})`);
        t.ok(rect(panel()).height < 90, 'still a strip');
        tray.part('handle').click(); await wait(400); await landed(doc);
        t.ok(tray.open && near(rect(panel()).bottom, bar.top, 2), 'the open sheet stacks above the bar too');
        shell.setAttribute('bottom-nav', 'off'); await wait(300); tray.open = false; await wait(300);
        t.ok(near(rect(panel()).bottom, win.innerHeight), 'with the bar off the strip is on the bottom edge');
    }],
];
