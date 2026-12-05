// .pkscript (#1997 step 11), pure part: the parser and the runner over a fake host. Hostile text stays text; the caps hold; the document is never an input.
import './needs-bootstrap.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseScript, runScript, LIMITS } from '../modules/layout-builder/pkscript-logic.js';

// A fake page: toggleBtn toggles side.collapsed; the clock only moves when the script sleeps.
function world() {
    let t = 0;
    const side = { collapsed: false, title: 'Main', textContent: ' Menu ', getAttribute: n => (n === 'title' ? 'Main' : null), click() {} };
    const btn = { click() { side.collapsed = !side.collapsed; }, getAttribute: () => null, textContent: 'Toggle' };
    const els = { toggleBtn: btn, side };
    const log = [];
    return { side, log, host: { find: n => els[n] ?? null, sleep: async ms => { log.push(ms); t += ms; }, now: () => t } };
}
const texts = r => r.lines.map(l => l.text);

test('a passing script prints one ok line per step and a summary', async () => {
    const { host, side } = world();
    const r = await runScript('# open it\nclick toggleBtn\nexpect side collapsed is true\nexpect side text is Menu\nexpect side attr title contains Ma\nexpect side collapsed not false\nwait 100', host);
    assert.equal(r.passed, true);
    assert.equal(r.lines.length, 7);
    assert.ok(r.lines.every(l => l.level === 'ok'));
    assert.match(texts(r).at(-1), /^passed: 6 steps$/);
    assert.equal(side.collapsed, true);
});

test('a failing expect prints expected and actual and stops', async () => {
    const { host } = world();
    const r = await runScript('click toggleBtn\nexpect side collapsed is false\nclick toggleBtn', host);
    assert.equal(r.passed, false);
    assert.deepEqual(r.lines.map(l => l.level), ['ok', 'error', 'error']);
    assert.match(r.lines[1].text, /expected "false", got "true"/);
    assert.match(r.lines[2].text, /failed at step 2 of 3/);
});

test('an unknown step, a bad value and a missing element are refused as text', async () => {
    const { host } = world();
    for (const s of ['frobnicate x', 'click', 'expect side collapsed maybe true', 'expect side collapsed is', 'wait soon', 'wait 99999', 'wait until click x', 'expect side constructor is x', '']) {
        const r = await runScript(s, host);
        assert.equal(r.passed, false, s);
        assert.match(r.lines[0].text, /^not run: /);
    }
    const r = await runScript('click nothing', host);
    assert.match(texts(r)[0], /no element named "nothing"/);
});

test('hostile targets are refused: selectors, addresses and markup are never looked up', async () => {
    const { host } = world();
    let looked = 0;
    host.find = () => { looked++; return null; };
    for (const bad of ['[onclick]', 'go javascript:alert(1)', '#side', 'a b', '<img src=x onerror=alert(1)>', 'div > p', '../x']) {
        for (const line of [`click "${bad}"`, `expect "${bad}" text is x`]) {
            const r = await runScript(line, host);
            assert.equal(r.passed, false, line);
            assert.match(r.lines[0].text, /not an element name/);
        }
    }
    assert.equal(looked, 0);
});

test('the step cap, the wait cap and the total time are enforced', async () => {
    const { host, log } = world();
    const many = Array.from({ length: LIMITS.steps + 1 }, () => 'click toggleBtn').join('\n');
    assert.match((await runScript(many, host)).lines[0].text, /at most 50 steps/);
    assert.equal((await runScript(Array.from({ length: LIMITS.steps }, () => 'wait 0').join('\n'), host)).passed, true);
    const r = await runScript('wait until expect side collapsed is true', host);
    assert.equal(r.passed, false);
    assert.ok(log.reduce((a, b) => a + b, 0) <= LIMITS.waitMs + LIMITS.pollMs, 'polling stops at the wait cap');
    assert.match(r.lines[0].text, /expected "true", got "false"/);
    const long = await runScript(Array.from({ length: 8 }, () => 'wait 5000').join('\n'), host);
    assert.equal(long.passed, false);
    assert.match(long.lines.at(-2).text, /longer than 30 s/);
});

test('wait until passes as soon as the condition holds', async () => {
    const { host, side } = world();
    const sleep = host.sleep;
    host.sleep = async ms => { await sleep(ms); side.collapsed = true; };
    const r = await runScript('wait until expect side collapsed is true', host);
    assert.equal(r.passed, true);
});

test('the runner takes no document: it only calls find, click, sleep and now', async () => {
    const { host } = world();
    assert.deepEqual(Object.keys(host).sort(), ['find', 'now', 'sleep']);
    assert.equal(parseScript('click a\nexpect a text is "x y"').steps[1].value, 'x y');
});

test('the script command asks the Commands tab to toggle the Script box and is listed in help and completion', async () => {
    const { runCommand, complete, COMMANDS } = await import('../modules/layout-builder/commands-logic.js');
    const { createRegistry, emptyDoc } = await import('../js/layout-model.js');
    const fs = await import('node:fs');
    const registry = createRegistry(JSON.parse(fs.readFileSync(new URL('../dist/elements/api.json', import.meta.url), 'utf8')));
    const env = { doc: emptyDoc(), registry };
    const r = runCommand('script', env);
    assert.equal(r.script, true);
    assert.equal(r.doc, undefined);
    assert.ok(COMMANDS.includes('script'));
    assert.ok(runCommand('help', env).lines.some(l => l.text.startsWith('script ')));
    assert.deepEqual(complete('scr', env).map(c => c.value), ['script']);
});
