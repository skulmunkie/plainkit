// A tap on a touch screen leaves :hover on the last thing touched (#2358), so the build puts every hover style behind (hover: hover).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hoverOnly } from '../tools/hover.mjs';

const flat = css => css.replace(/\s+/g, ' ').trim();

test('a hover rule is wrapped, and other selectors in its list stay outside', () => {
    assert.equal(flat(hoverOnly('a:hover { color: red; }')), '@media (hover: hover) { a:hover { color: red; } }');
    assert.equal(flat(hoverOnly(':host(:hover), :host(:focus) { color: red; }')), ':host(:focus) { color: red; } @media (hover: hover) { :host(:hover) { color: red; } }');
    assert.equal(flat(hoverOnly('.a:not(.b, .c):hover, .d { x: 1 }')), '.d { x: 1 } @media (hover: hover) { .a:not(.b, .c):hover { x: 1 } }');
});

test('a nested rule is wrapped inside its parent', () => {
    assert.equal(flat(hoverOnly('t { & tr { c: 1; &:hover { x: 1 } } }')), 't { & tr { c: 1; @media (hover: hover) { &:hover { x: 1 } } } }');
});

test('rules inside a media query are wrapped in place; everything else is untouched', () => {
    assert.equal(flat(hoverOnly('@media (min-width: 1px) { a:hover { x: 1 } b { y: 2 } }')), '@media (min-width: 1px) { @media (hover: hover) { a:hover { x: 1 } } b { y: 2 } }');
    const plain = '/* :hover { } */\nb { content: "{:hover}"; }\n@keyframes k { to { x: 1 } }\n@import url(a.css);';
    assert.equal(hoverOnly(plain), plain);
});

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
test('no built stylesheet or element has a hover style outside (hover: hover)', () => {
    const files = [path.join(dist, 'plainkit.css'), ...fs.readdirSync(path.join(dist, 'elements')).filter(f => f.endsWith('.js')).map(f => path.join(dist, 'elements', f))];
    assert.ok(files.length > 50, 'run node scripts/bootstrap.mjs first');
    for (const file of files) {
        const text = fs.readFileSync(file, 'utf8');
        const css = file.endsWith('.css') ? text : [...text.matchAll(/static css=("(?:[^"\\]|\\.)*")/g)].map(m => JSON.parse(m[1])).join('\n');
        assert.equal(flat(hoverOnly(css)), flat(css), path.basename(file));
    }
});

// The lazy parts hold their CSS in a script, which the build does not rewrite: those strings carry the guard themselves. `:not(:hover)` is not a hover style.
test('no stylesheet held in a script has a hover style outside (hover: hover)', () => {
    const js = path.join(dist, '..', 'js'), bad = [];
    for (const file of fs.readdirSync(js, { recursive: true }).filter(f => f.endsWith('.js'))) {
        const text = fs.readFileSync(path.join(js, file), 'utf8').replace(/@media \(hover: ?hover\) ?\{(?:[^{}]|\{[^{}]*\})*\}/g, '');
        if (/(?<!:not\():hover[^{};'`\n]*\{/.test(text)) bad.push(file);
    }
    assert.deepEqual(bad, []);
});
