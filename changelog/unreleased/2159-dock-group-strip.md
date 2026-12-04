---
type: added
issue: 2159
---
A `pk-dock` tab group with many panels hides the tabs that do not fit behind a "..." menu and keeps the shown tab visible, as `pk-tabs overflow="menu"` does (the phone strip still slides). A panel can carry its own header buttons through `slot="<panel id>:actions"`, drawn next to a built-in Maximize button; `maximizePanel(id)` and `restorePanel()` (Blazor: `MaximizePanelAsync`, `RestorePanelAsync`) make a group fill the dock region and give it back. `pk-tabs overflow="menu"` now also leaves room for `slot="trailing"` content.
