// Loads the elements of page-header-frame.html, the page the sticky-from menu case opens in an iframe of a chosen width (#1740).
import { loadElements } from '../../js/loader.js';
// ?late-items (#2354): the header upgrades, and builds its overflow menu, while the slotted menu items are still undefined.
if (location.search === '?late-items') {
    const ph = document.querySelector('#ph'), first = ph.querySelector('pk-menu-item');
    first.setAttribute('warning', ''); first.setAttribute('disabled', '');
    ph.setAttribute('actions-overflow', 'always');
    await import('../../components/page-header/page-header.element.js');
} else loadElements(document);
