// The Icon Maker as a module of the site app (#2330): drop SVG files, see them converted to Plainkit icons (24 grid, currentColor), rename them, and take the sprite file or a
// script that registers them inline. Everything stays in this tab (no upload). Raster images are refused: this tool does not trace.
import { defineModule } from '../../js/app.js';
import { observeElements } from '../../js/loader.js';
import { createLogger } from '../../js/log.js';
import { copyText } from '../../js/clipboard.js';
import { convertSvg, iconName, uniqueName, spriteText, inlineSnippet } from './icon-maker-logic.js';

const log = createLogger('icon-maker'), SVG_NS = 'http://www.w3.org/2000/svg';

/** An svg element rebuilt from the sanitised node list (DOM calls only). */
export function drawNodes(doc, nodes, size) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('aria-hidden', 'true');
    const add = (parent, list) => { for (const n of list) { const el = doc.createElementNS(SVG_NS, n.tag); for (const [k, v] of Object.entries(n.attrs)) el.setAttribute(k, v); parent.append(el); add(el, n.children); } };
    add(svg, nodes);
    return svg;
}

export default defineModule({
    id: 'icon-maker', title: 'Icon maker', icon: 'image',
    routes: [{ path: '*', page: 'custom', config: { mount: async host => {
            const doc = host.ownerDocument, icons = [];
            const css = Object.assign(doc.createElement('link'), { rel: 'stylesheet', href: new URL('./icon-maker.css', import.meta.url).href });
            doc.head.append(css);
            const el = (tag, attrs = {}, ...kids) => { const e = doc.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
            const drop = el('pk-dropzone', { label: 'SVG files', accept: '.svg,image/svg+xml', multiple: '', 'browse-label': 'Choose SVG files', 'max-size': '200KB' }, 'Drop SVG files here', el('span', { slot: 'hint' }, 'Several at once. Raster images (PNG, JPG) cannot be converted: this tool does not trace.'));
            const notes = el('pk-stack', { gap: 'sm', 'data-im': 'notes' });
            const table = el('pk-table', { label: 'Converted icons', density: 'compact', editable: '', 'empty-text': 'No icons yet. Add SVG files above.', 'data-im': 'table' });
            const previews = el('div', { class: 'im-previews', 'data-im': 'previews', hidden: '' });
            const code = el('pk-textarea', { label: 'Inline script', 'show-label': '', readonly: '', rows: '8', class: 'im-code', 'data-im': 'snippet', description: 'Paste into a page: it adds the sprite to the document and the markup below it draws each icon. No asset files.' });
            const mkBtn = (text, extra = {}) => el('pk-button', { ...extra }, text);
            const dlSprite = mkBtn('Download sprite (.svg)', { variant: 'primary', 'data-im': 'download-sprite', disabled: '' }), dlScript = mkBtn('Download inline script (.html)', { 'data-im': 'download-script', disabled: '' }), copy = mkBtn('Copy script', { 'data-im': 'copy', disabled: '' }), clear = mkBtn('Clear', { variant: 'ghost', 'data-im': 'clear', disabled: '' });
            host.replaceChildren(el('div', { class: 'im-page' },
                el('pk-alert', { kind: 'info' }, 'Icons become 24 by 24 outlines drawn in the current text colour. Scripts, event handlers, external references, colours and styles are removed. Everything stays in this tab.'),
                drop, notes, table, previews,
                el('pk-cluster', { gap: 'sm' }, dlSprite, dlScript, copy, clear), code));
        
            const report = (kind, text) => notes.append(el('pk-alert', { kind, compact: '' }, text));
            const rows = () => icons.map(i => ({ id: i.id, name: i.name, notes: i.warnings.join('; ') || 'Ready' }));
            const refresh = () => {
                const valid = icons.length > 0;
                table.columns = [{ key: 'preview', label: 'Icon' }, { key: 'name', label: 'Name', editor: 'text', required: true }, { key: 'notes', label: 'Notes' }];
                table.rows = rows();
                table.replaceChildren(...icons.map(i => el('span', { slot: `cell-${i.id}-preview`, class: 'im-cell' }, drawNodes(doc, i.nodes, 24))));
                for (const b of [dlSprite, dlScript, copy, clear]) b.toggleAttribute('disabled', !valid);
                previews.toggleAttribute('hidden', !valid);
                previews.replaceChildren(...icons.flatMap(i => [16, 24, 48].map(s => drawNodes(doc, i.nodes, s))));
                try { code.value = valid ? inlineSnippet(icons) : ''; } catch (error) { code.value = ''; report('warning', error.message); }
            };
            let serial = 0;
            const seen = new WeakSet();
            drop.addEventListener('pk-files', async e => {
                notes.replaceChildren();
                for (const { file, reason } of e.detail.rejected ?? []) report('danger', `${file.name}: ${reason}`);
                for (const file of e.detail.files) {
                    if (seen.has(file)) continue; seen.add(file);
                    let text;
                    try { text = await file.text(); } catch (error) { log.warn(`${file.name} could not be read`, error); report('danger', `${file.name}: the file could not be read`); continue; }
                    const r = convertSvg(text);
                    if (!r.ok) { report('danger', `${file.name}: ${r.error}`); continue; }
                    icons.push({ id: `i${++serial}`, name: uniqueName(iconName(file.name), new Set(icons.map(i => i.name))), nodes: r.nodes, warnings: r.warnings });
                }
                refresh();
            });
            table.addEventListener('pk-cell-edit', e => {
                const name = String(e.detail.value ?? '').trim();
                if (!/^[a-z][a-z0-9-]*$/.test(name) || icons.some(i => i.name === name && i.id !== e.detail.id)) { e.preventDefault(); return; }
                icons.find(i => i.id === e.detail.id).name = name; queueMicrotask(refresh);
            });
            let blobUrl = null;
            const save = (text, file, type) => {
                if (blobUrl) URL.revokeObjectURL(blobUrl);
                blobUrl = URL.createObjectURL(new Blob([text], { type }));
                const a = Object.assign(doc.createElement('a'), { href: blobUrl, download: file });
                doc.body.append(a); a.click(); a.remove();
            };
            dlSprite.addEventListener('click', () => save(spriteText(icons), 'icons.svg', 'image/svg+xml'));
            dlScript.addEventListener('click', () => save(inlineSnippet(icons), 'icons-inline.html', 'text/html'));
            copy.addEventListener('click', async () => { if (await copyText(code.value)) report('success', 'Script copied.'); else { log.warn('the clipboard refused the copy'); report('warning', 'The browser refused the copy: select the script and copy it by hand.'); } });
            clear.addEventListener('click', () => { icons.length = 0; notes.replaceChildren(); refresh(); });
            refresh();
            const watch = observeElements(host);
            return () => { watch?.disconnect(); css.remove(); if (blobUrl) URL.revokeObjectURL(blobUrl); };
        } } }],
});
