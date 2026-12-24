// The Claude edition's own parts: boards in the page's document store, sources in web answers,
// page addresses and whose boards are whose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloud, thin, toText, fromText } from '../../client/src/claude/cloud.js';
import { toHash, fromHash } from '../../client/src/claude/route.js';
import { ownerFor } from '../../client/src/claude/host.js';
import { sourcedAnswer as linkSources } from '../../client/src/claude/sources.js';
import { createAsk, manualPassages } from '../../shared/astra/ask.js';
import { writePackage, readPackage } from '../../shared/package.js';
import { newBoard, uid } from '../../shared/board-model.js';
import { newPlan } from '../../shared/plans.js';
import { createStore, dbOver } from '../fake-claude.js';

const sha = async (b) => Buffer.from(await crypto.subtle.digest('SHA-256', b)).toString('hex');
async function pack({ title = 'Light', files = [] } = {}) {
  const board = newBoard({ title, workspace: 'education', layout: 'single' });
  const media = new Map();
  for (const bytes of files) {
    const hash = await sha(bytes);
    media.set(hash, { bytes, mime: 'image/png', name: 'p.png' });
    board.panes.push(({ id: uid('pane'), type: 'image', annotations: {}, page: 0, title: 'Picture', source: { hash, name: 'p.png', mime: 'image/png', size: bytes.length }, pageCount: 1 }));
  }
  return { board, bytes: await writePackage(board, { media }) };
}
const noise = (n, seed = 1) => { const u = new Uint8Array(n); let x = seed; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; u[i] = x >> 8; } return u; };
const setup = (device = 'a', store = createStore(), at = { t: Date.parse('2026-01-01T10:00:00Z') }) => ({ store, at, cloud: createCloud({ db: dbOver((...a) => store.op(...a)), uid: 'u_1', device, clock: () => new Date(at.t) }) });
const status = (n) => (e) => e.status === n;

test('bytes survive the trip through text', () => { const u = noise(100_001); assert.deepEqual(fromText(toText(u)), u); });

test('a board with a large picture is saved in parts and comes back byte for byte', async () => {
  const { store, cloud } = setup();
  const pic = noise(700_000);
  const { board, bytes } = await pack({ files: [pic] });
  assert.equal((await cloud.save(board.id, { base: 0, op: 'o1', bytes })).version, 1);
  assert.ok([...store.docs.keys()].every((k) => k.startsWith('data/users/u_1/')), 'only in this person’s own space');
  assert.equal([...store.docs.keys()].filter((k) => k.includes('/pieces/')).length, 4);
  const back = await readPackage((await cloud.load(board.id)).bytes);
  assert.deepEqual([...back.media.values()][0].bytes, pic);
  const list = await cloud.list();
  assert.equal(list.boards[0].title, 'Light');
  assert.equal(list.usage.used, 700_000);
});

test('saving again sends the originals only once, and a repeated request is not a new version', async () => {
  const { store, cloud } = setup();
  const { board, bytes } = await pack({ files: [noise(5000)] });
  await cloud.save(board.id, { base: 0, op: 'o1', bytes });
  store.log.length = 0;
  assert.equal((await cloud.save(board.id, { base: 1, op: 'o2', bytes })).version, 2);
  assert.equal(store.log.filter(([k, p]) => k === 'set' && p.includes('/pieces/')).length, 0);
  assert.equal((await cloud.save(board.id, { base: 1, op: 'o2', bytes })).version, 2);
});

test('a save from an older copy is refused with the newer version, and a device holding the lease is waited for', async () => {
  const a = setup('a'), b = setup('b', a.store);
  const { board, bytes } = await pack();
  await a.cloud.save(board.id, { base: 0, op: 'o1', bytes });
  await assert.rejects(b.cloud.save(board.id, { base: 0, op: 'o9', bytes }), status(429));
  await assert.rejects(a.cloud.save(board.id, { base: 0, op: 'o3', bytes }), (e) => e.status === 409 && e.extra.headVersion === 1);
});

test('a save that stops half way leaves the last version whole', async () => {
  const { store, cloud } = setup();
  const one = await pack({ title: 'One' });
  await cloud.save(one.board.id, { base: 0, op: 'o1', bytes: one.bytes });
  const two = await pack({ title: 'Two', files: [noise(9000)] });
  store.fail = (k, p) => (k === 'set' && p.includes('/boards/') ? 'unavailable' : null);
  await assert.rejects(cloud.save(one.board.id, { base: 1, op: 'o2', bytes: two.bytes }), status(503));
  store.fail = null;
  assert.equal((await readPackage((await cloud.load(one.board.id)).bytes)).board.title, 'One');
  assert.equal((await cloud.save(one.board.id, { base: 1, op: 'o2', bytes: two.bytes })).version, 2);
});

test('full storage, a busy store and a view that may not save are told apart', async () => {
  const { store, cloud } = setup();
  const { board, bytes } = await pack();
  for (const [code, want] of [['quota_exceeded', 507], ['resource_exhausted', 503], ['unavailable', 503], ['invalid_argument', 403]]) {
    store.fail = (k) => (k === 'set' ? code : null);
    await assert.rejects(cloud.save(board.id, { base: 0, op: 'x', bytes }), status(want), code);
  }
});

test('a file over the limit is refused before anything is written', async () => {
  const { store, cloud } = setup();
  const { board, bytes } = await pack({ files: [new Uint8Array(15 * 1024 * 1024 + 1)] });
  await assert.rejects(cloud.save(board.id, { base: 0, op: 'x', bytes }), (e) => e.status === 413 && /15\.?0? MB/.test(e.message));
  assert.equal(store.docs.size, 0);
});

test('older versions are kept apart in time, can be restored, and leave nothing behind when dropped or deleted', async () => {
  const { store, cloud, at } = setup();
  const first = await pack({ title: 'First', files: [noise(4000, 7)] });
  const id = first.board.id;
  await cloud.save(id, { base: 0, op: 'o1', bytes: first.bytes });
  const plain = await pack({ title: 'Later' });
  let v = 1;
  const save = async (mins) => { at.t += mins * 60_000; v = (await cloud.save(id, { base: v, op: `p${v}`, bytes: plain.bytes })).version; };
  for (const mins of [1, 1, 20, 1]) await save(mins);
  assert.deepEqual((await cloud.versions(id)).versions.map((x) => x.version), [5, 4, 1]);
  assert.ok([...store.docs.keys()].some((k) => k.includes('/pieces/')), 'the first version still has its picture');
  for (let i = 0; i < 5; i++) await save(20);
  const { versions } = await cloud.versions(id);
  assert.equal(versions.length, 6);
  assert.ok(![...store.docs.keys()].some((k) => k.includes('/pieces/')), 'the picture only the first version used is gone');
  const r = await cloud.restore(id, { version: versions.at(-1).version, baseVersion: v, opId: 'r1' });
  assert.equal(r.version, v + 1);
  assert.match((await cloud.versions(id)).versions[0].note, /^Restored from v/);
  await cloud.remove(id);
  assert.deepEqual([...store.docs.keys()], []);
});

test('steady saving still leaves a trail: one version about every ten minutes, six at most', () => {
  let kept = [];
  for (let min = 0; min <= 45; min++) kept = thin([{ version: min + 1, at: new Date(Date.UTC(2026, 0, 1, 10, min)).toISOString() }, ...kept]);
  assert.deepEqual(kept.map((x) => x.version), [46, 41, 31, 21, 11, 1]);
});

test('page addresses use plain names and ignore ones that are not ours', () => {
  assert.equal(toHash('/board/bb_ab12'), 'board-ab12');
  assert.equal(fromHash('#board-ab12'), '/board/bb_ab12');
  assert.equal(fromHash(toHash('/settings/display')), '/settings/display');
  for (const p of ['/boards', '/templates', '/lessons', '/lesson/pl_ab12']) assert.equal(fromHash(toHash(p)), p);
  assert.equal(fromHash(''), '/');
  assert.equal(fromHash('#web-w1'), null);
  assert.equal(toHash('/'), '');
});

test('two Claude accounts on one browser never share boards; an unknown visit keeps the last', () => {
  let n = 0; const make = () => `me_${++n}`;
  const first = ownerFor(null, null, make);
  assert.deepEqual(ownerFor('u1', first, make), { owner: 'me_1', uid: 'u1' });
  assert.deepEqual(ownerFor(null, { owner: 'me_1', uid: 'u1' }, make), { owner: 'me_1', uid: 'u1' });
  assert.deepEqual(ownerFor('u2', { owner: 'me_1', uid: 'u1' }, make), { owner: 'me_2', uid: 'u2' });
});

test('a small scope reaches a roomy model whole, even when the question shares no words with it', async () => {
  const body = { command: 'ask', prompt: 'What is this for?', language: 'en', scope: { kind: 'page', label: 'Board · page 1' }, panes: [{ id: 'p1', type: 'board', title: 'Board' }], sources: [{ pane: 'p1', kind: 'board', page: 0, label: 'Board · page 1', text: 'Light bends towards the normal in glass.' }], requestId: 'r1' };
  const seen = [];
  const opts = { manual: manualPassages('# Help\nx'), fail: (s, c, m) => { throw new Error(m); }, contextChars: 5000, maxTokens: 500, chat: async ({ messages }) => { seen.push(messages); return { text: '{"answer":"It says how light bends [c1]","citations":["c1"],"actions":[]}', locality: 'x', where: 'x', ms: 1 }; } };
  const deps = { status: () => ({ state: 'ready' }), searchLibrary: () => [] };
  assert.equal((await createAsk(opts)(body, deps)).mode, 'empty');
  const r = await createAsk({ ...opts, readAll: true })(body, deps);
  assert.equal(r.mode, 'model'); assert.deepEqual(r.cited, ['c1']); assert.match(seen[0][1].content, /bends towards/);
});

test('web answers: listed pages become numbers, anything else is taken out and counted', () => {
  const found = [{ url: 'https://a.example/x', title: 'A' }, { url: 'https://a.example/x', title: 'again' }, { url: 'http://b.example/', title: 'B' }, { url: 'https://127.0.0.1/', title: 'local' }];
  const r = linkSources('One fact (https://a.example/x). **Two** [here](https://evil.example/y) and [w9] stays out.', found, 'now');
  assert.equal(r.answer, 'One fact. [w1] Two here and stays out.');
  assert.equal(r.sources.length, r.sources.filter((s) => /^https:/.test(s.url)).length + r.sources.filter((s) => /^http:/.test(s.url)).length);
  assert.ok(!r.sources.some((s) => s.url.includes('127.0.0.1')));
  assert.equal(r.lost, 1); assert.deepEqual(r.cited, ['w1']);
});

test('lesson plans: kept whole, versioned, and a save over a newer one is refused with that one', async () => {
  const { cloud } = setup(), plan = { ...newPlan('lesson', uid), title: 'Light' };
  assert.deepEqual(await cloud.putPlan(plan.id, { plan, base: 0 }), { version: 1 });
  assert.equal((await cloud.putPlan(plan.id, { plan: { ...plan, title: 'Light 2' }, base: 1 })).version, 2);
  await assert.rejects(cloud.putPlan(plan.id, { plan, base: 1 }), (e) => e.status === 409 && e.code === 'conflict' && e.extra.version === 2 && e.extra.plan.title === 'Light 2');
  await assert.rejects(cloud.putPlan(plan.id, { plan: 'x' }), status(400));
  assert.deepEqual((await cloud.plans()).plans.map((p) => [p.version, p.plan.title]), [[2, 'Light 2']]);
  await cloud.removePlan(plan.id); assert.deepEqual((await cloud.plans()).plans, []);
});
