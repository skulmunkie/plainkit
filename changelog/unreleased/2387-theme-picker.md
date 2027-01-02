---
type: added
issue: 2387
---
The app shells offer a theme choice, Original or Glass, in the settings menu, with no code in the app. The choice is remembered and the stylesheet loads only when Glass is picked. Turn it off with `theme: { picker: false }` (mountApp), `no-theme-picker` (pk-app-frame) or `ThemePicker="false"` (PkApp). The light and dark item now reads "Light mode" / "Dark mode", and "Toggle light or dark" in pk-app-frame.
