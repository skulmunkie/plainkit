// The cards layout of <pk-table> (issue 2341). `cards` defaults to off, so these rules live here and not in table.css: table.js loads this part and adopts the sheet the first time it draws with `cards` set,
// before the rows are drawn. Phone and touch-short are the named media of the breakpoints (tokens/breakpoints), written out because this string is not run through the CSS build. Tokens only.
import { adoptStyle } from './adopt-style.js';

const STYLE = `
@media (max-width: 640px) {
    :host([cards]) ::slotted(a) { display: inline-flex; align-items: center; min-block-size: var(--touch-target); }
    :host([cards]) thead { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); }
    :host([cards]) :is(table, tbody, tfoot, tr, td) { display: block; }
    :host([cards]) th button { display: none; }
    :host([cards]) tr { margin-block-end: var(--gap-card); padding: var(--space-2) var(--space-3); border: 1px solid var(--color-border); border-radius: var(--radius-md); }
    :host([cards]) td { display: flex; justify-content: space-between; gap: var(--space-3); padding: var(--space-1) 0; border: 0; text-align: end; overflow-wrap: anywhere; }
    :host([cards]) tr[data-clickable] { block-size: auto; min-block-size: var(--touch-target); }
    :host([cards]) :is([data-hide-phone], td:empty, td[data-empty], tfoot[hidden]) { display: none; }
    :host([cards]) td:has(> slot) { flex-wrap: wrap; }
    :host([cards]) td[data-label]::before { content: attr(data-label); flex: none; color: var(--color-muted); font-size: var(--text-meta); text-align: start; }
    :host([cards]) [data-title] { text-align: start; font-weight: bold; }
    :host([cards]) tr[data-tone] { box-shadow: inset 3px 0 0 var(--_tone); }
    :host([cards]) tr[data-tone] td:first-child { box-shadow: none; }
    :host([cards]) tr[data-indent] { margin-inline-start: calc(var(--space-5) * var(--_indent, 1)); }
    :host([cards]) tr[data-indent] td { text-indent: 0; }
    :host([cards]) ::slotted(pk-button) { --pk-button-white-space: normal; }
    :host([cards]) ::slotted(*) { min-inline-size: 0; max-inline-size: 100%; overflow-x: clip; }
}
@media (pointer: coarse) and (max-height: 500px) {
    :host([cards]) ::slotted(a) { min-block-size: var(--touch-target); }
    :host([cards]) tr[data-clickable] { min-block-size: var(--touch-target); }
}
`;

export const cards = host => adoptStyle(host, 'pk-table-cards', STYLE);
