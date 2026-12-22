// Live studio: sessions, roles, the waiting room, signed links, guests, chat rules, moderated
// questions, polls, moderation, attendance intervals and tenant isolation.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client, makeOwner, makeMember, liveSocket, joinLive } from '../helpers.js';

let srv;
let owner; let teacher; let teacherId;
let asha; let ashaId; let ben; let benId; let cara; let caraId;
let rival; let rivalTeacher;
before(async () => {
  srv = await startServer({ env: { BB_LIVE_HEARTBEAT_MS: '200' } });
  ({ c: owner } = await makeOwner(srv, 'live-org', 'owner@live.test', 'Olu'));
  ({ c: teacher, id: teacherId } = await makeMember(srv, owner, { email: 'tara@live.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara' }));
  ({ c: asha, id: ashaId } = await makeMember(srv, owner, { email: 'asha@live.test', memberId: 'S-1', role: 'student', displayName: 'Asha', group: '7A' }));
  ({ c: ben, id: benId } = await makeMember(srv, owner, { email: 'ben@live.test', memberId: 'S-2', role: 'student', displayName: 'Ben', group: '7A' }));
  ({ c: cara, id: caraId } = await makeMember(srv, owner, { email: 'cara@live.test', memberId: 'S-3', role: 'student', displayName: 'Cara', group: '7B' }));
  ({ c: rival } = await makeOwner(srv, 'rival-live', 'owner@rival-live.test', 'Ravi'));
  ({ c: rivalTeacher } = await makeMember(srv, rival, { email: 'rt@rival-live.test', memberId: 'T-9', role: 'teacher', displayName: 'Rita', group: '7A' }));
});
after(async () => { await srv.close(); });

const newSession = async (body = {}) => {
  const r = await teacher.post('/api/live/sessions', { title: 'Light and prisms', groups: ['7A'], ...body });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.session;
};
const intervals = (sid, userId) => srv.db.prepare('SELECT * FROM attendance_intervals WHERE session_id = ? AND user_id = ? ORDER BY joined_at').all(sid, userId);

test('only hosts create sessions; the class sees it, other classes and organisations do not', async () => {
  assert.equal((await asha.post('/api/live/sessions', { title: 'Mine', groups: ['7A'] })).status, 403);
  assert.equal((await teacher.post('/api/live/sessions', { title: 'No audience', groups: [] })).data.error, 'bad_groups');
  const s = await newSession();
  assert.equal(s.role, 'host');
  assert.deepEqual(s.groups, ['7A']);
  assert.equal(s.settings.waitingRoom, true);
  assert.ok((await asha.get('/api/live/sessions')).data.sessions.some((x) => x.id === s.id && x.role === 'participant'));
  // Participants do not see links, settings or co-hosts.
  const mine = (await asha.get(`/api/live/sessions/${s.id}`)).data.session;
  assert.equal(mine.links, undefined);
  assert.equal(mine.settings, undefined);
  assert.equal((await cara.get(`/api/live/sessions/${s.id}`)).status, 404);
  assert.equal((await cara.post(`/api/live/sessions/${s.id}/ticket`)).status, 404);
  assert.equal((await rivalTeacher.get(`/api/live/sessions/${s.id}`)).status, 404);
  assert.equal((await rivalTeacher.post(`/api/live/sessions/${s.id}/ticket`)).status, 404);
  assert.equal((await asha.patch(`/api/live/sessions/${s.id}`, { title: 'Hijack' })).status, 403);
  assert.equal((await asha.post(`/api/live/sessions/${s.id}/start`)).status, 403);
});

test('a screen that asks for changes only ends up with the same room as one that gets everything', async () => {
  const { merge } = await import('../../client/src/lib/room.js');
  const s = await newSession();
  await teacher.post(`/api/live/sessions/${s.id}/start`);
  const { s: host } = await joinLive(srv, teacher, s.id, { brief: true });
  const { s: whole } = await joinLive(srv, teacher, s.id);
  const { s: a, first: door } = await joinLive(srv, asha, s.id, { brief: true });
  assert.equal(door.t, 'waiting');
  await host.next((m) => m.peopleChanged?.set.some((p) => p.name === 'Asha' && p.state === 'waiting'));
  host.send({ t: 'admit', subject: `u:${ashaId}` });
  await a.next('welcome');
  const { s: b } = await joinLive(srv, ben, s.id, { brief: true });
  host.send({ t: 'admit', subject: `u:${benId}` });
  await b.next('welcome');
  a.send({ t: 'hand', up: true });
  await host.next((m) => m.peopleChanged?.set.some((p) => p.name === 'Asha' && p.hand));
  b.close();
  await a.next((m) => m.peersChanged?.gone.length && m.peopleChanged?.gone.includes(`u:${benId}`));
  await new Promise((r) => { setTimeout(r, 100); });
  // Replays everything a brief screen was sent, from its welcome on.
  const replay = (sock) => {
    let people = [], peers = [];
    for (const m of sock.all) {
      if (m.t === 'welcome') ({ people, peers } = m);
      else if (m.t === 'state') { assert.equal(m.people, undefined); people = merge(people, 'subject', m.peopleChanged); peers = merge(peers, 'cid', m.peersChanged); }
    }
    return { people: people.map((p) => JSON.stringify(p)).sort(), peers: peers.map((p) => p.cid).sort() };
  };
  const full = whole.all.filter((m) => m.people).at(-1);
  assert.deepEqual(replay(host).people, full.people.map((p) => JSON.stringify(p)).sort());
  assert.deepEqual(replay(host).peers, [...full.peers.map((p) => p.cid), full.you.cid].filter((x) => x !== host.all.find((m) => m.t === 'welcome').you.cid).sort());
  const told = a.all.flatMap((m) => [...(m.people || []), ...(m.peopleChanged?.set || [])]);
  assert.ok(told.length && told.every((p) => p.state !== 'waiting'), 'participants never hear who is waiting');
  for (const x of [host, whole, a]) x.close();
});

test('sockets need a same-origin, fresh, single-use ticket', async () => {
  const s = await newSession();
  const t = (await asha.post(`/api/live/sessions/${s.id}/ticket`)).data.ticket;
  await assert.rejects(liveSocket(srv, t, { origin: 'https://evil.example' }), /403/);
  await assert.rejects(liveSocket(srv, t, { origin: null }), /403/);
  await assert.rejects(liveSocket(srv, 'forged.ticket'), /401/);
  const tampered = t.replace(/^./, (ch) => (ch === 'e' ? 'f' : 'e'));
  await assert.rejects(liveSocket(srv, tampered), /401/);
  const ok = await liveSocket(srv, t);
  await assert.rejects(liveSocket(srv, t), /401/); // already used
  ok.close();
  assert.equal((await client(srv.base).post(`/api/live/sessions/${s.id}/ticket`)).status, 401);
});

test('waiting room, start, admission and server-timed attendance', async () => {
  const s = await newSession();
  const a = await joinLive(srv, asha, s.id);
  assert.equal(a.first.t, 'waiting');
  assert.equal(a.first.reason, 'not_started');
  const h = await joinLive(srv, teacher, s.id);
  assert.equal(h.first.t, 'welcome');
  assert.equal(h.first.you.role, 'host');
  assert.ok(h.first.people.some((p) => p.name === 'Asha' && p.state === 'waiting'));
  // Waiting people cannot act.
  a.s.send({ t: 'chat', text: 'hello?' });
  assert.equal((await a.s.next('error')).code, 'waiting');
  // Admission needs a live session.
  h.s.send({ t: 'admit', subject: `u:${ashaId}` });
  assert.equal((await h.s.next('error')).code, 'not_live');
  assert.equal((await teacher.post(`/api/live/sessions/${s.id}/start`)).data.session.status, 'live');
  assert.equal((await a.s.next('waiting')).reason, 'admission');
  assert.equal(intervals(s.id, ashaId).length, 0);
  h.s.send({ t: 'admit', subject: `u:${ashaId}` });
  const w = await a.s.next('welcome');
  assert.equal(w.you.state, 'in');
  assert.ok(Date.parse(w.serverTime));
  assert.equal(intervals(s.id, ashaId).length, 1);
  // A reconnect is admitted straight away and opens a second interval; leaving closes it.
  a.s.close();
  await a.s.closed;
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(intervals(s.id, ashaId)[0].left_at);
  const again = await joinLive(srv, asha, s.id);
  assert.equal(again.first.t, 'welcome');
  assert.equal(intervals(s.id, ashaId).length, 2);
  // Ben is denied and his socket closes.
  const b = await joinLive(srv, ben, s.id);
  assert.equal(b.first.reason, 'admission');
  h.s.send({ t: 'deny', subject: `u:${benId}` });
  await b.s.next('denied');
  assert.equal(await b.s.closed, 4001);
  assert.equal(intervals(s.id, benId).length, 0);
  // Ending closes everything and stops new tickets.
  assert.equal((await asha.post(`/api/live/sessions/${s.id}/end`)).status, 403);
  await teacher.post(`/api/live/sessions/${s.id}/end`);
  await again.s.next('ended');
  assert.ok(intervals(s.id, ashaId).every((i) => i.left_at));
  assert.equal((await asha.post(`/api/live/sessions/${s.id}/ticket`)).status, 410);
  assert.equal((await teacher.post(`/api/live/sessions/${s.id}/start`)).status, 409);
});

test('without a waiting room the class goes straight in once live', async () => {
  const s = await newSession({ settings: { waitingRoom: false } });
  const a = await joinLive(srv, asha, s.id);
  assert.equal(a.first.t, 'waiting');
  await teacher.post(`/api/live/sessions/${s.id}/start`);
  assert.equal((await a.s.next('welcome')).you.state, 'in');
  const b = await joinLive(srv, ben, s.id);
  assert.equal(b.first.t, 'welcome');
  a.s.close(); b.s.close();
  await teacher.post(`/api/live/sessions/${s.id}/end`);
});

async function liveRoom(settings = {}) {
  const s = await newSession({ settings: { waitingRoom: false, ...settings } });
  await teacher.post(`/api/live/sessions/${s.id}/start`);
  const h = await joinLive(srv, teacher, s.id);
  const a = await joinLive(srv, asha, s.id);
  const b = await joinLive(srv, ben, s.id);
  return { s, h: h.s, a: a.s, b: b.s, done: async () => { h.s.close(); a.s.close(); b.s.close(); await teacher.post(`/api/live/sessions/${s.id}/end`); } };
}

test('chat, announcements, moderated questions and private messages follow the rules', async () => {
  const r = await liveRoom();
  r.a.send({ t: 'chat', text: '  Violet bends most?  ' });
  const seenByBen = await r.b.next((m) => m.t === 'message' && m.message.author === `u:${ashaId}`);
  assert.equal(seenByBen.message.text, 'Violet bends most?');
  assert.equal(seenByBen.message.reports, undefined);
  r.a.send({ t: 'chat', kind: 'announcement', text: 'Class is over' });
  assert.equal((await r.a.next('error')).code, 'not_host');
  r.h.send({ t: 'chat', kind: 'announcement', text: 'Read page 12' });
  assert.equal((await r.b.next((m) => m.message?.kind === 'announcement')).message.text, 'Read page 12');
  // A question reaches hosts and its author, then everyone once approved.
  r.a.send({ t: 'chat', kind: 'question', text: 'Why does glass bend light?' });
  const q = (await r.h.next((m) => m.message?.kind === 'question')).message;
  await r.a.next((m) => m.message?.kind === 'question');
  assert.ok(await r.b.none((m) => m.message?.kind === 'question'));
  r.h.send({ t: 'message', id: q.id, action: 'approve' });
  assert.equal((await r.b.next((m) => m.message?.id === q.id)).message.approved, true);
  // Private: to hosts is fine; to another student is refused by default.
  r.a.send({ t: 'chat', kind: 'private', to: 'hosts', text: 'Can I leave early?' });
  const p = await r.h.next((m) => m.message?.kind === 'private');
  assert.equal(p.message.recipient, 'hosts');
  assert.ok(await r.b.none((m) => m.message?.kind === 'private'));
  r.a.send({ t: 'chat', kind: 'private', to: `u:${benId}`, text: 'psst' });
  assert.equal((await r.a.next('error')).code, 'private_off');
  r.h.send({ t: 'chat', kind: 'private', to: `u:${ashaId}`, text: 'Yes, at 3' });
  assert.equal((await r.a.next((m) => m.message?.kind === 'private' && m.message.author === `u:${teacherId}`)).message.text, 'Yes, at 3');
  // Peer private chat needs the organisation's consent.
  assert.equal((await teacher.patch(`/api/live/sessions/${r.s.id}`, { settings: { privateChat: 'everyone' } })).data.error, 'policy');
  // Hosts-only chat.
  await teacher.patch(`/api/live/sessions/${r.s.id}`, { settings: { chat: 'hosts' } });
  await r.a.next((m) => m.t === 'state' && m.session.chat === 'hosts');
  r.a.send({ t: 'chat', text: 'still here' });
  assert.equal((await r.a.next('error')).code, 'chat_off');
  await r.done();
});

test('hosts hide, pin and mute; participants report; bursts are slowed', async () => {
  const r = await liveRoom();
  r.b.send({ t: 'chat', text: 'something rude' });
  const m = (await r.a.next((x) => x.message?.author === `u:${benId}`)).message;
  r.a.send({ t: 'message', id: m.id, action: 'report' });
  await r.a.next((x) => x.t === 'notice');
  assert.equal((await r.h.next((x) => x.message?.id === m.id && x.message.reports === 1)).message.reports, 1);
  r.a.send({ t: 'message', id: m.id, action: 'hide' });
  assert.equal((await r.a.next('error')).code, 'not_host');
  r.h.send({ t: 'message', id: m.id, action: 'hide' });
  assert.equal((await r.a.next('message.removed')).id, m.id);
  assert.equal((await r.h.next((x) => x.message?.id === m.id && x.message.hidden)).message.hidden, true);
  // A late joiner never receives the hidden message.
  const c2 = await joinLive(srv, ben, r.s.id);
  assert.ok(!c2.first.messages.some((x) => x.id === m.id));
  c2.s.close();
  r.h.send({ t: 'chat', text: 'Rules: be kind' });
  const rule = (await r.a.next((x) => x.message?.text === 'Rules: be kind')).message;
  r.h.send({ t: 'message', id: rule.id, action: 'pin' });
  assert.equal((await r.a.next((x) => x.message?.id === rule.id)).message.pinned, true);
  r.h.send({ t: 'mute', subject: `u:${benId}`, on: true });
  await r.b.next((x) => x.t === 'state' && x.you.muted);
  r.b.send({ t: 'chat', text: 'hey' });
  assert.equal((await r.b.next('error')).code, 'muted');
  for (let i = 0; i < 9; i++) r.a.send({ t: 'chat', text: `n${i}` });
  assert.equal((await r.a.next('error')).code, 'slow_down');
  assert.equal(srv.db.prepare("SELECT COUNT(*) n FROM audit_events WHERE action IN ('live.message_reported', 'live.message_hidden')").get().n, 2);
  // Audit rows hold metadata, never message text.
  assert.ok(!srv.db.prepare("SELECT detail FROM audit_events WHERE action LIKE 'live.%'").all().some((x) => x.detail.includes('rude')));
  await r.done();
});

test('hands, polls and removal', async () => {
  const r = await liveRoom();
  r.a.send({ t: 'hand', up: true });
  const st = await r.h.next((x) => x.t === 'state' && x.people.some((p) => p.subject === `u:${ashaId}` && p.hand));
  assert.equal(st.people[0].subject, `u:${ashaId}`); // raised hands first
  r.h.send({ t: 'hand', subject: `u:${ashaId}`, up: false });
  await r.a.next((x) => x.t === 'state' && !x.you.hand);
  r.a.send({ t: 'poll.create', question: 'x', options: ['a', 'b'] });
  assert.equal((await r.a.next('error')).code, 'not_host');
  r.h.send({ t: 'poll.create', question: 'Which bends most?', options: ['Red', 'Violet', ''] });
  const poll = (await r.a.next('poll')).poll;
  assert.deepEqual(poll.options, ['Red', 'Violet']);
  assert.equal(poll.counts, null); // results stay hidden until you vote
  r.a.send({ t: 'poll.vote', id: poll.id, choice: 1 });
  assert.deepEqual((await r.a.next((x) => x.t === 'poll' && x.poll.mine === 1)).poll.counts, [0, 1]);
  r.a.send({ t: 'poll.vote', id: poll.id, choice: 0 });
  assert.equal((await r.a.next('error')).code, 'voted');
  assert.equal((await r.b.next((x) => x.t === 'poll' && x.poll.id === poll.id)).poll.counts, null);
  r.h.send({ t: 'poll.close', id: poll.id });
  assert.deepEqual((await r.b.next((x) => x.t === 'poll' && x.poll.status === 'closed')).poll.counts, [0, 1]);
  // Removal ends the socket and blocks a new ticket.
  r.a.send({ t: 'remove', subject: `u:${benId}` });
  assert.equal((await r.a.next('error')).code, 'not_host');
  r.h.send({ t: 'remove', subject: `u:${teacherId}` });
  assert.equal((await r.h.next('error')).code, 'bad_target');
  r.h.send({ t: 'remove', subject: `u:${benId}` });
  await r.b.next('removed');
  assert.equal(await r.b.closed, 4002);
  assert.equal((await ben.post(`/api/live/sessions/${r.s.id}/ticket`)).data.error, 'removed');
  await r.done();
});

test('co-hosts are chosen by the host and can admit people', async () => {
  const s = await newSession();
  await teacher.post(`/api/live/sessions/${s.id}/start`);
  assert.equal((await asha.post(`/api/live/sessions/${s.id}/cohosts`, { userId: ashaId, on: true })).status, 403);
  const rivalId = (await rivalTeacher.get('/api/me')).data.user.id;
  assert.equal((await teacher.post(`/api/live/sessions/${s.id}/cohosts`, { userId: rivalId, on: true })).status, 404);
  const a = await joinLive(srv, asha, s.id);
  assert.equal(a.first.t, 'waiting');
  const r = await teacher.post(`/api/live/sessions/${s.id}/cohosts`, { userId: ashaId, on: true });
  assert.deepEqual(r.data.session.cohosts.map((c) => c.name), ['Asha']);
  assert.equal((await a.s.next('welcome')).you.role, 'cohost');
  const b = await joinLive(srv, ben, s.id);
  a.s.send({ t: 'admit', subject: `u:${benId}` });
  assert.equal((await b.s.next('welcome')).you.role, 'participant');
  // A co-host cannot end the session or choose co-hosts.
  assert.equal((await asha.post(`/api/live/sessions/${s.id}/end`)).status, 403);
  assert.equal((await asha.post(`/api/live/sessions/${s.id}/cohosts`, { userId: benId, on: true })).status, 403);
  a.s.close(); b.s.close();
  await teacher.post(`/api/live/sessions/${s.id}/end`);
});

test('signed member links: one session, expiring, revocable, own organisation only', async () => {
  const s = await newSession({ audience: 'links' });
  assert.equal((await cara.get(`/api/live/sessions/${s.id}`)).status, 404);
  assert.equal((await teacher.post(`/api/live/sessions/${s.id}/links`, { expiresInHours: 0.01 })).data.error, 'bad_expiry');
  const { link } = (await teacher.post(`/api/live/sessions/${s.id}/links`, { kind: 'member', label: 'Parents evening' })).data;
  const token = link.url.split('/join/')[1];
  assert.ok(token.length >= 40);
  // The token is not stored.
  assert.ok(!JSON.stringify(srv.db.prepare('SELECT * FROM live_links').all()).includes(token));
  const info = await client(srv.base).get(`/api/live/links/${token}`);
  assert.equal(info.status, 200);
  assert.equal(info.data.title, 'Light and prisms');
  assert.equal(info.data.guestsAllowed, false);
  assert.equal(JSON.stringify(info.data).includes('Asha'), false);
  // A signed-in member of the organisation joins through it; another organisation cannot.
  const t = await cara.post(`/api/live/links/${token}/ticket`);
  assert.equal(t.status, 200);
  assert.equal((await rivalTeacher.post(`/api/live/links/${token}/ticket`)).data.error, 'other_org');
  assert.equal((await client(srv.base).post(`/api/live/links/${token}/ticket`)).status, 401);
  assert.equal((await client(srv.base).post(`/api/live/links/${token}/guest`, { name: 'Gina' })).data.error, 'guests_off');
  assert.equal((await client(srv.base).get('/api/live/links/not-a-real-token')).status, 404);
  // Expired and revoked links stop working.
  srv.db.prepare("UPDATE live_links SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?").run(link.id);
  assert.equal((await cara.post(`/api/live/links/${token}/ticket`)).data.error, 'link_expired');
  srv.db.prepare('UPDATE live_links SET expires_at = ? WHERE id = ?').run(new Date(Date.now() + 36e5).toISOString(), link.id);
  await teacher.post(`/api/live/sessions/${s.id}/links/${link.id}/revoke`);
  assert.equal((await cara.post(`/api/live/links/${token}/ticket`)).data.error, 'link_revoked');
  assert.equal((await client(srv.base).get(`/api/live/links/${token}`)).status, 410);
});

test('guests need the organisation and the session to allow them, always wait, and leave when the link is revoked', async () => {
  assert.equal((await teacher.post('/api/live/sessions', { title: 'Open day', groups: ['7A'], settings: { allowGuests: true } })).data.error, 'policy');
  const set = await owner.put('/api/admin/settings', { liveGuests: true });
  assert.equal(set.data.liveGuests, true);
  assert.equal((await owner.put('/api/admin/settings', { lateMinutes: -1 })).status, 400);
  const s = await newSession({ settings: { allowGuests: true, waitingRoom: false } });
  const { link } = (await teacher.post(`/api/live/sessions/${s.id}/links`, { kind: 'guest' })).data;
  const token = link.url.split('/join/')[1];
  assert.equal((await client(srv.base).get(`/api/live/links/${token}`)).data.guestsAllowed, true);
  const anon = client(srv.base);
  assert.equal((await anon.post(`/api/live/links/${token}/guest`, { name: ' ' })).data.error, 'bad_name');
  const g = await anon.post(`/api/live/links/${token}/guest`, { name: 'Gina Parent' });
  assert.equal(g.status, 200, JSON.stringify(g.data));
  assert.ok(g.data.resume);
  await teacher.post(`/api/live/sessions/${s.id}/start`);
  const h = await joinLive(srv, teacher, s.id);
  const gs = await liveSocket(srv, g.data.ticket);
  // Guests wait even when the waiting room is off.
  assert.equal((await gs.next('waiting')).reason, 'admission');
  const st = await h.s.next((m) => m.t === 'state' && m.people.some((p) => p.guest));
  const guest = st.people.find((p) => p.guest);
  assert.equal(guest.name, 'Gina Parent (guest)');
  h.s.send({ t: 'admit', subject: guest.subject });
  await gs.next('welcome');
  // Guests may ask questions but not post in public chat.
  gs.send({ t: 'chat', text: 'hi all' });
  assert.equal((await gs.next('error')).code, 'chat_off');
  gs.send({ t: 'chat', kind: 'question', text: 'Is there parking?' });
  await h.s.next((m) => m.message?.kind === 'question');
  // Guest intervals are kept apart from verified members.
  assert.equal(srv.db.prepare('SELECT COUNT(*) n FROM attendance_intervals WHERE session_id = ? AND guest_id IS NOT NULL AND user_id IS NULL').get(s.id).n, 1);
  // Rejoining with the resume secret keeps the same guest; the link's revocation removes them.
  const again = await anon.post(`/api/live/links/${token}/guest`, { resume: g.data.resume });
  assert.equal(again.data.resume, null);
  await teacher.post(`/api/live/sessions/${s.id}/links/${link.id}/revoke`);
  await gs.next('removed');
  await gs.closed;
  assert.equal((await anon.post(`/api/live/links/${token}/guest`, { resume: g.data.resume })).data.error, 'link_revoked');
  h.s.close();
  await teacher.post(`/api/live/sessions/${s.id}/end`);
  await owner.put('/api/admin/settings', { liveGuests: false });
});

test('a suspended member leaves at the next heartbeat; dead sockets close their interval', async () => {
  const s = await newSession({ settings: { waitingRoom: false } });
  await teacher.post(`/api/live/sessions/${s.id}/start`);
  const b = await joinLive(srv, ben, s.id);
  assert.equal(b.first.t, 'welcome');
  const r = await owner.post(`/api/admin/members/${benId}/suspend`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await b.s.next('removed', 3000)).reason, 'access');
  await b.s.closed;
  await new Promise((res) => setTimeout(res, 50));
  assert.ok(intervals(s.id, benId)[0].left_at);
  await owner.post(`/api/admin/members/${benId}/reactivate`);
  await teacher.post(`/api/live/sessions/${s.id}/end`);
});

test('open intervals from a crash end at the last heartbeat on restart', async () => {
  const { createLive } = await import('../../server/services/live.js');
  const s = await newSession();
  srv.db.prepare("INSERT INTO attendance_intervals (id, tenant_id, session_id, user_id, source, joined_at, last_seen_at) VALUES ('crash-1', ?, ?, ?, 'live', '2026-01-01T10:00:00.000Z', '2026-01-01T10:20:00.000Z')")
    .run(srv.db.prepare('SELECT tenant_id FROM live_sessions WHERE id = ?').get(s.id).tenant_id, s.id, caraId);
  const l = createLive({ db: srv.db, config: srv.config, accounts: srv.accounts, storage: srv.app.locals.storage });
  l.closeAll();
  assert.equal(srv.db.prepare("SELECT left_at FROM attendance_intervals WHERE id = 'crash-1'").get().left_at, '2026-01-01T10:20:00.000Z');
});
