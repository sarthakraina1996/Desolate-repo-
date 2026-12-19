// The few Node globals the shared server code uses (process.env, Buffer), for the
// browser build that runs Meridian inside a Claude artifact.
class Bytes extends Uint8Array {
  toString(enc) {
    if (enc === 'hex') return Array.from(this, (b) => b.toString(16).padStart(2, '0')).join('');
    let s = '';
    for (const b of this) s += String.fromCharCode(b);
    if (enc === 'base64') return btoa(s);
    if (enc === 'base64url') return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    if (enc === 'latin1' || enc === 'binary') return s;
    return new TextDecoder().decode(this);
  }
}

const BufferShim = {
  from(v, enc) {
    if (typeof v !== 'string') return Bytes.from(v);
    if (enc === 'hex') return Bytes.from(v.match(/../g) || [], (h) => parseInt(h, 16));
    if (enc === 'latin1' || enc === 'binary') return Bytes.from(v, (c) => c.charCodeAt(0) & 255);
    return Bytes.from(new TextEncoder().encode(v));
  },
  byteLength: (s, enc) => (enc === 'latin1' || enc === 'binary' ? s.length : new TextEncoder().encode(s).length),
  isBuffer: (v) => v instanceof Bytes,
};

globalThis.Buffer ??= BufferShim;
globalThis.process ??= { env: {} };
