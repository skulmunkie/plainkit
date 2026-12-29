---
type: added
issue: 2239
---
`pk-tabs` takes `orientation="vertical"` (and `PkTabs` `Orientation`): the tabs stack in a column on the inline-start side with the panel beside it, as in a settings dialog. The tablist reports `aria-orientation="vertical"`, ArrowDown and ArrowUp move between tabs (Home and End as before), and on a phone the list stacks above the panel at full width.
