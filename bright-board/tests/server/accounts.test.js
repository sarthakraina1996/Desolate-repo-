// Accounts and access control: bootstrap, invitations, sign-in, MFA, organisation IDs,
// revocation, access requests and tenant isolation.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client, lastMail, codeFrom, linkFrom, emailSignIn } from '../helpers.js';
import { totp } from '../../server/security.js';

let srv;
before(async () => { srv = await startServer(); });
after(async () => { await srv.close(); });

// Activates the owner of a fresh organisation and returns an MFA-verified admin client.
async function makeOwner(code, email, name = 'Owner') {
  await srv.accounts.bootstrapOwner({ orgCode: code, orgName: `${code} org`, kind: 'both', ownerName: name, ownerEmail: email });
  const token = linkFrom(lastMail(srv.db, email));
  const c = await emailSignIn(srv, email);
  const accepted = await c.post(`/api/invitations/${token}/accept`);
  assert.equal(accepted.status, 200, JSON.stringify(accepted.data));
  const setup = await c.post('/api/mfa/setup');
  const en = await c.post('/api/mfa/enable', { code: totp(setup.data.secret) });
  assert.equal(en.status, 200);
  return { c, secret: setup.data.secret, recovery: en.data.recoveryCodes };
}

test('bootstrap creates exactly one primary owner and refuses a second', async () => {
  await srv.accounts.bootstrapOwner({ orgCode: 'acme-school', orgName: 'Acme School', kind: 'education', ownerName: 'Asha', ownerEmail: 'asha@acme.test' });
  await assert.rejects(
    srv.accounts.bootstrapOwner({ orgCode: 'acme-school', ownerName: 'Bob', ownerEmail: 'bob@acme.test' }),
    /already has a primary owner/,
  );
  const owners = srv.db.prepare("SELECT COUNT(*) n FROM users u JOIN tenants t ON t.id=u.tenant_id WHERE t.code='acme-school' AND is_owner=1").get().n;
  assert.equal(owners, 1);
});

test('the database itself refuses a second owner even if the check is bypassed', () => {
  const t = srv.db.prepare("SELECT id FROM tenants WHERE code='acme-school'").get();
  assert.throws(() => srv.db.prepare(`INSERT INTO users (id, tenant_id, member_id, display_name, role, is_owner, created_at, updated_at)
    VALUES ('x', ?, 'X-1', 'Mallory', 'admin', 1, 'now', 'now')`).run(t.id), /UNIQUE/);
});

test('owner invitation → email code → accept → MFA → admin access', async () => {
  const email = 'asha@acme.test';
  const token = linkFrom(lastMail(srv.db, email));
  const anon = client(srv.base);
  const info = await anon.get(`/api/invitations/${token}`);
  assert.equal(info.status, 200);
  assert.equal(info.data.owner, true);
  assert.match(info.data.maskedEmail, /^as•+@acme\.test$/);

  // Accepting without proving the address is refused.
  const someone = await emailSignIn(srv, 'someone-else@acme.test');
  const refused = await someone.post(`/api/invitations/${token}/accept`);
  assert.equal(refused.status, 403);

  const c = await emailSignIn(srv, email);
  const before = await c.get('/api/me');
  assert.equal(before.data.state, 'no-membership');
  const ok = await c.post(`/api/invitations/${token}/accept`);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.isOwner, true);

  // Admin routes require MFA setup, then verification.
  assert.equal((await c.get('/api/admin/members')).data.error, 'mfa_setup_required');
  const setup = await c.post('/api/mfa/setup');
  assert.match(setup.data.uri, /^otpauth:\/\/totp\//);
  assert.equal((await c.post('/api/mfa/enable', { code: '000000' })).status, 400);
  const en = await c.post('/api/mfa/enable', { code: totp(setup.data.secret) });
  assert.equal(en.data.recoveryCodes.length, 10);
  const list = await c.get('/api/admin/members');
  assert.equal(list.status, 200);
  assert.equal(list.data.members[0].isOwner, true);

  // The invitation cannot be reused.
  assert.equal((await anon.get(`/api/invitations/${token}`)).status, 404);

  // A new session must verify MFA again; a recovery code works once.
  const c2 = await emailSignIn(srv, email);
  assert.equal((await c2.get('/api/admin/members')).data.error, 'mfa_required');
  assert.equal((await c2.post('/api/mfa/verify', { recoveryCode: en.data.recoveryCodes[0] })).status, 200);
  assert.equal((await c2.get('/api/admin/members')).status, 200);

  // Authenticator codes are single-use: the code that turned MFA on can't sign in another
  // session, an older step is refused too, and the next step works once.
  const r3 = await emailSignIn(srv, email);
  const t = Date.now();
  assert.equal((await r3.post('/api/mfa/verify', { code: totp(setup.data.secret, t) })).status, 400);
  assert.equal((await r3.post('/api/mfa/verify', { code: totp(setup.data.secret, t - 30_000) })).status, 400);
  assert.equal((await r3.post('/api/mfa/verify', { code: totp(setup.data.secret, t + 30_000) })).status, 200);
  const r4 = await emailSignIn(srv, email);
  assert.equal((await r4.post('/api/mfa/verify', { code: totp(setup.data.secret, t + 30_000) })).status, 400, 'replayed code refused');
  const c3 = await emailSignIn(srv, email);
  assert.equal((await c3.post('/api/mfa/verify', { recoveryCode: en.data.recoveryCodes[0] })).status, 400);
});

test('email codes: generic response, single use, attempt limit', async () => {
  const c = client(srv.base);
  const unknown = await c.post('/api/auth/email/start', { email: 'nobody@nowhere.test' });
  const known = await c.post('/api/auth/email/start', { email: 'asha@acme.test' });
  assert.deepEqual(unknown.data, known.data);
  assert.equal((await c.post('/api/auth/email/start', { email: 'not-an-email' })).status, 400);

  const code = codeFrom(lastMail(srv.db, 'asha@acme.test'));
  assert.equal((await c.post('/api/auth/email/verify', { email: 'asha@acme.test', code })).status, 200);
  // Replay of the same code fails.
  assert.equal((await client(srv.base).post('/api/auth/email/verify', { email: 'asha@acme.test', code })).status, 400);

  await c.post('/api/auth/email/start', { email: 'limit@acme.test' });
  const good = codeFrom(lastMail(srv.db, 'limit@acme.test'));
  for (let i = 0; i < 5; i++) {
    assert.equal((await c.post('/api/auth/email/verify', { email: 'limit@acme.test', code: '999999' })).status, 400);
  }
  // After the attempt limit even the right code is refused.
  assert.equal((await c.post('/api/auth/email/verify', { email: 'limit@acme.test', code: good })).status, 400);
});

test('admin creates a member, invite by local mail, member accepts and signs in', async () => {
  const { c: admin } = await makeOwner('brainadz', 'sarthak@brainadz.test', 'Sarthak');
  const created = await admin.post('/api/admin/members', {
    displayName: 'Meera Rao', memberId: 'EDU-0042', email: 'meera@brainadz.test', role: 'teacher', group: 'Class 10', workspace: 'education',
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.member.status, 'invited');
  const dup = await admin.post('/api/admin/members', { displayName: 'X', memberId: 'EDU-0042', role: 'student' });
  assert.equal(dup.status, 409);

  const token = linkFrom(lastMail(srv.db, 'meera@brainadz.test'));
  const meera = await emailSignIn(srv, 'meera@brainadz.test');
  const acc = await meera.post(`/api/invitations/${token}/accept`);
  assert.equal(acc.data.user.role, 'teacher');
  assert.deepEqual(acc.data.user.workspaces, ['education']);
  assert.ok(acc.data.user.permissions.includes('session.run'));
  assert.ok(!acc.data.user.permissions.includes('members.manage'));
  // A teacher cannot reach admin routes.
  assert.equal((await meera.get('/api/admin/members')).status, 403);

  // Profile: workspace must be one the grant allows.
  assert.equal((await meera.put('/api/me/profile', { workspace: 'corporate' })).status, 403);
  const p = await meera.put('/api/me/profile', { preferredName: 'Meera', workspace: 'education', writingHand: 'left', saveDestination: 'device' });
  assert.equal(p.data.user.profile.writingHand, 'left');

  // Fresh sign-in later binds straight to the membership.
  const again = await emailSignIn(srv, 'meera@brainadz.test');
  const me = await again.get('/api/me');
  assert.equal(me.data.state, 'active');
  assert.ok(me.data.offlineLeaseUntil);
});

test('suspending a member revokes their sessions immediately', async () => {
  const { c: admin } = await makeOwner('revoke-org', 'boss@revoke.test');
  const m = await admin.post('/api/admin/members', { displayName: 'Ravi', memberId: 'T-1', email: 'ravi@revoke.test', role: 'host' });
  const token = linkFrom(lastMail(srv.db, 'ravi@revoke.test'));
  const ravi = await emailSignIn(srv, 'ravi@revoke.test');
  await ravi.post(`/api/invitations/${token}/accept`);
  assert.equal((await ravi.get('/api/me')).data.state, 'active');
  const s = await admin.post(`/api/admin/members/${m.data.member.id}/suspend`);
  assert.equal(s.data.member.status, 'suspended');
  assert.equal((await ravi.get('/api/me')).data.state, 'signed-out');
  // Signing in again finds no active membership.
  const again = await emailSignIn(srv, 'ravi@revoke.test');
  assert.equal((await again.get('/api/me')).data.state, 'no-membership');
  // The owner cannot be suspended here, nor can admins act on themselves.
  const ownerId = (await admin.get('/api/admin/members')).data.members.find((x) => x.isOwner).id;
  assert.equal((await admin.post(`/api/admin/members/${ownerId}/suspend`)).status, 403);
  assert.equal((await admin.post(`/api/admin/members/${m.data.member.id}/explode`)).status, 400);
});

test('tenant isolation: guessed IDs from another organisation are not found', async () => {
  const { c: a } = await makeOwner('tenant-a', 'a@tenant-a.test');
  const { c: b } = await makeOwner('tenant-b', 'b@tenant-b.test');
  const created = await a.post('/api/admin/members', { displayName: 'Only A', memberId: 'A-1', email: 'only@tenant-a.test', role: 'student' });
  const id = created.data.member.id;
  assert.equal((await b.post(`/api/admin/members/${id}/cancel`)).status, 404);
  assert.equal((await b.post(`/api/admin/members/${id}/resend`)).status, 404);
  const bList = await b.get('/api/admin/members?q=Only');
  assert.equal(bList.data.members.length, 0);
  const bAudit = await b.get('/api/admin/audit');
  assert.ok(bAudit.data.events.every((e) => e.targetId !== id));
});

test('expired and cancelled invitations are refused', async () => {
  const { c: admin } = await makeOwner('expiry-org', 'boss@expiry.test');
  await admin.post('/api/admin/members', { displayName: 'Late', memberId: 'L-1', email: 'late@expiry.test', role: 'student' });
  const token = linkFrom(lastMail(srv.db, 'late@expiry.test'));
  srv.db.prepare("UPDATE invitations SET expires_at = '2000-01-01T00:00:00.000Z' WHERE used_at IS NULL AND user_id IN (SELECT id FROM users WHERE email = 'late@expiry.test')").run();
  const late = await emailSignIn(srv, 'late@expiry.test');
  assert.equal((await late.post(`/api/invitations/${token}/accept`)).status, 404);

  const c = await admin.post('/api/admin/members', { displayName: 'Cancel', memberId: 'C-1', email: 'cancel@expiry.test', role: 'student' });
  const t2 = linkFrom(lastMail(srv.db, 'cancel@expiry.test'));
  await admin.post(`/api/admin/members/${c.data.member.id}/cancel`);
  assert.equal((await client(srv.base).get(`/api/invitations/${t2}`)).status, 404);
});

test('organisation ID without email: activation secret, password, lockout', async () => {
  const { c: admin } = await makeOwner('school-ids', 'boss@ids.test');
  const r = await admin.post('/api/admin/members', { displayName: 'Kabir', memberId: 'STU-7', role: 'student', workspace: 'education' });
  assert.match(r.data.activationSecret, /^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);
  assert.equal(r.data.orgCode, 'school-ids');
  const k = client(srv.base);
  assert.equal((await k.post('/api/auth/org/activate', { orgCode: 'school-ids', memberId: 'STU-7', secret: r.data.activationSecret, password: 'short' })).status, 400);
  assert.equal((await k.post('/api/auth/org/activate', { orgCode: 'school-ids', memberId: 'STU-7', secret: 'AAAA-BBBB-CCCC', password: 'a long passphrase' })).status, 400);
  const ok = await k.post('/api/auth/org/activate', { orgCode: 'school-ids', memberId: 'STU-7', secret: r.data.activationSecret.toLowerCase(), password: 'a long passphrase' });
  assert.equal(ok.status, 200);
  assert.equal((await k.get('/api/me')).data.user.role, 'student');
  // The secret works once.
  assert.equal((await client(srv.base).post('/api/auth/org/activate', { orgCode: 'school-ids', memberId: 'STU-7', secret: r.data.activationSecret, password: 'another passphrase' })).status, 400);

  const l = client(srv.base);
  assert.equal((await l.post('/api/auth/org/login', { orgCode: 'school-ids', memberId: 'STU-7', password: 'a long passphrase' })).status, 200);
  for (let i = 0; i < 5; i++) await client(srv.base).post('/api/auth/org/login', { orgCode: 'school-ids', memberId: 'STU-7', password: 'wrong password!' });
  assert.equal((await client(srv.base).post('/api/auth/org/login', { orgCode: 'school-ids', memberId: 'STU-7', password: 'a long passphrase' })).status, 429);
});

test('request access → pending → admin approves → member can sign in', async () => {
  const { c: admin } = await makeOwner('req-org', 'boss@req.test');
  const p = await emailSignIn(srv, 'priya@req.test');
  assert.equal((await p.get('/api/me')).data.state, 'no-membership');
  // No board data or admin data before approval.
  assert.equal((await p.get('/api/admin/members')).status, 401);
  assert.equal((await p.put('/api/me/profile', { preferredName: 'x' })).status, 403);
  const r1 = await p.post('/api/access-requests', { orgCode: 'req-org', name: 'Priya' });
  const r2 = await p.post('/api/access-requests', { orgCode: 'no-such-org', name: 'Priya' });
  assert.deepEqual(r1.data, r2.data);
  assert.equal((await p.get('/api/me')).data.requests[0].status, 'pending');
  const list = await admin.get('/api/admin/requests');
  assert.equal(list.data.requests.length, 1);
  const d = await admin.post(`/api/admin/requests/${list.data.requests[0].id}/approve`, { role: 'participant', memberId: 'P-1' });
  assert.equal(d.data.member.status, 'active');
  const again = await emailSignIn(srv, 'priya@req.test');
  assert.equal((await again.get('/api/me')).data.user.role, 'participant');
});

test('CSRF header is required on state-changing calls', async () => {
  const res = await fetch(srv.base + '/api/auth/email/start', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'x@y.test' }),
  });
  assert.equal(res.status, 403);
});

test('security headers are present', async () => {
  const res = await fetch(srv.base + '/api/health');
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('limits count the person, so a school behind one address can sign in together', async () => {
  const strict = await startServer({ env: { BB_RATE_LIMIT_SCALE: '1' } });
  try {
    const c = client(strict.base);
    const login = (memberId, password = 'wrong guess here') => c.post('/api/auth/org/login', { orgCode: 'nowhere', memberId, password }).then((r) => r.status);
    // One name: ten tries a minute.
    const same = []; for (let i = 0; i < 12; i++) same.push(await login('S-1'));
    assert.deepEqual([...new Set(same.slice(0, 10))], [401]); assert.equal(same[11], 429);
    // Other people at the same address are not held up by it.
    const others = await Promise.all(Array.from({ length: 60 }, (_, i) => login(`S-${i + 10}`)));
    assert.deepEqual([...new Set(others)], [401]);
    // Guessing across many names still stops: 120 wrong answers a minute from one address.
    const many = []; for (let i = 0; i < 60; i++) many.push(await login(`X-${i}`));
    assert.equal(many.at(-1), 429);
  } finally { await strict.close(); }
});

test('codes go to at most twenty unknown addresses a minute, and the answer does not say so', async () => {
  const strict = await startServer({ env: { BB_RATE_LIMIT_SCALE: '1' } });
  try {
    const c = client(strict.base);
    await strict.accounts.bootstrapOwner({ orgCode: 'mailers', orgName: 'Mailers', kind: 'education', ownerName: 'Olu', ownerEmail: 'olu@mailers.test' });
    const sent = [];
    for (let i = 0; i < 25; i++) sent.push(await c.post('/api/auth/email/start', { email: `r${i}@rate.test` }));
    assert.ok(sent.every((r) => r.status === 200 && JSON.stringify(r.data) === JSON.stringify(sent[0].data)));
    assert.equal(strict.db.prepare("SELECT COUNT(*) n FROM mail_outbox WHERE to_address LIKE '%@rate.test'").get().n, 20);
    await c.post('/api/auth/email/start', { email: 'olu@mailers.test' });
    assert.equal(strict.db.prepare("SELECT COUNT(*) n FROM mail_outbox WHERE to_address = 'olu@mailers.test'").get().n, 2, 'a member still gets a code, after the invitation');
  } finally { await strict.close(); }
});

test('password guesses sent all at once are counted one by one', async () => {
  const s = await startServer({ env: { BB_MAIL_TRANSPORT: 'none' } });
  try {
    await s.accounts.bootstrapOwner({ orgCode: 'racers', orgName: 'Racers', kind: 'education', ownerName: 'Olu', ownerEmail: 'olu@racers.test' }).catch(() => {});
    const owner = s.db.prepare('SELECT * FROM users WHERE is_owner = 1').get();
    const made = await s.accounts.createMember(owner, { displayName: 'Ravi', memberId: 'T-1', role: 'teacher', workspace: 'education' });
    const c = client(s.base), PASS = 'the real password 9';
    assert.equal((await c.post('/api/auth/org/activate', { orgCode: 'racers', memberId: 'T-1', secret: made.activationSecret, password: PASS })).status, 200);
    const guess = (password) => client(s.base).post('/api/auth/org/login', { orgCode: 'racers', memberId: 'T-1', password });
    const all = await Promise.all(Array.from({ length: 20 }, (_, i) => guess(`guess number ${i}`)));
    assert.equal(all.filter((r) => r.data.error === 'bad_login').length, 5, 'only five were looked at');
    assert.equal((await guess(PASS)).data.error, 'locked', 'and the account is locked, even for the right password');
    s.db.prepare("UPDATE users SET locked_until = '2000-01-01T00:00:00.000Z', failed_logins = 0").run();
    assert.equal((await guess(PASS)).status, 200);
    assert.equal(s.db.prepare("SELECT failed_logins n FROM users WHERE member_id = 'T-1'").get().n, 0);
    // One activation secret, two people at once: one of them gets it.
    const two = await s.accounts.createMember(owner, { displayName: 'Sam', memberId: 'T-2', role: 'teacher', workspace: 'education' });
    const act = await Promise.all([1, 2].map(() => client(s.base).post('/api/auth/org/activate', { orgCode: 'racers', memberId: 'T-2', secret: two.activationSecret, password: PASS })));
    assert.deepEqual(act.map((r) => r.status).sort(), [200, 400]);
  } finally { await s.close(); }
});
