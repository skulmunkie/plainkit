---
type: added
issue: 1997
---
The layout builder has a Styles section in Properties: for the selected element one pick list per style hook it declares (the --pk-<element>-<part> properties) offering the global tokens, an add-a-token-override list and a custom property row. Styles are tokens only: a raw value such as 10px is refused and the reason shows under the rows. Each edit is one undo step, and the canvas shows the result through an adopted stylesheet, so no element gets a style attribute and the page works under a strict CSP.
