// pk-input's money format (#2340): loaded when a field has format="money".
export function parseMoney(text) {
    const t = String(text ?? '').trim();
    if (!t) return null;
    const negative = /^\(.*\)$/.test(t) || t.includes('-');
    const digits = t.replace(/[^0-9.]/g, '');
    const n = Number(digits);      // only digits and dots are left: no digit at all is '', a second dot is NaN
    if (!digits || isNaN(n)) return null;
    return negative ? -n : n;
}
export const formatMoney = (n, { decimals = 2, group = true, locale = 'en-US' } = {}) => n.toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: group });
export function moneyProblem(n, text, min, max) {
    if (String(text ?? '').trim() === '') return '';
    if (n === null) return 'Enter an amount.';
    if (min !== null && n < min) return `At least ${formatMoney(min)}.`;
    if (max !== null && n > max) return `At most ${formatMoney(max)}.`;
    return '';
}
import { adoptStyle } from './adopt-style.js';

/** The rules of the money format: the currency sign shows and the digits are right-aligned. */
export const adopt = host => adoptStyle(host, 'input-money', ':host([format="money"]) .cur { display: block; }\n:host([format="money"]) input { text-align: end; font-variant-numeric: tabular-nums; }');

// The currency symbol in front of the field.
export function symbol(el) {
    if (!el.money()) return;
    let c = '';
    try { c = new Intl.NumberFormat(el.locale, { style: 'currency', currency: el.currency }).formatToParts(0).find(p => p.type === 'currency').value; } catch { el.warnOnce('c', 'bad currency'); }
    el.part('currency').textContent = c;
}
