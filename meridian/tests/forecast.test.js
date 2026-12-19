import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forecastSeries, runScenario } from '../server/lib/forecast.js';

test('a straight line is forecast almost exactly', () => {
  const y = Array.from({ length: 24 }, (_, i) => 100 + 5 * i);
  const f = forecastSeries(y, 6);
  assert.equal(f.points.length, 6);
  assert.ok(Math.abs(f.points[0].value - 220) < 3, `got ${f.points[0].value}`);
  assert.ok(f.mape < 2);
  for (const p of f.points) assert.ok(p.low <= p.value && p.value <= p.high);
});

test('seasonal data picks the seasonal model and keeps the pattern', () => {
  const y = Array.from({ length: 36 }, (_, i) => 1000 + 10 * i + (i % 12 === 11 ? 400 : 0));
  const f = forecastSeries(y, 12);
  assert.equal(f.method, 'seasonal');
  const dec = f.points[11].value;
  const nov = f.points[10].value;
  assert.ok(dec > nov + 200, `December spike expected: ${nov} -> ${dec}`);
});

test('forecasts of non-negative metrics stay non-negative', () => {
  const y = Array.from({ length: 18 }, (_, i) => Math.max(0, 100 - 8 * i));
  const f = forecastSeries(y, 12, { nonNegative: true });
  assert.ok(f.points.every((p) => p.value >= 0 && p.low >= 0));
});

test('scenario finds break-even and runway', () => {
  const base = { months: 24, startRevenue: 100, startOpex: 120, startCash: 300, grossMargin: 80, revenueGrowth: 5, opexGrowth: 0 };
  const s = runScenario(base);
  assert.equal(s.months.length, 24);
  assert.ok(s.summary.breakevenMonth > 1 && s.summary.breakevenMonth < 24);
  const broke = runScenario({ ...base, revenueGrowth: 0 });
  assert.equal(broke.summary.breakevenMonth, null);
  assert.ok(broke.summary.runwayEndsMonth > 0);
  const raised = runScenario({ ...base, revenueGrowth: 0, fundraiseMonth: 3, fundraiseAmount: 5000 });
  assert.equal(raised.summary.runwayEndsMonth, null);
});
