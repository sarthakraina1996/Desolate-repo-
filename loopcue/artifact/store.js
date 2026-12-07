// Where the demo's state is kept between visits, best first:
//   cloud    the viewer's private space in this artifact's database (claude.ai `db`), with
//            large media in the artifact's assets when the viewer may upload them
//   browser  IndexedDB of this page, when the sandbox allows it
//   memory   nothing kept; a reload starts a fresh demo
// Every backend stores the same documents: one `meta` document naming the current
// database version and files, and chunk documents (`c-<key>-<i>`) holding base64 data.

const CHUNK = 190_000; // base64 characters per chunk document (documents cap at 256 KiB)

const withTimeout = (p, ms, fallback = null) =>
  Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms))]);

export function toBase64(bytes) {
  if (bytes.toBase64) return bytes.toBase64();
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(str) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(str);
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}
export const gzip = (b) =>
  typeof CompressionStream === 'function' ? pipe(b, new CompressionStream('gzip')) : b;
export const gunzip = (b) =>
  typeof DecompressionStream === 'function' && b[0] === 0x1f && b[1] === 0x8b
    ? pipe(b, new DecompressionStream('gzip'))
    : b;

// Retries a store call once on a transient error, as the db capability asks.
async function retry(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e?.code !== 'unavailable') throw e;
    await new Promise((r) => setTimeout(r, 400 + Math.random() * 800));
    return fn();
  }
}

// ---------- backends ----------
async function cloudBackend() {
  const claude = window.claude;
  if (!claude?.use) return null;
  const [db, user] = await Promise.all([
    withTimeout(claude.use('db').catch(() => null), 12000),
    withTimeout(claude.use('user').catch(() => null), 12000),
  ]);
  if (!db || !user) return null;
  const uid = await withTimeout(user.id().catch(() => null), 8000);
  if (!uid) return null;
  const col = db.collection(`data/users/${uid}`);
  const assets = await withTimeout(claude.use('assets').catch(() => null), 8000);
  const be = {
    kind: 'cloud',
    assets,
    async get(key) {
      const snap = await retry(() => col.doc(key).get());
      return snap.exists ? snap.data() : null;
    },
    set: (key, data) => retry(() => col.doc(key).set(data)),
    del: (key) => retry(() => col.doc(key).delete()),
  };
  // A first read proves the viewer may use their space (view-only members cannot write).
  await be.get('meta');
  return be;
}

async function browserBackend() {
  try {
    const idb = await new Promise((res, rej) => {
      const r = indexedDB.open('loopcue-live', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('docs');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const op = (mode, fn) =>
      new Promise((res, rej) => {
        const t = idb.transaction('docs', mode);
        const r = fn(t.objectStore('docs'));
        t.oncomplete = () => res(r?.result);
        t.onerror = () => rej(t.error);
      });
    const be = {
      kind: 'browser',
      get: (k) => op('readonly', (s) => s.get(k)).then((v) => v ?? null),
      set: (k, v) => op('readwrite', (s) => s.put(v, k)),
      del: (k) => op('readwrite', (s) => s.delete(k)),
    };
    await be.set('probe', { ok: 1 });
    return be;
  } catch {
    return null;
  }
}

function memoryBackend() {
  const m = new Map();
  return {
    kind: 'memory',
    get: async (k) => m.get(k) ?? null,
    set: async (k, v) => void m.set(k, v),
    del: async (k) => void m.delete(k),
  };
}

// ---------- the store ----------
export async function openStore() {
  let be = null;
  try {
    be = await cloudBackend();
  } catch {
    be = null;
  }
  be ||= (await browserBackend()) || memoryBackend();

  const tab = Math.random().toString(36).slice(2, 10);
  let meta = null; // what is saved now
  let loadedAt = 0;

  async function writeChunks(key, b64) {
    const n = Math.max(1, Math.ceil(b64.length / CHUNK));
    for (let i = 0; i < n; i++) await be.set(`c-${key}-${i}`, { d: b64.slice(i * CHUNK, (i + 1) * CHUNK) });
    return n;
  }
  async function readChunks(key, n) {
    let s = '';
    for (let i = 0; i < n; i++) {
      const c = await be.get(`c-${key}-${i}`);
      if (!c) throw new Error(`Saved data is incomplete (${key})`);
      s += c.d;
    }
    return s;
  }
  async function dropChunks(key, n) {
    for (let i = 0; i < n; i++) await be.del(`c-${key}-${i}`).catch(() => {});
  }

  return {
    kind: be.kind,
    tab,

    // The saved state, or null for a first visit: { db: Uint8Array, files: [...], frames }.
    async load() {
      meta = await be.get('meta');
      loadedAt = Date.now();
      if (!meta?.db) return null;
      const db = await gunzip(fromBase64(await readChunks(meta.db.key, meta.db.n)));
      const files = [];
      for (const [path, f] of Object.entries(meta.files || {})) {
        let blob;
        if (f.asset) {
          const r = await fetch(`/_blob/${f.asset}`);
          if (!r.ok) continue;
          blob = new Blob([await r.arrayBuffer()], { type: f.type || '' });
        } else blob = new Blob([fromBase64(await readChunks(f.key, f.n))], { type: f.type || '' });
        files.push({ path, blob, mtime: f.mtime, small: !!f.small });
      }
      return { db, files, frames: meta.frames || {}, savedAt: meta.savedAt };
    },

    // True when another tab saved after this one loaded.
    async overtaken() {
      const now = await be.get('meta').catch(() => null);
      return !!(now && now.tab !== tab && now.savedAt > loadedAt && now.savedAt !== meta?.savedAt);
    },

    // Saves { dbBytes, dbHash, files: [{path, data, mtime, size, type, small}], frames }.
    // Only what changed since the last save is written.
    async save({ dbBytes, dbHash, files, frames }) {
      const old = meta || { files: {} };
      const next = { v: 1, tab, savedAt: Date.now(), files: {}, frames };
      if (old.db && old.db.hash === dbHash) next.db = old.db;
      else {
        const key = `db${Date.now().toString(36)}`;
        const n = await writeChunks(key, toBase64(await gzip(dbBytes)));
        next.db = { key, n, hash: dbHash };
      }
      for (const f of files) {
        const id = `${f.mtime}-${f.size}`;
        const prev = old.files?.[f.path];
        if (prev && prev.id === id) {
          next.files[f.path] = prev;
          continue;
        }
        const blob = f.data instanceof Blob ? f.data : new Blob([f.data], { type: f.type });
        const entry = { id, type: f.type, mtime: f.mtime, small: f.small };
        if (be.assets && blob.size > 240_000 && blob.size <= 20 * 1048576) {
          try {
            const a = await be.assets.upload(new Blob([blob], { type: f.type || 'application/octet-stream' }));
            entry.asset = a.id;
          } catch {
            /* fall back to chunk documents */
          }
        }
        if (!entry.asset) {
          if (blob.size > 24 * 1048576) continue; // too large to keep; it plays until reload
          entry.key = `f${Math.random().toString(36).slice(2, 10)}`;
          entry.n = await writeChunks(entry.key, toBase64(new Uint8Array(await blob.arrayBuffer())));
        }
        next.files[f.path] = entry;
      }
      await be.set('meta', next);
      // Clear out what the new state no longer uses.
      if (old.db && old.db.key !== next.db.key) await dropChunks(old.db.key, old.db.n);
      for (const [path, f] of Object.entries(old.files || {})) {
        if (next.files[path] === f) continue;
        if (f.key) await dropChunks(f.key, f.n);
        if (f.asset && be.assets) await be.assets.delete(f.asset).catch(() => {});
      }
      meta = next;
      loadedAt = next.savedAt;
      return next.savedAt;
    },

    // Forgets everything saved (Reset demo).
    async clear() {
      const m = meta || (await be.get('meta'));
      await be.del('meta');
      if (m?.db) await dropChunks(m.db.key, m.db.n);
      for (const f of Object.values(m?.files || {})) {
        if (f.key) await dropChunks(f.key, f.n);
        if (f.asset && be.assets) await be.assets.delete(f.asset).catch(() => {});
      }
      meta = null;
      loadedAt = Date.now();
    },
  };
}
