// Lesson plans on the server: their owner's alone, versioned like boards, gone with their owner.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeOwner, makeMember } from '../helpers.js';
import { newPlan, LIMIT } from '../../shared/plans.js';
import { uid } from '../../shared/board-model.js';

let srv, owner, meera, ravi, sam, other, ids = {};
before(async () => {
  srv = await startServer();
  ({ c: owner } = await makeOwner(srv, 'plan-org', 'owner@plan.test'));
  for (const [k, role] of [['meera', 'teacher'], ['ravi', 'teacher'], ['sam', 'student']]) {
    const r = await makeMember(srv, owner, { email: `${k}@plan.test`, memberId: k.toUpperCase(), role, displayName: k }); ids[k] = r.id;
    if (k === 'meera') meera = r.c; else if (k === 'ravi') ravi = r.c; else sam = r.c;
  }
  ({ c: other } = await makeOwner(srv, 'plan-other', 'owner@other-plan.test'));
});
after(async () => { await srv.close(); });
const make = (title, extra) => ({ ...newPlan('lesson', uid), title, ...extra });
const put = (c, plan, base = 0) => c.put(`/api/plans/${plan.id}`, { plan, base });
const titles = async (c) => (await c.get('/api/plans')).data.plans.map((p) => p.plan.title);

test('a plan is kept, checked and versioned; a save over a newer one is refused with that one', async () => {
  const p = make('Pollination', { quiz: [{ id: 'qz_0001', question: 'Q', options: ['a', 'b'], answer: 1 }], evil: '<script>' });
  assert.deepEqual((await put(meera, p)).data, { version: 1 });
  assert.equal((await put(meera, { ...p, title: 'Pollination 2' }, 1)).data.version, 2);
  const late = await put(meera, { ...p, title: 'Stale' }, 1);
  assert.equal(late.status, 409); assert.equal(late.data.error, 'conflict'); assert.equal(late.data.version, 2); assert.equal(late.data.plan.title, 'Pollination 2');
  const [row] = (await meera.get('/api/plans')).data.plans;
  assert.equal(row.version, 2); assert.equal(row.plan.evil, undefined); assert.equal(row.plan.quiz[0].answer, 1);
  for (const [id, plan] of [['../x', p], ['pl_ok123', 'text'], ['pl_ok123', {}], ['pl_ok123', undefined]]) assert.ok([400, 404].includes((await meera.put(`/api/plans/${encodeURIComponent(id)}`, { plan, base: 0 })).status), id);
});

test('deleted elsewhere, then saved from a device that was still writing: the writing is kept', async () => {
  const p = make('Kept'); await put(meera, p);
  assert.equal((await meera.del(`/api/plans/${p.id}`)).status, 200);
  assert.ok(!(await titles(meera)).includes('Kept'));
  assert.equal((await put(meera, { ...p, title: 'Kept after all' }, 1)).data.version, 2, 'and its version goes on, so another device takes it');
  await meera.del(`/api/plans/${p.id}`);
});

test('nobody else sees a plan or can change it: another teacher, the admin, a student, another organisation', async () => {
  const p = make('Private'); await put(meera, p);
  assert.deepEqual(await titles(ravi), []); assert.deepEqual(await titles(owner), []); assert.deepEqual(await titles(other), []);
  assert.equal((await put(ravi, { ...p, title: 'Mine' })).data.version, 1, 'the same name on another account is another plan');
  await ravi.del(`/api/plans/${p.id}`); await other.del(`/api/plans/${p.id}`); await owner.del(`/api/plans/${p.id}`);
  assert.ok((await titles(meera)).includes('Private'));
  assert.equal((await sam.get('/api/plans')).status, 403); assert.equal((await put(sam, p)).status, 403);
  await meera.del(`/api/plans/${p.id}`);
});

test('an organisation that keeps nothing on the server keeps no plans; a paused one lets people read and delete', async () => {
  const p = make('Before'); await put(meera, p);
  await owner.put('/api/admin/settings', { orgStorage: false });
  assert.equal((await meera.get('/api/plans')).data.error, 'storage_off'); assert.equal((await put(meera, make('No'))).status, 403);
  await owner.put('/api/admin/settings', { orgStorage: true });
  const set = (status) => srv.db.prepare('UPDATE tenants SET status = ? WHERE id = (SELECT tenant_id FROM users WHERE id = ?)').run(status, ids.meera);
  set('suspended');
  assert.equal((await put(meera, make('No'))).data.error, 'org_paused'); assert.ok((await titles(meera)).includes('Before'));
  assert.equal((await meera.del(`/api/plans/${p.id}`)).status, 200);
  set('active');
});

test('a plan with pictures is kept whole, named only in the light list, and there is a limit to them all', async () => {
  const p = make('Bees'), picture = `data:image/webp;base64,${'A'.repeat(80_000)}`; p.steps = p.steps.map((s) => ({ ...s, picture }));
  const kept = await put(meera, p); assert.equal(kept.status, 200, JSON.stringify(kept.data));
  const light = (await meera.get('/api/plans?light=1')).data.plans.find((x) => x.id === p.id); assert.deepEqual(light, { id: p.id, version: 1 });
  const one = (await meera.get(`/api/plans/${p.id}`)).data; assert.equal(one.version, 1); assert.ok(one.plan.steps[0].picture.length > 80_000);
  assert.equal((await ravi.get(`/api/plans/${p.id}`)).status, 404, 'only its owner'); assert.equal((await sam.get(`/api/plans/${p.id}`)).status, 403); assert.equal((await meera.get('/api/plans/nope')).status, 404);
  const who = srv.db.prepare('SELECT id, tenant_id FROM users WHERE id = ?').get(ids.meera);
  srv.db.prepare("INSERT INTO lesson_plans VALUES (?, ?, 'pl_heavy', 1, ?, '')").run(who.tenant_id, who.id, JSON.stringify({ x: 'A'.repeat(LIMIT.kept - 1000) }));
  assert.equal((await put(meera, make('One more'))).data.error, 'too_big');
  srv.db.prepare("DELETE FROM lesson_plans WHERE id = 'pl_heavy'").run(); await meera.del(`/api/plans/${p.id}`);
});

test('there is a limit to how many', async () => {
  const uidOf = srv.db.prepare('SELECT id, tenant_id FROM users WHERE id = ?').get(ids.ravi), add = srv.db.prepare("INSERT INTO lesson_plans VALUES (?, ?, ?, 1, '{}', '')");
  for (let i = 0; i < LIMIT.plans; i++) add.run(uidOf.tenant_id, uidOf.id, `pl_fill${i}`);
  assert.equal((await put(ravi, make('One more'))).data.error, 'too_many');
  srv.db.prepare("DELETE FROM lesson_plans WHERE id LIKE 'pl_fill%'").run();
});

test('plans move with the work, are in the copy of your data, and go when the person is erased', async () => {
  await put(meera, make('Handover')); const n = (await titles(meera)).length;
  const r = await owner.post(`/api/admin/members/${ids.meera}/reassign`, { toMemberId: 'RAVI' });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.plans, n); assert.equal(r.data.moved, 0);
  assert.deepEqual(await titles(meera), []); assert.ok((await titles(ravi)).includes('Handover'));
  assert.equal((await owner.post(`/api/admin/members/${ids.ravi}/erase`, { confirm: 'RAVI' })).status, 200);
  assert.equal(srv.db.prepare('SELECT COUNT(*) n FROM lesson_plans WHERE owner_id = ?').get(ids.ravi).n, 0);
});
