import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jsLiteral } from '../js-literal.mjs';

test('jsLiteral evaluates back to the same value and never emits a raw angle bracket or line separator', () => {
    for (const v of ['a</script><b>', 'x\u2028y\u2029z', 'plain', 12, null, { k: ['<!--'] }]) {
        const src = jsLiteral(v);
        assert.doesNotMatch(src, /[<>\u2028\u2029]/);
        assert.deepEqual(eval('(' + src + ')'), v);
    }
});
