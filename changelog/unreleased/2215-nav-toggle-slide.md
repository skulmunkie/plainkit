---
type: changed
issue: 2215
---
Switching between a module with a side nav and one without slides the content column to its new place in 150 ms (a transform, so nothing shifts and no scrollbar appears) instead of jumping by the nav width; nothing moves on a phone or tablet, under reduced motion or on the first draw. `pk-app-shell` also clips its own overflow.
