// A person's own Google Drive or OneDrive. A board goes to a drive only when that board has been
// told to (board.backup), either by hand or because the person chose a drive for new boards.
import { useEffect, useState } from 'react';
import { get, post, ApiError } from './api.js';
import { deviceId } from './device.js';
import { kvGet, kvSet, getBoard } from './idb.js';
import { buildPackage, safeName } from '../board/exports.js';
import { openPackage } from './boards.js';

export const DRIVES = { google: 'Google Drive', microsoft: 'OneDrive' };
export const DESTINATION = { 'google-drive': 'google', onedrive: 'microsoft' };
export const listDrives = () => get('/api/drives').then((r) => r.drives);
export async function connectDrive(id, returnTo) { window.location.assign((await post(`/api/drives/${id}/connect`, { returnTo })).url); }
export const disconnectDrive = (id) => post(`/api/drives/${id}/disconnect`);
export const driveFiles = (id) => get(`/api/drives/${id}/files`).then((r) => r.files);
export const boardFile = (id, boardId) => get(`/api/drives/${id}/boards/${encodeURIComponent(boardId)}`).then((r) => r.file);

const state = new Map(), listeners = new Set();
const setState = (boardId, s) => { state.set(boardId, s); for (const f of listeners) f(); };
export const backupState = (boardId) => state.get(boardId) || null;
export function useBackups() { const [, tick] = useState(0); useEffect(() => { const f = () => tick((n) => n + 1); listeners.add(f); return () => listeners.delete(f); }, []); return backupState; }

async function sendPiece(url, body) {
  let res;
  try { res = await fetch(url, { method: 'PUT', body, credentials: 'same-origin', headers: { 'content-type': 'application/octet-stream', 'x-bright-board': '1', 'x-bb-device': deviceId() } }); }
  catch { throw new ApiError(0, 'offline', 'The connection dropped.'); }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error || 'error', data?.message || 'The drive did not answer.', data);
  return data;
}
const temporary = (e) => e.status === 0 || e.status >= 500 || e.status === 429;
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

const running = new Map();
// Saves one board. After a dropped connection it asks the drive what arrived and carries on.
export function saveToDrive(user, board, drive, { mode = 'save' } = {}) {
  const key = `${drive}:${board.id}`;
  if (running.has(key)) return running.get(key);
  const p = (async () => {
    setState(board.id, { state: 'saving', drive, progress: 0 });
    try {
      const stamp = board.updatedAt;
      const blob = await buildPackage(board, user.id, { author: user.profile?.preferredName || user.displayName });
      const begun = await post(`/api/drives/${drive}/uploads`, { boardId: board.id, name: safeName(board.title), size: blob.size, mode });
      const url = `/api/drives/${drive}/uploads/${begun.upload}`;
      let at = 0, tries = 0, r;
      while (!r?.done) {
        try { r = await sendPiece(`${url}?offset=${at}`, blob.slice(at, at + begun.piece)); tries = 0; }
        catch (e) {
          if (!temporary(e) || ++tries > 4) throw e;
          await pause(400 * 2 ** tries);
          r = await get(url).catch((x) => { if (temporary(x)) return { sent: at }; throw x; });
        }
        if (!r.done) at = r.sent;
        setState(board.id, { state: 'saving', drive, progress: r.done ? 1 : at / blob.size });
      }
      await kvSet(`drive:${user.id}:${board.id}`, { drive, stamp }).catch(() => {});
      setState(board.id, { state: 'saved', drive, file: r.file });
      return r.file;
    } catch (e) { setState(board.id, { state: 'failed', drive, code: e.code, error: e.message }); throw e; }
  })().finally(() => running.delete(key));
  running.set(key, p);
  return p;
}

// Runs when a board is closed: only for boards told to keep a drive copy, and only if changed.
export async function backupIfDue(user, boardId) {
  const b = await getBoard(user.id, boardId);
  if (!b?.backup || !DRIVES[b.backup]) return;
  const last = await kvGet(`drive:${user.id}:${boardId}`).catch(() => null);
  if (last?.drive === b.backup && last.stamp === b.updatedAt) return;
  await saveToDrive(user, b, b.backup);
}

export async function openFromDrive(user, drive, file) {
  const res = await fetch(`/api/drives/${drive}/files/${encodeURIComponent(file.id)}`, { credentials: 'same-origin', headers: { 'x-bright-board': '1', 'x-bb-device': deviceId() } }).catch(() => { throw new ApiError(0, 'offline', 'You appear to be offline.'); });
  if (!res.ok) { const d = await res.json().catch(() => null); throw new ApiError(res.status, d?.error, d?.message || 'That file could not be opened.'); }
  const board = await openPackage(user.id, new File([await res.blob()], file.name));
  // Later saves of this board go back to the same file.
  await post(`/api/drives/${drive}/boards/${encodeURIComponent(board.id)}/link`, { fileId: file.id }).catch(() => {});
  return board;
}

const RETURN = {
  declined: 'The drive was not connected.', scope: 'Bright Board needs the file permission to save there. Connect again and leave it ticked.',
  bad_state: 'That took too long or was started by someone else. Connect again.', drive_policy: 'Your organisation has turned off saving to personal drives.',
};
// What came back from the drive's consent screen, if we have just returned from it.
export function driveReturn() {
  const q = new URLSearchParams(window.location.search), id = q.get('drive');
  if (!DRIVES[id]) return null;
  const err = q.get('drive_error');
  return { drive: id, ok: !err, text: err ? RETURN[err] || `${DRIVES[id]} could not be connected. Try again.` : q.get('drive_changed') ? `${DRIVES[id]} is connected with a different account. Boards will be saved there as new files.` : `${DRIVES[id]} is connected` };
}
