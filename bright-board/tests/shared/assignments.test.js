// What an assignment is, how a mark is read, and what each state is called.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanAssignment, cleanMark, markReady, stateOf, mayHandIn, isLate, scoreText, num, dueText, marksCsv, boardFor, isWorkBoard, LIMIT } from '../../shared/assignments.js';

const parts = [{ id: 'pt_00001', label: 'Labels', marks: 4 }, { id: 'pt_00002', label: 'Journey', marks: 6 }];

test('an assignment keeps only what it may hold', () => {
  const a = cleanAssignment({ title: '  A bee’s\n journey ', instructions: 'Draw it.\u0000\nLabel it.', notes: 'x'.repeat(9999), groups: ['7B', '7b', ' 7A ', 5, ''], people: ['ab', 'user_1', 'user_1', { }], dueAt: 'never', outOf: '10', evil: 1, status: 'open' });
  assert.deepEqual([a.title, a.instructions, a.notes.length, a.groups, a.people, a.dueAt, a.outOf, a.parts], ['A bee’s journey', 'Draw it.\nLabel it.', LIMIT.notes, ['7B', '7A'], ['user_1'], null, 10, []]);
  assert.equal(a.evil, undefined); assert.equal(a.status, undefined);
  for (const none of [undefined, null, '', 0, -3, 'ten']) assert.equal(cleanAssignment({ outOf: none }).outOf, null, String(none));
  assert.equal(cleanAssignment({}).people, null, 'everyone in the class');
  const p = cleanAssignment({ outOf: 3, parts: [...parts, { id: 'pt_00002', label: 'Again', marks: 9 }, { id: 'pt_00003', label: ' ', marks: 1 }] });
  assert.equal(p.outOf, 10, 'parts add up to the total'); assert.equal(p.parts.length, 2);
  assert.deepEqual(cleanAssignment(a), a, 'cleaning twice changes nothing');
});

test('a mark is a number in range, in halves; parts add up', () => {
  assert.equal(cleanMark({ outOf: 10, parts: [] }, { score: '7.26' }).mark.score, 7.5);
  assert.equal(cleanMark({ outOf: 10, parts: [] }, { score: '' }).mark.score, null);
  assert.equal(cleanMark({ outOf: 10, parts: [] }, { score: 0 }).mark.score, 0);
  assert.match(cleanMark({ outOf: 10, parts: [] }, { score: 11 }).error, /10 at most/);
  for (const bad of ['a', -1, NaN, Infinity]) assert.match(cleanMark({ outOf: 10, parts: [] }, { score: bad }).error, /number/);
  assert.equal(cleanMark({ outOf: null, parts: [] }, { score: 5 }).mark.score, null, 'no score was asked for');
  const m = cleanMark({ outOf: 10, parts }, { score: 99, parts: { pt_00001: 3, pt_00002: '5.5', other: 100 } }).mark;
  assert.deepEqual([m.score, m.parts], [8.5, { pt_00001: 3, pt_00002: 5.5 }]);
  assert.match(cleanMark({ outOf: 10, parts }, { parts: { pt_00001: 5 } }).error, /“Labels” can be 4 at most/);
});

test('it can be returned when it says enough', () => {
  const words = { score: null, parts: {}, feedback: 'Good', again: false };
  assert.ok(markReady({ outOf: null, parts: [] }, words)); assert.ok(!markReady({ outOf: null, parts: [] }, { ...words, feedback: '' }));
  assert.ok(!markReady({ outOf: 10, parts: [] }, words)); assert.ok(markReady({ outOf: 10, parts: [] }, { ...words, score: 0 }));
  assert.ok(!markReady({ outOf: 10, parts }, { ...words, score: 3, parts: { pt_00001: 3 } }), 'every part');
  assert.ok(markReady({ outOf: 10, parts: [] }, { ...words, again: true })); assert.ok(!markReady({ outOf: 10, parts: [] }, { ...words, again: true, feedback: '' }));
});

test('states follow the newest try', () => {
  assert.equal(stateOf({}), 'pending'); assert.equal(stateOf({ tries: 1 }), 'review'); assert.equal(stateOf({ tries: 1, returned: 1 }), 'marked');
  assert.equal(stateOf({ tries: 1, returned: 1, again: true }), 'again'); assert.equal(stateOf({ tries: 2, returned: 1, again: true }), 'review'); assert.equal(stateOf({ tries: 0, returned: 0 }), 'marked', 'marked on paper');
  const w = (state, tries = 1, status = 'open') => mayHandIn({ state, tries, status });
  assert.deepEqual([w('pending', 0), w('review'), w('again'), w('marked'), w('review', 1, 'closed'), w('review', LIMIT.tries)], [true, true, true, false, false, false]);
  assert.ok(isLate('2026-01-01T10:00:00Z', '2026-01-01T10:00:01Z')); assert.ok(!isLate(null, '2026-01-01T10:00:01Z'));
  assert.ok(isWorkBoard(boardFor('abc'))); assert.ok(!isWorkBoard('bb_1'));
});

test('scores and days in words', () => {
  assert.deepEqual([scoreText(8, 10), scoreText(7.5, 10), scoreText(0, 10), scoreText(null, 10), num(10)], ['8 / 10', '7.5 / 10', '0 / 10', '—', '10']);
  const now = new Date(2026, 5, 10, 12), at = (d, h = 9) => dueText(new Date(2026, 5, d, h).toISOString(), now);
  assert.match(at(10, 15), /^Due today, /); assert.match(at(11), /^Due tomorrow, /); assert.match(at(9), /^Was due yesterday, /); assert.match(at(10, 9), /^Was due today/);
  assert.match(at(13), new RegExp(`^Due ${new Date(2026, 5, 13).toLocaleDateString(undefined, { weekday: 'long' })}`)); assert.match(at(30), /^Due .*30/); assert.equal(dueText(null, now), 'No due date');
});

test('the marks as a file: only what was returned, and nothing a spreadsheet would run', () => {
  const csv = marksCsv({ outOf: 10, parts }, [
    { name: '=HYPERLINK("x")', group: '7B', state: 'marked', handedInAt: '2026-01-01', late: true, result: { score: 8, parts: { pt_00001: 3, pt_00002: 5 }, feedback: 'Good, "very"' } },
    { name: 'Anvi', state: 'review', handedInAt: '2026-01-02', late: false, drafted: true, result: null },
  ]).split('\r\n');
  assert.equal(csv[0], '\ufeffName,Class,Status,Handed in,Late,Labels (4),Journey (6),Score (10),Feedback');
  assert.equal(csv[1], '"\'=HYPERLINK(""x"")",7B,Marked,2026-01-01,Yes,3,5,8,"Good, ""very"""'); assert.equal(csv[2], 'Anvi,,To mark,2026-01-02,No,,,,');
});
