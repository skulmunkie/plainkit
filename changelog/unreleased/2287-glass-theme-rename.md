---
type: breaking
issue: 2287
---
The optional theme file `themes/atomm.css` (0.45.0) is renamed `themes/glass.css`, and its page-root class `atomm-canvas` is now `glass-canvas` (the private dot token `--atomm-dot` is `--glass-dot`). There is no alias for the old name: update the `<link>` and the class. Nothing else changes.
