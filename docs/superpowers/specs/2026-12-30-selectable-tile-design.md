# Selectable picture tile (#2266)

## Need

A library grid or picture picker: one button around an image (contain or cover, fixed height), a title, a detail line, small badges, and a ring when selected (aria-pressed). No lightbox.

## Consolidate-first check

| Candidate | Verdict |
| --- | --- |
| `pk-card` | Already has `media` slot, `heading`, body, `footer`, and an overlay-link mode (`href`: one tab stop named by the heading, nothing nested interactive). A selection mode is the same pattern with a button. **Takes it.** (Event is `pk-card-select`, since `pk-select` args are shared by other elements with a different shape.) |
| `pk-image-gallery` / `pk-gallery` / `pk-lightbox` | Open a lightbox; wrong job. |
| `pk-list-group` | Row list, no media fit. |
| `pk-tag` | A small label; cannot hold a picture and caption. |
| `pk-button` | A single control; no media/caption layout. |
| Tracker #336 | No recorded gap for a tile beyond this issue (#2266). |

## Decision

No new element. `pk-card` (tier `element`, renders no `pk-*`; the new part is a native `button`) gains:

- `selectable` (boolean, reflected): the card is one toggle button (overlay, single tab stop, named by the heading), like `href`. `href` wins nothing here: with both set, `selectable` is used and a warning says `href` is ignored.
- `selected` (boolean, reflected, two-way, commit `pk-card-select`): `aria-pressed` on the button, accent ring on the card. A click or Space/Enter toggles it and raises `pk-card-select` with `{ selected }`. Host changes raise nothing.
- `fit` (`cover` default, `contain`): how slotted media fills its box.
- `--pk-card-media-height` hook: a fixed media height (default none, so existing cards are unchanged).

Badges go in the `footer` slot, the detail line in the body. Blazor: mapping entries `Selectable`, `Selected` (bind on `pk-card-select`), `Fit`, `OnSelect`. Size: a few lines of js and css; no lazy part needed.

Ring is drawn with an inset outline on the part, so the card's `overflow: hidden` never clips it. The button covers the card (at least the card's own size; media tiles are above 44px).
