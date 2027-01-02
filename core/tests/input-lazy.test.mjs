// pk-input's default-off features load on demand (#2340): the built element carries neither the money code nor the reveal and copy code.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

test('the built pk-input imports money and the reveal/copy code lazily', () => {
    const built = read('../dist/elements/input.js');
    assert.match(built, /import\(["']\.\.\/js\/input-money\.js["']\)/);
    assert.match(built, /import\(["']\.\.\/js\/input-extras\.js["']\)/);
    assert.doesNotMatch(built, /Enter an amount|Hide password|Copied/);
    assert.doesNotMatch(built, /from\s*["']\.\.\/js\/input-(money|extras)\.js/);
});
