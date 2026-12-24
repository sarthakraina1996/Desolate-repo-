// Who a session is for and who is told; mobile numbers; recordings made without a class.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeOwner, makeMember } from '../helpers.js';
import { fullPhone, showPhone, whatsApp } from '../../shared/phone.js';

let srv, owner, tara, asha, ashaId, dev, devId, ben, benId, other;
const names = (l) => l.map((p) => p.name || p.displayName).sort();
before(async () => {
  srv = await startServer();
  ({ c: owner } = await makeOwner(srv, 'tell-org', 'owner@tell.test', 'Olu'));
  ({ c: tara } = await makeMember(srv, owner, { email: 'tara@tell.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara' }));
  ({ c: asha, id: ashaId } = await makeMember(srv, owner, { email: 'asha@tell.test', memberId: 'S-1', role: 'student', displayName: 'Asha', group: '7A' }));
  ({ c: dev, id: devId } = await makeMember(srv, owner, { email: 'dev@tell.test', memberId: 'S-2', role: 'student', displayName: 'Dev', group: '7A' }));
  ({ c: ben, id: benId } = await makeMember(srv, owner, { email: 'ben@tell.test', memberId: 'S-3', role: 'student', displayName: 'Ben', group: '8B' }));
  const { c: owner2 } = await makeOwner(srv, 'tell-two', 'owner@two.test', 'Ola');
  ({ c: other } = await makeMember(srv, owner2, { email: 'oscar@two.test', memberId: 'T-9', role: 'teacher', displayName: 'Oscar' }));
});
after(() => srv.close());
const soon = () => new Date(Date.now() + 864e5).toISOString();
const mailTo = (a) => srv.db.prepare('SELECT subject, text_body text FROM mail_outbox WHERE to_address = ? ORDER BY created_at, rowid').all(a);
const told = () => srv.app.locals.notices.settled();

test('numbers are kept whole, with the organisation’s country unless another is typed', () => {
  assert.equal(fullPhone('98765 43210'), '+919876543210');
  assert.equal(fullPhone('098765-43210'), '+919876543210');
  assert.equal(fullPhone('919876543210'), '+919876543210');
  assert.equal(fullPhone('+44 7700 900123'), '+447700900123');
  assert.equal(fullPhone('0044 7700 900123'), '+447700900123');
  assert.equal(fullPhone('07700 900123', '44'), '+447700900123');
  assert.equal(fullPhone(''), null);
  for (const bad of ['12345', '1234567890', 'call me', '+91 98765 4321', '<script>']) assert.throws(() => fullPhone(bad), undefined, bad);
  assert.equal(showPhone('+919876543210'), '+91 98765 43210');
  assert.equal(whatsApp('Hi & bye', '+919876543210'), 'https://wa.me/919876543210?text=Hi%20%26%20bye');
  assert.equal(whatsApp('Hi'), 'https://wa.me/?text=Hi');
});

test('a session for a whole class tells that class and nobody else, once', async () => {
  const p = (await tara.get('/api/live/people')).data;
  assert.deepEqual(p.groups, [{ name: '7A', count: 2 }, { name: '8B', count: 1 }]);
  assert.equal(p.last, null);
  assert.ok(!JSON.stringify(p).includes('@'), 'no addresses');
  const r = await tara.post('/api/live/sessions', { title: 'Light', groups: ['7A'], scheduledFor: soon(), settings: { zone: 'Asia/Kolkata' }, tell: { email: true } });
  assert.equal(r.status, 201);
  assert.equal(r.data.told.told, 2);
  await told();
  assert.equal(mailTo('asha@tell.test').at(-1).subject.startsWith('New session: Light, '), true);
  assert.match(mailTo('asha@tell.test').at(-1).subject, /GMT\+5:30|IST/);
  assert.match(mailTo('asha@tell.test').at(-1).text, new RegExp(`/live/${r.data.session.id}`));
  assert.equal(mailTo('ben@tell.test').some((m) => /Light/.test(m.subject)), false);
  const n = (await asha.get('/api/live/notices')).data.notices;
  assert.deepEqual([n[0].kind, n[0].session.title, n[0].session.host], ['new', 'Light', 'Tara']);
  assert.equal((await ben.get('/api/live/notices')).data.notices.length, 0);
  assert.equal((await ben.post(`/api/live/notices/${n[0].id}/seen`)).status, 404);
  assert.equal((await asha.post(`/api/live/notices/${n[0].id}/seen`)).status, 200);
  const st = (await tara.get(`/api/live/sessions/${r.data.session.id}/told`)).data;
  assert.deepEqual(st, { told: 2, seen: 1, email: { queued: 0, sent: 2, failed: 0 }, people: 2 });
  // Next time the same class is offered first.
  assert.deepEqual((await tara.get('/api/live/people')).data.last, { title: 'Light', groups: ['7A'], people: null });
});

test('a session for some people is closed to the rest of the class', async () => {
  const r = await tara.post('/api/live/sessions', { title: 'Extra help', people: [ashaId, benId], scheduledFor: soon(), tell: {} });
  const s = r.data.session;
  assert.deepEqual([...s.people].sort(), [ashaId, benId].sort());
  assert.deepEqual([...s.groups].sort(), ['7A', '8B']);
  assert.equal(r.data.told.told, 2);
  assert.equal(r.data.told.email.sent + r.data.told.email.queued, 0, 'no email unless asked for');
  assert.equal((await dev.get(`/api/live/sessions/${s.id}`)).status, 404);
  assert.equal((await dev.post(`/api/live/sessions/${s.id}/ticket`)).status, 404);
  assert.equal((await asha.get(`/api/live/sessions/${s.id}`)).status, 200);
  assert.equal((await dev.get('/api/live/sessions')).data.sessions.some((x) => x.id === s.id), false);
  assert.equal((await asha.get('/api/live/sessions')).data.sessions.find((x) => x.id === s.id).people, undefined, 'a student does not see who else was chosen');
  // The report expects those two, not both classes.
  await tara.post(`/api/live/sessions/${s.id}/start`); await tara.post(`/api/live/sessions/${s.id}/end`);
  assert.deepEqual(names((await tara.get(`/api/live/sessions/${s.id}/attendance`)).data.rows ?? (await tara.get(`/api/live/sessions/${s.id}/attendance`)).data.people), ['Asha', 'Ben']);
  // People of another organisation cannot be chosen, nor an empty list.
  assert.equal((await other.post('/api/live/sessions', { title: 'X', people: [ashaId] })).status, 400);
  assert.equal((await tara.post('/api/live/sessions', { title: 'X', people: [] })).status, 400);
  assert.equal((await asha.get('/api/live/people')).status, 403);
});

test('changing the time tells people again; cancelling takes the session away and says so', async () => {
  const s = (await tara.post('/api/live/sessions', { title: 'Sound', groups: ['7A'], scheduledFor: soon(), tell: {} })).data.session;
  // Only the title changed, nobody is told.
  await tara.patch(`/api/live/sessions/${s.id}`, { title: 'Sound waves' });
  const mine = async (c) => (await c.get('/api/live/notices')).data.notices.find((n) => n.session.id === s.id);
  await asha.post(`/api/live/notices/${(await mine(asha)).id}/seen`);
  assert.equal(await mine(asha), undefined);
  await tara.patch(`/api/live/sessions/${s.id}`, { scheduledFor: new Date(Date.now() + 2 * 864e5).toISOString(), tell: { email: true } });
  assert.equal((await mine(asha)).kind, 'changed');
  // Moving it to some people: the one left out can no longer open it, or see the message.
  await tara.patch(`/api/live/sessions/${s.id}`, { people: [ashaId] });
  assert.equal(await mine(dev), undefined);
  await tara.patch(`/api/live/sessions/${s.id}`, { people: null, groups: ['7A'] });
  assert.equal((await dev.get(`/api/live/sessions/${s.id}`)).status, 200);
  assert.equal((await asha.post(`/api/live/sessions/${s.id}/cancel`, {})).status, 403);
  const r = await tara.post(`/api/live/sessions/${s.id}/cancel`, { tell: { email: true } });
  assert.equal(r.data.told.told, 2);
  await told();
  assert.equal((await mine(asha)).kind, 'cancelled');
  assert.match(mailTo('asha@tell.test').at(-1).subject, /^Cancelled: Sound waves$/);
  for (const c of [tara, asha]) assert.equal((await c.get('/api/live/sessions')).data.sessions.some((x) => x.id === s.id), false);
  assert.equal((await tara.post(`/api/live/sessions/${s.id}/start`)).status, 409);
  assert.equal((await tara.post(`/api/live/sessions/${s.id}/cancel`, {})).status, 409);
});

test('hosts see numbers of their own people only, and may fill in a missing one', async () => {
  const s = (await tara.post('/api/live/sessions', { title: 'Heat', groups: ['7A'], scheduledFor: soon() })).data.session;
  assert.equal((await owner.put('/api/admin/phones', { rows: [{ memberId: 'S-1', phone: '98765 43210' }, { memberId: 'S-404', phone: '98765 43210' }, { memberId: 'S-3', phone: '12' }] })).data.saved, 1);
  const c = (await tara.get(`/api/live/sessions/${s.id}/contacts`)).data;
  assert.deepEqual(c.people.map((p) => [p.name, p.phone]), [['Asha', '+919876543210'], ['Dev', null]]);
  assert.equal(c.country, '91');
  assert.equal((await asha.get(`/api/live/sessions/${s.id}/contacts`)).status, 403);
  assert.equal((await other.get(`/api/live/sessions/${s.id}/contacts`)).status, 404);
  assert.equal((await tara.put(`/api/live/sessions/${s.id}/contacts/${devId}`, { phone: 'x' })).status, 400);
  assert.equal((await tara.put(`/api/live/sessions/${s.id}/contacts/${devId}`, { phone: '91234 56789' })).data.phone, '+919123456789');
  assert.equal((await tara.put(`/api/live/sessions/${s.id}/contacts/${devId}`, { phone: '91234 56780' })).status, 409, 'changing one is for administrators');
  assert.equal((await tara.put(`/api/live/sessions/${s.id}/contacts/${benId}`, { phone: '91234 56780' })).status, 404, 'Ben is not in this session');
  assert.equal((await tara.put('/api/admin/phones', { rows: [] })).status, 403);
  // The log says that numbers were looked at, never the numbers.
  const log = (await owner.get('/api/admin/audit')).data;
  assert.ok(JSON.stringify(log).includes('live.numbers_shown'));
  assert.ok(!JSON.stringify(log).includes('9876543210'));
  assert.equal((await owner.patch(`/api/admin/members/${ashaId}`, { phone: '' })).status, 200);
  assert.equal((await tara.get(`/api/live/sessions/${s.id}/contacts`)).data.people[0].phone, null);
});

const WEBM = (n = 4096) => { const b = Buffer.alloc(n, 7); Buffer.from([0x1a, 0x45, 0xdf, 0xa3]).copy(b); return b; };
async function upload(c, key, bytes = WEBM()) {
  const res = await fetch(`${srv.base}/api/live/recordings`, { method: 'POST', body: bytes, headers: { 'content-type': 'video/webm', 'x-bright-board': '1', 'x-bb-device': c.device, cookie: c.cookie, 'x-bb-client-key': key, 'x-bb-title': encodeURIComponent('Prisms'), 'x-bb-duration': '61000' } });
  return { status: res.status, data: await res.json() };
}
test('a recording made without a class is private until its maker says who it is for', async () => {
  const r = await upload(tara, 'solo-key-0001');
  assert.equal(r.status, 201);
  const id = r.data.recording.id;
  assert.equal(r.data.recording.alone, true);
  assert.equal((await upload(tara, 'solo-key-0001')).data.recording.id, id, 'sent twice, kept once');
  assert.equal((await upload(asha, 'solo-key-0002')).status, 403);
  assert.equal((await upload(tara, 'solo-key-0003', Buffer.alloc(100, 1))).data.error, 'bad_file');
  const list = (await tara.get('/api/live/recordings')).data.recordings;
  assert.deepEqual(list.map((x) => [x.title, x.session]), [['Prisms', null]]);
  assert.equal((await other.get('/api/live/recordings')).data.recordings.length, 0);
  // It is not a session: nobody finds it among sessions, in reports or in planning.
  for (const c of [tara, owner]) assert.equal((await c.get('/api/live/sessions')).data.sessions.some((s) => s.title === 'Prisms'), false);
  assert.ok(!JSON.stringify((await owner.get('/api/admin/attendance')).data).includes('Prisms'));
  // For Asha alone.
  assert.equal((await other.put(`/api/live/recordings/${id}/audience`, { people: [ashaId] })).status, 404);
  assert.deepEqual((await tara.put(`/api/live/recordings/${id}/audience`, { people: [ashaId] })).data, { people: 1 });
  const sid = r.data.recording.sessionId;
  assert.deepEqual((await tara.get(`/api/live/sessions/${sid}/contacts`)).data.people.map((p) => p.name), ['Asha']);
  const share = (await tara.post(`/api/live/recordings/${id}/shares`, { access: 'members' })).data.share;
  const tok = share.url.split('/r/')[1];
  assert.equal((await asha.get(`/api/replay/${tok}`)).status, 200);
  assert.notEqual((await dev.get(`/api/replay/${tok}`)).status, 200);
  assert.equal((await tara.post(`/api/live/shares/${share.id}/email`, { url: share.url })).status, 200);
  await new Promise((d) => { setTimeout(d, 150); });
  assert.match(mailTo('asha@tell.test').at(-1).subject, /Prisms/);
  assert.equal(mailTo('dev@tell.test').some((m) => /Prisms/.test(m.subject)), false);
  // The whole class instead.
  assert.deepEqual((await tara.put(`/api/live/recordings/${id}/audience`, { audience: 'groups', groups: ['7A'] })).data, { people: 2 });
  assert.equal((await dev.get(`/api/replay/${tok}`)).status, 200);
});
