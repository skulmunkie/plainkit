// The Icon Maker's pure conversion, sanitising and export (#2330). Uploaded SVG is hostile input: none of it may reach the output.
import test from 'node:test';
import assert from 'node:assert/strict';
import { convertSvg, iconName, uniqueName, spriteText, inlineSnippet, nodesMarkup, useMarkup, mergeSprite, parseTags, contributionFiles, clashes } from '../modules/icon-maker/icon-maker-logic.js';
import { lintOne } from '../icons/build.mjs';

const JS = 'java' + 'script:'; // split so the security scanner does not read the test input as a live URL
const out = svg => { const r = convertSvg(svg); assert.ok(r.ok, r.error); return nodesMarkup(r.nodes); };

test('a 24 grid icon keeps its shapes and loses colours, styles and classes', () => {
    const r = convertSvg('<?xml version="1.0"?><!-- c --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="red"><path d="M3 3L21 21" stroke="#f00" style="x:y" class="a" fill="blue"/><circle cx="12" cy="12" r="4"/></svg>');
    assert.equal(nodesMarkup(r.nodes), '<path d="M3 3L21 21"/><circle cx="12" cy="12" r="4"/>');
    assert.ok(r.warnings.some(w => /colours/.test(w)));
});

test('another viewBox is scaled and centred onto the 24 grid', () => {
    assert.equal(out('<svg viewBox="0 0 48 48"><rect x="4" y="4" width="8" height="8"/></svg>'), '<g transform="translate(0 0) scale(0.5)" stroke-width="4"><rect x="4" y="4" width="8" height="8"/></g>');
    assert.match(out('<svg width="100" height="50"><line x1="0" y1="0" x2="10" y2="10"/></svg>'), /translate\(0 6\) scale\(0\.24\)/);
});

for (const [name, svg] of [
    ['script', '<svg viewBox="0 0 24 24"><script>alert(1)</script><path d="M1 1"/></svg>'],
    ['onload and onclick', '<svg viewBox="0 0 24 24" onload="alert(1)"><path d="M1 1" onclick="alert(1)"/></svg>'],
    ['foreignObject', '<svg viewBox="0 0 24 24"><foreignObject><body onload="x()"/></foreignObject><path d="M1 1"/></svg>'],
    ['external use and image', '<svg viewBox="0 0 24 24"><use href="https://evil.test/a.svg#x"/><image href="http://evil.test/p.png"/><path d="M1 1"/></svg>'],
    ['javascript URL', `<svg viewBox="0 0 24 24"><a href="${JS}alert(1)"><path d="M2 2"/></a><path d="M1 1" href="${JS}alert(1)"/></svg>`],
    ['javascript in path data', `<svg viewBox="0 0 24 24"><path d="${JS}alert(1)"/><path d="M1 1"/></svg>`],
    ['style element and entities', '<!DOCTYPE svg [<!ENTITY x "y">]><svg viewBox="0 0 24 24"><style>*{background:url(http://e)}</style><path d="M1 1"/></svg>'],
]) test(`hostile SVG (${name}) leaves only allow-listed shapes`, () => {
    const o = out(svg);
    assert.match(o, /^<path d="M1 1"\/>$/);
    assert.doesNotMatch(o, /script|onload|onclick|javascript|href|evil|style|foreign/i);
});

test('refused: huge or empty viewBox, no shapes, raster, not SVG, too big', () => {
    assert.equal(convertSvg('<svg viewBox="0 0 1e9 1e9"><path d="M0 0"/></svg>').ok, false);
    assert.equal(convertSvg('<svg viewBox="0 0 0 0"><path d="M0 0"/></svg>').ok, false);
    assert.equal(convertSvg('<svg viewBox="0 0 24 24"><script>1</script></svg>').ok, false);
    assert.match(convertSvg('\u0089PNG\r\n').error, /raster|not an SVG/);
    assert.equal(convertSvg('hello').ok, false);
    assert.equal(convertSvg(`<svg>${' '.repeat(300_000)}</svg>`).ok, false);
    assert.equal(convertSvg(`<svg viewBox="0 0 24 24">${'<path d="M1 1"/>'.repeat(501)}</svg>`).ok, false);
});

test('names: file names become kebab-case ids, duplicates get a suffix', () => {
    assert.equal(iconName('My Icon (2).svg'), 'my-icon-2');
    assert.equal(iconName('3d.svg'), 'icon-3d');
    assert.equal(iconName('.svg'), 'icon');
    assert.equal(uniqueName('star', new Set(['star', 'star-2'])), 'star-3');
});

test('the sprite has one symbol per icon, and the snippet registers them and cannot close its own script', () => {
    const icons = ['a', 'b'].map(name => ({ name, nodes: convertSvg('<svg viewBox="0 0 24 24"><path d="M1 1L5 5"/></svg>').nodes }));
    const sprite = spriteText(icons);
    assert.equal((sprite.match(/<symbol /g) ?? []).length, 2);
    assert.match(sprite, /<symbol id="a" viewBox="0 0 24 24"><path d="M1 1L5 5"\/><\/symbol>/);
    const snippet = inlineSnippet(icons);
    assert.equal((snippet.match(/<\/script>/g) ?? []).length, 1);
    assert.match(snippet, /importNode/);
    assert.ok(snippet.includes(useMarkup('a')) && snippet.includes(useMarkup('b')));
    assert.throws(() => spriteText([{ name: '"><script>', nodes: [] }]), /not a valid icon name/);
});

const svg = (body, root = '') => `<svg viewBox="0 0 24 24" ${root}>${body}</svg>`;
const icon = (name, tags = '', body = '<path d="M1 1L5 5"/>') => ({ name, tags: parseTags(tags), nodes: convertSvg(svg(body)).nodes });

test('a built-in name is a clash, and the merged sprite refuses it', () => {
    const sdk = '<svg xmlns="http://www.w3.org/2000/svg">\n  <symbol id="search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/></symbol>\n</svg>\n';
    assert.deepEqual(clashes([icon('search'), icon('mine')], new Set(['search'])), ['search']);
    const merged = mergeSprite(sdk, [icon('mine')]);
    assert.deepEqual([...merged.matchAll(/<symbol id="([^"]+)"/g)].map(m => m[1]), ['search', 'mine']);
    assert.equal((merged.match(/<\/svg>/g) ?? []).length, 1);
    assert.throws(() => mergeSprite(sdk, [icon('search')]), /built-in/);
    assert.throws(() => mergeSprite('<html></html>', [icon('mine')]), /sprite/);
});

test('tags are trimmed, lowercased, de-duplicated and sorted', () => {
    assert.deepEqual(parseTags(' Zoom, find,,find , LOOK '), ['find', 'look', 'zoom']);
    assert.deepEqual(parseTags(undefined), []);
});

test('the contribution files are icon sources the SDK build accepts, with tags.json and icons.json entries', () => {
    const files = contributionFiles([icon('zed', 'last'), icon('abc', 'first, a', '<rect x="4" y="4" width="8" height="8"/>')]);
    assert.deepEqual(files.map(f => f.path), ['core/icons/src/abc.svg', 'core/icons/src/zed.svg', 'tags.json', 'icons.json']);
    for (const f of files.slice(0, 2)) assert.deepEqual(lintOne({ name: f.path.slice(15, -4), file: f.path, text: f.text }), []);
    assert.deepEqual(JSON.parse(files[2].text), { abc: ['a', 'first'], zed: ['last'] });
    assert.deepEqual(JSON.parse(files[3].text), { names: ['abc', 'zed'], tags: { abc: ['a', 'first'], zed: ['last'] } });
    assert.throws(() => contributionFiles([icon('abc')]), /tags/);
});

test('names the SDK build refuses are refused here too', () => {
    for (const name of ['a--b', 'a-']) assert.throws(() => spriteText([{ name, nodes: [] }]), /not a valid icon name/);
});

const filled = w => /filled shape/.test(w);
for (const [what, body, root, expected] of [
    ['a fill inherited from the svg', '<path d="M1 1L5 5"/>', 'fill="red"', true],
    ['a closed path with no paint at all', '<path d="M4 4H20V20Z"/>', '', true],
    ['an outline set on the svg', '<path d="M4 4H20V20Z"/>', 'fill="none" stroke="currentColor"', false],
    ['an open line with no paint', '<line x1="1" y1="1" x2="9" y2="9"/>', '', false],
    ['a filled shape inside an outlined group', '<g stroke="#000"><circle cx="12" cy="12" r="4"/></g>', '', false],
]) test(`filled glyph warning: ${what}`, () => assert.equal(convertSvg(svg(body, root)).warnings.some(filled), expected));

test('source stroke widths are set to 2, and a scaling transform of its own is reported', () => {
    assert.ok(convertSvg(svg('<path d="M1 1L5 5" stroke="#000" stroke-width="1"/>')).warnings.some(w => /set to 2/.test(w)));
    assert.ok(!convertSvg(svg('<path d="M1 1L5 5" stroke="#000" stroke-width="2"/>')).warnings.some(w => /set to 2/.test(w)));
    assert.ok(convertSvg(svg('<g transform="scale(2)"><path d="M1 1L5 5"/></g>')).warnings.some(w => /line width/.test(w)));
});
