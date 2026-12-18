---
type: changed
issue: 2194
---
`pk-table`: skip off-screen row layout and paint via `content-visibility: auto; contain-intrinsic-size: auto 2.75rem;` (restored to `visible` for `@media print`), and trim non-shell `modulepreload`s from `core/app.html`.
