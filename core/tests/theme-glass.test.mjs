// The optional Glass theme (#2273): one plain file (no imports, no urls), built to dist/themes, setting the surface and colour tokens, with solid fallbacks and AA text on the canvas and glass.
import './needs-bootstrap.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../tools/build.mjs';
import { contrastRatio } from './review/audit.js';

const css = build({ write: false }).out.get('dist/themes/glass.css');
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const over = (a, b, al) => a.map((v, i) => Math.round(v * al + b[i] * (1 - al)));

test('glass.css is built, self-contained and sets the issue values through existing tokens', () => {
    assert.ok(css, 'dist/themes/glass.css exists');
    assert.ok(!/@import|url\(|<style|expression\(/.test(css), 'no imports or urls: the file works from a flat asset folder');
    for (const v of ['--surface-tint: rgba(255, 255, 255, 0.72)', '--surface-blur: 18px', '--surface-saturate: 140%', '--surface-border-highlight: rgba(255, 255, 255, 0.85)', '--color-bg: #eef0f3', '--color-text: #17181a', '--color-muted: #626874', '--color-border: #e6e8ec', '--color-accent: #1d4ed8', '--color-accent-fill: #17181a', '--radius-lg: 18px', '0 8px 32px rgba(20, 25, 40, 0.14)', '--glass-dot: #d5d8de', '22px 22px']) assert.ok(css.includes(v), `glass.css sets ${v}`);
});

test('the card returns to its solid panel under reduced transparency and more contrast', () => {
    for (const q of ['prefers-reduced-transparency: reduce', 'prefers-contrast: more']) assert.match(css, new RegExp(`@media \\(${q}\\)[^\\n]*--pk-card-bg: var\\(--color-panel\\)`));
});

test('ink, muted and accent read at AA on the canvas and on the glass over it', () => {
    const canvas = rgb('#eef0f3'), glass = over([255, 255, 255], canvas, 0.72);
    for (const [name, fg] of [['ink', '#17181a'], ['muted', '#626874'], ['accent', '#1d4ed8']]) for (const bg of [canvas, glass]) assert.ok(contrastRatio(rgb(fg), bg) >= 4.5, `${name} on ${bg}`);
    assert.ok(contrastRatio([255, 255, 255], rgb('#17181a')) >= 7, 'white on the ink button');
});

test('the old atomm name is gone: no atomm.css is built and no source names it (#2287)', () => {
    assert.equal(build({ write: false }).out.get('dist/themes/atomm.css'), undefined);
    assert.match(css, /glass-canvas/);
    assert.doesNotMatch(css, /atomm/i);
});

test('glass has a dark mode: its own tokens, AA text on the canvas and glass, and a readable primary fill (#2388)', () => {
    const dark = css.match(/\[data-theme="dark"\] \{([^}]*)\}/)?.[1] ?? '';
    const v = n => dark.match(new RegExp(`--${n}: (#[0-9a-f]{6})`))?.[1] ?? assert.fail(`dark glass sets --${n}`);
    const tint = dark.match(/--surface-tint: rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/);
    assert.ok(tint, 'dark glass sets a tint');
    const canvas = rgb(v('color-bg')), glass = over(tint.slice(1, 4).map(Number), canvas, Number(tint[4]));
    for (const n of ['color-text', 'color-muted', 'color-accent']) for (const bg of [canvas, glass]) assert.ok(contrastRatio(rgb(v(n)), bg) >= 4.5, `${n} on ${bg}`);
    for (const fill of ['color-accent-fill', 'color-accent-fill-hover']) assert.ok(contrastRatio(rgb(v('btn-primary-fg')), rgb(v(fill))) >= 4.5, `text on ${fill}`);
    assert.match(css, /\[data-theme="dark"\] pk-card \{[^}]*--surface-tint|\[data-theme="dark"\] pk-card[ ,]/);
    for (const q of ['prefers-reduced-transparency: reduce', 'prefers-contrast: more']) assert.match(css, new RegExp(`@media \\(${q}\\)[^\\n]*\\[data-theme="dark"\\] pk-card`));
});
