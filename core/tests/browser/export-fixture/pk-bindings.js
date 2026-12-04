import { loadElements } from '../../../js/loader.js';
import { runBindings } from '../../../js/bindings.js';

await loadElements(document);
const response = await fetch('./page.bindings.json');
if (!response.ok) throw new Error('page.bindings.json could not be read: ' + response.status);
runBindings(document.body, await response.json());
