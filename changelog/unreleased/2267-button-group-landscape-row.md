---
type: added
issue: 2267
---
`pk-button-group` with `orientation="vertical"` shows its one scrolling tool row on a phone held sideways too (a coarse pointer on a short screen, for example 844x390), and `phone="column"` keeps the vertical strip on phones and in landscape. Only this element changes; applying width layouts in landscape in general stays a separate decision.
