// pk-input's password reveal and copy button (#2340): loaded when a field has reveal or copyable.
export function reveal(el, on) {
    el.$rev = on;
    const b = el.part('reveal'); b.ariaPressed = '' + on; b.ariaLabel = on ? 'Hide password' : 'Show password';
    clearTimeout(el.$hide);
    if (on && el.autohide > 0) el.$hide = setTimeout(() => reveal(el, false), el.autohide * 1000);
    el.requestUpdate();
}
export async function copy(el, copyValue) {
    if (!el.value) return;
    if (!(await copyValue(el.value))) return el.log.warn('copy failed');
    const b = el.part('copy'); b.ariaLabel = 'Copied';
    clearTimeout(el.$copyT); el.$copyT = setTimeout(() => b.ariaLabel = 'Copy', 1600);
}
