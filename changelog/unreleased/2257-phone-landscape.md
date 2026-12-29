---
type: changed
issue: 2257
---
Touch-target sizing (the 44px minimums of buttons, inputs, tabs, menu items, table controls and the rest) now also applies on a coarse pointer with a short screen, such as a phone held sideways (844 x 390); the width layout (menu-bar folding, drawers, collapse="phone") is unchanged. A new named media condition, `(--touch-short)`, stands for it in element CSS.
