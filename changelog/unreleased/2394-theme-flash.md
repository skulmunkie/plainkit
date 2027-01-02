---
type: fixed
issue: 2394
---
An app with a saved Glass theme no longer shows the Original look for a moment while it loads: the stylesheet is asked for before the first paint and the shell appears once it is in (after one second at the latest).
