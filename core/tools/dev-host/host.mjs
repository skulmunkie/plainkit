// The local dev host (#1997 step 12, threat model: docs/dev-host-threat-model.md). A loopback-only WebSocket server that runs allow-listed tasks for
// a page served elsewhere. Without `terminal: true` (the CLI flag --terminal) it answers hello and refuses every task request.
//
// Protocol v1, JSON text frames, client -> host, every one carrying the launch token:
//   { v: 1, token, id, type: 'hello' }                          -> { v: 1, type: 'ready', id, terminal, tasks: [name] }
//   { v: 1, token, id, type: 'run', task, args?: { k: 'v' } }   -> { v: 1, type: 'started', id }, { type: 'out', id, data }..., { type: 'exit', id, code }
//   { v: 1, token, id, type: 'cancel' }                         -> the task of that id stops
// A refusal is { v: 1, type: 'error', id?, code, message }; codes: bad-frame, bad-version, bad-token (closes), terminal-off, unknown-task, bad-args,
// busy, rate, unknown-type. `data` is plain text already stripped of control bytes: render it with textContent.
import http from 'node:http';
import crypto from 'node:crypto';
import { createLogger } from '../../js/log.js';
import { accept, encodeText, encodeClose, createParser } from './ws.mjs';
import { checkRegistry, buildArgv, runTask } from './tasks.mjs';

const log = createLogger('dev-host');
export const LOOPBACK = ['127.0.0.1', '::1'];
export const LIMITS = Object.freeze({ maxFrame: 4096, maxConcurrent: 2, perSecond: 20, outChunk: 2048, outCap: 262144, maxConnections: 4 });
const SUBPROTOCOL = 'pk-dev.';

const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const sameToken = (a, b) => typeof a === 'string' && crypto.timingSafeEqual(sha(a), sha(b));

export async function startDevHost({ tasks = {}, terminal = false, origins = [], host = '127.0.0.1', limits = {} } = {}) {
    if (!LOOPBACK.includes(host)) throw new Error(`dev host: refusing to bind "${host}" (loopback only: ${LOOPBACK.join(', ')})`);
    const lim = { ...LIMITS, ...limits };
    const registry = checkRegistry(tasks);
    const allowed = new Set(origins);
    const token = crypto.randomBytes(32).toString('base64url');
    let running = 0;
    const sockets = new Set();

    const server = http.createServer((req, res) => { res.writeHead(404).end(); });
    const hostOk = h => typeof h === 'string' && (h === `127.0.0.1:${server.address().port}` || h === `[::1]:${server.address().port}`);
    const refuse = (socket, status) => { socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`); log.warn(`refused an upgrade (${status})`); };

    server.on('upgrade', (req, socket) => {
        const h = req.headers;
        if (!hostOk(h.host)) return refuse(socket, '421 Misdirected Request'); // DNS rebinding: the Host must be the loopback address and port
        if (!h.origin || !allowed.has(h.origin)) return refuse(socket, '403 Forbidden'); // missing or foreign Origin
        const offered = String(h['sec-websocket-protocol'] || '').split(',').map(s => s.trim());
        const proto = offered.find(p => p.startsWith(SUBPROTOCOL));
        if (!proto || !sameToken(proto.slice(SUBPROTOCOL.length), token)) return refuse(socket, '401 Unauthorized');
        if (String(h.upgrade).toLowerCase() !== 'websocket' || h['sec-websocket-version'] !== '13' || !h['sec-websocket-key']) return refuse(socket, '400 Bad Request');
        if (sockets.size >= lim.maxConnections) return refuse(socket, '503 Service Unavailable');
        socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept(h['sec-websocket-key'])}\r\nSec-WebSocket-Protocol: ${proto}\r\n\r\n`);
        sockets.add(socket);
        attach(socket);
    });

    function attach(socket) {
        const jobs = new Map();
        const times = [];
        const send = obj => { if (!socket.destroyed) socket.write(encodeText(JSON.stringify({ v: 1, ...obj }))); };
        const drop = code => { if (!socket.destroyed) socket.end(encodeClose(code)); };
        socket.on('close', () => { sockets.delete(socket); for (const j of jobs.values()) j.cancel(); });
        socket.on('error', e => log.warn('socket error', { code: e.code }));
        const parser = createParser({ maxFrame: lim.maxFrame, onClose: () => drop(1000), onError: drop, onText: text => handle(text) });
        socket.on('data', b => parser.push(b));

        function handle(text) {
            const now = Date.now();
            while (times.length && now - times[0] > 1000) times.shift();
            times.push(now);
            if (times.length > lim.perSecond * 2) return drop(1008);
            let m;
            try { m = JSON.parse(text); } catch { return send({ type: 'error', code: 'bad-frame', message: 'not JSON' }); }
            if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.id !== 'string' || m.id.length > 64) return send({ type: 'error', code: 'bad-frame', message: 'a frame is an object with a string id' });
            if (!sameToken(m.token, token)) return drop(1008); // no reply: nothing to learn from a wrong token
            if (m.v !== 1) return send({ type: 'error', id: m.id, code: 'bad-version', message: 'protocol version 1 only' });
            if (times.length > lim.perSecond) return send({ type: 'error', id: m.id, code: 'rate', message: 'too many messages' });
            if (m.type === 'hello') return send({ type: 'ready', id: m.id, terminal, tasks: terminal ? [...registry.keys()] : [] });
            if (m.type === 'cancel') { jobs.get(m.id)?.cancel(); return; }
            if (m.type !== 'run') return send({ type: 'error', id: m.id, code: 'unknown-type', message: 'unknown message type' });
            if (!terminal) return send({ type: 'error', id: m.id, code: 'terminal-off', message: 'the host was not started with --terminal' });
            if (typeof m.task !== 'string' || !registry.has(m.task)) return send({ type: 'error', id: m.id, code: 'unknown-task', message: 'no such task' });
            if (jobs.has(m.id)) return send({ type: 'error', id: m.id, code: 'bad-frame', message: 'id already running' });
            if (running >= lim.maxConcurrent) return send({ type: 'error', id: m.id, code: 'busy', message: 'too many running tasks' });
            const def = registry.get(m.task);
            const built = buildArgv(def, m.args);
            if (built.error) return send({ type: 'error', id: m.id, code: 'bad-args', message: built.error });
            running++;
            send({ type: 'started', id: m.id });
            jobs.set(m.id, runTask(def, built.argv, {
                cap: lim.outCap, chunk: lim.outChunk,
                send: f => { send({ id: m.id, ...f }); if (f.type === 'exit') { jobs.delete(m.id); running--; } },
            }));
        }
    }

    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, host, resolve); });
    log.info(`dev host listening on ${host}:${server.address().port}${terminal ? ' (terminal on)' : ''}`);
    return {
        port: server.address().port, host, token, terminal,
        close: () => new Promise(resolve => { for (const s of sockets) s.destroy(); server.close(() => resolve()); }),
    };
}
