// The builder's Commands tab (#1997 step 10): a command line over the page (commands-logic.js: select, insert, remove, move, set, bind, style, export, undo, redo, problems, help),
// with history on the arrow keys, completion on Tab and structured result lines, and the `script` command that shows a Script box (pkscript-logic.js, #1997 step 11) to run a .pkscript on the preview. Loaded the first time the tab is shown. Output is text only (pk-table cells), never markup.
import { h, on } from '../../js/mount-support.js';
import { runCommand, complete } from './commands-logic.js';
import { runScript } from './pkscript-logic.js';

const COLUMNS = [{ key: 'level', label: 'Result' }, { key: 'text', label: 'Output' }];
const MAX_OUT = 300, MAX_HISTORY = 100;

export function mountCommands(el, ctx) {
    const doc = el.ownerDocument;
    const input = h(doc, 'pk-input', { label: 'Command', placeholder: 'help', autocomplete: 'off', spellcheck: 'false', 'data-command': '' });
    const table = h(doc, 'pk-table', { label: 'Command output', density: 'compact', stickyHeader: true, columns: JSON.stringify(COLUMNS), rows: '[]' });
    // The Script box (#1997 step 11) is hidden until the `script` command shows it, so the result rows keep the room; running a script hides it again.
    const script = h(doc, 'pk-textarea', { label: 'Script (.pkscript)', rows: 1, placeholder: 'click toggleBtn, then expect side collapsed is true', 'data-script': '' });
    const runBtn = h(doc, 'pk-button', { 'data-run-script': '', size: 'mini', title: 'Run the script on the preview canvas; the page itself is not changed' }, 'Run script');
    const scriptBox = h(doc, 'div', { class: 'lb-script', hidden: true }, script, runBtn);
    el.replaceChildren(input, scriptBox, table);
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
        if (result.script) { scriptBox.hidden = !scriptBox.hidden; if (!scriptBox.hidden) script.focus(); }
        ctx.apply(result);
    }
    // A script runs on the preview canvas only (ctx.script) and leaves the document as it was: end() repaints the canvas from the model.
    let running = false;
    async function runPkscript() {
        if (running) return;
        running = true;
        let result;
        try {
            await ctx.script.begin();
            result = await runScript(String(script.value ?? ''), ctx.script);
        } catch (error) { ctx.log.error('a script failed unexpectedly', error); result = { lines: [{ level: 'error', text: `the script failed: ${error.message}` }] }; } finally { ctx.script.end(); running = false; }
        scriptBox.hidden = true;
        say([{ level: 'prompt', text: '> run script' }, ...result.lines]);
        input.focus();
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
    const offRun = on(runBtn, 'click', runPkscript);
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
    return { update() {}, destroy() { off(); offRun(); }, focus: () => input.focus() };
}
