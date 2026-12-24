// After the server went back to an older copy: what each device does with the boards it had saved since.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeOwner, makeMember } from '../helpers.js';
import { newBoard } from '../../shared/board-model.js';
import { writePackage, readPackage } from '../../shared/package.js';
import { startLine } from '../../server/lines.js';

let srv, admin, teacher, colleague;
before(async () => {
  srv = await startServer();
  ({ c: admin } = await makeOwner(srv, 'line-org', 'owner@line.test'));
  ({ c: teacher } = await makeMember(srv, admin, { email: 'meera@line.test', memberId: 'T-1', role: 'teacher', displayName: 'Meera' }));
  ({ c: colleague } = await makeMember(srv, admin, { email: 'ravi@line.test', memberId: 'T-2', role: 'teacher', displayName: 'Ravi' }));
});
after(async () => { await srv.close(); });

let n = 0;
const pkg = (b, text) => { b.panes[0].pages[0].objects = [{ id: 'o_000001', type: 'text', x: 10, y: 10, w: 200, h: 40, text, color: '#223F86', size: 24 }]; return writePackage(b, {}); };
const put = async (c, b, text, base, line, same) => c.putBytes(`/api/boards/${b.id}/package`, await pkg(b, text), { 'x-bb-base-version': String(base), 'x-bb-op': `op-line-${String(n += 1).padStart(6, '0')}`, ...(line ? { 'x-bb-line': line } : {}), ...(same ? { 'x-bb-same': '1' } : {}) });
const head = async (c, b) => (await readPackage((await c.getBytes(`/api/boards/${b.id}/versions/head/package`)).bytes)).board.panes[0].pages[0].objects[0].text;
const ask = async (c, b, version, line, access) => { const r = await c.post('/api/boards/compare', { boards: [{ id: b.id, version, line, access }] }); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data.boards[0]; };
const line = async () => (await teacher.get('/api/boards')).data.line;

// The server as it was at version `to` of a board, or without it: what restoring yesterday's backup does.
function goBack(b, to) {
  const { db } = srv;
  for (const t of ['board_media', 'board_versions']) db.prepare(`DELETE FROM ${t} WHERE board_id = ? AND version > ?`).run(b.id, to);
  if (to) db.prepare('UPDATE boards SET head_version = ? WHERE id = ?').run(to, b.id);
  else for (const t of ['board_grants', 'board_lines', 'boards']) db.prepare(`DELETE FROM ${t} WHERE ${t === 'boards' ? 'id' : 'board_id'} = ?`).run(b.id);
  startLine(db);
}
async function saved(count, title = 'Lesson') {
  const b = newBoard({ title }), l = await line();
  for (let v = 0; v < count; v++) assert.equal((await put(teacher, b, `v${v + 1}`, v, l)).data.version, v + 1);
  return { b, l };
}

test('the newest device sends its work again, and the others take it', async () => {
  const { b, l } = await saved(4);
  goBack(b, 2);
  assert.notEqual(await line(), l);
  assert.deepEqual(await ask(teacher, b, 2, l), { id: b.id, do: 'same', version: 2 });
  assert.equal((await ask(teacher, b, 4, l)).do, 'send');
  const sent = await put(teacher, b, 'v4', 4, l, true);
  assert.equal(sent.status, 201, JSON.stringify(sent.data)); assert.equal(sent.data.version, 3); assert.equal(sent.data.line, await line());
  assert.equal(await head(teacher, b), 'v4');
  // Another device has version 3 of before, an older state than what is version 3 now.
  assert.equal((await ask(teacher, b, 3, l)).do, 'take');
  assert.deepEqual(await ask(teacher, b, 4, l), { id: b.id, do: 'same', version: 3 });
  // One that wrote on from version 4 of before carries on where it was.
  assert.equal((await put(teacher, b, 'v4 and more', 4, l)).data.version, 4);
});

test('an older device that comes first is overtaken by a newer one', async () => {
  const { b, l } = await saved(5);
  goBack(b, 2);
  assert.equal((await put(teacher, b, 'v3', 3, l, true)).data.version, 3);
  assert.equal((await ask(teacher, b, 5, l)).do, 'send');
  assert.equal((await put(teacher, b, 'v5', 5, l, true)).data.version, 4);
  assert.equal(await head(teacher, b), 'v5');
});

test('work that went two ways is never joined or dropped', async () => {
  const { b, l } = await saved(4);
  goBack(b, 2);
  // Changed on a device that had version 3; another still holds version 4.
  assert.equal((await put(teacher, b, 'v3 and more', 3, l)).data.version, 3);
  assert.equal((await ask(teacher, b, 4, l)).do, 'both');
  assert.equal((await put(teacher, b, 'v4', 4, l, true)).status, 409);
  assert.equal((await put(teacher, b, 'v2 and more', 2, l)).status, 409);
  assert.equal(await head(teacher, b), 'v3 and more');
  // Someone wrote on the restored version before the newer device came back.
  const two = await saved(3); goBack(two.b, 1);
  assert.equal((await put(teacher, two.b, 'new after the restore', 1, await line())).data.version, 2);
  assert.equal((await ask(teacher, two.b, 3, two.l)).do, 'both');
});

test('a board made after the backup comes back to its owner, not to whoever it was shared with', async () => {
  const { b, l } = await saved(2);
  goBack(b, 0);
  assert.equal((await ask(colleague, b, 2, l, 'edit')).do, 'wait');
  assert.equal((await ask(teacher, b, 2, l)).do, 'send');
  assert.equal((await put(teacher, b, 'v2', 2, l, true)).data.version, 1);
  assert.equal(await head(teacher, b), 'v2');
  assert.deepEqual(await ask(colleague, b, 2, l, 'edit'), { id: b.id, do: 'gone' }, 'and nothing more is said to someone without access');
  assert.equal((await put(colleague, b, 'mine now', 2, l)).status, 404);
});

test('a board deleted before the backup stays deleted; a viewer sends nothing', async () => {
  const { b, l } = await saved(2);
  await teacher.del(`/api/boards/${b.id}`);
  startLine(srv.db);
  assert.equal((await ask(teacher, b, 2, l)).do, 'gone');
  const r = await put(teacher, b, 'v2', 2, l, true);
  assert.equal(r.status, 409); assert.equal(r.data.headVersion, 0);

  const two = await saved(3);
  await teacher.post(`/api/boards/${two.b.id}/grants`, { memberId: 'T-2', access: 'view' });
  goBack(two.b, 2);
  assert.equal((await ask(colleague, two.b, 3, two.l, 'view')).do, 'wait');
});

test('going back twice, and a line this server never knew', async () => {
  const { b, l } = await saved(4);
  goBack(b, 2); await put(teacher, b, 'v4', 4, l, true); const second = await line();
  startLine(srv.db); // the second backup held all of that
  assert.deepEqual(await ask(teacher, b, 4, l), { id: b.id, do: 'same', version: 3 });
  assert.deepEqual(await ask(teacher, b, 3, second), { id: b.id, do: 'same', version: 3 });
  assert.equal((await ask(teacher, b, 9, 'from-another-server')).do, 'both');
  assert.equal((await put(teacher, b, 'x', 3, 'bad line!')).status, 400);
  assert.equal((await teacher.post('/api/boards/compare', { boards: [{ id: b.id, version: 0, line: l }] })).status, 400);
});

test('an app from before this carries on as it did', async () => {
  const b = newBoard({ title: 'Older app' });
  assert.equal((await put(teacher, b, 'one', 0)).data.version, 1);
  assert.equal((await put(teacher, b, 'two', 1)).data.version, 2);
  assert.equal((await put(teacher, b, 'late', 1)).status, 409);
});
