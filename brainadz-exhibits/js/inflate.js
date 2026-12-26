// Undoes "deflate" compression (RFC 1951). Small, and works in every browser that can show 3D.
const LEN = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_X = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_X = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
// how many codes there are of each length, and the symbols in order
function tree(lengths) {
  const count = new Uint16Array(16);
  for (const l of lengths) count[l]++;
  count[0] = 0;
  const start = new Uint16Array(16);
  for (let i = 1; i < 16; i++) start[i] = start[i - 1] + count[i - 1];
  const symbols = new Uint16Array(lengths.length);
  lengths.forEach((l, i) => l && (symbols[start[l]++] = i));
  return { count, symbols };
}
export function inflate(src, size) {
  const out = new Uint8Array(size);
  let [at, to, hold, held] = [0, 0, 0, 0];
  const bits = (n) => {
    while (held < n) (hold |= src[at++] << held), (held += 8);
    const v = hold & ((1 << n) - 1);
    (hold >>>= n), (held -= n);
    return v;
  };
  const symbol = ({ count, symbols }) => {
    for (let len = 1, code = 0, first = 0, index = 0; len < 16; len++) {
      code |= bits(1);
      const n = count[len];
      if (code - n < first) return symbols[index + code - first];
      (index += n), (first = (first + n) << 1), (code <<= 1);
    }
    throw new Error('inflate: bad code');
  };
  for (let last = 0; !last; ) {
    last = bits(1);
    const kind = bits(2);
    if (kind === 3) throw new Error('inflate: bad block');
    if (!kind) {
      hold = held = 0;
      const n = src[at] | (src[at + 1] << 8);
      out.set(src.subarray(at + 4, at + 4 + n), to);
      (at += 4 + n), (to += n);
      continue;
    }
    let [lit, dist] = [null, null];
    if (kind === 1) {
      lit = tree(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)));
      dist = tree(Array(30).fill(5));
    } else {
      const [a, b, c] = [bits(5) + 257, bits(5) + 1, bits(4) + 4];
      const l = Array(19).fill(0);
      for (let i = 0; i < c; i++) l[ORDER[i]] = bits(3);
      const t = tree(l);
      const all = [];
      while (all.length < a + b) {
        const s = symbol(t);
        if (s < 16) all.push(s);
        else {
          const [v, n] = s === 16 ? [all[all.length - 1], 3 + bits(2)] : s === 17 ? [0, 3 + bits(3)] : [0, 11 + bits(7)];
          for (let i = 0; i < n; i++) all.push(v);
        }
      }
      (lit = tree(all.slice(0, a))), (dist = tree(all.slice(a)));
    }
    for (let s; (s = symbol(lit)) !== 256; ) {
      if (s < 256) { out[to++] = s; continue; }
      const n = LEN[s - 257] + bits(LEN_X[s - 257]);
      const d = symbol(dist);
      const from = to - DIST[d] - bits(DIST_X[d]);
      for (let i = 0; i < n; i++) out[to++] = out[from + i];
    }
  }
  return out;
}
