// The bottom navigation bar of pk-app-shell (#2252): a floating glass pill drawn from the side nav's rows below 1024px. Shots: the phone at rest (four links and More, the current page marked),
// the page scrolled with the glass over coloured rows, More open (the menu opens upward and stays inside the screen), the bar at the end of the page (the last card clear of it), the icon-only mode,
// and a tablet (a centred capsule, not an edge-to-edge strip). The page is plain markup, like a consumer's.
// Orders carries a badge, Reports is a branch (its children open from the bar as a menu), the rest are plain rows.
const ROWS = ['Home', 'Orders', 'Reports', 'People and teams across all regions', 'Billing', 'Settings'].map((n, i) => `<pk-nav-item${i === 2 ? '' : ` href="#${n.toLowerCase()}"`}${i === 1 ? ' current' : ''}><pk-icon slot="icon" name="${['home', 'receipt', 'chart', 'user', 'document', 'settings'][i]}"></pk-icon>${n}${i === 1 ? '<span slot="badge">12</span>' : ''}${i === 2 ? '<pk-nav-item slot="children" href="#sales">Sales</pk-nav-item><pk-nav-item slot="children" href="#costs">Costs</pk-nav-item>' : ''}</pk-nav-item>`).join('');
const CARDS = Array.from({ length: 14 }, (_, i) => `<pk-card heading="Order ${100 + i}" class="row${i % 3}"><p>Row ${i + 1} of the list, long enough to show the bar floating over it.</p></pk-card>`).join('');

export default {
    name: 'app-shell-bottom-nav',
    issue: [2252],
    elements: ['app-shell'],
    viewports: ['phone'],
    html: `<pk-app-shell bottom-nav="labels" style-note=""><pk-side-nav slot="nav" label="Main"><a slot="brand" href="#">Acme</a>${ROWS}</pk-side-nav><pk-button slot="header" data-nav-toggle variant="ghost" size="mini" icon label="Toggle the menu"><pk-icon name="menu"></pk-icon></pk-button><pk-stack>${CARDS}</pk-stack><input id="note" type="text" aria-label="Note"><span slot="footer">Acme Inc.</span></pk-app-shell>`.replace(' style-note=""', ''),
    steps: [
        { wait: 'settle' }, { shot: 'resting' },
        { scroll: 'pk-app-shell >>> [part=body]', to: 300 }, { wait: 150 }, { shot: 'floating' },
        { click: 'pk-app-shell >>> [part=bottom-nav] pk-dropdown:last-of-type [slot=trigger]' }, { wait: 300 }, { shot: 'more' }, { key: 'Escape' }, { wait: 200 },
        { click: 'pk-app-shell >>> [part=bottom-nav] pk-dropdown:nth-of-type(1) [slot=trigger]' }, { wait: 300 }, { shot: 'children' }, { key: 'Escape' }, { wait: 200 },
        { scroll: 'pk-app-shell >>> [part=body]', to: 99999 }, { wait: 150 }, { shot: 'end' },
        { focus: '#note' }, { wait: 200 }, { shot: 'typing' }, { key: 'Tab' }, { wait: 150 },
        { set: 'pk-app-shell', attr: 'bottom-nav', value: 'icons' }, { wait: 250 }, { shot: 'icons' },
        { set: 'pk-app-shell', attr: 'bottom-nav', value: 'labels' }, { set: 'pk-app-shell', attr: 'bottom-nav-overflow', value: 'scroll' }, { wait: 300 }, { shot: 'scroll' }, { focus: 'pk-app-shell >>> [data-track] > a:last-child' }, { wait: 250 }, { shot: 'scrolled' }, { set: 'pk-app-shell', attr: 'bottom-nav-overflow', value: 'more' }, { wait: 300 },
        { device: { width: 820, height: 1180, touch: true } }, { set: 'pk-app-shell', attr: 'bottom-nav', value: 'labels' }, { wait: 300 }, { scroll: 'pk-app-shell >>> [part=body]', to: 0 }, { wait: 150 }, { shot: 'tablet' },
    ],
    expect(t) {
        const BAR = 'pk-app-shell >>> [part=bottom-nav]';
        if (t.shot === 'typing') { t.hidden(BAR, 'the bar while a field has focus'); return; }
        t.visible(BAR); t.inViewport(BAR); t.atLeast(`${BAR} a`, 'height', 44);
        if (t.shot === 'tablet') { t.ok(t.rect(BAR).width <= 520, 'a capsule, not an edge-to-edge strip'); t.centredIn(BAR, 'pk-app-shell >>> [part=body]', 12); }
        if (t.shot === 'end') t.noOverlap('pk-app-shell pk-stack > pk-card:last-child', BAR);
        if (t.shot === 'children') t.inViewport('pk-app-shell >>> [part=bottom-nav] pk-dropdown:nth-of-type(1) >>> [part=menu]');
        if (t.shot === 'more') t.inViewport('pk-app-shell >>> [part=bottom-nav] pk-dropdown:last-of-type >>> [part=menu]');
    },
};
