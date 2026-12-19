// Sign-in, company profile, dashboard, financial data (daily figures, CSV import and
// export, budget), custom KPIs, forecasts and scenarios.
import { Router } from 'express';
import { get, all, run, tx, company, logActivity } from '../db.js';
import { verifyPassword, hashPassword, passwordProblem, createSession, destroySession, sessionToken, cookieOptions, COOKIE, requireUser, requireRole, tooManyFailures, noteFailure, clearFailures } from '../auth.js';
import { today, addDays, addMonths, monthStart, monthEnd, daysInMonth, periodFor, periodFromKey } from '../lib/dates.js';
import { METRICS, FLOWS } from '../lib/metrics.js';
import { METHODS, runScenario } from '../lib/forecast.js';
import { periodSummary, series, alerts, pipeline, objectivesWithProgress, customKpis, forecastMetric, dataAsOf, firstDate } from '../services/business.js';
import { scenarioBaseline } from '../assistant/tools.js';
import { toCsv } from '../services/reports.js';
import { aiEnabled, MODEL } from '../services/ai.js';
import { DEMO_USERS, DEMO_PASSWORD } from '../seed.js';

export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const r = Router();

// ---------- Auth ----------

r.get('/auth/config', (req, res) => {
  const c = company();
  const demo = Boolean(c?.demo) && get('SELECT 1 FROM users WHERE email = ?', DEMO_USERS[0].email);
  res.json({ company: c?.name || 'Meridian', demo: demo ? { password: DEMO_PASSWORD, users: DEMO_USERS.map(({ name, email, title, role }) => ({ name, email, title, role })) } : null, ai: aiEnabled() });
});

r.post('/auth/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const key = `${email}|${req.ip}`;
  if (tooManyFailures(key)) return res.status(429).json({ error: 'Too many attempts. Try again in 10 minutes.' });
  const u = get('SELECT * FROM users WHERE email = ?', email);
  if (!u || !verifyPassword(String(req.body?.password || ''), u.password_hash)) {
    noteFailure(key);
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }
  clearFailures(key);
  const s = createSession(u.id);
  res.cookie(COOKIE, s.token, cookieOptions());
  logActivity(u.id, 'Signed in');
  res.json({ user: { id: u.id, name: u.name, email: u.email, title: u.title, role: u.role, must_change: u.must_change } });
});

r.post('/auth/logout', (req, res) => {
  destroySession(sessionToken(req));
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

r.get('/auth/me', requireUser, (req, res) => res.json({ user: req.user, company: company(), ai: aiEnabled() }));

r.post('/auth/password', requireUser, (req, res) => {
  const u = get('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!verifyPassword(String(req.body?.current || ''), u.password_hash)) return res.status(400).json({ error: 'Current password is incorrect.' });
  const problem = passwordProblem(req.body?.next);
  if (problem) return res.status(400).json({ error: problem });
  run('UPDATE users SET password_hash = ?, must_change = 0 WHERE id = ?', hashPassword(req.body.next), u.id);
  res.json({ ok: true });
});

// ---------- Company ----------

const COMPANY_FIELDS = ['name', 'industry', 'stage', 'currency', 'locale', 'fy_start_month', 'hq', 'founded', 'mission', 'vision', 'business_model', 'customers', 'priorities'];
r.get('/company', requireUser, (req, res) => res.json(company()));
r.put('/company', requireRole('owner'), (req, res) => {
  const b = req.body || {};
  const sets = COMPANY_FIELDS.filter((k) => k in b);
  if (b.fy_start_month != null && !(Number(b.fy_start_month) >= 1 && Number(b.fy_start_month) <= 12)) return res.status(400).json({ error: 'Fiscal year start must be a month from 1 to 12.' });
  if ('name' in b && !String(b.name).trim()) return res.status(400).json({ error: 'Company name is required.' });
  if (sets.length) run(`UPDATE company SET ${sets.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = 1`, ...sets.map((k) => (k === 'fy_start_month' ? Number(b[k]) : b[k] ?? null)));
  logActivity(req.user.id, 'Updated company profile');
  res.json(company());
});

// ---------- Dashboard ----------

r.get('/dashboard', requireUser, (req, res) => {
  const c = company();
  const fy = c?.fy_start_month || 1;
  const asOf = dataAsOf();
  if (!asOf) return res.json({ empty: true, alerts: alerts() });
  const month = periodSummary(periodFor('monthly', asOf, fy), fy);
  const quarter = periodSummary(periodFor('quarterly', asOf, fy), fy);
  const year = periodSummary(periodFor('yearly', asOf, fy), fy);
  const lastFull = periodSummary(periodFor('monthly', addDays(monthStart(asOf), -1), fy), fy);
  const months = series('month', monthStart(addMonths(asOf, -12)), asOf, fy);
  const days = series('day', addDays(asOf, -29), asOf, fy).map((d) => ({ label: d.key, revenue: d.revenue, newCustomers: d.newCustomers, leads: d.leads }));
  let forecast = null;
  try {
    const fc = forecastMetric('revenue', 6);
    forecast = { method: fc.methodLabel, mape: fc.mape, history: fc.history.slice(-12), points: fc.points };
  } catch {
    /* not enough history */
  }
  res.json({
    asOf, month, quarter, year, lastFull,
    months: months.map((m) => ({ key: m.key, label: m.label, revenue: m.revenue, grossProfit: m.grossProfit, ebitda: m.ebitda, cash: m.cash, customers: m.customers, opex: m.opex, partial: m.days < daysInMonth(m.from) })),
    days, forecast, alerts: alerts(), pipeline: pipeline(), okrs: objectivesWithProgress(), customKpis: customKpis(),
    initiatives: all("SELECT id, title, owner, status, progress, due_date FROM initiatives WHERE status != 'Done' ORDER BY CASE status WHEN 'Off track' THEN 0 WHEN 'At risk' THEN 1 ELSE 2 END, due_date LIMIT 6"),
    tasks: all("SELECT * FROM tasks WHERE status != 'Done' ORDER BY due_date IS NULL, due_date LIMIT 8"),
    meetings: all('SELECT * FROM meetings WHERE date >= ? ORDER BY date, time LIMIT 4', today()),
    risks: all("SELECT id, title, likelihood, impact, likelihood * impact AS score, owner FROM risks WHERE status != 'Closed' ORDER BY score DESC LIMIT 5"),
  });
});

// ---------- Financials ----------

r.get('/financials/series', requireUser, (req, res) => {
  const g = ['day', 'week', 'month', 'quarter'].includes(req.query.granularity) ? req.query.granularity : 'month';
  const end = req.query.end || dataAsOf() || today();
  const start = req.query.start || (g === 'day' ? addDays(end, -30) : g === 'week' ? addDays(end, -7 * 26) : monthStart(addMonths(end, g === 'quarter' ? -24 : -12)));
  res.json({ granularity: g, start, end, rows: series(g, start, end) });
});

r.get('/financials/summary', requireUser, (req, res) => {
  const c = company();
  const type = req.query.type || 'monthly';
  const p = req.query.key ? periodFromKey(type, req.query.key, c.fy_start_month) : periodFor(type, dataAsOf() || today(), c.fy_start_month);
  res.json(periodSummary(p, c.fy_start_month));
});

r.get('/daily', requireUser, (req, res) => {
  const end = req.query.end || dataAsOf() || today();
  const start = req.query.start || addDays(end, -30);
  res.json({ start, end, first: firstDate(), last: dataAsOf(), rows: all('SELECT * FROM daily WHERE date BETWEEN ? AND ? ORDER BY date DESC', start, end) });
});

const DAILY_COLS = [...FLOWS, 'customers', 'headcount', 'cash'];

function upsertDaily(date, v) {
  const cols = DAILY_COLS.filter((k) => v[k] !== undefined && v[k] !== '' && v[k] !== null);
  const nums = cols.map((k) => Number(String(v[k]).replace(/[,₹$€£\s]/g, '')));
  if (nums.some((x) => !Number.isFinite(x))) throw Object.assign(new Error(`Invalid number on ${date}`), { status: 400 });
  run(
    `INSERT INTO daily (date${cols.map((c) => `, ${c}`).join('')}) VALUES (?${cols.map(() => ', ?').join('')})
     ON CONFLICT (date) DO UPDATE SET ${cols.length ? cols.map((c) => `${c} = excluded.${c}`).join(', ') : 'date = date'}`,
    date, ...nums,
  );
}

r.put('/daily/:date', requireRole('executive'), (req, res) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.params.date)) return res.status(400).json({ error: 'Date must be YYYY-MM-DD.' });
  upsertDaily(req.params.date, req.body || {});
  logActivity(req.user.id, 'Updated daily figures', req.params.date);
  res.json(get('SELECT * FROM daily WHERE date = ?', req.params.date));
});

r.delete('/daily/:date', requireRole('executive'), (req, res) => {
  run('DELETE FROM daily WHERE date = ?', req.params.date);
  res.json({ ok: true });
});

// Column names accepted in imports (lower-case, spaces/underscores ignored).
const ALIASES = {
  date: 'date', day: 'date', month: 'date', period: 'date', revenue: 'revenue', sales: 'revenue', turnover: 'revenue', income: 'revenue',
  cogs: 'cogs', costofrevenue: 'cogs', costofsales: 'cogs', costofgoodssold: 'cogs', payroll: 'payroll', salaries: 'payroll', staffcosts: 'payroll',
  marketing: 'marketing', salesandmarketing: 'marketing', 'sales&marketing': 'marketing', technology: 'technology', tech: 'technology', rnd: 'technology', 'r&d': 'technology', it: 'technology',
  operations: 'operations', admin: 'operations', ganda: 'operations', 'g&a': 'operations', overheads: 'operations', leads: 'leads', newcustomers: 'new_customers', churnedcustomers: 'churned_customers',
  lostcustomers: 'churned_customers', financing: 'financing', fundsraised: 'financing', customers: 'customers', totalcustomers: 'customers', headcount: 'headcount', employees: 'headcount', cash: 'cash', cashbalance: 'cash', bankbalance: 'cash',
};

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',' || ch === '\t' || ch === ';') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

// Imports daily rows (YYYY-MM-DD) or monthly rows (YYYY-MM, spread evenly over the
// month's days; balances apply to every day of the month).
export function importFigures(text) {
  const rows = parseCsv(String(text || '').replace(/^\uFEFF/, ''));
  if (rows.length < 2) throw Object.assign(new Error('The file needs a header row and at least one data row.'), { status: 400 });
  const header = rows[0].map((h) => ALIASES[h.toLowerCase().replace(/[\s_\-()]/g, '')] || null);
  if (!header.includes('date')) throw Object.assign(new Error('One column must be the date (YYYY-MM-DD) or month (YYYY-MM).'), { status: 400 });
  let days = 0;
  let months = 0;
  tx(() => {
    for (const cells of rows.slice(1)) {
      const v = {};
      header.forEach((k, i) => {
        if (k) v[k] = (cells[i] ?? '').trim();
      });
      const d = v.date;
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        upsertDaily(d, v);
        days++;
      } else if (/^\d{4}-\d{2}$/.test(d)) {
        const first = `${d}-01`;
        const n = daysInMonth(first);
        for (let i = 0; i < n; i++) {
          const day = addDays(first, i);
          const share = {};
          for (const k of FLOWS) if (v[k] !== undefined && v[k] !== '') share[k] = Number(String(v[k]).replace(/[,₹$€£\s]/g, '')) / n;
          for (const k of ['customers', 'headcount', 'cash']) if (v[k] !== undefined && v[k] !== '') share[k] = v[k];
          for (const k of ['leads', 'new_customers', 'churned_customers']) if (share[k] != null) share[k] = distributeInt(Number(String(v[k]).replace(/,/g, '')), n, i);
          upsertDaily(day, share);
        }
        months++;
      } else if (d) {
        throw Object.assign(new Error(`Unrecognised date "${d}". Use YYYY-MM-DD or YYYY-MM.`), { status: 400 });
      }
    }
  });
  return { days, months };
}

// The i-th of n integer shares of total (shares differ by at most 1 and sum to total).
const distributeInt = (total, n, i) => Math.floor(((i + 1) * total) / n) - Math.floor((i * total) / n);

r.post('/daily/import', requireRole('executive'), (req, res) => {
  const out = importFigures(req.body?.csv);
  logActivity(req.user.id, 'Imported figures', `${out.days} days, ${out.months} months`);
  res.json(out);
});

r.get('/daily/export.csv', requireUser, (req, res) => {
  const rows = all('SELECT * FROM daily ORDER BY date');
  const cols = ['date', ...DAILY_COLS];
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="meridian-daily-figures.csv"');
  res.send(toCsv([cols, ...rows.map((r) => cols.map((c) => r[c]))]));
});

r.get('/daily/template.csv', requireUser, (req, res) => {
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="meridian-import-template.csv"');
  res.send(toCsv([
    ['date', 'revenue', 'cogs', 'payroll', 'marketing', 'technology', 'operations', 'leads', 'new_customers', 'churned_customers', 'financing', 'customers', 'headcount', 'cash'],
    ['2026-11', 35000000, 9300000, 8600000, 6900000, 1600000, 2900000, 560, 19, 10, 0, 514, 117, 56000000],
    ['2026-12-01', 1200000, 310000, 290000, 230000, 50000, 95000, 20, 1, 0, 0, 515, 117, 55800000],
  ]));
});

r.get('/budget', requireUser, (req, res) => res.json(all('SELECT * FROM budget ORDER BY month')));
r.put('/budget/:month', requireRole('executive'), (req, res) => {
  if (!/^\d{4}-\d{2}$/.test(req.params.month)) return res.status(400).json({ error: 'Month must be YYYY-MM.' });
  const cols = ['revenue', 'cogs', 'payroll', 'marketing', 'technology', 'operations', 'new_customers'];
  const v = cols.map((k) => (req.body?.[k] === '' || req.body?.[k] == null ? null : Number(req.body[k])));
  if (v.some((x) => x != null && !Number.isFinite(x))) return res.status(400).json({ error: 'Budget values must be numbers.' });
  run(`INSERT INTO budget (month, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')}) ON CONFLICT (month) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`).join(', ')}`, req.params.month, ...v);
  res.json(get('SELECT * FROM budget WHERE month = ?', req.params.month));
});

// ---------- Custom KPIs ----------

r.get('/kpis', requireUser, (req, res) => res.json(customKpis()));
r.post('/kpis/:id/values', requireRole('executive'), (req, res) => {
  const { date = today(), value } = req.body || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Number(value))) return res.status(400).json({ error: 'Give a date (YYYY-MM-DD) and a number.' });
  if (!get('SELECT 1 FROM kpis WHERE id = ?', Number(req.params.id))) return res.status(404).json({ error: 'KPI not found.' });
  run('INSERT INTO kpi_values (kpi_id, date, value) VALUES (?, ?, ?) ON CONFLICT (kpi_id, date) DO UPDATE SET value = excluded.value', Number(req.params.id), date, Number(value));
  res.json({ ok: true });
});

// ---------- Forecasts and scenarios ----------

r.get('/forecast', requireUser, (req, res) => {
  const metric = Object.keys(METRICS).includes(req.query.metric) ? req.query.metric : 'revenue';
  const horizon = Math.max(1, Math.min(24, Number(req.query.horizon) || 12));
  const method = Object.keys(METHODS).includes(req.query.method) ? req.query.method : 'auto';
  try {
    res.json(forecastMetric(metric, horizon, method));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

r.get('/scenario/baseline', requireUser, (req, res) => res.json(scenarioBaseline()));
r.post('/scenario/run', requireUser, (req, res) => {
  const p = req.body || {};
  for (const k of ['startRevenue', 'startOpex', 'startCash']) if (!Number.isFinite(Number(p[k]))) return res.status(400).json({ error: `${k} must be a number.` });
  const clean = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === '' || v == null ? null : Number(v)]));
  res.json(runScenario(clean));
});

export default r;
