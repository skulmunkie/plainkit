// pk-input's floating label rules (issue 2340), adopted by the element when `floating` is on. Tokens only.
import { adoptStyle } from './adopt-style.js';

const STYLE = `
.fl { position: absolute; inset: 0 var(--space-3); align-items: center; overflow: hidden; color: var(--field-muted); font-size: var(--text-read); text-overflow: ellipsis; white-space: nowrap; pointer-events: none; }
:host([floating]) .fl { display: flex; }
:host([floating]) .box { min-height: calc(var(--ctl-h) * 1.35); }
:host([floating]) input { padding: 1.15rem 0 0.2rem; }
:host([floating]) .box:focus-within .fl, :host([floating][has-value]) .fl { bottom: auto; top: var(--space-1); align-items: flex-start; font-size: var(--text-meta); }`;

export const adopt = host => adoptStyle(host, 'input-floating', STYLE);
