---
type: added
issue: 1997
---
The layout builder has a Commands tab in its bottom panel: a command line over the page with `select`, `insert <tag> [into <name|id>]`, `remove`, `move`, `set`, `bind`, `style`, `export html|css|bindings`, `undo`, `redo`, `problems` and `help`. Every command runs through the same model operations as the panels, so placement rules, validation and undo apply; a refused or unknown command prints an error line. Up and Down recall history, Tab completes from the element API and the page's names, and output is plain text. The exported bundle also writes `pk-load.js` for a page with `pk-*` elements and no bindings, so a standalone exported page is upgraded and styled.
