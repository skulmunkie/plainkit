// The part of the theme picker (js/looks.js) that cannot wait for the first paint (#2394): put the chosen theme's stylesheet in, or take it out.
// mountApp calls it with the saved choice before it draws, so a saved Glass never shows Original first. `wait` is kept unseen until the sheet is in (1 s at most).
export const LOOK_SPEC = { defaults: { name: 'original' }, schema: { name: { enum: ['original', 'glass'] } }, persist: ['name'] };
const GLASS = new URL('../tokens/themes/glass.css', import.meta.url).href;

export function applyLook(doc, name, wait) {
    const root = doc.documentElement;
    let link = doc.head.querySelector('link[data-pk-look]');
    if (name !== 'glass') { link?.remove(); root.removeAttribute('data-look'); return; }
    root.setAttribute('data-look', name);
    if (link) return;
    link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = GLASS;
    link.setAttribute('data-pk-look', name);
    if (wait) {
        const timer = setTimeout(() => show(), 1000), show = () => { clearTimeout(timer); wait.removeAttribute('data-pk-wait'); };
        wait.setAttribute('data-pk-wait', '');
        link.onload = link.onerror = show;
    }
    doc.head.append(link);
}
