// The geometry of pk-canvas selection (#430 phase C3), pure functions, no DOM. A rect is { x, y, w, h } in world units (y down); the selection layer
// (js/canvas-select.js) reads rects from the items' data-x, data-y, data-w, data-h and calls these. Nothing here reads layout, so a pointermove never does.

// The rect an item declares through its dataset, or null when any of the four numbers is missing or not finite.
export function readRect(data) {
    const r = { x: Number(data.x), y: Number(data.y), w: Number(data.w), h: Number(data.h) };
    return data.x != null && data.y != null && data.w != null && data.h != null && Object.values(r).every(Number.isFinite) ? r : null;
}

// The rect an element declares: its data-x, data-y, data-w, data-h, or an SVG child's own x, y, width, height attributes.
export function declaredRect(el) {
    const d = el.dataset ?? {}, a = n => el.getAttribute?.(n) ?? undefined;
    return readRect(d.x != null ? d : { x: a('x'), y: a('y'), w: a('width'), h: a('height') });
}

// The rect between two points, whichever way the drag went.
export const between = (ax, ay, bx, by) => ({ x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) });

// Do two rects overlap (touching edges do not count)?
export const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Does rect a contain rect b entirely?
export const contains = (a, b) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;

// The four corners of an item { x, y, w, h, rot } as [x, y] pairs, turned clockwise by its `rot` degrees about its centre (#2247), and the axis-aligned
// rect around them (an item with no rotation is returned as it is, so every number stays what it was).
export const corners = i => {
    const cx = i.x + i.w / 2, cy = i.y + i.h / 2;
    return [[-i.w / 2, -i.h / 2], [i.w / 2, -i.h / 2], [i.w / 2, i.h / 2], [-i.w / 2, i.h / 2]].map(([x, y]) => { const [tx, ty] = turn(x, y, i.rot || 0); return [cx + tx, cy + ty]; });
};
export const bounds = i => {
    if (!i.rot) return i;
    const c = corners(i), xs = c.map(p => p[0]), ys = c.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys);
    return { ...i, x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};

// Is the point inside the item's turned rect (its edges count)? The point is turned back into the item's own axes.
export const hits = (i, px, py) => {
    const [x, y] = turn(px - i.x - i.w / 2, py - i.y - i.h / 2, -(i.rot || 0));
    return Math.abs(x) <= i.w / 2 && Math.abs(y) <= i.h / 2;
};

// Does the rect overlap the item's turned rect (touching edges do not count)? Separating axes: the rect's two and the item's two.
export function overlapsTurned(r, i) {
    if (!i.rot) return overlaps(r, i);
    const a = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]], b = corners(i);
    for (const [ux, uy] of [[1, 0], [0, 1], ...[turn(1, 0, i.rot), turn(0, 1, i.rot)]]) {
        const pa = a.map(p => p[0] * ux + p[1] * uy), pb = b.map(p => p[0] * ux + p[1] * uy);
        if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
    }
    return true;
}

// The ids of the items { id, x, y, w, h, rot } a marquee rect touches (or, with `inside`, holds entirely), in item order; a turned item counts by its turned shape.
export const marquee = (items, rect, inside = false) => items.filter(i => (inside ? contains(rect, bounds(i)) : overlapsTurned(rect, i))).map(i => i.id);

// The selection after a gesture: `ids` replace it, or with `additive` toggle in it (an id already selected leaves, the others join), keeping the order of `current` then `ids`.
export function combine(current, ids, additive) {
    if (!additive) return [...new Set(ids)];
    const out = current.filter(c => !ids.includes(c));
    return [...out, ...ids.filter(i => !current.includes(i))];
}

// The eight resize handles of a rect, corners first then edges: [{ name, x, y }] in the rect's own units (#430 phase C4).
export const HANDLES = ['nw', 'ne', 'se', 'sw', 'n', 'e', 's', 'w'];
export const handles = r => HANDLES.map(name => ({
    name,
    x: r.x + (name.includes('w') ? 0 : name.includes('e') ? r.w : r.w / 2),
    y: r.y + (name.includes('n') ? 0 : name.includes('s') ? r.h : r.h / 2),
}));

// The rect after dragging handle `name` by (dx, dy): the opposite side stays (with `centre` the centre stays and both sides move), `ratio` keeps the
// aspect ratio on a corner handle, and no side gets smaller than `min`: a handle dragged past the opposite side stops there, it never flips.
export function resizeRect(r, name, dx, dy, { min = 1, ratio = false, centre = false } = {}) {
    const k = centre ? 2 : 1, fx = name.includes('w') ? -1 : name.includes('e') ? 1 : 0, fy = name.includes('n') ? -1 : name.includes('s') ? 1 : 0;
    let w = Math.max(min, r.w + fx * dx * k), h = Math.max(min, r.h + fy * dy * k);
    if (ratio && fx && fy && r.w > 0 && r.h > 0) { const s = Math.max(w / r.w, h / r.h); w = Math.max(min, r.w * s); h = Math.max(min, r.h * s); }
    return {
        x: centre ? r.x + (r.w - w) / 2 : fx < 0 ? r.x + r.w - w : r.x,
        y: centre ? r.y + (r.h - h) / 2 : fy < 0 ? r.y + r.h - h : r.y,
        w, h,
    };
}

// A point turned clockwise by `deg` degrees about the origin (y points down), and the rotation an element declares in data-r (degrees; anything not a number reads as 0).
export const turn = (x, y, deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };
export const angleOf = el => { const n = Number(el.dataset?.r); return Number.isFinite(n) ? n : 0; };

// resizeRect for a rect turned by `deg` about its centre (#2241): the world drag (dx, dy) is read in the rect's own axes, and the side or point that stays
// (the opposite side, or the centre with `centre`) stays where it is on screen, so the new centre moves along the turned axes. The angle itself never changes.
export function resizeTurned(r, deg, name, dx, dy, o = {}) {
    if (!deg) return resizeRect(r, name, dx, dy, o);
    const n = resizeRect(r, name, ...turn(dx, dy, -deg), o), fx = name.includes('w') ? -1 : name.includes('e') ? 1 : 0, fy = name.includes('n') ? -1 : name.includes('s') ? 1 : 0;
    const mid = q => [q.x + q.w / 2, q.y + q.h / 2], fixed = q => (o.centre ? mid(q) : [fx < 0 ? q.x + q.w : fx > 0 ? q.x : q.x + q.w / 2, fy < 0 ? q.y + q.h : fy > 0 ? q.y : q.y + q.h / 2]);
    const [cx, cy] = mid(r), [nx, ny] = mid(n), [a, b] = fixed(r), [c, d] = fixed(n), [ox, oy] = turn(a - cx, b - cy, deg), [px, py] = turn(c - nx, d - ny, deg);
    return { x: cx + ox - px - n.w / 2, y: cy + oy - py - n.h / 2, w: n.w, h: n.h };
}

// A world rect as frame pixels for a view { x, y, zoom } (x and y are where the world origin sits), and a frame rect back as a world rect.
export const toFrame = (v, r) => ({ x: v.x + r.x * v.zoom, y: v.y + r.y * v.zoom, w: r.w * v.zoom, h: r.h * v.zoom });
export const fromFrame = (v, r) => ({ x: (r.x - v.x) / v.zoom, y: (r.y - v.y) / v.zoom, w: r.w / v.zoom, h: r.h / v.zoom });

// The new world positions of the selected items when they move by (dx, dy): [{ id, x, y }] in item order, the detail of pk-canvas-move (#430 phase C4).
export const moved = (items, ids, dx, dy) => items.filter(i => ids.includes(i.id)).map(i => ({ id: i.id, x: i.x + dx, y: i.y + dy }));

// How far one arrow key nudges, in world units: one grid step (1 without a grid), ten with Shift, one screen pixel with Alt.
export const nudge = (step, zoom, { shiftKey = false, altKey = false } = {}) => (altKey ? 1 / zoom : (step > 0 ? step : 1) * (shiftKey ? 10 : 1));
