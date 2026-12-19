import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodFor, periodFromKey, previousPeriod, yearAgoPeriod, fyLabel, addMonths, daysInMonth } from '../server/lib/dates.js';

test('monthly, quarterly and yearly periods follow the fiscal year', () => {
  assert.deepEqual(periodFor('monthly', '2026-12-19', 4), { type: 'monthly', key: '2026-12', start: '2026-12-01', end: '2026-12-31', label: 'Dec 2026' });
  const q = periodFor('quarterly', '2026-12-19', 4);
  assert.equal(q.key, 'FY2026-Q3');
  assert.equal(q.start, '2026-10-01');
  assert.equal(q.end, '2026-12-31');
  const y = periodFor('yearly', '2027-02-10', 4);
  assert.equal(y.key, 'FY2026');
  assert.equal(y.start, '2026-04-01');
  assert.equal(y.end, '2027-03-31');
  assert.equal(fyLabel(2026, 4), 'FY 2026-27');
  assert.equal(periodFor('yearly', '2026-06-01', 1).label.includes('2026'), true);
});

test('weeks are ISO weeks and keys round-trip', () => {
  const w = periodFor('weekly', '2026-12-19', 4);
  assert.equal(w.start, '2026-12-14');
  assert.equal(w.end, '2026-12-20');
  for (const type of ['daily', 'weekly', 'monthly', 'quarterly', 'yearly']) {
    const p = periodFor(type, '2026-12-19', 4);
    assert.deepEqual(periodFromKey(type, p.key, 4), p, type);
  }
});

test('previous and year-ago periods', () => {
  const p = periodFor('monthly', '2026-03-15', 4);
  assert.equal(previousPeriod(p, 4).key, '2026-02');
  assert.equal(yearAgoPeriod(p, 4).key, '2025-03');
  const q = periodFor('quarterly', '2026-04-15', 4);
  assert.equal(previousPeriod(q, 4).key, 'FY2025-Q4');
});

test('month arithmetic clamps to month end', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(daysInMonth('2028-02-10'), 29);
});
