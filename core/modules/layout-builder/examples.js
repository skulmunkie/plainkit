// "Load example" for the layout builder (#2328), imported the first time Examples > Load example is chosen. It lists what the SDK already ships as markup: the examples in the
// element API (elements, components, page types and shells: dist/elements/api.full.json), the gallery's templates (dist/gallery/templates/<id>/<id>.html) and layouts
// (gallery.data.js). Choosing one hands its markup to the builder's own setHtml (sanitised, unknown parts refused and logged), which replaces the page.
import { h, on, loadText, loadJsonOnce } from '../../js/mount-support.js';
import { loadElements } from '../../js/loader.js';
import { createLogger } from '../../js/log.js';

const log = createLogger('layout-builder.examples');
const KINDS = [['element', 'Elements'], ['component', 'Components'], ['page', 'Page types'], ['template', 'Templates'], ['layout', 'Layouts']];

/** The editable part of a template file: what is inside <main> (else <body>), without scripts, which the builder would refuse. Pure. */
export const templateBody = html => {
    const inner = /<main[^>]*>([\s\S]*)<\/main>/i.exec(html) ?? /<body[^>]*>([\s\S]*)<\/body>/i.exec(html);
    return (inner ? inner[1] : html).replace(/<script[\s\S]*?<\/script>/gi, '').trim();
};

/** Groups of { id, title, html?, url? } from the API entries (tier -> kind; shells count as page types) and the gallery data. Pure. */
export function buildCatalog(api, gallery = {}, galleryBase = '') {
    const groups = Object.fromEntries(KINDS.map(([k]) => [k, []]));
    for (const e of api) {
        const kind = e.tier === 'shell' ? 'page' : e.tier;
        (e.examples ?? []).forEach((x, i) => groups[kind]?.push({ id: `${e.tag}#${i}`, title: `${e.title ?? e.tag}: ${x.title ?? `example ${i + 1}`}`, html: x.html }));
    }
    for (const t of gallery.TEMPLATES ?? []) groups.template.push({ id: `template:${t.id}`, title: t.title, url: `${galleryBase}templates/${t.id}/${t.id}.html` });
    for (const l of gallery.LAYOUTS ?? []) groups.layout.push({ id: `layout:${l.id}`, title: l.title, html: l.html });
    return KINDS.map(([kind, label]) => ({ kind, label, items: groups[kind] })).filter(g => g.items.length);
}

/** Opens the picker. ctx: { doc, root, registryUrl, check(markup) -> number of nodes it would load, load(markup) -> { ok, problems }, say(text, kind) }. */
export async function openExamples(ctx) {
    const { doc, root, say } = ctx;
    const apiUrl = new URL(ctx.registryUrl.replace(/api\.json$/, 'api.full.json'), doc.baseURI).href;
    const distBase = new URL('../', apiUrl).href;
    let catalog;
    try {
        const [api, gallery] = await Promise.all([loadJsonOnce(apiUrl), import(`${distBase}gallery/gallery.data.js`)]);
        catalog = buildCatalog(api, gallery, `${distBase}gallery/`);
    } catch (error) {
        log.error('the examples could not be read: they ship in the plainkit.tools package next to elements/api.json', error);
        say('The examples could not be loaded (see the Console tab).', 'warn');
        return;
    }
    const kindSelect = h(doc, 'pk-select', { label: 'Kind', 'data-role': 'example-kind', value: catalog[0].kind }, ...catalog.map(g => h(doc, 'option', { value: g.kind }, `${g.label} (${g.items.length})`)));
    const itemSelect = h(doc, 'pk-select', { label: 'Example', 'data-role': 'example-item' });
    const load = h(doc, 'pk-button', { slot: 'footer', variant: 'primary', 'data-role': 'example-load' }, 'Load example');
    const cancel = h(doc, 'pk-button', { slot: 'footer', variant: 'ghost' }, 'Cancel');
    const dialog = h(doc, 'pk-dialog', { heading: 'Load example', size: 'sm', 'data-role': 'examples' },
        h(doc, 'p', {}, 'Start from a working example, then inspect and change it. Loading replaces the current page.'), h(doc, 'pk-stack', { gap: 'sm' }, kindSelect, itemSelect), load, cancel);
    const fill = () => {
        const group = catalog.find(g => g.kind === kindSelect.value) ?? catalog[0];
        itemSelect.replaceChildren(...group.items.map(i => h(doc, 'option', { value: i.id }, i.title)));
        itemSelect.value = group.items[0].id;
    };
    fill();
    const offs = [on(kindSelect, 'pk-value-change', fill), on(cancel, 'click', () => { dialog.open = false; })];
    offs.push(on(load, 'click', async () => {
        const item = catalog.flatMap(g => g.items).find(i => i.id === itemSelect.value);
        if (!item) return;
        try {
            const html = item.html ?? templateBody(await loadText(item.url));
            if (!ctx.check(html)) { say(`${item.title} has nothing the builder can edit (its markup uses parts the builder refuses).`, 'warn'); return; }
            const result = ctx.load(html);
            say(result.ok ? `Loaded example: ${item.title}` : 'The example could not be loaded.', result.ok ? 'info' : 'warn');
            dialog.open = false;
        } catch (error) {
            log.error(`the example "${item.title}" could not be read`, error);
            say('That example could not be read (see the Console tab).', 'warn');
        }
    }));
    offs.push(on(dialog, 'close', () => { offs.forEach(off => off()); dialog.remove(); }));
    root.append(dialog);
    await loadElements(dialog);   // pk-dialog, pk-select and the rest load on demand, like the palette's elements
    dialog.open = true;
}
