// pk-dock's maximise action (issue #2159), loaded the first time a group's maximise button, maximizePanel() or restorePanel() is used: most docks never
// maximise, so the logic is a lazy part (js/dock-render.js only draws the button, the group's data-maximized and the root's data-max). The state is
// view-only and never part of the layout JSON: el.$max holds the id of the maximised group, dock.js drops it when that group no longer exists.
import { findGroup } from './dock-model.js';

// Maximise group `id` (a group id of the layout), or restore when it is already the maximised one (or `id` is null). Redraws and announces.
export function toggle(el, id) {
    const on = Boolean(id) && el.$max !== id && !el.$phoneStrip;
    const was = el.$max;
    el.$max = on ? id : undefined;
    if (el.$max === was) return;
    el.$key = null; el.updated();
    el.part('status').textContent = on ? 'Panel maximized' : 'Panel restored';
    el.part('root').querySelector(`[data-node="${on ? id : was}"] [data-maximize]`)?.focus?.();
}

// Public: the group that holds panel `id` fills the dock region.
export function maximize(el, panel) {
    const g = el.$doc && findGroup(el.$doc, panel);
    if (g) toggle(el, el.$max === g.id ? null : g.id);
}
