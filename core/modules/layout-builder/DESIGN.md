# Layout builder: design (issue #30)

`mountLayoutBuilder(container, { registry, model, onchange, onsave, blocks })` is a drag-and-drop-style editor for pages, templates, forms and
reusable blocks built from Plainkit elements. This file answers the open questions in the issue, states the guarantees the code is held to, lists
the SDK primitives that are missing and says what ships in which step. It is the reference for `js/layout-model.js` and `modules/layout-builder/`. Both ship in their own optional package, `plainkit.builder` (requires `plainkit.tools`; #1656), not in `plainkit.tools`: the Dev tools Layout builder tab appears only when the builder module is loaded (it registers the tab; plainkit.tools never imports it) and is simply absent otherwise.

## Decisions at a glance

| Question | Decision |
| --- | --- |
| Document model | A JSON tree, rendered live. Not edited DOM. |
| Scope of "pages" (v1) | Layout and content only. No bindings, no event wiring. |
| Preview isolation | Edit surface in the page (inert); the responsive preview in a same-origin iframe. Details below. |
| Persistence and blocks | The host owns both. The builder stores nothing except an unsent draft, and only if the host asks for it. |
| Export | CSP-safe `pk-*` HTML now. Razor is a Blazor-side exporter plugged in through a host hook. |

## 1. Document model: JSON tree, not edited DOM

```jsonc
{
  "version": 1,
  "seq": 7,                              // the next id number: makes ids stable and the operations pure
  "nodes": [                             // the top level: elements only
    { "id": "n1", "tag": "pk-card",
      "props": { "heading": "Hello", "tone": "default" },     // attribute name -> string, or true for a boolean attribute
      "slots": {
        "": [ { "id": "n2", "tag": "p", "props": {}, "slots": { "": ["Some text"] } } ],   // default slot: elements and text
        "footer": [ { "id": "n3", "tag": "pk-button", "props": { "variant": "primary" }, "slots": { "": ["Save"] } } ]
      } }
  ]
}
```

- A **node** is `{ id, tag, props, slots }`. `slots` maps a slot name (`""` is the default slot) to its children; a child is a node or a string of text.
  The issue sketched `{ tag, props, slots, children, text }`: `children` is the default slot and `text` is a string child, so the model has one
  place for content, not three that could disagree. Text is only allowed in the default slot (a named slot is `slot="name"` on an element, and text
  has no place to carry it). A node in a named slot is written with `slot="name"` in HTML.
- `props` are the attributes as written in markup, keyed by attribute name (`show-label`, not `showLabel`). A value is a string, or `true` for a
  boolean attribute; `false` and `undefined` are not stored (the attribute is absent). Numbers are strings, as in HTML; the inspector converts.
  This makes the model and the HTML two spellings of the same thing, which is what makes the round trip exact.
- Ids (`n<number>`) are assigned by the model from `seq`, never reused, and kept by every edit. They are what selection, the structure tree and
  undo point at. They are not exported to HTML unless asked (`toHtml(doc, { ids: true })` writes `data-lb-id`, which the canvas uses to map
  a rendered element back to its node).

**Why a JSON model and not editing the DOM and serialising.**
1. *Validation before rendering.* Every edit is checked against the element API (`dist/elements/api.json`) as data: unknown tag, prop, slot or
   enum value never reaches the page. With DOM editing the elements have already run.
2. *Undo, redo, duplicate, block reuse and diffs are trivial* on immutable data (structural sharing, a command stack of snapshots), and awkward on live
   custom elements that own shadow trees and write to host nodes.
3. *Round trip.* Serialising live DOM leaks what the elements add (`data-*`, `hidden`, reflected defaults, ids); a model holds exactly what the
   author set.
4. *Safe by construction.* The model has no place for a script, a style, an `on*` handler or raw HTML: the serialiser cannot emit them.
5. The Blazor wrapper and other hosts exchange plain JSON.

**Round-trip guarantees** (property-tested on random trees in `core/tests/layout-model.test.mjs`):
- `fromJson(toJson(doc))` equals `doc` (ids included).
- `fromHtml(toHtml(doc, { ids: true }))` equals `doc` including ids; without `ids`, it equals `doc` up to ids (`stripIds`).
- `toHtml(fromHtml(html))` is a fixed point: the second serialisation equals the first. Hand-written HTML is *normalised*, not preserved: whitespace runs
  collapse to one space, leading and trailing whitespace of an element's content is trimmed, whitespace-only text between elements is dropped,
  comments are dropped, attribute order is kept, and the children of one element are grouped by slot (the default slot first, then named slots in first-seen
  order). Nothing else is changed; everything dropped or refused is reported as a problem.
- Validation is deterministic: the same document gives the same problems in the same order.

**Sanitising.** Only tags in the registry (every `pk-*` in `api.json`) or a small allow-list of native content tags (headings, `p`, `div`, `span`,
lists, inline text tags, `a`, `img`, `table` parts, `option`, `br`, `hr`, ...) exist. `script`, `style`, `iframe`, `object`, `link`, `meta`, `base`,
`form` and anything unknown are refused, with their content. No `style` attribute, no `on*` attribute, no `srcdoc`, no `javascript:` or `data:` URL in
`href`/`src`, no attribute the element does not declare (global `id`, `class`, `title`, `lang`, `hidden`, `role`, `aria-*`, `data-*` are allowed).
Limits: depth 32, 5000 nodes, 10 000 characters per value. A problem has `{ code, id, path, message, severity }`.

The checks are the ones the skills tests use for markup (`scripts/tests/skills.test.mjs`, `checkHtml`): real element, real prop, real slot, real enum
value, numbers are numbers, JSON is JSON, no `style` attribute. The model adds: text only in the default slot, child elements of a `pk-*` that declares no
default slot are a warning (text is allowed: code blocks and textareas take text), the HTML content model where markup could not spell the tree (a block inside a
`<p>`, an `<li>` directly in an `<li>`: HTML would close the first element early, so the round trip would break), and the limits above.

## 2. Scope of "pages" in v1

Layout and content: which elements, in which slots, with which static props and text. **Not** in v1: data binding, expressions, event handlers,
routing, conditional content. Reasons: bindings are host-specific (C#, JS, a template language) and would make the model non-portable; the CSP forbids
inline handlers, so an event needs a host-side convention first. The declarative openers (#20: `command`/`commandfor` style attributes) are plain
attributes on buttons and dialogs, so the builder can emit them as ordinary props once they are in the element API; nothing special is needed.
A later phase can add an opaque, host-defined `bind` map per node (`{ "bind": { "value": "Model.Name" } }`) that the model round-trips untouched
and only the host exporter interprets. The v1 model reserves no field for it; `version` is there so it can be added.

Forms are pages: `pk-form`, `pk-field`, `pk-input` and so on are elements like any other, so a form is layout and content plus `name` props.
Templates are pages the host stores; "reusable controls" are blocks (section 4).

## 3. Preview isolation: in the page or in an iframe

**Recommendation: both, for different jobs.**

- **Edit surface: in the page, inert.** The canvas renders the model as real elements inside a container marked `inert`. Inert makes a built page
  non-interactive (no focus, no clicks, no forms, no navigation) so it cannot act on the builder; selection is done by the builder itself, from the
  element rectangles, and shown with an outline. An iframe would make selection, keyboard focus, the structure tree and (later) drop indicators cross a frame boundary
  and duplicate the element loading. The model contains no script, so what a page can do to the builder is limited to CSS and the elements' own document-level effects
  (for example `pk-app-shell`, `pk-dialog`, `pk-toast-stack`); the canvas contains layout with `contain` and the builder shows such elements as ordinary blocks.
- **Responsive preview: a same-origin iframe** (phone 375, tablet 768, desktop): the only way for media queries and viewport units to see the
  device width, and it is real isolation (styles, focus, scroll, unknown element side effects). It loads `plainkit.css` and the elements, and
  renders `toHtml(doc)` (the exported markup, without ids). It is read-only. This is a later step (it is not in phase 2: the in-page canvas
  can only be narrowed with a max-width, and the docs say so).
- Output is always the exported markup, never the live canvas DOM.

Both surfaces work under `script-src 'self'; style-src 'self'`: no `srcdoc` with inline script, no inline style. The frame's document is a static file in the module folder.

## 4. Persistence and reusable blocks: what the host supplies

```js
const builder = await mountLayoutBuilder(container, {
    registry,                 // the element API: an array or a URL of api.json (default: ../elements/api.json next to the module)
    model,                    // a document ({ version, nodes, seq }) or a URL/JSON text: the starting page (default: empty)
    blocks,                   // [{ id, name, nodes: [node] }] the host's reusable blocks (default none; not in the first UI: the option is accepted and logged)
    onchange({ model, reason }),   // every edit, undo or redo; reason: 'insert' | 'move' | 'remove' | 'duplicate' | 'wrap' | 'prop' | 'text' | 'slot' | 'undo' | 'redo' | 'load'
    onsave({ model, html }),       // the Save button and Ctrl+S: the host stores it (a promise is awaited; a rejection is logged and shown)
    onblock({ name, nodes }),      // (later) "Save selection as block": the host stores it and passes it back through setBlocks
    exporters,                // { razor: (model, helpers) => string }: extra export formats, contributed by the host (section 5)
    draftKey,                 // (later) optional localStorage key for an unsent draft; without it nothing is stored
});
```

The builder is a controlled editor: it holds the working document and its undo history, and reports changes; it never fetches or stores a page.
`getModel()`, `setModel(doc)` (loads, validates, logs problems, resets history) and `toHtml()` are the API. `on(event, fn)` returns an unsubscribe function.

**Blocks.** A block is `{ id, name, nodes }`: a list of nodes with ids that are meaningless outside the block. Inserting a block **copies** it into the page with
fresh ids (a page never depends on the block store: it stays valid if the block is renamed, edited or deleted). The host decides sharing and versioning:
shared (a team library) or private (per user) is just which array it passes; versioning is the host's, for example a `version` field it puts on the block
object, which the builder round-trips and ignores. "Linked" blocks (an edit to the block updating pages that use it) are out of scope for v1 and would need a
`ref` node in the model, which `version` leaves room for.

## 5. Export formats

1. **HTML now.** `toHtml(doc)` writes only `pk-*` elements and allow-listed native tags, double-quoted attributes, no inline script or style, no ids,
   two-space indentation, one element per line except inline content. CSP-safe, and the output of `fromHtml` is the input of the same function
   (a fixed point, section 1). Text and attribute values are escaped; the sanitiser in `fromHtml` is the only way HTML enters the model.
2. **Razor after the wrapper generator: a Blazor-side exporter.** The generator exists (#2), and knows how a tag maps to a `Pk*` component, how an
   attribute maps to a parameter (name, C# type, enum member) and which slots are `RenderFragment`s. That knowledge lives in `blazor/`
   (the mappings and the generated manifest); **core does not read it** and gains no dependency on it. So Razor export is a *Blazor-side feature fed
   through the module's host hook*: the wrapper (`PkLayoutBuilder`, a later step) passes `exporters: { razor(doc, helpers) }`, built from its
   mapping data, and the builder exposes it as an export format (`builder.exportAs('razor')`) exactly as it exposes HTML. The hook receives the validated
   document (plain JSON) and `helpers` (`walk`, `escapeText`, `escapeAttribute`); it returns text. The Razor exporter maps each tag to its component
   (`pk-card` to `PkCard`), each prop to its parameter (booleans as bare parameters, enums to their `Pk...` member, numbers and JSON per the mapping), a named slot to a
   `<Name>` render-fragment child, and native tags stay as raw HTML. A tag or prop the mapping does not know is a problem the exporter returns, never silently
   dropped. The same hook serves any other host format (Markdown, a template language).

## 6. Missing primitives (checked against `core/elements`)

The issue's rule: built only from existing components; a gap is flagged and waits, or is worked around visibly. What exists is used: `pk-tree` and
`pk-tree-item` (structure), `pk-tabs` (panels on a phone), `pk-accordion` (via the element inspector), `pk-toolbar`, `pk-button-group`, `pk-button`,
`pk-input`, `pk-select`, `pk-switch`, `pk-textarea`, `pk-field-list`, `pk-empty-state`, `pk-alert`, `pk-badge`, `pk-stack`, `pk-cluster`.
`pk-workspace` and `pk-splitter` exist (resizable panes): they are candidates for the desktop three-pane layout; the smallest UI uses a CSS grid of the three panes
and turns them into `pk-tabs` under 720px.

| Gap | Exists? | v1 handling |
| --- | --- | --- |
| Drag-and-drop / sortable with a drop indicator | `pk-sortable`, `pk-sortable-item` exist (#170) | **Wired up for the top-level page order and palette inserts (#174).** The top level is a real `pk-sortable` of `pk-sortable-item` rows: a pointer or touch drag on a row's handle reorders the page (`pk-reorder` drives `M.moveNode`), and a palette button is a second drag source using the external-drop API, landing between top-level rows or, hit-tested onto a container, inside its default slot (slot-aware). **Nesting (#1997):** drops work at any depth and per slot without nesting `pk-sortable` (a `pk-sortable-item` between a container and its slotted children would break the `::slotted()` stylesheets of `pk-stack`, `pk-card` and 30-odd others): the zone under the pointer is the innermost container (`dropZone` in `js/layout-builder-logic.js`; text-like elements such as a paragraph or button are never zones; Alt takes the zone one level out) in the slot the pointer is in, the position is `dropIndex`, and the insertion line is the builder's own overlay (`.lb-drop-line`), never part of the page. An existing node is dragged by the Move chip, and the Properties form has a Move into list (`moveZones`) as the keyboard, touch and screen-reader path. **Placement (#1997 step 1):** `kindOf` in `js/layout-schema.js` derives frame, construct, part, container or leaf from tier and slots; page roots only at the top (`placement` problem otherwise, danger line and reason on a refused drop), replace-root on a non-empty page (`replaceRoot`), a page header not a free drop target (named slots by Move into). |
| Property grid / form from metadata | No element | **Worked around** in the module: a function that draws `pk-field-list` rows of `pk-input`, `pk-select`, `pk-switch` and `pk-textarea` from a prop's `type`, `values` and `default`. Flagged as a candidate for a `pk-property-grid` element. |
| Canvas selection overlay (outline, handles, drop line) | No element | **Worked around:** the selected node's element gets an outline through an attribute the module's stylesheet styles (tokens only); selection is from rectangles because the page is inert. A per-element Edit/Delete chip (issue #174) is positioned the same way, from `getBoundingClientRect()`, following the hovered or selected node; a drop line comes from `pk-sortable-item`'s own indicator (top-level reorder) or a dashed outline on the hit-tested container (an external drop). |
| Tree | `pk-tree` exists | Used for structure; selection is shared with the canvas. |
| Resizable panes | `pk-dock` (#432) | Used: the builder's chrome is a `pk-dock`. |

## 7. Plan

| Step | What | State |
| --- | --- | --- |
| 1 | This document. | done |
| 2 | Phase 1, no UI: `js/layout-model.js` (model, validation, `toHtml`/`fromHtml`, ids, operations, history) and its tests. | done |
| 3 | Phase 2, smallest useful UI in `modules/layout-builder/`: palette from `api.json` with search, inert canvas, selection (click, arrows, tree), structure tree, properties form and element inspector, toolbar and keyboard operations (move, duplicate, wrap, delete, undo, redo), panes become tabs on a phone (`pk-workspace`), HTML export tab, `onchange`, `onsave`, `exporters`; shipped as `dist/modules/layout-builder/` with a page on the SDK site (`site/layout-builder/`). | done |
| 4 | The dev-tools dock entry (a Layout builder panel in `modules/devtools/panels.js`, added to `BUILT_IN`) and the site module (`site/modules/layout-builder.js`), reachable from the site's top nav. | done |
| 5a | `pk-sortable` and `pk-sortable-item` (#170): the pointer/touch/keyboard reorder primitive drag-and-drop needs, and a drop target for a palette-to-canvas insert. | done |
| 5b | Full drag-and-drop, icon-only controls, mobile is 100% drag-and-drop (#174): the top-level canvas wired to `pk-sortable`, palette-to-canvas external drop (slot-aware onto a container), icon-only Undo/Redo, a per-element Edit/Delete chip, the toolbar row hidden at phone width. | done |
| 5c | Phone-reachable Save (#181): a floating `.lb-save-fab` button shown only at phone width, calling the same `save()` as the toolbar button and Ctrl+S. | done, replaced by 5d |
| 5d | On `pk-dock` (#432): the `pk-workspace` panes, the `pk-toolbar` row and the floating Save button are gone; Palette, Structure and HTML are tabs of the dock's left group, the canvas its center, Properties its right; File (Save) and Edit menus (`pk-dropdown` + `pk-menu-item`, shortcuts shown) sit in the dock's `toolbar-start` slot and call the same functions as the keys; `pk-context-menu` gives canvas elements their element menu and palette buttons Add. | done |
| 5d | Not built yet: the palette regrouping by container, content, page construct and app frame (step 3 of the workbench spec), a compact context menu if Duplicate/Wrap need one later, the structure tree wired to drag, the iframe device preview, the blocks UI (`blocks`, `onblock`), `draftKey`, the Blazor wrapper `PkLayoutBuilder` and its Razor exporter. | later |
| 6 | Model version 2 and the bindings runner (#1997 step 6), no UI: per-node `name`, `on` (event to an action list) and `style` (tokens and hooks) in `layout-schema.js`/`layout-validate.js`, and the lazy `js/bindings.js` runner with a closed verb list. `fromJson` reads 1 and 2, `toJson` writes 2 only when a node uses a new field. The editor (step 7) and styles panel (step 8) come next. | done |
| 7 | Bindings panel and interactive preview (#1997 step 7): a Bindings section in Properties (`bindings-panel.js`, lazy, built from `pk-accordion`, `pk-field`, `pk-select`, `pk-input`; name plus "When [event] -> [action] [target] [property] [value]" rows, pickers from `api.json` and the page's names, edits through `setBindings` in `layout-ops.js`, refusals shown inline) and a Preview toggle that makes the surface interactive and runs `js/bindings.js` over the canvas (design stays inert; the canvas is rebuilt from the model on leaving). Not built: export bundle, `.pkscript`. | done |
| 8 | Styles (#1997 step 8): a Styles section next to Bindings in Properties (`styles-panel.js`, lazy, `pk-field`, `pk-select`, `pk-input`, `pk-button`): one pick list per `cssProperties` hook of the selected element (the `--pk-<element>-<part>` contract) offering the global tokens of the matching scale (colour, space, radius, shadow, text, duration; a hook of no clear scale offers them all), "(default)" removes the entry, an "Add a token override" list for the global tokens themselves, and a custom property row whose raw value (`10px`, `#fff`) the model refuses with its reason shown under the rows. Every edit is `setStyle` in `js/layout-ops.js` (one undo step; `style` map on the node, version 2). The canvas carries the styles in one constructable stylesheet adopted by its root, one rule `[data-lb-id="n4"] { --pk-card-radius: var(--radius-xl); }` per styled node (`styleSheetText` in `js/layout-builder-logic.js`), so no element ever gets a `style` attribute (design canvas, Preview, `toHtml`, the HTML tab) and the page runs under `style-src 'self'`. Not built: the export bundle with `page.css` (step 9). | done |
| 9 | Export (#1997 step 9): the HTML tab has a Download action that saves the page as static files, `page.html` (a full page, markup with a `data-pk-id` handle on each node that has a name, bindings or styles; no `style` attribute, no `on*` attribute, no inline script), `page.css` (one rule per styled node, `[data-pk-id="handle"] { --pk-card-radius: var(--radius-lg); }`, tokens and hooks only) and `page.bindings.json` (the `on` maps, the list `js/bindings.js` reads) with `<script type="module" src="./pk-bindings.js">` (and the file itself) only when the page has bindings. A file with nothing in it is not written, so a plain page downloads one file. They are three Blob downloads (same-origin `blob:` anchors with the `download` attribute), not a zip, to keep the package small. `builder.exportBundle()` returns the files; `bundleOf(doc)` and `docFromBundle(files, registry)` in `js/layout-builder-logic.js` are the pure round trip (a reloaded bundle equals the document; the reload runs the sanitiser and the validator, so a hand-edited bundle is refused like a pasted page). With bindings the bundle also has `pk-bindings.js`, a static module that imports `./js/loader.js` and `./js/bindings.js` from the SDK release dist (so the files go in the dist folder next to `plainkit.css`; `bundleOf(doc, { sdk })` sets another folder), upgrades the elements, fetches `./page.bindings.json` and runs it. The runner is the SDK's own, not a copy: embedding it would drag its logger and URL checks along. The HTML tab shows the same `page.html` the download writes. |
| 10 | Commands (#1997 step 10): a Commands tab in the bottom group (`bottom-commands.js`, `commands-logic.js`, lazy, `pk-input` and `pk-table`): `select`, `insert <tag> [into x]`, `remove`, `move x into y`, `set`, `bind`, `style`, `export html|css|bindings`, `undo`, `redo`, `problems`, `help`, each a pure function over `js/layout-ops.js` (`runCommand`) so placement, validation and undo are the model's; errors are result lines, never throws; history on the arrow keys, Tab completion from the commands, `api.json` and the page's names; output is text only. The export also writes `pk-load.js` for a plain `pk-*` page (no bindings) so a standalone page is upgraded. Not built here: terminal (step 13). | done |
| 11 | `.pkscript` (#1997 step 11): the `script` command in the Commands tab shows a Script box (`pkscript-logic.js`, lazy with the tab, `pk-textarea`, `pk-button`; results in the same output table): a closed script format over the interactive preview, `click <name>`, `expect <name> <prop|text|attr x> <is|contains|not> <value>`, `wait <ms>` and `wait until expect ...`, run by a pure runner against a host that only finds the page's own nodes inside the canvas (plain names only: selectors, addresses and markup are refused as text; no eval, no network, no navigation). Caps: 50 steps, 5 s a wait, 30 s in all; the script is parsed whole before anything runs. Running turns Preview on, then repaints the canvas from the model, so the document is unchanged. Output is one line per step plus a summary; a failing `expect` prints expected and actual and stops. Not built: `--keep-going`, saved scripts. | done |
| 13 | Terminal (#1997 step 13): a Terminal tab (`bottom-terminal.js`, lazy; `pk-toolbar`, `pk-split-button`, `pk-splitter`, `pk-list`) that is a client of dev host protocol v1: address and token pasted and held in memory only, loopback only, output as `textContent`, new/close/switch sessions, "Not connected" and "Terminal off" states with how to start the host. | done |
| 5e | Bottom panel (#1997 step 5): Problems (`validateDoc`, click selects the node), Console and Events tabs in a bottom dock group, each built on first show from `bottom-problems.js` and `bottom-log.js`; View > Hide/Show bottom panel closes and reopens the three tabs together (a tab group has no fold of its own). | done |
| 14 | Load example (#2328): Examples > Load example (`examples.js`, lazy) opens a `pk-dialog` with two `pk-select`s over the element API examples (`api.full.json`: elements, components, page types, shells) and the gallery templates and layouts; the markup goes through `setHtml`, so no new importer. An example the builder refuses entirely is not loaded and the Console says why. |

Each step leaves `main` releasable, is tested, and updates the docs and changelog in the same pull request.
