// Enough of node:crypto for the shared server code. In the browser build there are no
// logins (the page signs in as the company's owner, and everyone who can open the page can
// read its data), so this hash only has to be stable, not strong.
const bytes = (n) => {
  const a = new Uint8Array(n);
  globalThis.crypto.getRandomValues(a);
  return Buffer.from(a);
};

function scryptSync(pw, salt, len) {
  const s = `${pw}|${Buffer.from(salt).toString('hex')}`;
  const out = new Uint8Array(len);
  let h = 2166136261;
  for (let i = 0; i < len; i++) {
    for (let j = 0; j < s.length; j++) h = Math.imul(h ^ s.charCodeAt(j) ^ i, 16777619) >>> 0;
    out[i] = h & 255;
  }
  return Buffer.from(out);
}

const timingSafeEqual = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

function createHash() {
  let data = '';
  const h = { update: (s) => ((data += s), h), digest: () => scryptSync(data, '', 32).toString('hex') };
  return h;
}

export default { randomBytes: bytes, scryptSync, timingSafeEqual, createHash, randomUUID: () => globalThis.crypto.randomUUID() };
