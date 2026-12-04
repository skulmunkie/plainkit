// Browser cases for the Gallery's icon browser (#111): the search narrows by name and by tag, a picked icon shows its copyable name and markup at the four sizes. Same contract as cases.js: [name, async (t) => void].
import { until as poll } from './wait.js';
const until = (fn, what, tries = 120) => poll(fn, what, { every: 50, tries });

async function open(t, hash) {
    const host = t.stage(''), f = document.createElement('iframe');
    f.title = 'Gallery page'; f.style.cssText = 'width:1280px;height:900px;border:0';
    const loaded = new Promise(r => f.addEventListener('load', r, { once: true }));
    f.src = new URL(`../../site/gallery/embed.html${hash}`, import.meta.url).href; host.append(f); await loaded;
    const doc = f.contentDocument, win = f.contentWindow;
    await until(() => doc.querySelector('#gx-view [data-gx~="icon-tile"]'), 'the icon tiles');
    const tiles = () => [...doc.querySelectorAll('#gx-view [data-gx~="icon-tile"]')].map(a => a.dataset.icon);
    return { doc, win, tiles };
}

export const iconCases = [
    ['icons: searching narrows the icon grid by name and by tag, and a miss says so', async t => {
        const p = await open(t, '#/foundations/icons');
        const all = p.tiles().length;
        t.ok(all >= 90, `every sprite icon is listed (${all})`);
        p.win.location.hash = '#/foundations/icons?q=arrow';
        await until(() => p.tiles().length > 0 && p.tiles().length < all && p.tiles().every(n => /arrow/.test(n)), 'only the icons named arrow');
        p.win.location.hash = '#/foundations/icons?q=delete'; // a tag of trash, not part of any name
        await until(() => p.tiles().join() === 'trash', `the trash icon found by its tag (got ${p.tiles()})`);
        p.win.location.hash = '#/foundations/icons?q=zzzz';
        await until(() => p.tiles().length === 0 && p.doc.querySelector('#gx-view pk-empty-state'), 'the empty state');
    }],
    ['icons: a picked icon offers its name and markup to copy, at the four sizes in light and dark, and the 16px view lists the matches', async t => {
        const p = await open(t, '#/foundations/icons?q=trash&icon=trash');
        await until(() => p.doc.querySelectorAll('#gx-view [data-gx~="icon-copy"] pk-code-block').length === 2, 'the name and markup blocks');
        const blocks = [...p.doc.querySelectorAll('#gx-view [data-gx~="icon-copy"] pk-code-block')];
        t.eq(blocks[0].textContent.trim(), 'trash', 'the name block holds the name');
        t.eq(blocks[1].textContent.trim(), '<pk-icon name="trash"></pk-icon>', 'the markup block holds the element markup');
        let copied = null;
        const stub = { writeText: async s => { copied = s; } };
        Object.defineProperty(p.win.navigator, 'clipboard', { value: stub, configurable: true });
        const btn = await until(() => blocks[1].shadowRoot?.querySelector('[part="copy"]'), 'the markup block copy button');
        btn.click();
        await until(() => copied !== null, 'the clipboard write');
        t.eq(copied, '<pk-icon name="trash"></pk-icon>', 'copy puts the markup on the clipboard');
        const cells = [...p.doc.querySelectorAll('#gx-view [data-theme][data-gx~="swatch-cell"]')];
        const sized = cells.filter(c => c.querySelectorAll('pk-icon[size]').length >= 4);
        t.eq(sized.length, 2, 'a light and a dark row of the four sizes');
        t.ok(cells.length >= 4, `plus a light and a dark 16px view (${cells.length} surfaces)`);
        const px = size => { const i = p.doc.querySelector(`#gx-view [data-theme="dark"] pk-icon[size="${size}"][name="trash"]`); return i.getBoundingClientRect().width; };
        t.ok(px('sm') < px('md') && px('md') < px('lg') && px('lg') < px('xl'), `the four sizes grow (${['sm', 'md', 'lg', 'xl'].map(px).join(', ')})`);
    }],
];
