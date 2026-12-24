// Giving work, doing it, marking it and handing it back: who sees what at each step, and what is kept.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { startServer, makeOwner, makeMember } from '../helpers.js';
import { newBoard } from '../../shared/board-model.js';
import { writePackage, readPackage } from '../../shared/package.js';

let srv, owner, meera, ravi, aarav, anvi, kabir, other, ids = {}, op = 0;
before(async () => {
  srv = await startServer();
  ({ c: owner } = await makeOwner(srv, 'as-org', 'owner@as.test'));
  const add = async (k, role, group, displayName) => { const r = await makeMember(srv, owner, { email: `${k}@as.test`, memberId: k.toUpperCase(), role, displayName, group }); ids[k] = r.id; return r.c; };
  meera = await add('meera', 'teacher', undefined, 'Meera Jain'); ravi = await add('ravi', 'teacher', '7B', 'Ravi Nair');
  aarav = await add('aarav', 'student', '7B', 'Aarav Khan'); anvi = await add('anvi', 'student', '7b', 'Anvi Das'); kabir = await add('kabir', 'student', '8A', 'Kabir Singh');
  ({ c: other } = await makeOwner(srv, 'as-other', 'owner@as-other.test'));
});
after(async () => { await srv.close(); });

const pack = (title, words = '') => { const b = newBoard({ title }); b.panes[0].pages[0].objects.push({ id: 'o_1', type: 'text', x: 1, y: 1, text: words || title, size: 20, color: '#182742', font: 'hand' }); return writePackage(b, {}); };
const wordsIn = async (r) => { assert.equal(r.status, 200); return (await readPackage(r.bytes)).board.panes[0].pages[0].objects[0].text; };
const files = () => { const d = path.join(srv.config.dataDir, 'blobs'); return fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).filter((f) => /[a-f0-9]{64}$/.test(f)).length : 0; };
const draft = async (fields = {}, c = meera) => { const r = await c.post('/api/assignments', { title: 'A bee’s journey', instructions: 'Draw the journey of pollen.', notes: 'SECRET: look for the anther', groups: ['7B'], outOf: 10, ...fields }); assert.equal(r.status, 201, JSON.stringify(r.data)); return r.data.assignment.id; };
const give = async (fields) => { const id = await draft(fields); const r = await meera.patch(`/api/assignments/${id}`, { status: 'open' }); assert.equal(r.status, 200, JSON.stringify(r.data)); return id; };
const mine = async (c, id) => (await c.get('/api/work')).data.work.find((w) => w.id === id);
const handIn = async (c, id, { words, answer } = {}) => {
  let sent; if (words) { const r = await c.putBytes(`/api/work/${id}/board`, await pack('Mine', words)); assert.equal(r.status, 200, JSON.stringify(r.data)); sent = r.data.sent; }
  return c.post(`/api/work/${id}/hand-in`, { opId: `op-test-${op += 1}`, answer, sent });
};
const at = (id, k) => `/api/assignments/${id}/work/${ids[k]}`;

test('a draft is its teacher’s alone; giving it reaches the class, and only the class', async () => {
  const id = await draft();
  assert.equal(await mine(aarav, id), undefined); assert.equal((await aarav.get(`/api/work/${id}`)).status, 404);
  assert.equal((await meera.putBytes(`/api/assignments/${id}/sheet`, await pack('Sheet', 'Label both flowers'))).status, 200);
  assert.equal((await meera.patch(`/api/assignments/${id}`, { status: 'open' })).data.assignment.counts.people, 2, '7B and 7b are one class; the teacher in it is not given work');
  const w = await mine(aarav, id);
  assert.deepEqual([w.title, w.state, w.teacher, w.outOf, w.sheet], ['A bee’s journey', 'pending', 'Meera Jain', 10, true]); assert.ok(await mine(anvi, id));
  assert.equal(await wordsIn(await aarav.getBytes(`/api/work/${id}/sheet`)), 'Label both flowers');
  assert.ok(!JSON.stringify((await aarav.get('/api/work')).data).includes('SECRET')); assert.ok(!JSON.stringify((await aarav.get(`/api/work/${id}`)).data).includes('SECRET'));
  for (const c of [kabir, ravi, other, owner]) { assert.equal(await mine(c, id), undefined); assert.equal((await c.get(`/api/work/${id}`)).status, 404); assert.equal((await c.getBytes(`/api/work/${id}/sheet`)).status, 404); assert.equal((await c.post(`/api/work/${id}/start`)).status, 404); }
  assert.equal((await meera.putBytes(`/api/assignments/${id}/sheet`, await pack('Other'))).data.error, 'given', 'everyone starts from the same board');
  await meera.del(`/api/assignments/${id}`);
});

test('nobody else reads, marks or changes a teacher’s assignment: another teacher, the admin, a student, another organisation', async () => {
  const id = await give(); await handIn(aarav, id, { words: 'pollen', answer: 'It sticks to the bee' });
  for (const c of [ravi, owner, other, aarav]) {
    for (const r of [await c.get(`/api/assignments/${id}`), await c.patch(`/api/assignments/${id}`, { title: 'x' }), await c.get(at(id, 'aarav')), await c.put(`${at(id, 'aarav')}/mark`, { number: 1, score: 1 }), await c.post(`${at(id, 'aarav')}/return`, { number: 1, score: 1 }), await c.del(`/api/assignments/${id}`), await c.getBytes(`${at(id, 'aarav')}/files/1`), await c.getBytes(`${at(id, 'aarav')}/marked`)]) assert.ok([403, 404].includes(r.status), String(r.status));
    if (c !== aarav) assert.ok(!((await c.get('/api/assignments')).data.assignments || []).length);
  }
  assert.equal((await aarav.get('/api/assignments/classes')).status, 403); assert.equal((await anvi.getBytes(`/api/work/${id}/files/1`)).status, 404, 'a classmate');
  const { classes } = (await meera.get('/api/assignments/classes')).data;
  assert.deepEqual(classes.map((c) => [c.name.toUpperCase(), c.people.map((p) => p.name)]), [['7B', ['Aarav Khan', 'Anvi Das']], ['8A', ['Kabir Singh']]]);
  assert.ok(!JSON.stringify(classes).includes('@'), 'names only');
  await meera.del(`/api/assignments/${id}`);
});

test('handed in, marked in draft, returned: the person sees a mark only once it is returned', async () => {
  const id = await give(), s = (await aarav.post(`/api/work/${id}/start`)).data.work;
  assert.match(s.boardId, /^wk_[a-f0-9]{24}$/); assert.equal((await aarav.post(`/api/work/${id}/start`)).data.work.boardId, s.boardId, 'the same board on every device'); assert.notEqual((await anvi.post(`/api/work/${id}/start`)).data.work.boardId, s.boardId);
  const h = await handIn(aarav, id, { words: 'stigma', answer: 'Bees carry it' });
  assert.deepEqual([h.data.work.state, h.data.work.tries, h.data.work.handedIn.board, h.data.work.handedIn.late], ['review', 1, true, false]);
  const d = (await meera.get(`/api/assignments/${id}`)).data;
  assert.deepEqual(d.assignment.counts, { people: 2, in: 1, review: 1, marked: 0 }); assert.deepEqual(d.people.map((p) => [p.name, p.state]), [['Aarav Khan', 'review'], ['Anvi Das', 'pending']]);
  assert.equal(await wordsIn(await meera.getBytes(`${at(id, 'aarav')}/files/1`)), 'stigma'); assert.equal((await meera.get(at(id, 'aarav'))).data.handedIn[0].answer, 'Bees carry it');
  // In draft.
  assert.equal((await meera.put(`${at(id, 'aarav')}/mark`, { number: 1, score: 9, feedback: 'Add the anther' })).status, 200);
  assert.equal((await meera.putBytes(`${at(id, 'aarav')}/marked?number=1`, await pack('Marked', 'in red'))).status, 200);
  const before = JSON.stringify((await aarav.get('/api/work')).data);
  assert.ok(!before.includes('anther')); assert.equal((await mine(aarav, id)).result, null); assert.equal((await aarav.getBytes(`/api/work/${id}/marked`)).status, 404);
  assert.ok((await meera.get(`/api/assignments/${id}`)).data.people[0].drafted); assert.equal((await meera.get(at(id, 'aarav'))).data.draft.score, 9);
  // Returned.
  const back = await meera.post(`${at(id, 'aarav')}/return`, { number: 1, score: 9, feedback: 'You labelled the stigma correctly. Add the anther.' });
  assert.equal(back.status, 200); assert.equal(back.data.draft, null);
  const w = await mine(aarav, id);
  assert.deepEqual([w.state, w.result.score, w.result.number, w.result.marked], ['marked', 9, 1, true]); assert.match(w.result.feedback, /anther/);
  assert.equal(await wordsIn(await aarav.getBytes(`/api/work/${id}/marked`)), 'in red'); assert.equal(await wordsIn(await aarav.getBytes(`/api/work/${id}/files/1`)), 'stigma', 'what was handed in is unchanged');
  assert.equal((await handIn(aarav, id, { answer: 'more' })).data.error, 'marked');
  // Changing a returned mark is a draft again until it is returned again, and the marked copy stays.
  await meera.put(`${at(id, 'aarav')}/mark`, { number: 1, score: 4 }); assert.equal((await mine(aarav, id)).result.score, 9);
  await meera.post(`${at(id, 'aarav')}/return`, { number: 1, score: 9.5 }); assert.equal((await mine(aarav, id)).result.score, 9.5); assert.equal((await mine(aarav, id)).result.marked, true);
  await meera.del(`/api/assignments/${id}`);
});

test('handing in again replaces nothing, and a mark for the older work is refused', async () => {
  const id = await give(); await handIn(aarav, id, { words: 'first' });
  await meera.put(`${at(id, 'aarav')}/mark`, { number: 1, score: 5 }); await meera.putBytes(`${at(id, 'aarav')}/marked?number=1`, await pack('m1'));
  assert.equal((await handIn(aarav, id, { words: 'second' })).data.work.tries, 2);
  for (const r of [await meera.put(`${at(id, 'aarav')}/mark`, { number: 1, score: 6 }), await meera.post(`${at(id, 'aarav')}/return`, { number: 1, score: 6 }), await meera.putBytes(`${at(id, 'aarav')}/marked?number=1`, await pack('late'))]) { assert.equal(r.status, 409); assert.equal(r.data.error, 'handed_in_again'); }
  const w = (await meera.get(at(id, 'aarav'))).data; assert.equal(w.draft, null, 'a draft for the first is not shown as one for the second'); assert.equal(w.draftMarked, false); assert.equal(w.handedIn.length, 2);
  assert.equal(await wordsIn(await meera.getBytes(`${at(id, 'aarav')}/files/1`)), 'first'); assert.equal(await wordsIn(await meera.getBytes(`${at(id, 'aarav')}/files/2`)), 'second');
  assert.equal((await meera.post(`${at(id, 'aarav')}/return`, { number: 2, again: true })).data.error, 'not_ready', 'another try needs a reason');
  await meera.post(`${at(id, 'aarav')}/return`, { number: 2, again: true, feedback: 'Label the anther too' });
  assert.equal((await mine(aarav, id)).state, 'again');
  assert.equal((await handIn(aarav, id, { answer: 'done' })).data.work.state, 'review'); assert.equal((await mine(aarav, id)).result.number, 2, 'the last words are still there to read');
  await meera.del(`/api/assignments/${id}`);
});

test('a repeated request hands in once; nothing, a closed piece of work and a lost board are refused', async () => {
  const id = await give(); const body = { opId: 'op-once-only', answer: 'yes' };
  await aarav.post(`/api/work/${id}/hand-in`, body); assert.equal((await aarav.post(`/api/work/${id}/hand-in`, body)).data.work.tries, 1);
  assert.equal((await handIn(aarav, id, { answer: '  ' })).data.error, 'empty'); assert.equal((await aarav.post(`/api/work/${id}/hand-in`, { opId: 'op-lost-board', sent: 'f'.repeat(64) })).data.error, 'send_again');
  assert.equal((await aarav.putBytes(`/api/work/${id}/board`, new Uint8Array([1, 2, 3]))).status, 400);
  await meera.patch(`/api/assignments/${id}`, { status: 'closed' }); assert.equal((await handIn(aarav, id, { answer: 'late' })).data.error, 'closed'); assert.equal((await mine(aarav, id)).status, 'closed');
  await meera.patch(`/api/assignments/${id}`, { status: 'open', dueAt: '2020-01-01T00:00:00Z' }); assert.equal((await handIn(aarav, id, { answer: 'late' })).data.work.handedIn.late, true);
  await meera.del(`/api/assignments/${id}`);
});

test('marks out of range, or a new scale once marking has begun, are refused; work on paper can be marked', async () => {
  const parts = [{ id: 'pt_00001', label: 'Labels', marks: 4 }, { id: 'pt_00002', label: 'Journey', marks: 6 }], id = await give({ parts });
  assert.match((await meera.post(`${at(id, 'anvi')}/return`, { number: 0, parts: { pt_00001: 5 } })).data.message, /4 at most/);
  assert.equal((await meera.post(`${at(id, 'anvi')}/return`, { number: 0, parts: { pt_00001: 4 } })).data.error, 'not_ready');
  assert.equal((await meera.post(`${at(id, 'anvi')}/return`, { number: 0, parts: { pt_00001: 4, pt_00002: 5.5 } })).status, 200);
  const w = await mine(anvi, id); assert.deepEqual([w.state, w.result.score, w.result.number], ['marked', 9.5, 0]);
  assert.equal((await meera.patch(`/api/assignments/${id}`, { parts: [parts[0]] })).data.error, 'marking_begun'); assert.equal((await meera.patch(`/api/assignments/${id}`, { title: 'Bees', parts: [{ ...parts[0], label: 'Names' }, parts[1]] })).status, 200);
  assert.equal((await meera.get(at(id, 'kabir'))).status, 404, 'not someone who was given it');
  await meera.del(`/api/assignments/${id}`);
});

test('chosen people, an empty class, and someone who changes class', async () => {
  assert.equal((await meera.patch(`/api/assignments/${await draft({ groups: ['9Z'] })}`, { status: 'open' })).data.error, 'nobody'); assert.equal((await meera.post('/api/assignments', { title: ' ' })).data.error, 'no_title');
  const some = await give({ people: [ids.anvi, 'nobody-here'] }); assert.equal(await mine(aarav, some), undefined); assert.ok(await mine(anvi, some));
  const id = await give(); await handIn(aarav, id, { answer: 'mine' });
  await owner.patch(`/api/admin/members/${ids.aarav}`, { group: '8A' }); await owner.patch(`/api/admin/members/${ids.anvi}`, { group: '8A' });
  assert.equal((await mine(aarav, id)).tries, 1, 'what was handed in stays theirs'); assert.equal(await mine(anvi, id), undefined);
  assert.deepEqual((await meera.get(`/api/assignments/${id}`)).data.people.map((p) => p.name), ['Aarav Khan']);
  await owner.patch(`/api/admin/members/${ids.aarav}`, { group: '7B' }); await owner.patch(`/api/admin/members/${ids.anvi}`, { group: '7B' });
  for (const a of (await meera.get('/api/assignments')).data.assignments) await meera.del(`/api/assignments/${a.id}`);
});

test('its files take their owner’s room, and go when nothing uses them', async () => {
  const start = files(), used = async (c) => (await c.get('/api/boards')).data.usage.usedBytes, t0 = await used(meera), s0 = await used(aarav);
  const id = await draft(); await meera.putBytes(`/api/assignments/${id}/sheet`, await pack('One')); await meera.putBytes(`/api/assignments/${id}/sheet`, await pack('Two'));
  assert.equal(files(), start + 1, 'the first sheet went when it was replaced'); assert.ok(await used(meera) > t0);
  await meera.patch(`/api/assignments/${id}`, { status: 'open' });
  await aarav.putBytes(`/api/work/${id}/board`, await pack('Not handed in')); await handIn(aarav, id, { words: 'kept' }); assert.equal(files(), start + 2); assert.ok(await used(aarav) > s0);
  await meera.putBytes(`${at(id, 'aarav')}/marked?number=1`, await pack('Red')); assert.equal(files(), start + 3); await meera.del(`${at(id, 'aarav')}/marked`); assert.equal(files(), start + 2);
  srv.db.prepare('UPDATE users SET storage_limit_mb = 0 WHERE id = ?').run(ids.aarav);
  assert.equal((await aarav.putBytes(`/api/work/${id}/board`, await pack('No room'))).status, 507); assert.equal((await handIn(aarav, id, { answer: 'in words' })).status, 200, 'an answer in words still goes'); assert.equal(files(), start + 2);
  srv.db.prepare('UPDATE users SET storage_limit_mb = NULL WHERE id = ?').run(ids.aarav);
  await meera.del(`/api/assignments/${id}`); assert.equal(files(), start); assert.equal(await used(aarav), s0);
});

test('storage off, a paused organisation, and a person’s own copy', async () => {
  const id = await give(); await handIn(aarav, id, { words: 'mine', answer: 'My answer' }); await meera.put(`${at(id, 'aarav')}/mark`, { number: 1, score: 2, feedback: 'NOT YET RETURNED' });
  const z = unzipSync((await aarav.getBytes('/api/me/export')).bytes), text = strFromU8(z['records.json']);
  assert.ok(Object.keys(z).includes('handed in/A bee’s journey 1.brightboard'), Object.keys(z).join()); assert.ok(text.includes('My answer')); for (const no of ['NOT YET RETURNED', 'SECRET']) assert.ok(!text.includes(no), no);
  await meera.post(`${at(id, 'aarav')}/return`, { number: 1, score: 2, feedback: 'Returned now' }); assert.equal(JSON.parse(strFromU8(unzipSync((await aarav.getBytes('/api/me/export')).bytes)['records.json'])).workHandedIn[0].returned.score, 2);
  await owner.put('/api/admin/settings', { orgStorage: false }); assert.deepEqual((await aarav.get('/api/work')).data.work, []); assert.equal((await meera.get('/api/assignments')).data.error, 'storage_off'); await owner.put('/api/admin/settings', { orgStorage: true });
  const set = (s) => srv.db.prepare('UPDATE tenants SET status = ? WHERE id = (SELECT tenant_id FROM users WHERE id = ?)').run(s, ids.meera);
  set('suspended'); assert.equal((await handIn(anvi, id, { answer: 'x' })).data.error, 'org_paused'); assert.equal((await mine(aarav, id)).result.score, 2); assert.equal((await meera.del(`/api/assignments/${id}`)).status, 200); set('active');
});

test('a leaver’s assignments move with their boards; erasing a student removes what they handed in', async () => {
  const id = await give(); await handIn(kabir, id, { answer: 'x' }); await handIn(aarav, id, { words: 'erase me' }); const n = files();
  assert.equal((await owner.post(`/api/admin/members/${ids.meera}/reassign`, { toMemberId: 'RAVI' })).data.assignments, 1);
  assert.equal((await meera.get(`/api/assignments/${id}`)).status, 404); assert.equal(await wordsIn(await ravi.getBytes(`${at(id, 'aarav')}/files/1`)), 'erase me');
  await owner.post(`/api/admin/members/${ids.aarav}/erase`, { confirm: 'AARAV' });
  assert.equal(srv.db.prepare('SELECT COUNT(*) n FROM assignment_submissions WHERE user_id = ?').get(ids.aarav).n, 0); assert.equal(files(), n - 1);
  assert.deepEqual((await ravi.get(`/api/assignments/${id}`)).data.people.map((p) => p.name), ['Anvi Das']);
  await owner.post(`/api/admin/members/${ids.ravi}/erase`, { confirm: 'RAVI' }); assert.equal(srv.db.prepare('SELECT COUNT(*) n FROM assignments').get().n, 0);
});
