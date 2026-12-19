// Business reports for any day, week, month, quarter or year: the data, an executive
// narrative (rule-based, or written by Claude when AI is on), and PDF / CSV downloads.
import { all, get, run, company } from '../db.js';
import { periodFromKey, periodFor, recentPeriods, addDays, addMonths, monthStart, today, monthKey, PERIOD_TYPES } from '../lib/dates.js';
import { METRICS } from '../lib/metrics.js';
import { makeFormat, signed } from '../lib/format.js';
import { PdfDoc, COLORS } from '../lib/pdf.js';
import { periodSummary, series, alerts, pipeline, objectivesWithProgress, customKpis, forecastMetric, dataAsOf, rangeKpis } from './business.js';

const TYPE_LABEL = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Annual' };
export const reportTypeLabel = (t) => TYPE_LABEL[t] || t;

// Headline KPIs shown in every report, in order.
const HEADLINE = ['revenue', 'grossMargin', 'ebitda', 'cash', 'netBurnMonthly', 'runwayMonths', 'customers', 'newCustomers', 'churnRateMonthly', 'arpaMonthly', 'cac', 'ltvToCac'];

const PNL = [
  ['revenue', 'Revenue'], ['cogs', 'Cost of revenue'], ['grossProfit', 'Gross profit'], ['payroll', 'Payroll'],
  ['marketing', 'Sales & marketing'], ['technology', 'Technology & R&D'], ['operations', 'Operations & admin'],
  ['opex', 'Total operating expenses'], ['ebitda', 'EBITDA'],
];

// Whether a change is good news for a metric (null when neutral or unknown).
export function isGood(metric, change) {
  const dir = METRICS[metric]?.good;
  if (change == null || !dir || dir === 'flat' || Math.abs(change) < 0.05) return null;
  return dir === 'up' ? change > 0 : change < 0;
}

// The trend chart for each report type: granularity and window.
function trendFor(p) {
  if (p.type === 'daily') return { granularity: 'day', start: addDays(p.end, -27), end: p.end, title: 'Revenue, last 28 days' };
  if (p.type === 'weekly') return { granularity: 'week', start: addDays(p.start, -7 * 11), end: p.end, title: 'Revenue, last 12 weeks' };
  if (p.type === 'monthly') return { granularity: 'month', start: monthStart(addMonths(p.start, -12)), end: p.end, title: 'Revenue, last 13 months' };
  if (p.type === 'quarterly') return { granularity: 'quarter', start: addMonths(p.start, -21), end: p.end, title: 'Revenue, last 8 quarters' };
  return { granularity: 'month', start: p.start, end: p.end, title: 'Revenue by month' };
}

export function buildReport(type, key) {
  const c = company();
  const fy = c?.fy_start_month || 1;
  const p = key ? periodFromKey(type, key, fy) : periodFor(type, dataAsOf() || today(), fy);
  const sum = periodSummary(p, fy);
  const f = makeFormat(c);
  const report = {
    type, key: p.key, typeLabel: TYPE_LABEL[type], company: c?.name || 'Company',
    title: `${TYPE_LABEL[type]} business report`, period: p, generatedAt: new Date().toISOString(),
    hasData: Boolean(sum.current),
  };
  if (!sum.current) return report;
  const cur = sum.current;
  report.complete = cur.complete;
  report.dataTo = cur.dataTo;
  report.comparison = { previous: sum.previousPeriod.label, yearAgo: sum.yearAgoPeriod.label };
  report.kpis = HEADLINE.map((k) => ({
    key: k, label: METRICS[k].label, format: METRICS[k].format, value: cur[k], previous: sum.previous?.[k] ?? null,
    change: sum.change[k], yoy: sum.changeYoY[k], good: isGood(k, sum.change[k]),
  }));
  report.ruleOf40 = cur.ruleOf40;
  report.pnl = PNL.map(([k, label]) => ({
    key: k, label, current: cur[k], previous: sum.previous?.[k] ?? null, change: sum.change[k], yearAgo: sum.yearAgo?.[k] ?? null,
    plan: sum.budget ? sum.budget[k] ?? null : null,
    variance: sum.budget && sum.budget[k] != null ? cur[k] - sum.budget[k] : null,
  }));
  const t = trendFor(p);
  report.trend = { title: t.title, points: series(t.granularity, t.start, t.end, fy).map((s) => ({ label: s.label, revenue: s.revenue, ebitda: s.ebitda, grossProfit: s.grossProfit })) };
  report.vsBudget = sum.vsBudget;
  report.pipeline = pipeline();
  report.okrs = objectivesWithProgress().map((o) => ({ title: o.title, owner: o.owner, status: o.status, progress: o.progress, keyResults: o.keyResults.map((k) => ({ title: k.title, current: k.current, target: k.target, progress: k.progress })) }));
  report.initiatives = all("SELECT title, owner, status, progress, due_date FROM initiatives WHERE status != 'Done' ORDER BY CASE status WHEN 'Off track' THEN 0 WHEN 'At risk' THEN 1 ELSE 2 END, due_date");
  report.risks = all("SELECT title, category, likelihood, impact, likelihood * impact AS score, owner, status, mitigation FROM risks WHERE status != 'Closed' ORDER BY score DESC LIMIT 6");
  report.decisions = all('SELECT date, title, decision, owner FROM decisions WHERE date BETWEEN ? AND ? ORDER BY date', p.start, p.end);
  report.tasksDone = all("SELECT title, owner, completed_at FROM tasks WHERE status = 'Done' AND completed_at BETWEEN ? AND ? ORDER BY completed_at", p.start, p.end);
  report.tasksOpen = all("SELECT title, owner, due_date, priority FROM tasks WHERE status != 'Done' ORDER BY due_date LIMIT 10");
  report.customKpis = customKpis().map((k) => ({ name: k.name, unit: k.unit, target: k.target, latest: k.latest?.value ?? null, onTarget: k.onTarget, direction: k.direction }));
  if (['monthly', 'quarterly', 'yearly'].includes(type)) {
    try {
      const fc = forecastMetric('revenue', 6);
      report.forecast = { method: fc.methodLabel, mape: fc.mape, points: fc.points.map((x) => ({ label: x.label, value: x.value, low: x.low, high: x.high })) };
    } catch {
      report.forecast = null;
    }
  }
  if (type === 'daily') {
    const avg = rangeKpis(addDays(p.start, -28), addDays(p.start, -1));
    report.dailyAverage = avg ? { revenue: avg.revenue / 28, newCustomers: avg.newCustomers / 28, leads: avg.leads / 28 } : null;
  }
  report.highlights = highlights(report, sum, f);
  report.alerts = alerts(addDays(p.end, 1) > today() ? today() : addDays(p.end, 1));
  report.narrative = ruleNarrative(report, sum, f);
  return report;
}

// Short factual highlights, most important first.
function highlights(r, sum, f) {
  const c = sum.current;
  const out = [];
  const cmp = r.complete ? sum.previousPeriod.label : `the same days of ${sum.previousPeriod.label}`;
  if (sum.change.revenue != null) out.push(`Revenue was ${f.money(c.revenue)}, ${signed(sum.change.revenue)} vs ${cmp}${sum.changeYoY.revenue != null ? ` and ${signed(sum.changeYoY.revenue)} year on year` : ''}.`);
  if (r.type === 'daily' && r.dailyAverage) {
    const d = ((c.revenue - r.dailyAverage.revenue) / r.dailyAverage.revenue) * 100;
    out.push(`Today's revenue was ${signed(d)} against the 28-day daily average of ${f.money(r.dailyAverage.revenue)}.`);
  }
  if (sum.vsBudget?.revenue?.pct != null) out.push(`Revenue is ${Math.abs(sum.vsBudget.revenue.pct).toFixed(1)}% ${sum.vsBudget.revenue.pct >= 0 ? 'above' : 'below'} plan (${f.money(sum.vsBudget.revenue.plan)}); EBITDA is ${f.money(c.ebitda)} vs plan ${f.money(sum.vsBudget.ebitda.plan)}.`);
  if (c.grossMargin != null) out.push(`Gross margin ${f.pct(c.grossMargin)}${sum.previous?.grossMargin != null ? ` (${(c.grossMargin - sum.previous.grossMargin >= 0 ? '+' : '') + (c.grossMargin - sum.previous.grossMargin).toFixed(1)} pts)` : ''}; EBITDA margin ${f.pct(c.ebitdaMargin)}.`);
  if (c.cash != null) out.push(`Cash ${f.money(c.cash)}; net burn ${f.money(c.netBurnMonthly)} a month; runway ${f.months(c.runwayMonths)}.`);
  if (c.customers != null) out.push(`${c.newCustomers} new and ${c.churnedCustomers} lost customers (net ${c.newCustomers - c.churnedCustomers >= 0 ? '+' : ''}${c.newCustomers - c.churnedCustomers}); ${f.int(c.customers)} in total.`);
  if (c.ltvToCac != null && r.type !== 'daily') out.push(`Unit economics: CAC ${f.money(c.cac)}, LTV:CAC ${f.ratio(c.ltvToCac)}, CAC payback ${f.months(c.cacPaybackMonths)}.`);
  if (c.ruleOf40 != null && ['quarterly', 'yearly', 'monthly'].includes(r.type)) out.push(`Rule of 40 score: ${c.ruleOf40.toFixed(0)} (growth + EBITDA margin; 40+ is excellent).`);
  if (r.pipeline?.openCount) out.push(`Open pipeline ${f.money(r.pipeline.openValue)} across ${r.pipeline.openCount} deals; weighted forecast ${f.money(r.pipeline.weighted)}.`);
  const behind = r.okrs.filter((o) => o.progress < 50);
  if (r.okrs.length) out.push(`OKRs: average progress ${Math.round(r.okrs.reduce((s, o) => s + o.progress, 0) / r.okrs.length)}%${behind.length ? `; behind: ${behind.map((o) => o.title).join('; ')}` : ''}.`);
  return out;
}

// Executive summary written from the numbers (used when AI is off, and as AI's input).
function ruleNarrative(r, sum, f) {
  const c = sum.current;
  const parts = [];
  const tone = sum.change.revenue == null ? '' : sum.change.revenue > 3 ? 'grew' : sum.change.revenue < -3 ? 'declined' : 'held steady';
  parts.push(`${r.period.label}${r.complete ? '' : ` (to ${r.dataTo})`}: revenue ${tone ? `${tone} to` : 'was'} ${f.money(c.revenue)}${sum.change.revenue != null ? ` (${signed(sum.change.revenue)} vs ${sum.previousPeriod.label})` : ''}${sum.vsBudget?.revenue?.pct != null ? `, ${sum.vsBudget.revenue.pct >= 0 ? 'ahead of' : 'behind'} plan by ${Math.abs(sum.vsBudget.revenue.pct).toFixed(1)}%` : ''}. Gross margin was ${f.pct(c.grossMargin)} and EBITDA ${f.money(c.ebitda)} (${f.pct(c.ebitdaMargin)} margin).`);
  if (c.cash != null) parts.push(`Cash stands at ${f.money(c.cash)} with net burn of ${f.money(c.netBurnMonthly)} a month, giving ${f.months(c.runwayMonths)} of runway.${c.runwayMonths != null && c.runwayMonths < 18 ? ' Runway below 18 months means the next financing or a path to break-even must be decided this quarter.' : ''}`);
  if (c.customers != null) parts.push(`The business added ${c.newCustomers} customers and lost ${c.churnedCustomers} (monthly churn ${f.pct(c.churnRateMonthly)}). LTV:CAC is ${f.ratio(c.ltvToCac)}${c.ltvToCac != null ? (c.ltvToCac >= 3 ? ', healthy against the 3x benchmark' : ', below the 3x benchmark') : ''}.`);
  const atRisk = r.initiatives.filter((i) => ['At risk', 'Off track'].includes(i.status));
  if (atRisk.length) parts.push(`Watch: ${atRisk.map((i) => `${i.title} (${i.status.toLowerCase()})`).join('; ')}.`);
  const actions = recommendedActions(r, sum);
  if (actions.length) parts.push(`Recommended focus: ${actions.join(' ')}`);
  return parts.join('\n\n');
}

function recommendedActions(r, sum) {
  const c = sum.current;
  const out = [];
  if (c.runwayMonths != null && c.runwayMonths < 18) out.push('Lock the financing plan (raise timing, bridge options and a break-even plan) with the board.');
  if (sum.vsBudget?.revenue?.pct != null && sum.vsBudget.revenue.pct < -3) out.push('Review the revenue gap to plan by segment and pull forward late-stage deals.');
  if (c.churnRateMonthly != null && c.churnRateMonthly > 2) out.push('Run churn interviews and a save programme for at-risk accounts.');
  if (r.initiatives.some((i) => i.status === 'Off track')) out.push('Reset off-track initiatives: new date, owner and scope, or stop them.');
  if (c.ltvToCac != null && c.ltvToCac < 3) out.push('Tighten acquisition spend toward channels with the best payback.');
  return out;
}

// Most recent periods of a type that have data, for the period picker.
export function availablePeriods(type, count = 24) {
  const c = company();
  const last = dataAsOf();
  if (!last) return [];
  const first = get('SELECT MIN(date) AS d FROM daily').d;
  return recentPeriods(type, last, count, c?.fy_start_month || 1)
    .filter((p) => p.end >= first)
    .map((p) => ({ key: p.key, label: p.label, start: p.start, end: p.end, complete: p.end <= last }));
}

// Narrative saved in the archive for a period (AI-written if it was generated with AI).
export function savedNarrative(type, key) {
  return get('SELECT narrative, narrative_source, generated_at FROM report_archive WHERE type = ? AND key = ?', type, key) || null;
}

export function saveNarrative(type, key, title, narrative, source) {
  run(
    `INSERT INTO report_archive (type, key, title, narrative, narrative_source, generated_at) VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT (type, key) DO UPDATE SET narrative = excluded.narrative, narrative_source = excluded.narrative_source, generated_at = excluded.generated_at`,
    type, key, title, narrative, source,
  );
}

// Files the latest complete report of each type into the archive (run at start-up and hourly).
export function archiveLatest() {
  const c = company();
  const last = dataAsOf();
  if (!last) return 0;
  let added = 0;
  for (const type of PERIOD_TYPES) {
    const p = periodFor(type, last, c?.fy_start_month || 1);
    const done = p.end <= last ? p : periodFor(type, addDays(p.start, -1), c?.fy_start_month || 1);
    if (get('SELECT 1 FROM report_archive WHERE type = ? AND key = ?', type, done.key)) continue;
    const r = buildReport(type, done.key);
    if (!r.hasData) continue;
    saveNarrative(type, done.key, `${r.title}: ${done.label}`, r.narrative, 'rules');
    added++;
  }
  return added;
}

export const archiveList = () => all('SELECT id, type, key, title, narrative_source, generated_at FROM report_archive ORDER BY generated_at DESC, id DESC LIMIT 100');

// ---------- PDF ----------

export function reportPdf(r, narrative) {
  const c = company();
  const f = makeFormat(c);
  const doc = new PdfDoc({ title: `${r.company} - ${r.title}`, subtitle: r.period.label, footer: `${r.company} · Confidential · Generated by Meridian on ${new Date().toISOString().slice(0, 10)}` });
  doc.cover({ kicker: r.company.toUpperCase(), title: `${r.typeLabel} business report`, subtitle: `${r.period.label}${r.complete === false ? ` · data to ${r.dataTo}` : ''}`, meta: `Compared with ${r.comparison?.previous || 'previous period'}` });
  if (!r.hasData) {
    doc.paragraph('There is no business data for this period yet.');
    return doc.toBytes();
  }
  doc.heading('Executive summary');
  doc.paragraph(narrative || r.narrative, { size: 10 });
  doc.heading('Key metrics');
  doc.kpiTiles(r.kpis.map((k) => ({ label: k.label, value: f.metric(k.value, k.format), delta: k.change != null ? `${signed(k.change)} vs prev.${k.yoy != null ? `  ·  ${signed(k.yoy)} YoY` : ''}` : '', good: k.good })));
  doc.heading('Highlights');
  doc.bullets(r.highlights);
  doc.heading(r.trend.title);
  doc.barChart({ labels: r.trend.points.map((p) => shortLabel(p.label)), series: [{ name: 'Revenue', color: COLORS.series1, values: r.trend.points.map((p) => p.revenue) }], format: (v) => f.money(v, { decimals: 1 }) });
  doc.heading('Profit and loss');
  const hasPlan = r.pnl.some((x) => x.plan != null);
  doc.table(
    [{ label: 'Line', width: 2.2 }, { label: 'This period', align: 'right' }, { label: 'Previous', align: 'right' }, { label: 'Change', align: 'right', width: 0.8 }, ...(hasPlan ? [{ label: 'Plan', align: 'right' }, { label: 'vs plan', align: 'right' }] : [])],
    r.pnl.map((x) => [x.label, f.money(x.current), f.money(x.previous), signed(x.change), ...(hasPlan ? [f.money(x.plan), x.variance == null ? '—' : f.money(x.variance)] : [])]),
    { emphasis: [2, 8] },
  );
  if (r.forecast) {
    doc.heading('Revenue outlook (next 6 months)');
    doc.paragraph(`${r.forecast.method}; back-tested error ${r.forecast.mape}% (MAPE). Range is an 80% interval.`, { size: 8.5, color: COLORS.muted });
    doc.table([{ label: 'Month', width: 1.4 }, { label: 'Forecast', align: 'right' }, { label: 'Low', align: 'right' }, { label: 'High', align: 'right' }], r.forecast.points.map((p) => [p.label, f.money(p.value), f.money(p.low), f.money(p.high)]));
  }
  if (r.okrs.length) {
    doc.heading('Objectives and key results');
    const rows = [];
    const emphasis = [];
    for (const o of r.okrs) {
      emphasis.push(rows.length); // objective rows in bold, key results under them
      rows.push([o.title, o.owner || '', `${o.progress}%`]);
      for (const k of o.keyResults) rows.push([`   ${k.title}: ${k.current} of ${k.target}`, '', `${k.progress}%`]);
    }
    doc.table([{ label: 'Objective / key result', width: 3.4 }, { label: 'Owner', width: 1.3 }, { label: 'Progress', align: 'right', width: 0.8 }], rows, { emphasis });
  }
  if (r.initiatives.length) {
    doc.heading('Strategic initiatives');
    doc.table([{ label: 'Initiative', width: 3 }, { label: 'Owner', width: 1.3 }, { label: 'Status', width: 1 }, { label: 'Progress', align: 'right', width: 0.8 }, { label: 'Due', width: 1 }], r.initiatives.map((i) => [i.title, i.owner || '', i.status, `${i.progress}%`, i.due_date || '']));
  }
  doc.heading('Sales pipeline');
  doc.table([{ label: 'Stage', width: 1.5 }, { label: 'Deals', align: 'right' }, { label: 'Value', align: 'right' }], r.pipeline.byStage.map((s) => [s.stage, String(s.count), f.money(s.value)]));
  doc.paragraph(`Weighted forecast of open deals: ${f.money(r.pipeline.weighted)}${r.pipeline.winRate != null ? ` · win rate ${r.pipeline.winRate}%` : ''}.`, { size: 9, color: COLORS.muted });
  if (r.risks.length) {
    doc.heading('Top risks');
    doc.table([{ label: 'Risk', width: 2.4 }, { label: 'Score', align: 'right', width: 0.6 }, { label: 'Owner', width: 1.2 }, { label: 'Mitigation', width: 3 }], r.risks.map((x) => [x.title, `${x.score}/25`, x.owner || '', x.mitigation || '']));
  }
  if (r.customKpis.length) {
    doc.heading('Other KPIs');
    doc.table([{ label: 'KPI', width: 2.4 }, { label: 'Latest', align: 'right' }, { label: 'Target', align: 'right' }, { label: 'Status', width: 1 }], r.customKpis.map((k) => [k.name, k.latest == null ? '—' : fmtUnit(k.latest, k.unit), k.target == null ? '—' : fmtUnit(k.target, k.unit), k.onTarget == null ? '' : k.onTarget ? 'On target' : 'Below target']));
  }
  if (r.decisions.length) {
    doc.heading('Decisions made');
    doc.table([{ label: 'Date', width: 0.9 }, { label: 'Decision', width: 4 }, { label: 'Owner', width: 1.2 }], r.decisions.map((d) => [d.date, `${d.title}. ${d.decision || ''}`, d.owner || '']));
  }
  if (r.alerts.length) {
    doc.heading('Watch list');
    doc.bullets(r.alerts.map((a) => `${a.area}: ${a.text}`));
  }
  return doc.toBytes();
}

const shortLabel = (l) => (/^\d{4}-\d{2}-\d{2}$/.test(l) ? l.slice(8) : l.replace(/ (\d{4})$/, (m, y) => ` ${y.slice(2)}`));
const fmtUnit = (v, unit) => (unit === 'percent' ? `${v}%` : String(v));

// ---------- CSV ----------

const csvCell = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

export function reportCsv(r) {
  const rows = [[`${r.company} - ${r.title}`], ['Period', r.period.label, r.period.start, r.period.end], []];
  if (!r.hasData) return toCsv(rows);
  rows.push(['KEY METRICS'], ['Metric', 'This period', 'Previous', 'Change %', 'YoY %']);
  for (const k of r.kpis) rows.push([k.label, round(k.value), round(k.previous), k.change, k.yoy]);
  rows.push([], ['PROFIT AND LOSS'], ['Line', 'This period', 'Previous', 'Change %', 'Plan', 'Variance']);
  for (const x of r.pnl) rows.push([x.label, round(x.current), round(x.previous), x.change, round(x.plan), round(x.variance)]);
  rows.push([], ['TREND'], ['Period', 'Revenue', 'Gross profit', 'EBITDA']);
  for (const p of r.trend.points) rows.push([p.label, round(p.revenue), round(p.grossProfit), round(p.ebitda)]);
  rows.push([], ['HIGHLIGHTS'], ...r.highlights.map((h) => [h]));
  rows.push([], ['OKRS'], ['Objective', 'Owner', 'Progress %']);
  for (const o of r.okrs) rows.push([o.title, o.owner, o.progress]);
  rows.push([], ['INITIATIVES'], ['Initiative', 'Owner', 'Status', 'Progress %', 'Due']);
  for (const i of r.initiatives) rows.push([i.title, i.owner, i.status, i.progress, i.due_date]);
  rows.push([], ['RISKS'], ['Risk', 'Category', 'Likelihood', 'Impact', 'Score', 'Owner', 'Mitigation']);
  for (const x of r.risks) rows.push([x.title, x.category, x.likelihood, x.impact, x.score, x.owner, x.mitigation]);
  return toCsv(rows);
}

const round = (v) => (v == null ? '' : Math.round(v * 100) / 100);

export const monthOf = monthKey;
