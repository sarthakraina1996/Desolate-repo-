import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanNames, nextName, makeGroups, shuffled, random, loudness } from '../../shared/class-tools.js';
import { READY, GAMES, cleanGame, missing, gapsOf, placing, fits, startQuiz, answer, nextQuestion, winners, gameText } from '../../shared/games.js';
import { writePackage, readPackage } from '../../shared/package.js';
import { newBoard } from '../../shared/board-model.js';
const first = () => 0;

test('names as they are pasted: numbers go, two of one name are told apart', () => {
  assert.deepEqual(cleanNames('1. Asha\n2) Ravi  Kumar\n 3 Meera\n\nRavi Kumar, Zoya;17\n12-Om'), ['Asha', 'Ravi Kumar', 'Meera', 'Ravi Kumar (2)', 'Zoya', 'Om']);
  assert.deepEqual(cleanNames('आशा\nJ. P. Rao\n3Idiots'), ['आशा', 'J. P. Rao', '3Idiots']); assert.equal(cleanNames(Array(500).fill('a').join('\n')).length, 200);
});
test('everyone has a turn before anyone has two', () => {
  const names = ['a', 'b', 'c', 'd', 'e']; let had = [];
  for (let round = 0; round < 20; round++) { const got = []; for (let i = 0; i < 5; i++) { const last = had.at(-1), r = nextName(names, had); if (i === 0 && last) assert.notEqual(r.name, last, 'nobody twice running'); got.push(r.name); had = r.had; } assert.deepEqual([...got].sort(), names); }
  assert.equal(nextName(['a'], ['a']).name, 'a'); assert.equal(nextName([], []).name, null); assert.notEqual(nextName(['a', 'b'], ['a']).name, 'a');
});
test('choosing is fair', () => {
  const n = [0, 0, 0, 0, 0]; for (let i = 0; i < 20000; i++) n[random(5)] += 1; for (const v of n) assert.ok(Math.abs(v - 4000) < 350, String(n));
  const at = [0, 0, 0]; for (let i = 0; i < 9000; i++) at[shuffled(['x', 'y', 'z']).indexOf('x')] += 1; for (const v of at) assert.ok(Math.abs(v - 3000) < 300, String(at));
});
test('groups differ by one at most, and nobody is alone', () => {
  const names = Array.from({ length: 31 }, (_, i) => `n${i}`);
  for (const o of [{ by: 'groups', n: 4 }, { by: 'size', n: 4 }, { by: 'size', n: 5 }, { by: 'groups', n: 12 }]) { const g = makeGroups(names, o), z = g.map((x) => x.length); assert.ok(Math.max(...z) - Math.min(...z) <= 1); assert.deepEqual(g.flat().sort(), [...names].sort()); if (o.by === 'size') assert.ok(Math.min(...z) >= o.n); }
  assert.equal(makeGroups(['a', 'b'], { by: 'groups', n: 6 }).length, 2); assert.deepEqual(makeGroups([], {}), []); assert.equal(makeGroups(['a', 'b', 'c'], { by: 'size', n: 2 }).length, 1);
});
test('loudness goes from 0 to 100', () => { assert.equal(loudness(new Float32Array(64)), 0); assert.equal(loudness(new Float32Array(64).fill(1)), 100); const a = loudness(new Float32Array(64).fill(0.01)), b = loudness(new Float32Array(64).fill(0.1)); assert.ok(a > 30 && a < 50 && b > a); });

test('ready-made games are whole, and their answers are told apart', () => {
  assert.equal(new Set(READY.map((r) => r.id)).size, READY.length); assert.deepEqual([...new Set(READY.map((r) => r.game.kind))].sort(), Object.keys(GAMES).sort());
  for (const r of READY) { assert.deepEqual(cleanGame(r.game), r.game, r.id); assert.equal(missing(r.game), '', r.id); assert.ok(gameText(r.title, r.game).length > 20); }
  for (const x of READY.find((r) => r.id === 'tables-quiz').game.items) { const [a, b] = x.q.match(/\d+/g).map(Number); assert.equal(String(a * b), x.right); assert.ok(!x.wrong.includes(x.right) && x.wrong.length === 3); }
  const d = READY.find((r) => r.id === 'decimals').game.items.map(Number); assert.deepEqual(d, [...d].sort((a, b) => a - b));
});
test('what comes in is checked', () => {
  for (const bad of [null, 'x', {}, { kind: 'constructor' }, { kind: '__proto__' }, []]) assert.equal(cleanGame(bad), null);
  assert.deepEqual(cleanGame({ kind: 'quiz', items: [{ q: ' a  b ', right: 1, wrong: ['1', '2', '2', { x: 1 }], evil: 1 }, { q: 'no answer' }] }), { kind: 'quiz', items: [{ q: 'a b', right: '1', wrong: ['2'] }] });
  for (const k of Object.keys(GAMES)) assert.ok(missing(cleanGame({ kind: k })), k);
  assert.equal(cleanGame({ kind: 'order', items: Array(99).fill('x') }).items.length, 10); assert.equal(cleanGame({ kind: 'sort', groups: [{ name: 'a', items: Array.from({ length: 50 }, (_, i) => `i${i}`) }, { name: 'b', items: ['z'] }] }).groups.length, 1);
});
test('cards fit only where they belong; the same word fits either gap', () => {
  const g = { kind: 'gaps', text: 'A *cat* met a *cat* and a *dog*.' }; assert.equal(gapsOf(g.text).filter((p) => p.gap).length, 3); assert.deepEqual(gapsOf('2 * 3 * 4'), [{ text: '2 * 3 * 4' }]);
  const s = placing(g, first), cats = s.cards.filter((c) => c.text === 'cat'), dog = s.cards.find((c) => c.text === 'dog');
  assert.ok(fits(s, {}, cats[0].id, 'p1') && fits(s, {}, cats[1].id, 'p0') && !fits(s, {}, dog.id, 'p0') && fits(s, {}, dog.id, 'p2')); assert.ok(!fits(s, { [cats[0].id]: 'p1' }, cats[1].id, 'p1'));
  for (const r of READY.filter((x) => ['sort', 'match', 'order', 'gaps'].includes(x.game.kind))) { const t = placing(r.game), at = {}; for (const c of t.cards) { const p = t.places.find((q) => fits(t, at, c.id, q.id)); assert.ok(p, `${r.id} ${c.text}`); at[c.id] = p.id; } }
  for (let i = 0; i < 50; i++) assert.notDeepEqual(placing({ kind: 'order', items: ['1', '2'] }).cards.map((c) => c.text), ['1', '2']);
});
test('the team quiz: a miss passes on, the first turn moves, and the last wrong answer ends it', () => {
  const g = READY[0].game; let s = startQuiz(g, 3); const [x] = g.items;
  s = answer(g, s, x.wrong[0]); assert.equal(s.turn, 1); assert.equal(answer(g, s, x.wrong[0]), s); s = answer(g, s, x.right); assert.deepEqual([s.scores, s.won, s.done], [[0, 1, 0], 1, true]); assert.equal(answer(g, s, x.wrong[1]), s);
  s = nextQuestion(s); assert.equal(s.turn, 1); for (const w of g.items[1].wrong) s = answer(g, s, w); assert.deepEqual([s.done, s.won, s.scores], [true, null, [0, 1, 0]]); assert.deepEqual(winners(s), [1]); assert.deepEqual(winners({ scores: [0, 0] }), []); assert.deepEqual(winners({ scores: [2, 2, 1] }), [0, 1]);
});
test('a game travels in the board file, and a broken one is left out', async () => {
  const b = newBoard({ title: 'Games' }); for (const r of READY.slice(0, 6)) b.panes.push({ id: `pane_${r.id}`, type: 'game', title: r.title, game: r.game });
  const back = (await readPackage(await writePackage(b))).board; assert.deepEqual(back.panes.slice(1).map((p) => p.game), READY.slice(0, 6).map((r) => r.game));
  // Answers never go into a copy for students.
  const given = await writePackage(b, { audience: 'student' }), seen = await readPackage(given); assert.deepEqual(seen.board.panes.map((p) => p.type), ['board']); assert.ok(!seen.board.layout.order.some((id) => /pane_(science|states|leaf)/.test(id)));
  const { unzipSync, strFromU8 } = await import('fflate'); assert.ok(!Object.values(unzipSync(given)).some((f) => strFromU8(f).includes('Hydrogen')));
  await assert.rejects(writePackage({ ...b, panes: b.panes.slice(1) }, { audience: 'student' }), /holds its answers/);
  b.panes = [b.panes[0], { id: 'pane_x', type: 'game', title: 'x', game: { kind: 'quiz', items: [] } }]; assert.equal((await readPackage(await writePackage(b))).board.panes.length, 1);
});
test('a board with many files, experiments and games comes back whole', async () => {
  const b = newBoard({ title: 'A full week' }); for (let i = 0; i < 30; i++) b.panes.push({ id: `pane_g${i}`, type: 'game', title: `Game ${i}`, game: READY[i % READY.length].game }); b.layout.order = b.panes.map((p) => p.id);
  const back = (await readPackage(await writePackage(b))).board; assert.equal(back.panes.length, 31); assert.deepEqual(back.layout.order, b.layout.order);
  while (b.panes.length <= 100) b.panes.push({ ...b.panes[1], id: `pane_h${b.panes.length}` }); await assert.rejects(writePackage(b), /up to 100/);
});
