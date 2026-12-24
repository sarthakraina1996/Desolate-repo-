// Administration: member edits and their limits, signed-in devices, access and MFA resets,
// organisation settings, the audited ownership handover and tenant isolation for guessed IDs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { newBoard } from '../../shared/board-model.js';
import { writePackage } from '../../shared/package.js';
import { startServer, client, makeOwner, makeMember, enableMfa, staleMfa, emailSignIn, lastMail, totpAgain } from '../helpers.js';

let srv;
let owner; let ownerSecret; let ownerId;
let teacher; let teacherId;
let other; // an admin in a different organisation
before(async () => {
  srv = await startServer();
  ({ c: owner, secret: ownerSecret } = await makeOwner(srv, 'adm-org', 'owner@adm.test', 'Asha'));
  ownerId = (await owner.get('/api/me')).data.user.id;
  ({ c: teacher, id: teacherId } = await makeMember(srv, owner, { email: 'tara@adm.test', memberId: 'T-10', role: 'teacher', displayName: 'Tara' }));
  ({ c: other } = await makeOwner(srv, 'rival-org', 'owner@rival.test', 'Ravi'));
});
after(async () => { await srv.close(); });

const audits = (action) => srv.db.prepare('SELECT * FROM audit_events WHERE action = ?').all(action);

test('member detail shows grant, devices and usage', async () => {
  const r = await owner.get(`/api/admin/members/${teacherId}/detail`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.member.role, 'teacher');
  assert.equal(r.data.sessions.length, 1);
  assert.match(r.data.sessions[0].deviceId, /^….{6}$/);
  assert.equal(r.data.boards, 0);
  assert.ok(r.data.usage && r.data.usage.limitBytes > 0);
});

test('editing role, class, expiry, storage limit and feature switches applies at once', async () => {
  const future = new Date(Date.now() + 30 * 864e5).toISOString();
  const r = await owner.patch(`/api/admin/members/${teacherId}`, { role: 'editor', group: 'Physics 9B', expiresAt: future, storageLimitMb: 50, features: { 'storage.org': false, 'members.manage': true, bogus: false } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.member.role, 'editor');
  assert.equal(r.data.member.group, 'Physics 9B');
  assert.equal(r.data.member.storageLimitMb, 50);
  assert.deepEqual(r.data.member.features, { 'storage.org': false });
  const ev = audits('member.updated').at(-1);
  assert.deepEqual(JSON.parse(ev.detail).fields.sort(), ['expires_at', 'features', 'group_name', 'role', 'storage_limit_mb']);
  // The switch removes organisation storage for this person straight away.
  const me = await teacher.get('/api/me');
  assert.ok(!me.data.user.permissions.includes('storage.org'));
  assert.equal((await teacher.get('/api/boards')).status, 403);
  // Restore for later tests.
  const back = await owner.patch(`/api/admin/members/${teacherId}`, { role: 'teacher', features: {}, expiresAt: null, storageLimitMb: null });
  assert.equal(back.data.member.role, 'teacher');
  assert.equal((await teacher.get('/api/boards')).status, 200);
});

test('edits refuse bad input, self-demotion and changes to the owner', async () => {
  assert.equal((await owner.patch(`/api/admin/members/${teacherId}`, { role: 'emperor' })).status, 400);
  assert.equal((await owner.patch(`/api/admin/members/${teacherId}`, { expiresAt: '2001-01-01' })).status, 400);
  assert.equal((await owner.patch(`/api/admin/members/${teacherId}`, { storageLimitMb: -5 })).status, 400);
  assert.equal((await owner.patch(`/api/admin/members/${teacherId}`, { workspace: 'moon' })).status, 400);
  assert.equal((await owner.patch(`/api/admin/members/${ownerId}`, { role: 'teacher' })).data.error, 'owner_protected');
  assert.equal((await owner.patch(`/api/admin/members/${ownerId}`, { expiresAt: new Date(Date.now() + 864e5).toISOString() })).data.error, 'owner_protected');
  assert.equal((await owner.patch(`/api/admin/members/${ownerId}`, { features: { 'members.manage': false } })).data.error, 'self');
  // Non-admins cannot reach any of it.
  assert.equal((await teacher.patch(`/api/admin/members/${teacherId}`, { role: 'admin' })).status, 403);
  assert.equal((await teacher.get(`/api/admin/members/${teacherId}/detail`)).status, 403);
});

test('an admin can end one device or every device of a member', async () => {
  const second = await emailSignIn(srv, 'tara@adm.test');
  let d = (await owner.get(`/api/admin/members/${teacherId}/detail`)).data;
  assert.equal(d.sessions.length, 2);
  d = (await owner.post(`/api/admin/members/${teacherId}/sessions/revoke`, { sessionId: d.sessions[0].id })).data;
  assert.equal(d.sessions.length, 1);
  assert.equal((await owner.post(`/api/admin/members/${teacherId}/sessions/revoke`, { sessionId: 'nope' })).status, 404);
  await owner.post(`/api/admin/members/${teacherId}/sessions/revoke`, {});
  assert.equal((await second.get('/api/me')).data.state, 'signed-out');
  assert.equal((await teacher.get('/api/me')).data.state, 'signed-out');
  assert.equal((await owner.post(`/api/admin/members/${ownerId}/sessions/revoke`, {})).data.error, 'self');
  assert.equal(audits('member.sessions_revoked').length, 2);
  teacher = await emailSignIn(srv, 'tara@adm.test');
});

test('resetting an organisation-ID member issues a new secret and stops the old password', async () => {
  const created = await owner.post('/api/admin/members', { displayName: 'Student Seven', memberId: 'STU-7', role: 'student' });
  const k = client(srv.base);
  const act = await k.post('/api/auth/org/activate', { orgCode: 'adm-org', memberId: 'STU-7', secret: created.data.activationSecret, password: 'first long passphrase' });
  assert.equal(act.status, 200);
  const id = created.data.member.id;
  const r = await owner.post(`/api/admin/members/${id}/reset-access`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.match(r.data.activationSecret, /^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);
  assert.equal(r.data.orgCode, 'adm-org');
  assert.equal(r.data.member.status, 'invited');
  assert.equal((await k.get('/api/me')).data.state, 'signed-out');
  assert.equal((await client(srv.base).post('/api/auth/org/login', { orgCode: 'adm-org', memberId: 'STU-7', password: 'first long passphrase' })).status, 401);
  assert.equal((await client(srv.base).post('/api/auth/org/activate', { orgCode: 'adm-org', memberId: 'STU-7', secret: created.data.activationSecret, password: 'second long passphrase' })).status, 400);
  assert.equal((await client(srv.base).post('/api/auth/org/activate', { orgCode: 'adm-org', memberId: 'STU-7', secret: r.data.activationSecret, password: 'second long passphrase' })).status, 200);
  assert.equal((await owner.post(`/api/admin/members/${ownerId}/reset-access`)).data.error, 'owner_protected');
});

test('resetting another admin\'s two-step verification needs fresh verification', async () => {
  const { c: deputy, id: deputyId } = await makeMember(srv, owner, { email: 'dev@adm.test', memberId: 'A-2', role: 'admin', displayName: 'Dev' });
  await enableMfa(deputy);
  staleMfa(srv, ownerId);
  const stale = await owner.post(`/api/admin/members/${deputyId}/reset-mfa`);
  assert.equal(stale.status, 403);
  assert.equal(stale.data.error, 'reauth_required');
  assert.equal((await owner.post('/api/mfa/verify', { code: totpAgain(srv, ownerSecret) })).status, 200);
  const r = await owner.post(`/api/admin/members/${deputyId}/reset-mfa`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.member.mfaEnabled, false);
  assert.equal((await deputy.get('/api/me')).data.state, 'signed-out');
  const back = await emailSignIn(srv, 'dev@adm.test');
  assert.equal((await back.get('/api/admin/members')).data.error, 'mfa_setup_required');
  assert.equal((await owner.post(`/api/admin/members/${ownerId}/reset-mfa`)).data.error, 'self');
  assert.equal(audits('member.mfa_reset').length, 1);
});

test('organisation settings validate and set the default storage limit', async () => {
  assert.deepEqual((await owner.get('/api/admin/settings')).data, { orgStorage: true, defaultQuotaMb: null, serverDefaultQuotaMb: 1024, streaming: false, phoneCountry: '91', liveGuests: false, peerPrivateChat: false, lateMinutes: 10, partialPercent: 75, recording: true, shareLinks: false, groupTalk: true, voice: true, browserCloudSpeech: false, cloudDrives: true, astra: true, astraCloud: false, astraLibrary: true, astraWeb: false, keepMessagesDays: null, keepRecordingsDays: null, keepAttendanceDays: null, keepAuditDays: null, privacyNotice: '', privacyContact: '', logo: null });
  assert.equal((await owner.put('/api/admin/settings', { defaultQuotaMb: -1 })).status, 400);
  const r = await owner.put('/api/admin/settings', { defaultQuotaMb: 5 });
  assert.equal(r.data.defaultQuotaMb, 5);
  const u = (await owner.get(`/api/admin/members/${teacherId}/detail`)).data.usage;
  assert.equal(u.limitBytes, 5 * 1024 * 1024);
  await owner.put('/api/admin/settings', { defaultQuotaMb: null });
  assert.equal((await teacher.put('/api/admin/settings', { defaultQuotaMb: 1 })).status, 403);
});

test('ownership handover: fresh verification, explicit acceptance, never ownerless', async () => {
  const { c: heir, id: heirId } = await makeMember(srv, owner, { email: 'hema@adm.test', memberId: 'A-3', role: 'admin', displayName: 'Hema' });
  // Not eligible without two-step verification.
  await owner.post('/api/mfa/verify', { code: totpAgain(srv, ownerSecret) });
  assert.equal((await owner.post('/api/admin/handover', { memberId: 'A-3' })).data.error, 'not_eligible');
  assert.equal((await owner.post('/api/admin/handover', { memberId: 'T-10' })).data.error, 'not_eligible');
  assert.equal((await owner.post('/api/admin/handover', { memberId: 'NOBODY' })).status, 404);
  const heirSecret = await enableMfa(heir);

  staleMfa(srv, ownerId);
  assert.equal((await owner.post('/api/admin/handover', { memberId: 'A-3' })).data.error, 'reauth_required');
  await owner.post('/api/mfa/verify', { code: totpAgain(srv, ownerSecret) });
  const start = await owner.post('/api/admin/handover', { memberId: 'A-3' });
  assert.equal(start.status, 200, JSON.stringify(start.data));
  assert.equal(start.data.handover.to.id, heirId);
  assert.match(lastMail(srv.db, 'hema@adm.test').subject, /owner of/i);
  // Only the owner starts it; only the named admin accepts it.
  assert.equal((await heir.post('/api/admin/handover', { memberId: 'A-3' })).data.error, 'not_owner');
  assert.equal((await owner.post('/api/admin/handover/accept')).status, 404);

  // The heir declines once, then the owner starts again and the heir accepts.
  assert.equal((await heir.post('/api/admin/handover/cancel')).status, 200);
  assert.equal((await heir.get('/api/admin/handover')).data.handover, null);
  await owner.post('/api/admin/handover', { memberId: 'A-3' });

  staleMfa(srv, heirId);
  assert.equal((await heir.post('/api/admin/handover/accept')).data.error, 'reauth_required');
  await heir.post('/api/mfa/verify', { code: totpAgain(srv, heirSecret) });
  const acc = await heir.post('/api/admin/handover/accept');
  assert.equal(acc.status, 200, JSON.stringify(acc.data));

  const owners = srv.db.prepare("SELECT id FROM users WHERE tenant_id = (SELECT tenant_id FROM users WHERE id = ?) AND is_owner = 1").all(heirId);
  assert.deepEqual(owners.map((o) => o.id), [heirId]);
  assert.equal((await owner.get('/api/me')).data.user.isOwner, false);
  assert.equal((await heir.get('/api/me')).data.user.isOwner, true);
  // The previous owner is now an ordinary admin who can be edited by the new owner.
  assert.equal((await heir.patch(`/api/admin/members/${ownerId}`, { group: 'Office' })).status, 200);
  assert.equal((await owner.patch(`/api/admin/members/${heirId}`, { role: 'teacher' })).data.error, 'owner_protected');
  for (const a of ['owner.handover_started', 'owner.handover_declined', 'owner.handover_accepted']) assert.ok(audits(a).length >= 1, a);
});

test('an expired handover cannot be accepted', async () => {
  const { c: x, id: xId } = await makeMember(srv, owner, { email: 'xia@adm.test', memberId: 'A-4', role: 'admin', displayName: 'Xia' });
  const xs = await enableMfa(x);
  // A request from the current owner (Hema) that ran out three days after it was made.
  srv.db.prepare("INSERT INTO owner_handovers (id, tenant_id, from_user, to_user, created_at, expires_at) SELECT 'h-old', tenant_id, id, ?, '2000-01-01T00:00:00.000Z', '2000-01-04T00:00:00.000Z' FROM users WHERE member_id = 'A-3'").run(xId);
  await x.post('/api/mfa/verify', { code: totpAgain(srv, xs) });
  const r = await x.post('/api/admin/handover/accept');
  assert.equal(r.status, 410);
  assert.equal((await x.get('/api/me')).data.user.isOwner, false);
  srv.db.prepare("UPDATE owner_handovers SET cancelled_at = '2000-01-05T00:00:00.000Z' WHERE id = 'h-old'").run();
});

test('guessed IDs from another organisation are not found', async () => {
  for (const [m, p, b] of [
    ['get', `/api/admin/members/${teacherId}/detail`],
    ['patch', `/api/admin/members/${teacherId}`, { group: 'stolen' }],
    ['post', `/api/admin/members/${teacherId}/sessions/revoke`, {}],
    ['post', `/api/admin/members/${teacherId}/reset-access`],
    ['post', `/api/admin/members/${teacherId}/suspend`],
  ]) {
    const r = await other[m](p, b);
    assert.equal(r.status, 404, `${m} ${p}`);
  }
  assert.equal((await other.post('/api/admin/handover', { memberId: 'T-10' })).status, 404);
  assert.equal((await other.post('/api/admin/handover/accept')).status, 404);
  // Nothing changed for the real member.
  const d = (await owner.get(`/api/admin/members/${teacherId}/detail`));
  assert.notEqual(d.data.member.group, 'stolen');
});

test('the owner recovery command clears verification only for the named owner, with an audit', async () => {
  const admin = srv.app.locals.admin;
  assert.throws(() => admin.resetOwnerMfa({ orgCode: 'adm-org', memberId: 'T-10' }), /not the primary owner/);
  assert.throws(() => admin.resetOwnerMfa({ orgCode: 'no-such-org', memberId: 'A-3' }), /No organisation/);
  const r = admin.resetOwnerMfa({ orgCode: 'adm-org', memberId: 'a-3' });
  assert.equal(r.name, 'Hema');
  const u = srv.db.prepare("SELECT * FROM users WHERE member_id = 'A-3'").get();
  assert.equal(u.mfa_enabled_at, null);
  assert.equal(u.is_owner, 1);
  assert.equal(audits('owner.mfa_reset').length, 1);
});

// ---------- boards: assign at creation, reassign work ----------

async function storeBoard(c, title) {
  const b = newBoard({ title });
  const r = await c.putBytes(`/api/boards/${b.id}/package`, await writePackage(b, {}), { 'x-bb-base-version': '0', 'x-bb-op': `op-${b.id}` });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return b.id;
}

test('Create ID can share boards the admin owns, and nothing else', async () => {
  // Asha handed ownership over earlier but is still an admin with two-step verification.
  const heir = owner;
  const mine = await storeBoard(heir, 'Staff handbook');
  const theirs = await storeBoard(teacher, 'Tara lesson');
  const bad = await heir.post('/api/admin/members', { displayName: 'Nope', memberId: 'T-90', email: 'nope@adm.test', role: 'teacher', boards: [{ id: theirs, access: 'view' }] });
  assert.equal(bad.status, 404);
  assert.equal(srv.db.prepare("SELECT COUNT(*) n FROM users WHERE member_id = 'T-90'").get().n, 0, 'nothing created when a board is refused');
  assert.equal((await heir.post('/api/admin/members', { displayName: 'Nope', memberId: 'T-90', email: 'nope@adm.test', role: 'teacher', boards: [{ id: mine, access: 'own' }] })).status, 400);

  const { c: neo } = await makeMember(srv, heir, { email: 'neha@adm.test', memberId: 'T-11', role: 'teacher', displayName: 'Neha', boards: [{ id: mine, access: 'edit' }] });
  const list = (await neo.get('/api/boards')).data.boards;
  assert.deepEqual(list.map((b) => [b.title, b.access]), [['Staff handbook', 'edit']]);
});

test('an admin moves a member\'s boards to someone else, within their storage limit', async () => {
  const heir = owner;
  const neoId = srv.db.prepare("SELECT id FROM users WHERE member_id = 'T-11'").get().id;
  const before = (await teacher.get('/api/boards')).data.boards.filter((b) => b.access === 'owner').length;
  assert.ok(before >= 1);

  assert.equal((await heir.post(`/api/admin/members/${teacherId}/reassign`, { toMemberId: 'T-10' })).data.error, 'same_member');
  const stuId = srv.db.prepare("SELECT id FROM users WHERE member_id = 'STU-7'").get().id;
  await heir.patch(`/api/admin/members/${stuId}`, { role: 'viewer' });
  assert.equal((await heir.post(`/api/admin/members/${teacherId}/reassign`, { toMemberId: 'STU-7' })).data.error, 'storage_not_allowed', 'viewers cannot keep boards');
  await heir.patch(`/api/admin/members/${neoId}`, { storageLimitMb: 0 });
  assert.equal((await heir.post(`/api/admin/members/${teacherId}/reassign`, { toMemberId: 'T-11' })).status, 507);
  await heir.patch(`/api/admin/members/${neoId}`, { storageLimitMb: null });
  assert.equal((await other.post(`/api/admin/members/${teacherId}/reassign`, { toMemberId: 'T-11' })).status, 404, 'other organisations cannot');

  const r = await heir.post(`/api/admin/members/${teacherId}/reassign`, { toMemberId: 'T-11', keepAccess: 'view' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.moved, before);
  assert.equal(r.data.boards, 0);
  const neo = await emailSignIn(srv, 'neha@adm.test');
  assert.ok((await neo.get('/api/boards')).data.boards.some((b) => b.title === 'Tara lesson' && b.access === 'owner'));
  assert.ok((await teacher.get('/api/boards')).data.boards.some((b) => b.title === 'Tara lesson' && b.access === 'view'));
  assert.equal(audits('member.work_reassigned').length, 1);
});

test('audit export is CSV, scoped to the organisation, formula-safe and itself audited', async () => {
  srv.db.prepare("UPDATE users SET display_name = '=HYPERLINK(\"x\")' WHERE email = 'owner@adm.test'").run();
  const r = await owner.get('/api/admin/audit/export');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/csv/);
  assert.match(r.headers.get('content-disposition'), /attachment; filename="audit-\d{4}-\d{2}-\d{2}\.csv"/);
  const text = String(r.data).replace(/^\uFEFF/, '');
  const lines = text.trim().split('\r\n');
  assert.equal(lines[0], 'time,actor,actor_member_id,action,target_type,target,detail');
  assert.ok(lines.some((l) => l.includes('owner.handover_accepted')));
  assert.ok(lines.some((l) => l.includes(`"'=HYPERLINK(""x"")"`)), 'formula-looking cells are neutralised');
  assert.ok(!text.includes('Ravi'), 'no rows from another organisation');
  assert.ok(audits('audit.exported').length >= 1);
  assert.equal((await owner.get('/api/admin/audit/export?from=nonsense')).status, 400);
  const future = await owner.get('/api/admin/audit/export?from=2999-01-01');
  assert.equal(String(future.data).replace(/^\uFEFF/, '').trim().split('\r\n').length, 1);
  assert.equal((await teacher.get('/api/admin/audit/export')).status, 403);
});
