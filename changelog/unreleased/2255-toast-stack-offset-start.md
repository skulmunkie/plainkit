---
type: added
issue: 2255
---
`pk-toast-stack` has a `--pk-toast-stack-offset-block-start` hook that drops a top stack below a persistent header, so it no longer covers the header buttons; for a `pk-app-shell` header set it to `var(--app-header-h)`. Default 0, nothing moves unless it is set.
