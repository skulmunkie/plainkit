// The Gallery's full-page sample preview (#2313): the real app (app.html#/gallery/samples/...) in a frame the size of a short laptop window, so the screenshot shows the sample frame filling the
// room under the app header, breadcrumb and slim bar instead of a 150px strip. What is measured inside the page is the browser case in core/tests/browser/cases-gallery-frame.js.
export default {
    name: 'gallery-sample-frame',
    elements: ['app-shell'],
    issue: 2313,
    html: '<iframe id="app" title="Gallery sample"></iframe>',
    setup(frame) {
        const f = frame.querySelector('#app');
        f.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0';
        f.src = new URL('../../../app.html?theme=dark#/gallery/samples/templates/page', import.meta.url).href;
    },
    steps: [{ wait: 'settle' }, { wait: 3000 }, { shot: 'sample' }],
    expect(t) {
        const r = t.rect('#app');
        t.ok(r && r.width >= t.viewport.width - 1 && Math.abs(r.bottom - t.viewport.height) <= 1, 'the app frame fills the viewport');
    },
};
