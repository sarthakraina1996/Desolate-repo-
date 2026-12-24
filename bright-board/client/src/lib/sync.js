// Organisation storage sync. A board is uploaded only when its owner turned on server storage
// for it (board.storage === 'org'); device-only boards never leave the device.
//
// Each board keeps sync metadata in kv (`sync:<owner>:<board>`), apart from the board record
// that the open editor rewrites on every checkpoint:
//   version     server head this device last had
//   syncedGen   local checkpoint generation that version contains
//   pendingOp   idempotency key for the upload in flight, tied to pendingGen
//   line        the server's line of history that version is on; a restored server starts a new one
//   resend      a restored server has lost this version: send it as it is (the generation it is)
//   gone        the board is not in the cloud any more
//   held        the files of this board that the server has: later saves send only the writing
//   state       saved-local | syncing | synced | offline | conflict | failed
// Uploads retry with backoff. A 409 means another device saved first: this device's edits are
// kept as a new board ("… (this device)") and the server's version replaces the original, so
// both versions survive and nothing is merged silently.
import { useEffect, useState } from 'react';
import { deviceId } from './device.js';
import { kvGet, kvSet, getBoard, checkpoint, putMedia, getMedia, listBoards, clearJournal } from './idb.js';
import { readPackage, LIMITS, MIME } from '@shared/package.js';
import { uid } from '@shared/board-model.js';
import { summarise } from './boards.js';

const headers = (extra = {}) => ({ 'x-bright-board': '1', 'x-bb-device': deviceId(), ...extra });
const key = (owner, id) => `sync:${owner}:${id}`;
const listeners = new Set();
const status = new Map(); // board id → { state, version, error, at }
const timers = new Map();
const failures = new Map();
const running = new Map();
// Boards open in an editor register here, so a replacement never races their checkpoints.
const openEditors = new Map(); // id → { flush, freeze, reload }

// Whether this person's boards go to the cloud by themselves: yes, unless they chose otherwise.
export const keepsInCloud = (u) => !!u.permissions?.includes('storage.org') && (u.profile?.saveDestination || 'organisation') === 'organisation';

export const STATE_LABEL = {
  'saved-local': 'Saved on this device',
  syncing: 'Saving to the cloud…',
  synced: 'Saved in the cloud',
  offline: 'Offline · saved on this device',
  conflict: 'Conflict · both versions kept',
  failed: 'Not in the cloud yet',
};
// On a computer that is its own Bright Board server, that is where boards go, not to a cloud.
export function namePlace(server) {
  STATE_LABEL.syncing = server ? 'Saving to the server…' : 'Saving to the cloud…';
  STATE_LABEL.synced = server ? 'Saved on the server' : 'Saved in the cloud';
  STATE_LABEL.failed = server ? 'Not on the server yet' : 'Not in the cloud yet';
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// React hook: the latest sync status for one board (null for device-only boards).
export function useSyncStatus(id) {
  const [s, setS] = useState(() => status.get(id) || null);
  useEffect(() => {
    setS(status.get(id) || null);
    return subscribe((bid, v) => { if (bid === id) setS(v); });
  }, [id]);
  return s;
}
export const statusOf = (id) => status.get(id) || null;
// Boards changed while there was no connection. When the last of them has arrived, the person is told.
const waiting = new Set();
let arrived = 0;
let caughtUp = null;
export const onCaughtUp = (fn) => { caughtUp = fn; return () => { if (caughtUp === fn) caughtUp = null; }; };
function emit(id, s) {
  status.set(id, { ...status.get(id), ...s, at: Date.now() });
  if (s.state === 'offline') waiting.add(id);
  else if (s.state && s.state !== 'syncing' && waiting.delete(id)) {
    if (s.state === 'synced') arrived += 1;
    if (!waiting.size) { if (arrived) caughtUp?.(arrived); arrived = 0; }
  }
  for (const fn of listeners) fn(id, status.get(id));
}

export function registerEditor(id, hooks) { openEditors.set(id, hooks); return () => openEditors.delete(id); }

export async function syncMeta(owner, id) { return (await kvGet(key(owner, id))) || { version: 0, syncedGen: 0 }; }
const lineOf = (meta) => meta.line || '0';
const setMeta = (owner, id, m) => kvSet(key(owner, id), m);

async function http(path, init) {
  let res;
  try {
    res = await fetch(path, { credentials: 'same-origin', ...init, headers: headers(init?.headers) });
  } catch {
    return { offline: true };
  }
  let data = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('json')) { try { data = await res.json(); } catch { /* empty */ } }
  return { res, status: res.status, data };
}

// Downloads a version and stores it as board `asId` (the server's board id by default).
// Files this device already has are not fetched again.
async function importRemote(owner, id, version = 'head', { asId = id, title, whole } = {}) {
  whole ??= !(await getBoard(owner, id).catch(() => null));
  let res;
  try {
    res = await fetch(`/api/boards/${encodeURIComponent(id)}/versions/${version}/package`, { credentials: 'same-origin', headers: headers(whole ? {} : { 'x-bb-slim': '1' }) });
  } catch {
    throw Object.assign(new Error('You are offline.'), { offline: true });
  }
  if (!res.ok) throw new Error(`Download failed (${res.status}).`);
  const v = Number(res.headers.get('x-bb-version')), line = res.headers.get('x-bb-line') || undefined;
  const bytes = new Uint8Array(await res.arrayBuffer());
  let read;
  try { read = await readPackage(bytes, LIMITS, whole ? undefined : async (h) => { const m = await getMedia(owner, h); return m && new Uint8Array(await m.blob.arrayBuffer()); }); }
  catch (e) { if (whole) throw e; return importRemote(owner, id, version, { asId, title, whole: true }); }
  const { board, media } = read;
  for (const [hash, m] of media) await putMedia(owner, hash, new Blob([m.bytes], { type: m.mime }), { name: m.name, mime: m.mime, size: m.bytes.byteLength });
  board.id = asId;
  board.owner = owner;
  board.storage = 'org';
  if (title) board.title = title;
  board.gen = 1;
  board.seq = 0;
  board.updatedAt ||= new Date().toISOString();
  board.createdAt ||= board.updatedAt;
  board.paneSummary = summarise(board);
  try { board.thumbnail = (await import('../board/exports.js')).thumbnailOf(board); } catch { /* optional */ }
  await clearJournal(asId);
  await checkpoint(board);
  return { board, version: v, line, held: [...media.keys()] };
}

// Deleted in the cloud from another device, or no longer shared with this person.
const GONE = 'No longer in the cloud: deleted there, or not shared with you any more. It stays on this device.';

async function uploadOnce(owner, id) {
  const b = await getBoard(owner, id);
  if (!b || b.storage !== 'org') { status.delete(id); return 'skip'; }
  if (b.remoteAccess === 'view') { emit(id, { state: 'saved-local', version: (await syncMeta(owner, id)).version, readOnly: true }); return 'done'; }
  const meta = await syncMeta(owner, id);
  const gen = b.gen || 0;
  if (meta.gone) { emit(id, { state: 'failed', version: meta.version, error: GONE }); return 'done'; }
  if (meta.syncedGen === gen && meta.version > 0 && meta.resend !== gen) { emit(id, { state: 'synced', version: meta.version, error: null }); return 'done'; }
  if (meta.failedGen === gen) return 'done'; // a permanent failure waits for the next edit
  if (!navigator.onLine) { emit(id, { state: 'offline', version: meta.version }); return 'retry'; }

  emit(id, { state: 'syncing', version: meta.version, error: null });
  if (meta.pendingGen !== gen || !meta.pendingOp) {
    meta.pendingOp = uid('op') + '-' + gen;
    meta.pendingGen = gen;
    await setMeta(owner, id, meta);
  }
  const { buildPackage } = await import('../board/exports.js');
  // The home-screen preview is an SVG rebuilt from the vectors on each device, so it is not sent.
  const blob = await buildPackage(b, owner, { leaveOut: new Set(meta.held || []) });
  const r = await http(`/api/boards/${encodeURIComponent(id)}/package`, {
    method: 'PUT', body: blob,
    headers: { 'content-type': MIME, 'x-bb-base-version': String(meta.version || 0), 'x-bb-op': meta.pendingOp, 'x-bb-line': lineOf(meta), ...(meta.resend === gen ? { 'x-bb-same': '1' } : {}) },
  });
  if (r.offline || r.status >= 500 && r.status !== 507 || r.status === 429) {
    emit(id, { state: navigator.onLine && !r.offline ? 'syncing' : 'offline', version: meta.version, error: r.data?.message || null });
    return 'retry';
  }
  // The server no longer has one of the files: once more, with all of them.
  if (r.status === 428 && meta.held) { meta.held = null; await setMeta(owner, id, meta); return 'again'; }
  if (r.status === 200 || r.status === 201) {
    sentAt.set(id, Date.now());
    Object.assign(meta, { line: r.data.line, resend: null, held: r.data.media || meta.held || null, version: r.data.version, syncedGen: gen, pendingOp: null, pendingGen: null, failedGen: null, syncedAt: new Date().toISOString() });
    await setMeta(owner, id, meta);
    failures.delete(id);
    const now = await getBoard(owner, id);
    if ((now?.gen || 0) !== gen) return 'again';
    emit(id, { state: 'synced', version: meta.version, error: null });
    return 'done';
  }
  if (r.status === 409) {
    if (r.data?.headVersion === 0) { await markGone(owner, id, meta); return 'done'; }
    await keepBoth(owner, id, r.data?.headVersion);
    return 'done';
  }
  if (r.status === 401) { emit(id, { state: 'offline', version: meta.version, error: 'Signed out. Changes stay on this device.' }); return 'retry'; }
  // A paused organisation: the change waits here and goes when it is resumed.
  if (r.data?.error === 'org_paused') { emit(id, { state: 'offline', version: meta.version, error: r.data.message }); return 'retry'; }
  // Quota, permission, policy, invalid package: retrying will not help until something changes.
  meta.failedGen = gen;
  await setMeta(owner, id, meta);
  emit(id, { state: 'failed', version: meta.version, error: r.data?.message || `Upload refused (${r.status}).` });
  return 'done';
}

async function markGone(owner, id, meta) {
  Object.assign(meta, { gone: true, pendingOp: null, pendingGen: null });
  await setMeta(owner, id, meta);
  emit(id, { state: 'failed', version: meta.version, error: GONE });
}

// Another device saved first. Keep this device's board as a copy, then bring the server
// version into the original id. Both are visible on the home screen afterwards.
async function keepBoth(owner, id, headVersion) {
  const editor = openEditors.get(id);
  if (editor) { await editor.flush(); editor.freeze(); }
  const mine = await getBoard(owner, id);
  const copyId = uid('bb');
  const stamp = new Date().toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const copy = { ...mine, id: copyId, title: `${mine.title} (this device, ${stamp})`.slice(0, 120), gen: 1, seq: 0, updatedAt: new Date().toISOString() };
  await checkpoint(copy);
  await setMeta(owner, copyId, { version: 0, syncedGen: 0 });
  const { version, line, held } = await importRemote(owner, id, 'head');
  await setMeta(owner, id, { version, line, syncedGen: 1, held });
  emit(id, { state: 'conflict', version: headVersion ?? version, copyId, copyTitle: copy.title, error: null });
  editor?.reload();
  schedule(owner, copyId, 0);
}

export function schedule(owner, id, delay = 1500) {
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => { timers.delete(id); run(owner, id); }, delay));
}
// While someone writes, a save goes at most every ten seconds; it is on this device within two.
// Leaving the board, or the window, sends what is waiting at once.
const GAP_MS = 10_000;
const sentAt = new Map();
export function scheduleWriting(owner, id, delay) {
  if (status.get(id)?.state === 'synced') emit(id, { state: 'syncing' });
  schedule(owner, id, Math.max(delay, (sentAt.get(id) || 0) + GAP_MS - Date.now()));
}
export const hurry = (owner, id) => { if (timers.has(id)) schedule(owner, id, 0); };

async function run(owner, id) {
  if (running.get(id)) { schedule(owner, id, 1000); return; }
  running.set(id, true);
  let outcome;
  try {
    outcome = await uploadOnce(owner, id);
  } catch (e) {
    outcome = 'retry';
    emit(id, { state: 'failed', error: e.message });
  } finally {
    running.delete(id);
  }
  if (outcome === 'again') schedule(owner, id, 200);
  if (outcome === 'retry') {
    const n = (failures.get(id) || 0) + 1;
    failures.set(id, n);
    schedule(owner, id, Math.min(60_000, 1000 * 2 ** Math.min(n, 6)));
  }
}

// Server → device: fetches boards this device does not have yet, and newer versions of boards
// with no unsynced local edits. Boards with local edits are left to the upload, which detects
// the conflict and keeps both.
export async function pull(owner) {
  if (!navigator.onLine) return { offline: true };
  const asked = Date.now();
  const r = await http('/api/boards');
  if (r.offline) return { offline: true };
  if (r.status !== 200) return { error: r.data?.message, status: r.status };
  const pulled = [];
  const there = new Set(r.data.boards.map((b) => b.id));
  await meetRestored(owner, r.data.line, there, asked);
  for (const rb of r.data.boards) {
    const local = await getBoard(owner, rb.id);
    const meta = await syncMeta(owner, rb.id);
    if (!local && meta.localDeleted) continue; // removed from this device on purpose
    const clean = !local || (local.gen || 0) === meta.syncedGen;
    if (local && rb.headVersion <= meta.version) continue;
    if (!clean || openEditors.has(rb.id)) {
      if (local?.storage === 'org') schedule(owner, rb.id, 500);
      continue;
    }
    try {
      const { board, version, line, held } = await importRemote(owner, rb.id, 'head');
      if (rb.access === 'view') { board.remoteAccess = 'view'; await checkpoint(board); }
      await setMeta(owner, rb.id, { version, line, syncedGen: 1, held, ...(rb.access !== 'owner' ? { access: rb.access } : {}) });
      emit(rb.id, { state: 'synced', version, error: null });
      pulled.push(rb.id);
    } catch (e) {
      if (e.offline) return { offline: true, pulled };
      emit(rb.id, { state: 'failed', error: e.message });
    }
  }
  return { pulled, usage: r.data.usage };
}

// The server may have gone back to a backup. Boards this device saved after that backup was made are sent
// again; what other devices sent first is taken; what cannot be told apart is kept twice. A board that is
// not on the server though this device saved it there, with no such reason, was deleted from the cloud.
async function meetRestored(owner, line, there, asked) {
  if (!line) return;
  const ask = [], metas = new Map();
  for (const { id, storage } of await listBoards(owner)) {
    const meta = await syncMeta(owner, id);
    if (storage !== 'org' || !meta.version || meta.resend) continue;
    if (lineOf(meta) !== line) {
      const b = await getBoard(owner, id); // with changes that were never sent, the upload itself sorts it out
      if (b && (b.gen || 0) === meta.syncedGen) { ask.push({ id, version: meta.version, line: lineOf(meta), access: meta.access }); metas.set(id, meta); }
    } else if (there.has(id) ? meta.gone : !meta.gone && !(Date.parse(meta.syncedAt) > asked)) { // saved while the list was on its way
      if (there.has(id)) await setMeta(owner, id, { ...meta, gone: undefined }); else await markGone(owner, id, meta);
    }
  }
  for (let i = 0; i < ask.length; i += 200) {
    const r = await http('/api/boards/compare', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ boards: ask.slice(i, i + 200) }) });
    if (r.status !== 200) return; // asked again at the next look
    for (const x of r.data.boards) {
      const meta = metas.get(x.id), editing = openEditors.has(x.id);
      if (x.do === 'same') await setMeta(owner, x.id, { ...meta, version: x.version, line: r.data.line });
      else if (x.do === 'send') { await setMeta(owner, x.id, { ...meta, resend: meta.syncedGen }); schedule(owner, x.id, 0); }
      else if (x.do === 'take' && !editing) await setMeta(owner, x.id, { ...meta, version: 0, line: r.data.line });
      else if (x.do === 'both' && !running.get(x.id)) await keepBoth(owner, x.id);
      else if (x.do === 'gone') await markGone(owner, x.id, { ...meta, line: r.data.line });
    }
  }
}

// Uploads every org-stored board with pending edits, then pulls. Called on start, when the
// connection returns and every minute while the app is open.
export async function syncAll(owner) {
  const boards = await listBoards(owner);
  for (const b of boards) {
    const full = await getBoard(owner, b.id);
    if (full?.storage === 'org') {
      const meta = await syncMeta(owner, b.id);
      if (meta.gone) emit(b.id, { state: 'failed', version: meta.version, error: GONE });
      else if ((full.gen || 0) !== meta.syncedGen || !meta.version || meta.resend === full.gen) schedule(owner, b.id, 100);
      else emit(b.id, { state: 'synced', version: meta.version });
    }
  }
  return pull(owner);
}

let started = null;
export function startSync(owner) {
  if (started === owner) return () => {};
  started = owner;
  const kick = () => syncAll(owner).catch(() => {});
  kick();
  const t = setInterval(kick, 60_000);
  window.addEventListener('online', kick);
  return () => { clearInterval(t); window.removeEventListener('online', kick); started = null; };
}

// Boards that are on this device and nowhere else, and could be kept in the cloud as well.
export const onlyHere = (boards) => (boards || []).filter((b) => b.storage !== 'org' && b.remoteAccess !== 'view' && !b.marking);
export async function keepAllInCloud(owner, list) {
  for (const { id } of list) {
    if (openEditors.has(id)) continue;
    const b = await getBoard(owner, id);
    if (!b) continue;
    b.storage = 'org';
    await checkpoint(b);
    schedule(owner, id, 0);
  }
}

// Turns server storage on or off for one board. Off keeps the server copy until deleted.
export async function setStorage(owner, board, on) {
  board.storage = on ? 'org' : 'device';
  const meta = await syncMeta(owner, board.id);
  if (on && meta.gone) await setMeta(owner, board.id, { version: 0, syncedGen: 0 }); // as a new one
  if (on) schedule(owner, board.id, 0);
  else emit(board.id, { state: 'saved-local', error: null });
}

export async function versions(id) {
  const r = await http(`/api/boards/${encodeURIComponent(id)}`);
  if (r.offline) throw new Error('Version history needs a connection.');
  if (r.status === 404) return { board: null, versions: [] };
  if (r.status !== 200) throw new Error(r.data?.message || 'Could not load versions.');
  return r.data;
}

// Restores a server version as the newest version, then reloads it on this device.
export async function restoreVersion(owner, id, version) {
  const meta = await syncMeta(owner, id);
  const editor = openEditors.get(id);
  if (editor) await editor.flush();
  const local = await getBoard(owner, id);
  if ((local?.gen || 0) !== meta.syncedGen) throw new Error(`This device has edits that are not saved there yet. Wait until it says ${STATE_LABEL.synced}, then restore.`);
  const r = await http(`/api/boards/${encodeURIComponent(id)}/restore`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ version, baseVersion: meta.version, opId: uid('op') + '-restore' }),
  });
  if (r.offline) throw new Error('Restoring needs a connection.');
  if (r.status !== 200) throw new Error(r.data?.message || 'Restore failed.');
  editor?.freeze();
  const { version: v, line, held } = await importRemote(owner, id, r.data.version);
  await setMeta(owner, id, { version: v, line, syncedGen: 1, held });
  emit(id, { state: 'synced', version: v, error: null });
  editor?.reload();
  return v;
}

// Remembers that a synced board was removed from this device only, so pulls skip it.
export async function forgetLocally(owner, id) {
  const meta = await syncMeta(owner, id);
  await setMeta(owner, id, { ...meta, localDeleted: true });
  status.delete(id);
}

export async function deleteRemote(id) {
  const r = await http(`/api/boards/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (r.offline) throw new Error('Deleting the server copy needs a connection.');
  if (r.status !== 200 && r.status !== 404) throw new Error(r.data?.message || 'Delete failed.');
}
