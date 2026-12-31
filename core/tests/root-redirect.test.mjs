// The site root (core/index.html, the Pages landing page) only redirects to the gallery with a meta refresh. Anything it renders outside <noscript> is painted
// for the moment before the browser leaves: the owner saw the page's link list as an unstyled bulleted list "bounce" into the real layout on first load.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
// Applied until nothing changes, so a removal cannot join the halves of another match.
const stable = (text, re) => { let out = text, prev; do { prev = out; out = out.replace(re, ''); } while (out !== prev); return out; };

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the root page redirects and renders nothing before it does (no first-load bounce)', () => {
    assert.match(html, /<meta http-equiv="refresh" content="0; url=app\.html#\/gallery">/);
    const body0 = html.match(/<body[^>]*>([\s\S]*)<\/body>/)[1];
    const body = stable(stable(body0, /<!--[\s\S]*?-->/g), /<noscript>[\s\S]*?<\/noscript>/g);
    assert.equal(body.trim(), '', 'visible body content would be painted before the redirect: put it in <noscript>');
});
