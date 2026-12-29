---
type: notes
issue: 2237
---
The `plainkit.icons` package no longer has a total size ceiling. Instead every icon must be unique (name and geometry) and each icon source file must be at most 1024 bytes, checked by the icons test.
