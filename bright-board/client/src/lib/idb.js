// IndexedDB storage for local-first work. Each IndexedDB transaction is atomic, which gives
// atomic checkpoints. Records are scoped to the signed-in user's ID so people sharing a display
// never see each other's boards.
//   kv       small settings and the cached profile
//   boards   board snapshots (vector data, no media bytes)
//   journal  edits made since the last checkpoint, replayed after an interruption
//   media    imported originals by content hash (immutable)
const DB = 'bright-board';
const VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('boards')) {
        const s = db.createObjectStore('boards', { keyPath: 'id' });
        s.createIndex('owner', 'owner');
      }
      if (!db.objectStoreNames.contains('journal')) {
        const s = db.createObjectStore('journal', { keyPath: ['boardId', 'seq'] });
        s.createIndex('board', 'boardId');
      }
      if (!db.objectStoreNames.contains('media')) {
        const s = db.createObjectStore('media', { keyPath: 'key' });
        s.createIndex('owner', 'owner');
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('Storage is busy in another tab. Close other Bright Board tabs and try again.'));
  });
  return dbp;
}

const done = (t) => new Promise((resolve, reject) => {
  t.oncomplete = () => resolve();
  t.onerror = () => reject(t.error);
  t.onabort = () => reject(t.error || new Error('Storage transaction aborted'));
});
const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

export async function kvGet(key) {
  const db = await open();
  return req(db.transaction('kv').objectStore('kv').get(key));
}
export async function kvSet(key, value) {
  const db = await open();
  const t = db.transaction('kv', 'readwrite');
  t.objectStore('kv').put(value, key);
  return done(t);
}
export async function kvDel(key) {
  const db = await open();
  const t = db.transaction('kv', 'readwrite');
  t.objectStore('kv').delete(key);
  return done(t);
}

export async function listBoards(owner) {
  const db = await open();
  const all = await req(db.transaction('boards').objectStore('boards').index('owner').getAll(owner));
  // A student's work being written on is not one of the teacher's own boards.
  return all.filter((b) => !b.marking).map(({ id, title, workspace, updatedAt, createdAt, thumbnail, paneSummary, storage, remoteAccess, backup }) => ({ id, title, workspace, updatedAt, createdAt, thumbnail, paneSummary, storage, remoteAccess, backup }))
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export async function getBoard(owner, id) {
  const db = await open();
  const b = await req(db.transaction('boards').objectStore('boards').get(id));
  return b && b.owner === owner ? b : null;
}

// Writes the snapshot and drops journal entries it already contains, in one transaction.
export async function checkpoint(board) {
  const db = await open();
  const t = db.transaction(['boards', 'journal'], 'readwrite');
  t.objectStore('boards').put(board);
  const j = t.objectStore('journal');
  j.delete(IDBKeyRange.bound([board.id, 0], [board.id, board.seq]));
  return done(t);
}

export async function clearJournal(boardId) {
  const db = await open();
  const t = db.transaction('journal', 'readwrite');
  t.objectStore('journal').delete(IDBKeyRange.bound([boardId, 0], [boardId, Number.MAX_SAFE_INTEGER]));
  return done(t);
}

export async function appendJournal(boardId, seq, op) {
  const db = await open();
  const t = db.transaction('journal', 'readwrite');
  t.objectStore('journal').put({ boardId, seq, op, at: Date.now() });
  return done(t);
}

export async function readJournal(boardId, afterSeq) {
  const db = await open();
  const rows = await req(db.transaction('journal').objectStore('journal').getAll(IDBKeyRange.bound([boardId, afterSeq + 1], [boardId, Number.MAX_SAFE_INTEGER])));
  return rows.sort((a, b) => a.seq - b.seq);
}

export async function deleteBoard(owner, id) {
  const db = await open();
  const b = await getBoard(owner, id);
  if (!b) return;
  const t = db.transaction(['boards', 'journal'], 'readwrite');
  t.objectStore('boards').delete(id);
  t.objectStore('journal').delete(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]));
  return done(t);
}

export async function putMedia(owner, hash, blob, meta) {
  const db = await open();
  const t = db.transaction('media', 'readwrite');
  t.objectStore('media').put({ key: `${owner}:${hash}`, owner, hash, blob, ...meta, storedAt: Date.now() });
  return done(t);
}
export async function getMedia(owner, hash) {
  const db = await open();
  const r = await req(db.transaction('media').objectStore('media').get(`${owner}:${hash}`));
  return r || null;
}

export async function storageEstimate() {
  try {
    const e = await navigator.storage?.estimate?.();
    return e ? { usage: e.usage, quota: e.quota } : null;
  } catch {
    return null;
  }
}

// Asks the browser not to evict local boards under storage pressure.
export async function requestPersistence() {
  try { return await navigator.storage?.persist?.(); } catch { return false; }
}

export const isQuotaError = (e) => e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message || ''));
