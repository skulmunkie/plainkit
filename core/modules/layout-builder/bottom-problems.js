// The builder's Problems tab (#1997 step 5): what validateDoc (js/layout-validate.js) reports for the current page, one row per problem, severity first.
// Loaded the first time the tab is shown; a click on a row selects the node the problem names. Built from pk-table only.
import { h, on } from '../../js/mount-support.js';

const COLUMNS = [{ key: 'severity', label: 'Severity' }, { key: 'message', label: 'Problem' }, { key: 'where', label: 'Where' }];

export function mountProblems(el, ctx) {
    const doc = el.ownerDocument;
    const empty = h(doc, 'p', { class: 'muted', role: 'status' });
    const table = h(doc, 'pk-table', { label: 'Problems in this page', density: 'compact', stickyHeader: true, clickable: true, columns: JSON.stringify(COLUMNS), rows: '[]' });
    el.replaceChildren(empty, table);
    let list = [];
    const off = on(table, 'pk-row-click', e => { const p = list[Number(e.detail?.id)]; if (p?.id) ctx.select(p.id); });
    return {
        update() {
            list = ctx.problems();
            empty.textContent = list.length ? '' : 'No problems: the page is valid.';
            table.hidden = list.length === 0;
            table.setAttribute('rows', JSON.stringify(list.map((p, i) => ({ id: String(i), severity: p.severity, message: p.message, where: p.id ? ctx.label(p.id) : p.path || 'page' }))));
        },
        destroy: off,
    };
}
