---
type: changed
issue: 2332
---
The generated per-element gallery data chunks are written as compact JSON, so the optional packages (plainkit.markdown, plainkit.dock, plainkit.canvas) are several KB smaller unpacked; the gallery reads them the same.
