// What is kept, for how long, a person's own copy, and erasing someone. The erasure test looks
// through every column of every table for what should be gone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { startServer, makeOwner, makeMember, joinLive, staleMfa, totpAgain } from '../helpers.js';
import { newBoard } from '../../shared/board-model.js';
import { writePackage, readPackage } from '../../shared/package.js';
import { DATA_MAP } from '../../server/services/privacy.js';

let srv, owner, secret, teacher, zubin, zubinId, asha, session;
const save = async (c, title, id) => { const b = newBoard({ title }); if (id) b.id = id; const r = await c.putBytes(`/api/boards/${b.id}/package`, await writePackage(b, {}), { 'x-bb-base-version': '0', 'x-bb-op': `op-${b.id}` }); assert.equal(r.status, 201, JSON.stringify(r.data)); return b.id; };
const files = () => { const root = path.join(srv.config.dataDir, 'blobs'); return fs.existsSync(root) ? fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length : 0; };
const everything = () => srv.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(({ name }) => { try { return `${name}: ${JSON.stringify(srv.db.prepare(`SELECT * FROM "${name}"`).all())}`; } catch { return ''; } });

before(async () => {
  srv = await startServer();
  ({ c: owner, secret } = await makeOwner(srv, 'priv-org', 'owner@priv.test'));
  ({ c: teacher } = await makeMember(srv, owner, { email: 'meera@priv.test', memberId: 'T-1', role: 'teacher', displayName: 'Meera Rao', group: '7A' }));
  ({ c: zubin, id: zubinId } = await makeMember(srv, owner, { email: 'zubin@priv.test', memberId: 'S-ZUB', role: 'student', displayName: 'Zubin Wadia', group: '7A' }));
  ({ c: asha } = await makeMember(srv, owner, { email: 'asha@priv.test', memberId: 'S-ASH', role: 'student', displayName: 'Asha Iyer', group: '7A' }));
  session = (await teacher.post('/api/live/sessions', { title: 'Optics', kind: 'classroom', groups: ['7A'], settings: { waitingRoom: false } })).data.session.id;
  await teacher.post(`/api/live/sessions/${session}/start`);
  const host = await joinLive(srv, teacher, session), z = await joinLive(srv, zubin, session), a = await joinLive(srv, asha, session);
  host.s.send({ t: 'poll.open', question: 'Which bends more?', options: ['Glass', 'Water'] });
  z.s.send({ t: 'chat', kind: 'public', text: 'my grandmother is unwell' });
  a.s.send({ t: 'chat', kind: 'public', text: 'glass bends light more' });
  await host.s.next((m) => JSON.stringify(m).includes('glass bends'));
  const poll = srv.db.prepare('SELECT id FROM live_polls').get();
  if (poll) { z.s.send({ t: 'poll.vote', id: poll.id, choice: 0 }); await new Promise((r) => setTimeout(r, 80)); }
  await teacher.post(`/api/live/sessions/${session}/attendance/corrections`, { userId: zubinId, status: 'excused', reason: 'hospital visit' });
  for (const s of [host.s, z.s, a.s]) s.close();
  await teacher.post(`/api/live/sessions/${session}/end`);
});
after(async () => { await srv.close(); });

test('every table in the database is in the data map, once', () => {
  const real = srv.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'astra_passages_fts_%'").all().map((r) => r.name).sort();
  assert.deepEqual(DATA_MAP.flatMap((m) => m.tables).sort(), real);
  for (const m of DATA_MAP) assert.ok(m.holds && m.keep && m.erase && m.group);
});

test('a person downloads what is kept about them, with their boards, and nothing of anyone else', async () => {
  await save(zubin, 'Lens: notes / 1'); await save(zubin, 'Lens: notes / 1'); await save(teacher, 'Exam answers');
  const r = await zubin.getBytes('/api/me/export');
  assert.equal(r.status, 200); assert.match(r.headers.get('content-disposition'), /bright-board-data-\d{4}-\d\d-\d\d\.zip/);
  const z = unzipSync(r.bytes), text = strFromU8(z['records.json']), d = JSON.parse(text);
  assert.deepEqual(Object.keys(z).sort(), ['boards/Lens- notes - 1 (2).brightboard', 'boards/Lens- notes - 1.brightboard', 'records.json']);
  assert.equal((await readPackage(z['boards/Lens- notes - 1.brightboard'])).board.title, 'Lens: notes / 1');
  assert.equal(d.account.email, 'zubin@priv.test'); assert.equal(d.messages[0].text, 'my grandmother is unwell'); assert.equal(d.attendanceCorrections[0].reason, 'hospital visit');
  assert.ok(d.attendance.length && d.signIns.length && d.activity.length);
  for (const no of ['Asha', 'glass bends light', 'Exam answers', 'password_hash', 'token_hash', 'mfa_secret']) assert.ok(!text.includes(no), no);
  assert.equal((await fetch(`${srv.base}/api/me/export`)).status, 401);
});

test('an administrator can give a person their records, but does not get what is on their boards', async () => {
  const r = await owner.getBytes(`/api/admin/members/${zubinId}/export`), z = unzipSync(r.bytes);
  assert.deepEqual(Object.keys(z), ['records.json']);
  assert.equal(JSON.parse(strFromU8(z['records.json'])).boards.length, 2);
  assert.equal((await teacher.get(`/api/admin/members/${zubinId}/export`)).status, 403);
  assert.ok((await owner.get('/api/admin/audit')).data.events.some((e) => e.action === 'privacy.records_downloaded'));
});

test('limits are off until an organisation sets them, and are then kept to', async () => {
  const count = (t) => srv.db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
  srv.db.prepare("UPDATE live_sessions SET ended_at = '2026-01-01T00:00:00.000Z' WHERE id = ?").run(session);
  const before = count('live_messages');
  srv.app.locals.privacy.sweep(); assert.equal(count('live_messages'), before, 'nothing goes unless asked');
  for (const bad of [0, -1, 1.5, '30', 4000]) assert.equal((await owner.put('/api/admin/settings', { keepMessagesDays: bad })).status, 400, String(bad));
  assert.equal((await owner.put('/api/admin/settings', { keepAuditDays: 30 })).status, 400, 'the audit log is kept at least 90 days');
  // A second session still in time is not touched.
  const s2 = (await teacher.post('/api/live/sessions', { title: 'Later', kind: 'classroom', groups: ['7A'], settings: { waitingRoom: false } })).data.session.id;
  srv.db.prepare("INSERT INTO live_messages (id, tenant_id, session_id, author, author_name, author_role, kind, text, created_at) SELECT 'keep', tenant_id, ?, author, author_name, author_role, kind, text, created_at FROM live_messages LIMIT 1").run(s2);
  const copy = srv.db.prepare('SELECT * FROM live_messages WHERE session_id = ?').all(session);
  assert.ok(copy.length >= 2);
  await owner.put('/api/admin/settings', { keepMessagesDays: 90 });
  assert.match((await zubin.get('/api/me/privacy')).data.map.find((m) => /Chat/.test(m.holds)).keep, /^90 days$/);
  const out = srv.app.locals.privacy.sweep();
  assert.equal(out.messages, copy.length); assert.equal(count('live_messages'), 1); assert.equal(count('live_poll_votes'), 0);
  assert.ok(count('attendance_intervals') > 0, 'attendance has a limit of its own');
  await owner.put('/api/admin/settings', { keepMessagesDays: null });
});

test('deleting a board removes its files, unless another board still uses them', async () => {
  const id = await save(asha, 'Private diary'), n = files();
  await asha.del(`/api/boards/${id}`);
  srv.app.locals.privacy.sweep();
  assert.equal(files(), n - 1); assert.equal(srv.db.prepare('SELECT COUNT(*) n FROM board_versions WHERE board_id = ?').get(id).n, 0);
  const t = srv.db.prepare("SELECT tenant_id t FROM users WHERE id = ?").get(zubinId).t, shared = await save(asha, 'Shared bytes');
  srv.db.prepare("INSERT INTO boards SELECT tenant_id, 'bb_twin00000001', owner_id, title, workspace, head_version, deleted_at, created_at, updated_at FROM boards WHERE id = ?").run(shared);
  srv.db.prepare("INSERT INTO board_versions SELECT tenant_id, 'bb_twin00000001', version, sha256, size_bytes, base_version, op_id, device_id, created_by, note, created_at FROM board_versions WHERE board_id = ?").run(shared);
  const m = files(); await asha.del(`/api/boards/${shared}`); srv.app.locals.privacy.sweep();
  assert.equal(files(), m, 'the twin still needs the file'); assert.ok(t);
});

test('erasing takes the right person, a fresh code and their ID typed out', async () => {
  const at = `/api/admin/members/${zubinId}/erase`, me = (await owner.get('/api/me')).data.user.id;
  assert.equal((await teacher.post(at, { confirm: 'S-ZUB' })).status, 403);
  assert.equal((await owner.post(at, { confirm: 'S-ASH' })).data.error, 'confirm');
  assert.equal((await owner.post(`/api/admin/members/${me}/erase`, { confirm: 'ADMIN-0001' })).data.error, 'owner_protected');
  staleMfa(srv, me);
  assert.equal((await owner.post(at, { confirm: 'S-ZUB' })).data.error, 'reauth_required');
  await owner.post('/api/mfa/verify', { code: totpAgain(srv, secret) });
  const other = await makeOwner(srv, 'other-priv', 'owner@other.test');
  assert.equal((await other.c.post(at, { confirm: 'S-ZUB' })).status, 404, 'another organisation cannot see them');
});

test('erasing a person leaves their name, address, ID and words in no table and no file', async () => {
  srv.db.prepare("INSERT INTO live_messages (id, tenant_id, session_id, author, author_name, author_role, kind, text, created_at) SELECT 'mz', tenant_id, ?, ?, 'Zubin Wadia', 'participant', 'public', 'my grandmother is unwell', '2026-01-01' FROM users WHERE id = ?").run(session, `u:${zubinId}`, zubinId);
  const connector = srv.db.prepare("INSERT INTO connectors (id, tenant_id, kind, name, config, secret_sealed, created_by, created_at) SELECT 'k', tenant_id, 'webhook', 'ERP', '{}', 'x', id, '2026-01-01' FROM users WHERE id = ?"); connector.run(zubinId);
  srv.db.prepare("INSERT INTO webhook_deliveries (id, connector_id, event, body, next_at, created_at) VALUES ('d', 'k', 'session.ended', ?, '2026-01-01', '2026-01-01')").run(JSON.stringify({ attendance: [{ memberId: 'S-ZUB', name: 'Zubin Wadia' }] }));
  await owner.post(`/api/admin/members/${zubinId}/sessions/revoke`); // named in the audit log by ID
  srv.app.locals.accounts.audit({ tenantId: srv.db.prepare('SELECT tenant_id t FROM users WHERE id = ?').get(zubinId).t, action: 'board.grant', detail: { member: 'S-ZUB', access: 'view' } });
  await makeMember(srv, owner, { email: 'dev@priv.test', memberId: 'S-DEV', role: 'student', displayName: 'Dev' });
  const intervals = srv.db.prepare('SELECT COUNT(*) n FROM attendance_intervals').get().n, n = files();
  const r = await owner.post(`/api/admin/members/${zubinId}/erase`, { confirm: ' s-zub ' });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.removed.boards, 2);
  assert.ok(r.data.left.some((l) => /Backups/.test(l)));
  assert.equal(files(), n - 2, 'their boards’ files are gone');
  for (const t of everything()) for (const word of ['Zubin', 'zubin@', 'S-ZUB', 'grandmother', 'hospital']) assert.ok(!t.includes(word), `${word} in ${t.slice(0, 40)}`);
  assert.equal(srv.db.prepare('SELECT COUNT(*) n FROM attendance_intervals').get().n, intervals, 'counts still add up');
  assert.equal((await zubin.get('/api/me')).data.state, 'signed-out');
  assert.equal((await owner.post(`/api/admin/members/${zubinId}/erase`, { confirm: 'S-ZUB' })).data.error, 'erased');
  // Reports for the class still open, and the address can be used again.
  assert.equal((await teacher.get(`/api/live/sessions/${session}/attendance`)).status, 200);
  await makeMember(srv, owner, { email: 'zubin@priv.test', memberId: 'S-ZUB', role: 'student', displayName: 'Zubin Again' });
});

test('someone who was removed can still be erased later, and the notice reaches members', async () => {
  const { id } = await makeMember(srv, owner, { email: 'left@priv.test', memberId: 'S-LEFT', role: 'student', displayName: 'Left Already' });
  assert.equal((await owner.post(`/api/admin/members/${id}/cancel`)).status, 200);
  assert.deepEqual((await owner.get('/api/admin/privacy')).data.left.map((x) => x.memberId), ['S-LEFT']);
  assert.equal((await owner.post(`/api/admin/members/${id}/erase`, { confirm: 'S-LEFT' })).status, 200);
  assert.deepEqual((await owner.get('/api/admin/privacy')).data.left, []);
  await owner.put('/api/admin/settings', { privacyNotice: 'We keep attendance for the school year.', privacyContact: 'privacy@school.example' });
  const p = (await asha.get('/api/me/privacy')).data;
  assert.equal(p.notice, 'We keep attendance for the school year.'); assert.equal(p.contact, 'privacy@school.example');
  assert.equal((await teacher.get('/api/admin/privacy')).status, 403);
});
