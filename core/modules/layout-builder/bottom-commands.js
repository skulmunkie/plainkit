// The builder's Commands tab (#1997 step 10): a command line over the page (commands-logic.js: select, insert, remove, move, set, bind, style, export, undo, redo, problems, help),
// with history on the arrow keys, completion on Tab and structured result lines. Loaded the first time the tab is shown. Output is text only (pk-table cells), never markup.
import { h, on } from '../../js/mount-support.js';
import { runCommand, complete } from './commands-logic.js';

const COLUMNS = [{ key: 'level', label: 'Result' }, { key: 'text', label: 'Output' }];
const MAX_OUT = 300, MAX_HISTORY = 100;

export function mountCommands(el, ctx) {
    const doc = el.ownerDocument;
    const input = h(doc, 'pk-input', { label: 'Command', placeholder: 'help', autocomplete: 'off', spellcheck: 'false', 'data-command': '' });
    const table = h(doc, 'pk-table', { label: 'Command output', density: 'compact', stickyHeader: true, columns: JSON.stringify(COLUMNS), rows: '[]' });
    el.replaceChildren(input, table);
    const out = [{ level: 'info', text: 'Type help for the commands. Up and Down recall earlier ones; Tab completes.' }];
    const history = [];
    let at = 0;
    const paint = () => {
        table.setAttribute('rows', JSON.stringify(out.map((l, i) => ({ id: String(i), level: l.level, text: l.text }))));
    };
    // Newest first: the result of the command just run is under the command line, with nothing to scroll to in a short group.
    const say = lines => { out.unshift(...lines); if (out.length > MAX_OUT) out.length = MAX_OUT; paint(); };
    const env = () => ({ doc: ctx.doc(), registry: ctx.registry, selected: ctx.selected() });

    function submit() {
        const line = String(input.value ?? '').trim();
        if (!line) return;
        if (history[history.length - 1] !== line) history.push(line);
        if (history.length > MAX_HISTORY) history.shift();
        at = history.length;
        input.value = '';
        let result;
        try { result = runCommand(line, env()); } catch (error) { ctx.log.error('a command failed unexpectedly', error); result = { lines: [{ level: 'error', text: `the command failed: ${error.message}` }] }; }
        say([{ level: 'prompt', text: `> ${line}` }, ...result.lines]);
        ctx.apply(result);
    }
    function tab() {
        const line = String(input.value ?? ''), found = complete(line, env());
        if (!found.length) return;
        const word = /\S*$/.exec(line)[0], head = line.slice(0, line.length - word.length);
        let common = found[0].value;
        for (const f of found) while (!f.value.startsWith(common)) common = common.slice(0, -1);
        input.value = found.length === 1 ? `${head}${common} ` : `${head}${common}`;
        if (found.length > 1) say([{ level: 'info', text: found.slice(0, 20).map(f => f.value).join('  ') }]);
    }
    const off = on(input, 'keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); submit(); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            if (!history.length) return;
            e.preventDefault();
            at = Math.min(history.length, Math.max(0, at + (e.key === 'ArrowUp' ? -1 : 1)));
            input.value = history[at] ?? '';
        } else if (e.key === 'Tab' && !e.shiftKey && String(input.value ?? '').trim()) { e.preventDefault(); tab(); }
    });
    paint();
    return { update() {}, destroy: off, focus: () => input.focus() };
}
