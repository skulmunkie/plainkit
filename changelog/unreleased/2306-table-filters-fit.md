---
type: added
issue: 2306
---
`pk-table-filters` gains `fit`: with `placement="start"` or `"end"` the flyout is as tall as its fields need, still capped at `--pk-table-filters-max` with the body scrolling past that, so a header that uses the filters outside a table has no empty space above Clear filters. Filling the area under a table toolbar stays the default. Blazor: `PkTableFilters.Fit`.
