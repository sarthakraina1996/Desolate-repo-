// Licences, the platform operator and the server check.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer, makeOwner, makeMember, client, lastMail, joinLive } from '../helpers.js';
import { newBoard } from '../../shared/board-model.js';
import { writePackage } from '../../shared/package.js';
import { signLicence, openLicence } from '../../server/services/licence.js';

const pair = crypto.generateKeyPairSync('ed25519'), KEY = 'operator-key-for-tests-0123456789abcdef';
const pem = pair.publicKey.export({ type: 'spki', format: 'pem' });
const inDays = (n) => new Date(Date.now() + n * 864e5).toISOString();
const make = (f = {}) => signLicence({ id: 'L-1', org: 'lic-org', plan: 'School', people: 4, storageGb: 1, issued: inDays(0), until: inDays(365), ...f }, pair.privateKey);

let srv, owner, teacher, tenant;
const op = () => { const c = client(srv.base), h = { headers: { authorization: `Bearer ${KEY}` } }; return { get: (p) => c.get(p, h), post: (p, b) => c.post(p, b, h), put: (p, b) => c.put(p, b, h) }; };
const board = async (c, title = 'Lens') => { const b = newBoard({ title }); return c.putBytes(`/api/boards/${b.id}/package`, await writePackage(b, {}), { 'x-bb-base-version': '0', 'x-bb-op': `op-${b.id}` }).then((r) => ({ ...r, id: b.id })); };
before(async () => {
  srv = await startServer({ env: { BB_LICENCE_PUBLIC_KEY: pem, BB_OPERATOR_KEY: KEY } });
  ({ c: owner } = await makeOwner(srv, 'lic-org', 'owner@lic.test', 'Olga Owner'));
  ({ c: teacher } = await makeMember(srv, owner, { email: 'meera@lic.test', memberId: 'T-1', role: 'teacher', displayName: 'Meera Rao' }));
  tenant = srv.db.prepare("SELECT id FROM tenants WHERE code = 'lic-org'").get().id;
});
after(async () => { await srv.close(); });

test('only BrainADZ’s key makes a licence, and changing one letter breaks it', () => {
  const t = make();
  assert.equal(openLicence(t, pair.publicKey).people, 4);
  const [a, b, c] = t.split('.'), more = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(b, 'base64url')), people: 9999 })).toString('base64url');
  for (const bad of [`${a}.${more}.${c}`, signLicence({ org: 'lic-org', until: inDays(9), issued: inDays(0) }, crypto.generateKeyPairSync('ed25519').privateKey), '', null, 'BBL1.x.y', t.slice(0, -4)]) assert.equal(openLicence(bad, pair.publicKey), null);
  assert.ok(openLicence(t.replace(/(.{50})/g, '$1\n'), pair.publicKey), 'line breaks from an email do not matter');
});

test('without a licence there are 30 days to install one', async () => {
  const l = (await owner.get('/api/admin/licence')).data;
  assert.equal(l.state, 'grace'); assert.equal(l.installed, false); assert.equal(l.used.people, 2);
  for (const [bad, code] of [[make({ org: 'someone-else' }), 'other_org'], ['rubbish', 'bad_licence'], [make({ until: inDays(-1) }), 'ended']]) assert.equal((await owner.put('/api/admin/licence', { licence: bad })).data.error, code);
  assert.equal((await teacher.put('/api/admin/licence', { licence: make() })).status, 403);
  const r = await owner.put('/api/admin/licence', { licence: make() });
  assert.equal(r.data.state, 'active'); assert.equal(r.data.people, 4);
  assert.equal((await owner.put('/api/admin/licence', { licence: make({ issued: inDays(-5), people: 500 }) })).data.error, 'older', 'an old licence cannot come back');
  assert.equal((await owner.get('/api/me')).data.licence.state, 'active'); assert.equal((await teacher.get('/api/me')).data.licence, undefined);
});

test('the number of people is kept to on every way in', async () => {
  const add = (n) => owner.post('/api/admin/members', { displayName: `P ${n}`, memberId: `P-${n}`, role: 'student' });
  const p1 = await add(1); assert.equal(p1.status, 201); assert.equal((await add(2)).status, 201);
  assert.equal((await add(3)).data.error, 'people_full');
  await owner.post(`/api/admin/members/${p1.data.member.id}/cancel`);
  assert.equal((await add(3)).status, 201, 'removing someone makes room');
  srv.db.prepare("UPDATE users SET status = 'suspended' WHERE member_id = 'P-2'").run();
  assert.equal((await add(4)).status, 201);
  const paused = srv.db.prepare("SELECT id FROM users WHERE member_id = 'P-2'").get().id;
  assert.equal((await owner.post(`/api/admin/members/${paused}/reactivate`)).data.error, 'people_full');
  srv.db.prepare("INSERT INTO access_requests (id, tenant_id, email, name, identity_provider, identity_issuer, identity_subject, created_at) VALUES ('rq', ?, 'new@lic.test', 'New', 'email', 'i', 's', '2026-01-01')").run(tenant);
  assert.equal((await owner.post('/api/admin/requests/rq/approve', { role: 'student', memberId: 'R-1' })).data.error, 'people_full');
});

test('the organisation’s storage is kept to, and the board stays with the person', async () => {
  await owner.put('/api/admin/licence', { licence: make({ storageGb: 0 }) });
  const r = await board(teacher); assert.equal(r.status, 507); assert.equal(r.data.error, 'org_storage_full');
  await owner.put('/api/admin/licence', { licence: make({ people: 50 }) });
});

test('a licence that ran out never takes anyone’s work away', async () => {
  const b = await board(teacher, 'Kept'); assert.equal(b.status, 201);
  const planned = (await teacher.post('/api/live/sessions', { title: 'Planned before', kind: 'classroom', audience: 'org' })).data.session.id;
  // Ended 10 days ago: still everything. Ended 40 days ago: no new people or sessions.
  const at = (d) => srv.db.prepare('UPDATE tenant_licences SET token = ?').run(make({ issued: inDays(-400), until: inDays(d) }));
  at(-10); assert.equal((await owner.get('/api/admin/licence')).data.state, 'grace');
  assert.equal((await teacher.post('/api/live/sessions', { title: 'In grace', kind: 'classroom', audience: 'org' })).status, 201);
  at(-40); assert.equal((await owner.get('/api/admin/licence')).data.state, 'lapsed');
  assert.equal((await teacher.post('/api/live/sessions', { title: 'No', kind: 'classroom', audience: 'org' })).data.error, 'licence_lapsed');
  assert.equal((await owner.post('/api/admin/members', { displayName: 'No', memberId: 'N-1', role: 'student' })).data.error, 'licence_lapsed');
  assert.equal((await teacher.getBytes(`/api/boards/${b.id}/versions/head/package`)).status, 200);
  assert.equal((await board(teacher, 'Still saving')).status, 201);
  assert.equal((await teacher.getBytes('/api/me/export')).status, 200);
  assert.equal((await teacher.post(`/api/live/sessions/${planned}/start`)).status, 200);
  const { first } = await joinLive(srv, teacher, planned); assert.equal(first.t, 'welcome');
  await teacher.post(`/api/live/sessions/${planned}/end`);
  assert.equal((await owner.put('/api/admin/licence', { licence: make({ people: 50 }) })).data.state, 'active');
});

test('a reminder goes to the owner once at 30, 7 and 1 days, only if the licence asks', async () => {
  const L = srv.app.locals.licences, n = () => srv.db.prepare("SELECT COUNT(*) n FROM mail_outbox WHERE subject LIKE '%licence%'").get().n;
  const until = inDays(100), day = (d) => Date.parse(until) - d * 864e5 + 1000;
  await owner.put('/api/admin/licence', { licence: make({ people: 50, until }) }); assert.equal(await L.remind(day(5)), 0);
  await owner.put('/api/admin/licence', { licence: make({ people: 50, until, remind: true }) });
  assert.equal(await L.remind(day(31.5)), 0);
  for (const d of [30, 29, 20, 7, 6, 1, 0.5]) await L.remind(day(d));
  assert.equal(n(), 3); assert.match(lastMail(srv.db, 'owner@lic.test').text_body, /everyone keeps their boards/);
});

test('the operator sees counts, never people or boards', async () => {
  for (const [h, s] of [[{}, 401], [{ headers: { authorization: 'Bearer wrong-key-wrong-key-wrong-key-wrong' } }, 401]]) assert.equal((await client(srv.base).get('/api/operator/overview', h)).status, s);
  assert.equal((await owner.get('/api/operator/overview')).status, 401, 'an administrator is not an operator');
  const r = (await op().get('/api/operator/overview')).data, text = JSON.stringify(r), o = r.organisations[0];
  assert.equal(o.people.active, 2); assert.ok(o.boards >= 1); assert.equal(o.licence.state, 'active');
  for (const no of ['Meera', 'Olga', '@lic.test', 'Kept', 'Still saving', 'Planned', 'T-1']) assert.ok(!text.includes(no), no);
  // The key opens nothing else.
  for (const p of ['/api/boards', '/api/admin/members', '/api/admin/audit', '/api/me/export', '/api/live/sessions']) assert.equal((await op().get(p)).status, 401, p);
});

test('an organisation set up by the operator belongs to its owner alone', async () => {
  const r = await op().post('/api/operator/organisations', { name: 'New School', code: 'new-school', kind: 'education', ownerName: 'Nina', ownerEmail: 'nina@new.test' });
  assert.equal(r.status, 201); assert.equal(r.data.ownerReady, false);
  const link = /\/invite\/(\S+)/.exec(lastMail(srv.db, 'nina@new.test').text_body)[1]; assert.ok(!JSON.stringify(r.data).includes(link), 'the owner’s link is not shown to the operator');
  assert.equal((await op().post('/api/operator/organisations', { name: 'X', code: 'NEW-school', kind: 'education', ownerName: 'N', ownerEmail: 'n@new.test' })).data.error, 'code_taken');
  assert.equal((await op().put(`/api/operator/organisations/${r.data.id}/licence`, { licence: make({ org: 'new-school' }) })).data.licence.state, 'active');
});

test('in a paused organisation people can read, download and delete, and nothing else', async () => {
  const b = await board(teacher, 'Before the pause'), s = (await teacher.post('/api/live/sessions', { title: 'S', kind: 'classroom', audience: 'org' })).data.session.id;
  assert.equal((await op().post(`/api/operator/organisations/${tenant}/pause`, { reason: 'Unpaid invoice' })).data.status, 'suspended');
  assert.equal((await teacher.get('/api/me')).data.user.tenant.paused, true);
  assert.equal((await teacher.getBytes(`/api/boards/${b.id}/versions/head/package`)).status, 200);
  assert.equal((await teacher.getBytes('/api/me/export')).status, 200);
  assert.equal((await board(teacher)).data.error, 'org_paused');
  for (const [p, body] of [['/api/live/sessions', { title: 'x' }], [`/api/live/sessions/${s}/ticket`, {}], ['/api/astra/ask', {}]]) assert.equal((await teacher.post(p, body)).data.error, 'org_paused', p);
  assert.equal((await owner.post('/api/admin/members', { displayName: 'x', memberId: 'X-1', role: 'student' })).data.error, 'org_paused');
  // Signing in again still works.
  await teacher.post('/api/auth/logout'); await teacher.post('/api/auth/email/start', { email: 'meera@lic.test' });
  const code = lastMail(srv.db, 'meera@lic.test').text_body.match(/\b(\d{6})\b/)[1];
  assert.equal((await teacher.post('/api/auth/email/verify', { email: 'meera@lic.test', code })).status, 200);
  assert.equal((await teacher.del(`/api/boards/${b.id}`)).status, 200);
  assert.ok((await owner.get('/api/admin/audit')).data.events.some((e) => e.action === 'org.paused' && e.detail.by === 'operator' && e.detail.reason === 'Unpaid invoice'), 'and the organisation can see who did it');
  assert.equal((await op().post(`/api/operator/organisations/${tenant}/resume`)).data.status, 'active');
  assert.equal((await board(teacher)).status, 201);
});

test('the server check names problems and holds nothing private', async () => {
  srv.db.exec('ALTER TABLE calendar_feeds RENAME TO away'); // any fault at all
  assert.equal((await owner.get('/api/me/calendar')).status, 500); srv.db.exec('ALTER TABLE away RENAME TO calendar_feeds');
  const r = (await owner.get('/api/admin/diagnostics')).data, text = JSON.stringify(r);
  assert.equal(r.checks.find((c) => c.title === 'Backup').state, 'bad'); assert.match(r.checks.find((c) => c.title === 'Backup').text, /npm run backup/);
  assert.equal(r.server.errors.at(-1).route, 'GET /api/me/calendar'); assert.ok(!text.includes('calendar_feeds'), 'not what the fault said');
  for (const no of ['Meera', '@lic.test', srv.config.secret, KEY, 'Kept', srv.config.dataDir]) assert.ok(!text.includes(no), no);
  assert.equal((await teacher.get('/api/admin/diagnostics')).status, 403);
});

test('a server with neither key has no licences and no operator door', async () => {
  const s = await startServer();
  try {
    const { c } = await makeOwner(s, 'plain', 'owner@plain.test');
    assert.equal((await c.get('/api/admin/licence')).data.state, 'off'); assert.equal((await c.put('/api/admin/licence', { licence: make() })).data.error, 'licences_off');
    assert.equal((await client(s.base).get('/api/operator/overview', { headers: { authorization: `Bearer ${KEY}` } })).status, 404);
  } finally { await s.close(); }
});
