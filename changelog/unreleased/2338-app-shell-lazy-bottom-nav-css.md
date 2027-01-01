---
type: changed
issue: 2338
---
`pk-app-shell` loads the bottom navigation bar styles only when the bar is first shown, so apps without a bottom bar download about 700 bytes less.
