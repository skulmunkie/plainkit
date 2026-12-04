---
type: added
issue: 1997
---
The layout builder has a Bindings section in Properties: a name for the selected element and rows "When [event] -> [action] [target] [property] [value]" (set, call, emit, toast, open, close, navigate, run), with the events, properties and targets offered from the element API and the page's names. Each edit is one undo step, and a binding the model refuses shows its reason under the rows. A Preview toggle above the canvas runs the bindings on the real elements (a button can collapse a side nav); design mode stays inert, and leaving Preview restores the page.
