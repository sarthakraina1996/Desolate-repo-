// Google Drive and OneDrive adapters against a fake provider (labelled fake-provider tests: no
// real Google or Microsoft account is touched).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeOwner, makeMember } from '../helpers.js';
import { fakeDrives } from '../fake-drives.js';

const PIECE = 10 * 1024 * 1024;
const env = { BB_DRIVE_GOOGLE_CLIENT_ID: 'gid', BB_DRIVE_GOOGLE_CLIENT_SECRET: 'g-secret-value', BB_DRIVE_MICROSOFT_CLIENT_ID: 'mid', BB_DRIVE_MICROSOFT_CLIENT_SECRET: 'm-secret-value' };
async function setup(name) {
  const S = fakeDrives(), srv = await startServer({ env }, { fetchImpl: S.fetch });
  const { c: owner } = await makeOwner(srv, name, `o@${name}.test`, 'Olu');
  const { c: teacher, id } = await makeMember(srv, owner, { email: `t@${name}.test`, memberId: 'T-1', role: 'teacher', displayName: 'Tara' });
  return { S, srv, owner, teacher, id };
}
async function connect(c, drive, q = { code: 'ok' }) {
  const { url } = (await c.post(`/api/drives/${drive}/connect`, { returnTo: '/board/bb1' })).data;
  const state = new URL(url).searchParams.get('state');
  const r = await c.get(`/api/drives/${drive}/callback?${new URLSearchParams({ state, ...q })}`, { redirect: 'manual' });
  return { url: new URL(url), to: r.headers.get('location'), state };
}
const put = (c, d, id, off, bytes) => c.putBytes(`/api/drives/${d}/uploads/${id}?offset=${off}`, bytes, { 'content-type': 'application/octet-stream' });
async function save(c, d, bytes, extra = {}) {
  const b = await c.post(`/api/drives/${d}/uploads`, { boardId: 'bb1', name: 'Refraction / 7A', size: bytes.length, ...extra });
  if (b.status !== 200) return b;
  let r, off = 0;
  while (off < bytes.length) { r = await put(c, d, b.data.upload, off, bytes.subarray(off, off + PIECE)); if (r.status !== 200) return r; off = r.data.done ? bytes.length : r.data.sent; }
  return r;
}

for (const d of ['google', 'microsoft']) {
  test(`${d}: narrow consent, save, save again to the same file, list, open, disconnect`, async () => {
    const { S, srv, teacher } = await setup(`drv-${d}`);
    assert.equal((await teacher.get(`/api/drives/${d}/files`)).data.error, 'drive_not_connected');
    const { url, to, state } = await connect(teacher, d);
    assert.equal(to, `/board/bb1?drive=${d}`);
    assert.equal(url.searchParams.get('scope'), d === 'google' ? 'https://www.googleapis.com/auth/drive.file' : 'openid profile email offline_access Files.ReadWrite.AppFolder');
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(S.token.code_verifier);
    // The state works once.
    assert.match((await teacher.get(`/api/drives/${d}/callback?code=ok&state=${state}`, { redirect: 'manual' })).headers.get('location'), /bad_state/);
    const me = (await teacher.get('/api/drives')).data.drives.find((x) => x.id === d);
    assert.deepEqual([me.connected, me.account], [true, 'asha@gmail.test']);
    // Tokens and secrets never reach the browser or the database in the clear.
    const dump = JSON.stringify(srv.db.prepare('SELECT * FROM cloud_connections').all());
    assert.ok(!dump.includes(`"${S.refresh}"`) && !JSON.stringify(me).includes('token'));

    // Two pieces, with the first answered by "carry on".
    const bytes = Buffer.alloc(PIECE + 1234, 7);
    const r = await save(teacher, d, bytes);
    assert.equal(r.data.done, true, JSON.stringify(r.data));
    assert.equal(r.data.file.name, 'Refraction - 7A.brightboard');
    const f = [...S.files.values()][0];
    assert.ok(f.data.equals(bytes));
    const pieces = S.log.filter((l) => l.range && !l.range.includes('*'));
    assert.deepEqual(pieces.map((l) => l.range), [`bytes 0-${PIECE - 1}/${bytes.length}`, `bytes ${PIECE}-${bytes.length - 1}/${bytes.length}`]);
    assert.ok(pieces.every((l) => !l.auth), 'the account token is not sent to the upload address');
    // Saving again updates that file; a change made elsewhere is noticed first.
    assert.equal((await save(teacher, d, Buffer.from('v2'))).data.done, true);
    assert.equal(S.files.size, 1); assert.equal(f.data.toString(), 'v2');
    f.rev++; f.data = Buffer.from('edited on the phone');
    assert.equal((await save(teacher, d, Buffer.from('v3'))).data.error, 'drive_changed');
    assert.equal(f.data.toString(), 'edited on the phone');
    assert.equal((await save(teacher, d, Buffer.from('v3'), { mode: 'copy' })).data.done, true);
    assert.equal(S.files.size, 2); assert.equal(f.data.toString(), 'edited on the phone');
    // Listing and opening.
    const list = (await teacher.get(`/api/drives/${d}/files`)).data.files;
    assert.equal(list.length, 2);
    assert.equal((await fetch(`${srv.base}/api/drives/${d}/files/${f.id}`)).status, 401);
    const got = await teacher.getBytes(`/api/drives/${d}/files/${f.id}`);
    assert.equal(Buffer.from(got.bytes).toString(), 'edited on the phone');
    assert.equal((await teacher.post(`/api/drives/${d}/boards/bb9/link`, { fileId: f.id })).data.file.fileId, f.id);
    // Disconnect forgets the token; the files stay in the drive.
    const gone = (await teacher.post(`/api/drives/${d}/disconnect`)).data;
    assert.equal(gone.revoked, d === 'google');
    if (d === 'google') assert.deepEqual(S.revoked, ['r1']); else assert.match(gone.removeUrl, /microsoft/);
    assert.equal(srv.db.prepare('SELECT COUNT(*) n FROM cloud_connections').get().n, 0);
    assert.equal(S.files.size, 2);
    await srv.close();
  });
}

test('an interrupted upload carries on from what the drive already has', async () => {
  const { S, srv, teacher } = await setup('drv-resume');
  await connect(teacher, 'google');
  const bytes = Buffer.alloc(PIECE * 2 + 5, 3);
  const { upload } = (await teacher.post('/api/drives/google/uploads', { boardId: 'bb1', name: 'Big', size: bytes.length })).data;
  assert.equal((await put(teacher, 'google', upload, 0, bytes.subarray(0, PIECE))).data.sent, PIECE);
  S.fail = (m, u) => (u.pathname.startsWith('/up/') ? { status: 503 } : null);
  assert.equal((await put(teacher, 'google', upload, PIECE, bytes.subarray(PIECE, PIECE * 2))).data.error, 'drive_down');
  S.fail = null;
  assert.equal((await teacher.get(`/api/drives/google/uploads/${upload}`)).data.sent, PIECE);
  await put(teacher, 'google', upload, PIECE, bytes.subarray(PIECE, PIECE * 2));
  assert.equal((await put(teacher, 'google', upload, PIECE * 2, bytes.subarray(PIECE * 2))).data.done, true);
  assert.ok([...S.files.values()][0].data.equals(bytes));
  assert.equal((await put(teacher, 'google', upload, 0, bytes.subarray(0, 5))).data.error, 'upload_gone');
  await srv.close();
});

test('expiry, withdrawn access, a full drive, a different account and a declined consent', async () => {
  const { S, srv, teacher } = await setup('drv-edge');
  assert.match((await connect(teacher, 'google', { error: 'access_denied' })).to, /drive_error=declined/);
  S.scope = 'https://www.googleapis.com/auth/userinfo.email';
  assert.match((await connect(teacher, 'google')).to, /drive_error=scope/);
  S.scope = null;
  await connect(teacher, 'google');
  // The access token ran out: it is renewed once, without the person noticing.
  S.access = 'other';
  assert.equal((await teacher.get('/api/drives/google/files')).status, 200);
  S.fail = (m, u) => (u.pathname.startsWith('/upload/') ? { status: 403, body: { error: { errors: [{ reason: 'storageQuotaExceeded' }] } } } : null);
  assert.equal((await save(teacher, 'google', Buffer.from('x'))).data.error, 'drive_full');
  S.fail = null;
  await save(teacher, 'google', Buffer.from('mine'));
  // Another account gets its own file; the first account's file is not touched.
  S.account = { id: 'g-2', email: 'school@work.test' };
  assert.match((await connect(teacher, 'google')).to, /drive_changed=1/);
  assert.equal((await teacher.get('/api/drives/google/boards/bb1')).data.file, null);
  await save(teacher, 'google', Buffer.from('theirs'));
  assert.deepEqual([...S.files.values()].map((f) => f.data.toString()), ['mine', 'theirs']);
  // Access taken away at Google: the app asks to connect again, and says so in the list.
  S.refresh = 'gone'; S.access = 'gone';
  assert.equal((await teacher.get('/api/drives/google/files')).data.error, 'drive_reconnect');
  assert.equal((await teacher.get('/api/drives')).data.drives[0].reconnect, true);
  await srv.close();
});

test('students cannot, the organisation can say no, and one person cannot use another’s connection', async () => {
  const { srv, owner, teacher } = await setup('drv-perm');
  const { c: kid } = await makeMember(srv, owner, { email: 'k@drv-perm.test', memberId: 'S-1', role: 'student', displayName: 'Kid', group: '7A' });
  const { c: other } = await makeMember(srv, owner, { email: 'u@drv-perm.test', memberId: 'T-2', role: 'teacher', displayName: 'Uma' });
  assert.equal((await kid.post('/api/drives/google/connect', {})).data.error, 'drive_not_allowed');
  const { url } = (await teacher.post('/api/drives/google/connect', { returnTo: '//evil.test' })).data;
  const state = new URL(url).searchParams.get('state');
  // Someone else finishing the flow gets nothing, and it cannot be used afterwards.
  assert.match((await other.get(`/api/drives/google/callback?code=ok&state=${state}`, { redirect: 'manual' })).headers.get('location'), /^\/\?drive=google&drive_error=bad_state$/);
  assert.equal(srv.db.prepare('SELECT COUNT(*) n FROM cloud_connections').get().n, 0);
  await connect(teacher, 'google');
  assert.equal((await other.get('/api/drives/google/files')).data.error, 'drive_not_connected');
  const { upload } = (await teacher.post('/api/drives/google/uploads', { boardId: 'bb1', name: 'A', size: 3 })).data;
  await connect(other, 'google');
  assert.equal((await put(other, 'google', upload, 0, Buffer.from('abc'))).data.error, 'upload_gone');
  await owner.put('/api/admin/settings', { cloudDrives: false });
  assert.equal((await teacher.get('/api/drives/google/files')).data.error, 'drive_policy');
  await srv.close();
});
