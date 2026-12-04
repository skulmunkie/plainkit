---
type: added
issue: 1997
---
The layout builder's HTML tab has a Download action that saves the page as static files: `page.html` (markup with `data-pk-id` handles, no `style` or `on*` attribute, no inline script), `page.css` (the per-node token and hook rules) and, only when the page has bindings, `page.bindings.json` with a `pk-bindings.js` script reference. A saved page reloads from its files into an equal document.
