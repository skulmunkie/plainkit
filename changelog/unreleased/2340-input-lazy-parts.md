---
type: changed
issue: 2340
---
`pk-input` is smaller: the money format and the password reveal and copy code load only when a field uses them. `parseMoney`, `formatMoney` and `moneyProblem` are now exported by `js/input-money.js`, no longer by the built `elements/input.js`.
