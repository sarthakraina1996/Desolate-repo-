// Camera, mic and screen: the server relays WebRTC signalling only between admitted people in
// the same room, decides who may turn a camera or mic on, lets hosts turn them off, hands out
// short-lived TURN credentials (never the secret) and keeps the recording indicator honest.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer, makeOwner, makeMember, joinLive } from '../helpers.js';

let srv;
let owner; let teacher; let asha; let ashaId; let ben; let benId; let cara; let caraId;
before(async () => {
  srv = await startServer({ env: { BB_LIVE_HEARTBEAT_MS: '200', BB_TURN_URLS: 'turn:turn.example.test:3478', BB_TURN_SECRET: 'turn-shared-secret-for-tests', BB_STUN_URLS: 'stun:stun.example.test:3478' } });
  ({ c: owner } = await makeOwner(srv, 'media-org', 'owner@media.test', 'Olu'));
  ({ c: teacher } = await makeMember(srv, owner, { email: 'tara@media.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara' }));
  ({ c: asha, id: ashaId } = await makeMember(srv, owner, { email: 'asha@media.test', memberId: 'S-1', role: 'student', displayName: 'Asha', group: '7A' }));
  ({ c: ben, id: benId } = await makeMember(srv, owner, { email: 'ben@media.test', memberId: 'S-2', role: 'student', displayName: 'Ben', group: '7A' }));
  ({ c: cara, id: caraId } = await makeMember(srv, owner, { email: 'cara@media.test', memberId: 'T-2', role: 'teacher', displayName: 'Cara', group: '7A' }));
});
after(async () => { await srv.close(); });

const live = async (settings = {}) => {
  const s = (await teacher.post('/api/live/sessions', { title: 'Lenses', groups: ['7A'], settings })).data.session;
  await teacher.post(`/api/live/sessions/${s.id}/start`);
  return s;
};
const lastState = async (sock, pred = () => true) => sock.next((m) => (m.t === 'state' || m.t === 'welcome') && pred(m));

test('signalling reaches admitted people only, with unknown fields dropped and the sender named by the server', async () => {
  const s = await live();
  const h = await joinLive(srv, teacher, s.id);
  const a = await joinLive(srv, asha, s.id);
  assert.equal(a.first.t, 'waiting');
  // A waiting connection has no peers and cannot be signalled.
  const hs = await lastState(h.s, (m) => m.people.some((p) => p.state === 'waiting'));
  assert.deepEqual(hs.peers, []);
  const waitingCid = srv.app.locals.live.rooms.get(s.id) && [...srv.app.locals.live.rooms.get(s.id).conns].find((c) => c.state === 'waiting').cid;
  h.s.send({ t: 'rtc', to: waitingCid, desc: { type: 'offer', sdp: 'v=0' } });
  assert.ok(await a.s.none('rtc'));
  h.s.send({ t: 'admit', subject: `u:${ashaId}` });
  const welcome = await a.s.next('welcome');
  const hostCid = welcome.peers.find((p) => p.name === 'Tara').cid;
  assert.ok(welcome.you.cid && hostCid && welcome.you.cid !== hostCid);
  const hostView = await lastState(h.s, (m) => m.peers.length === 1);
  assert.equal(hostView.peers[0].cid, welcome.you.cid);
  // Relay: only known fields pass; "from" is set by the server, whatever the sender claims.
  a.s.send({ t: 'rtc', to: hostCid, from: 'spoofed', desc: { type: 'offer', sdp: 'v=0\r\n', extra: 'x' }, streams: { 'abc-123': 'cam', bad: 'mic', 'x y': 'cam' }, prefs: { low: 1 }, html: '<b>' });
  const got = await h.s.next('rtc');
  assert.deepEqual(got, { t: 'rtc', from: welcome.you.cid, desc: { type: 'offer', sdp: 'v=0\r\n' }, streams: { 'abc-123': 'cam' }, prefs: { low: true, audioOnly: false } });
  a.s.send({ t: 'rtc', to: hostCid, cand: { candidate: 'candidate:1 1 udp 1 192.168.1.2 5000 typ host', sdpMid: '0', sdpMLineIndex: 0, junk: 1 } });
  const cand = await h.s.next('rtc');
  assert.deepEqual(Object.keys(cand.cand).sort(), ['candidate', 'sdpMLineIndex', 'sdpMid', 'usernameFragment']);
  // An unknown target or a message with nothing to relay goes nowhere.
  a.s.send({ t: 'rtc', to: 'nobody', desc: { type: 'offer', sdp: 'v=0' } });
  a.s.send({ t: 'rtc', to: hostCid, desc: { type: 'pwned', sdp: 'v=0' } });
  assert.ok(await h.s.none('rtc'));
  h.s.ws.close(); a.s.ws.close();
});

test('the welcome carries short-lived TURN credentials signed with the secret, never the secret itself', async () => {
  const s = await live();
  const h = await joinLive(srv, teacher, s.id);
  const ice = h.first.ice;
  assert.deepEqual(ice[0], { urls: ['stun:stun.example.test:3478'] });
  const turn = ice[1];
  assert.deepEqual(turn.urls, ['turn:turn.example.test:3478']);
  const [expiry] = turn.username.split(':');
  assert.ok(Number(expiry) > Date.now() / 1000 && Number(expiry) < Date.now() / 1000 + 5 * 3600);
  assert.equal(turn.credential, crypto.createHmac('sha1', 'turn-shared-secret-for-tests').update(turn.username).digest('base64'));
  assert.ok(!JSON.stringify(h.first).includes('turn-shared-secret-for-tests'));
  h.s.ws.close();
});

test('participants use a camera or mic only when the session allows it; hosts can turn them off', async () => {
  const s = await live({ waitingRoom: false });
  const h = await joinLive(srv, teacher, s.id);
  const a = await joinLive(srv, asha, s.id);
  assert.deepEqual(a.first.you.may, { mic: false, cam: false, screen: false });
  assert.deepEqual(h.first.you.may, { mic: true, cam: true, screen: true });
  a.s.send({ t: 'media.state', mic: true, cam: true });
  assert.deepEqual((await a.s.next('media.stopped')).kinds, ['mic', 'cam']);
  assert.equal((await a.s.next('error')).code, 'media_not_allowed');
  h.s.send({ t: 'media.state', mic: true, cam: true, screen: true });
  const seen = await lastState(a.s, (m) => m.people.find((p) => p.name === 'Tara')?.media.cam);
  assert.deepEqual(seen.people.find((p) => p.name === 'Tara').media, { mic: true, cam: true, screen: true });
  assert.deepEqual(seen.peers.find((p) => p.name === 'Tara').media, { mic: true, cam: true, screen: true });
  // The host opens cameras and mics to everyone; screens stay with hosts.
  await teacher.patch(`/api/live/sessions/${s.id}`, { settings: { media: 'everyone' } });
  await lastState(a.s, (m) => m.you.may.mic);
  a.s.send({ t: 'media.state', mic: true, cam: true, screen: true });
  assert.deepEqual((await a.s.next('media.stopped')).kinds, ['screen']);
  assert.match((await a.s.next('error')).message, /Only hosts share their screen/);
  await lastState(h.s, (m) => m.people.find((p) => p.name === 'Asha')?.media.mic);
  // A host turns Asha's camera off.
  h.s.send({ t: 'media.stop', subject: `u:${ashaId}`, kinds: ['cam'] });
  const stopped = await a.s.next('media.stopped');
  assert.deepEqual([stopped.kinds, stopped.reason, stopped.by], [['cam'], 'host', 'Tara']);
  const after = await lastState(h.s, (m) => { const p = m.people.find((x) => x.name === 'Asha'); return p?.media.mic && !p.media.cam; });
  assert.equal(after.people.find((p) => p.name === 'Asha').media.screen, false);
  // Participants cannot turn others off.
  a.s.send({ t: 'media.stop', subject: h.first.you.subject });
  assert.equal((await a.s.next('error')).code, 'not_host');
  // Closing the rule again stops Asha's mic.
  await teacher.patch(`/api/live/sessions/${s.id}`, { settings: { media: 'hosts' } });
  const ruled = await a.s.next((m) => m.t === 'media.stopped' && m.reason === 'rules');
  assert.deepEqual(ruled.kinds, ['mic']);
  h.s.ws.close(); a.s.ws.close();
});

test('an admin can switch a member’s camera off for every session', async () => {
  await owner.patch(`/api/admin/members/${caraId}`, { features: { 'media.camera': false } });
  const s = await live({ waitingRoom: false });
  await teacher.post(`/api/live/sessions/${s.id}/cohosts`, { userId: caraId, on: true });
  const c = await joinLive(srv, cara, s.id);
  assert.deepEqual(c.first.you.may, { mic: true, cam: false, screen: false });
  c.s.ws.close();
  await owner.patch(`/api/admin/members/${caraId}`, { features: { 'media.camera': true } });
});

test('recording: hosts with permission only, everyone told, one recorder at a time, audited, and off when the session ends', async () => {
  const s = await live({ waitingRoom: false });
  await teacher.post(`/api/live/sessions/${s.id}/cohosts`, { userId: caraId, on: true });
  const h = await joinLive(srv, teacher, s.id);
  const a = await joinLive(srv, asha, s.id);
  const c = await joinLive(srv, cara, s.id);
  assert.equal(a.first.you.mayRecord, false);
  a.s.send({ t: 'rec', state: 'recording' });
  assert.equal((await a.s.next('error')).code, 'record_not_allowed');
  h.s.send({ t: 'rec', state: 'recording' });
  assert.match((await a.s.next('notice')).text, /started recording.*Private chat is never recorded/);
  const st = await lastState(a.s, (m) => m.session.rec);
  assert.deepEqual([st.session.rec.state, st.session.rec.name, st.session.rec.mine], ['recording', 'Tara', false]);
  assert.equal((await lastState(h.s, (m) => m.session.rec)).session.rec.mine, true);
  // A co-host whose account may record cannot start a second recording.
  c.s.send({ t: 'rec', state: 'recording' });
  assert.equal((await c.s.next('error')).code, 'rec_busy');
  h.s.send({ t: 'rec', state: 'paused' });
  assert.equal((await lastState(a.s, (m) => m.session.rec?.state === 'paused')).session.rec.state, 'paused');
  h.s.send({ t: 'rec', state: 'off' });
  assert.match((await a.s.next((m) => m.t === 'notice' && /stopped recording/.test(m.text))).text, /Tara stopped recording/);
  const actions = srv.db.prepare("SELECT action FROM audit_events WHERE target_id = ? AND action LIKE 'live.recording%' ORDER BY rowid").all(s.id).map((r) => r.action);
  assert.deepEqual(actions, ['live.recording_started', 'live.recording_stopped']);
  // The organisation can turn recording off.
  await owner.put('/api/admin/settings', { recording: false });
  h.s.send({ t: 'rec', state: 'recording' });
  assert.equal((await h.s.next('error')).code, 'record_not_allowed');
  await owner.put('/api/admin/settings', { recording: true });
  // Ending the session while recording closes the indicator in the audit trail.
  h.s.send({ t: 'rec', state: 'recording' });
  await lastState(a.s, (m) => m.session.rec);
  await teacher.post(`/api/live/sessions/${s.id}/end`);
  const last = srv.db.prepare("SELECT action, detail FROM audit_events WHERE target_id = ? AND action LIKE 'live.recording%' ORDER BY rowid DESC LIMIT 1").get(s.id);
  assert.equal(last.action, 'live.recording_stopped');
  assert.match(last.detail, /ended/);
  void benId; void ben;
});
