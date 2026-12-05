// Minimal RFC 6455 server side for the local dev host (#1997 step 12). Text frames only: a binary, continuation or fragmented frame, an unmasked
// client frame, a reserved bit or a frame over maxFrame bytes closes the connection. No extensions, no compression. Node built-ins only.
import crypto from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const accept = key => crypto.createHash('sha1').update(key + GUID).digest('base64');

// Server -> client text frame (never masked).
export function encodeText(text) {
    const body = Buffer.from(text, 'utf8');
    const n = body.length;
    const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : null;
    if (!head) throw new RangeError('frame too large');
    return Buffer.concat([head, body]);
}
export function encodeClose(code) {
    return Buffer.from([0x88, 2, code >> 8, code & 255]);
}

// Feeds socket data in; calls onText(string), onPing(), onClose() or onError(closeCode) once. Returns { push(buf) }.
export function createParser({ maxFrame, onText, onClose, onError }) {
    let buf = Buffer.alloc(0);
    let dead = false;
    const fail = code => { dead = true; onError(code); };
    return {
        push(chunk) {
            if (dead) return;
            buf = Buffer.concat([buf, chunk]);
            while (!dead && buf.length >= 2) {
                const b0 = buf[0], b1 = buf[1];
                const op = b0 & 15, len7 = b1 & 127;
                if ((b0 & 0x70) || !(b0 & 0x80)) return fail(1002); // reserved bits, or a fragmented message
                if (!(b1 & 0x80)) return fail(1002); // a client frame must be masked
                if (op !== 1 && op !== 8 && op !== 9 && op !== 10) return fail(1003); // binary, continuation, unknown
                let off = 2, len = len7;
                if (len7 === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
                else if (len7 === 127) return fail(1009);
                if (len > maxFrame || (op >= 8 && len > 125)) return fail(1009);
                if (buf.length < off + 4 + len) return;
                const mask = buf.subarray(off, off + 4);
                const data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
                for (let i = 0; i < len; i++) data[i] ^= mask[i & 3];
                buf = buf.subarray(off + 4 + len);
                if (op === 8) { dead = true; return onClose(); }
                if (op === 1) {
                    let text;
                    try { text = new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { return fail(1007); }
                    onText(text);
                }
            }
        },
    };
}
