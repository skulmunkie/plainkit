// pk-dialog with nothing in the default slot (a confirm without a message): no empty body band and no extra rule (issue 2242).
const D = '#dlg >>> [part=dialog]';
export default {
    name: 'dialog-empty-body',
    issue: [2242],
    elements: ['dialog'],
    html: `<div class="u-p-1r-1p25r"><pk-button id="open" data-open="#dlg" variant="secondary">Leave</pk-button><pk-dialog id="dlg" heading="Leave without saving your changes?" size="sm"><pk-button slot="footer" variant="ghost">Cancel</pk-button><pk-button slot="footer" variant="primary">Leave</pk-button></pk-dialog></div>`,
    steps: [{ click: '#open' }, { shot: 'open' }],
    expect(t) {
        t.visible(D, 'the open dialog');
        t.inViewport(D);
        const h = t.rect('#dlg >>> [part=header]'), f = t.rect('#dlg >>> [part=footer]');
        if (h && f) t.ok(f.y - (h.y + h.height) <= 1.5, `the footer starts ${Math.round(f.y - (h.y + h.height))}px below the header: expected no body band between them`);
    },
};
