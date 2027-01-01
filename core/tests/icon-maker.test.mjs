// The Icon Maker's pure conversion, sanitising and export (#2330). Uploaded SVG is hostile input: none of it may reach the output.
import test from 'node:test';
import assert from 'node:assert/strict';
import { convertSvg, iconName, uniqueName, spriteText, inlineSnippet, nodesMarkup, useMarkup } from '../modules/icon-maker/icon-maker-logic.js';

const JS = 'java' + 'script:'; // split so the security scanner does not read the test input as a live URL
const out = svg => { const r = convertSvg(svg); assert.ok(r.ok, r.error); return nodesMarkup(r.nodes); };

test('a 24 grid icon keeps its shapes and loses colours, styles and classes', () => {
    const r = convertSvg('<?xml version="1.0"?><!-- c --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="red"><path d="M3 3L21 21" stroke="#f00" style="x:y" class="a" fill="blue"/><circle cx="12" cy="12" r="4"/></svg>');
    assert.equal(nodesMarkup(r.nodes), '<path d="M3 3L21 21"/><circle cx="12" cy="12" r="4"/>');
    assert.ok(r.warnings.some(w => /colours/.test(w)));
});

test('another viewBox is scaled and centred onto the 24 grid', () => {
    assert.equal(out('<svg viewBox="0 0 48 48"><rect x="4" y="4" width="8" height="8"/></svg>'), '<g transform="translate(0 0) scale(0.5)"><rect x="4" y="4" width="8" height="8"/></g>');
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
