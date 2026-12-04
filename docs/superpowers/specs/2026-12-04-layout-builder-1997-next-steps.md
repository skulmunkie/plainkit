# Layout builder (#1997): what is left after nesting, and the order to build it

Status: design only, 2026-12-04. Verified against `origin/main` (9a4fbe1d). No product code in this change. Delta to `2026-11-13-layout-builder-workbench.md` (the workbench spec). On 2026-11-13 the owner decided to go with the recommendations for all ten questions of its section 10; this spec does not reopen them. It records what has shipped since, and turns the rest of #1997 and its comments into releasable steps. Refs #1997 (background: #30, #174, #180, #1996, #1929).

## 0. The finding that shapes this spec

The workbench spec's steps 1 and 2 are on `main` (as #2018 and #2016, landed with queue 56, #2026). What is left of #1997 is: the palette regrouping (step 3), the dock extensions the bottom panel needs (steps 4 and 5), the declarative bindings and styles (steps 6 and 7) and the command and terminal panels (steps 8 and 9). Three things in the issue comments are already answered by the workbench spec and only need building: the container-versus-construct split (its section 5), bindings and styles as data (its section 6), and the runtime outside the page (its section 7, local dev host first, which the owner confirmed on 2026-11-13).

One premise to check before step 1 starts: the owner's complaint was that the six "Layout & structure" entries cannot take dropped components. Since #2016, `isContainer` (`core/js/layout-builder-logic.js`) accepts any element with a default slot, so `pk-app-shell`, `pk-app-frame`, `pk-canvas`, `pk-detail-layout`, `pk-page-header` and `pk-page-shell` do already take drops on `main` (named slots through "Move into"). That makes the palette misleading in a different way: nothing stops a page frame being nested inside a card. Step 1 therefore adds placement rules, not just a new heading.

## 1. What is already done (do not redo)

| Piece | Where | Evidence |
| --- | --- | --- |
| Builder is not embedded in the gallery chrome (#1996, closed) | `defineModule({ chrome: false })`; `core/site/modules/layout-builder.js` mounts `mountLayoutBuilder` into a viewport-sized host with a back link; reached at `app.html#/layout-builder`. The standalone page of #2008 was reworked by #2018 because the one-app-entry rule (`app-dogfood`) forbids a second HTML page | Browser case "layout builder module (app, chrome: false, 1280px and 375px)"; scenario `layout-builder-app`. Workbench step 1 is **done** (as a chrome-less module, not a page of its own; the spec's "both" answer to question 1 still holds because `mountLayoutBuilder` is unchanged) |
| Nesting at any depth | `dropZone`, `dropIndex`, `moveZones`, `isContainer` in `core/js/layout-builder-logic.js`; overlay insertion line `.lb-drop-line` (no `pk-sortable-item` wrapping, so `::slotted()` CSS stays intact); Alt takes the zone one container out; a refused drop is drawn in the danger colour with the reason in the status line | #2016; browser cases: palette drop at depth 2 and 3 and into a named slot with undo, Move-chip drag into a container and reorder inside it, 375 px touch drag; 13 node tests. Workbench step 2 is **done** |
| Keyboard and touch path for nesting | Properties "Move into" list (every container and slot the element may go into, or the page), Edit menu Move items, Alt+arrows | #2016 |
| Structure tree shows nesting | recursive `pk-tree` of the model | #2016 ("already shows the nesting") |
| Pointer reorder inside a container, and moving a node into or out of one (#174, #180) | the Move chip on a hovered or selected node | #2016; #174 and #180 are still open on the tracker and look covered; question 4 |
| Dock chrome | `pk-dock`: Palette, Structure and HTML tabs left, canvas centre, Properties right; collapse to rail with flyout, floating, persist key, first-show hosting of panels (#590, #2125, #2132) | `layout-builder.js`; dock components |
| Model and safety | pure JSON tree `{version, seq, nodes}`, sanitised `toHtml/fromHtml`, no script, no `on*`, no `style` by construction; limits depth 32 and 5000 nodes | `core/js/layout-*.js`, `DESIGN.md` section 1 |
| Read-only console module | `core/modules/console` (no prompt, by CSP) | exists; reused by step 9 |

Not done, confirmed by reading `main`: the palette still groups by the gallery `group` field (`paletteGroups` in `layout-builder-logic.js`; `CONTAINER_GROUPS` is a name list); the model has no `bindings`, `on`, `name` or `style`; the bottom panel does not exist; the dock has no `rail` group presentation, no panel header actions slot, no maximise, and the group strip has no `overflow="menu"` (`dock-render.js` knows only the collapse-to-edge rail); no `js/bindings.js`, no command table, no host program.

## 2. Containers, page constructs and the palette

### 2.1 Classification of the six entries

Rule (from the workbench spec, section 5, made concrete): an element is a **container** when it has a default slot and its job is to hold arbitrary content; a **page construct** owns the page's regions and exists once per page; an **app frame** owns the viewport. `tier` in `meta.json` already says which (`shell`, `page`, `component`, `element`); the derived rule needs no new field.

| Entry | Tier today | Slots | Decision |
| --- | --- | --- | --- |
| `pk-app-frame` | shell | default, footer; header, nav and breadcrumb come from **data**, not children | App frame group. Page root only. It renders its own chrome from data, so most of what it holds is not droppable; the builder shows it as one block with its body slot |
| `pk-app-shell` | shell | nav, header, default, footer | App frame group. Page root only (it owns the viewport; inside a card it escapes the inert canvas, `DESIGN.md` section 3). Its slots are real drop zones |
| `pk-page-shell` | component | default, breadcrumb, title, badges, actions, meta, tabs | Page construct. At most one, at the root; its regions are fixed slots |
| `pk-page-header` | component | title, default, breadcrumb, actions, meta, tabs | Page part: nestable inside a container (a section can have one), accepts children only in its named slots. Not a free container, so not in "Containers" |
| `pk-detail-layout` | component | default, sidebar | Container. A real two-region container; listed under Containers |
| `pk-canvas` | component | default | Container, but a pan and zoom ground for design tools; allowed anywhere with a note, and flagged "interactive" so the inert design surface does not run its gestures (its own browser case in step 2) |

The twelve page types of `core/pages` (`pk-list-page`, `pk-record-page`, ...) join the page constructs, from `tier: page`. After #1929 closed, `tier` and `pageType` are the source of truth, so the dependency the workbench spec recorded (waiting for the page-types audit) is gone.

### 2.2 Placement rules (model level, enforced in `layout-validate.js` and `moveZones`)

1. `kind` is derived: `shell` -> app frame; `page` -> page construct (plus `pk-page-shell`); has a default slot and tier `element` or `component` -> container; `pk-page-header` and elements whose slots are all named -> page part; otherwise leaf. An optional `builder: { kind }` in the `.meta.json` overrides it only where the rule misfires (workbench question 9: derived first).
2. An app frame or page construct is valid only as a **root node**. Dropping one on a non-empty page asks to replace the root (the Edit menu already supports "replace"; the drop shows the rule in the status line), and a drop inside any container is refused with a problem, never silently moved.
3. A page part is valid in a container or a page construct's named slot, at most once per parent.
4. Placement is checked at three places that already exist: the drop (`dropZone` result), "Move into" (`moveZones` lists only valid zones) and `fromHtml`/`fromJson` (a problem, not an exception).

### 2.3 Palette

Replace the gallery-`group` grouping with: **Containers**, **Content** (native text and media), **Controls**, **Display and feedback**, **Navigation and overlays** (unchanged by function), **Page constructs and parts**, **App frame**. Each page-level entry shows a small "page root" or "one per page" badge. Search still spans all groups; groups with no hit hide. Reuse `pk-accordion` as today.

### 2.4 Structure tree with nesting

Already recursive. What is added: named slots appear as non-selectable group rows ("footer") under their container so an empty slot is visible and a drop target in the tree; the tree accepts drag-and-drop through the shared keyboard/pointer util `tree-reorder.js` (the keyboard form already exists, #630), with the same placement rules as 2.2. No new tree element.

## 3. Declarative bindings, styles and the export bundle

Decided in the workbench spec (sections 6.1 to 6.5); not repeated here. The delta is the concrete split into steps, and three refinements.

1. **Handlers.** A button click runs `[{ "do": "set"|"call"|"emit"|"toast"|"open"|"close"|"navigate"|"run", ... }]`; a toggle's click is `{ "do": "set", "target": "#side", "prop": "collapsed", "value": "toggle" }`, exactly the owner's example. Event and property names are checked against `api.json`.
2. **Styles.** The Styles panel lists, for the selected element, its `cssProperties` from `meta.json` (the `--pk-<element>-<part>` hooks) and the global tokens as pick lists. Tokens-only (raw values refused, workbench question 8). In the canvas a constructable stylesheet keyed `[data-lb-id="n4"]` carries them (no `style` attribute).
3. **Export is a bundle of three static files**: `page.html` (markup, `data-pk-id` handles), `page.css` (hooks and tokens only) and `page.bindings.json` plus `<script type="module" src="./pk-bindings.js">`. A page with no bindings ships none of the runner. No inline style, no `on*`, no eval.
4. **Refinement: the S1 finding.** The module-audit baseline already holds `adoptedStyleSheets` for the theme editor as accepted (#1253). The builder's canvas uses the same mechanism; step 7 adds a baseline entry **only if** the audit reports one, and says so in the pull request for the owner, never an edit to hide it.
5. **Refinement: one document type.** Version 2 of the model adds `name`, `on`, `style`; `fromJson` reads 1 and 2 and `toJson` writes 2 only when a node has any of them, so existing drafts round-trip byte-equal.
6. **Refinement: reuse the action vocabulary** of `2026-11-12-page-actions-model.md` (`pk-action {key}`): `run` and `emit` carry a `key`, so a builder page and a page type speak the same actions.

## 4. The commands, scripts and terminal panel

What is declarative and what needs a runtime (the issue's required statement):

| Owner example | Kind | Where it runs |
| --- | --- | --- |
| Button click runs a handler; a toggle sets `collapsed` | **Declarative** (bindings) | The bindings runner in the page, CSP-safe, in the canvas's interactive preview mode and in the exported bundle |
| Custom styles on a selected element | **Declarative** (styles) | Adopted stylesheet in the canvas; generated `page.css` in the export |
| Test commands with output (`click #toggleBtn`, `expect #side collapsed`) | **Declarative** (a `.pkscript` text format we parse) | In the page, against interactive preview mode; output in the bottom panel |
| Builder commands (`select`, `set`, `insert`, `export`, `validate`, `help`) | **Declarative** (command table over `layout-ops.js`) | In the page |
| Build or generate steps, git, node, dotnet | **Needs a real runtime** | Outside the page |

The runtime lives in a **local dev host** first (owner decision, 2026-11-13): a small Node program shipped with the tools package, started by the developer with `--terminal`, loopback-only WebSocket on a random port, per-launch token, Origin check, allow-listed tasks first (a registry the host app supplies), a PTY later. The page is only a client; output is rendered with `textContent`, escape sequences reduced to a safe colour subset, and the host adds `connect-src ws://127.0.0.1:<port>` to its own CSP header (an opt-in line, not a relaxation of `script-src`). The page never evaluates typed text and a saved page file cannot start a process. Blazor Server as a second client of the same protocol is a later, separate step and is not in this spec.

Panel composition (consolidate controls first): the bottom group of the builder's `pk-dock` holds Problems, Console, Events, Scripts and Terminal as tabs. Nothing is a new element:

- the group strip needs overflow parity with `pk-tabs overflow="menu"` and a header actions slot with maximise (workbench extensions B and C, which are **not** built yet);
- the Terminal tab's content is a `pk-splitter` (output start, instance list end as `pk-list`) with a `pk-toolbar` of `pk-button`, `pk-split-button` and `pk-dropdown`, as in the workbench spec's table;
- the Console tab reuses the existing console module's logic (`console-logic.js`), read-only as now;
- panels are lazily imported modules `{ id, heading, icon, mount(el, ctx) }` shown on first show (the first-show hosting of #2125 and #2132), so the cold start does not grow.

## 5. Steps

Each step is one releasable pull request of about 400 lines or less of hand-written source, written test first (a failing case shown on old code), with a changelog fragment, skills and docs, a Blazor mapping entry where an element prop changes, and every layout expectation as a measuring browser case (`core/tests/browser/`). Targeted checks per step (`node scripts/verify.mjs --changed`, plus `--browser` for the layout-builder cases and `node scripts/ui-review.mjs --scenarios layout-builder`); the full suites run on the batch and the release pull request. Steps 1 to 3 are independent of the dock work.

| # | Step | Acceptance cases (measuring where it is layout) |
| --- | --- | --- |
| 1 | **Kinds and placement rules** (2.1, 2.2): `kind` derivation in `layout-builder-logic.js`, validation in `layout-validate.js`, `dropZone` and `moveZones` refuse page-level kinds anywhere but the root; replace-root on drop | Node: every `api.json` element gets exactly one kind; a page construct inside a card is a problem from `fromHtml`; random-move property test keeps the model valid. Browser: drag `pk-app-shell` into a card shows the danger line and the reason text, the model is unchanged; dropping on a non-empty page offers replace; undo restores |
| 2 | **Palette regroup** (2.3): groups from kind and tier, badges, search | Node: palette groups partition the API (no entry twice, none missing); browser: group order at 1280 and 375, search narrows across groups (rect of first visible item inside the panel), badge present on `pk-page-shell`; `pk-canvas` inside a container stays inert (no pan on pointer drag in design mode) |
| 3 | **Structure tree: slot rows and tree drag** (2.4) | Browser: an empty named slot shows a row at depth+1 and a drop there inserts; tree drag of a node into a container moves it; refused placement shows the reason; keyboard reorder unchanged; scenario shots opened |
| 4 | **Dock group strip: overflow parity and header actions with maximise** (workbench extensions B and C; the group strip and a panel actions slot in lazy `dock-*` files) | Browser: a six-panel bottom group at 600 px shows the "..." button, the selected tab stays visible; a header action button sits in the header row at the end; maximise hides the siblings and restores the exact layout rects; node: model property test for `maximized`. Measured against the dock override and a ledger entry; if a lazy part exceeds its entry the step stops and says so |
| 5 | **Bottom panel in the builder**: Problems, Console, Events tabs from existing logic (`validate`, console module logic, `pk-event` log), lazy first-show | Browser: bottom group rect is below the canvas at 1280 and a tab strip on 375; Problems lists the model's problems and clicking one selects the node; a hidden tab's module is not fetched before it is shown |
| 6 | **Model v2 and the bindings runner**: `name`, `on`, `js/bindings.js` (verb list, validation), no UI yet | Node: round trips with hostile input (unknown verb, unknown target, `javascript:` URL, 33 actions) are refused with problems; `fromJson(toJson(doc))` equal; v1 drafts read; the runner never calls `Function` or `eval` (the security sink count in `security.allow.json` is unchanged) |
| 7 | **Bindings panel and interactive preview**: accordion "When [event] -> [action] [target] [property] [value]", a design/preview toggle (design stays inert) | Browser: a real mouse click on a built `pk-button` toggles `collapsed` on a built `pk-side-nav` (measured: the nav rect width changes); in design mode the same click selects instead; invalid event name refused in the panel |
| 8 | **Styles**: `style` map, Styles panel from `cssProperties` and tokens, adopted stylesheet in the canvas | Node: raw values refused; no `style` attribute in any export. Browser under the site CSP: changing `--pk-card-radius` changes the card's computed radius and no CSP violation is logged; the Styles panel rect stays inside the right group at 375 |
| 9 | **Export bundle**: `page.html`, `page.css`, `page.bindings.json` and the runner script reference; HTML tab and a Download action (a Blob, same-origin) | Node: bundle contains no `style=` and no `on*` attribute; a styled and bound page reloaded from the bundle equals the document; browser: the exported page, opened as a static file under the site CSP, runs the toggle with zero violations |
| 10 | **Commands panel (declarative)**: command table over `layout-ops.js` and the runner, history, completion from `api.json`, a Scripts tab | Node: parser and dispatcher table; browser: `select`, `insert pk-card into n1`, `export html` change the model and print structured lines; an unknown command prints a readable error line, never throws |
| 11 | **`.pkscript` test commands**: `click`, `expect`, `wait` over interactive preview mode, results in the Output | Browser: a passing script prints one line per step and a summary; a failing `expect` prints the expected and the actual value; running leaves the document unchanged |
| 12 | **Local dev host (no UI)**: loopback WebSocket, token, Origin and bind checks, allow-listed task runner, protocol | Node: wrong token, wrong Origin and a non-loopback bind are refused; protocol tests; output frames are text only; the shell channel is off without `--terminal`. **A security review is a condition of merging** (question 3) |
| 13 | **Terminal panel client**: the Terminal tab (`pk-splitter` with the instance list, toolbar, new/close/switch), output as text, escape sequences neutralised | Browser (against a host started in the test): two sessions, switch, close; a hostile escape sequence and an HTML string render as text; instance list rect sits at the end of the splitter; the panel degrades to "not connected" with a link to how to start the host when no host answers |

Optional and later, only on the owner's go: dock `rail` presentation for an activity bar (workbench extension A, its step 5), the VS Code arrangement as a `pk-dock` gallery example, Blazor Server as a second runtime client.

## 6. Constraints checked

- **Consolidate controls first.** Reused: `pk-dock`, `pk-tabs`, `pk-splitter`, `pk-tree`, `pk-accordion`, `pk-toolbar`, `pk-list`, `pk-select`, `pk-input`, `pk-field`, the console module's logic, `tree-reorder.js`. New tags: none. New props: only the dock's maximise and actions slot (step 4), a `meta.json` mapping entry with `"extra": true` for Blazor.
- **Ownership and reactivity.** Panels are host-owned slotted nodes; the dock never writes inside them. The builder's modules subscribe to its document store and clean up on dispose.
- **CSP.** No inline script, style, handler or eval anywhere; styles through adopted stylesheets and generated CSS; the runner is a static file; the socket is opt-in loopback.
- **Budgets.** Everything is lazy (panel modules, `bindings.js`, `dock-*` parts); each step states measured bytes against its ledger entry; no ceiling is raised and no budget exception is requested here. The hard line count for module files applies (`MODULE_LINES`; the module is at 640 lines, so panels go in their own files).
- **Blazor thin.** `PkLayoutBuilder` stays a wrapper; bindings and commands live in core.
- **Tiers.** The builder is a module, not an element.

## 7. Risks

| Risk | Handling |
| --- | --- |
| Placement rules refuse what people already saved | Step 1 reads old documents with a problem list and keeps them loadable; refusals apply to new drops |
| Nested interactive elements fight the inert canvas (`pk-canvas`, `pk-splitter`, `pk-tabs` as containers) | Design mode keeps the surface inert; step 7's preview mode is the only place they act; browser cases for both |
| Bindings grow into a language | Closed verb list, no expressions; any addition is an owner decision |
| Terminal host is remote code execution for any web page if misconfigured | Loopback bind, token on every message, Origin check, off by default, no user text from a saved page, tests for each refusal, security review before step 12 merges |
| Dock work (step 4) near its budget | Lazy `dock-*` files; the step stops and reports instead of raising a number |
| Step sizes | A step that passes about 400 lines is split in the pull request description before work continues |

## 8. Open questions for the owner (with a recommendation each)

1. **`pk-page-header` and `pk-canvas`: are my two borderline classifications right?** Page header as a nestable "page part" with named slots only, canvas as an ordinary container flagged interactive. Recommend yes; the six-entry list is otherwise settled by the derived rule and `tier`.
2. **May dock extensions B and C (step 4) be filed as their own issue** (they serve any dock consumer, not only the builder) and the rail presentation stay out until the builder needs an activity bar? Recommend yes, and step 4 is the only dock change in this program.
3. **Terminal security gate**: may step 12 (the host) require your review of the threat model and the refusal tests before it merges, and ship the shell channel disabled unless started with `--terminal`? Recommend yes; this is the one step with a real attack surface.
4. **#174 and #180** (pointer reorder inside a container) look satisfied by the Move chip and #2016. May the orchestrating agent post a verification comment on each so you can close them, rather than building tree-wrapped sortables that break `::slotted()` CSS? Recommend yes (agents never close issues by hand).
