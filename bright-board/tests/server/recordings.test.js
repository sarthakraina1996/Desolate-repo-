// Saved recordings and their delivery: only hosts save and see them; uploads are checked,
// size-limited and idempotent; links are secret, expiring, revocable and by default open only
// for people invited to the session; email goes one message per person, is tracked, never
// repeats for the same link, and failures can be retried.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, makeOwner, makeMember, client } from '../helpers.js';

let srv;
let owner; let teacher; let asha; let ashaId; let ben; let other;
const WEBM = (n = 4096) => { const b = Buffer.alloc(n, 7); Buffer.from([0x1a, 0x45, 0xdf, 0xa3]).copy(b); return b; };

before(async () => {
  srv = await startServer({ env: { BB_MAX_RECORDING_MB: '1' } });
  ({ c: owner } = await makeOwner(srv, 'rec-org', 'owner@rec.test', 'Olu'));
  ({ c: teacher } = await makeMember(srv, owner, { email: 'tara@rec.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara' }));
  ({ c: asha, id: ashaId } = await makeMember(srv, owner, { email: 'asha@rec.test', memberId: 'S-1', role: 'student', displayName: 'Asha', group: '7A' }));
  await makeMember(srv, owner, { email: 'dev@rec.test', memberId: 'S-3', role: 'student', displayName: 'Dev', group: '7A' });
  ({ c: ben } = await makeMember(srv, owner, { email: 'ben@rec.test', memberId: 'S-2', role: 'student', displayName: 'Ben', group: '8B' }));
  const { c: owner2 } = await makeOwner(srv, 'other-org', 'owner@other.test', 'Ola');
  ({ c: other } = await makeMember(srv, owner2, { email: 'oscar@other.test', memberId: 'T-9', role: 'teacher', displayName: 'Oscar' }));
});
after(async () => { await srv.close(); });

async function upload(c, sessionId, bytes, { key = 'rec-key-0001', type = 'video/webm', title = 'Optics recap' } = {}) {
  const res = await fetch(`${srv.base}/api/live/sessions/${sessionId}/recordings`, {
    method: 'POST', body: bytes,
    headers: { 'content-type': type, 'x-bright-board': '1', 'x-bb-device': c.device, cookie: c.cookie, 'x-bb-client-key': key, 'x-bb-title': encodeURIComponent(title), 'x-bb-duration': '61000' },
  });
  return { status: res.status, data: await res.json() };
}
const session = async () => {
  const s = (await teacher.post('/api/live/sessions', { title: 'Refraction', groups: ['7A'] })).data.session;
  await teacher.post(`/api/live/sessions/${s.id}/start`);
  await teacher.post(`/api/live/sessions/${s.id}/end`);
  return s;
};
const tokenOf = (url) => url.split('/r/')[1];

test('hosts save recordings; uploads are checked, limited, idempotent and visible to hosts only', async () => {
  const s = await session();
  const r = await upload(teacher, s.id, WEBM());
  assert.equal(r.status, 201);
  assert.equal(r.data.recording.title, 'Optics recap');
  assert.equal(r.data.recording.sizeBytes, 4096);
  assert.equal(r.data.recording.durationMs, 61000);
  // A retry after a lost response returns the same recording.
  const again = await upload(teacher, s.id, WEBM());
  assert.equal(again.status, 200);
  assert.equal(again.data.recording.id, r.data.recording.id);
  // Not a video, the wrong type, too large, a participant, another organisation.
  assert.equal((await upload(teacher, s.id, Buffer.alloc(100, 1), { key: 'rec-key-0002' })).data.error, 'bad_file');
  assert.equal((await upload(teacher, s.id, WEBM(), { key: 'rec-key-0003', type: 'text/html' })).status, 415);
  assert.equal((await upload(teacher, s.id, WEBM(2 * 1024 * 1024), { key: 'rec-key-0004' })).status, 413);
  assert.equal((await upload(asha, s.id, WEBM(), { key: 'rec-key-0005' })).status, 403);
  assert.equal((await upload(other, s.id, WEBM(), { key: 'rec-key-0006' })).status, 404);
  const list = await teacher.get(`/api/live/sessions/${s.id}/recordings`);
  assert.equal(list.data.recordings.length, 1);
  assert.equal((await asha.get(`/api/live/sessions/${s.id}/recordings`)).status, 403);
  // The file plays with range requests and only for hosts.
  const id = r.data.recording.id;
  const part = await fetch(`${srv.base}/api/live/recordings/${id}/file`, { headers: { cookie: teacher.cookie, range: 'bytes=0-3' } });
  assert.equal(part.status, 206);
  assert.deepEqual([...new Uint8Array(await part.arrayBuffer())], [0x1a, 0x45, 0xdf, 0xa3]);
  assert.equal((await asha.getBytes(`/api/live/recordings/${id}/file`)).status, 403);
  // No partial files are left behind.
  const dir = path.join(srv.config.dataDir, 'recordings');
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith('.part'));
  assert.deepEqual(files, []);
});

test('links open for invited members only by default; anyone-with-link needs the organisation; downloads are opt-in', async () => {
  const s = await session();
  const rec = (await upload(teacher, s.id, WEBM(), { key: 'rec-key-0100' })).data.recording;
  const sh = await teacher.post(`/api/live/recordings/${rec.id}/shares`, { access: 'members', expiresInHours: 24 });
  assert.equal(sh.status, 201);
  const token = tokenOf(sh.data.share.url);
  assert.ok(!srv.db.prepare('SELECT 1 FROM live_shares WHERE token_hash = ?').get(token), 'the token itself is not stored');
  const info = await asha.get(`/api/replay/${token}`);
  assert.equal(info.status, 200);
  assert.deepEqual([info.data.title, info.data.allowDownload, info.data.access], ['Optics recap', false, 'members']);
  assert.equal((await asha.getBytes(`/api/replay/${token}/file`)).status, 200);
  assert.equal((await asha.getBytes(`/api/replay/${token}/file?download=1`)).status, 403);
  assert.equal((await ben.get(`/api/replay/${token}`)).data.error, 'not_invited');
  assert.equal((await client(srv.base).get(`/api/replay/${token}`)).status, 401);
  assert.equal((await other.get(`/api/replay/${token}`)).status, 403);
  assert.equal((await asha.get('/api/replay/not-a-real-token')).status, 404);
  // Anyone with the link: refused until the organisation allows it.
  assert.equal((await teacher.post(`/api/live/recordings/${rec.id}/shares`, { access: 'link' })).data.error, 'policy');
  await owner.put('/api/admin/settings', { shareLinks: true });
  const pub = await teacher.post(`/api/live/recordings/${rec.id}/shares`, { access: 'link', allowDownload: true, expiresInHours: 1 });
  const anon = client(srv.base);
  assert.equal((await anon.get(`/api/replay/${tokenOf(pub.data.share.url)}`)).status, 200);
  const dl = await anon.getBytes(`/api/replay/${tokenOf(pub.data.share.url)}/file?download=1`);
  assert.equal(dl.status, 200);
  assert.match(dl.headers.get('content-disposition'), /attachment; filename="Optics-recap.webm"/);
  await owner.put('/api/admin/settings', { shareLinks: false });
  // Bad expiry, participants cannot share.
  assert.equal((await teacher.post(`/api/live/recordings/${rec.id}/shares`, { expiresInHours: 0 })).data.error, 'bad_expiry');
  assert.equal((await asha.post(`/api/live/recordings/${rec.id}/shares`, {})).status, 403);
  // Revoked and expired links stop working; views were counted.
  await teacher.post(`/api/live/shares/${sh.data.share.id}/revoke`);
  assert.equal((await asha.get(`/api/replay/${token}`)).data.error, 'link_revoked');
  srv.db.prepare("UPDATE live_shares SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?").run(pub.data.share.id);
  assert.equal((await anon.get(`/api/replay/${tokenOf(pub.data.share.url)}`)).data.error, 'link_expired');
  const list = (await teacher.get(`/api/live/sessions/${s.id}/recordings`)).data.recordings[0];
  assert.deepEqual(list.shares.map((x) => x.state).sort(), ['expired', 'revoked']);
  assert.ok(list.shares.find((x) => x.access === 'members').views >= 1);
});

test('email: preview first, one message per person, tracked, no repeats, failures retried', async () => {
  const s = await session();
  const rec = (await upload(teacher, s.id, WEBM(), { key: 'rec-key-0200' })).data.recording;
  const { data: { share } } = await teacher.post(`/api/live/recordings/${rec.id}/shares`, { expiresInHours: 48 });
  const pv = await teacher.get(`/api/live/shares/${share.id}/preview`);
  assert.deepEqual(pv.data.audience, { kind: 'groups', groups: ['7A'], withEmail: 2, withoutEmail: 0 });
  assert.equal(pv.data.content.title, 'Optics recap');
  assert.equal(pv.data.mail, 'capture');
  // A wrong URL is refused: only the creator holds the link.
  assert.equal((await teacher.post(`/api/live/shares/${share.id}/email`, { url: `${srv.base}/r/forged` })).data.error, 'bad_link');
  // Dev's account is suspended for a moment, so their delivery fails.
  srv.db.prepare("UPDATE users SET status = 'suspended' WHERE email = 'dev@rec.test'").run();
  const before = srv.db.prepare('SELECT COUNT(*) n FROM mail_outbox').get().n;
  const r = await teacher.post(`/api/live/shares/${share.id}/email`, { url: share.url });
  assert.deepEqual(r.data.share.deliveries, { queued: 0, sent: 1, failed: 0 });
  // Suspended members are not in the audience at all; restore and send again: only Dev is new.
  srv.db.prepare("UPDATE users SET status = 'active' WHERE email = 'dev@rec.test'").run();
  const r2 = await teacher.post(`/api/live/shares/${share.id}/email`, { url: share.url });
  assert.deepEqual(r2.data.share.deliveries, { queued: 0, sent: 2, failed: 0 });
  const mails = srv.db.prepare('SELECT * FROM mail_outbox ORDER BY rowid').all().slice(before);
  assert.deepEqual(mails.map((m) => m.to_address).sort(), ['asha@rec.test', 'dev@rec.test']);
  for (const m of mails) {
    assert.ok(m.text_body.includes(share.url));
    assert.match(m.text_body, /Sign in with your Bright Board account/);
    assert.ok(!m.text_body.includes('@rec.test'), 'no recipient list in the message');
  }
  // Sending a third time mails no one again.
  await teacher.post(`/api/live/shares/${share.id}/email`, { url: share.url });
  assert.equal(srv.db.prepare('SELECT COUNT(*) n FROM mail_outbox').get().n, before + 2);
  // A failure is recorded and can be retried.
  srv.db.prepare("UPDATE live_deliveries SET status = 'failed', last_error = 'relay down' WHERE share_id = ? AND user_id = ?").run(share.id, ashaId);
  const retry = await teacher.post(`/api/live/shares/${share.id}/email`, { url: share.url, retry: true });
  assert.deepEqual(retry.data.share.deliveries, { queued: 0, sent: 2, failed: 0 });
  assert.equal(srv.db.prepare('SELECT attempts FROM live_deliveries WHERE share_id = ? AND user_id = ?').get(share.id, ashaId).attempts, 2);
  // Audit holds counts, not addresses.
  const a = srv.db.prepare("SELECT detail FROM audit_events WHERE action = 'live.share_emailed' ORDER BY rowid DESC LIMIT 1").get();
  assert.ok(!a.detail.includes('@'));
});

test('deleting a recording removes the file and turns its links off', async () => {
  const s = await session();
  const rec = (await upload(teacher, s.id, WEBM(), { key: 'rec-key-0300' })).data.recording;
  const { data: { share } } = await teacher.post(`/api/live/recordings/${rec.id}/shares`, {});
  const file = path.join(srv.config.dataDir, 'recordings', srv.db.prepare('SELECT tenant_id FROM live_recordings WHERE id = ?').get(rec.id).tenant_id, `${rec.id}.webm`);
  assert.ok(fs.existsSync(file));
  assert.equal((await asha.del(`/api/live/recordings/${rec.id}`)).status, 403);
  assert.equal((await teacher.del(`/api/live/recordings/${rec.id}`)).status, 200);
  assert.ok(!fs.existsSync(file));
  assert.equal((await asha.get(`/api/replay/${tokenOf(share.url)}`)).data.error, 'link_revoked');
  assert.equal((await teacher.get(`/api/live/sessions/${s.id}/recordings`)).data.recordings.length, 0);
});
