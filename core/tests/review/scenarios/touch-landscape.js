// Touch sizing follows a coarse pointer on a short screen (#2257): a phone held sideways (844x390, 932x430) is wider than the phone width breakpoint, so the 44px
// touch targets must come from (pointer: coarse) and a short viewport, while the width layout (collapse="phone") stays desktop; a touch laptop or a tablet in landscape,
// and a mouse at any size, keep the compact sizes; a phone in portrait is unchanged.
export default {
    name: 'touch-landscape',
    issue: [2257],
    elements: ['button'],
    viewports: ['desktop'],
    themes: ['light'],
    html: `<pk-stack>
<div><pk-button id="sm" size="sm">Small</pk-button> <pk-button id="md">Medium</pk-button> <pk-button id="mini" size="mini">Mini</pk-button> <pk-button id="ic" icon-name="plus" aria-label="Add"></pk-button> <pk-button id="co" collapse="phone" icon-name="plus">Add item</pk-button></div>
</pk-stack>`,
    steps: [
        { device: { width: 844, height: 390, touch: true } }, { shot: 'land-844x390' },
        { device: { width: 932, height: 430, touch: true } }, { shot: 'land-932x430' },
        { device: { width: 1024, height: 768, touch: true } }, { shot: 'tablet-1024x768' },
        { device: { width: 1280, height: 800, touch: true } }, { shot: 'laptop-1280x800' },
        { device: { width: 844, height: 390, touch: false } }, { shot: 'mouse-844x390' },
        { device: { width: 375, height: 812, touch: true } }, { shot: 'portrait-375x812' },
    ],
    expect(t) {
        const h = id => t.rect(`#${id}`).height, w = id => t.rect(`#${id}`).width;
        const touchLandscape = t.shot.startsWith('land-'), portrait = t.shot.startsWith('portrait-');
        if (touchLandscape || portrait) {
            for (const id of ['sm', 'md', 'mini', 'ic']) t.atLeast(`#${id}`, 'height', 44);
            t.atLeast('#mini', 'width', 44); t.atLeast('#ic', 'width', 44);
        } else {
            t.ok(h('sm') < 44, `${t.shot}: a small button keeps its compact height (${Math.round(h('sm'))}px)`);
        }
        if (portrait) t.ok(w('co') <= 60, 'portrait: collapse=phone folds to the icon');
        else t.ok(w('co') > 60, `${t.shot}: the width layout stays desktop (collapse=phone does not fold, ${Math.round(w('co'))}px)`);
    },
};
