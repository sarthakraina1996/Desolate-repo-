// The Astra library: only boards their owners added are searched, only for people who can open
// them now, never across organisations; passages follow new versions, revoked grants, removal
// and deletion. Files inside boards (PDF, Word, EPUB, workbook) are read on the server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, makeOwner, makeMember } from '../helpers.js';
import { newBoard } from '../../shared/board-model.js';
import { writePackage, sha256 } from '../../shared/package.js';

const SAMPLES = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../samples');
let srv; let owner; let tara; let ravi; let student; let other;
before(async () => {
  srv = await startServer();
  ({ c: owner } = await makeOwner(srv, 'lib-org', 'owner@lib.test', 'Olu'));
  ({ c: tara } = await makeMember(srv, owner, { email: 'tara@lib.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara' }));
  ({ c: ravi } = await makeMember(srv, owner, { email: 'ravi@lib.test', memberId: 'T-2', role: 'teacher', displayName: 'Ravi' }));
  ({ c: student } = await makeMember(srv, owner, { email: 'sam@lib.test', memberId: 'S-1', role: 'student', displayName: 'Sam' }));
  const { c: owner2 } = await makeOwner(srv, 'lib-other', 'owner@libother.test', 'Ola');
  ({ c: other } = await makeMember(srv, owner2, { email: 'oscar@libother.test', memberId: 'T-1', role: 'teacher', displayName: 'Oscar' }));
});
after(async () => { await srv.close(); });

const text = (t) => ({ id: 'o_' + Math.random().toString(36).slice(2, 10), type: 'text', x: 10, y: 10, w: 400, h: 40, text: t, color: '#223F86', size: 24 });
async function filePane(name, type, mime) {
  const bytes = new Uint8Array(fs.readFileSync(path.join(SAMPLES, name)));
  const hash = await sha256(bytes);
  return { pane: { id: `p_${hash.slice(0, 8)}`, type, title: name, source: { hash, name, mime, size: bytes.length }, page: 0, annotations: {} }, media: [hash, { bytes, mime, name }] };
}
async function save(c, board, base, note) {
  board.panes[0].pages[0].objects = [text(note)];
  const media = new Map(board.extraMedia || []);
  const r = await c.putBytes(`/api/boards/${board.id}/package`, await writePackage(board, { media }), { 'x-bb-base-version': String(base), 'x-bb-op': `op-${board.id}-${base}-x` });
  assert.ok(r.status < 300, JSON.stringify(r.data));
  return r.data.version;
}
const idle = () => srv.app.locals.astra.library.idle();
const find = (c, prompt) => c.post('/api/astra/ask', { command: 'search', prompt, scope: { kind: 'library', label: 'Library' }, panes: [], sources: [] });
const passagesOf = (boardId) => srv.db.prepare('SELECT COUNT(*) n FROM astra_passages WHERE board_id = ?').get(boardId).n;

let optics;
test('a board is searched only after its owner adds it; files inside it are read on the server', async () => {
  optics = newBoard({ title: 'Optics unit' });
  const pdf = await filePane('Physics textbook.pdf', 'pdf', 'application/pdf');
  const docx = await filePane('Refraction worksheet.docx', 'document', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const xlsx = await filePane('Rollout budget.xlsx', 'workbook', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  optics.panes.push({ ...pdf.pane, pageCount: 3 }, docx.pane, xlsx.pane);
  optics.extraMedia = [pdf.media, docx.media, xlsx.media];
  await save(tara, optics, 0, 'Snell’s law links the angles of incidence and refraction.');

  let r = await find(tara, 'Snell refraction');
  assert.equal(r.status, 200);
  assert.equal(r.data.mode, 'empty', 'not in the library yet');

  const state = await tara.get(`/api/astra/library/${optics.id}`);
  assert.deepEqual([state.data.stored, state.data.inLibrary, state.data.canChange], [true, false, true]);
  r = await tara.put(`/api/astra/library/${optics.id}`, { include: true });
  assert.equal(r.status, 200);
  await idle();
  const list = (await tara.get('/api/astra/library')).data.boards;
  assert.equal(list.length, 1);
  assert.equal(list[0].status, 'ready', list[0].message);
  assert.ok(list[0].passages >= 6);

  r = await find(tara, 'Snell');
  assert.equal(r.data.mode, 'search');
  assert.equal(r.data.sources[0].board, optics.id);
  assert.match(r.data.sources[0].label, /^Optics unit › Whiteboard · page 1/);
  r = await find(tara, 'violet refractive index');
  assert.ok(r.data.sources.some((s) => s.kind === 'pdf' && /Physics textbook\.pdf · page \d/.test(s.label)), JSON.stringify(r.data.sources.map((s) => s.label)));
  r = await find(tara, 'worksheet concepts');
  assert.ok(r.data.sources.some((s) => s.kind === 'document'));
  r = await find(tara, 'Displays units rate');
  const cell = r.data.sources.find((s) => s.kind === 'workbook');
  assert.ok(cell && /!A\d+:[A-Z]+\d+$/.test(cell.range));
  const audit = srv.db.prepare("SELECT action FROM audit_events WHERE action LIKE 'astra.library%'").all();
  assert.deepEqual(audit.map((a) => a.action), ['astra.library.add']);
});

test('only people who can open the board find it, and a revoked grant takes effect at once', async () => {
  assert.equal((await find(ravi, 'Snell')).data.mode, 'empty');
  assert.equal((await ravi.get('/api/astra/library')).data.boards.length, 0);
  await tara.post(`/api/boards/${optics.id}/grants`, { memberId: 'T-2', access: 'view' });
  assert.equal((await find(ravi, 'Snell')).data.sources[0].board, optics.id);
  const r = await ravi.put(`/api/astra/library/${optics.id}`, { include: false });
  assert.equal(r.status, 403, 'only the owner decides');
  await tara.post(`/api/boards/${optics.id}/grants`, { memberId: 'T-2', access: 'none' });
  assert.equal((await find(ravi, 'Snell')).data.mode, 'empty');
});

test('another organisation never sees the library; students and a switched-off organisation are refused', async () => {
  assert.equal((await find(other, 'Snell')).data.mode, 'empty');
  assert.equal((await other.get(`/api/astra/library/${optics.id}`)).data.stored, false);
  assert.equal((await other.put(`/api/astra/library/${optics.id}`, { include: true })).status, 404);
  assert.equal((await find(student, 'Snell')).status, 403);
  await owner.put('/api/admin/settings', { astraLibrary: false });
  const r = await find(tara, 'Snell');
  assert.equal(r.status, 403);
  assert.equal(r.data.error, 'library_off');
  await owner.put('/api/admin/settings', { astraLibrary: true });
});

test('a new version replaces the passages; removal and deletion take them out', async () => {
  await save(tara, optics, 1, 'Total internal reflection happens above the critical angle.');
  await idle();
  assert.equal((await find(tara, 'critical angle')).data.sources[0].board, optics.id);
  assert.equal((await find(tara, 'Snell')).data.mode, 'empty', 'the old board text is gone');
  assert.equal((await tara.get('/api/astra/library')).data.boards[0].indexedVersion, 2);

  await tara.put(`/api/astra/library/${optics.id}`, { include: false });
  assert.equal(passagesOf(optics.id), 0);
  assert.equal((await find(tara, 'critical angle')).data.mode, 'empty');

  await tara.put(`/api/astra/library/${optics.id}`, { include: true });
  await idle();
  assert.ok(passagesOf(optics.id) > 0);
  await tara.del(`/api/boards/${optics.id}`);
  assert.equal(passagesOf(optics.id), 0);
  assert.equal((await tara.get('/api/astra/library')).data.boards.length, 0);
});

test('Hindi text in a library board is found by Hindi words', async () => {
  const b = newBoard({ title: 'प्रकाश' });
  await save(tara, b, 0, 'प्रकाश का अपवर्तन तब होता है जब प्रकाश एक माध्यम से दूसरे में जाता है।');
  await tara.put(`/api/astra/library/${b.id}`, { include: true });
  await idle();
  const r = await find(tara, 'अपवर्तन');
  assert.equal(r.data.sources[0]?.board, b.id, JSON.stringify(r.data));
});
