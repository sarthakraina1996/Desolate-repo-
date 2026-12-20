// Organisation storage: versioned uploads, conflicts, idempotent retries, restore, quotas,
// grants and tenant isolation. Packages are real .brightboard files built with the shared writer.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeOwner, makeMember } from '../helpers.js';
import { newBoard } from '../../shared/board-model.js';
import { writePackage, readPackage, sha256 } from '../../shared/package.js';

let srv;
let admin;
let teacher;
before(async () => {
  srv = await startServer();
  ({ c: admin } = await makeOwner(srv, 'store-org', 'owner@store.test'));
  ({ c: teacher } = await makeMember(srv, admin, { email: 'meera@store.test', memberId: 'T-1', role: 'teacher', displayName: 'Meera' }));
});
after(async () => { await srv.close(); });

async function pkg(board, note = '') {
  board.panes[0].pages[0].objects = note ? [{ id: 'o_' + note.length.toString().padStart(6, '0'), type: 'text', x: 10, y: 10, w: 200, h: 40, text: note, color: '#223F86', size: 24 }] : [];
  return writePackage(board, {});
}
const put = (c, id, bytes, base, op) => c.putBytes(`/api/boards/${id}/package`, bytes, { 'x-bb-base-version': String(base), 'x-bb-op': op });

test('first save creates version 1; the next save needs that base', async () => {
  const b = newBoard({ title: 'Optics' });
  const r1 = await put(teacher, b.id, await pkg(b, 'one'), 0, 'op-first-0001');
  assert.equal(r1.status, 201, JSON.stringify(r1.data));
  assert.equal(r1.data.version, 1);
  const r2 = await put(teacher, b.id, await pkg(b, 'two'), 1, 'op-second-0002');
  assert.equal(r2.data.version, 2);

  const list = await teacher.get('/api/boards');
  const row = list.data.boards.find((x) => x.id === b.id);
  assert.equal(row.headVersion, 2);
  assert.equal(row.title, 'Optics');
  assert.equal(row.access, 'owner');
  assert.ok(list.data.usage.usedBytes > 0);

  const head = await teacher.getBytes(`/api/boards/${b.id}/versions/head/package`);
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('x-bb-version'), '2');
  const back = await readPackage(head.bytes);
  assert.equal(back.board.panes[0].pages[0].objects[0].text, 'two');
});

test('a retried upload with the same op ID does not create another version', async () => {
  const b = newBoard({ title: 'Retry' });
  const bytes = await pkg(b, 'x');
  const a = await put(teacher, b.id, bytes, 0, 'op-retry-00001');
  const again = await put(teacher, b.id, bytes, 0, 'op-retry-00001');
  assert.equal(a.status, 201);
  assert.equal(again.status, 200);
  assert.equal(again.data.version, 1);
  assert.equal(again.data.duplicate, true);
  const d = await teacher.get(`/api/boards/${b.id}`);
  assert.equal(d.data.versions.length, 1);
});

test('concurrent saves: the second device gets a conflict with the current head', async () => {
  const b = newBoard({ title: 'Two devices' });
  await put(teacher, b.id, await pkg(b, 'base'), 0, 'op-base-000001');
  const laptop = await put(teacher, b.id, await pkg(b, 'laptop'), 1, 'op-laptop-0001');
  assert.equal(laptop.data.version, 2);
  const panel = await put(teacher, b.id, await pkg(b, 'panel'), 1, 'op-panel-00001');
  assert.equal(panel.status, 409);
  assert.equal(panel.data.error, 'conflict');
  assert.equal(panel.data.headVersion, 2);
  // The laptop's version is untouched.
  const head = await readPackage((await teacher.getBytes(`/api/boards/${b.id}/versions/head/package`)).bytes);
  assert.equal(head.board.panes[0].pages[0].objects[0].text, 'laptop');
});

test('restore makes an old version the newest without rewriting history', async () => {
  const b = newBoard({ title: 'History' });
  await put(teacher, b.id, await pkg(b, 'v1'), 0, 'op-hist-000001');
  await put(teacher, b.id, await pkg(b, 'v2'), 1, 'op-hist-000002');
  const r = await teacher.post(`/api/boards/${b.id}/restore`, { version: 1, baseVersion: 2, opId: 'op-hist-restore' });
  assert.equal(r.data.version, 3);
  const stale = await teacher.post(`/api/boards/${b.id}/restore`, { version: 1, baseVersion: 2, opId: 'op-hist-restore-2' });
  assert.equal(stale.status, 409);
  const d = await teacher.get(`/api/boards/${b.id}`);
  assert.deepEqual(d.data.versions.map((v) => v.version), [3, 2, 1]);
  assert.equal(d.data.versions[0].note, 'Restored from version 1');
  const head = await readPackage((await teacher.getBytes(`/api/boards/${b.id}/versions/head/package`)).bytes);
  assert.equal(head.board.panes[0].pages[0].objects[0].text, 'v1');
});

test('invalid, mismatched and oversized uploads are refused', async () => {
  const b = newBoard({ title: 'Bad' });
  const junk = await put(teacher, b.id, new TextEncoder().encode('not a zip'), 0, 'op-junk-000001');
  assert.equal(junk.status, 400);
  assert.equal(junk.data.error, 'bad_package');
  const other = newBoard({ title: 'Other' });
  const mismatch = await put(teacher, b.id, await pkg(other), 0, 'op-mismatch-01');
  assert.equal(mismatch.data.error, 'id_mismatch');
  const noOp = await teacher.putBytes(`/api/boards/${b.id}/package`, await pkg(b), { 'x-bb-base-version': '0' });
  assert.equal(noOp.status, 400);
  const badId = await put(teacher, '../../etc', await pkg(b), 0, 'op-badid-00001');
  assert.ok([400, 404].includes(badId.status));
});

test('quota: a member over their storage limit is refused with 507', async () => {
  const { c: small } = await makeMember(srv, admin, { email: 'small@store.test', memberId: 'S-1', role: 'student', storageLimitMb: 1 });
  const b = newBoard({ title: 'Big' });
  // Random bytes do not compress, so the package really is over a megabyte.
  const photo = new Uint8Array(1_200_000);
  for (let i = 0; i < photo.length; i += 65536) crypto.getRandomValues(photo.subarray(i, i + 65536));
  const hash = await sha256(photo);
  b.panes[0].pages[0].objects = [{ id: 'o_img0001', type: 'image', media: hash, x: 0, y: 0, w: 100, h: 100 }];
  const bytes = await writePackage(b, { media: new Map([[hash, { bytes: photo, mime: 'image/png', name: 'photo.png' }]]) });
  assert.ok(bytes.length > 1024 * 1024);
  const r = await put(small, b.id, bytes, 0, 'op-quota-00001');
  assert.equal(r.status, 507, JSON.stringify(r.data));
  assert.equal(r.data.error, 'quota_exceeded');
});

test('grants: a viewer can read but not save; access can be withdrawn', async () => {
  const { c: viewer } = await makeMember(srv, admin, { email: 'ravi@store.test', memberId: 'T-2', role: 'teacher', displayName: 'Ravi' });
  const b = newBoard({ title: 'Shared' });
  await put(teacher, b.id, await pkg(b, 'hello'), 0, 'op-share-00001');
  assert.equal((await viewer.get(`/api/boards/${b.id}`)).status, 404);
  assert.equal((await teacher.post(`/api/boards/${b.id}/grants`, { memberId: 'T-2', access: 'view' })).status, 200);
  const seen = await viewer.get('/api/boards');
  assert.equal(seen.data.boards.find((x) => x.id === b.id).access, 'view');
  assert.equal(seen.data.boards.find((x) => x.id === b.id).owner, 'Meera');
  assert.equal((await viewer.getBytes(`/api/boards/${b.id}/versions/1/package`)).status, 200);
  const write = await put(viewer, b.id, await pkg(b, 'mine'), 1, 'op-share-00002');
  assert.equal(write.status, 403);
  // Only the owner shares or deletes.
  assert.equal((await viewer.post(`/api/boards/${b.id}/grants`, { memberId: 'T-1', access: 'edit' })).status, 404);
  assert.equal((await viewer.del(`/api/boards/${b.id}`)).status, 403);
  await teacher.post(`/api/boards/${b.id}/grants`, { memberId: 'T-2', access: 'none' });
  assert.equal((await viewer.get(`/api/boards/${b.id}`)).status, 404);
});

test('another organisation cannot read, overwrite or list a board by guessing its ID', async () => {
  const { c: other } = await makeOwner(srv, 'store-other', 'owner@other.test');
  const b = newBoard({ title: 'Private' });
  await put(teacher, b.id, await pkg(b, 'secret'), 0, 'op-iso-000001');
  assert.equal((await other.get(`/api/boards/${b.id}`)).status, 404);
  assert.equal((await other.getBytes(`/api/boards/${b.id}/versions/head/package`)).status, 404);
  assert.ok(!(await other.get('/api/boards')).data.boards.some((x) => x.id === b.id));
  // Granting across organisations fails: the member ID is looked up in the owner's tenant only.
  assert.equal((await teacher.post(`/api/boards/${b.id}/grants`, { memberId: 'ADMIN-0001', access: 'view' })).status, 200);
  const otherOwner = srv.db.prepare("SELECT u.id FROM users u JOIN tenants t ON t.id = u.tenant_id WHERE t.code = 'store-other'").get();
  assert.equal(srv.db.prepare('SELECT COUNT(*) n FROM board_grants WHERE user_id = ?').get(otherOwner.id).n, 0);
  // Their upload under the same ID lands in their own tenant and leaves ours untouched.
  const theirs = await put(other, b.id, await pkg(b, 'theirs'), 0, 'op-iso-000002');
  assert.equal(theirs.status, 201);
  const ours = await readPackage((await teacher.getBytes(`/api/boards/${b.id}/versions/head/package`)).bytes);
  assert.equal(ours.board.panes[0].pages[0].objects[0].text, 'secret');
});

test('signed-out callers and viewers by role cannot use storage', async () => {
  const { c: v } = await makeMember(srv, admin, { email: 'view@store.test', memberId: 'V-1', role: 'viewer' });
  assert.equal((await v.get('/api/boards')).status, 403);
  const anon = (await import('../helpers.js')).client(srv.base);
  assert.equal((await anon.get('/api/boards')).status, 401);
});

test('deleting removes the board from lists; the owner can store it again from 0', async () => {
  const b = newBoard({ title: 'Gone' });
  await put(teacher, b.id, await pkg(b, 'a'), 0, 'op-del-0000001');
  assert.equal((await teacher.del(`/api/boards/${b.id}`)).status, 200);
  assert.ok(!(await teacher.get('/api/boards')).data.boards.some((x) => x.id === b.id));
  const again = await put(teacher, b.id, await pkg(b, 'b'), 0, 'op-del-0000002');
  assert.equal(again.data.version, 1);
});
