---
type: added
issue: 1997
---
The layout builder's HTML tab shows `page.html`, and its Download action saves the page as static files: `page.html` (markup with `data-pk-id` handles, no `style` or `on*` attribute, no inline script), `page.css` (the per-node token and hook rules) and, only when the page has bindings, `page.bindings.json` and `pk-bindings.js` (a static module that runs the bindings with the SDK's own runner; place the files in the SDK dist folder). A saved page reloads from its files into an equal document.
