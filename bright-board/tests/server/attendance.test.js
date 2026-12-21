// Verified attendance: merged device intervals, thresholds, corrections, the rotating in-person
// code, date-range reports, formula-safe exports and who may see them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { startServer, client, makeOwner, makeMember, joinLive } from '../helpers.js';
import { mergeIntervals } from '../../server/services/attendance.js';

let srv;
let owner; let teacher; let teacherId; let other;
let asha; let ashaId; let ben; let benId; let cara; let caraId; let dev; let devId;
let rival;
before(async () => {
  srv = await startServer({ env: { BB_LIVE_HEARTBEAT_MS: '200' } });
  ({ c: owner } = await makeOwner(srv, 'att-org', 'owner@att.test', 'Olu'));
  ({ c: teacher, id: teacherId } = await makeMember(srv, owner, { email: 'tara@att.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara' }));
  ({ c: other } = await makeMember(srv, owner, { email: 'omar@att.test', memberId: 'T-2', role: 'teacher', displayName: 'Omar' }));
  ({ c: asha, id: ashaId } = await makeMember(srv, owner, { email: 'asha@att.test', memberId: 'S-1', role: 'student', displayName: 'Asha', group: '7A' }));
  ({ c: ben, id: benId } = await makeMember(srv, owner, { email: 'ben@att.test', memberId: 'S-2', role: 'student', displayName: 'Ben', group: '7A' }));
  ({ c: cara, id: caraId } = await makeMember(srv, owner, { email: 'cara@att.test', memberId: 'S-3', role: 'student', displayName: 'Cara', group: '7A' }));
  ({ c: dev, id: devId } = await makeMember(srv, owner, { email: 'dev@att.test', memberId: 'S-4', role: 'student', displayName: '+Dev "the" Great', group: '7A' }));
  ({ c: rival } = await makeOwner(srv, 'rival-att', 'owner@rival-att.test', 'Ravi'));
});
after(async () => { await srv.close(); });

const newSession = async (body = {}) => {
  const r = await teacher.post('/api/live/sessions', { title: 'Light and prisms', groups: ['7A'], ...body });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.session;
};
const iso = (t) => new Date(t).toISOString();
// A finished 60-minute session with intervals placed at known minutes.
function pastSession(sid, intervals, start = Date.now() - 3 * 3600_000) {
  const t = (m) => iso(start + m * 60_000);
  srv.db.prepare("UPDATE live_sessions SET status = 'ended', started_at = ?, ended_at = ? WHERE id = ?").run(t(0), t(60), sid);
  const tenant = srv.db.prepare('SELECT tenant_id FROM live_sessions WHERE id = ?').get(sid).tenant_id;
  for (const [userId, a, b, device = 'd1', source = 'live'] of intervals) {
    srv.db.prepare('INSERT INTO attendance_intervals (id, tenant_id, session_id, user_id, device_id, source, joined_at, left_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(crypto.randomUUID(), tenant, sid, userId, device, source, t(a), t(b), t(b));
  }
  return t;
}
const row = (r, name) => r.rows.find((x) => x.name === name);

test('merging overlapping intervals never counts time twice', () => {
  assert.deepEqual(mergeIntervals([[0, 10], [5, 20], [30, 40], [40, 45], [50, 50]]), { ms: 35, merged: [[0, 20], [30, 45]] });
  assert.equal(mergeIntervals([]).ms, 0);
});

test('reconnects and second devices merge; late, partial, absent and present follow the thresholds', async () => {
  const s = await newSession();
  pastSession(s.id, [
    [ashaId, 0, 30, 'laptop'], [ashaId, 20, 60, 'phone'], [ashaId, 25, 40, 'laptop'], // two devices, one reconnect
    [benId, 15, 60],                                                                      // joined after 10 minutes
    [caraId, 0, 20], [caraId, 30, 40],                                                    // 30 of 60 minutes
  ]);
  const r = (await teacher.get(`/api/live/sessions/${s.id}/attendance`)).data;
  assert.deepEqual(r.thresholds, { lateMinutes: 10, partialPercent: 75 });
  assert.equal(r.session.minutes, 60);
  const a = row(r, 'Asha');
  assert.equal(a.minutes, 60);
  assert.equal(a.status, 'present');
  assert.equal(a.joins, 3);
  assert.equal(a.devices, 2);
  const b = row(r, 'Ben');
  assert.equal(b.status, 'late');
  assert.equal(b.minutes, 45);
  assert.equal(row(r, 'Cara').status, 'partial');
  assert.equal(row(r, 'Cara').minutes, 30);
  assert.equal(row(r, '+Dev "the" Great').status, 'absent');
  assert.equal(row(r, '+Dev "the" Great').minutes, 0);
  // The host is not on the list; the roster comes from the class.
  assert.ok(!r.rows.some((x) => x.name === 'Tara'));
  assert.deepEqual(r.totals, { present: 1, late: 1, partial: 1, absent: 1, excused: 0 });

  // The session's own thresholds override the organisation's.
  const s2 = await newSession({ settings: { lateMinutes: 20, partialPercent: 50 } });
  pastSession(s2.id, [[benId, 15, 60], [caraId, 0, 20], [caraId, 30, 40]]);
  const r2 = (await teacher.get(`/api/live/sessions/${s2.id}/attendance`)).data;
  assert.deepEqual(r2.thresholds, { lateMinutes: 20, partialPercent: 50 });
  assert.equal(row(r2, 'Ben').status, 'present');
  assert.equal(row(r2, 'Cara').status, 'present');
});

test('time outside the session does not count', async () => {
  const s = await newSession();
  pastSession(s.id, [[ashaId, -30, 30], [benId, 50, 120]]);
  const r = (await teacher.get(`/api/live/sessions/${s.id}/attendance`)).data;
  assert.equal(row(r, 'Asha').minutes, 30);
  assert.equal(row(r, 'Asha').firstJoin, r.session.startedAt);
  assert.equal(row(r, 'Ben').minutes, 10);
});

test('corrections need a reason, keep the computed status, are audited without the reason, and the newest wins', async () => {
  const s = await newSession();
  pastSession(s.id, [[ashaId, 0, 60]]);
  const url = `/api/live/sessions/${s.id}/attendance/corrections`;
  assert.equal((await teacher.post(url, { userId: benId, status: 'excused' })).data.error, 'reason_required');
  assert.equal((await teacher.post(url, { userId: benId, status: 'asleep', reason: 'Medical note' })).data.error, 'bad_status');
  assert.equal((await teacher.post(url, { userId: teacherId, status: 'present', reason: 'Host' })).data.error, 'host');
  assert.equal((await asha.post(url, { userId: ashaId, status: 'present', reason: 'Trust me' })).status, 404);
  assert.equal((await other.post(url, { userId: benId, status: 'present', reason: 'Not my class' })).status, 404);
  assert.equal((await teacher.post(url, { userId: 'nobody', status: 'present', reason: 'Ghost' })).status, 404);

  let r = (await teacher.post(url, { userId: benId, status: 'present', reason: 'Joined from the lab PC' })).data;
  r = (await teacher.post(url, { userId: benId, status: 'excused', reason: 'Medical note received' })).data;
  const b = row(r, 'Ben');
  assert.equal(b.status, 'excused');
  assert.equal(b.computed, 'absent');
  assert.equal(b.corrections, 2);
  assert.equal(b.correction.reason, 'Medical note received');
  assert.equal(b.correction.by, 'Tara');
  const logged = srv.db.prepare("SELECT * FROM audit_events WHERE action = 'attendance.corrected' AND target_id = ?").all(benId);
  assert.equal(logged.length, 2);
  assert.ok(logged.every((l) => !l.detail.includes('Medical')));
  assert.equal(JSON.parse(logged[1].detail).status, 'excused');
});

test('who may see the report: host, co-host and admins in the organisation only', async () => {
  const s = await newSession();
  pastSession(s.id, [[ashaId, 0, 60]]);
  const url = `/api/live/sessions/${s.id}/attendance`;
  assert.equal((await asha.get(url)).status, 404);
  assert.equal((await other.get(url)).status, 404);
  assert.equal((await rival.get(url)).status, 404);
  assert.equal((await client(srv.base).get(url)).status, 401);
  assert.equal((await owner.get(url)).status, 200);
  await teacher.post(`/api/live/sessions/${s.id}/cohosts`, { userId: srv.db.prepare("SELECT id FROM users WHERE email = 'omar@att.test'").get().id, on: true });
  assert.equal((await other.get(url)).status, 200);
  assert.equal((await asha.get(`${url}/export`)).status, 404);
  assert.equal((await rival.get('/api/live/attendance')).data.rows.length, 0);
});

test('live joins become attendance; ending the session closes every interval', async () => {
  const s = await newSession({ settings: { waitingRoom: false } });
  await teacher.post(`/api/live/sessions/${s.id}/start`);
  const a = await joinLive(srv, asha, s.id);
  assert.equal(a.first.t, 'welcome');
  // A second device for the same person.
  const a2 = await joinLive(srv, asha, s.id);
  await new Promise((r) => setTimeout(r, 300));
  let r = (await teacher.get(`/api/live/sessions/${s.id}/attendance`)).data;
  assert.equal(row(r, 'Asha').joins, 2);
  assert.equal(row(r, 'Asha').status, 'present');
  assert.equal(row(r, 'Ben').status, 'absent');
  assert.equal(r.session.status, 'live');
  await teacher.post(`/api/live/sessions/${s.id}/end`);
  await a.s.closed; await a2.s.closed;
  assert.equal(srv.db.prepare('SELECT COUNT(*) n FROM attendance_intervals WHERE session_id = ? AND left_at IS NULL').get(s.id).n, 0);
  r = (await teacher.get(`/api/live/sessions/${s.id}/attendance`)).data;
  assert.equal(r.session.status, 'ended');
});

test('the in-person code rotates, works once per person and only while live', async () => {
  const s = await newSession();
  assert.equal((await teacher.get(`/api/live/sessions/${s.id}/checkin-code`)).data.error, 'not_live');
  const body0 = { code: 'x' };
  assert.equal((await asha.post(`/api/live/sessions/${s.id}/checkin`, body0)).data.error, 'not_live');
  await teacher.post(`/api/live/sessions/${s.id}/start`);
  assert.equal((await asha.get(`/api/live/sessions/${s.id}/checkin-code`)).status, 404);
  const q = (await teacher.get(`/api/live/sessions/${s.id}/checkin-code`)).data;
  assert.match(q.code, /^[\w-]{10}$/);
  assert.ok(q.url.endsWith(`/checkin/${s.id}?c=${q.code}`));
  assert.ok(q.refreshInMs > 0 && q.refreshInMs <= 30_000);
  assert.equal((await asha.post(`/api/live/sessions/${s.id}/checkin`, { code: 'wrong-code' })).data.error, 'code_expired');
  const first = (await asha.post(`/api/live/sessions/${s.id}/checkin`, { code: q.code })).data;
  assert.equal(first.ok, true);
  assert.equal(first.already, false);
  assert.equal((await asha.post(`/api/live/sessions/${s.id}/checkin`, { code: q.code })).data.already, true);
  assert.equal(srv.db.prepare("SELECT COUNT(*) n FROM attendance_intervals WHERE session_id = ? AND user_id = ? AND source = 'qr'").get(s.id, ashaId).n, 1);
  // Someone outside the class cannot check in, even with the code.
  assert.equal((await other.post(`/api/live/sessions/${s.id}/checkin`, { code: q.code })).status, 404);
  assert.equal((await rival.post(`/api/live/sessions/${s.id}/checkin`, { code: q.code })).status, 404);
  const r = (await teacher.get(`/api/live/sessions/${s.id}/attendance`)).data;
  assert.equal(row(r, 'Asha').inPerson, true);
  assert.equal(row(r, 'Asha').status, 'present');
  await teacher.post(`/api/live/sessions/${s.id}/end`);
  assert.equal(srv.db.prepare("SELECT COUNT(*) n FROM attendance_intervals WHERE session_id = ? AND source = 'qr' AND left_at IS NULL").get(s.id).n, 0);
  assert.equal((await asha.post(`/api/live/sessions/${s.id}/checkin`, { code: q.code })).data.error, 'not_live');
});

test('date-range reports filter by class and person; exports are formula-safe and audited', async () => {
  const s = await newSession({ title: '=cmd|calc' });
  pastSession(s.id, [[devId, 0, 60], [ashaId, 0, 60]], Date.now() - 10 * 864e5);
  const today = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
  const all = (await owner.get(`/api/live/attendance?from=${from}&to=${today}`)).data;
  assert.ok(all.sessions >= 1);
  assert.ok(all.rows.some((x) => x.sessionId === s.id && x.name === '+Dev "the" Great'));
  const one = (await owner.get(`/api/live/attendance?from=${from}&to=${today}&member=S-1`)).data;
  assert.ok(one.rows.length >= 1 && one.rows.every((x) => x.memberId === 'S-1'));
  assert.equal((await owner.get(`/api/live/attendance?from=${from}&to=${today}&group=9Z`)).data.rows.length, 0);
  // Outside the range.
  const recent = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  assert.ok(!(await owner.get(`/api/live/attendance?from=${recent}&to=${today}`)).data.rows.some((x) => x.sessionId === s.id));
  assert.equal((await owner.get('/api/live/attendance?from=nonsense')).data.error, 'bad_range');
  // Teachers see only sessions they host.
  assert.ok(!(await other.get(`/api/live/attendance?from=${from}&to=${today}`)).data.rows.some((x) => x.sessionId === s.id));

  const csv = await owner.get(`/api/live/attendance/export?from=${from}&to=${today}&format=csv`);
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(csv.headers.get('content-disposition'), /attachment; filename="attendance-.*\.csv"/);
  assert.ok(csv.data.startsWith('Date,Session,Host,Name'));
  const raw = await owner.getBytes(`/api/live/attendance/export?from=${from}&to=${today}`);
  assert.deepEqual([...raw.bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 BOM so spreadsheets read names correctly');
  assert.ok(csv.data.includes(`'=cmd|calc`));
  assert.ok(csv.data.includes(`"'+Dev ""the"" Great"`));
  assert.ok(!/,=|,\+/.test(csv.data));

  const x = await owner.getBytes(`/api/live/sessions/${s.id}/attendance/export?format=xlsx`);
  assert.equal(x.status, 200);
  assert.match(x.headers.get('content-type'), /spreadsheetml/);
  const files = unzipSync(x.bytes);
  const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  assert.ok(!sheet.includes('<f>'), 'no formulas in an export');
  assert.ok(strFromU8(files['xl/sharedStrings.xml']).includes('=cmd|calc'));
  const exported = srv.db.prepare("SELECT detail FROM audit_events WHERE action = 'attendance.exported'").all().map((r) => JSON.parse(r.detail));
  assert.ok(exported.some((d) => d.format === 'csv' && d.rows >= 2));
  assert.ok(exported.some((d) => d.format === 'xlsx' && d.session === s.id));
});

test('guests are listed apart and never as verified attendance', async () => {
  await owner.put('/api/admin/settings', { liveGuests: true });
  const s = await newSession({ settings: { allowGuests: true } });
  const { link } = (await teacher.post(`/api/live/sessions/${s.id}/links`, { kind: 'guest' })).data;
  const token = link.url.split('/join/')[1];
  const g = await client(srv.base).post(`/api/live/links/${token}/guest`, { name: 'Visiting parent' });
  assert.equal(g.status, 200, JSON.stringify(g.data));
  const r = (await teacher.get(`/api/live/sessions/${s.id}/attendance`)).data;
  assert.deepEqual(r.guests.map((x) => [x.name, x.verified]), [['Visiting parent', false]]);
  assert.ok(!r.rows.some((x) => x.name === 'Visiting parent'));
  await owner.put('/api/admin/settings', { liveGuests: false });
});
