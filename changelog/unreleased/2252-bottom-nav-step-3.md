---
type: added
issue: 2252
---
`mountApp` takes `bottomNav` (`off` by default, `labels` or `icons`) and `bottomNavOverflow` (`more` or `scroll`) in its config and sets them on the app shell, so an app turns on the floating bottom navigation bar (below 1024px) in one line; a module cannot change them. Blazor's `PkAppShell` gets `BottomNav` and `BottomNavOverflow` parameters. The build-an-app guide and the SDK skill describe the bar; it stays off by default until a later release.
