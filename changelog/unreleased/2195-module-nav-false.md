---
type: added
issue: 2195
---
A module entry in the `mountApp` config can say `nav: false` (the module never has a side nav): the first paint already gives the page the rail's column, so a landing route without a nav has no layout shift. Without the hint, behaviour is unchanged.
