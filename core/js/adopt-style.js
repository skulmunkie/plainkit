// Adopt a constructable stylesheet into an element's shadow root, once per root and key (#2338). The lazy parts of an element (js/bottom-nav.js; the tray, table and input parts follow)
// keep their rules in a string of their own, so a page that never draws the part does not carry them; the sheet is built once per key and shared by every host. CSP-safe: no <style>, no style attribute.
const sheets = new Map();

/** Adopt `css` into `host.shadowRoot` under `key` (idempotent). Call it before the part is first shown, so nothing paints unstyled. */
export function adoptStyle(host, key, css) {
    const used = (host.$as ??= new Set());
    if (used.has(key)) return;
    used.add(key);
    if (!sheets.has(key)) { const s = new CSSStyleSheet(); s.replaceSync(css); sheets.set(key, s); }
    host.shadowRoot.adoptedStyleSheets = [...host.shadowRoot.adoptedStyleSheets, sheets.get(key)];
}
