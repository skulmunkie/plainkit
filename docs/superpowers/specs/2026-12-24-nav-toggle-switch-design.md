# Content column on a module switch between a nav and a no-nav module (#2215)

Status: design only, 2026-12-24. Verified against `origin/main` after 0.43.0. No product code or test changes in this change. Follow-up to #2195 and #2207 (a module without a side nav gives the nav column to the page; `nav: false` on a config entry tells the first draw). Refs #2215.

## 1. The problem, measured

When the active module changes between one with a side nav and one without, `mountApp` toggles `nav-hidden` on `pk-app-shell`. The grid goes from `auto minmax(0,1fr)` to `minmax(0,1fr)`, so the whole main column (header, bar, page) moves by the nav width and changes width.

Reproduction: the demo app (`core/samples/app/index.html`, modules `overview` with `nav: false`, `orders`, `reports`), loaded at `#/reports`, then the route set to `#/overview`, `#/orders`, `#/reports` in turn, 1.4 s apart, at 1280 and 375 px wide.

Method (a throwaway script, deleted after): headless Chrome driven over the DevTools protocol (the harness `scripts/attest-browser.mjs` uses), the viewport set with `Emulation.setDeviceMetricsOverride`, and in every document a `PerformanceObserver` for `layout-shift` (buffered) installed with `Page.addScriptToEvaluateOnNewDocument`. Each entry's value, `hadRecentInput` and sources are read after each step; "counted" below is the sum of entries with `hadRecentInput === false`. The route is changed by assigning `location.hash` from `Runtime.evaluate`, which is not an input event.

| 1280 px, hash change | counted | what moved |
| --- | --- | --- |
| reports to overview | 0.166 (plus about 0.02 of page content settling, also present with no nav change) | main column `x` 210 to 0, width 1055 to 1265 |
| overview to orders | 0.166 | main column `x` 0 to 210, width 1265 to 1055 |
| orders to reports | 0 | nothing (both have a nav) |

0.166 is the moved area over the viewport: the column is 1055 to 1265 px wide, 800 px tall, shifted 210 px, so impact times distance fraction is 0.166. At 375 px the nav is a drawer and the column does not move on a switch (`x` 14, width 317 in all three routes), so the toggle costs 0. The phone run showed 0.08 at the overview step in every run without screenshots (0 in one run taken with screenshots); it is Overview's own widgets arriving and is unrelated to the nav, so every option below is also at 0.08 there.

What counts for real users, verified: a real click through `Input.dispatchMouseEvent` on the module picker and its item gave counted 0 and excluded 0.166 and 0.188 (Chrome sets `hadRecentInput` for a shift within 500 ms of a discrete input). A programmatic route change (hash assignment, `router` navigation after an async action) is counted, as the browser case showed. A back or forward traversal: I sent it with `Page.navigateToHistoryEntry`, and Chrome flagged those shifts `hadRecentInput: true` (excluded). I could not press the real browser Back button in headless Chrome, and I do not know whether the flag is set by Chrome for any history traversal or only for a CDP one; treat Back and Forward as not verified. A deep link or reload draws the right state first (`nav: false` hint), so there is no toggle.

## 2. The options

Screenshot names below refer to throwaway captures that are not committed.

Each prototype was a throwaway stylesheet (adopted into the shell's shadow root) and a few lines of script injected into the demo app, measured with the same probe, then discarded. None is production code.

### (a) Keep the nav column reserved on wide screens

Prototype: at 1025 px and wider, `nav-hidden` keeps the `auto` column and the nav slot a fixed 210 px.

- CLS: 0 on all toggles, 1280 and 375 (the rule does not apply at 375).
- Look: on Overview a 210 px empty strip with the collapse chevron and a header-height rule at the top, a black block under it, and the page pushed right (screenshot `a1280-overview`). It is exactly the empty rail that #2195 removed. The content width stays 998 px on a wide screen.
- Complexity: lowest, but it reverts a shipped decision. Blazor/API: none. Phone: none. Existing cases: the `nav-hidden` cases (lines 116 to 158 of `cases-app-shell.js`) and the doc text in the build-an-app guide would have to be reversed.
- Verdict: rejected, it undoes the issue it follows.

### (b) Animate with compositor-only properties

A width animation of the grid column is layout work every frame and the layout-shift API records it, so the only candidate is a transform. Prototype (the FLIP technique): a `MutationObserver` on `nav-hidden` reads the main column's `x` before and after the attribute change and plays `main.animate([{ transform: 'translateX(<old - new>px)' }, { transform: 'none' }], 250 ms ease-out)`. Layout still changes at once; the transform hides the jump.

- CLS: 0.166 becomes 0 on both toggles at 1280 (the residual 0.019 on the overview step is the page's own content, as in the baseline); 0 at 375 (no delta, no animation).
- Does the content still reflow? Yes, once, at the instant of the switch: the column takes its final width immediately (1055 to 1265 or back), so cards re-wrap and a table gains or loses columns in one frame while the column slides. The API cannot see it because the start edge is unchanged in viewport terms and the shift is by transform.
- Look: a 250 ms slide of the header and page into place, with the vacated strip showing the shell background (screenshot `b1280-mid-overview`, 90 ms in). Two defects in the prototype that the real change must handle: a horizontal scrollbar appears mid-slide (the translated column overflows the shell; needs `overflow: clip` on the host) and the incoming nav appears at once at its place, not sliding.
- Complexity: about 25 lines in `app-shell.js` plus a `prefers-reduced-motion` guard, right-to-left sign handling (`x` delta works unchanged, it is measured), no animation on the first draw or when `nav-hidden` is set before connect, and a cancel when the attribute flips again mid-slide. The shell owns its own shadow tree, so this fits "Ownership and reactivity" (an attribute observed on itself; no new base-class hook).
- Blazor/API: none (the attribute and `nav: false` are unchanged; no new property). Phone: the drawer path is untouched (the delta is 0 below the tablet breakpoint, and the code returns when the nav is a drawer). Existing cases: the 3-module-requests case could drop its exemption and assert 0 for the toggles instead; the other `nav-hidden` cases are unaffected.

### (c) Page layout independent of the nav width

Prototype: the nav overlays the left edge (absolute, 210 px, not in the grid), the header's start padding and the body's side padding are 210 px always on wide screens, so the content region is centred (830 px measured for the page) whether the nav is there or not.

- CLS: 0 on the toggles at 1280 (0.038 at the overview step on one run, page content; the toggle entries were 0); 375 unchanged by the rule.
- Look: the content never moves, but on Overview it is a narrow 830 px column with 210 px empty gutters on both sides (screenshot `c1280-overview`), the dashboard loses a third of its width (two cards stack instead of sitting side by side), and the header brand is pushed right by 210 px on every page. On pages with a nav, content is narrower than today (830 against 998). It trades a shift for a permanent loss of space on a wide screen, and `pk-app-shell` stops being a plain grid (overlay, padding on header and body).
- Complexity: high and invasive (shell CSS, every page type's width assumptions, the user's own `persist` collapse of the nav, `--pk-app-shell-*` hooks). Blazor/API: none, but every consumer's layout changes. Phone: unaffected if guarded by the breakpoint. Existing cases: layout cases of the shell and page types would need rework.
- Verdict: rejected, wide cost for a rare event.

### (d) Accept the shift and keep the exemption

- CLS: 0.166 per toggle, 0 for a click or tap (measured), 0 at 375.
- What users see: a one-frame jump of the whole column by 210 px when changing module. It is a real jump, one that a click excludes from the metric but not from the eyes. Programmatic route changes (a redirect after a save into another module, a command palette, a link inside a page to another module's page) are counted, and Back, Forward are unverified (section 1).
- Complexity: none; the narrow exemption stays in the browser case, with its own assertions, and has to be remembered by whoever writes the next case. Blazor/API/phone: none.
- Verdict: acceptable if budget for work is nil, but it leaves a known jump and a metric exemption in a framework whose first tenet is "no layout shift".

## 3. Comparison

| Option | CLS per toggle (1280) | Looks | Cost | Public API | Phone |
| --- | --- | --- | --- | --- | --- |
| a reserve | 0 | empty rail returns (#2195 reopened) | trivial, reverses a decision | none | none |
| b slide (transform) | 0 | one-frame reflow, 250 ms slide | about 25 lines in `app-shell.js`, a scenario, a case | none | none |
| c overlay and centre | 0 | permanently narrower content, wide gutters | high, shell rework | none | none |
| d accept | 0.166 (0 on click) | one-frame jump | none | none | none |

## 4. Recommendation: (b)

Slide the main column with a transform on a nav-visibility toggle, wide screens only. It is the only option that removes the shift without giving back the space #2195 won, it needs no public API, and the phone drawer path is not touched. The reflow at the instant of the switch is the honest limit of the technique; it is the same reflow the user sees today, now with the slide to explain it.

Not measured: the real browser Back button; a physical or throttled device (the slide is a compositor animation, so 60 fps is expected, but I only looked at screenshots and layout-shift values, not at frame times); RTL; the nav sliding in; reduced motion. The prototype is a probe, not the final code.

### Follow-up work this implies (one pull request, about 120 lines of hand-written source)

- `core/shells/app-shell/app-shell.js`: observe the host's own `nav-hidden` attribute (in `attributeChangedCallback` or the existing attribute hooks, not a new base hook); read the main part's `x` before and after, play the transform animation via the Web Animations API, skip it when the delta is 0, when the nav is a drawer, before first connect, under `prefers-reduced-motion: reduce`, and cancel the previous one when the attribute flips again.
- `core/shells/app-shell/app-shell.css`: `overflow: clip` on `:host` (the translated column must not create a scrollbar) and the duration/easing from the `--duration-*` and `--ease-*` tokens.
- Scenario `core/tests/review/scenarios/app-shell-nav-toggle.js` (module switch with a screenshot mid-slide and at rest, desktop and phone, right-to-left), as the UI-change rule requires.
- Browser cases (`core/tests/browser/cases-app-shell.js`): add a case measuring layout shift 0 on a hash-driven toggle at 1280, no scrollbar mid-slide and no animation at 375; then remove the nav-hidden exemption from the "first page needs at most 3 sequential module requests" case, and assert 0 shift on its toggles.
- `core/site/guides/content/build-an-app.md`: one sentence on the slide, and a changelog fragment (`changed`, `--issue 2215`).
- No Blazor mapping change (attribute only, no property); no new public token or API; the size effect is in `pk-app-shell` only (a few hundred bytes gzip, advisory budget).
- Check before merge: the Back button manually in a real Chrome, and a 4x CPU-throttled run of the scenario.
