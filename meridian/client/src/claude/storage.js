// Keeps the company's database between visits in the artifact's `db` store: the SQLite
// file, gzipped and base64-encoded, split over documents of at most 200 KB
// (meridian/chunk-N), with meridian/meta naming the current save. Every chunk carries the
// save's id, so a reader never mixes two saves.
const META = 'meridian/meta';
const CHUNK = 200_000;

let store = null; // the db namespace, once it answers
let mode = 'local'; // local | saved | readonly | unconfirmed
let lastId = null;
let pending = null;
let timer = null;
let saving = Promise.resolve();
let exporter = null;
let onRemote = null;

const notify = (detail) => window.dispatchEvent(new CustomEvent('meridian:storage', { detail }));
export const storageMode = () => mode;

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'timeout' })), ms))]);

async function gzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

async function readSave(meta) {
  const parts = [];
  for (let i = 0; i < meta.chunks; i++) {
    const snap = await store.doc(`meridian/chunk-${i}`).get();
    const d = snap.exists ? snap.data() : null;
    if (!d || d.id !== meta.id) throw new Error('A save is still being written.');
    parts.push(d.data);
  }
  return gunzip(fromB64(parts.join('')));
}

// Loads the saved database. Resolves the file's bytes, or null when nothing is saved yet
// (or the store cannot be reached, in which case changes stay in this tab).
export async function loadSaved(claudeApi) {
  try {
    store = await withTimeout(claudeApi.use('db'), 20000);
  } catch {
    store = null;
  }
  if (!store) {
    mode = 'local';
    return null;
  }
  try {
    const snap = await withTimeout(store.doc(META).get(), 15000);
    if (!snap.exists) {
      // Nothing saved yet. Only a confirmed answer allows the first save.
      mode = snap.metadata?.fromCache ? 'unconfirmed' : 'saved';
      return null;
    }
    const meta = snap.data();
    let bytes;
    try {
      bytes = await readSave(meta);
    } catch {
      await new Promise((r) => setTimeout(r, 1500));
      bytes = await readSave((await store.doc(META).get()).data());
    }
    lastId = meta.id;
    mode = 'saved';
    return bytes;
  } catch (e) {
    console.warn('Could not read the saved data', e);
    mode = 'unconfirmed';
    return null;
  }
}

async function writeSave() {
  const bytes = exporter();
  const b64 = toB64(await gzip(bytes));
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const chunks = Math.max(1, Math.ceil(b64.length / CHUNK));
  for (let i = 0; i < chunks; i++) await store.doc(`meridian/chunk-${i}`).set({ id, data: b64.slice(i * CHUNK, (i + 1) * CHUNK) });
  await store.doc(META).set({ id, chunks, bytes: bytes.length, savedAt: new Date().toISOString() });
  lastId = id;
}

// Saves soon after a change (changes in a burst become one save).
export function scheduleSave() {
  if (mode !== 'saved') return;
  pending = true;
  clearTimeout(timer);
  notify({ state: 'saving' });
  timer = setTimeout(() => {
    saving = saving.then(async () => {
      if (!pending) return;
      pending = false;
      try {
        await writeSave();
        notify({ state: 'saved' });
      } catch (e) {
        if (e?.code === 'invalid_argument' || e?.code === 'not_granted') {
          mode = 'readonly';
          notify({ state: 'readonly', message: 'You can view this company but not save changes to it.' });
        } else if (e?.code === 'quota_exceeded') {
          notify({ state: 'error', message: 'The artifact’s storage is full, so this change was not saved.' });
        } else {
          pending = true;
          notify({ state: 'error', message: 'Could not save the last change. It will be saved with the next one.' });
        }
      }
    });
  }, 1200);
}

// Wires the exporter (current database bytes) and a handler for saves made elsewhere
// (another tab or another person), then listens for them.
export function startSync({ exportBytes, onRemoteSave }) {
  exporter = exportBytes;
  onRemote = onRemoteSave;
  if (!store || mode === 'local') return;
  store.doc(META).onSnapshot(
    async (snap) => {
      if (!snap.exists) {
        if (!snap.metadata.fromCache && mode === 'unconfirmed') mode = 'saved';
        return;
      }
      if (snap.metadata.hasPendingWrites) return;
      const meta = snap.data();
      if (meta.id === lastId || pending) return;
      try {
        const bytes = await readSave(meta);
        lastId = meta.id;
        if (mode === 'unconfirmed') mode = 'saved';
        onRemote?.(bytes);
      } catch {
        /* the next snapshot will carry the finished save */
      }
    },
    () => {},
  );
}
