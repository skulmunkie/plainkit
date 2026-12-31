// Browser cases for the Gallery's full-page sample frame under the site app (#2313): a template, pattern or layout preview fills the height the view has,
// whatever the window height, and a sample that fits shows no scrollbar of its own. Same contract as cases.js: [name, async (t) => void].
import { wait, until as poll } from './wait.js';
const until = (fn, what, tries = 120) => poll(fn, what, { every: 50, tries });

async function openSample(t, hash, width, height) {
    const host = t.stage(''), f = document.createElement('iframe');
    f.title = 'Site app'; f.style.cssText = `width:${width}px;height:${height}px;border:0;display:block`;
    const loaded = new Promise(r => f.addEventListener('load', r, { once: true }));
    f.src = new URL(`../../app.html${hash}`, import.meta.url).href; host.append(f); await loaded;
    const d = f.contentDocument;
    await until(() => d.querySelector('#gx-view iframe.gx-page-frame'), 'the sample frame');
    await wait(600);
    return d;
}

export const galleryFrameCases = [
    ['gallery module (app): a full-page sample (template, pattern, layout) fills the height of the view, at 1280x720 and 1917x632 (#2313)', async t => {
        for (const [w, h] of [[1280, 720], [1917, 632]]) {
            for (const hash of ['#/gallery/samples/templates/page', '#/gallery/samples/patterns/forms']) {
                const d = await openSample(t, hash, w, h).catch(e => { t.ok(false, `${w}x${h} ${hash}: ${e.message}`); return null; });
                if (!d) continue;
                const frame = d.querySelector('#gx-view iframe.gx-page-frame'), view = d.querySelector('#gx-view'), fr = frame.getBoundingClientRect(), vr = view.getBoundingClientRect();
                const label = `${w}x${h} ${hash}`;
                t.ok(fr.height >= vr.height - 2, `${label}: the frame (${Math.round(fr.height)}px) fills the view (${Math.round(vr.height)}px)`);
                const room = h - d.querySelector('#gx-view').getBoundingClientRect().top - 24; t.ok(fr.height >= room - 80, `${label}: the frame (${Math.round(fr.height)}px) takes the room under the app header, breadcrumb and slim bar (${Math.round(room)}px)`);
                const inner = frame.contentDocument?.scrollingElement; if (inner) t.ok(inner.scrollHeight <= inner.clientHeight + 1 || fr.height < 600, `${label}: no scrollbar of its own in a frame that fits`);
                t.ok(fr.bottom <= h + 1, `${label}: the frame ends inside the window`);
            }
        }
    }],
];
