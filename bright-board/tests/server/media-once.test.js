// A board's files are stored once however often it is saved, and old saves thin out by themselves.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { strToU8, unzipSync, strFromU8 } from 'fflate';
import { writePackage, readPackage, splitPackage, joinPackage, LIMITS } from '../../shared/package.js';
import { newBoard } from '../../shared/board-model.js';
import { spareVersions } from '../../server/blobs.js';

const file = new Uint8Array(crypto.randomBytes(400_000)), hash = crypto.createHash('sha256').update(file).digest('hex');
const media = new Map([[hash, { bytes: file, mime: 'application/pdf', name: 'Book.pdf' }]]);
const withBook = (id = 'bb_media') => { const b = newBoard({ title: 'Light' }); b.id = id; b.panes.push({ id: 'pane_book', type: 'pdf', title: 'Book', pageCount: 3, page: 0, annotations: {}, source: { hash, name: 'Book.pdf', mime: 'application/pdf', size: file.length } }); return b; };

test('a package comes apart and goes together again, and says when a file is missing', async () => {
  const b = withBook(), whole = await writePackage(b, { media });
  const { slim, media: out } = splitPackage(whole);
  assert.ok(slim.length < 5000); assert.deepEqual([...out.keys()], [hash]);
  const back = await readPackage(joinPackage(slim, () => file));
  assert.deepEqual(back.media.get(hash).bytes, file);
  const thin = await writePackage(b, { media, leaveOut: new Set([hash]) });
  assert.ok(thin.length < 5000);
  assert.deepEqual(Object.keys(JSON.parse(strFromU8(unzipSync(thin)['manifest.json'])).files), Object.keys(JSON.parse(strFromU8(unzipSync(whole)['manifest.json'])).files));
  await assert.rejects(readPackage(thin), /Missing item/);
  await assert.rejects(readPackage(thin, LIMITS, () => undefined), /Missing item/);
  await assert.rejects(readPackage(thin, LIMITS, () => strToU8('another file')), /checksum/);
  assert.equal((await readPackage(thin, LIMITS, () => true)).board.panes.length, 2);
});

test('versions thin out with age, and the newest always stays', () => {
  const at = Date.parse('2026-06-01T12:00:00Z'), rows = Array.from({ length: 2000 }, (_, i) => ({ version: 2000 - i, at: new Date(at - i * 10_000).toISOString() }));
  const spare = new Set(spareVersions(rows, at));
  assert.ok(!spare.has(2000)); assert.ok([...Array(20)].every((_, i) => !spare.has(2000 - i)));
  assert.ok(rows.length - spare.size < 60, `${rows.length - spare.size} kept`);
  const old = Array.from({ length: 400 }, (_, i) => ({ version: 400 - i, at: new Date(at - i * 86_400_000).toISOString() }));
  const left = 400 - spareVersions(old, at).length;
  assert.ok(left > 60 && left < 90, `${left} kept`);
  assert.deepEqual(spareVersions(rows.slice(0, 20), at), []);
});

test('over the server: a file is sent once, counted once, and never opened by its name alone', async (t) => {
  const { startServer, makeOwner, makeMember } = await import('../helpers.js');
  const srv = await startServer();
  t.after(() => srv.close());
  const { c: admin } = await makeOwner(srv, 'once-org', 'owner@once.test');
  const { c: teacher } = await makeMember(srv, admin, { email: 'a@once.test', memberId: 'T-1', role: 'teacher', displayName: 'Asha' });
  const { c: other } = await makeMember(srv, admin, { email: 'b@once.test', memberId: 'T-2', role: 'teacher', displayName: 'Ravi' });
  const put = (c, id, bytes, base, op) => c.putBytes(`/api/boards/${id}/package`, bytes, { 'x-bb-base-version': String(base), 'x-bb-op': op });
  const b = withBook('bb_once01'), leaveOut = new Set([hash]);
  const write = async (n, o = {}) => { b.panes[0].pages[0].objects = [{ id: 'o_000001', type: 'text', x: 10, y: 10 + n, w: 200, h: 40, text: `Line ${n}`, color: '#223F86', size: 24 }]; return writePackage(b, { media, ...o }); };

  assert.equal((await put(teacher, b.id, await write(0, { leaveOut }), 0, 'op-none-00000')).status, 428); // nothing is there yet
  const first = await put(teacher, b.id, await write(1), 0, 'op-first-00001');
  assert.equal(first.status, 201); assert.deepEqual(first.data.media, [hash]);
  for (let i = 1; i <= 40; i++) assert.equal((await put(teacher, b.id, await write(i + 1, { leaveOut }), i, `op-later-${String(i).padStart(5, '0')}`)).status, 201);
  const { usage } = (await teacher.get('/api/boards')).data;
  assert.ok(usage.usedBytes < file.length + 60_000, `${usage.usedBytes}`); // forty saves, one book
  const { versions } = (await teacher.get(`/api/boards/${b.id}`)).data;
  assert.ok(versions.length >= 20 && versions.length <= 22, `${versions.length}`); assert.equal(versions[0].version, 41);
  assert.ok(versions[0].sizeBytes > file.length);

  // Whole for whoever asks, and the writing alone for a device that has the book.
  const got = (await teacher.getBytes(`/api/boards/${b.id}/versions/head/package`));
  const read = await readPackage(got.bytes || got.data);
  assert.deepEqual(read.media.get(hash).bytes, file); assert.equal(read.board.panes[0].pages[0].objects[0].text, 'Line 41');

  // Someone else who names the file does not get it: not through a board of their own, nor the same person through another board.
  const theirs = withBook('bb_once02');
  const thin = await writePackage(theirs, { media, leaveOut });
  const no = await put(other, theirs.id, thin, 0, 'op-steal-00001');
  assert.equal(no.status, 428); assert.deepEqual(no.data.missing, [hash]);
  assert.equal((await put(teacher, theirs.id, thin, 0, 'op-steal-00002')).status, 428);
  assert.equal((await other.get(`/api/boards/${theirs.id}`)).status, 404);

  // An older save can be brought back with its book, and deleting the board leaves no file behind.
  const back = await teacher.post(`/api/boards/${b.id}/restore`, { version: 30, baseVersion: 41, opId: 'op-restore-0001' });
  assert.equal(back.status, 200);
  const again = await teacher.getBytes(`/api/boards/${b.id}/versions/${back.data.version}/package`);
  assert.equal((await readPackage(again.bytes || again.data)).board.panes[0].pages[0].objects[0].text, 'Line 30');
  const kept = () => fs.readdirSync(srv.config.dataDir, { recursive: true }).filter((f) => /[a-f0-9]{64}$/.test(f));
  assert.ok(kept().some((f) => path.basename(f) === hash));
  await teacher.del(`/api/boards/${b.id}`);
  srv.app.locals.privacy.sweep();
  assert.deepEqual(kept(), []);
});

test('a save from before 0.19, kept as one whole file, still opens, is restored, and is followed by small ones', async (t) => {
  const { startServer, makeOwner, makeMember } = await import('../helpers.js'); const { blobFile } = await import('../../server/blobs.js');
  const srv = await startServer(); t.after(() => srv.close());
  const { c: admin } = await makeOwner(srv, 'old-org', 'owner@old.test'); const { c } = await makeMember(srv, admin, { email: 'a@old.test', memberId: 'T-1', role: 'teacher', displayName: 'Asha' });
  const put = (bytes, base, op) => c.putBytes('/api/boards/bb_old0001/package', bytes, { 'x-bb-base-version': String(base), 'x-bb-op': op }), get = async (v, h) => { const r = await c.getBytes(`/api/boards/bb_old0001/versions/${v}/package`, h); return r.bytes || r.data; };
  const b = withBook('bb_old0001'), whole = await writePackage(b, { media }); assert.equal((await put(whole, 0, 'op-old-0000001')).status, 201);
  // As 0.18 left it: the whole package under its own hash, and nothing in board_media.
  const db = srv.app.locals.db, sha = crypto.createHash('sha256').update(whole).digest('hex'), row = db.prepare("SELECT * FROM board_versions WHERE board_id = 'bb_old0001'").get();
  const f = blobFile(srv.config.dataDir, row.tenant_id, sha); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, whole);
  db.prepare("DELETE FROM board_media WHERE board_id = 'bb_old0001'").run(); db.prepare("UPDATE board_versions SET sha256 = ?, size_bytes = ? WHERE board_id = 'bb_old0001'").run(sha, whole.length); srv.app.locals.privacy.sweep();
  assert.deepEqual((await readPackage(await get(1))).media.get(hash).bytes, file);
  const thin = await writePackage({ ...b, title: 'Later' }, { media, leaveOut: new Set([hash]) }); assert.equal((await put(thin, 1, 'op-old-0000002')).status, 428, 'the book is asked for once');
  assert.equal((await put(await writePackage({ ...b, title: 'Later' }, { media }), 1, 'op-old-0000003')).status, 201); assert.equal((await put(thin, 2, 'op-old-0000004')).status, 201);
  const back = await c.post('/api/boards/bb_old0001/restore', { version: 1, baseVersion: 3, opId: 'op-old-0000005' }); assert.equal(back.status, 200);
  for (const v of [1, 3, back.data.version]) assert.deepEqual((await readPackage(await get(v))).media.get(hash).bytes, file, `version ${v}`);
});
