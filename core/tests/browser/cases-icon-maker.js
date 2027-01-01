// Browser cases for the Icon maker module of the site app (core/app.html#/icon-maker, #2330): two SVG files go in through the page's real file input, come out as two icons,
// and the export text holds both symbols and the script that registers them. Same contract as cases.js: [name, async (t) => void].
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, tries = 100) => { for (let i = 0; i < tries; i++) { const v = fn(); if (v) return v; await wait(50); } throw new Error(`timed out waiting for ${what}`); };

export const iconMakerCases = [
    ['icon maker (app): two SVG files uploaded through the file input become two icons, a hostile one is sanitised and the export registers both', async t => {
        const host = t.stage(''), f = document.createElement('iframe');
        f.title = 'Site app'; f.style.cssText = 'width:1280px;height:900px;border:0;display:block';
        const loaded = new Promise(r => f.addEventListener('load', r, { once: true }));
        f.src = new URL('../../app.html#/icon-maker', import.meta.url).href; host.append(f); await loaded;
        const d = f.contentDocument, win = f.contentWindow;
        const drop = await until(() => d.querySelector('#pk-main pk-dropzone'), 'the drop zone');
        const input = await until(() => drop.shadowRoot?.querySelector('input[type=file]'), 'the file input');
        const dt = new win.DataTransfer();
        dt.items.add(new win.File(['<svg viewBox="0 0 24 24" onload="x()"><script>alert(1)</script><path d="M4 4L20 20" stroke="red"/></svg>'], 'Star Shape.svg', { type: 'image/svg+xml' }));
        dt.items.add(new win.File(['<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="10"/></svg>'], 'dot.svg', { type: 'image/svg+xml' }));
        input.files = dt.files; input.dispatchEvent(new win.Event('change', { bubbles: true }));
        const table = d.querySelector('[data-im=table]');
        await until(() => table.rows?.length === 2, 'two converted icons');
        t.eq(table.rows.map(r => r.name).join(), 'star-shape,dot', 'names come from the file names');
        const snippet = d.querySelector('[data-im=snippet]');
        await until(() => snippet.value, 'the inline script');
        const text = snippet.value;
        // run the script's registration the way a page would: the sprite is parsed and both symbols land in the document
        const code = /const sprite = new DOMParser\(\)\.parseFromString\((".*"), 'image\/svg\+xml'\)/.exec(text);
        const sprite = new win.DOMParser().parseFromString(JSON.parse(code[1]), 'image/svg+xml').documentElement;
        t.eq([...sprite.querySelectorAll('symbol')].map(x => x.id).join(), 'star-shape,dot', 'the registered sprite holds both symbols');
        t.ok(!/script|onload|red/.test(sprite.outerHTML), 'the hostile parts are gone from the sprite');
        t.ok(/document\.body\.prepend\(document\.importNode/.test(text), 'the script adds the sprite to the page');
        t.ok(!d.querySelector('[data-im=download-sprite]').hasAttribute('disabled'), 'the sprite download is enabled');
        await until(() => !d.querySelector('[data-im=previews]').hidden, 'the previews');
    }],
];
