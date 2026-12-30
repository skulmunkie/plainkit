# Phone bottom navigation as a default of pk-app-shell (#2252)

Status: design only, 2026-12-30. Verified against `origin/main` at 0.44.0 (`11647e7f`). No product code, tests, fixtures or baselines change in this change. Refs #2252. Owner direction: mobile navigation and views become a default, automatic inclusion on phones, not an opt-in; the work goes all the way to a NuGet release.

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

## 3. Default behaviour and opt-out

- On a phone (`--phone`) a `pk-app-shell` that has a slotted `pk-side-nav` with at least 2 top-level link rows shows a bottom bar. Nothing to declare. `mountApp` apps get it for free because they paint the module's nav into the one side nav.
- Opt-out: attribute `phone-nav="drawer"` on the shell (property `phoneNav`, values `auto` default and `drawer`; reflect). An app that wants only the drawer sets it. Blazor: `PhoneNav` parameter. `mountApp` config: `phoneNav: 'drawer'` passed through.
- The bar is chosen per phone only. Tablet (641 to 1024px) keeps the drawer in this design (open question 1).
- A shell with fewer than 2 link rows, or with no side nav (a module with `nav: false`), shows no bar and reserves no space.
- Width layout is unchanged in `--touch-short` (a landscape phone, short and wide): the bar is for the width class `--phone`; on a short wide touch screen the existing 44px target rule applies and the drawer stays. A bar there would eat a fifth of 360px of height.

## 4. Choosing the items

- Source: the top-level `pk-nav-item` rows of the slotted side nav in document order (groups' headings skipped; a branch with children counts as one item and opens as a More-style menu of its children if chosen, see question 4). Order is the author's order; the first 4 are visible when there are more than 5 in total, otherwise all (up to 5) are visible. With 6 or more: 4 + More. Max visible bar slots: 5.
- Priority: an author may mark a row `data-bar="priority"` to pull it into the visible set ahead of order, and `data-bar="more"` to force it under More. Without marks, order decides. (No new prop on `pk-nav-item`; data attributes are read, never written, per the reflection rules.)
- Icon required: a row without an icon is only reachable under More (a bar slot needs an icon; the label is the accessible name). `mountApp` already carries `icon` on a nav entry; a missing icon is logged once through the SDK logger.
- Label: always shown below the icon on the bar (the issue's expectation); phone rule "icons only" from owner feedback applies to toolbars, but a labelled bar is the platform norm and aids recognition (open question 3).
- Active row: the bar item mirrors `current`/`aria-current` of its source row, so it stays correct when `paintNav` repaints on a route change. If the current page is under More, More shows the current state and its menu marks the row.
- Re-render: a `MutationObserver` on the slotted side nav (childList, attributes `current`, `href`, `badge`) rebuilds the bar's rows. Subscriptions outside the shell's own subtree are added in `connected()` and removed in `disconnected()`; no new base-class hook.
- Badges: a source row's badge slot is mirrored as a small count/dot on its bar item.

## 5. Interplay with existing nav

- Drawer and nav-toggle: unchanged. The toggle (hamburger) stays in the header and opens the drawer, which holds the module picker, filter and nested rows. The bar's More menu lists only the overflow items; a "Menu" entry at its end opens the drawer (consistency with a module with deep trees).
- Rail and `nav-hidden`: wide-screen only, untouched.
- Slide: the nav-toggle switch work (`2026-12-24-nav-toggle-switch-design.md`) concerned wide `nav-hidden` shifts; the bar adds no change to the column geometry on any width except phone, where it adds a bottom row.
- Layout: the shell grid gains a bottom row on phone only: body, then the bar (and footer above it, see below). The bar is in normal flow of the shell (a flex child after the body), not `position: fixed`, so it needs no overlap compensation, sticky headers and the body's own scroll keep working, and a fixed-position child of a page never sits under it.
- Footer slot: on phone with the bar, the footer sits between body and bar. Open question 5 asks whether the footer is dropped on phone.
- Safe area: the bar's padding-bottom is `env(safe-area-inset-bottom)` and its inline padding the left/right insets; the footer's current `padding-bottom: env(safe-area-inset-bottom)` is dropped when the bar is below it, so the inset is counted once.
- Virtual keyboard: the bar must not ride above the keyboard. The shell height tracks the layout viewport (dynamic viewport units), so with the keyboard open the bar stays at the bottom of the (smaller) viewport. Where that costs too much height while typing (an editable field focused), the bar hides on `focusin` of an input in the body and returns on `focusout` (class on the host, no scroll jump; reduced-motion aware). To be proved in the browser, not assumed.
- Scroll: only the body scrolls; the bar never moves with scroll (no hide-on-scroll in v1, open question 6).
- RTL: logical properties only (`padding-inline`, `inset-inline`); order in the bar follows the document direction.

## 6. Accessibility

- Landmark: `<nav aria-label="Primary">` in the shell's shadow tree. The side nav keeps its own landmark; two navs need distinct names, so the drawer's nav is labelled "Menu" when the bar is present (a label from the same source, `aria-label` of the slotted side nav, left to the author with the default documented).
- Current page: `aria-current="page"` on the active bar link (and the More button gets `aria-current="true"` when the current page sits under it).
- Links, not buttons, with real `href` (the same safe hrefs `paintNav` already validated); client navigation rides on the existing router interception.
- More: a `pk-dropdown` (menu button: `aria-haspopup="menu"`, `aria-expanded`, arrow-key menu, Escape returns focus) with `pk-menu-item` entries; the menu opens upward (placement above the trigger) and stays inside the viewport.
- Targets: each bar item is at least 44px tall and 44px wide (`--touch-target`); the bar is `var(--touch-target)` plus label height, measured not assumed.
- Contrast and focus ring from tokens; icon + label, never icon alone. Reduced motion respected.
- Order of focus: header toggle, body, footer, bar; the bar is last in DOM and tab order, which matches visual order.

## 7. Lazy-module nav ownership

`defineModule` modules own their nav (`nav: ctx => [...]`); `mountApp` paints only the active module's nav into the single side nav and sets `nav-hidden` for a module without one. The bar therefore needs no module knowledge: it follows the painted rows. Consequences:

- On a module switch the bar's items change with the painted nav; the repaint is one `replaceChildren`, so the bar rebuilds in the same frame as the drawer's rows (no flash of old items). Before the lazy module loads, `nav: false` in the config entry decides the first draw (as #2195) and a known nav shows the bar's reserved row empty rather than adding it later: the reserved height is set by the shell as soon as `nav` rows exist or the config says so, to avoid layout shift (checked by a layout-shift case, section 11).
- The module picker (a drawer first row today) is not mirrored into the bar; switching modules stays a drawer action (open question 7: or an item in More).
- `MAX_TOP` (12) already warns about long navs; the bar adds no new limit, More takes the overflow.

## 8. Blazor

Thin 1:1 wrapper rule: the behaviour lives in core. `blazor/mappings/app-shell.json` gains one entry: `PhoneNav` (string, `auto`|`drawer`) as `"extra": true` so the generator writes it into `Generated/PkAppShell.Extra.cs` and the hand-written file does not grow. The sample (`blazor/samples/PlainKit.AppSample`) shows the bar with no change, which is the proof of "automatic"; a Blazor-browser case is added (phone run through the bar). No hand-written component logic.

## 9. Size and the lazy rule

The bar is needed on phones only and by apps with a nav; most consumers of `pk-app-shell` that use mountApp need it, so it is not a rare feature. Still, the code (bar draw, observer, priority rule) is phone-only and not needed for first paint on wide screens: it loads as a lazy part of the shell, imported on first `--phone` match (a `matchMedia` listener on the shell's own connect; `import()` of one chunk, about 1.5 to 2 KB gzip estimated, unmeasured) and not on wide screens. The CSS for the bar lives in the shell stylesheet only inside `@media (--phone)` and is small. The More menu reuses `pk-dropdown`/`pk-menu-item` (already lazy elements loaded on demand). The app entry gets no growth beyond the lazy hook; if measured otherwise, the answer is to move it out, not to raise a ceiling (rules: no deferring or splitting only to shorten a file; ceilings only by `set-ceilings.mjs` in the release PR). Measurements are recorded in the step PRs with `--measure`.

## 10. Breaking-change risk and staging

A default change affects every existing app on a phone: a new bar appears and consumes about 56px of height; an app that already built its own bottom bar (like the reporter) would show two; an app with `position: fixed` bottom content may overlap.

Staging (each step releasable on `main`):

1. Ship the behaviour OFF by default behind the same attribute (`phone-nav="bar"` opt-in) in a minor release, with docs, gallery sample, skills, Blazor `PhoneNav`. This is what the issue asked for and lets the owner see it on real apps.
2. One release later flip the default to `auto` (bar on) with the opt-out `phone-nav="drawer"`, a changelog `breaking`-free `changed` entry plus a `Notes` entry with the exact opt-out line and the layout change; the API baseline records the new default. Pre-1.0 versioning treats this as a minor.
3. `mountApp` apps get it at step 2 with no code change; sample and site (`core/site`, `core/modules`) are reviewed on phone first since they are consumers.

If the owner wants it on at once, steps 1 and 2 collapse into one release; the cost is no soak (question 2).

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

1. Shell: `phoneNav` prop (`auto`/`drawer`/`bar`), the lazy bar part reading slotted rows, flow layout with safe-area, bar CSS, meta.json, unit test; default effect `bar` only when set (step 1 of staging). Browser cases for presence, targets, safe area. About 300 lines.
2. More menu, priority marks, current mirroring, badge mirroring, a11y landmark names, keyboard and virtual-keyboard behaviour. About 300 lines, cases and scenarios.
3. `mountApp` config passthrough, Blazor `PhoneNav` extra mapping, sample use, docs, gallery sample and skills, changelog fragments. About 250 lines.
4. Release PR (0.45.0 candidate): release-prep, size trend, ceilings measure; tag and NuGet publish only by the owner (tags and registries are owner-only).
5. Default flip (next minor): `auto` becomes default, changelog Notes, API baseline, sample and site checked on phone, the opt-out documented. About 100 lines plus screenshots; a second release PR.

## 13. Open questions for the owner

1. Tablet: bar on phone only (this design), or also on `--tablet` (641 to 1024px)? Bar on a tablet portrait is common; the drawer is also fine there.
2. Staging: opt-in release first, then default flip a release later (recommended), or default on in the first release with the opt-out?
3. Labels: always show the label under the icon (recommended, platform norm), or icons only with the aria name, as the phone-icons-only rule for toolbars?
4. Branch rows (top-level item with children): open a menu of children from the bar, or send the user to the drawer?
5. Footer slot on a phone with the bar: keep it above the bar, or drop it on phone?
6. Hide the bar on scroll down: out for v1 (this design), or wanted?
7. Module picker: stay a drawer action, or an item at the top of More?
8. Item limit: 4 + More (for 6 or more) as in the issue, or 5 + More?
9. Is `phone-nav="drawer"` the right opt-out name and value, and may an app opt out per module as well as globally?
10. Release numbering for the opt-in step and the default flip (0.45.0 and 0.46.0 assumed), and does the owner want the flip held until after real-app soak?
