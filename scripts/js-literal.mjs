// A value as JavaScript source text that is safe to splice into code handed to a browser (DevTools Runtime.evaluate, a generated page):
// JSON.stringify leaves "<", ">", U+2028 and U+2029 as they are, which can end a script element or a line early; escaped, the literal means the same.
export const jsLiteral = value => JSON.stringify(value).replace(/[<>\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
