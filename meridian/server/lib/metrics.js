// Business metrics from daily rows: period totals, P&L, unit economics, cash and runway.
// Pure functions over arrays of daily rows, so they are easy to test.
import { daysBetween, addDays } from './dates.js';

export const FLOWS = ['revenue', 'cogs', 'payroll', 'marketing', 'technology', 'operations', 'leads', 'new_customers', 'churned_customers', 'financing'];
export const OPEX = ['payroll', 'marketing', 'technology', 'operations'];

const r2 = (n) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 100) / 100);
const div = (a, b) => (b ? a / b : null);

// Sums flows and takes closing balances over rows (sorted by date) for [start, end].
// `opening` is the last row before the period (for opening cash and customers).
export function aggregate(rows, opening = null) {
  const t = Object.fromEntries(FLOWS.map((k) => [k, 0]));
  let closing = null;
  for (const r of rows) {
    for (const k of FLOWS) t[k] += Number(r[k]) || 0;
    if (r.cash != null || r.customers != null || r.headcount != null) closing = { ...closing, ...stripNull(r) };
  }
  t.days = rows.length;
  t.cash = closing?.cash ?? null;
  t.customers = closing?.customers ?? null;
  t.headcount = closing?.headcount ?? null;
  t.opening_cash = opening?.cash ?? null;
  t.opening_customers = opening?.customers ?? (rows[0] ? rows[0].customers - rows[0].new_customers + rows[0].churned_customers : null);
  return t;
}

function stripNull(r) {
  const o = {};
  for (const k of ['cash', 'customers', 'headcount']) if (r[k] != null) o[k] = r[k];
  return o;
}

// P&L and KPIs for one aggregated period. `days` is the period's calendar length
// (used to put monthly rates such as burn and churn on a 30-day basis).
export function kpis(t, days = t.days || 30) {
  const opex = OPEX.reduce((s, k) => s + t[k], 0);
  const grossProfit = t.revenue - t.cogs;
  const ebitda = grossProfit - opex;
  const monthFactor = 30.4375 / Math.max(days, 1);
  // Operating cash change: the change in cash less money raised in the period.
  const cashChange = t.cash != null && t.opening_cash != null ? t.cash - t.opening_cash - (t.financing || 0) : null;
  const monthlyNetBurn = cashChange != null ? -cashChange * monthFactor : -ebitda * monthFactor;
  const churnRate = div(t.churned_customers, t.opening_customers);
  const monthlyChurn = churnRate != null ? churnRate * monthFactor : null;
  const avgCustomers = t.customers != null && t.opening_customers != null ? (t.customers + t.opening_customers) / 2 : t.customers;
  const arpaMonthly = div(t.revenue * monthFactor, avgCustomers);
  const gm = div(grossProfit, t.revenue);
  const cac = div(t.marketing, t.new_customers);
  const ltv = arpaMonthly != null && gm != null && monthlyChurn ? (arpaMonthly * gm) / monthlyChurn : null;
  return {
    revenue: r2(t.revenue),
    cogs: r2(t.cogs),
    grossProfit: r2(grossProfit),
    grossMargin: r2(gm != null ? gm * 100 : null),
    payroll: r2(t.payroll),
    marketing: r2(t.marketing),
    technology: r2(t.technology),
    operations: r2(t.operations),
    opex: r2(opex),
    ebitda: r2(ebitda),
    ebitdaMargin: r2(div(ebitda, t.revenue) != null ? (ebitda / t.revenue) * 100 : null),
    cash: r2(t.cash),
    netBurnMonthly: r2(monthlyNetBurn),
    runwayMonths: t.cash != null && monthlyNetBurn > 0 ? r2(t.cash / monthlyNetBurn) : null,
    customers: t.customers,
    newCustomers: t.new_customers,
    churnedCustomers: t.churned_customers,
    churnRateMonthly: r2(monthlyChurn != null ? monthlyChurn * 100 : null),
    leads: t.leads,
    leadConversion: r2(div(t.new_customers, t.leads) != null ? (t.new_customers / t.leads) * 100 : null),
    arpaMonthly: r2(arpaMonthly),
    cac: r2(cac),
    ltv: r2(ltv),
    ltvToCac: r2(ltv != null && cac ? ltv / cac : null),
    cacPaybackMonths: r2(cac != null && arpaMonthly && gm ? cac / (arpaMonthly * gm) : null),
    headcount: t.headcount,
    revenuePerEmployeeAnnual: r2(t.headcount ? (t.revenue * monthFactor * 12) / t.headcount : null),
    annualRunRate: r2(t.revenue * monthFactor * 12),
    days,
  };
}

// Percentage change from b to a (null when b is 0 or missing).
export const pctChange = (a, b) => (a == null || b == null || b === 0 ? null : r2(((a - b) / Math.abs(b)) * 100));

// Rule of 40: year-over-year revenue growth % plus EBITDA margin %.
export function ruleOf40(current, yearAgo) {
  const g = pctChange(current.revenue, yearAgo?.revenue);
  return g == null || current.ebitdaMargin == null ? null : r2(g + current.ebitdaMargin);
}

// Groups daily rows into buckets by a key function, returning [{ key, rows, opening }].
export function bucket(rows, keyOf) {
  const out = [];
  let cur = null;
  let prev = null;
  for (const r of rows) {
    const k = keyOf(r.date);
    if (!cur || cur.key !== k) {
      cur = { key: k, rows: [], opening: prev };
      out.push(cur);
    }
    cur.rows.push(r);
    prev = r;
  }
  return out;
}

// Calendar days in [start, end] inclusive.
export const spanDays = (start, end) => daysBetween(start, addDays(end, 1));

// Metric definitions: label, format and whether higher is better. Used by the UI,
// reports and the assistant so every surface names and judges a metric the same way.
export const METRICS = {
  revenue: { label: 'Revenue', format: 'money', good: 'up' },
  grossProfit: { label: 'Gross profit', format: 'money', good: 'up' },
  grossMargin: { label: 'Gross margin', format: 'pct', good: 'up' },
  opex: { label: 'Operating expenses', format: 'money', good: 'down' },
  ebitda: { label: 'EBITDA', format: 'money', good: 'up' },
  ebitdaMargin: { label: 'EBITDA margin', format: 'pct', good: 'up' },
  cash: { label: 'Cash balance', format: 'money', good: 'up' },
  netBurnMonthly: { label: 'Net burn / month', format: 'money', good: 'down' },
  runwayMonths: { label: 'Runway', format: 'months', good: 'up' },
  customers: { label: 'Customers', format: 'int', good: 'up' },
  newCustomers: { label: 'New customers', format: 'int', good: 'up' },
  churnRateMonthly: { label: 'Monthly churn', format: 'pct', good: 'down' },
  leads: { label: 'Leads', format: 'int', good: 'up' },
  leadConversion: { label: 'Lead conversion', format: 'pct', good: 'up' },
  arpaMonthly: { label: 'ARPA / month', format: 'money', good: 'up' },
  cac: { label: 'CAC', format: 'money', good: 'down' },
  ltv: { label: 'LTV', format: 'money', good: 'up' },
  ltvToCac: { label: 'LTV : CAC', format: 'ratio', good: 'up' },
  cacPaybackMonths: { label: 'CAC payback', format: 'months', good: 'down' },
  headcount: { label: 'Headcount', format: 'int', good: 'flat' },
  revenuePerEmployeeAnnual: { label: 'Revenue / employee (annualised)', format: 'money', good: 'up' },
  annualRunRate: { label: 'Annual run rate', format: 'money', good: 'up' },
  payroll: { label: 'Payroll', format: 'money', good: 'down' },
  marketing: { label: 'Sales & marketing', format: 'money', good: 'down' },
  technology: { label: 'Technology & R&D', format: 'money', good: 'down' },
  operations: { label: 'Operations & admin', format: 'money', good: 'down' },
  cogs: { label: 'Cost of revenue', format: 'money', good: 'down' },
};
