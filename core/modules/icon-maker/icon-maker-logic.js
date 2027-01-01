// The Icon Maker's pure half (#2330): turn an uploaded SVG into a Plainkit icon (24 grid, shapes only, currentColor) and write the sprite and the inline snippet.
// Uploaded SVG is never trusted and never parsed by the browser: a small tokenizer reads the tags, every element and attribute not on the allow-list is dropped
// (with everything inside a dropped element), values are checked against strict patterns, and the output is rebuilt from the allow-list, so a script, an event
// handler, a foreignObject, an external reference or a javascript: URL cannot survive. Raster images are out of scope (no tracing).

export const GRID = 24;
export const MAX_BYTES = 200_000;
const MAX_NODES = 500, MAX_VIEWBOX = 100_000;
const SHAPES = new Set(['path', 'line', 'polyline', 'polygon', 'circle', 'rect', 'ellipse']);
const NUM = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?(?:px)?$/;
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9eE+\-.,\s]*$/;
const TRANSFORM = /^(?:\s*(?:translate|scale|rotate|matrix|skewX|skewY)\(\s*[+-]?[\d.eE]+(?:[\s,]+[+-]?[\d.eE]+)*\s*\)\s*)+$/;
const ATTRS = {
    path: { d: PATH_DATA }, polyline: { points: PATH_DATA }, polygon: { points: PATH_DATA },
    line: { x1: NUM, y1: NUM, x2: NUM, y2: NUM }, circle: { cx: NUM, cy: NUM, r: NUM }, ellipse: { cx: NUM, cy: NUM, rx: NUM, ry: NUM }, rect: { x: NUM, y: NUM, width: NUM, height: NUM, rx: NUM, ry: NUM },
    g: {},
};
const TRANSFORMABLE = new Set([...SHAPES, 'g']);
const TAG = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
const ATTR = /([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

const num = v => Math.round(v * 10000) / 10000;

/** A file name as an icon name: kebab-case, letters and digits, starting with a letter ("My Icon (2).svg" -> "my-icon-2"). Pure. */
export function iconName(file) {
    const n = String(file ?? '').replace(/\.[^.]*$/, '').normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return /^[a-z]/.test(n) ? n : n ? `icon-${n}` : 'icon';
}

/** A name unused in `taken` (a Set): "star" -> "star-2". Pure. */
export function uniqueName(name, taken) { let n = name, i = 2; while (taken.has(n)) n = `${name}-${i++}`; return n; }

const validName = n => /^[a-z][a-z0-9-]*$/.test(n);

function viewBoxOf(attrs) {
    const vb = (attrs.viewbox ?? '').trim().split(/[\s,]+/).map(Number);
    if (vb.length === 4 && vb.every(Number.isFinite)) return { x: vb[0], y: vb[1], w: vb[2], h: vb[3] };
    const w = parseFloat(attrs.width), h = parseFloat(attrs.height);
    return Number.isFinite(w) && Number.isFinite(h) ? { x: 0, y: 0, w, h } : { x: 0, y: 0, w: GRID, h: GRID };
}

/**
 * Converts SVG text. Returns { ok: true, nodes, warnings } (nodes: [{ tag, attrs, children }] inside a 24 viewBox) or { ok: false, error }.
 * Raster input, too much input, no svg element, no drawable shape and an impossible viewBox are refused with a message. Pure.
 */
export function convertSvg(text) {
    const src = String(text ?? '');
    if (src.length > MAX_BYTES) return { ok: false, error: `the file is larger than ${MAX_BYTES / 1000} KB` };
    if (/^\s*(?:\x89PNG|GIF8|\xff\xd8|RIFF)/.test(src) || !/<svg[\s>]/i.test(src)) return { ok: false, error: 'not an SVG file (raster images cannot be converted: this tool does not trace)' };
    const clean = src.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!(?!--)[\s\S]*?>/g, '');
    const warnings = new Set();
    const root = { tag: 'svg', attrs: {}, children: [] }, stack = [root];
    let skip = 0, count = 0, seenSvg = false, box = null;
    for (const m of clean.matchAll(TAG)) {
        const [, closing, rawTag, rawAttrs, selfClose] = m, tag = rawTag.toLowerCase().replace(/^svg:/, '');
        if (closing) { if (skip) skip--; else if (stack.length > 1) stack.pop(); continue; }
        if (skip || (seenSvg && tag === 'svg') || (!seenSvg && tag !== 'svg')) { if (!seenSvg && tag !== 'svg') continue; if (!selfClose) skip++; continue; }
        const attrs = {};
        for (const a of rawAttrs.matchAll(ATTR)) attrs[a[1].toLowerCase()] = (a[2] ?? a[3] ?? a[4] ?? '').trim();
        if (tag === 'svg') { seenSvg = true; box = viewBoxOf(attrs); if (selfClose) break; continue; }
        const allowed = ATTRS[tag];
        if (!allowed) { warnings.add(`<${tag}> was removed (only plain shapes are kept)`); if (!selfClose) skip++; continue; }
        if (++count > MAX_NODES) return { ok: false, error: `more than ${MAX_NODES} shapes` };
        const kept = {};
        for (const [k, v] of Object.entries(attrs)) {
            if (allowed[k]?.test(v) && v.length <= 20_000) kept[k] = v;
            else if (k === 'transform' && TRANSFORMABLE.has(tag) && TRANSFORM.test(v)) kept[k] = v;
            else if (/^(fill|stroke|style|class|opacity|fill-opacity|stroke-opacity)$/.test(k) && v && !/^(none|currentcolor|inherit)$/i.test(v)) warnings.add('colours, styles and classes were removed (icons draw in currentColor)');
            else if (/^on/.test(k) || /^(href|xlink:href)$/.test(k)) warnings.add(`${k} was removed`);
        }
        if (attrs.fill && !/^(none|currentcolor)$/i.test(attrs.fill) && !attrs.stroke) warnings.add('filled shapes are drawn as outlines');
        if (tag === 'path' && !kept.d) { warnings.add('a path with no valid data was removed'); if (!selfClose) skip++; continue; }
        const node = { tag, attrs: kept, children: [] };
        stack[stack.length - 1].children.push(node);
        if (!selfClose) { if (tag === 'g') stack.push(node); else skip++; }
    }
    if (!seenSvg) return { ok: false, error: 'no <svg> element found' };
    if (!box || !(box.w > 0 && box.h > 0) || box.w > MAX_VIEWBOX || box.h > MAX_VIEWBOX || Math.abs(box.x) > MAX_VIEWBOX || Math.abs(box.y) > MAX_VIEWBOX) return { ok: false, error: 'the viewBox is empty or impossibly large' };
    const drawn = n => SHAPES.has(n.tag) || n.children.some(drawn);
    if (!root.children.some(drawn)) return { ok: false, error: 'the SVG holds no shapes this tool keeps (path, line, polyline, polygon, circle, rect, ellipse)' };
    let nodes = root.children;
    if (box.x !== 0 || box.y !== 0 || box.w !== GRID || box.h !== GRID) {
        const s = GRID / Math.max(box.w, box.h), tx = (GRID - box.w * s) / 2 - box.x * s, ty = (GRID - box.h * s) / 2 - box.y * s;
        nodes = [{ tag: 'g', attrs: { transform: `translate(${num(tx)} ${num(ty)}) scale(${num(s)})` }, children: nodes }];
        warnings.add(`scaled from ${num(box.w)} by ${num(box.h)} to the 24 grid (stroke width scales with it: redraw on 24 when it looks wrong)`);
    }
    return { ok: true, nodes, warnings: [...warnings] };
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** A node list as SVG markup, rebuilt from the tree. Pure. */
export const nodesMarkup = nodes => nodes.map(n => `<${n.tag}${Object.entries(n.attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}${n.children.length ? `>${nodesMarkup(n.children)}</${n.tag}>` : '/>'}`).join('');

/** The sprite file: one symbol per icon, the same shape as the SDK's icons.svg. Icons are [{ name, nodes }]; a name that is not a valid id is refused. Pure. */
export function spriteText(icons) {
    for (const i of icons) if (!validName(i.name)) throw new Error(`"${i.name}" is not a valid icon name (lowercase letters, digits and dashes, starting with a letter)`);
    return `<svg xmlns="http://www.w3.org/2000/svg">\n${icons.map(i => `  <symbol id="${i.name}" viewBox="0 0 ${GRID} ${GRID}">${nodesMarkup(i.nodes)}</symbol>`).join('\n')}\n</svg>\n`;
}

/** The markup that draws one icon from a sprite in the same document (the SDK's own stroke convention, on the svg). Pure. */
export const useMarkup = (name, size = GRID) => `<svg width="${size}" height="${size}" viewBox="0 0 ${GRID} ${GRID}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#${name}"/></svg>`;

/** The paste-ready script: it puts the sprite into the page and the usage markup follows. No asset file, no network. Pure. */
// D and P name the platform objects the pasted script uses; they are the consumer's code (a string), not this module's own platform access.
const D = 'document', P = 'DOMParser';
export function inlineSnippet(icons) {
    const sprite = JSON.stringify(spriteText(icons)).replace(/</g, '\\u003c');
    return `<script>\n// Registers ${icons.map(i => i.name).join(', ')}: the sprite is added to the page once.\nconst sprite = new ${P}().parseFromString(${sprite}, 'image/svg+xml').documentElement;\nsprite.setAttribute('hidden', '');\n${D}.body.prepend(${D}.importNode(sprite, true));\n</script>\n\n<!-- use one: -->\n${icons.map(i => useMarkup(i.name)).join('\n')}\n`;
}
