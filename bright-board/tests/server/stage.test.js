// The audience stage: hosts publish the presented board page as data; only admitted people and
// the host's share window receive it; participants cannot publish; images are type- and
// size-checked; the share window is not a person and does not count toward attendance.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeOwner, makeMember, liveSocket, joinLive } from '../helpers.js';

let srv;
let owner; let teacher; let asha; let ashaId; let ben; let benId;
before(async () => {
  srv = await startServer({ env: { BB_LIVE_HEARTBEAT_MS: '200' } });
  ({ c: owner } = await makeOwner(srv, 'stage-org', 'owner@stage.test', 'Olu'));
  ({ c: teacher } = await makeMember(srv, owner, { email: 'tara@stage.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara' }));
  ({ c: asha, id: ashaId } = await makeMember(srv, owner, { email: 'asha@stage.test', memberId: 'S-1', role: 'student', displayName: 'Asha', group: '7A' }));
  ({ c: ben, id: benId } = await makeMember(srv, owner, { email: 'ben@stage.test', memberId: 'S-2', role: 'student', displayName: 'Ben', group: '7A' }));
});
after(async () => { await srv.close(); });

const live = async (settings = {}) => {
  const s = (await teacher.post('/api/live/sessions', { title: 'Prisms', groups: ['7A'], settings })).data.session;
  await teacher.post(`/api/live/sessions/${s.id}/start`);
  return s;
};
const frame = { x: 0, y: 0, w: 1200, h: 800 };
const scene = (n = 1) => ({ v: 1, pane: { id: 'p1', title: 'Whiteboard 1' }, page: { index: 0, count: 1, background: 'plain' }, objects: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, type: 'stroke', tool: 'pen', color: '#223F86', width: 4, opacity: 1, points: [[10, 10, 0.5], [40, 40, 0.5]] })) });
const PNG = 'data:image/png;base64,' + Buffer.from('not really a png but base64').toString('base64');

test('the presented page reaches admitted people only; late arrivals get the current page and images', async () => {
  const s = await live();
  const h = await joinLive(srv, teacher, s.id);
  const a = await joinLive(srv, asha, s.id);
  assert.equal(a.first.t, 'waiting');
  h.s.send({ t: 'media', hash: 'img-hash-0001', mime: 'image/png', data: PNG });
  h.s.send({ t: 'scene', scene: scene(2), frame });
  assert.ok(await a.s.none((m) => m.t === 'scene' || m.t === 'media'), 'nothing reaches the waiting room');
  h.s.send({ t: 'admit', subject: `u:${ashaId}` });
  assert.equal((await a.s.next('welcome')).t, 'welcome');
  const media = await a.s.next('media');
  assert.equal(media.hash, 'img-hash-0001');
  const got = await a.s.next('scene');
  assert.equal(got.scene.objects.length, 2);
  assert.deepEqual(got.frame, frame);
  // Live updates: a new page, a reframe, ink in progress and the laser pointer.
  h.s.send({ t: 'scene', scene: scene(3), frame });
  assert.equal((await a.s.next('scene')).scene.objects.length, 3);
  h.s.send({ t: 'frame', frame: { x: 100, y: 50, w: 600, h: 400 } });
  assert.equal((await a.s.next('frame')).frame.x, 100);
  h.s.send({ t: 'ink', stroke: { id: 'live1', tool: 'pen', color: '#000', width: 3, opacity: 1, points: [[1, 2, 0.5]] } });
  assert.equal((await a.s.next('ink')).stroke.id, 'live1');
  h.s.send({ t: 'ink', cancel: 'live1' });
  assert.equal((await a.s.next('ink')).cancel, 'live1');
  h.s.send({ t: 'pointer', x: 5, y: 6 });
  assert.deepEqual(await a.s.next('pointer'), { t: 'pointer', x: 5, y: 6 });
  h.s.send({ t: 'pointer', off: true });
  assert.equal((await a.s.next('pointer')).off, true);
  // The sender does not get its own page back.
  assert.ok(await h.s.none('scene'));
  // A late arrival is sent the latest page and framing.
  const b = await joinLive(srv, ben, s.id);
  h.s.send({ t: 'admit', subject: `u:${benId}` });
  await b.s.next('welcome');
  const late = await b.s.next('scene');
  assert.equal(late.scene.objects.length, 3);
  assert.equal(late.frame.x, 100);
  for (const x of [h, a, b]) x.s.close();
});

test('participants cannot publish, and oversized messages from them close the socket', async () => {
  const s = await live({ waitingRoom: false });
  const h = await joinLive(srv, teacher, s.id);
  const a = await joinLive(srv, asha, s.id);
  for (const t of ['scene', 'ink', 'pointer', 'media']) {
    a.s.send({ t, scene: scene(), frame, stroke: { id: 'x', points: [] }, x: 1, y: 1, hash: 'img-hash-0002', mime: 'image/png', data: PNG });
    assert.equal((await a.s.next('error')).code, 'not_host');
  }
  assert.ok(await h.s.none((m) => ['scene', 'ink', 'pointer', 'media'].includes(m.t)));
  a.s.send({ t: 'chat', text: 'x'.repeat(40 * 1024) });
  assert.equal(await a.s.closed, 1009);
  h.s.close();
});

test('images are checked by type and size, kept once, and the stage is validated', async () => {
  const s = await live({ waitingRoom: false });
  const h = await joinLive(srv, teacher, s.id);
  const a = await joinLive(srv, asha, s.id);
  h.s.send({ t: 'media', hash: 'img-hash-0003', mime: 'image/svg+xml', data: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' });
  assert.equal((await h.s.next('error')).code, 'bad_media');
  h.s.send({ t: 'media', hash: 'img-hash-0003', mime: 'image/png', data: 'data:text/html;base64,PGI+' });
  assert.equal((await h.s.next('error')).code, 'bad_media');
  h.s.send({ t: 'media', hash: '../../etc', mime: 'image/png', data: PNG });
  assert.equal((await h.s.next('error')).code, 'bad_media');
  h.s.send({ t: 'media', hash: 'img-hash-0003', mime: 'image/png', data: 'data:image/png;base64,' + 'A'.repeat(5_600_000) });
  assert.equal((await h.s.next('error')).code, 'bad_media');
  h.s.send({ t: 'media', hash: 'img-hash-0003', mime: 'image/png', data: PNG });
  h.s.send({ t: 'media', hash: 'img-hash-0003', mime: 'image/png', data: PNG });
  await a.s.next('media');
  assert.ok(await a.s.none('media'), 'sent once');
  h.s.send({ t: 'scene', scene: { objects: 'nope' }, frame });
  assert.equal((await h.s.next('error')).code, 'bad_scene');
  h.s.send({ t: 'scene', scene: scene(), frame: { x: 0, y: 0, w: -1, h: 5 } });
  assert.equal((await h.s.next('error')).code, 'bad_scene');
  for (const x of [h, a]) x.s.close();
});

test('ink and pointer are rate limited per connection', async () => {
  const s = await live({ waitingRoom: false });
  const h = await joinLive(srv, teacher, s.id);
  const a = await joinLive(srv, asha, s.id);
  for (let i = 0; i < 200; i++) h.s.send({ t: 'pointer', x: i, y: i });
  await new Promise((r) => setTimeout(r, 400));
  const n = a.s.seen.filter((m) => m.t === 'pointer').length;
  assert.ok(n > 0 && n <= 180, `relayed ${n}`);
  for (const x of [h, a]) x.s.close();
});

test('a share window is for hosts, is not a person, never counts, and closes when the session ends', async () => {
  const s = await live();
  assert.equal((await asha.post(`/api/live/sessions/${s.id}/ticket`, { mode: 'share' })).data.error, 'not_host');
  const h = await joinLive(srv, teacher, s.id);
  h.s.send({ t: 'scene', scene: scene(1), frame });
  await new Promise((r) => setTimeout(r, 100));
  const t = (await teacher.post(`/api/live/sessions/${s.id}/ticket`, { mode: 'share' })).data.ticket;
  const win = await liveSocket(srv, t);
  assert.equal((await win.next('share.welcome')).session.title, 'Prisms');
  assert.equal((await win.next('scene')).scene.objects.length, 1);
  // Not listed as a person, and no extra attendance.
  const state = await h.s.next((m) => m.t === 'state', 500).catch(() => null);
  if (state) assert.equal(state.people.filter((p) => p.name === 'Tara')[0].devices, 1);
  assert.ok(await win.none('state'));
  assert.equal(srv.db.prepare("SELECT COUNT(*) n FROM attendance_intervals WHERE session_id = ?").get(s.id).n, 1, 'only the host connection');
  // It only watches.
  win.send({ t: 'chat', text: 'hello' });
  win.send({ t: 'scene', scene: scene(9), frame });
  assert.ok(await h.s.none((m) => m.t === 'message' || m.t === 'scene'));
  h.s.send({ t: 'pointer', x: 1, y: 1 });
  await win.next('pointer');
  await teacher.post(`/api/live/sessions/${s.id}/end`);
  assert.equal(await win.closed, 4000);
  h.s.close();
});
