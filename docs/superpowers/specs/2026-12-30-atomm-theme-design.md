# Atomm theme (#2273)

## Mechanism check

- Optional themes already exist: `core/tokens/themes/<name>.css` is copied verbatim to `dist/themes/<name>.css`, listed in the manifest, never imported by `plainkit.css`, outside page weight (`core/tools/build.mjs`, `core/tests/themes.test.mjs`, guide "Optional themes"). `heading-font.css` is the one precedent. Core owns the file; `packages.json` is untouched.
- Surface tokens (#1814): `--surface-tint`, `--surface-blur`, `--surface-saturate`, `--surface-border-highlight`, off by default; dialog, drawer, dropdown, navbar, popover, command palette and app shell already read them and already fall back to solid under `prefers-reduced-transparency`, `prefers-contrast: more` and no `backdrop-filter` (`core/tests/surface-tokens.test.mjs`).
- Primary button fill: `pk-button` reads `--pk-button-bg`, else `--color-accent-fill` with `--btn-primary-fg`. Setting `--color-accent-fill` to the ink colour needs no element change. (It also fills pressed buttons and other accent fills, which is the wanted look.)
- Card: no surface-token support, but `--pk-card-bg` and `--pk-card-radius` hooks exist; a theme sets them on `pk-card`.

Decision: add `core/tokens/themes/atomm.css`. No new package, no `packages.json` change, no element change, no API change, no Blazor change.

## Design

- Colour, shadow, radius and surface tokens are set under `[data-theme="light"]` (same specificity as the base block, so the later link wins). Dark is out of scope and keeps the default tokens (glass stays off there).
- Canvas: class `atomm-canvas` on the page root gives `--color-bg` plus a `radial-gradient` dot (`--atomm-dot`, 1px) at 22px. A class works from Shopify Liquid and from `mountApp` alike. Dropped under `prefers-contrast: more`.
- Card: tinted with `--surface-tint` (no blur: a card has no blurring part) and solid `--color-panel` under reduced transparency and more contrast. These two media conditions already exist in element CSS; the theme file is not scanned by the media-conditions fixture, so no fixture entry is needed.
- Literal colours appear only in the theme file.

## Contrast (light, measured)

| Text | on canvas #eef0f3 | on glass (#fafbfc) |
| --- | --- | --- |
| ink #17181a | 15.6 | 17.2 |
| muted #626874 | 4.9 | 5.4 |
| accent #1d4ed8 | 5.9 | 6.5 |
| white on ink button | 17.8 | |

`--color-muted-strong` is set to #565c68 (5.9 on the canvas). Line #e6e8ec is a decorative divider (1.07 on the canvas); input borders keep `--color-input-border`.

## Proof

Scenario `core/tests/review/scenarios/atomm-theme.js` (cards, primary and secondary buttons, a dialog; light, desktop and phone) and `core/tests/theme-atomm.test.mjs`.

## Honest limit

The card is tinted, not blurred, so over the flat dotted canvas it reads as a near-opaque white panel with a soft shadow; the dots barely show through. The navbar, dialog and other surface-token elements do blur. A true glass card needs a blur part on pk-card (an element change, not done here).
