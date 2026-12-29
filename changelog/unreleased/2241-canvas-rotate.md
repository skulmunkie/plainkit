---
type: added
issue: 2241
---
`pk-canvas` items can declare `data-r`, a rotation in degrees about their centre: the selection frame and the eight resize handles follow it, and a round rotate handle above the selected item turns it (Shift snaps to 15 degrees; the keys `[` and `]` turn by 15 degrees, `{` and `}` by one) and fires the cancelable `pk-canvas-rotate` event `{ id, r, done }` for the page to write back; `PkCanvas` has `OnRotate`. A rotated item resizes in its own axes, keeping its angle and the opposite side where it is.
