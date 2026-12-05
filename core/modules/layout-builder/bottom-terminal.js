// The builder's Terminal tab (#1997 step 13): a client of the local dev host's protocol v1 (core/tools/dev-host/host.mjs, threat model docs/dev-host-threat-model.md).
// The user pastes the host address and the launch token printed by the host; both stay in this closure (no storage, no URL, no log). Everything the host sends is
// shown with textContent only: escape sequences and markup are text. The client never evaluates what it receives, never builds a command (a task is a name from the
// host's own `hello` list) and only talks to a loopback address. Loaded the first time the tab is shown; no host answering is the normal state.
import { h, on, later } from '../../js/mount-support.js';

const ADDRESS = /^(?:ws:\/\/)?(127\.0\.0\.1|\[::1\]):(\d{1,5})$/;
const MAX_TEXT = 100000, CONNECT_MS = 3000;
const HELP = 'Start the dev host next to your app: node tools/dev-host/dev-host.mjs --origin <this page\'s origin> --terminal --tasks registry.json. It prints an address and a token: paste both here. The host app\'s CSP needs the opt-in connect-src ws://127.0.0.1:<port> (docs/dev-host-threat-model.md, docs/tool-modules.md).';

export function mountTerminal(el, ctx) {
    const doc = el.ownerDocument, win = doc.defaultView;
    const address = h(doc, 'pk-input', { label: 'Host address', placeholder: '127.0.0.1:5000', autocomplete: 'off', spellcheck: 'false', 'data-address': '' });
    const token = h(doc, 'pk-input', { label: 'Token', placeholder: 'Token', type: 'password', autocomplete: 'off', 'data-token': '' });
    const connect = h(doc, 'pk-button', { size: 'mini', 'data-connect': '' }, 'Connect');
    const create = h(doc, 'pk-split-button', { slot: 'actions', variant: 'ghost', disabled: true, 'data-new': '' }, 'New task');
    const close = h(doc, 'pk-button', { slot: 'actions', size: 'mini', variant: 'ghost', disabled: true, 'data-close': '' }, 'Close');
    const bar = h(doc, 'pk-toolbar', { heading: 'Terminal', note: 'Not connected' }, address, token, connect, create, close);
    const help = h(doc, 'p', { class: 'muted', role: 'status', 'data-help': '' });
    const output = h(doc, 'pre', { slot: 'start', tabindex: 0, 'aria-label': 'Task output', 'data-output': '' });
    const sessions = h(doc, 'pk-list', { slot: 'end', dense: true, label: 'Sessions', 'data-sessions': '' });
    const split = h(doc, 'pk-splitter', { size: 70, min: 30, max: 85, label: 'Resize output and sessions' }, output, sessions);
    el.replaceChildren(bar, help, split);

    let socket = null, secret = '', tasks = [], active = null, counter = 0, stopTimer = () => {}, offSocket = [];
    const list = new Map();   // session id -> { id, task, text, state }
    const say = (note, text) => { bar.setAttribute('note', note); help.textContent = text; };
    const send = (type, id, more = {}) => socket?.readyState === 1 && socket.send(JSON.stringify({ v: 1, token: secret, id, type, ...more }));

    function paint() {
        const s = list.get(active);
        output.textContent = s ? s.text : '';
        output.scrollTop = output.scrollHeight;
        sessions.replaceChildren(...[...list.values()].map(i => h(doc, 'button', { type: 'button', 'data-session': i.id, 'aria-current': i.id === active ? 'true' : null }, `${i.task} (${i.state})`)));
        close.toggleAttribute('disabled', !s);
    }
    function disconnect(note) {
        stopTimer(); offSocket.forEach(f => f()); offSocket = [];
        if (socket) { try { socket.close(); } catch (error) { ctx.log.warn('the terminal socket did not close cleanly', error); } }
        socket = null; secret = ''; tasks = [];
        for (const s of list.values()) if (s.state === 'running') s.state = 'disconnected';
        create.setAttribute('disabled', ''); create.replaceChildren('New task');
        say(note, HELP);
        paint();
    }
    function onFrame(text) {
        let m;
        try { m = JSON.parse(text); } catch (error) { ctx.log.warn('the dev host sent something that is not JSON', error); return; }
        if (!m || typeof m !== 'object') return;
        if (m.type === 'ready') {
            tasks = Array.isArray(m.tasks) ? m.tasks.filter(t => typeof t === 'string') : [];
            if (!m.terminal) { say('Terminal off', 'The host answered but was started without --terminal, so it refuses every task. Restart it with --terminal. ' + HELP); return; }
            say('Connected', tasks.length ? 'Choose a task from New task.' : 'The host has no tasks: pass --tasks registry.json.');
            create.replaceChildren(tasks[0] ?? 'New task', ...tasks.map(t => h(doc, 'button', { slot: 'menu', type: 'button', 'data-value': t }, t)));
            create.toggleAttribute('disabled', !tasks.length);
            return;
        }
        const s = list.get(m.id);
        if (m.type === 'error') {
            if (s) { s.state = m.code; s.text += `[${m.code}] ${String(m.message)}\n`; } else say('Refused', `${m.code}: ${String(m.message)}`);
        } else if (!s) return;
        else if (m.type === 'out') s.text = (s.text + String(m.data)).slice(-MAX_TEXT);
        else if (m.type === 'exit') s.state = `exit ${m.code}`;
        else if (m.type === 'started') s.state = 'running';
        paint();
    }
    function open() {
        const found = ADDRESS.exec(String(address.value ?? '').trim());
        const pasted = String(token.value ?? '').trim();
        token.value = '';   // the token is not kept in a field
        if (!found || !pasted) { say('Not connected', 'Enter the loopback address and the token the host printed. ' + HELP); return; }
        disconnect('Connecting');
        try { socket = new win.WebSocket(`ws://${found[1]}:${found[2]}`, `pk-dev.${pasted}`); } catch (error) { ctx.log.warn('the terminal address was refused', error); disconnect('Not connected'); return; }
        secret = pasted;
        const mine = socket;
        stopTimer = later(win, () => { if (socket === mine && mine.readyState !== 1) disconnect('Not connected'); }, CONNECT_MS);
        offSocket = [
            on(mine, 'open', () => { stopTimer(); send('hello', 'hello'); }),
            on(mine, 'message', e => { if (typeof e.data === 'string') onFrame(e.data); }),
            on(mine, 'close', () => { if (socket === mine) disconnect('Not connected'); }),
            on(mine, 'error', () => { if (socket === mine) disconnect('Not connected'); }),
        ];
    }
    function start(task) {
        if (!tasks.includes(task)) return;
        const id = `s${++counter}`;
        list.set(id, { id, task, text: '', state: 'starting' });
        active = id;
        send('run', id, { task });
        paint();
    }
    function closeActive() {
        const s = list.get(active);
        if (!s) return;
        if (s.state === 'running' || s.state === 'starting') send('cancel', s.id);
        list.delete(s.id);
        active = [...list.keys()].at(-1) ?? null;
        paint();
    }
    const offs = [
        on(connect, 'click', open),
        on(create, 'click', () => start(tasks[0])),
        on(create, 'pk-split-select', e => start(String(e.detail?.value))),
        on(close, 'click', closeActive),
        on(sessions, 'click', e => { const b = e.target.closest?.('[data-session]'); if (b && list.has(b.dataset.session)) { active = b.dataset.session; paint(); } }),
    ];
    say('Not connected', HELP);
    return { update() {}, destroy() { disconnect('Not connected'); offs.forEach(f => f()); }, focus: () => address.focus() };
}
