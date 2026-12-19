// Reads the business data and turns it into the numbers every screen, report and the
// assistant use: period KPIs with comparisons, time series, budget variance and alerts.
import { all, get, company } from '../db.js';
import { aggregate, kpis, bucket, spanDays, pctChange, ruleOf40, METRICS, OPEX } from '../lib/metrics.js';
import { addDays, addMonths, monthKey, monthStart, monthEnd, daysInMonth, monthLabel, periodFor, previousPeriod, yearAgoPeriod, today, daysBetween, parse } from '../lib/dates.js';
import { forecastSeries } from '../lib/forecast.js';

export const rowsBetween = (start, end) => all('SELECT * FROM daily WHERE date BETWEEN ? AND ? ORDER BY date', start, end);
export const openingRow = (start) => get('SELECT * FROM daily WHERE date < ? ORDER BY date DESC LIMIT 1', start) || null;
export const latestDate = () => get('SELECT MAX(date) AS d FROM daily')?.d || null;
export const firstDate = () => get('SELECT MIN(date) AS d FROM daily')?.d || null;

// The last date with data on or before `asOf`.
export function dataAsOf(asOf = today()) {
  return get('SELECT MAX(date) AS d FROM daily WHERE date <= ?', asOf)?.d || null;
}

// KPIs for [start, end]. Monthly rates use the days that have data (so a month in
// progress is not understated), and runway uses the trailing three months' burn.
export function rangeKpis(start, end) {
  const rows = rowsBetween(start, end);
  if (!rows.length) return null;
  const t = aggregate(rows, openingRow(start));
  const k = kpis(t, rows.length);
  const last = rows[rows.length - 1].date;
  const burn = trailingBurn(last);
  k.netBurnMonthly = burn;
  k.runwayMonths = k.cash != null && burn > 0 ? Math.round((k.cash / burn) * 10) / 10 : null;
  k.dataFrom = rows[0].date;
  k.dataTo = last;
  k.complete = rows.length >= spanDays(start, end);
  return k;
}

// Average monthly net cash burn over the 90 days ending `date` (negative = cash generative).
export function trailingBurn(date) {
  const end = get('SELECT cash FROM daily WHERE date <= ? AND cash IS NOT NULL ORDER BY date DESC LIMIT 1', date);
  const startRow = get('SELECT date, cash FROM daily WHERE date <= ? AND cash IS NOT NULL ORDER BY date DESC LIMIT 1', addDays(date, -90));
  if (!end || !startRow) return null;
  const raised = get('SELECT COALESCE(SUM(financing), 0) AS f FROM daily WHERE date > ? AND date <= ?', startRow.date, date).f;
  const days = daysBetween(startRow.date, date) || 1;
  return Math.round((-(end.cash - startRow.cash - raised) * 30.4375) / days);
}

// Budget (plan) for [start, end], pro-rating months that are only partly covered.
export function budgetFor(start, end) {
  const rows = all('SELECT * FROM budget WHERE month BETWEEN ? AND ? ORDER BY month', monthKey(start), monthKey(end));
  if (!rows.length) return null;
  const t = { revenue: 0, cogs: 0, payroll: 0, marketing: 0, technology: 0, operations: 0, new_customers: 0 };
  for (const b of rows) {
    const ms = `${b.month}-01`;
    const me = monthEnd(ms);
    const from = start > ms ? start : ms;
    const to = end < me ? end : me;
    const share = (daysBetween(from, to) + 1) / daysInMonth(ms);
    for (const k of Object.keys(t)) t[k] += (Number(b[k]) || 0) * share;
  }
  const opex = OPEX.reduce((s, k) => s + t[k], 0);
  return { ...t, opex, grossProfit: t.revenue - t.cogs, ebitda: t.revenue - t.cogs - opex, newCustomers: t.new_customers };
}

// Full KPI set for a reporting period, with the previous period, same period last year,
// budget and the % changes between them.
export function periodSummary(p, fyStart = company()?.fy_start_month || 1) {
  const end = dataAsOf(p.end) && dataAsOf(p.end) >= p.start ? dataAsOf(p.end) : p.end;
  const current = rangeKpis(p.start, end);
  if (!current) return { period: p, current: null };
  current.complete = current.dataTo >= p.end;
  const prevP = previousPeriod(p, fyStart);
  // Compare like with like: a period in progress against the same number of days before.
  const elapsed = daysBetween(p.start, current.dataTo);
  const prev = rangeKpis(prevP.start, current.complete ? prevP.end : minDate(addDays(prevP.start, elapsed), prevP.end));
  const yaP = yearAgoPeriod(p, fyStart);
  const yearAgo = rangeKpis(yaP.start, current.complete ? yaP.end : minDate(addDays(yaP.start, elapsed), yaP.end));
  const budget = budgetFor(p.start, current.dataTo);
  const change = {};
  const changeYoY = {};
  for (const k of Object.keys(METRICS)) {
    change[k] = pctChange(current[k], prev?.[k]);
    changeYoY[k] = pctChange(current[k], yearAgo?.[k]);
  }
  const vsBudget = budget
    ? Object.fromEntries(['revenue', 'grossProfit', 'opex', 'ebitda', 'newCustomers'].map((k) => [k, { plan: budget[k], variance: current[k] - budget[k], pct: pctChange(current[k], budget[k]) }]))
    : null;
  current.ruleOf40 = ruleOf40(current, yearAgo);
  return { period: p, previousPeriod: prevP, yearAgoPeriod: yaP, current, previous: prev, yearAgo, budget, vsBudget, change, changeYoY };
}

const minDate = (a, b) => (a < b ? a : b);

// Time series of metrics at day / week / month / quarter granularity.
export function series(granularity, start, end, fyStart = company()?.fy_start_month || 1) {
  const rows = rowsBetween(start, end);
  const keyOf = (d) => (granularity === 'day' ? d : granularity === 'month' ? monthKey(d) : periodFor(granularity === 'week' ? 'weekly' : 'quarterly', d, fyStart).key);
  const opening = openingRow(start);
  return bucket(rows, keyOf).map((b) => {
    const t = aggregate(b.rows, b.opening || opening);
    // Rates (burn, ARPA, churn) are scaled by the days actually covered, so a month in
    // progress is comparable with full months.
    const k = kpis(t, b.rows.length);
    const label = granularity === 'month' ? monthLabel(b.key) : granularity === 'quarter' ? periodFor('quarterly', b.rows[0].date, fyStart).label : b.key;
    return { ...k, key: b.key, label, from: b.rows[0].date, to: b.rows[b.rows.length - 1].date, days: b.rows.length };
  });
}

// Complete calendar months of a metric up to the last full month with data.
export function monthlyHistory(metric = 'revenue', months = 36) {
  const last = latestDate();
  if (!last) return [];
  const lastFull = monthEnd(last) === last ? last : addDays(monthStart(last), -1);
  const start = monthStart(addMonths(lastFull, -(months - 1)));
  const s = series('month', start, lastFull).filter((m) => m.days === daysInMonth(m.from));
  return s.map((m) => ({ key: m.key, label: m.label, value: m[metric] }));
}

// Statistical forecast of a monthly metric.
export function forecastMetric(metric = 'revenue', horizon = 12, method = 'auto') {
  const hist = monthlyHistory(metric, 48).filter((h) => h.value != null);
  const f = forecastSeries(hist.map((h) => h.value), horizon, { method, nonNegative: !['ebitda'].includes(metric) });
  const lastKey = hist[hist.length - 1].key;
  const points = f.points.map((pt, i) => {
    const key = monthKey(addMonths(`${lastKey}-01`, i + 1));
    return { key, label: monthLabel(key), ...pt };
  });
  const yearTotal = points.slice(0, 12).reduce((s, x) => s + x.value, 0);
  return { metric, label: METRICS[metric]?.label || metric, history: hist, ...f, points, nextTwelveMonths: yearTotal };
}

// Plain-language alerts for the dashboard and the daily brief.
export function alerts(asOf = today()) {
  const out = [];
  const d = dataAsOf(asOf);
  if (!d) return [{ level: 'warning', area: 'Data', text: 'No business data yet. Add daily figures or import a CSV in Financials.' }];
  const staleDays = daysBetween(d, asOf);
  if (staleDays > 3) out.push({ level: 'warning', area: 'Data', text: `Figures were last updated ${staleDays} days ago (${d}).` });
  const m = periodSummary(periodFor('monthly', d));
  const c = m.current;
  if (c.runwayMonths != null && c.runwayMonths < 12) out.push({ level: 'critical', area: 'Cash', text: `Runway is ${c.runwayMonths} months at the current burn. Start fundraising or cut burn now (raises take 6-9 months).` });
  else if (c.runwayMonths != null && c.runwayMonths < 18) out.push({ level: 'serious', area: 'Cash', text: `Runway is ${c.runwayMonths} months. Plan the next raise or path to profitability this quarter.` });
  if (m.vsBudget?.revenue?.pct != null && m.vsBudget.revenue.pct < -5) out.push({ level: 'serious', area: 'Revenue', text: `Month-to-date revenue is ${Math.abs(m.vsBudget.revenue.pct).toFixed(1)}% below plan.` });
  if (m.change.churnRateMonthly != null && c.churnRateMonthly > 2.5) out.push({ level: 'warning', area: 'Customers', text: `Monthly churn is ${c.churnRateMonthly}% (healthy B2B is under 2%).` });
  if (c.ltvToCac != null && c.ltvToCac < 3) out.push({ level: 'warning', area: 'Unit economics', text: `LTV:CAC is ${c.ltvToCac}x, below the 3x benchmark.` });
  if (c.grossMargin != null && m.change.grossMargin != null && m.change.grossMargin < -5) out.push({ level: 'warning', area: 'Margin', text: `Gross margin fell to ${c.grossMargin}% from last month.` });
  const overdue = get("SELECT COUNT(*) AS n FROM tasks WHERE status != 'Done' AND due_date < ?", asOf).n;
  if (overdue) out.push({ level: 'warning', area: 'Tasks', text: `${overdue} task${overdue > 1 ? 's are' : ' is'} overdue.` });
  const offTrack = all("SELECT title FROM initiatives WHERE status IN ('At risk','Off track')");
  if (offTrack.length) out.push({ level: 'serious', area: 'Initiatives', text: `${offTrack.length} initiative${offTrack.length > 1 ? 's' : ''} at risk or off track: ${offTrack.slice(0, 3).map((i) => i.title).join('; ')}.` });
  const bigRisks = get("SELECT COUNT(*) AS n FROM risks WHERE status != 'Closed' AND likelihood * impact >= 15").n;
  if (bigRisks) out.push({ level: 'serious', area: 'Risk', text: `${bigRisks} high-severity risk${bigRisks > 1 ? 's' : ''} open in the risk register.` });
  const slipping = all("SELECT name, close_date FROM deals WHERE stage NOT IN ('Won','Lost') AND close_date < ?", asOf);
  if (slipping.length) out.push({ level: 'warning', area: 'Pipeline', text: `${slipping.length} open deal${slipping.length > 1 ? 's have' : ' has'} passed the expected close date.` });
  const order = { critical: 0, serious: 1, warning: 2, good: 3 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

// Pipeline totals by stage and the probability-weighted forecast.
export const STAGES = ['Lead', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'];
const DEFAULT_PROB = { Lead: 10, Qualified: 25, Proposal: 50, Negotiation: 75, Won: 100, Lost: 0 };
export function pipeline() {
  const deals = all('SELECT * FROM deals');
  const byStage = STAGES.map((s) => {
    const ds = deals.filter((d) => d.stage === s);
    return { stage: s, count: ds.length, value: ds.reduce((x, d) => x + d.value, 0) };
  });
  const open = deals.filter((d) => !['Won', 'Lost'].includes(d.stage));
  const weighted = open.reduce((x, d) => x + d.value * ((d.probability ?? DEFAULT_PROB[d.stage]) / 100), 0);
  const won = deals.filter((d) => d.stage === 'Won').length;
  const lost = deals.filter((d) => d.stage === 'Lost').length;
  return {
    byStage,
    openValue: open.reduce((x, d) => x + d.value, 0),
    openCount: open.length,
    weighted,
    winRate: won + lost ? Math.round((won / (won + lost)) * 1000) / 10 : null,
  };
}
export const defaultProbability = (stage) => DEFAULT_PROB[stage] ?? 10;

// OKR progress: each key result's % of the way from start to target, averaged per objective.
export function objectivesWithProgress() {
  const objs = all('SELECT * FROM objectives ORDER BY id');
  const krs = all('SELECT * FROM key_results ORDER BY id');
  return objs.map((o) => {
    const mine = krs
      .filter((k) => k.objective_id === o.id)
      .map((k) => {
        const span = k.target - k.start_value;
        const progress = span === 0 ? 100 : Math.max(0, Math.min(100, ((k.current - k.start_value) / span) * 100));
        return { ...k, progress: Math.round(progress) };
      });
    const progress = mine.length ? Math.round(mine.reduce((s, k) => s + k.progress, 0) / mine.length) : 0;
    return { ...o, keyResults: mine, progress };
  });
}

// Custom KPIs with their latest value and trend.
export function customKpis() {
  return all('SELECT * FROM kpis ORDER BY category, name').map((k) => {
    const values = all('SELECT date, value FROM kpi_values WHERE kpi_id = ? ORDER BY date', k.id);
    const latest = values[values.length - 1] || null;
    const prev = values[values.length - 2] || null;
    const onTarget = latest && k.target != null ? (k.direction === 'down' ? latest.value <= k.target : latest.value >= k.target) : null;
    return { ...k, values: values.slice(-26), latest, change: latest && prev ? latest.value - prev.value : null, onTarget };
  });
}

export const isWeekend = (s) => [0, 6].includes(parse(s).getUTCDay());
