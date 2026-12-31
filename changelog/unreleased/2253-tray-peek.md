---
type: added
issue: 2253
---
`pk-tray` gains `launcher-variant="peek"`: on the bottom edge the closed tray stays a strip with a grab handle button and a `peek` slot (a title, the main action), and a tap, Enter or Space on the handle expands it over the page. Non-modal: no backdrop, no focus trap, and the collapsed body is inert. Blazor: `LauncherVariant` takes `Peek` and `PkTray` has a `PeekContent` slot.
