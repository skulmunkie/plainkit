// pk-context-menu on a pk-list item and a nested pk-tree item (data-pk-context marks the target): the menu is rebuilt per target from pk-open's `context`.
import { wireContextMenu } from '../../../js/context-actions.js';

export default {
    name: 'list-tree-context-menu',
    elements: ['context-menu', 'menu-item', 'list', 'tree', 'tree-item', 'card'],
    html: `<div class="u-p-1r-1p25r"><pk-context-menu id="menu"><pk-list label="Tasks"><li tabindex="0" data-pk-context="task:1">Write the report</li><li tabindex="0" data-pk-context="task:2">Review the draft</li></pk-list><pk-tree label="Files"><pk-tree-item label="Docs" expanded data-pk-context="folder:docs"><pk-tree-item label="Notes" id="leaf" data-pk-context="file:notes"></pk-tree-item></pk-tree-item></pk-tree></pk-context-menu></div>`,
    setup(frame) {
        wireContextMenu(frame.querySelector('#menu'), {
            items: id => id ? [{ action: 'open', label: 'Open ' + id }, { action: 'delete', label: 'Delete', danger: true }] : [],
            run: () => {},
        });
    },
    steps: [
        { shot: 'closed' },
        { focus: '#leaf >>> a' }, { key: 'ContextMenu' },
        { waitFor: '#menu >>> [part=menu]' }, { waitFor: '#menu > pk-menu-item:nth-of-type(1) >>> [part=label]' }, { waitFor: '#menu > pk-menu-item:nth-of-type(2) >>> [part=label]' }, { shot: 'open-tree' },
        { key: 'Escape' },
        { focus: 'li[data-pk-context="task:2"]' }, { key: 'ContextMenu' },
        { waitFor: '#menu >>> [part=menu]' }, { waitFor: '#menu > pk-menu-item:nth-of-type(1) >>> [part=label]' }, { shot: 'open-list' },
        { key: 'Escape' },
    ],
    expect(t) {
        const menu = '#menu >>> [part=menu]';
        if (t.shot === 'closed') { t.hidden(menu, 'the menu while nothing was targeted'); return; }
        t.visible(menu, 'the open context menu'); t.inViewport(menu);
        t.hasText('#menu > pk-menu-item:nth-of-type(1)', t.shot === 'open-tree' ? 'Open file:notes' : 'Open task:2');
    },
};
