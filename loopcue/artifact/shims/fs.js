// In-memory file store standing in for node:fs. Files are Uint8Array (small, readable at
// once) or Blob (media; read asynchronously). The host saves and restores it with the
// helpers at the bottom, and is told which paths changed.
import { Buffer } from 'buffer';

const files = new Map(); // path -> { data: Uint8Array|Blob, mtime }
const listeners = new Set();
const norm = (p) => ('/' + String(p)).replace(/\/+/g, '/').replace(/\/$/, '');
const changed = (p) => {
  for (const fn of listeners) fn(p);
};
const enoent = (p) =>
  Object.assign(new Error(`ENOENT: no such file or directory '${p}'`), { code: 'ENOENT' });

export function writeFileSync(p, data) {
  let v = data;
  if (typeof data === 'string') v = new TextEncoder().encode(data);
  else if (data instanceof Blob) v = data;
  else v = new Uint8Array(data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data);
  files.set(norm(p), { data: v, mtime: Date.now() });
  changed(norm(p));
}
export function readFileSync(p, enc) {
  const f = files.get(norm(p));
  if (!f) throw enoent(p);
  if (f.data instanceof Blob)
    throw Object.assign(new Error(`EAGAIN: ${p} can only be read asynchronously here`), { code: 'EAGAIN' });
  const b = Buffer.from(f.data);
  return enc ? b.toString(enc) : b;
}
export function existsSync(p) {
  const n = norm(p);
  if (files.has(n)) return true;
  for (const k of files.keys()) if (k.startsWith(n + '/')) return true;
  return false;
}
export function mkdirSync() {}
export function rmSync(p, opts = {}) {
  const n = norm(p);
  let any = files.delete(n);
  if (opts.recursive)
    for (const k of [...files.keys()])
      if (k.startsWith(n + '/')) {
        files.delete(k);
        any = true;
        changed(k);
      }
  if (any) changed(n);
}
export const unlinkSync = (p) => rmSync(p);
export function statSync(p) {
  const n = norm(p);
  const f = files.get(n);
  if (!f) {
    if (existsSync(n)) return { size: 0, mtimeMs: 0, isFile: () => false, isDirectory: () => true };
    throw enoent(p);
  }
  const size = f.data instanceof Blob ? f.data.size : f.data.byteLength;
  return { size, mtimeMs: f.mtime, mtime: new Date(f.mtime), isFile: () => true, isDirectory: () => false };
}
export function readdirSync(p) {
  const n = norm(p) + '/';
  const out = new Set();
  for (const k of files.keys()) if (k.startsWith(n)) out.add(k.slice(n.length).split('/')[0]);
  return [...out].sort();
}
export function renameSync(a, b) {
  const f = files.get(norm(a));
  if (!f) throw enoent(a);
  files.delete(norm(a));
  files.set(norm(b), f);
  changed(norm(a));
  changed(norm(b));
}
export function copyFileSync(a, b) {
  const f = files.get(norm(a));
  if (!f) throw enoent(a);
  files.set(norm(b), { data: f.data, mtime: Date.now() });
  changed(norm(b));
}
// Streams a file in one chunk (used for hashing).
export function createReadStream(p) {
  const handlers = {};
  const s = {
    on(ev, fn) {
      handlers[ev] = fn;
      return s;
    },
  };
  setTimeout(async () => {
    try {
      handlers.data?.(Buffer.from(await readBytes(p)));
      handlers.end?.();
    } catch (e) {
      handlers.error?.(e);
    }
  }, 0);
  return s;
}
export const promises = {
  readFile: async (p, enc) => {
    const b = Buffer.from(await readBytes(p));
    return enc ? b.toString(typeof enc === 'string' ? enc : enc.encoding) : b;
  },
  writeFile: async (p, d) => writeFileSync(p, d),
  rm: async (p, o) => rmSync(p, o),
  mkdir: async () => {},
  stat: async (p) => statSync(p),
  readdir: async (p) => readdirSync(p),
};

// ---- helpers for the browser host (not part of node:fs) ----
export async function readBytes(p) {
  const f = files.get(norm(p));
  if (!f) throw enoent(p);
  return f.data instanceof Blob ? new Uint8Array(await f.data.arrayBuffer()) : f.data;
}
export function readBlob(p, type) {
  const f = files.get(norm(p));
  if (!f) throw enoent(p);
  return f.data instanceof Blob && (!type || f.data.type === type)
    ? f.data
    : new Blob([f.data], { type: type || (f.data instanceof Blob ? f.data.type : '') });
}
export function putFile(p, data, mtime = Date.now()) {
  files.set(norm(p), { data, mtime });
}
export const listFiles = () => [...files.entries()].map(([p, f]) => ({ path: p, ...f }));
export const onChange = (fn) => listeners.add(fn);
export function clearAll() {
  files.clear();
}

export default {
  writeFileSync,
  readFileSync,
  existsSync,
  mkdirSync,
  rmSync,
  unlinkSync,
  statSync,
  readdirSync,
  renameSync,
  copyFileSync,
  createReadStream,
  promises,
};
