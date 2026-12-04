// The Foundations "Icons" page (#111): browse and search every sprite icon by name and by tag, pick one to copy its name and its markup and to see it at the four pk-icon sizes
// in both themes, and a dense 16px view to judge legibility. Built from pk-* elements and DOM APIs only. The search is the gallery's ?q, the picked icon is ?icon (a link, so a deep link works).
export const ICON_SIZES = ['sm', 'md', 'lg', 'xl'];

// Which icons a search keeps: a name that contains the (lower-cased) text or a tag that starts with it. Returns [{ name, via }], via = the tag that matched when the name did not.
export function matchIcons(names, tags, text) {
    const f = text.trim().toLowerCase();
    return names.flatMap(name => {
        if (!f || name.includes(f)) return [{ name, via: '' }];
        const hit = (tags[name] ?? []).find(t => t.startsWith(f));
        return hit ? [{ name, via: hit }] : [];
    });
}

// ctx: the gallery's ctx (B(), query()); b: blocks(doc); data: { names, tags } read from the sprite and icons.json.
export function iconsView(ctx, b, data) {
    const { el, code, frag, heading, section, codeBlock } = b;
    const q = ctx.query(), f = (q.q ?? '').trim().toLowerCase();
    const base = `${ctx.B()}/foundations/icons`;
    const list = matchIcons(data.names, data.tags, f);
    const picked = data.names.includes(q.icon) ? q.icon : '';
    const href = name => `${base}?${new URLSearchParams({ ...(f ? { q: f } : {}), icon: name })}`;
    const themed = (theme, body) => el('div', { 'data-theme': theme, 'data-gx': 'swatch-cell' }, body);
    const sizes = name => el('pk-grid', { min: '16rem', gap: 'sm' }, ['light', 'dark'].map(theme => themed(theme, el('pk-cluster', { gap: 'md', align: 'center' },
        el('pk-text', { tone: 'muted' }, theme), ICON_SIZES.map(size => el('pk-stack', { align: 'center', gap: 'xs' }, el('pk-icon', { name, size }), el('pk-text', { size: 'sm' }, size)))))));
    const detail = name => section(`Selected: ${name}`,
        el('pk-text', { tone: 'muted' }, 'Tags: ', (data.tags[name] ?? []).join(', ') || 'none'),
        el('div', { 'data-gx': 'icon-copy' }, codeBlock(name, 'Name')),
        el('div', { 'data-gx': 'icon-copy' }, codeBlock(`<pk-icon name="${name}"></pk-icon>`, 'Markup')),
        sizes(name));
    const tile = ({ name, via }) => el('a', { href: href(name), class: 'gx-icon-tile', 'data-gx': 'icon-tile', 'data-icon': name, ...(name === picked ? { 'aria-current': 'true' } : {}) },
        el('pk-icon', { name, size: 'lg' }), code(name), via ? el('pk-text', { size: 'sm' }, via) : null);
    const form = el('pk-form', {}, el('form', { 'data-find': base }, el('pk-field', { label: 'Search by name or tag' }, el('pk-input', { type: 'search', name: 'q', value: f, placeholder: 'e.g. trash, delete, arrow' }))));
    const dense = theme => themed(theme, el('pk-cluster', { gap: 'sm' }, list.map(({ name }) => el('pk-icon', { name, size: 'sm', label: name }))));
    return frag(heading('Icons', `The sprite sdk/icons.svg: ${data.names.length} icons, ${list.length} shown. Pick one to copy it. Icon-only controls must carry an aria-label.`),
        picked ? detail(picked) : null,
        section('Find an icon', form,
            list.length ? el('pk-grid', { min: '7rem', gap: 'sm' }, list.map(tile)) : el('pk-empty-state', { tone: 'compact', heading: 'No icon matches.', description: 'Try a shorter word, or a synonym such as delete or add.' })),
        list.length ? section('Legibility at 16px', el('pk-text', { tone: 'muted' }, 'Every icon shown above at size sm, on both surfaces.'), el('pk-grid', { min: '16rem', gap: 'sm' }, dense('light'), dense('dark'))) : null);
}
