# Bottom navigation on phones and tablets as a default of pk-app-shell (#2252)

Status: design, 2026-12-30, updated the same day with the owner decisions (section 13, all resolved). Verified against `origin/main` at 0.44.0 (`11647e7f`). No product code, tests, fixtures or baselines change in this change. Refs #2252. Owner direction: mobile navigation and views become a default, automatic inclusion on phones, not an opt-in; the work goes all the way to a NuGet release.

## 1. The problem

On a phone (`--phone`, 640px and below) and a tablet (`--tablet`, 1024px and below) the side nav is an off-canvas drawer behind the one `data-nav-toggle` control (`core/shells/app-shell/app-shell.css`, `core/js/app/app.js`). An app with a handful of top-level tools needs two taps (menu, then item) for every switch. The reporter hand-built a fixed bottom bar (icon + label, 44px targets, first four items plus a More dropdown when there are more than five, account actions moved to the top bar). The issue asked for an opt-in (`phone="bar"`); the owner has since asked for it to be the default.

## 2. Composition check (STANDARDS "Composition", consolidate controls first)

Question: can an existing element or prop take this before any new `pk-*` is proposed? Checked:

| Candidate | Verdict |
| --- | --- |
| `pk-side-nav` (flag such as `phone="bar"`) | It already owns the rows and the drawer, but it is `tier: element`, and C4 forbids an element-tier element from rendering a `pk-*`. The More menu needs `pk-dropdown`/`pk-menu-item`, so the side nav cannot draw the bar itself. It stays the single source of the items. |
| `pk-nav-item` | Already has a horizontal bar mode inside `pk-navbar` (bottom-bar current-page indicator). Reused for the visible items; no change expected beyond a verified look at 44px height. |
| `pk-navbar` | A top navigation with a hamburger fold; wrong placement and semantics (site header, not app tool switching). Not used. |
| `pk-tabs` | A tablist (role `tab`, panels); these are page links, not tabs. Wrong ARIA. Not used. |
| `pk-menu-bar` | Desktop menu semantics (menubar). Wrong. Not used. |
| `pk-dropdown` + `pk-menu-item` | Used for More. |
| nav-toggle / drawer | Stay: the drawer carries the module picker, the brand, the filter box and every nested row; the bar is the fast path to the top level. |
| `pk-app-shell` (tier shell) | May compose elements. It already owns the layout of nav, header, body and footer and reflects `nav-open`/`nav-hidden`. This is where the bar lives. |
| `mountApp`/`defineModule` | Already own which nav is current (`def.nav`, `navOf`, `paintNav`). The bar reads the painted rows; it adds no second nav model. |

Result: no new `pk-*` element. One new behaviour of `pk-app-shell`, drawn from the rows of the slotted `pk-side-nav`. A hand-written bar in an app (as the reporter built) is deleted in favour of it, not kept alongside.

## 3. Default behaviour, name and opt-out

- Below the wide breakpoint (`--tablet`, 1024px and below: the same range in which the side nav is a drawer) a `pk-app-shell` with a slotted `pk-side-nav` that has at least 2 usable top-level rows shows a floating bottom bar. The owner asked for tablet as well as phone, so the range is the drawer's range and the two never disagree (the bar is the fast path to the top level, the drawer stays for everything else).
- Name: the attribute is **`bottom-nav`** (property `bottomNav`, reflect), not `phone-nav`, because it now serves tablets and names the placement, not the device. Values: `off`, `labels` (label under the icon), `icons` (icon only; the accessible name stays). Default in this release: `off` (opt-in, staging in section 10). After the flip the default is `labels` and `bottom-nav="off"` is the opt-out (the issue's `phone="bar"` idea, generalised). `mountApp` config passes `bottomNav` through; Blazor `BottomNav`. Per-module opt-out is not in v1.
- A shell with fewer than 2 usable rows, or with no side nav (a module with `nav: false`), shows no bar and reserves no space.
- `--touch-short` (a phone held sideways, short and wide): no bar, the existing 44px rule applies, width layout unchanged; the drawer is used.

## 4. Choosing the items

- Source: the top-level `pk-nav-item` rows of the slotted side nav in document order (group headings skipped). With 5 or fewer rows all are visible; with 6 or more the first 4 are visible and the rest go under More (4 + More). Rows may carry `data-bar="priority"` (pulled into the visible set ahead of order) or `data-bar="more"` (forced under More); read, never written.
- A row with no `icon` slot child can only be reached under More (a bar slot needs an icon); step 1 does that silently, a log line is a later nicety.
- Labels: default `labels` (text under the icon, platform norm, aids recognition); `icons` hides the text visually but keeps it as the accessible name (`aria-label`) and a `title`.
- Branch rows (top-level row with children): choosing it from the bar opens a menu of its children, built with the same `pk-dropdown` mechanism as More (recommended by the owner's default: it saves a trip to the drawer). Not in step 1 (a branch is shown as its own row and, when it has an `href`, a link; without one it opens its children in a menu: step 2).
- Active row: the bar item mirrors `current` of its row as `aria-current="page"`; if the current row is under More, More is marked current and the menu entry too.
- Re-render: a `MutationObserver` on the slotted side nav (childList, subtree, attributes `current`, `href`, `label`) rebuilds the bar. It is added in `connected()` and removed in `disconnected()` (Ownership rules); no new base-class hook.
- Badges: mirrored later (step 2).

## 5. The floating glass bar and the layout

- Shape: a rounded pill (`--radius-pill` or the largest radius token), inset from the edges by `--space-3`, centred, `inline-size: min(100%, var(--pk-app-shell-bottom-nav-max, 32rem))` so on a phone it is nearly full width and on a tablet a centred capsule, not an edge-to-edge strip.
- Surface (glass): the existing surface-effect tokens (#1814), `--surface-tint`, `--surface-blur`, `--surface-saturate`, `--surface-border-highlight`, `--shadow-pop`. They are off by default (solid), so the bar sets its own defaults through a private `--_tint`: `var(--surface-tint, color-mix(in srgb, var(--color-panel) 88%, transparent))` and blur `var(--surface-blur, var(--space-3))`. No new public token and no literal colour or size. The surface turns solid (`--color-panel`, no filter) under `prefers-reduced-transparency: reduce`, `prefers-contrast: more`, `forced-colors: active` and where `backdrop-filter` is unsupported (`@supports not`).
- Never obscure content: the bar is the last flex item inside the scrolling body (so it is in flow: it adds its own height to the end of the scroll and a filling page type shrinks to leave it room), with `position: sticky; bottom` inside the body so over a long page it floats above the content, glass over the rows, and at the end of the page it rests in its own reserved strip. No fixed positioning, so layout shift is 0 and a page's own fixed or sticky regions are unaffected. `margin-block-start: auto` pins it to the bottom of a short page.
- Safe area: the sticky `bottom` and side margins add `env(safe-area-inset-*)`. The footer already adds the bottom inset; with a footer shown the bar adds none (counted once).
- Contrast: label and icon use `--color-text` on the translucent surface. The tint alpha (88 percent) is chosen so that against the worst case (pure black or pure white behind) the composite still gives 4.5:1 for the label in light and dark; a browser case computes it from the resolved colours.
- Drawer and nav-toggle are unchanged; the drawer still carries the module picker, filter and nested rows. A header toggle stays. Rail and `nav-hidden` are wide-only and untouched.
- Footer stays above the bar (the bar is inside the body, the footer is the shell's row below it).
- Virtual keyboard: the shell height follows the dynamic viewport; while a text field in the body has focus the bar is hidden (`focusin`/`focusout` on the body), so it never rides over the keyboard or the field. Step 2.
- Scroll: only the body scrolls; no hide-on-scroll in v1.
- RTL: logical properties only; bar order follows the document direction.

## 6. Accessibility

- Landmark: `<nav aria-label="Primary">` in the shell's shadow tree. The side nav keeps its own landmark; two navs need distinct names, so the drawer's nav is labelled "Menu" when the bar is present (a label from the same source, `aria-label` of the slotted side nav, left to the author with the default documented).
- Current page: `aria-current="page"` on the active bar link (and the More button gets `aria-current="true"` when the current page sits under it).
- Links, not buttons, with real `href` (the same safe hrefs `paintNav` already validated); client navigation rides on the existing router interception.
- More: a `pk-dropdown` (menu button: `aria-haspopup="menu"`, `aria-expanded`, arrow-key menu, Escape returns focus) with `pk-menu-item` entries; the menu opens upward (placement above the trigger) and stays inside the viewport.
- Glass is never the only cue: current is shown by colour, a bar indicator and aria-current. Targets: each bar item is at least 44px tall and 44px wide (`--touch-target`); the bar is `var(--touch-target)` plus label height, measured not assumed.
- Contrast and focus ring from tokens; icon + label, never icon alone. Reduced motion respected.
- Tab order: the bar is the last thing in the body (DOM order), which is its visual order on a short page and is reached after the page content; it is a landmark, so a skip is also available.

## 7. Lazy-module nav ownership

`defineModule` modules own their nav (`nav: ctx => [...]`); `mountApp` paints only the active module's nav into the single side nav and sets `nav-hidden` for a module without one. The bar therefore needs no module knowledge: it follows the painted rows. Consequences:

- On a module switch the bar's items change with the painted nav; the repaint is one `replaceChildren`, so the bar rebuilds in the same frame as the drawer's rows (no flash of old items). Before the lazy module loads, `nav: false` in the config entry decides the first draw (as #2195) and a known nav shows the bar's reserved row empty rather than adding it later: the reserved height is set by the shell as soon as `nav` rows exist or the config says so, to avoid layout shift (checked by a layout-shift case, section 11).
- The module picker (a drawer first row today) is not mirrored into the bar; switching modules stays a drawer action (open question 7: or an item in More).
- `MAX_TOP` (12) already warns about long navs; the bar adds no new limit, More takes the overflow.

## 8. Blazor

Thin 1:1 wrapper rule: the behaviour lives in core. `blazor/mappings/app-shell.json` gains one entry: `BottomNav` (enum, `off`|`labels`|`icons`) as `"extra": true` so the generator writes it into `Generated/PkAppShell.Extra.cs` and the hand-written file does not grow. The sample (`blazor/samples/PlainKit.AppSample`) shows the bar with no change, which is the proof of "automatic"; a Blazor-browser case is added (phone run through the bar). No hand-written component logic.

## 9. Size and the lazy rule

The bar is needed only below the wide breakpoint and only by apps that turn it on (later: that have a nav). Its code is a shared module `core/js/bottom-nav.js` imported with `import('../../js/bottom-nav.js')` by the shell on the first time the attribute is on and the width matches (a lazy part: not in first paint on a wide screen, not requested at all while `bottom-nav="off"`). It is not a static import, so the shell's own graph and the app entry do not grow; `tiers.mjs` follows only that one level of import for C4 and the shell tier may name `pk-dropdown`, `pk-menu-item` and `pk-icon` anyway. The CSS for the bar lives in `app-shell.css` (about 1 KB raw). Measured numbers go in the step PRs; if over, the answer is to move code out, never to raise a ceiling.

One deliberate gap recorded (STANDARDS "Composition"): `pk-nav-item` has a horizontal bar mode inside `pk-navbar` (inline link, bottom accent) but no icon-above-label bar item, so the bar's items are small `a` elements with a `pk-icon` and a label styled in the shell. The standing tracker (#336) gets an entry for a stacked bar mode of `pk-nav-item`; when it exists the bar uses it.

## 10. Breaking-change risk and staging

A default change affects every existing app on a phone and tablet: a bar appears and uses about 56px at the end of the page; an app that already built its own bottom bar would show two. So:

1. This release (the first minor): `bottom-nav` defaults to `off`, opt-in as `bottom-nav="labels"` or `"icons"`. Docs, gallery sample, skills, Blazor `BottomNav`, `mountApp` passthrough. Changelog `added`.
2. After a soak on real apps (the owner's call; not in the same release), the default flips to `labels`, with opt-out `bottom-nav="off"`: a changelog `changed` entry and a `notes` entry naming the opt-out and the layout change, API baseline refreshed in that release PR, sample and site checked on phone and tablet first.

## 11. Proof: browser cases and ui-review scenarios

Browser cases (`core/tests/browser/`, written before the CSS; measuring, not wording):
- Bar present at 375 for a shell with 4 and with 8 nav rows: 4 or 5 visible + More; at 1280 and at 800 absent; opt-out removes it.
- Each bar item rect at least 44 x 44; bar bottom edge equals the viewport bottom with `safe-area-inset-bottom` emulated at 34px, content (labels) above the inset, body not overlapped (`t.flushBelow` body to bar).
- Current item mirrors `aria-current` after a route change; More shows current when the page is under More; More menu opens upward within the viewport and lists exactly the overflow rows.
- Keyboard: Tab order, arrow keys in the menu, Escape returns focus to More.
- Layout shift: loading a mountApp page with a nav at 375 gives 0 layout shift from the bar (reserved row); a module switch to a no-nav module removes the bar without moving the body's width.
- Virtual keyboard: focusing an input in the body with a shrunk visual viewport hides the bar and blur restores it, with no body scroll jump.
- `--touch-short` (667 x 375 touch): no bar, body width as before.
- RTL: item order mirrored, insets logical.
- Size case: the lazy chunk is not requested at 1280.

ui-review scenarios (`core/tests/review/scenarios/app-shell-bottom-nav.js`): bar resting with 4 items; with More open; current item under More; notched (`safe-area-inset-bottom`); keyboard open; RTL; dark; phone-only shots read by the owner or reviewer before merge. `blazor-browser` lab case for the sample. Docs: the build-an-app guide, gallery sample, `scripts/skills/` workflow text.

## 12. Step plan (each at most 400 hand-written lines, each leaves `main` releasable)

1. Shell: `bottomNav` prop (`off` default), lazy `js/bottom-nav.js` (bar from the slotted rows, More as `pk-dropdown`, current mirroring, observer), glass CSS, meta, unit test, browser cases, scenario `app-shell-bottom-nav`, changelog, docs example. Blazor mapping (`extra`) if a test requires it with the prop.
2. Branch rows as child menus, priority marks, badges, virtual-keyboard hide, keyboard and a11y polish (done: branch child menus, badges, keyboard hide, arrow keys, a log line for an icon-less row; priority marks shipped in step 1; the owner added `bottom-nav-overflow=more|scroll` (default more; scroll keeps all rows in a snap-scrolling pill, 4.5 items wide, chosen as a second attribute because it is independent of labels/icons) and an aligned item layout, labels clamped to one line; `mountApp` passthrough and skills text move to step 3).
3. `mountApp` passthrough (`bottomNav`, `bottomNavOverflow`), Blazor `extra` mapping on `PkAppShell`, guide and skill text (done, #2252; `PkApp` wiring and a Blazor sample/blazor-browser case remain, with the default flip staged for a later release).
4. Release PR (tag and publish are the owner's).
5. Default flip (`labels`) in a later release.

## 13. Owner decisions (all resolved, 2026-12-30)

1. Tablet too (641 to 1024px), as a floating, inset, centred glass pill, not full width. Done: sections 3 and 5.
2. Opt-in release first, flip the default after a soak.
3. Both label modes, labels under icons by default, icon-only option.
4. A top-level item with children opens a child menu from the bar (the same dropdown mechanism as More); my recommendation stands, I judge it better than sending users to the drawer because it saves a trip, and the drawer remains for deep trees. Step 2.
5. Footer stays above the bar.
6. No hide-on-scroll in v1.
7. The module picker stays a drawer action.
8. 4 + More.
9. Opt-out value `off` of `bottom-nav` (renamed from `phone-nav="drawer"` because the bar serves tablets); no per-module opt-out in v1.
10. Release numbering and the soak before the flip are the owner's call at release time.

## 14. Corrections found while building step 1 (tiers, lazy loading, surface-token rules)

- Tiers: `tiers.mjs` allows a shell-tier element to name `pk-dropdown`, `pk-menu-item` and `pk-icon`; the lazy `import('../../js/bottom-nav.js')` is the one level of import the C4 scan follows. The bar draws into a `<nav part="bottom-nav" hidden>` in the shell's template (the build requires every meta part to be in the template), and the lazy module only fills it. No conflict.
- Glass tokens: `core/tests/surface-tokens.test.mjs` requires `background: var(--surface-tint, var(--color-panel))`, `backdrop-filter: blur(var(--surface-blur)) saturate(var(--surface-saturate))` and one-line solid fallbacks for `prefers-reduced-transparency`, `prefers-contrast: more` and `@supports not (backdrop-filter)`. The bar follows it and, to be glass by default as the owner asked, sets `--surface-tint` (hook `--pk-app-shell-bottom-nav-tint`) and `--surface-blur` on itself. Forced colors needs no rule of its own (the browser replaces author colours). Section 5's `--_tint` and its forced-colors rule are superseded.
- A `backdrop-filter` on the bar itself makes it the containing block of the More menu's `position: fixed` (the menu opened about 1000px below the screen); the glass is therefore a `::before` layer, and a browser case checks it.
- Sticky: Chrome insets the sticky rectangle by the scroller's padding, so `inset-block-end: 0` is the gap that matches the bar's resting place at the end of the page (a 12px offset overlapped the last card).
- Media conditions: `core/tests/fixtures/media-conditions.baseline.json` lists conditions per element; two new ones are owner-gated (see the step 1 report).
