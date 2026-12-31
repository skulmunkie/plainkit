---
type: added
issue: 2253
---
`pk-tray` `launcher-variant="peek"` grows three behaviours: `open-on-focus` opens the collapsed sheet when a text field in the `peek` slot takes focus (the focus stays on the field); the strip and the sheet ride above the on-screen keyboard when it shrinks the visual viewport; and inside a `pk-app-shell` with the bottom bar they stack above it (the shell publishes `--pk-app-shell-bottom-nav-reserved`). Blazor: `PkTray` gets `OpenOnFocus`.
