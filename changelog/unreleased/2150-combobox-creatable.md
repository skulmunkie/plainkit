---
type: added
issue: 2150
---
`pk-combobox` has a `creatable` mode (`create-label`, `busy`): when the typed text matches no option exactly, a last "Add “text”" row is listed, reachable with the arrows and Enter and announced as an action. Choosing it raises `pk-combo-create` with the query and leaves `value` alone, so the host creates the item, adds the option and sets the value. Blazor: `Creatable`, `CreateLabel`, `Busy` and `OnCreate` (`PkComboCreateEventArgs`) on `PkCombobox`.
