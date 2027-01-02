// A tap on a touch screen leaves :hover on the last thing touched, so a tapped button keeps looking chosen (#2358). The build runs the element
// and page-layer CSS through this: every selector with :hover moves into @media (hover: hover). Source CSS stays plain. Pure; running it twice
// changes nothing.
const GUARD = '@media (hover: hover)';

// The index after a comment or string that starts at i, or i when none does.
function skip(css, i) {
    if (css.startsWith('/*', i)) { const end = css.indexOf('*/', i + 2); return end < 0 ? css.length : end + 2; }
    const quote = css[i];
    if (quote !== '"' && quote !== "'") return i;
    let j = i + 1;
    while (j < css.length && css[j] !== quote) j += css[j] === '\\' ? 2 : 1;
    return j + 1;
}

// The index of the first character of `stops` at or after `from`, outside comments, strings, brackets and nested blocks.
function find(css, from, stops) {
    let depth = 0;
    for (let i = from; i < css.length;) {
        const j = skip(css, i);
        if (j !== i) { i = j; continue; }
        if (!depth && stops.includes(css[i])) return i;
        if ('([{'.includes(css[i])) depth++;
        else if (')]}'.includes(css[i])) depth--;
        i++;
    }
    return css.length;
}

function selectors(list) {
    const out = [];
    for (let from = 0; from <= list.length;) { const end = find(list, from, ','); out.push(list.slice(from, end).trim()); from = end + 1; }
    return out;
}

const bare = text => text.replace(/\/\*[\s\S]*?\*\//g, '').trim();

export function hoverOnly(css) {
    let out = '';
    for (let from = 0; from < css.length;) {
        const open = find(css, from, '{;');
        if (css[open] !== '{') { out += css.slice(from, open + 1); from = open + 1; continue; }
        const close = find(css, open + 1, '}'), head = css.slice(from, open), body = css.slice(open, close + 1), name = bare(head);
        from = close + 1;
        if (name.startsWith('@')) {
            const nests = /^@(media|supports|container|layer)\b/.test(name) && name !== GUARD;
            out += nests ? `${head}{${hoverOnly(body.slice(1, -1))}}` : head + body;
            continue;
        }
        const list = /:hover/.test(name) ? selectors(name) : [];
        const hover = list.filter(s => s.includes(':hover'));
        // A rule may nest its own hover rule (the page layer's tables), so a body that mentions one is walked too.
        if (!hover.length) { out += body.includes(':hover') ? `${head}{${hoverOnly(body.slice(1, -1))}}` : head + body; continue; }
        const rest = list.filter(s => !s.includes(':hover'));
        const lead = /^\s*(?:\/\*[\s\S]*?\*\/\s*)*/.exec(head)[0];
        out += `${lead}${rest.length ? `${rest.join(', ')} ${body}\n` : ''}${GUARD} { ${hover.join(', ')} ${body} }`;
    }
    return out;
}
