// Work given to a class, on this device: what the server says about it, the board someone does it on,
// and the copy a teacher writes on. The list a student sees is kept here too, so that work already
// started can be carried on without a connection.
import { useCallback, useEffect, useState } from 'react';
import { api, get, post, put, ApiError } from './api.js';
import { deviceId } from './device.js';
import { kvGet, kvSet, getBoard, checkpoint, clearJournal, deleteBoard, putMedia } from './idb.js';
import { summarise } from './boards.js';
import { pull } from './sync.js';
import { ALONE } from '../edition.js';
import { can } from '@shared/roles.js';
import { readPackage, sha256, MIME } from '@shared/package.js';
import { clone, uid } from '@shared/board-model.js';
import { RECEIVES } from '@shared/assignments.js';

const at = (...parts) => `/api/${parts.map(encodeURIComponent).join('/')}`;
const corporate = (u) => (u.profile?.workspace || u.workspaces[0]) === 'corporate';
export const givesWork = (u) => !ALONE && can(u, 'session.run') && !corporate(u);
export const getsWork = (u) => !ALONE && RECEIVES.includes(u.role) && !corporate(u);

// ---------- packages ----------
async function send(path, blob) {
  let res;
  try { res = await fetch(path, { method: 'PUT', credentials: 'same-origin', body: blob, headers: { 'content-type': MIME, 'x-bright-board': '1', 'x-bb-device': deviceId() } }); }
  catch { throw new ApiError(0, 'offline', 'You appear to be offline. Nothing was sent.'); }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error || 'error', data?.message || `The board could not be sent (${res.status}).`, data);
  return data;
}
export async function fetchPackage(path) {
  let res;
  try { res = await fetch(path, { credentials: 'same-origin', headers: { 'x-bright-board': '1', 'x-bb-device': deviceId() } }); }
  catch { throw new ApiError(0, 'offline', 'This needs a connection.'); }
  if (!res.ok) { const d = await res.json().catch(() => null); throw new ApiError(res.status, d?.error || 'error', d?.message || 'It could not be opened.', d); }
  return readPackage(new Uint8Array(await res.arrayBuffer()));
}
// Keeps what came in a package as a board of this person's.
async function keep(owner, { board, media }, extra) {
  for (const [hash, m] of media) await putMedia(owner, hash, new Blob([m.bytes], { type: m.mime }), { name: m.name, mime: m.mime, size: m.bytes.byteLength });
  const now = new Date().toISOString();
  const b = { ...board, ...extra, owner, gen: 1, seq: 0, createdAt: now, updatedAt: now, paneSummary: summarise(board) };
  try { b.thumbnail = (await import('../board/exports.js')).thumbnailOf(b); } catch { /* it gets one when it is next saved */ }
  await clearJournal(b.id);
  await checkpoint(b);
  return b;
}

// ---------- for a teacher ----------
export const paths = {
  sheet: (a) => at('assignments', a, 'sheet'), work: (a, who) => at('assignments', a, 'work', who),
  file: (a, who, n) => at('assignments', a, 'work', who, 'files', n), marked: (a, who) => at('assignments', a, 'work', who, 'marked'),
  mySheet: (a) => at('work', a, 'sheet'), myFile: (a, n) => at('work', a, 'files', n), myMarked: (a) => at('work', a, 'marked'),
};
export const listAssignments = async () => (await get('/api/assignments')).assignments;
export const listClasses = async () => (await get('/api/assignments/classes')).classes;
export const getAssignment = (id) => get(at('assignments', id));
export const changeAssignment = (id, fields) => api(at('assignments', id), { method: 'PATCH', body: fields });
export const removeAssignment = (id) => api(at('assignments', id), { method: 'DELETE', body: {} });
export const getWork = (id, who) => get(paths.work(id, who));
export const saveMark = (id, who, mark) => put(`${paths.work(id, who)}/mark`, mark);
export const returnWork = (id, who, mark) => post(`${paths.work(id, who)}/return`, mark);

// What goes with the work: one page of a board, or all of it, as a copy with a name of its own.
export function sheetOf(board, page) {
  const b = clone(board);
  b.id = uid('bb');
  for (const k of ['marking', 'thumbnail', 'backup', 'remoteAccess', 'author']) delete b[k];
  if (page) {
    const pane = b.panes.find((p) => p.id === page.pane);
    pane.pages = [pane.pages[page.index]]; pane.page = 0;
    b.panes = [pane]; b.layout = { ...b.layout, kind: 'single', order: [pane.id], active: pane.id, maximised: null };
  }
  b.panes = b.panes.filter((p) => p.type !== 'empty');
  return b;
}

// Saves the work, its board and, if asked, gives it out. made.id remembers the draft, so that trying
// again after a failure carries on with it rather than making a second one.
export async function giveWork(owner, fields, { sheet, made, open }) {
  if (made.id) await changeAssignment(made.id, fields);
  else made.id = (await post('/api/assignments', fields)).assignment.id;
  if (sheet === null) await api(paths.sheet(made.id), { method: 'DELETE', body: {} });
  else if (sheet) await send(paths.sheet(made.id), await (await import('../board/exports.js')).buildPackage(sheet, owner, { audience: 'student' }));
  return open ? changeAssignment(made.id, { status: 'open' }) : getAssignment(made.id);
}

// The copy a teacher writes on. The student's own board is never opened for writing: this is a copy of
// what was handed in, kept on this device until it is put back with the work.
const copyId = (a, who) => `mk_${a}_${who}`.slice(0, 64);
export async function openMarking(owner, { assignment, person, marked }) {
  const id = copyId(assignment.id, person.id), here = await getBoard(owner, id);
  if (here && here.marking?.number === person.tries) return id; // carried on where it was left
  const p = await fetchPackage(marked ? paths.marked(assignment.id, person.id) : paths.file(assignment.id, person.id, person.tries));
  for (const x of p.board.panes) delete x.locked; // locked for the student, not for the one who marks it
  await keep(owner, p, { id, title: `${assignment.title} · ${person.name}`.slice(0, 120), storage: 'device', marking: { assignment: assignment.id, user: person.id, name: person.name, number: person.tries } });
  return id;
}
// Written on this device and not with the work yet?
export async function markingHere(owner, a, person) {
  const b = await getBoard(owner, copyId(a, person.id));
  return !!b && b.marking?.number === person.tries && b.seq > 0;
}
export async function putMarking(owner, a, person) {
  const b = await getBoard(owner, copyId(a, person.id));
  if (!b) return null;
  let r = null;
  if (b.seq > 0 && b.marking?.number === person.tries) {
    const blob = await (await import('../board/exports.js')).buildPackage(b, owner, { audience: 'student' });
    r = await send(`${paths.marked(a, person.id)}?number=${person.tries}`, blob);
  }
  await deleteBoard(owner, b.id);
  return r;
}
export async function dropMarking(owner, a, person) {
  await deleteBoard(owner, copyId(a, person.id));
  return api(paths.marked(a, person.id), { method: 'DELETE', body: {} });
}

// ---------- for the one who does it ----------
const listKey = (owner) => `work:${owner}`, answerKey = (owner, id) => `answer:${owner}:${id}`;
const listeners = new Set();
export const keptWork = async (owner) => (await kvGet(listKey(owner)).catch(() => null)) || [];
async function took(owner, w) { // one answer from the server goes into the list kept here
  const list = await keptWork(owner);
  await kvSet(listKey(owner), list.some((x) => x.id === w.id) ? list.map((x) => (x.id === w.id ? w : x)) : [w, ...list]);
  for (const f of listeners) f();
  return w;
}
// The work of one person: what is kept here at once, then what the server says. work is null until either is known.
export function useMyWork(u, offline) {
  const [s, setS] = useState({ work: null, error: '' });
  const load = useCallback(async () => {
    if (!getsWork(u) || offline) return;
    try { const { work } = await get('/api/work'); await kvSet(listKey(u.id), work).catch(() => {}); setS({ work, error: '' }); }
    catch (e) { setS((x) => ({ work: x.work || [], error: e.code === 'offline' ? '' : e.message })); }
  }, [u.id, offline]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!getsWork(u)) return undefined;
    let on = true;
    const kept = () => keptWork(u.id).then((work) => on && setS((x) => ({ ...x, work: work.length || offline || x.work ? work : null })));
    kept().then(load); listeners.add(kept);
    const back = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', back); const t = setInterval(back, 60_000);
    return () => { on = false; listeners.delete(kept); document.removeEventListener('visibilitychange', back); clearInterval(t); };
  }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...s, load };
}
// The typed answer: as it is on this device, or as it was last handed in.
export const getAnswer = async (owner, w) => (await kvGet(answerKey(owner, w.id)).catch(() => undefined)) ?? w.handedIn?.answer ?? '';
export const keepAnswer = (owner, w, text) => kvSet(answerKey(owner, w.id), text);

// The board the work is done on: the one here, the one saved from another device, what was last handed
// in, or a fresh copy of the teacher's board, in that order. Nothing already written is started over.
export async function openWorkBoard(me, w) {
  const u = me.user;
  if (w.boardId && await getBoard(u.id, w.boardId)) return w.boardId;
  const org = u.permissions?.includes('storage.org');
  const now = await took(u.id, (await post(at('work', w.id, 'start'))).work);
  if (org) await pull(u.id).catch(() => {});
  if (await getBoard(u.id, now.boardId)) return now.boardId;
  const extra = { id: now.boardId, title: now.title, storage: org && u.profile?.saveDestination === 'organisation' ? 'org' : 'device', workspace: 'education' };
  const from = now.handedIn?.board ? paths.myFile(w.id, now.handedIn.number) : now.sheet ? paths.mySheet(w.id) : null;
  if (from) await keep(u.id, await fetchPackage(from), extra);
  else { const { newBoard } = await import('@shared/board-model.js'); await keep(u.id, { board: newBoard({ title: now.title, workspace: 'education', layout: 'single', owner: u.id }), media: new Map() }, extra); }
  return now.boardId;
}
const written = (b) => !!b?.panes.some((p) => (p.type === 'board' ? p.pages.some((x) => x.objects.length) : p.type !== 'empty'));
// What would be handed in now.
export async function readyToHand(owner, w) {
  const b = w.boardId && await getBoard(owner, w.boardId);
  return { board: written(b) ? b : null, answer: (await getAnswer(owner, w)).trim() };
}
export async function handIn(owner, w) {
  const { board, answer } = await readyToHand(owner, w);
  // The same work sent twice, because the answer to the first was lost on its way, is still one.
  const opId = `h${w.tries}-${await sha256(new TextEncoder().encode(JSON.stringify([board?.panes, board?.layout, answer])))}`;
  const sent = board ? (await send(at('work', w.id, 'board'), await (await import('../board/exports.js')).buildPackage(board, owner, { audience: 'student' }))).sent : null;
  const { work } = await post(at('work', w.id, 'hand-in'), { opId, answer, sent });
  return took(owner, work);
}
