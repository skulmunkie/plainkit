// Icon sprite build tests: lint rules, determinism, and that every icon name referenced anywhere in core
// (pk-icon name="...", pk-button icon-name="...", h('pk-icon', { name: ... })) exists in the sprite the build produces.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSources, lintOne, build, checkCatalogue, MAX_ICON_BYTES } from './build.mjs';
import { TIER_FOLDERS } from '../tools/element-folders.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('every source icon passes lint (viewBox, currentColor-only, no id/class/style/script, kebab-case name, size)', () => {
    const problems = loadSources().flatMap(lintOne);
    assert.deepEqual(problems, []);
});

test('build() succeeds and the sprite builds (no size limit, #111)', () => {
    const { spriteBytes, names } = build();
    assert.ok(spriteBytes > 0);
    assert.ok(names.length >= 60, `expected at least 60 icons after the phase-1 batch, got ${names.length}`);
    assert.deepEqual(names, [...names].sort(), 'icons.json names are sorted');
});

test('the build is deterministic: running it twice on the same sources gives byte-identical output', () => {
    const sources = loadSources();
    const a = build(sources);
    const b = build(sources);
    assert.equal(a.svg, b.svg);
    assert.equal(a.json, b.json);
    assert.equal(a.dts, b.dts);
});

test('a bad source is rejected: colour, id, style, class, script, wrong viewBox, bad name', () => {
    const base = { file: path.join(root, 'icons/src/__fixture__.svg') };
    const cases = [
        { name: 'ok-name', text: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>' }, // control: clean
        { name: 'bad', text: '<svg viewBox="0 0 24 24"><circle fill="red" cx="12" cy="12" r="8"/></svg>' },
        { name: 'bad', text: '<svg viewBox="0 0 24 24"><circle stroke="#000" cx="12" cy="12" r="8"/></svg>' },
        { name: 'bad', text: '<svg viewBox="0 0 24 24"><circle id="x" cx="12" cy="12" r="8"/></svg>' },
        { name: 'bad', text: '<svg viewBox="0 0 24 24"><circle class="x" cx="12" cy="12" r="8"/></svg>' },
        { name: 'bad', text: '<svg viewBox="0 0 24 24" style="color:red"><circle cx="12" cy="12" r="8"/></svg>' },
        { name: 'bad', text: '<svg viewBox="0 0 24 24"><script>alert(1)</script></svg>' },
        { name: 'bad', text: '<svg viewBox="0 0 32 32"><circle cx="12" cy="12" r="8"/></svg>' },
        { name: 'Bad-Name', text: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>' },
    ];
    assert.deepEqual(lintOne({ ...base, ...cases[0] }), []);
    for (const c of cases.slice(1)) assert.ok(lintOne({ ...base, ...c }).length > 0, JSON.stringify(c));
});

// Every icon name referenced in core's own source (elements, modules, samples, layouts, site) must exist in the sprite the build produces -
// this is what would fail on a typo or a removed icon still referenced somewhere.
function scanIconNames(dir, names = new Set()) {
    if (!fs.existsSync(dir)) return names;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === 'node_modules' || e.name === 'dist') continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { scanIconNames(p, names); continue; }
        if (!/\.(html|js|mjs)$/.test(e.name) || /\.test\.mjs$/.test(e.name)) continue;
        const text = fs.readFileSync(p, 'utf8');
        for (const m of text.matchAll(/<pk-icon\b[^>]*\bname="([a-z0-9-]+)"/g)) names.add(m[1]);
        for (const m of text.matchAll(/\bicon-name=["']([a-z0-9-]+)["']/g)) names.add(m[1]);
        for (const m of text.matchAll(/h\(\s*['"]pk-icon['"]\s*,\s*\{\s*name:\s*['"]([a-z0-9-]+)['"]/g)) names.add(m[1]);
        for (const m of text.matchAll(/'icon-name':\s*'([a-z0-9-]+)'/g)) names.add(m[1]);
    }
    return names;
}

test('every icon name referenced by an element, module, sample, layout or site page exists in the sprite', () => {
    const { names: sprite } = build();
    const spriteSet = new Set(sprite);
    const used = new Set();
    for (const dir of [...TIER_FOLDERS, 'modules', 'samples', 'layouts', 'site']) scanIconNames(path.join(root, dir), used);
    const missing = [...used].filter(n => !spriteSet.has(n)).sort();
    assert.deepEqual(missing, [], `icon name(s) referenced in core but not in the sprite: ${missing.join(', ')}`);
    assert.ok(used.size >= 5, 'the scan actually found icon usages (a regex regression would silently pass with zero)');
});

// The design language's 2px safe margin (core/icons/README.md, "Grid"): a stroke centred on the outer edge clips at the 16px size. Checks the
// primitives whose extent is exact (circle, line, rect, polyline, polygon); path data is judged by eye in the gallery.
test('every primitive stays inside the 2..22 safe margin of the 24px grid', () => {
    const at = (a, k) => { const r = a.match(new RegExp('(?:^|\\s)' + k + '="([^"]*)"')); return r ? Number(r[1]) : NaN; };
    const out = v => v < 2 - 1e-6 || v > 22 + 1e-6;
    const bad = [];
    for (const { name, text } of loadSources()) {
        for (const [el, tag, a] of text.matchAll(/<(circle|line|rect|polyline|polygon)\b([^>]*?)\/?>/g)) {
            let vals = [];
            if (tag === 'circle') { const r = at(a, 'r'), x = at(a, 'cx'), y = at(a, 'cy'); vals = [x - r, x + r, y - r, y + r]; }
            else if (tag === 'line') vals = ['x1', 'x2', 'y1', 'y2'].map(k => at(a, k));
            else if (tag === 'rect') { const x = at(a, 'x'), y = at(a, 'y'); vals = [x, y, x + at(a, 'width'), y + at(a, 'height')]; }
            else vals = (a.match(/points="([^"]*)"/)?.[1].match(/-?[\d.]+/g) || []).map(Number);
            if (!vals.length || vals.some(v => Number.isNaN(v) || out(v))) bad.push(name + ': ' + el);
        }
    }
    assert.deepEqual(bad, []);
});

test('every icon has search tags: no tag for an unknown icon, 2 to 6 distinct lower-case tags each, and icons.json carries them sorted (#111)', () => {
    const { names, json } = build();
    const tags = JSON.parse(fs.readFileSync(path.join(root, 'icons/tags.json'), 'utf8'));
    assert.deepEqual(Object.keys(tags).filter(n => !names.includes(n)), [], 'tags.json names an icon that has no source');
    for (const n of names) {
        const t = tags[n];
        assert.ok(Array.isArray(t) && t.length >= 2 && t.length <= 6, `${n}: give it 2 to 6 tags in core/icons/tags.json`);
        assert.equal(new Set(t).size, t.length, `${n}: duplicate tag`);
        for (const x of t) assert.match(x, /^[a-z][a-z0-9-]*$/, `${n}: tag "${x}" is not a lower-case word`);
    }
    assert.deepEqual(JSON.parse(json).tags.trash, ['bin', 'delete', 'remove']);
    assert.deepEqual(JSON.parse(json).names, names);
});

test('the catalogue is unique and every icon is under the per-icon limit (no total size ceiling, #2237)', () => {
    assert.deepEqual(checkCatalogue(loadSources()), []);
});

test('checkCatalogue fails a duplicate name, a duplicate geometry and an over-limit icon', () => {
    const svg = d => `<svg viewBox='0 0 24 24'><path d='${d}'/></svg>`;
    const a = { name: 'a', text: svg('M1 1L2 2') }, b = { name: 'b', text: svg('M3 3L4 4') };
    assert.deepEqual(checkCatalogue([a, b]), []);
    assert.match(checkCatalogue([a, { ...b, name: 'A' }]).join(), /duplicate icon name/);
    assert.match(checkCatalogue([a, { name: 'c', text: svg('M1  1L2 2').replace('<svg', '<svg') }]).join(), /same geometry as a/);
    assert.match(checkCatalogue([a, { name: 'big', text: svg('M' + '1 '.repeat(MAX_ICON_BYTES)) }]).join(), /over the per-icon limit/);
});

// The image-editor batch: adjustment settings, effects, boolean shape operations and layer actions (#2342, #2349, #2350, #2351).
test('the sprite has the image-editor icons', () => {
    const have = new Set(build().names);
    const want = ['opacity', 'brightness', 'contrast', 'droplet', 'hue', 'temperature', 'black-and-white', 'sepia', 'sharpen', 'blur',
        'round-corners', 'tint', 'shadow-size', 'shadow-x', 'shadow-y', 'glow', 'outline', 'letter-spacing', 'line-spacing',
        'effects', 'unite', 'subtract-front', 'intersect', 'exclude-overlap', 'center-in-frame', 'clip-to-below', 'adjustment-layer'];
    assert.deepEqual(want.filter(n => !have.has(n)), []);
});

test('the sprite carries the third-party icon notices, so they travel with every copy (#2367)', () => {
    const svg = fs.readFileSync(new URL('../icons.svg', import.meta.url), 'utf8').replace(/\s+/g, ' ');
    for (const s of ['Copyright (c) 2013-2023 Cole Bemis', 'Copyright (c) 2026 Lucide Icons and Contributors', 'The above copyright notice and this permission notice shall be included', 'Permission to use, copy, modify, and/or distribute']) assert.ok(svg.includes(s), `core/icons.svg is missing: ${s}`);
});
