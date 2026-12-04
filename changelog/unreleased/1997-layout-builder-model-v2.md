---
type: added
issue: 1997
---
The layout builder's page model reads and writes version 2: a node can carry a `name`, an `on` map (event to a list of actions) and a `style` map of tokens and element hooks. Version 1 pages still read and are written back unchanged until a node uses one of them. The new `js/bindings.js` runner performs the actions from a closed list (set, call, emit, toast, open, close, navigate, run) inside a root element, never evaluates text, and the validator refuses an unknown verb, event, property or target, an unsafe address, more than 32 actions on an event and raw style values. There is no editor for them yet.
