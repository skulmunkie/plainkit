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

        const button = id => d.querySelector(`[data-im=${id}]`), off = id => button(id).hasAttribute('disabled');
        // the SDK zip needs tags on every icon
        t.ok(off('download-sdk'), 'the SDK download waits for tags');
        const edit = (id, key, value) => table.dispatchEvent(new win.CustomEvent('pk-cell-edit', { detail: { id, key, value }, cancelable: true }));
        for (const row of table.rows) edit(row.id, 'tags', 'shape, test');
        await until(() => !off('download-sdk'), 'the SDK download after tagging');
        // a built-in name cannot be typed in
        t.eq(edit(table.rows[0].id, 'name', 'search'), false, 'renaming to a built-in name is refused');
        // and an uploaded one blocks every export until it is renamed
        const more = new win.DataTransfer();
        more.items.add(new win.File(['<svg viewBox="0 0 24 24"><path d="M2 2L9 9"/></svg>'], 'search.svg', { type: 'image/svg+xml' }));
        input.files = more.files; input.dispatchEvent(new win.Event('change', { bubbles: true }));
        await until(() => table.rows?.length === 3, 'the third icon');
        t.ok(/Built-in name/.test(table.rows[2].notes), 'the clash is named on its row');
        for (const id of ['download-sprite', 'download-merged', 'download-sdk', 'copy']) t.ok(off(id), `${id} is off while a name clashes`);
        t.eq(d.querySelector('[data-im=snippet]').value, '', 'no script is offered either');
        edit(table.rows[2].id, 'name', 'my-search');
        await until(() => !off('download-merged'), 'exports after the rename');
    }],
];
