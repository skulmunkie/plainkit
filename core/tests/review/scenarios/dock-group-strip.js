// pk-dock group strip and header actions (issue 2159): a six-tab group in a narrow column hides the tabs that do not fit behind a "..." menu with
// the shown tab pinned visible, a panel's own header action sits in its header, and Maximize makes the group fill the dock region (and restores).
// The phone strip keeps sliding sideways and has no Maximize button, so the maximise steps run on desktop only.
export default {
    name: 'dock-group-strip',
    elements: ['dock', 'tabs', 'splitter'],
    html: `<div class="rv-bounded"><pk-dock id="d" label="Workbench" fill>
<div slot="editor" data-heading="Editor" data-group="center">The editor</div>
<pk-button slot="editor:actions" variant="ghost" size="mini" icon icon-name="plus" label="New file"></pk-button>
<div slot="problems" data-heading="Problems" data-group="left">No problems</div>
<div slot="output" data-heading="Output" data-group="left">Output</div>
<div slot="debug" data-heading="Debug console" data-group="left">Debug</div>
<div slot="terminal" data-heading="Terminal" data-group="left">Terminal</div>
<div slot="ports" data-heading="Ports" data-group="left">Ports</div>
<div slot="comments" data-heading="Comments" data-group="left">Comments</div>
</pk-dock></div>`,
    steps: [
        { shot: 'overflow' },
        { click: 'pk-dock >>> pk-tabs >>> [part=more-trigger]', on: ['desktop'] },
        { wait: 300, on: ['desktop'] },
        { shot: 'menu', on: ['desktop'] },
        { key: 'Escape', on: ['desktop'] },
        { click: 'pk-dock >>> [data-maximize]', on: ['desktop'] },
        { wait: 300, on: ['desktop'] },
        { shot: 'maximised', on: ['desktop'] },
        { click: 'pk-dock >>> [data-maximize]', on: ['desktop'] },
        { wait: 300, on: ['desktop'] },
        { shot: 'restored', on: ['desktop'] },
    ],
    expect(t) {
        const root = 'pk-dock >>> [part=root]';
        if (t.shot === 'maximised') {
            t.within('pk-dock >>> [data-maximized]', root);
            t.ok(t.rect('pk-dock >>> [data-maximized]').width >= t.rect(root).width - 2, 'the maximised group fills the dock region');
        }
        if (t.shot === 'overflow' && t.viewport.name === 'desktop') t.ok(t.rect('pk-dock >>> pk-tabs >>> [part=more-trigger]').width > 0, 'the "..." button shows for the six tabs');
    },
};
