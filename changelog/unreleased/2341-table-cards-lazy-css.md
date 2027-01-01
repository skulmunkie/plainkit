---
type: changed
issue: 2341
---
`pk-table` loads the cards layout styles only when `cards` is set, so tables without cards download about 500 bytes less.
