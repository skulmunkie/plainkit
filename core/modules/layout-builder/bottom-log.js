// The builder's Console and Events tabs (#1997 step 5): read-only views of what the builder said (its status line) and emitted (change, select, problem),
// formatted with the console module's logic (js/console-logic.js). Loaded the first time either tab is shown; the entries were buffered by the builder
// from the start, so nothing is missed.
import { makeEntry } from '../../js/console-logic.js';
import { h } from '../../js/mount-support.js';

const COLUMNS = [{ key: 'time', label: 'Time' }, { key: 'message', label: 'Message' }];
const clock = at => new Date(at).toLocaleTimeString([], { hour12: false });

function view(el, label, read) {
    const table = h(el.ownerDocument, 'pk-table', { label, density: 'compact', stickyHeader: true, columns: JSON.stringify(COLUMNS), rows: '[]' });
    el.replaceChildren(table);
    return { update() { table.setAttribute('rows', JSON.stringify(read().map((e, i) => ({ id: String(i), time: clock(e.at), message: e.text })))); } };
}

const entries = (feed, source) => feed.map(f => makeEntry(f.level, f.text, { source, at: f.at }));
export const mountConsole = (el, ctx) => view(el, 'Builder console', () => entries(ctx.feed.console, 'console'));
export const mountEvents = (el, ctx) => view(el, 'Builder events', () => entries(ctx.feed.events, 'events'));
