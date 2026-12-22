// Connections to learning and business systems, against fakes (labelled fake-provider tests).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer, makeOwner, makeMember, client } from '../helpers.js';
import { fakeSchool } from '../fake-school.js';
import { checkUrl, createSafeFetch, isPrivateAddress } from '../../server/net-guard.js';
import { calendar, fold } from '../../shared/ics.js';

const lms = { kind: 'oneroster', name: 'School LMS', url: 'https://lms.example.com/ims/oneroster/v1p1/', tokenUrl: 'https://lms.example.com/token', clientId: 'cid', secret: 'csecret' };
async function setup(name) {
  const S = fakeSchool(), srv = await startServer({}, { fetchImpl: S.fetch });
  const { c: owner } = await makeOwner(srv, name, `o@${name}.test`, 'Olu');
  S.users.s3[2] = `o@${name}.test`;
  return { S, srv, owner };
}
const wait = async (f) => { for (let i = 0; i < 100; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail('timed out'); };

test('a OneRoster class list is previewed, then only the ticked people are brought in', async () => {
  const { S, srv, owner } = await setup('con-or');
  await makeMember(srv, owner, { email: 'x@con-or.test', memberId: 'T-9', role: 'teacher', displayName: 'Someone Else' });
  const made = await owner.post('/api/admin/connectors', lms);
  assert.equal(made.status, 201, JSON.stringify(made.data));
  assert.ok(!JSON.stringify(made.data).includes('csecret') && !JSON.stringify(srv.db.prepare('SELECT * FROM connectors').all()).includes('csecret'));
  const id = made.data.connector.id, at = `/api/admin/connectors/${id}`;
  const { classes } = (await owner.post(`${at}/classes`)).data;
  assert.equal(classes.length, 121, 'every page is read and removed classes are left out');
  const pick = [{ id: 'c1', group: '7A' }, { id: 'c2', group: '7B' }];
  const people = srv.db.prepare('SELECT COUNT(*) n FROM users').get().n;
  const p = (await owner.post(`${at}/preview`, { classes: pick })).data.people;
  assert.equal(srv.db.prepare('SELECT COUNT(*) n FROM users').get().n, people, 'a preview changes nothing');
  const by = Object.fromEntries(p.map((x) => [x.externalId, x]));
  assert.deepEqual([by.s1.action, by.s1.group, by.s1.also, by.s1.role], ['create', '7A', true, 'student']);
  assert.equal(by.t1.role, 'teacher');
  assert.match(by.s3.why, /administrator/); // the list names the owner as a student
  assert.match(by.s4.why, /already belongs/);
  const r = (await owner.post(`${at}/apply`, { classes: pick, people: ['s1', 's2', 's3', 's4'] })).data.results;
  assert.deepEqual(r.filter((x) => x.ok).map((x) => x.externalId).sort(), ['s1', 's2']);
  assert.ok(r.find((x) => x.externalId === 's2').activationSecret, 'no email: a one-time secret to hand over');
  const asha = srv.db.prepare("SELECT * FROM users WHERE member_id = 'S-101'").get();
  assert.deepEqual([asha.role, asha.group_name, asha.status], ['student', '7A', 'invited']);
  assert.equal(srv.db.prepare("SELECT role FROM users WHERE email = 'o@con-or.test'").get().role, 'admin');
  // Later: Asha moves to 7B, and Ben leaves. Ben is mentioned, not removed.
  S.classes.c1[2] = [];
  const again = (await owner.post(`${at}/preview`, { classes: pick })).data;
  const a = again.people.find((x) => x.externalId === 's1');
  assert.deepEqual([a.action, a.from, a.group], ['move', '7A', '7B']);
  assert.deepEqual(again.gone.map((x) => x.memberId), ['S-102']);
  await owner.post(`${at}/apply`, { classes: pick, people: ['s1'] });
  assert.equal(srv.db.prepare("SELECT group_name g FROM users WHERE member_id = 'S-101'").get().g, '7B');
  assert.equal(srv.db.prepare("SELECT status s FROM users WHERE member_id = 'S-102'").get().s, 'invited');
  S.down = true;
  assert.equal((await owner.post(`${at}/classes`)).data.message, 'School LMS is not answering.');
  await srv.close();
});

test('Moodle: token in the body, roles read, a wrong token explained; only admins, only their own', async () => {
  const { S, srv, owner } = await setup('con-mo');
  const bad = (await owner.post('/api/admin/connectors', { kind: 'moodle', url: 'https://moodle.example.com', secret: 'nope' })).data.connector.id;
  assert.equal((await owner.post(`/api/admin/connectors/${bad}/classes`)).data.message, 'Moodle did not accept the token.');
  const id = (await owner.post('/api/admin/connectors', { kind: 'moodle', url: 'https://moodle.example.com', secret: 'mtoken' })).data.connector.id;
  assert.deepEqual((await owner.post(`/api/admin/connectors/${id}/classes`)).data.classes, [{ id: '5', name: 'Physics 10', code: 'PHY10' }]);
  const p = (await owner.post(`/api/admin/connectors/${id}/preview`, { classes: [{ id: '5', group: '10' }] })).data.people;
  assert.deepEqual(p.map((x) => [x.name, x.role, x.memberId]), [['Ira Das', 'student', 'moodle-31'], ['Mr Sen', 'teacher', 'STAFF-7']]);
  assert.ok(!S.log.some((l) => l.url.includes('mtoken')), 'the token never travels in an address');
  const { c: teacher } = await makeMember(srv, owner, { email: 't@con-mo.test', memberId: 'T-1', role: 'teacher', displayName: 'T' });
  assert.equal((await teacher.get('/api/admin/connectors')).status, 403);
  const { c: other } = await makeOwner(srv, 'con-other', 'o@other.test', 'Oz');
  assert.equal((await other.post(`/api/admin/connectors/${id}/classes`)).status, 404);
  await srv.close();
});

test('webhooks are signed, carry IDs not names, retry, and stop when paused', async () => {
  const { S, srv, owner } = await setup('con-hook');
  const { c: teacher } = await makeMember(srv, owner, { email: 't@con-hook.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara Teacher' });
  await makeMember(srv, owner, { email: 'k@con-hook.test', memberId: 'S-1', role: 'student', displayName: 'Kid Name', group: '7A' });
  const made = (await owner.post('/api/admin/connectors', { kind: 'webhook', name: 'ERP', url: 'https://erp.example.com/in', events: ['session.scheduled', 'session.ended'], attendance: true })).data;
  assert.match(made.signingSecret, /^whsec_/);
  assert.ok(!('signingSecret' in (await owner.get('/api/admin/connectors')).data.connectors[0]));
  const { session } = (await teacher.post('/api/live/sessions', { title: 'Optics', groups: ['7A'], scheduledFor: new Date(Date.now() + 36e5).toISOString() })).data;
  await wait(() => S.hooks.length === 1);
  const { headers: h, body } = S.hooks[0];
  const want = crypto.createHmac('sha256', Buffer.from(made.signingSecret.slice(6), 'base64')).update(`${h['webhook-id']}.${h['webhook-timestamp']}.${body}`).digest('base64');
  assert.equal(h['webhook-signature'], `v1,${want}`);
  assert.equal(JSON.parse(body).type, 'session.scheduled');
  // The receiver is down for the next one: kept, and tried again when due.
  S.hookStatus = 500;
  await teacher.post(`/api/live/sessions/${session.id}/start`);
  await teacher.post(`/api/live/sessions/${session.id}/end`);
  await wait(() => S.hooks.length === 2);
  await wait(() => srv.db.prepare("SELECT attempts a FROM webhook_deliveries WHERE event = 'session.ended'").get().a === 1);
  const ended = JSON.parse(S.hooks[1].body);
  assert.deepEqual(ended.data.attendance, [{ memberId: 'S-1', status: 'absent', minutes: 0 }]);
  assert.ok(!S.hooks[1].body.includes('Kid Name') && !S.hooks[1].body.includes('Tara Teacher'));
  S.hookStatus = 204;
  srv.db.exec("UPDATE webhook_deliveries SET next_at = '2000-01-01T00:00:00.000Z' WHERE state = 'waiting'");
  await srv.app.locals.connectors.work();
  assert.equal(S.hooks.length, 3); assert.equal(S.hooks[2].headers['webhook-id'], S.hooks[1].headers['webhook-id'], 'a retry keeps its ID');
  assert.deepEqual(srv.db.prepare('SELECT DISTINCT state FROM webhook_deliveries').all().map((r) => r.state), ['sent']);
  await owner.post(`/api/admin/connectors/${made.connector.id}/pause`, { on: true });
  await teacher.post('/api/live/sessions', { title: 'Later', groups: ['7A'], scheduledFor: new Date(Date.now() + 36e5).toISOString() });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(S.hooks.length, 3);
  await srv.close();
});

test('a data key reads attendance for its own organisation until it is revoked', async () => {
  const { srv, owner } = await setup('con-key');
  const { c: teacher } = await makeMember(srv, owner, { email: 't@con-key.test', memberId: 'T-1', role: 'teacher', displayName: 'T' });
  await makeMember(srv, owner, { email: 'k@con-key.test', memberId: 'S-1', role: 'student', displayName: 'Kid', group: '7A' });
  const { session } = (await teacher.post('/api/live/sessions', { title: 'Optics', groups: ['7A'] })).data;
  await teacher.post(`/api/live/sessions/${session.id}/start`); await teacher.post(`/api/live/sessions/${session.id}/end`);
  const { key } = (await owner.post('/api/admin/data-keys', { name: 'Payroll' })).data;
  const ask = (p, k = key) => fetch(`${srv.base}/api/data/v1/${p}`, { headers: { authorization: `Bearer ${k}` } });
  const r = await (await ask('attendance')).json();
  assert.deepEqual(r.rows.map((x) => [x.memberId, x.status]), [['S-1', 'absent']]);
  assert.equal((await (await ask('sessions')).json()).sessions[0].title, 'Optics');
  assert.equal((await ask('attendance', 'bbk_wrong')).status, 401);
  assert.equal((await fetch(`${srv.base}/api/admin/members`, { headers: { authorization: `Bearer ${key}` } })).status, 401, 'a key opens nothing else');
  assert.ok(!JSON.stringify(srv.db.prepare('SELECT * FROM data_keys').all()).includes(key));
  const { keys } = (await owner.get('/api/admin/connectors')).data;
  await owner.del(`/api/admin/data-keys/${keys[0].id}`);
  assert.equal((await ask('attendance')).status, 401);
  await srv.close();
});

test('the calendar feed holds a person’s own sessions and a replaced address stops working', async () => {
  const { srv, owner } = await setup('con-cal');
  const { c: teacher } = await makeMember(srv, owner, { email: 't@con-cal.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara' });
  const { c: kid } = await makeMember(srv, owner, { email: 'k@con-cal.test', memberId: 'S-1', role: 'student', displayName: 'Kid', group: '7A' });
  for (const [title, g] of [['Light, mirrors; lenses', '7A'], ['Other class', '7B']]) await teacher.post('/api/live/sessions', { title, groups: [g], scheduledFor: '2030-01-15T04:30:00Z' });
  const { url } = (await kid.post('/api/me/calendar')).data;
  const anon = client(srv.base);
  const r = await anon.get(new URL(url).pathname);
  assert.match(r.headers.get('content-type'), /text\/calendar/);
  assert.ok(r.data.includes('SUMMARY:Light\\, mirrors\\; lenses\r\n') && r.data.includes('DTSTART:20300115T043000Z'));
  assert.ok(!r.data.includes('Other class'));
  const next = (await kid.post('/api/me/calendar')).data.url;
  assert.equal((await anon.get(new URL(url).pathname)).status, 404);
  assert.equal((await anon.get(new URL(next).pathname)).status, 200);
  await srv.close();
});

test('addresses: only public https, never this network, checked when connecting', async () => {
  for (const bad of ['http://a.example.com', 'https://localhost/x', 'https://127.0.0.1', 'https://10.0.0.8', 'https://[::1]/', 'https://169.254.169.254/latest', 'https://u:p@a.example.com', 'https://intranet', 'https://db.internal', 'https://2130706433/', 'file:///etc/passwd', 'nonsense']) assert.throws(() => checkUrl(bad), undefined, bad);
  assert.equal(checkUrl('https://a.example.com/x').hostname, 'a.example.com');
  assert.equal(checkUrl('http://192.168.1.5/moodle', { allowPrivate: true }).port, '');
  assert.throws(() => checkUrl('http://a.example.com', { allowPrivate: true }));
  for (const ip of ['::ffff:127.0.0.1', '::ffff:7f00:1', 'fd00::1', '100.64.1.1']) assert.ok(isPrivateAddress(ip), ip);
  assert.ok(!isPrivateAddress('8.8.8.8') && !isPrivateAddress('2606:4700::1111'));
  // localtest-style names that point inside are caught at connection time.
  const { default: dns } = await import('node:dns');
  const real = dns.lookup; dns.lookup = (h, o, cb) => cb(null, [{ address: '127.0.0.1', family: 4 }]);
  try { await assert.rejects(createSafeFetch()('https://rebind.example.com/'), /private address/); } finally { dns.lookup = real; }
});

test('calendar lines fold at 75 bytes without splitting a character', () => {
  const text = calendar({ name: 'क्लास', host: 'h', events: [{ id: '1', title: 'प्रकाश का परावर्तन और अपवर्तन, अध्याय दस', start: '2030-01-01T00:00:00Z', text: 'x'.repeat(200), url: 'https://h/live/1' }] });
  for (const l of text.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, l);
  assert.equal(fold('a'.repeat(200)).replace(/\r\n /g, ''), 'a'.repeat(200));
});
