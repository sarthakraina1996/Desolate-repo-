// The contract is the truth: it names every route the server has, and people who should be refused
// are refused on each.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, makeOwner, makeMember, joinLive, client } from '../helpers.js';
import { newBoard } from '../../shared/board-model.js';
import { writePackage } from '../../shared/package.js';
import { ROUTES } from '../../server/api-map.js';
import { FILES } from '../../scripts/api-docs.js';
import { ROLE_PERMISSIONS, PERMISSIONS } from '../../shared/roles.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let srv, owner, student, viewer, otherAdmin;
before(async () => {
  srv = await startServer({ env: { BB_OPERATOR_KEY: 'operator-key-for-tests-0123456789abcdef' } });
  ({ c: owner } = await makeOwner(srv, 'api-org', 'owner@api.test'));
  ({ c: student } = await makeMember(srv, owner, { email: 's@api.test', memberId: 'S-1', role: 'student', displayName: 'Sana' }));
  ({ c: viewer } = await makeMember(srv, owner, { email: 'v@api.test', memberId: 'V-1', role: 'viewer', displayName: 'Vik' }));
  ({ c: otherAdmin } = await makeOwner(srv, 'api-other', 'owner@api-other.test'));
});
after(async () => { await srv.close(); });

const real = () => srv.app.router.stack.filter((l) => l.route && String(l.route.path).startsWith('/api')).flatMap((l) => Object.keys(l.route.methods).map((m) => `${m.toUpperCase()} ${l.route.path}`));
const at = (r) => r.path.replace(/:\w+/g, () => 'x0000000-none');
const call = (c, r) => { const f = c[{ GET: 'get', POST: 'post', PUT: 'put', PATCH: 'patch', DELETE: 'del' }[r.method]]; return ['GET', 'DELETE'].includes(r.method) ? f(at(r)) : f(at(r), {}); };

test('the contract names every route the server has, and no other', () => {
  const listed = ROUTES.map((r) => `${r.method} ${r.path}`);
  assert.equal(new Set(listed).size, listed.length);
  assert.deepEqual([...listed].sort(), [...new Set(real())].sort());
  for (const r of ROUTES) { assert.ok(r.summary && !r.summary.endsWith('.'), r.path); if (r.needs) assert.ok(PERMISSIONS.includes(r.needs), r.path); }
});

test('the documents in docs/ are up to date', () => {
  for (const [f, make] of Object.entries(FILES)) assert.equal(fs.readFileSync(path.join(root, f), 'utf8'), make(), `${f}: run npm run api-docs`);
});

test('someone who is not signed in is refused everywhere but where the contract says', async () => {
  const c = client(srv.base);
  for (const r of ROUTES) {
    const { status } = await call(c, r), name = `${r.method} ${r.path}: ${status}`;
    if (['member', 'admin', 'session', 'key', 'operator'].includes(r.access)) assert.equal(status, 401, name);
    else if (r.access === 'link') assert.equal(status, 404, name);
    else if (r.access === 'computer' && !r.path.startsWith('/api/dev')) assert.ok([403, 404].includes(status), name);
    else assert.ok(status < 500 && status !== 401 || r.path === '/api/auth/org/login', name);
  }
});

test('a member who is not an administrator is refused on every administrator’s address', async () => {
  for (const r of ROUTES.filter((x) => x.access === 'admin')) assert.equal((await call(student, r)).status, 403, `${r.method} ${r.path}`);
  for (const r of ROUTES.filter((x) => ['key', 'operator'].includes(x.access))) for (const c of [student, owner]) assert.equal((await call(c, r)).status, 401, `${r.method} ${r.path}`);
});

test('an administrator without two-step verification passed is refused too', async () => {
  srv.db.prepare("UPDATE sessions SET mfa_at = NULL WHERE user_id = (SELECT id FROM users WHERE email = 'owner@api-other.test')").run();
  for (const r of ROUTES.filter((x) => x.access === 'admin')) { const x = await call(otherAdmin, r); assert.equal(x.data?.error, 'mfa_required', `${r.method} ${r.path}`); }
});

test('a role without the permission an address needs is refused', async () => {
  for (const [c, role] of [[student, 'student'], [viewer, 'viewer']]) {
    for (const r of ROUTES.filter((x) => x.needs && !ROLE_PERMISSIONS[role].has(x.needs))) {
      // Something that does not exist is “not found” before anyone's role is looked at.
      const s = (await call(c, r)).status, hidden = r.path.includes(':');
      assert.ok(s === 403 || (hidden && [400, 404].includes(s)), `${role} ${r.method} ${r.path}: ${s}`);
    }
  }
});

test('a change without this app’s header is refused before anything else', async () => {
  for (const r of ROUTES.filter((x) => x.method !== 'GET')) assert.equal((await fetch(srv.base + at(r), { method: r.method })).status, 403, `${r.method} ${r.path}`);
});

test('a switch turned off for one person is kept to by the server', async () => {
  const { c, id } = await makeMember(srv, owner, { email: 't@api.test', memberId: 'T-9', role: 'teacher', displayName: 'Tara' });
  const off = (...p) => owner.patch(`/api/admin/members/${id}`, { features: Object.fromEntries(p.map((x) => [x, false])) });
  await off('board.create');
  const save = () => { const b = newBoard({ title: 'New' }); return writePackage(b, {}).then((bytes) => c.putBytes(`/api/boards/${b.id}/package`, bytes, { 'x-bb-base-version': '0', 'x-bb-op': `op-${b.id}` })); };
  assert.equal((await save()).data.error, 'no_create');
  await off('web.research'); assert.equal((await save()).status, 201);
  assert.equal((await c.post('/api/astra/web/prepare', { prompt: 'What is refraction?' })).data.error, 'web_not_allowed'); assert.equal((await c.post('/api/astra/web/search', { query: 'What is refraction?' })).data.error, 'web_not_allowed');
  assert.ok((await c.get('/api/drives')).data.drives.every((d) => d.allowed)); await off('storage.cloud'); assert.ok((await c.get('/api/drives')).data.drives.every((d) => !d.allowed));
  // Presenting: a host whose switch is off cannot put a board on everyone's screens.
  const s = (await c.post('/api/live/sessions', { title: 'S', kind: 'classroom', audience: 'org' })).data.session.id; await c.post(`/api/live/sessions/${s}/start`);
  await off('board.present'); const { s: ws } = await joinLive(srv, c, s);
  ws.send({ t: 'scene', scene: { objects: [] }, frame: { x: 0, y: 0, w: 10, h: 10 } });
  assert.equal((await ws.next((m) => m.t === 'error')).code, 'not_allowed'); ws.close();
});

test('an administrator with part of the role switched off is refused there and nowhere else', async () => {
  const { c, id, secret } = await makeMember(srv, owner, { email: 'a@api.test', memberId: 'A-9', role: 'admin', displayName: 'Anil' }); assert.ok(c);
  srv.db.prepare("UPDATE users SET mfa_enabled_at = '2026-01-01' WHERE id = ?").run(id); srv.db.prepare('UPDATE sessions SET mfa_at = ? WHERE user_id = ?').run(new Date().toISOString(), id); void secret;
  await owner.patch(`/api/admin/members/${id}`, { features: { 'policy.manage': false, 'audit.view': false } });
  assert.equal((await c.get('/api/admin/members')).status, 200);
  for (const p of ['/api/admin/settings', '/api/admin/audit', '/api/admin/connectors', '/api/admin/licence']) assert.equal((await c.get(p)).data.error, 'not_allowed', p);
});
