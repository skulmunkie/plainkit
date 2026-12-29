// pk-button stacked (issue 2238): a vertical single-mode tool strip, icon above label, one pressed, and the keyboard focus ring unclipped.
const BTN = '#strip pk-button:nth-child(2) >>> [part=control]';
export default {
    name: 'button-stacked',
    issue: [2238],
    elements: ['button', 'button-group'],
    html: `<div class="u-p-1r-1p25r">
<pk-button-group id="strip" orientation="vertical" mode="single" label="Tools"><pk-button stacked toggle pressed variant="plain" block icon-name="edit">Pen</pk-button><pk-button stacked toggle variant="plain" block icon-name="search">Find</pk-button><pk-button stacked toggle variant="plain" block icon-name="settings">Tune</pk-button></pk-button-group>
</div>`,
    steps: [
        { shot: 'rest' },
        { click: '#strip pk-button:nth-child(2)' }, { shot: 'second-pressed' },
        { focus: '#strip pk-button:nth-child(2)' }, { shot: 'focus' },
    ],
    expect(t) {
        if (t.shot === 'focus') { t.ringVisible(BTN); t.ringUnclipped(BTN); }
    },
};
