// pk-tray launcher-variant="peek" rules (issue 2339): they were in tray.css, which every page with a tray loads; now adopted by the lazy swipe part when the tray peeks. Tokens only; the public hooks are read in tray.css.
export const PEEK_STYLE = `
/* launcher-variant="peek" (bottom edge): the closed tray is a strip on the bottom edge (a handle button and the peek slot); opening grows the same panel. */
:host([launcher-variant="peek"]:not([edge="top"], [edge="start"], [edge="end"])) [part="panel"] { --tray-lift: max(var(--pk-app-shell-bottom-nav-reserved, 0px), var(--tray-kb, 0px)); display: flex; block-size: var(--tray-peek-h); inset-block-end: var(--tray-lift); max-block-size: calc(100dvh - var(--space-3) - var(--tray-lift)); }

:host([launcher-variant="peek"]:not([edge="top"], [edge="start"], [edge="end"])[open]) [part="panel"] { block-size: var(--pk-tray-height, var(--tray-h)); }

:host([launcher-variant="peek"]:not([edge="top"], [edge="start"], [edge="end"])) [part="launcher"], :host([launcher-variant="peek"]:not([edge="top"], [edge="start"], [edge="end"])) [part="header"] { display: none; }

:host([launcher-variant="peek"]:not([edge="top"], [edge="start"], [edge="end"])) [part="body"] { padding-block-end: var(--space-3); }

:host([launcher-variant="peek"]:not([edge="top"], [edge="start"], [edge="end"]):not([open])) [part="body"] { display: none; }

[part="peek"] { touch-action: pan-x; display: flex; flex: none; align-items: center; gap: var(--space-2); padding-inline: var(--space-3); padding-block-end: var(--tray-safe); min-block-size: var(--touch-target); }

:host([open]) [part="peek"] { border-block-end: 1px solid var(--color-border); }

[part="peek"][hidden] { display: none; }

[part="handle"] { flex: 1; min-inline-size: 0; --pk-button-bg: transparent; --pk-button-bg-hover: transparent; --pk-button-fg: var(--color-text); }

[part="handle"]::part(control) { inline-size: 100%; justify-content: flex-start; gap: var(--space-3); min-block-size: var(--touch-target); padding: 0; border: 0; background: none; color: var(--color-text); font: inherit; font-size: var(--text-sm); text-align: start; }

[part="handle"]::part(chevron) { display: none; }

[part="handle"]::part(control):focus-visible { outline: var(--focus-ring); outline-offset: -2px; border-radius: var(--radius-md); }

[part="grip"] { display: inline-block; vertical-align: middle; margin-inline-end: var(--space-3); flex: none; inline-size: var(--tray-grip-w); block-size: var(--tray-grip-h); border-radius: var(--radius-pill); background: var(--color-muted); }

[part="peek-title"] { display: inline-block; vertical-align: middle; flex: 1; min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;
