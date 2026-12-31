---
type: added
issue: 2253
---
`pk-tray` `launcher-variant="peek"`: swipe the strip up to expand the sheet and down to collapse it (`pk-open` / `pk-close` with reason `swipe`); a tap, Enter and Space on the handle work as before. The swipe is a small lazy part loaded only by a peek tray, so other trays and the base runtime do not grow.
