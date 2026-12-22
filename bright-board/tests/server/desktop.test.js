// Bright Board on a computer of its own: first-run setup, running without mail, HTTPS.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { startServer, client } from '../helpers.js';
import { loadConfig } from '../../server/config.js';

const KEY = 'k'.repeat(32);
const env = { BB_DESKTOP: '1', BB_SETUP_KEY: KEY, BB_MAIL_TRANSPORT: 'none' };
const org = { token: KEY, orgName: 'Lakeside School', orgCode: 'lakeside', kind: 'education', name: 'Asha', memberId: 'ADMIN-0001', password: 'correct horse 9' };

test('first-run setup: only with the key, only once, and the owner still needs two-step', async () => {
  const s = await startServer({ env }), c = client(s.base);
  try {
    const me = (await c.get('/api/me')).data;
    assert.equal(me.state, 'signed-out'); assert.equal(me.setup, true); assert.equal(me.mail, false); assert.equal(me.desktop, true);
    assert.equal((await c.post('/api/setup', { ...org, token: 'no' })).status, 403);
    assert.equal((await c.post('/api/setup', { ...org, token: undefined })).status, 403);
    for (const [bad, code] of [[{ password: 'short' }, 'weak_password'], [{ orgCode: 'a b' }, 'bad_org_code'], [{ name: ' ' }, 'bad_name'], [{ kind: 'x' }, 'bad_kind'], [{ orgName: '' }, 'bad_org_name']]) {
      const r = await c.post('/api/setup', { ...org, ...bad }); assert.equal(r.status, 400); assert.equal(r.data.code || r.data.error, code);
    }
    assert.equal((await c.post('/api/setup', org)).status, 201);
    const refused = await c.get('/api/admin/members'); // an owner turns on two-step first
    assert.equal(refused.status, 403); assert.equal(refused.data.error, 'mfa_setup_required');
    const other = client(s.base);
    assert.equal((await other.post('/api/setup', { ...org, orgCode: 'second' })).status, 409);
    assert.equal((await other.get('/api/me')).data.setup, false);
    assert.equal(s.db.prepare("SELECT count(*) n FROM audit_events WHERE action = 'owner.activated'").get().n, 1);
    assert.ok(!JSON.stringify(s.db.prepare('SELECT * FROM audit_events').all()).includes(org.password));
  } finally { await s.close(); }
});

test('a server that was not started by the launcher has no setup and no launcher commands', async () => {
  const s = await startServer(), c = client(s.base);
  try {
    assert.equal((await c.get('/api/me')).data.setup, false);
    assert.equal((await c.post('/api/setup', { ...org, token: 'null' })).status, 403);
    assert.equal((await c.post('/api/setup', { ...org, token: null })).status, 403);
    assert.equal((await c.get('/api/desktop', { headers: { 'x-bb-launcher': KEY } })).status, 404);
    assert.equal((await c.post('/api/desktop/stop', {}, { headers: { 'x-bb-launcher': 'null' } })).status, 404);
  } finally { await s.close(); }
  const d = await startServer({ env }), c2 = client(d.base);
  try {
    assert.equal((await c2.get('/api/desktop')).status, 404);
    assert.equal((await c2.get('/api/desktop', { headers: { 'x-bb-launcher': 'x'.repeat(32) } })).status, 404);
    assert.equal((await c2.get('/api/desktop', { headers: { 'x-bb-launcher': KEY } })).status, 200);
  } finally { await d.close(); }
});

test('without mail: sign-in by email says so, and a member with an address gets a secret by hand', async () => {
  const s = await startServer({ env });
  try {
    const c = client(s.base);
    const r = await c.post('/api/auth/email/start', { email: 'someone@example.test' });
    assert.equal(r.status, 409); assert.match(JSON.stringify(r.data), /no mail/);
    await s.accounts.setUp({ ...org, deviceId: null });
    const admin = s.db.prepare('SELECT * FROM users WHERE is_owner = 1').get();
    const made = await s.accounts.createMember(admin, { displayName: 'Ravi', memberId: 'T-1', email: 'ravi@example.test', role: 'teacher', workspace: 'education' });
    assert.match(made.activationSecret, /^\w{4}-\w{4}-\w{4}$/);
    await assert.rejects(async () => s.accounts.resendInvitation(admin, s.db.prepare("SELECT id FROM users WHERE member_id = 'T-1'").get().id), /no mail/i);
    const act = await c.post('/api/auth/org/activate', { orgCode: 'lakeside', memberId: 'T-1', secret: made.activationSecret, password: 'teacher pass 77' });
    assert.equal(act.status, 200, JSON.stringify(act.data));
    assert.equal((await c.get('/api/me')).data.state, 'active');
  } finally { await s.close(); }
});

test('production still refuses the local test outbox, and unknown mail settings', () => {
  const secret = 'a-long-enough-secret-for-production-use';
  assert.throws(() => loadConfig({ BB_ENV: 'production', BB_SECRET: secret, BB_MAIL_TRANSPORT: 'capture' }));
  assert.throws(() => loadConfig({ BB_ENV: 'production', BB_SECRET: secret, BB_MAIL_TRANSPORT: 'pigeon' }), /smtp, none/);
  assert.equal(loadConfig({ BB_ENV: 'production', BB_SECRET: secret, BB_MAIL_TRANSPORT: 'none' }).mail.transport, 'none');
});

test('it serves HTTPS itself when given a certificate', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-tls-')), key = path.join(dir, 'k.pem'), cert = path.join(dir, 'c.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  const s = await startServer({ env: { BB_TLS_KEY: key, BB_TLS_CERT: cert } });
  try {
    const port = new URL(s.base).port;
    const got = await new Promise((done, no) => { https.get({ host: '127.0.0.1', port, path: '/api/health', ca: fs.readFileSync(cert) }, (r) => { let b = ''; r.on('data', (d) => { b += d; }).on('end', () => done(JSON.parse(b))); }).on('error', no); });
    assert.equal(got.ok, true);
  } finally { await s.close(); fs.rmSync(dir, { recursive: true }); }
});
