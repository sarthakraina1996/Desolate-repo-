// Breakout groups and live captions: who is where, who can see and hear what, and that nothing
// crosses from one group to another except to a host.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeOwner, makeMember, joinLive } from '../helpers.js';

let srv; let owner; let teacher; let teacherId; const kids = [];
before(async () => {
  srv = await startServer({ env: { BB_LIVE_HEARTBEAT_MS: '200' } });
  ({ c: owner } = await makeOwner(srv, 'bo-org', 'owner@bo.test', 'Olu'));
  ({ c: teacher, id: teacherId } = await makeMember(srv, owner, { email: 't@bo.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara' }));
  for (const [i, name] of ['Asha', 'Ben', 'Cara', 'Dev'].entries()) {
    const m = await makeMember(srv, owner, { email: `k${i}@bo.test`, memberId: `S-${i}`, role: 'student', displayName: name, group: '7A' });
    kids.push({ ...m, name, subject: `u:${m.id}` });
  }
});
after(async () => { await srv.close(); });

async function open(n = 4, settings = {}) {
  const r = await teacher.post('/api/live/sessions', { title: 'Lab', groups: ['7A'], settings: { waitingRoom: false, ...settings } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const id = r.data.session.id;
  await teacher.post(`/api/live/sessions/${id}/start`);
  const h = (await joinLive(srv, teacher, id)).s;
  const s = [];
  for (const k of kids.slice(0, n)) s.push((await joinLive(srv, k.c, id)).s);
  await h.next((m) => m.t === 'state' && m.people.length === n + 1);
  return { id, h, s, done: async () => { await teacher.post(`/api/live/sessions/${id}/end`); } };
}
const latest = (sock, pred) => sock.next((m) => m.t === 'state' && m.groups && pred(m.groups, m));
// Fixed places, so the test knows who is with whom: Asha and Ben in one, Cara and Dev in two.
async function place(r) {
  r.h.send({ t: 'bo.create', count: 2, mode: 'manual', names: ['Lenses'] });
  const made = (await latest(r.h, (g) => g.groups.length === 2)).groups;
  assert.deepEqual(made.groups.map((g) => g.name), ['Lenses', 'Group 2']);
  const ids = made.groups.map((g) => g.id);
  kids.slice(0, r.s.length).forEach((k, i) => r.h.send({ t: 'bo.move', subject: k.subject, group: ids[i < 2 ? 0 : 1] }));
  await latest(r.h, (g) => g.unassigned.length === 0);
  return ids;
}

test('automatic groups are even, only hosts manage them, late joiners go to the smallest', async () => {
  const r = await open(3);
  r.s[0].send({ t: 'bo.create', count: 2 });
  assert.equal((await r.s[0].next('error')).code, 'not_host');
  r.h.send({ t: 'bo.create', count: 2, mode: 'auto' });
  const g = (await latest(r.h, (x) => x.groups.length === 2)).groups;
  assert.deepEqual(g.groups.map((x) => x.n).sort(), [1, 2]);
  r.h.send({ t: 'bo.open', task: 'Find the focal length' });
  const mine = (await latest(r.s[0], (x) => x.open)).groups;
  assert.equal(mine.task, 'Find the focal length');
  // A member sees the names in their own group and only the size of the others.
  assert.ok(mine.groups.find((x) => x.id === mine.mine).members);
  assert.equal(mine.groups.find((x) => x.id !== mine.mine).members, undefined);
  const late = await joinLive(srv, kids[3].c, r.id);
  const lg = (await latest(late.s, (x) => x.mine)).groups;
  assert.deepEqual(lg.groups.map((x) => x.n), [2, 2]);
  await r.done();
});

test('group chat reaches the group and the hosts, never another group', async () => {
  const r = await open(4);
  const ids = await place(r);
  r.s[0].send({ t: 'chat', kind: 'group', text: 'too early' });
  assert.equal((await r.s[0].next('error')).code, 'no_group');
  r.h.send({ t: 'bo.open' });
  await latest(r.s[0], (x) => x.open);
  r.s[0].send({ t: 'chat', kind: 'group', text: 'I got 15 cm' });
  const m = (await r.s[1].next((x) => x.message?.text === 'I got 15 cm')).message;
  assert.equal(m.kind, 'group');
  assert.equal((await r.h.next((x) => x.message?.text === 'I got 15 cm')).message.recipient, `bo:${ids[0]}`);
  assert.ok(await r.s[2].none((x) => x.message?.text === 'I got 15 cm'));
  // Someone who drops and returns reads their own group's chat, not the other one's.
  r.s[1].close(); r.s[2].close();
  assert.ok((await joinLive(srv, kids[1].c, r.id)).first.messages.some((x) => x.text === 'I got 15 cm'));
  assert.ok(!(await joinLive(srv, kids[2].c, r.id)).first.messages.some((x) => x.text === 'I got 15 cm'));
  // An announcement still reaches everyone.
  r.h.send({ t: 'chat', kind: 'announcement', text: 'Two more minutes' });
  await r.s[0].next((x) => x.message?.text === 'Two more minutes');
  await r.s[3].next((x) => x.message?.text === 'Two more minutes');
  await r.done();
});

test('camera and mic signals stay in the group; talk is off unless the host and organisation allow it', async () => {
  const r = await open(4);
  // In the main room everyone is a possible peer, so Asha does learn Cara's connection id there.
  const caraCid = (await r.s[0].next((m) => m.t === 'state' && m.peers.some((p) => p.name === 'Cara'))).peers.find((p) => p.name === 'Cara').cid;
  await place(r);
  r.h.send({ t: 'bo.open', talk: false });
  let st = await latest(r.s[0], (x) => x.open);
  assert.equal(st.you.may.mic, false);
  assert.deepEqual(st.peers.map((p) => p.name).sort(), ['Ben']);
  r.h.send({ t: 'bo.close' });
  await latest(r.s[0], (x) => !x.open);
  r.h.send({ t: 'bo.open', talk: true });
  st = await latest(r.s[0], (x) => x.open);
  assert.equal(st.you.may.mic, true);
  const all = await latest(r.h, (x) => x.open);
  assert.ok(!all.peers.length, 'the host in the main room hears no group');
  const benCid = st.peers[0].cid;
  r.s[0].send({ t: 'rtc', to: benCid, cand: { candidate: 'x', sdpMid: '0', sdpMLineIndex: 0 } });
  await r.s[1].next('rtc');
  r.s[0].send({ t: 'rtc', to: caraCid, cand: { candidate: 'x', sdpMid: '0', sdpMLineIndex: 0 } });
  assert.ok(await r.s[2].none('rtc'), 'a signal to another group is dropped');
  await owner.put('/api/admin/settings', { groupTalk: false });
  r.h.send({ t: 'bo.close' });
  await latest(r.s[1], (x) => !x.open);
  r.h.send({ t: 'bo.open', talk: true });
  await r.s[1].next((m) => m.t === 'state' && m.groups?.open && m.groups.talk === false && !m.you.may.mic);
  await owner.put('/api/admin/settings', { groupTalk: true });
  await r.done();
});

test('the group board is shared inside the group, cleaned, visited and copied by the host', async () => {
  const r = await open(4);
  const ids = await place(r);
  r.h.send({ t: 'bo.open' });
  await r.s[0].next('bo.board'); await r.s[1].next('bo.board');
  const stroke = { id: 's1', type: 'stroke', tool: 'pen', color: '#223F86', width: 4, points: [[0, 0, 0.5], [20, 30, 0.5]], evil: '<script>' };
  r.s[0].send({ t: 'bo.ops', group: ids[0], add: [stroke, { id: 'i', type: 'image', media: 'x' }, { id: 'z', type: 'nonsense' }] });
  const got = await r.s[1].next('bo.ops');
  assert.deepEqual(got.add.map((o) => o.id), ['s1']);
  assert.equal(got.add[0].evil, undefined);
  assert.ok(await r.s[2].none('bo.ops'));
  r.s[2].send({ t: 'bo.ops', group: ids[0], remove: ['s1'] });
  assert.equal((await r.s[2].next('error')).code, 'bad_group');
  r.s[2].send({ t: 'bo.get', group: ids[0] });
  assert.equal((await r.s[2].next('error')).code, 'bad_group');
  // Help reaches the host; visiting answers it and shows the board.
  r.s[1].send({ t: 'bo.help' });
  await r.h.next((x) => x.t === 'notice' && /Lenses asks for help/.test(x.text));
  r.h.send({ t: 'bo.visit', group: ids[0] });
  assert.equal((await r.h.next('bo.board')).objects[0].id, 's1');
  await latest(r.h, (x) => x.here === ids[0] && !x.groups[0].help);
  r.h.send({ t: 'bo.ops', group: ids[0], add: [{ id: 't1', type: 'text', x: 0, y: 0, text: 'Good', size: 28, color: '#223F86' }] });
  assert.equal((await r.s[0].next((x) => x.t === 'bo.ops' && x.add[0]?.id === 't1')).add[0].text, 'Good');
  r.s[0].send({ t: 'bo.ops', group: ids[0], add: [], remove: ['s1'] });
  await r.h.next((x) => x.t === 'bo.ops' && x.remove[0] === 's1');
  // Work is still there to collect after the groups close.
  r.h.send({ t: 'bo.close' });
  await latest(r.s[0], (x) => !x.open);
  r.h.send({ t: 'bo.get', group: ids[0] });
  assert.deepEqual((await r.h.next((x) => x.t === 'bo.board' && x.copy)).objects.map((o) => o.id), ['t1']);
  await r.done();
});

test('people choose a group when the host allows it, and attendance is not interrupted', async () => {
  const r = await open(2);
  r.h.send({ t: 'bo.create', count: 2, mode: 'choose' });
  const g = (await latest(r.h, (x) => x.groups.length === 2)).groups.groups;
  r.h.send({ t: 'bo.open', minutes: 5 });
  assert.ok((await latest(r.s[0], (x) => x.open)).groups.endsAt);
  r.s[0].send({ t: 'bo.join', group: g[1].id });
  await latest(r.s[0], (x) => x.mine === g[1].id);
  r.h.send({ t: 'bo.time', minutes: 1 });
  await r.s[0].next((x) => x.t === 'notice' && /One minute left/.test(x.text));
  r.h.send({ t: 'bo.close' });
  await r.s[0].next((x) => x.t === 'notice' && /back in the main room/.test(x.text));
  assert.equal(srv.db.prepare('SELECT COUNT(*) n FROM attendance_intervals WHERE session_id = ? AND user_id = ?').get(r.id, kids[0].id).n, 1);
  await r.done();
});

test('captions: off by default, only from people who may speak, corrected, never stored', async () => {
  const r = await open(2);
  r.h.send({ t: 'cap', id: 'a', text: 'hello', final: true });
  assert.ok(await r.s[0].none('cap'));
  r.s[0].send({ t: 'caps.set', on: true });
  assert.equal((await r.s[0].next('error')).code, 'not_host');
  r.h.send({ t: 'caps.set', on: true });
  await r.s[0].next((m) => m.t === 'state' && m.session.captions === true);
  r.h.send({ t: 'cap', id: 'a', text: 'light bends when it enters', lang: 'en-IN' });
  assert.equal((await r.s[0].next('cap')).line.final, false);
  r.h.send({ t: 'cap', id: 'a', text: 'Light bends when it enters the grass.', lang: 'en-IN', final: true });
  const line = (await r.s[0].next((m) => m.t === 'cap' && m.line.final)).line;
  r.s[0].send({ t: 'cap', id: 'x', text: 'mic is off', final: true });
  assert.equal((await r.s[0].next('error')).code, 'caption_not_allowed');
  r.s[0].send({ t: 'cap.fix', id: line.id, text: 'hacked' });
  assert.equal((await r.s[0].next('error')).code, 'not_host');
  r.h.send({ t: 'cap.fix', id: line.id, text: 'Light bends when it enters the glass.' });
  assert.equal((await r.s[1].next((m) => m.t === 'cap' && m.line.fixed)).line.text, 'Light bends when it enters the glass.');
  r.s[1].close();
  assert.deepEqual((await joinLive(srv, kids[1].c, r.id)).first.captions.map((l) => l.text), ['Light bends when it enters the glass.']);
  for (const { name } of srv.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()) {
    assert.ok(!JSON.stringify(srv.db.prepare(`SELECT * FROM "${name}"`).all()).includes('Light bends'), `${name} holds caption text`);
  }
  await r.done();
});

test('captions in a group stay with the group and the host', async () => {
  const r = await open(4);
  await place(r);
  r.h.send({ t: 'caps.set', on: true });
  r.h.send({ t: 'bo.open', talk: true });
  await latest(r.s[0], (x) => x.open && x.talk);
  r.s[0].send({ t: 'cap', id: '1', text: 'our lens is convex', final: true });
  assert.equal((await r.s[1].next('cap')).line.name, 'Asha');
  assert.ok(await r.s[2].none('cap'));
  r.s[2].close();
  assert.deepEqual((await joinLive(srv, kids[2].c, r.id)).first.captions, []);
  await r.done();
});
