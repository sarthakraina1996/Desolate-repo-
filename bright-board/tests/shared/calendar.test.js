import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, mondayOf, weekOf, isDay, minuteOf, stampOf, snap, weekTitle, hoursFor, spread, freeTime, classTints, sessionItem } from '../../shared/calendar.js';
import { localStamp } from '../../shared/plans.js';

test('a week starts on Monday, over the end of a month, a year and a leap day', () => {
  assert.equal(mondayOf('2026-12-24'), '2026-12-21'); assert.equal(mondayOf('2026-12-21'), '2026-12-21'); assert.equal(mondayOf('2026-12-27'), '2026-12-21');
  assert.deepEqual(weekOf('2027-01-01'), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.equal(addDays('2028-02-28', 1), '2028-02-29'); assert.equal(addDays('2026-03-29', 7), '2026-04-05', 'over a change to summer time');
  assert.ok(isDay('2026-12-24')); for (const x of ['2026-02-30', '24-12-2026', '', null, '0002-01-01']) assert.ok(!isDay(x), `${x}`);
  assert.match(weekTitle(weekOf('2026-12-24'), 'en-GB'), /^21\s*–\s*27 December 2026$/); assert.equal(weekTitle(['2026-12-24'], 'en-GB'), '24 December 2026');
});

test('times: to minutes and back, and onto a quarter of an hour within the day', () => {
  assert.equal(minuteOf('2026-12-24T09:05'), 545); assert.equal(stampOf('2026-12-24', 545), '2026-12-24T09:05');
  assert.deepEqual([snap(547), snap(553), snap(-20), snap(1500, 40)], [540, 555, 0, 1400]);
});

test('the hours on view stretch only for what is in them', () => {
  assert.deepEqual(hoursFor([]), [8, 17]);
  assert.deepEqual(hoursFor([{ start: 7 * 60 + 30, end: 8 * 60 }, { start: 18 * 60, end: 18 * 60 + 40 }]), [7, 19]);
  assert.deepEqual(hoursFor([{ start: 23 * 60 + 50, end: 24 * 60 + 30 }]), [8, 24], 'never past midnight');
});

test('what overlaps stands side by side; what follows has the whole width again', () => {
  const at = (l) => Object.fromEntries(spread(l).map((x) => [x.id, [x.lane, x.lanes]]));
  assert.deepEqual(at([{ id: 'a', start: 540, end: 580 }, { id: 'b', start: 560, end: 600 }, { id: 'c', start: 580, end: 620 }, { id: 'd', start: 640, end: 680 }]), { a: [0, 2], b: [1, 2], c: [0, 2], d: [0, 1] });
  assert.deepEqual(at([{ id: 'a', start: 540, end: 550 }, { id: 'b', start: 555, end: 565 }]), { a: [0, 2], b: [1, 2] }, 'short ones are drawn taller, so they share');
  assert.deepEqual(at([{ id: 'a', start: 540, end: 580 }, { id: 'b', start: 580, end: 620 }]), { a: [0, 1], b: [0, 1] });
  assert.equal(new Set(spread([1, 2, 3].map((id) => ({ id, start: 540, end: 580 }))).map((x) => x.lane)).size, 3);
});

test('the next free time', () => {
  assert.equal(freeTime([]), 540);
  assert.equal(freeTime([{ start: 540, end: 580 }, { start: 600, end: 640 }]), 660);
  assert.equal(freeTime([], 40, 13 * 60 + 10), 13 * 60 + 30);
  assert.equal(freeTime([{ start: 0, end: 1440 }]), 540, 'a full day still gets a time to change');
  assert.equal(freeTime([], 40, 1439), 23 * 60);
});

test('a class keeps its colour when others come later', () => {
  const p = (id, group, createdAt) => ({ id, group, createdAt }), a = p('1', '7B', '2026-01-01'), b = p('2', '10B', '2026-01-02');
  const one = classTints([b, a]), two = classTints([p('0', '6A', '2026-02-01'), b, a]);
  assert.equal(one('7B'), two(' 7b ')); assert.equal(one('10B'), two('10B')); assert.notEqual(two('7B'), two('6A')); assert.equal(one(''), 'sky');
});

test('a session has an end only once it has ended', () => {
  const at = new Date(2026, 11, 24, 9, 30), iso = (min) => new Date(at.getTime() + min * 60_000).toISOString();
  const s = { id: 'ls_1', status: 'scheduled', scheduledFor: iso(0) };
  assert.deepEqual((({ day, start, end }) => ({ day, start, end }))(sessionItem(s, localStamp)), { day: '2026-12-24', start: 570, end: 570 });
  assert.equal(sessionItem({ ...s, status: 'ended', startedAt: iso(5), endedAt: iso(50) }, localStamp).end, 620);
  assert.equal(sessionItem({ ...s, scheduledFor: null }, localStamp), null);
});
