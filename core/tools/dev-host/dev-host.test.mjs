import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { startDevHost } from './host.mjs';

const ORIGIN = 'http://localhost:5341';
const node = process.execPath;
const TASKS = {
    hello: { argv: [node, '-e', "process.stdout.write('hi \\x1b[31mred\\x1b[0m \\x07\\x00\\u202e ok\\r\\n')"] },
    echo: { argv: [node, '-e', 'process.stdout.write(JSON.stringify(process.argv.slice(1)))', '--'], args: { name: { pattern: /^[a-z]{1,8}$/ }, mode: { oneOf: ['fast', 'slow'], flag: '--mode' } } },
    slow: { argv: [node, '-e', 'setTimeout(() => {}, 3000)'] },
    flood: { argv: [node, '-e', "process.stdout.write('x'.repeat(100000))"] },
};
const mask = (text, op = 1) => {
    const body = Buffer.from(text), key = crypto.randomBytes(4), n = body.length;
    const head = n < 126 ? Buffer.from([0x80 | op, 0x80 | n]) : Buffer.from([0x80 | op, 0x80 | 126, n >> 8, n & 255]);
    return Buffer.concat([head, key, Buffer.from(body.map((b, i) => b ^ key[i & 3]))]);
};

// A bare client: resolves { socket, frames, closed } on a 101, or { status } on a refusal.
function connect(host, { origin = ORIGIN, token = host.token, hostHeader = `127.0.0.1:${host.port}`, proto } = {}) {
    return new Promise((resolve, reject) => {
        const headers = { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'), Host: hostHeader };
        if (origin) headers.Origin = origin;
        const p = proto === undefined ? (token === null ? null : `pk-dev.${token}`) : proto;
        if (p) headers['Sec-WebSocket-Protocol'] = p;
        const req = http.request({ host: '127.0.0.1', port: host.port, headers });
        req.on('response', res => { res.resume(); resolve({ status: res.statusCode }); });
        req.on('upgrade', (res, socket) => {
            const c = { status: 101, socket, frames: [], closed: false, waiters: [] };
            let buf = Buffer.alloc(0);
            socket.on('data', d => {
                buf = Buffer.concat([buf, d]);
                for (;;) {
                    if (buf.length < 2) break;
                    let len = buf[1] & 127, off = 2;
                    if (len === 126) { if (buf.length < 4) break; len = buf.readUInt16BE(2); off = 4; }
                    if (buf.length < off + len) break;
                    const op = buf[0] & 15, payload = buf.subarray(off, off + len);
                    buf = buf.subarray(off + len);
                    if (op === 8) c.close = payload.length ? payload.readUInt16BE(0) : 1005;
                    else { c.frames.push(JSON.parse(payload.toString())); }
                    c.waiters.splice(0).forEach(w => w());
                }
            });
            socket.on('error', e => { c.error = e.code; });
            socket.on('close', () => { c.closed = true; c.waiters.splice(0).forEach(w => w()); });
            resolve(c);
        });
        req.on('error', reject);
        req.end();
    });
}
const until = (c, cond) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout; frames: ' + JSON.stringify(c.frames))), 5000);
    const check = () => { if (cond()) { clearTimeout(t); resolve(); } else c.waiters.push(check); };
    check();
});
const send = (c, host, m) => c.socket.write(mask(JSON.stringify({ v: 1, token: host.token, ...m })));
const withHost = (name, opts, fn) => test(name, async () => {
    const host = await startDevHost({ tasks: TASKS, origins: [ORIGIN], ...opts });
    try { await fn(host); } finally { await host.close(); }
});
const nextFor = async (c, id, type) => { await until(c, () => c.frames.some(f => f.id === id && f.type === type)); return c.frames.find(f => f.id === id && f.type === type); };

test('refusal: a non-loopback bind is refused', async () => {
    for (const host of ['0.0.0.0', '::', '192.168.1.5', 'localhost', 'example.com', '']) await assert.rejects(startDevHost({ host, origins: [ORIGIN] }), /loopback only/);
});
test('the host binds the loopback address only, on a random port', async () => {
    const h = await startDevHost({ origins: [ORIGIN] });
    const h2 = await startDevHost({ origins: [ORIGIN] });
    try { assert.equal(h.host, '127.0.0.1'); assert.ok(h.port > 0 && h.port !== h2.port); assert.ok(h.token.length >= 40 && h.token !== h2.token); } finally { await h.close(); await h2.close(); }
});
withHost('refusal: wrong token at connect', {}, async host => {
    assert.equal((await connect(host, { token: 'x'.repeat(43) })).status, 401);
    assert.equal((await connect(host, { token: null })).status, 401);
});
withHost('refusal: wrong Origin', {}, async host => assert.equal((await connect(host, { origin: 'http://evil.example' })).status, 403));
withHost('refusal: missing Origin', {}, async host => assert.equal((await connect(host, { origin: null })).status, 403));
withHost('refusal: a rebinding Host header', {}, async host => assert.equal((await connect(host, { hostHeader: `evil.example:${host.port}` })).status, 421));
withHost('refusal: wrong token on a message closes without a reply', {}, async host => {
    const c = await connect(host);
    c.socket.write(mask(JSON.stringify({ v: 1, token: 'nope', id: '1', type: 'hello' })));
    await until(c, () => c.closed);
    assert.equal(c.close, 1008);
    assert.deepEqual(c.frames, []);
});
withHost('refusal: a message with no token', {}, async host => {
    const c = await connect(host);
    c.socket.write(mask(JSON.stringify({ v: 1, id: '1', type: 'hello' })));
    await until(c, () => c.closed);
    assert.equal(c.close, 1008);
});
withHost('hello lists no tasks and reports terminal off without --terminal', {}, async host => {
    const c = await connect(host);
    send(c, host, { id: 'h', type: 'hello' });
    const r = await nextFor(c, 'h', 'ready');
    assert.deepEqual([r.v, r.terminal, r.tasks], [1, false, []]);
});
withHost('refusal: shell channel is off without --terminal', {}, async host => {
    const c = await connect(host);
    send(c, host, { id: 'r', type: 'run', task: 'hello' });
    assert.equal((await nextFor(c, 'r', 'error')).code, 'terminal-off');
    assert.ok(!c.frames.some(f => f.type === 'started' || f.type === 'out'));
});
withHost('refusal: oversize frame', {}, async host => {
    const c = await connect(host);
    c.socket.write(mask(JSON.stringify({ v: 1, token: host.token, id: 'big', type: 'hello', pad: 'a'.repeat(5000) })));
    await until(c, () => c.closed);
    assert.equal(c.close, 1009);
});
withHost('refusal: binary, fragmented and unmasked frames', { terminal: true }, async host => {
    const cases = [Buffer.from([0x82, 0x81, 1, 2, 3, 4, 0]), Buffer.from([0x01, 0x81, 1, 2, 3, 4, 0]), Buffer.from([0x81, 0x01, 0x41])];
    for (const bytes of cases) { const c = await connect(host); c.socket.write(bytes); await until(c, () => c.closed); assert.ok([1002, 1003].includes(c.close)); }
});
withHost('refusal: not JSON, bad version and unknown type', { terminal: true }, async host => {
    const c = await connect(host);
    c.socket.write(mask('{nope'));
    await until(c, () => c.frames.length === 1);
    assert.equal(c.frames[0].code, 'bad-frame');
    c.socket.write(mask(JSON.stringify({ v: 2, token: host.token, id: 'v', type: 'hello' })));
    assert.equal((await nextFor(c, 'v', 'error')).code, 'bad-version');
    send(c, host, { id: 'u', type: 'shell' });
    assert.equal((await nextFor(c, 'u', 'error')).code, 'unknown-type');
});
withHost('refusal: unknown task, including names that are paths or commands', { terminal: true }, async host => {
    const c = await connect(host);
    for (const [i, task] of ['nope', 'rm -rf /', '../hello', 'constructor', '__proto__', 'hello; ls', undefined, 5].entries()) {
        send(c, host, { id: `t${i}`, type: 'run', task });
        assert.equal((await nextFor(c, `t${i}`, 'error')).code, 'unknown-task', String(task));
    }
});
withHost('refusal: argument injection attempts never reach a process', { terminal: true }, async host => {
    const c = await connect(host);
    const bad = [{ name: '; rm -rf /' }, { name: '$(id)' }, { name: 'a\nb' }, { name: '`id`' }, { name: '--help' }, { name: '-x' }, { name: ['a'] }, { name: 7 }, { mode: 'fast; ls' }, { mode: 'FAST' },
        { other: 'a' }, { '--eval': 'x' }, { __proto__: 'a', constructor: 'a' }, 'a', ['a']];
    for (const [i, args] of bad.entries()) {
        send(c, host, { id: `a${i}`, type: 'run', task: 'echo', args });
        const e = await nextFor(c, `a${i}`, 'error');
        assert.equal(e.code, 'bad-args', JSON.stringify(args));
    }
    assert.ok(!c.frames.some(f => f.type === 'started'));
    // task without declared args refuses any
    send(c, host, { id: 'n', type: 'run', task: 'hello', args: { name: 'a' } });
    assert.equal((await nextFor(c, 'n', 'error')).code, 'bad-args');
});
withHost('a declared, valid argument is passed as one argv element, never through a shell', { terminal: true }, async host => {
    const c = await connect(host);
    send(c, host, { id: 'ok', type: 'run', task: 'echo', args: { name: 'abc', mode: 'fast' } });
    await nextFor(c, 'ok', 'exit');
    const out = c.frames.filter(f => f.type === 'out').map(f => f.data).join('');
    assert.deepEqual(JSON.parse(out), ['abc', '--mode', 'fast']);
});
withHost('refusal: concurrent task limit', { terminal: true, limits: { maxConcurrent: 2 } }, async host => {
    const c = await connect(host);
    for (const id of ['s1', 's2']) { send(c, host, { id, type: 'run', task: 'slow' }); await nextFor(c, id, 'started'); }
    send(c, host, { id: 's3', type: 'run', task: 'slow' });
    assert.equal((await nextFor(c, 's3', 'error')).code, 'busy');
    send(c, host, { id: 's1', type: 'cancel' }); // cancelling frees a slot
    await nextFor(c, 's1', 'exit');
    send(c, host, { id: 's4', type: 'run', task: 'hello' });
    await nextFor(c, 's4', 'started');
    for (const id of ['s2']) send(c, host, { id, type: 'cancel' });
});
withHost('refusal: message rate limit', { terminal: true, limits: { perSecond: 5 } }, async host => {
    const c = await connect(host);
    for (let i = 0; i < 8; i++) send(c, host, { id: `m${i}`, type: 'hello' });
    await until(c, () => c.frames.some(f => f.code === 'rate'));
    for (let i = 8; i < 16; i++) send(c, host, { id: `m${i}`, type: 'hello' });
    await until(c, () => c.closed);
    assert.equal(c.close, 1008);
});
withHost('refusal: connection limit', { limits: { maxConnections: 1 } }, async host => {
    const a = await connect(host);
    assert.equal((await connect(host)).status, 503);
    a.socket.destroy();
});
withHost('output frames are text only: control bytes, escapes and bidi overrides are removed', { terminal: true }, async host => {
    const c = await connect(host);
    send(c, host, { id: 'o', type: 'run', task: 'hello' });
    const exit = await nextFor(c, 'o', 'exit');
    const data = c.frames.filter(f => f.type === 'out').map(f => f.data).join('');
    assert.equal(data, 'hi red  ok\n');
    assert.equal(exit.code, 0);
    for (const f of c.frames) assert.ok(Object.values(f).every(v => typeof v !== 'object' || v === null || Array.isArray(v)));
    assert.ok(!/[\u0000-\u0008\u000b-\u001f\u007f-\u009f‪-‮]/.test(data));
});
withHost('output is capped per frame and in total, and the task is stopped', { terminal: true, limits: { outChunk: 1000, outCap: 5000 } }, async host => {
    const c = await connect(host);
    send(c, host, { id: 'f', type: 'run', task: 'flood' });
    const exit = await nextFor(c, 'f', 'exit');
    const outs = c.frames.filter(f => f.type === 'out');
    assert.ok(outs.every(f => f.data.length <= 1000));
    assert.equal(outs.reduce((n, f) => n + f.data.length, 0), 5000);
    assert.equal(exit.truncated, true);
});
test('the token is not in the host log output', async () => {
    const writes = [];
    const orig = process.stderr.write, origOut = process.stdout.write;
    process.stderr.write = (s, ...r) => { writes.push(String(s)); return true; };
    process.stdout.write = (s, ...r) => { writes.push(String(s)); return true; };
    const orgLog = console.log, orgWarn = console.warn, orgInfo = console.info;
    for (const k of ['log', 'warn', 'info']) console[k] = (...a) => writes.push(a.join(' '));
    let token;
    try {
        const h = await startDevHost({ origins: [ORIGIN] });
        token = h.token;
        await connect(h, { origin: 'http://evil.example' });
        await connect(h, { token: 'x' });
        await h.close();
    } finally { process.stderr.write = orig; process.stdout.write = origOut; console.log = orgLog; console.warn = orgWarn; console.info = orgInfo; }
    assert.ok(!writes.join('\n').includes(token));
});
test('a JSON registry pattern must match the whole value, and an argument without a rule is refused at start', async () => {
    const { checkRegistry, buildArgv } = await import('./tasks.mjs');
    const def = checkRegistry({ t: { argv: ['x'], args: { v: { pattern: 'a|b' } } } }).get('t');
    assert.deepEqual(buildArgv(def, { v: 'a' }).argv, ['x', 'a']);
    for (const v of ['xa', 'ab', 'a b', 'a\nb']) assert.ok(buildArgv(def, { v }).error, v);
    assert.throws(() => checkRegistry({ t: { argv: ['x'], args: { v: {} } } }), /needs a pattern/);
    assert.throws(() => checkRegistry({ 'Bad Name': { argv: ['x'] } }), /task name/);
});
