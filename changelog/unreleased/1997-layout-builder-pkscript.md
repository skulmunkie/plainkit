---
type: added
issue: 1997
---
The layout builder has a `script` command in its Commands tab that shows a Script box to run a `.pkscript` test over the interactive preview: `click <name>`, `expect <name> <prop|text|attr x> <is|contains|not> <value>`, `wait <ms>` and `wait until expect ...`, one step per line. A passing run prints one line per step and a summary; a failing `expect` prints the expected and the actual value and stops. Targets are page node names only (no selectors, no scripts, no navigation or network), a script has at most 50 steps and runs at most 30 seconds, and running it leaves the page unchanged.
