import { loadElements } from '../../js/loader.js';
import { matchesHotkey } from '../../js/hotkey.js';
import { initInvokers } from '../../js/invokers.js';
let swipePart = null; // js/tray-swipe.js (the strip's swipe and its rules) once the first peek tray has loaded it

// Tray logic. Pure, so it can be tested without a DOM.
export const SIZES = ['small', 'medium', 'large'];
export const EDGES = ['bottom', 'top', 'start', 'end'];

// The size a value asks for, or null when it is not one of the three.
export const sizeOf = v => (SIZES.includes(v) ? v : null);

// The hover text of the launcher: its name, and the chord that toggles the tray when there is one.
export const launcherTitle = (label, hotkey) => (hotkey ? `${label} (${hotkey})` : label);

// How far the on-screen keyboard covers the bottom of the layout viewport: what the visual viewport lost at the bottom. 0 when there is none.
export const keyboardInset = (layoutHeight, vv) => (vv ? Math.max(0, Math.round(layoutHeight - vv.height - vv.offsetTop)) : 0);

// Focus on a text field is what raises the keyboard; a button or a checkbox in the strip does not ask to open the sheet.
export const FIELD = 'textarea, select, [contenteditable]:not([contenteditable="false"]), input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="reset"], [type="range"], [type="color"], [type="file"])';

// pk-tray: a non-modal tool panel pinned to a viewport edge, opened by a floating launcher or a chord. No backdrop, no focus trap, no inert page.
export default Base => class extends Base {
    connected() {
        initInvokers(this.ownerDocument); // data-open / data-toggle work on a page that never calls initPlainkit (once per document)
        if (!this.$w) {
            this.$w = true;
            const panel = this.part('panel');
            this.shadowRoot.addEventListener('click', e => { if (e.composedPath().includes(this.part('launcher'))) { this.ask(!this.open, 'launcher'); this.requestUpdate(); } }); // on the root, so it runs after the button flipped its own pressed (a real click runs a microtask checkpoint between listeners on one target, which put pressed back before the flip); a vetoed close puts it back (1924)
            this.shadowRoot.addEventListener('click', e => { if (e.composedPath().includes(this.part('handle'))) { this.ask(!this.open, 'handle'); this.requestUpdate(); } }); // on the root like the launcher: after the button flipped its own pressed
            this.part('handle').controls = [this.part('body')]; // the strip's disclosure button (launcher-variant="peek") names the body it expands: aria-controls
            // open-on-focus: a text field in the peek slot taking focus opens the collapsed sheet; the focus stays where it is.
            this.addEventListener('focusin', e => { const f = e.composedPath()[0]; if (this.openOnFocus && this.peeks && !this.open && f.matches?.(FIELD) && f.closest('[slot="peek"]')) this.ask(true, 'focus'); });
            this.part('close').addEventListener('click', () => this.ask(false, 'close'));
            panel.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented) this.ask(false, 'escape'); });
            // The size choice and the launcher are this element's own buttons: their pk-toggle is not news to the page.
            this.shadowRoot.addEventListener('pk-toggle', e => {
                e.stopPropagation();
                const size = this.part('sizes').contains(e.target) ? sizeOf(e.target.getAttribute('value')) : null;
                if (size && size !== this.size) { this.size = size; this.emit('pk-size-change', { size }, { cancelable: false }); }
            });
        }
        this.$k ??= e => { if (!e.repeat && matchesHotkey(e, this.hotkey)) { e.preventDefault(); this.ask(!this.open, 'hotkey'); } };
        this.ownerDocument.addEventListener('keydown', this.$k);
        this.$vw ??= () => this.syncViewport(); // the on-screen keyboard shrinks the visual viewport, not the layout one: the sheet rides above it
        this.$vv = this.ownerDocument.defaultView.visualViewport; this.$vv?.addEventListener('resize', this.$vw); this.$vv?.addEventListener('scroll', this.$vw);
        for (let a = this.parentElement; a; a = a.parentElement) {
            if (getComputedStyle(a).transform !== 'none') { this.warnOnce('transform', 'sits inside an element with a transform, which makes position: fixed relative to that element: place it as a direct child of body or of a container without one', { ancestor: a.localName }); break; }
        }
        loadElements(this.shadowRoot);
    }
    disconnected() { this.ownerDocument.removeEventListener('keydown', this.$k); this.$vv?.removeEventListener('resize', this.$vw); this.$vv?.removeEventListener('scroll', this.$vw); this.$vv = null; }
    syncViewport() { this.part('panel').style.setProperty('--tray-kb', (this.peeks ? keyboardInset(this.ownerDocument.documentElement.clientHeight, this.ownerDocument.defaultView.visualViewport) : 0) + 'px'); }
    // A change the user asked for (launcher, Close, Escape, the chord): a close can be vetoed; focus follows as the contract says.
    ask(open, reason) {
        if (open === this.open) return;
        if (!open && !this.emit('pk-close', { reason })) return;
        const inside = this.contains(this.ownerDocument.activeElement); // the document's active element is this host when focus is in its shadow tree
        this.open = open;
        if (open) {
            this.emit('pk-open', { reason }, { cancelable: false });
            if (reason === 'launcher' && !this.peeks) this.part('header').querySelector('pk-button:not([hidden])')?.focus();
        } else if (inside || reason !== 'hotkey') this.part(this.peeks ? 'handle' : 'launcher').focus();
    }
    // The peek strip replaces the launcher on the bottom edge only; another edge keeps the plain tray.
    get peeks() { return this.launcherVariant === 'peek' && this.edge === 'bottom'; }
    show() { this.open = true; }
    hide() { this.open = false; }
    toggle() { this.open = !this.open; }
    // The page's own openers (data-open / data-toggle naming this tray, a header or footer button when launcher-variant is none) report the state like the launcher does:
    // aria-expanded, aria-controls (when the tray has an id) and the hotkey in the title, unless the author set a title (#1941). Read when the tray updates.
    syncControls() {
        const title = launcherTitle(this.launcherLabel, this.hotkey), was = this.$title;
        this.$title = title;
        for (const c of this.ownerDocument.querySelectorAll('[data-open], [data-toggle]')) {
            const sel = c.getAttribute('data-toggle') || c.getAttribute('data-open');
            let hit = false;
            try { hit = this.matches(sel); } catch (error) { this.log.debug('an opener selector is not valid', { sel, error }); }
            if (!hit) continue;
            c.setAttribute('aria-expanded', String(!!this.open));
            if (this.id) c.setAttribute('aria-controls', this.id);
            if (this.hotkey) { c.setAttribute('aria-keyshortcuts', this.hotkey); if (!c.hasAttribute('title') || c.getAttribute('title') === was) c.setAttribute('title', title); }
        }
    }
    updated() {
        for (const b of this.part('sizes').children) b.pressed = b.getAttribute('value') === this.size;
        const launcher = this.part('launcher');
        launcher.pressed = this.open;
        const icon = this.launcherVariant === 'icon'; launcher.toggleAttribute('icon', icon); if (icon) launcher.setAttribute('label', this.launcherLabel); else launcher.removeAttribute('label'); // an icon launcher is named by launcher-label
        if (this.hotkey) { launcher.setAttribute('title', launcherTitle(this.launcherLabel, this.hotkey)); launcher.setAttribute('aria-keyshortcuts', this.hotkey); }
        else { launcher.removeAttribute('title'); launcher.removeAttribute('aria-keyshortcuts'); }
        const peek = this.peeks;
        this.part('peek').hidden = !peek;
        this.part('body').inert = peek && !this.open; // a collapsed sheet keeps its controls out of the tab order and the reading order
        this.part('handle').pressed = this.open;
        this.syncViewport();
        if (peek) { if (swipePart) swipePart.swipe(this, this.part('peek')); else this.$sw ??= import('../../js/tray-swipe.js').then(m => { swipePart = m; m.swipe(this, this.part('peek')); }, error => this.log.error('the swipe part did not load', { error })); } // lazy: only a peek tray pays for it; once loaded, the next tray adopts its strip rules in the same update
        if (this.launcherVariant === 'peek' && !peek) this.warnOnce('peekEdge', 'launcher-variant="peek" needs edge="bottom": it is ignored on another edge', { edge: this.edge });
        this.syncControls();
        if (!this.label) this.warnOnce('label', 'has no label: the panel has no accessible name');
        if (!this.launcherLabel) this.warnOnce('launcherLabel', 'has no launcher-label: the launcher button has no name');
    }
};
