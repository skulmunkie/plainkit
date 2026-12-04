// The page the layout builder styles browser case opens in an iframe: the builder mounted under the site's CSP (script-src and style-src 'self', set by a meta policy), recording every
// securitypolicyviolation on window.__violations. The case reads window.__b (the builder) and window.__ready.
window.__violations = [];
document.addEventListener('securitypolicyviolation', e => window.__violations.push(e.violatedDirective + ' ' + (e.blockedURI || e.sample || '')));
try {
    const { mountLayoutBuilder } = await import('../../modules/layout-builder/layout-builder.js');
    window.__b = await mountLayoutBuilder(document.getElementById('host'), { html: '<pk-card heading="Open">Waiting</pk-card>' });
    window.__ready = true;
} catch (error) {
    window.__error = String((error && error.stack) || error);
}
