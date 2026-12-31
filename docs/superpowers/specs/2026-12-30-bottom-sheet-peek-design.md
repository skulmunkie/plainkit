# Non-modal bottom sheet with a peek state: a mode of pk-tray (#2253)

Status: design, 2026-12-30. Verified against `origin/main` at `5c879b05`. No product code, tests, fixtures or baselines change in this change. Refs #2253.

## 1. The problem

An image-editing phone layout (390 x 844, touch) needs a properties sheet that, closed, stays as a bar on the bottom edge showing a grab handle, a title and the screen's main action. Tapping the handle (or swiping up) opens it over the page; focusing a form inside opens it. No backdrop, no focus trap, the canvas behind stays usable.

Today: `pk-drawer side=bottom` is a native modal `<dialog>` (backdrop, inert page, focus trap) and cannot rest as a bar. `pk-tray` is non-modal but its closed state is a floating launcher button, and the panel is `display: none` when closed.

## 2. Composition check (consolidate controls first)

| Candidate | Verdict |
| --- | --- |
| New `pk-bottom-sheet` | Rejected: a third bottom-panel element for one more state of an existing one. |
| `pk-drawer` flag | Rejected. Its identity is the modal `<dialog>` (top layer, backdrop, trap, inert page; `core/js/dialog-logic.js`). A non-modal peek would be a second, unrelated implementation inside it and would break its contract ("modal"). |
| `pk-tray` flag | Chosen. Already non-modal, already `edge="bottom"`, already a labelled complementary landmark, already has `open`, `pk-open`/`pk-close`, Escape, size, a header and a body. The only missing thing is a closed state that is a visible strip instead of a launcher. |
| `pk-dock` | Panels arranged inside a page, not over it. No. |
| pk-app-shell bottom bar | Separate surface; see section 8. |

Decision: **a new value of `launcher-variant` on `pk-tray`: `peek`**, valid with `edge="bottom"` only (other edges ignore it and warn once). Rationale: `launcher-variant` already answers "what does the closed tray look like" (`default` labelled button, `icon` bare circle, `none` nothing); `peek` is a fourth answer, a bottom strip. No new boolean, no new element, no new tag in Blazor.

Alternative the owner may prefer (open question 1): a separate boolean `peek` (so `launcher-variant` stays about the launcher). Weighed: with `peek` the launcher button does not exist at all, so `launcher-variant` is the honest place; it also keeps `launcher-label` as the handle's accessible name.

Tiers: pk-tray is `tier: component` and may compose elements; the peek strip uses `pk-button` (the handle) and base HTML only. No `core/tools/tiers.baseline.json` change. The composition audit (`composition-audit.test.mjs`) flags raw pointer-drag wiring outside element folders; the swipe code lives in `core/js/` as a shared utility used by the tray (and later the drawer, whose `down/move/up` could adopt it), and an allow-list entry is not needed because it is consumed from an element folder; verified in step 1 by running the test. Open question 6 covers extracting the drawer's pure swipe maths (`lockedAxis`, `dragOffset`, `shouldClose`) so both share one copy.

## 3. API

Props (all on `pk-tray`, all reflecting, additive):

- `launcherVariant="peek"` (new enum value). Closed: a strip pinned to the bottom edge. Open: the same panel at the chosen size, the strip's header becoming the panel header.
- `peekHeight` is not a prop: it is a CSS hook (`--pk-tray-peek-height`, default `var(--touch-target)` plus the bottom safe-area inset), so no JS measures it.
- `open` keeps meaning "expanded". The collapsed peek is `open` false. No new tri-state attribute (three states are `open` plus the variant: peek = variant peek and not open; closed does not exist in peek mode, see section 4).
- `openOnFocus` (boolean, default false in step 2): focus entering a form control in the body opens the sheet (the issue's "focusing a form inside opens it"). Off by default because a page that has other uses must opt in; on a peek tray with an input in the body the author sets it.

Slots:

- `peek` (new): what stays visible in the strip beside the handle: a title, a main action (typically a `pk-button`). Default content is the `label` as a title.
- the default and `trailing` slots as today (the body, the header extras). The `launcher` slot is not used in peek mode.

Parts: `handle` (new: the grab bar and the whole strip's tap target, a real `button`), `peek` (the strip). Existing `panel`, `header`, `title`, `close`, `body` unchanged; `launcher` is not rendered in peek mode.

CSS hooks: `--pk-tray-peek-height`, `--pk-tray-peek-handle-width` (default `var(--space-8)`), `--pk-tray-peek-handle-height` (default `var(--space-1)`), `--pk-tray-peek-gap`; the existing `--pk-tray-height`, `--pk-tray-z`, size hooks apply to the expanded sheet. Tokens only, no literals.

Events: unchanged. `pk-open` / `pk-close` with `reason` gains values `handle`, `swipe` (and `focus` in step 2). `pk-close` stays cancelable. New: none.

Methods: `show()`, `hide()`, `toggle()` unchanged; `hide()` in peek mode returns to the strip.

## 4. States

- **peek** (`launcher-variant="peek"`, `open` false): strip pinned to the bottom edge, always present while the element is connected. Not `display: none`, so it is reachable and never "closed". The tray is as tall as the strip; the page is not inert. The panel body is `hidden` (not rendered into the tab order, `inert` on the body so its controls are unreachable until expanded).
- **open**: the panel expands to the size (`small`/`medium`/`large`, or `--pk-tray-height`) from the strip (animated height, not a slide-in, so the handle does not jump). The strip becomes the first row of the panel.
- **closed**: does not exist in peek mode. To remove the strip the author removes the element or sets `hidden`.
- **dragging** (step 3): the panel follows the finger between peek and open; releasing snaps to the nearer state, a fast flick wins, as in the drawer (`CLOSE_FRACTION`, `CLOSE_VELOCITY` reused).

## 5. Gestures and keyboard

Step 1 (no gestures):

- The handle is a native `button` with `aria-expanded` and `aria-controls` (the panel); click, Enter and Space toggle (browser default for a button). Escape inside the panel collapses to peek and returns focus to the handle (a vetoable `pk-close`, reason `escape`). The strip's other content (the main action) is outside the handle button so it does not toggle.
- Focus management without a trap: opening by the handle keeps focus on the handle (it is the disclosure button; the content follows it in DOM order, one Tab away). This differs from the launcher path (focus moves into the panel), a deliberate disclosure-pattern choice, open question 3. Collapsing by Escape or the handle leaves focus on the handle. Nothing is inert except the collapsed body.

Step 2: `openOnFocus`: `focusin` on a form control in the (still collapsed) body can only happen programmatically (the body is inert while collapsed), so the rule is: a focus request on a descendant (`el.focus()`, an in-strip input in the peek slot, or `data-open` openers) opens the sheet first. Implementation: a `focusin` listener in the peek slot and a `show()` call from the host; the body's `inert` is removed on `open` and focus then lands. Documented, with `scrollIntoView` handling for the virtual keyboard (`visualViewport` resize moves the sheet; the sheet is anchored to the layout viewport bottom and adds `env(keyboard-inset-height)` where supported, falling back to the bottom of `visualViewport`).

Step 3: swipe. The handle strip handles `pointerdown/move/up` through a lazy part `core/js/tray-swipe.js` loaded (`this.lz('$s', () => import(...))`, the table pattern) only when `launcher-variant="peek"` and the tray connects, so a non-peek tray pays nothing and the base bundle does not grow. `touch-action: none` on the handle only (never on the body). Vertical axis lock after `AXIS_LOCK` px, as the drawer does. The page's horizontal gestures are untouched.

## 6. Accessibility

- The panel stays `<aside aria-label>` (complementary landmark), the same pattern as today; it is a non-modal region, not a dialog (no `aria-modal`).
- The handle is a button, name from `launcher-label` (required in peek mode: the warning moves from "launcher has no name" to "handle has no name"), `aria-expanded`, `aria-controls`.
- The body is `inert` while collapsed, so its controls are neither focusable nor read; the strip is always available to assistive technology.
- Target size 44 px on the handle (`--touch-target`); the strip height is never smaller.
- Focus ring from tokens; contrast from the page tokens. Colour is not the only cue: the handle bar rotates/changes shape and the name changes through `aria-expanded`.

## 7. Layout cases

- **Safe area and keyboard**: the strip adds `env(safe-area-inset-bottom)` to its padding; on a viewport shrunk by the virtual keyboard the layout viewport shrinks (`interactive-widget=resizes-content` is the author's meta choice) and the sheet follows because it is `position: fixed; bottom: 0`.
- **touch-short (landscape phone)**: the expanded sheet's `max-block-size` is already the viewport height minus the launcher; in peek mode the launcher is gone, so the cap becomes viewport minus the strip, and `size=large` is clamped to that. Existing `--touch-short` condition only.
- **RTL**: logical properties only (`inset-inline`, `padding-inline`); the handle is centred; the peek slot content follows direction.
- **Reduced motion**: the height transition is inside `@media (prefers-reduced-motion: no-preference)` like `tray-in`; otherwise it snaps. No new media condition, so no `media-conditions` fixture entry and nothing owner-gated.
- **Z-order**: the strip uses `--pk-tray-z` (the flyout level), below dialogs.

## 8. Interplay with the pk-app-shell bottom bar (#2252)

Both pin to the bottom edge below 1024 px: a conflict if both are present. Decision: they stack, the sheet above the bar. The shell exposes one custom property on the host, `--pk-app-shell-bottom-nav-reserved` (the height of the bar plus its margins, `0` when absent); the peek tray's `inset-block-end` is `max(var(--pk-app-shell-bottom-nav-reserved, 0px), var(--space-0))`. A tray in the shell's body that is `position: fixed` would otherwise sit over the bar. The bar is hidden while a text field has focus (the spec for #2252, step 2), so the keyboard case needs no extra rule. Proof is a browser case with both present. This needs that custom property from #2252's step 1; if it is not merged yet, step 1 of this work skips the interplay and a follow-up case is filed (open question 4).

## 9. Size and the lazy rule

Estimated gzip additions: CSS about 0.4 KB, JS for the peek strip about 0.5 KB in tray.js (step 1), swipe about 0.9 KB in a separate lazy file (step 3, loaded only for peek). The tray is a component; the element figure is advisory (4 KB, backstop 8 KB), the base runtime does not grow (the swipe is lazy). Ceilings are never raised; nothing here needs a budget exception.

## 10. Blazor

`blazor/mappings/tray.json`: the `LauncherVariant` enum gains `peek` (the generator emits the enum from the meta values), so no hand-written code. `OpenOnFocus` (step 2) is a normal mapping entry. The `peek` slot becomes a `RenderFragment` `Peek` (mapping `slot`). No hand-written components change (wrapper rule).

## 11. Breaking-change risk

Additive: a new enum value, a new slot, new parts. A page that passes an unknown `launcher-variant` today gets the default; `peek` was not accepted, so nothing changes for existing markup. The API surface baseline is refreshed only in the release pull request. Minor version.

## 12. Step plan (each at most 400 hand-written lines, each releasable)

1. **Peek strip, tap/keyboard only.** `launcher-variant="peek"`, the `peek` slot, `handle` and `peek` parts, aria wiring, inert collapsed body, Escape, safe area, touch-short cap, reduced motion, CSS hooks. Meta docs and gallery example, Blazor mapping, skill workflow line, changelog fragment, browser cases, scenario.
2. **Open on focus and the keyboard** (`openOnFocus`, visualViewport handling), the app-shell bottom-bar stacking (if #2252 has landed).
3. **Swipe** as the lazy part `core/js/tray-swipe.js` (done, #2253 step 3): the peek strip (`touch-action: pan-x`) answers a vertical drag, axis locked after 8 px; up expands and down collapses when the drag is at least 40 px or a quick flick (0.5 px/ms, at least 10 px), `pk-open`/`pk-close` reason `swipe`; the click that ends a drag is swallowed. The panel does not follow the finger live (owner decision: no shared drawer maths, about 0.9 KB gzip; the sheet's own block-size transition animates the snap and reduced motion removes it); open question 6 is closed as not shared.

## 12a. Step 1 as built, and step 2

Deviations of step 1 from sections 3 to 7 (shipped in #2284, handle changed to a `pk-button` with `disclosure` in #2288):

1. The grip sits at the inline start of the handle, followed by the title, not centred.
2. The expanded height is capped at `100dvh` minus a small gap (and minus the lift of step 2), not at the viewport minus the strip.
3. In peek mode the built-in size choice and the `trailing` slot are not drawn: the strip is the header. `size` still picks the expanded height; the author supplies any other controls in the body.
4. The handle is a `pk-button` (`part="handle"`, `disclosure`, `pressed` mirrors `open`), not a raw `button`: the tier-tags rule forbids a raw button in a component template.

Step 2 as built:

- `open-on-focus` (boolean, off): a text field **in the peek slot** taking focus opens the collapsed sheet (`pk-open`, reason `focus`) and the focus stays on the field. A field in the body cannot take focus while collapsed (the body is inert and not rendered), so the body is not covered: put the field in the strip, or open the sheet first.
- Keyboard: `visualViewport` `resize` and `scroll` listeners (added in `connected()`, removed in `disconnected()`) set a private `--tray-kb` on the panel (`keyboardInset`: the layout viewport height minus the visual viewport's height and offset). The strip and sheet lift by `max(bar reserve, keyboard)`, and the expanded height cap shrinks by the lift. Proved with a stubbed `visualViewport` (a real keyboard cannot be raised in the harness) plus a unit test of the arithmetic.
- Stacking: `pk-app-shell` publishes `--pk-app-shell-bottom-nav-reserved` on its **body part** (the distance from the bar's top to the bottom of the viewport, in px; removed while the bar is off or hidden for a keyboard), kept current by a `ResizeObserver` on the bar and the shell. A tray slotted in the shell inherits it through the flat tree; the strip lifts by it, and its safe-area padding becomes `max(0, inset - reserved)` because the bar's own margin already covers the inset. A tray outside a shell reads nothing and sits on the edge. No new media condition.

## 13. Proof

Browser cases (`core/tests/browser/cases-tray.js`, measuring): peek renders as a strip of height `>= --touch-target` pinned to the bottom (rect bottom equals viewport bottom, width equals viewport); the body is inert while collapsed; handle click, Enter and Space expand it (rect height equals the size's height) and `aria-expanded` flips; Escape inside collapses and focus is on the handle; the page behind is not inert and has no backdrop (an element behind receives a click); the peek slot's action is clickable and does not toggle; peek never `display: none`; RTL: the strip is full width and the handle centred; touch-short: expanded height `<= viewport - strip`; reduced motion: no animation; a non-peek tray is unchanged (regression). Step 2: a focus request on a body input opens it; with the app-shell bottom bar present, the strip's bottom edge equals the bar's top edge. Step 3: a synthetic drag from handle upward past the threshold expands, a short drag snaps back, a horizontal drag does nothing, and the lazy module is not requested when the tray is not peek.

UI-review scenario `tray-peek` (`core/tests/review/scenarios/tray-peek.js`): peek at rest; expanded; expanded with a focused field; RTL; phone and a landscape phone; every screenshot opened with Read.

## 14. Open questions for the owner

1. `launcher-variant="peek"` (chosen) or a separate boolean `peek` on pk-tray?
2. Peek mode is bottom-edge only; should `edge="start"/"end"` get a side peek later? (Not planned.)
3. Disclosure pattern for focus: opening by the handle keeps focus on the handle (chosen) versus moving focus into the panel like the launcher does.
4. Order of work against #2252: stack above the bottom bar through a reserved-height custom property from the shell (proposed), or hide the bar while a sheet is expanded?
5. `openOnFocus` default off (proposed). The issue says "focusing a form inside opens it": should a peek tray open on focus by default?
6. Extract the drawer's pure swipe maths into `core/js/` and share it (touches drawer; proposed for step 3, kept out of step 1).
7. Is a closed (no strip) state wanted in peek mode, via `hidden`? Proposed: the author uses `hidden` or removes the element.
