// OpenID Connect adapter against a local fake provider (labelled fake-provider tests;
// real Google and Microsoft tests need credentials and run separately).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client, lastMail, linkFrom, codeFrom } from '../helpers.js';
import { startFakeOidc } from '../fake-oidc.js';
import { totp } from '../../server/security.js';

let idp, srv, admin;

before(async () => {
  idp = await startFakeOidc();
  srv = await startServer({ providers: { google: idp.provider('google'), microsoft: idp.provider('microsoft') } });
  // An organisation with an MFA-verified owner who can invite people.
  await srv.accounts.bootstrapOwner({ orgCode: 'oidc-org', orgName: 'OIDC Org', ownerName: 'Owner', ownerEmail: 'owner@oidc.test' });
  const token = linkFrom(lastMail(srv.db, 'owner@oidc.test'));
  admin = client(srv.base);
  await admin.post('/api/auth/email/start', { email: 'owner@oidc.test' });
  await admin.post('/api/auth/email/verify', { email: 'owner@oidc.test', code: codeFrom(lastMail(srv.db, 'owner@oidc.test')) });
  await admin.post(`/api/invitations/${token}/accept`);
  const s = await admin.post('/api/mfa/setup');
  await admin.post('/api/mfa/enable', { code: totp(s.data.secret) });
});
after(async () => { await srv.close(); await idp.close(); });

// Walks the redirect chain: app → provider → app callback. Returns the final app redirect.
async function signIn(c, provider, query = '') {
  const start = await c.get(`/api/auth/oidc/${provider}/start${query}`, { redirect: 'manual' });
  assert.equal(start.status, 302);
  const auth = await fetch(start.headers.get('location'), { redirect: 'manual' });
  assert.equal(auth.status, 302);
  const cb = new URL(auth.headers.get('location'));
  return c.get(cb.pathname + cb.search, { redirect: 'manual' });
}

test('authorization request uses PKCE S256, state, nonce and minimal scopes', async () => {
  const r = await client(srv.base).get('/api/auth/oidc/google/start', { redirect: 'manual' });
  const u = new URL(r.headers.get('location'));
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(u.searchParams.get('code_challenge').length >= 43);
  assert.ok(u.searchParams.get('state'));
  assert.ok(u.searchParams.get('nonce'));
  assert.equal(u.searchParams.get('scope'), 'openid email profile');
  assert.equal(u.searchParams.get('redirect_uri'), `${srv.base}/api/auth/oidc/google/callback`);
});

test('invited person signs in with Google: verified email accepts the invitation', async () => {
  await admin.post('/api/admin/members', { displayName: 'Gita', memberId: 'G-1', email: 'gita@oidc.test', role: 'editor' });
  const invite = linkFrom(lastMail(srv.db, 'gita@oidc.test'));
  Object.assign(idp.next, { sub: 'google-sub-gita', email: 'gita@oidc.test', email_verified: true, tamper: null });
  const c = client(srv.base);
  const done = await signIn(c, 'google', `?invite=${invite}`);
  assert.equal(done.status, 302);
  assert.equal(done.headers.get('location'), '/');
  const me = await c.get('/api/me');
  assert.equal(me.data.state, 'active');
  assert.equal(me.data.user.memberId, 'G-1');

  // Next time the same issuer + subject signs straight in, no invitation needed.
  const c2 = client(srv.base);
  await signIn(c2, 'google');
  assert.equal((await c2.get('/api/me')).data.user.memberId, 'G-1');
});

test('an email match alone never links an account', async () => {
  // Same email as Gita, but a different subject: must not get Gita's access.
  Object.assign(idp.next, { sub: 'attacker-sub', email: 'gita@oidc.test', email_verified: true, tamper: null });
  const c = client(srv.base);
  await signIn(c, 'google');
  const me = await c.get('/api/me');
  assert.notEqual(me.data.state, 'active');
});

test('Microsoft email claims are not trusted: invite needs an email code, then both identities link', async () => {
  await admin.post('/api/admin/members', { displayName: 'Mo', memberId: 'M-1', email: 'mo@oidc.test', role: 'viewer' });
  const invite = linkFrom(lastMail(srv.db, 'mo@oidc.test'));
  Object.assign(idp.next, { sub: 'ms-sub-mo', email: 'mo@oidc.test', email_verified: true, tamper: null });
  const c = client(srv.base);
  const r = await signIn(c, 'microsoft', `?invite=${invite}`);
  assert.match(r.headers.get('location'), /^\/invite\/.+\?needs=email$/);
  assert.equal((await c.get('/api/me')).data.state, 'no-membership');
  await c.post('/api/auth/email/start', { email: 'mo@oidc.test' });
  const v = await c.post('/api/auth/email/verify', { email: 'mo@oidc.test', code: codeFrom(lastMail(srv.db, 'mo@oidc.test')) });
  assert.equal(v.data.linked, true);
  assert.equal((await c.post(`/api/invitations/${invite}/accept`)).status, 200);
  const ids = srv.db.prepare("SELECT provider FROM identities i JOIN users u ON u.id = i.user_id WHERE u.member_id = 'M-1' ORDER BY provider").all();
  assert.deepEqual(ids.map((x) => x.provider), ['email', 'microsoft']);
  // Microsoft alone now signs in.
  const c2 = client(srv.base);
  await signIn(c2, 'microsoft');
  assert.equal((await c2.get('/api/me')).data.user.memberId, 'M-1');
});

for (const tamper of ['nonce', 'audience', 'issuer', 'expired']) {
  test(`rejects an ID token with a bad ${tamper}`, async () => {
    Object.assign(idp.next, { sub: 'google-sub-gita', email: 'gita@oidc.test', email_verified: true, tamper });
    const c = client(srv.base);
    const r = await signIn(c, 'google');
    assert.match(r.headers.get('location'), /signin_error=/);
    assert.equal((await c.get('/api/me')).data.state, 'signed-out');
    idp.next.tamper = null;
  });
}

test('state is single use: replaying a callback fails', async () => {
  Object.assign(idp.next, { sub: 'google-sub-gita', email: 'gita@oidc.test', email_verified: true, tamper: null });
  const c = client(srv.base);
  const start = await c.get('/api/auth/oidc/google/start', { redirect: 'manual' });
  const auth = await fetch(start.headers.get('location'), { redirect: 'manual' });
  const cb = new URL(auth.headers.get('location'));
  const first = await c.get(cb.pathname + cb.search, { redirect: 'manual' });
  assert.equal(first.headers.get('location'), '/');
  const replay = await client(srv.base).get(cb.pathname + cb.search, { redirect: 'manual' });
  assert.match(replay.headers.get('location'), /signin_error=bad_state/);
});

test('unconfigured providers are reported, not faked', async () => {
  const r = await client(srv.base).get('/api/auth/oidc/apple/start', { redirect: 'manual' });
  assert.equal(r.status, 404);
  assert.equal(r.data.error, 'provider_unavailable');
});

test('open redirects are refused in return paths', async () => {
  Object.assign(idp.next, { sub: 'google-sub-gita', tamper: null });
  const c = client(srv.base);
  const r = await signIn(c, 'google', '?return=' + encodeURIComponent('//evil.example/x'));
  assert.equal(r.headers.get('location'), '/');
});
