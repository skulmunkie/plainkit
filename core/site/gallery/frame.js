// Sample frames: every live sample renders inside an iframe so the SDK's media queries answer to the FRAME's width, which is
// what makes the desktop / phone switch real (a 375px frame really is a phone). srcdoc frames are same-origin, so the gallery
// can reach into them to set the theme and text size.
// Framework-free; ES module.

import { PAGE_CSS, GLASS_CSS } from './paths.js';
import { SCRIPT_NAME, DESTROY_EVENT } from './pattern-mount.js';
import { applyDynamic } from '../../js/dynamic.js';
import { on, h } from '../../js/mount-support.js';

export const GALLERY_BASE = new URL('./', import.meta.url).href;
export const PHONE_WIDTH = 375;

// The document a sample renders in: plainkit.css, the sample's markup, and every behaviour module initialised.
// script: a boot module (boots/<name>.js). pattern: a pattern's own script (<id>/<id>.js), mounted on the markup so the sample behaves like
// the real thing (frame-boot.js); a name of any other shape is left out.
export function sampleDoc(html, { theme = 'dark', scale = 1, script = '', pattern = '' } = {}) {
    return `<!doctype html><html lang="en" data-theme="${theme}" data-scale="${scale}"${script ? ` data-boot="${script}"` : ''}${SCRIPT_NAME.test(pattern) ? ` data-pattern="${pattern}"` : ''}><head><meta charset="utf-8">`
        + `<meta name="viewport" content="width=device-width, initial-scale=1"><base href="${GALLERY_BASE}">`
        + `${PAGE_CSS.map(h => `<link rel="stylesheet" href="${h}">`).join('')}<link rel="stylesheet" href="frame.css"></head><body class="glass-canvas">${html}`
        + `<script type="module" src="frame-boot.js"></script></body></html>`;
}

// The Glass theme (light and dark) on one document, the gallery's own or a sample's: its stylesheet and with it the dot grid on every .glass-canvas (the class does nothing without the stylesheet).
export function paintGlass(doc, on) {
    const link = doc.head.querySelector('link[data-gx-glass]');
    if (on && !link) doc.head.append(h(doc, 'link', { rel: 'stylesheet', href: new URL(GLASS_CSS, import.meta.url).href, 'data-gx-glass': true }));
    if (!on) link?.remove();
}

export function applyToFrame(frame, { theme, scale, width, glass }) {
    const doc = frame.contentDocument;
    if (doc?.documentElement) {
        if (theme) doc.documentElement.setAttribute('data-theme', theme);
        if (glass !== undefined && doc.body) paintGlass(doc, glass);
        if (scale) {
            doc.documentElement.dataset.dyn = `font-size:${(14 * scale).toFixed(2)}px`;
            applyDynamic(doc.documentElement);
        }
    }
    if (width !== undefined) {
        frame.dataset.dyn = `width:${width === 'phone' ? `${PHONE_WIDTH}px` : '100%'}`;
        applyDynamic(frame);
    }
    fit(frame);
}

// A full-page frame: the page inside scrolls itself, so the frame is never resized to its content; only its width (desktop is the whole
// stage, phone a centred 375px device) and the theme and text size inside change.
export function applyToPage(frame, { theme, scale, width, glass }) {
    const doc = frame.contentDocument;
    if (doc?.documentElement) {
        if (theme) doc.documentElement.setAttribute('data-theme', theme);
        if (glass !== undefined && doc.body) paintGlass(doc, glass);
        if (scale !== undefined) {
            doc.documentElement.dataset.dyn = `font-size:${scale === 1 ? '' : `${(14 * scale).toFixed(2)}px`}`;
            applyDynamic(doc.documentElement);
        }
    }
    if (width !== undefined) {
        frame.dataset.dyn = `width:${width === 'phone' ? `${PHONE_WIDTH}px` : '100%'}`;
        applyDynamic(frame);
        frame.toggleAttribute('data-phone', width === 'phone');
    }
}

// Make the frame as tall as its content (or its fixed height when the sample asks for one).
export function fit(frame) {
    const fixed = Number(frame.dataset.height);
    if (fixed) {
        frame.dataset.dyn = `height:${fixed}px`;
        applyDynamic(frame);
        return;
    }
    const doc = frame.contentDocument;
    if (!doc?.documentElement) return;
    frame.dataset.dyn = 'height:0px';
    applyDynamic(frame);
    // The frame has a border: with border-box sizing the content height alone leaves the frame two pixels short, and a scrollbar appears.
    const edge = getComputedStyle(frame).boxSizing === 'border-box' ? frame.offsetHeight - frame.clientHeight : 0;
    frame.dataset.dyn = `height:${Math.max(doc.documentElement.scrollHeight, 40) + edge}px`;
    applyDynamic(frame);
}

// Ends the sample's script (if it runs) before the gallery drops the frame, so nothing it added outlives the view.
export function destroyFrame(frame) {
    const win = frame.contentWindow;
    if (win) win.dispatchEvent(new win.Event(DESTROY_EVENT));
}

export function makeFrame(sample, state, control = '', doc = globalThis.document) {
    const frame = h(doc, 'iframe', { class: 'gx-frame' });
    frame.title = sample.title ?? control;
    if (control) frame.dataset.control = control;
    if (sample.height) frame.dataset.height = String(sample.height);
    frame.srcdoc = sampleDoc(sample.html, { theme: state.theme, scale: state.scale, script: sample.script, pattern: sample.pattern });
    on(frame, 'load', () => {
        applyToFrame(frame, state);
        const doc = frame.contentDocument;
        if (doc?.body && 'ResizeObserver' in window) new ResizeObserver(() => fit(frame)).observe(doc.body);
    });
    frame.dataset.dyn = `width:${state.width === 'phone' ? `${PHONE_WIDTH}px` : '100%'}`;
    applyDynamic(frame);
    return frame;
}
