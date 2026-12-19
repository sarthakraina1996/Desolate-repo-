// The assistant's tools: read the business, run forecasts and scenarios, search the
// playbooks, and do work (tasks, initiatives, risks, decisions, OKRs, meetings,
// documents). Write tools need an owner or executive; viewers get read-only tools.
import { company } from '../db.js';
import { canWrite } from '../auth.js';
import { periodFor, periodFromKey, today, PERIOD_TYPES, addMonths, monthStart, monthEnd } from '../lib/dates.js';
import { METRICS } from '../lib/metrics.js';
import { makeFormat } from '../lib/format.js';
import { runScenario, METHODS } from '../lib/forecast.js';
import { periodSummary, series, alerts, pipeline, objectivesWithProgress, customKpis, forecastMetric, dataAsOf, monthlyHistory } from '../services/business.js';
import { searchKnowledge, readKnowledge } from '../services/knowledge.js';
import { buildReport } from '../services/reports.js';
import { listRecords, createRecord, updateRecord, createObjective, ENTITIES, ValidationError } from '../services/records.js';

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const num = (description) => ({ type: 'number', description });
const date = (description) => ({ type: 'string', description: `${description} (YYYY-MM-DD)` });
const PERIOD = { type: 'string', enum: PERIOD_TYPES };

// Tool definitions sent to Claude. Read tools first; `write: true` marks tools that change data.
export const TOOLS = [
  {
    name: 'get_business_overview',
    description: 'KPIs for a reporting period (revenue, margins, EBITDA, cash, burn, runway, customers, churn, unit economics) with changes vs the previous period, year-ago period and budget, plus current alerts. Use first for any question about performance. Omit period_key for the current (possibly partial) period.',
    input_schema: { type: 'object', properties: { period_type: { ...PERIOD, description: 'daily, weekly, monthly, quarterly or yearly (fiscal). Default monthly.' }, period_key: str('Optional period: daily YYYY-MM-DD, weekly YYYY-Www, monthly YYYY-MM, quarterly FY2026-Q3, yearly FY2026 (the fiscal year that starts in that calendar year).') } },
  },
  {
    name: 'get_metric_series',
    description: 'Time series of business metrics, for trends and charts. Up to 60 points.',
    input_schema: {
      type: 'object',
      properties: {
        granularity: { type: 'string', enum: ['day', 'week', 'month', 'quarter'] },
        start: date('First date'), end: date('Last date'),
        metrics: { type: 'array', items: { type: 'string', enum: Object.keys(METRICS) }, description: 'Metrics to return' },
      },
      required: ['granularity', 'start', 'end', 'metrics'],
    },
  },
  {
    name: 'forecast_metric',
    description: 'Statistical monthly forecast of a metric with an 80% range, using trend and seasonality models chosen by back-testing.',
    input_schema: { type: 'object', properties: { metric: { type: 'string', enum: ['revenue', 'grossProfit', 'ebitda', 'opex', 'newCustomers', 'customers', 'leads'] }, horizon_months: { type: 'integer', minimum: 1, maximum: 24 }, method: { type: 'string', enum: Object.keys(METHODS) } }, required: ['metric'] },
  },
  {
    name: 'run_scenario',
    description: 'Driver-based what-if model: month-by-month revenue, costs, EBITDA, cash and runway. Start values default to the latest full month. Use for runway, hiring, pricing, fundraising and break-even questions. Rates are percentages; growth rates are per month.',
    input_schema: {
      type: 'object',
      properties: {
        months: { type: 'integer', minimum: 1, maximum: 60 }, revenue_growth_pct: num('Monthly revenue growth %'), gross_margin_pct: num('Gross margin %'),
        opex_growth_pct: num('Monthly growth % of existing operating costs'), hires_per_month: num('Net new hires per month'), cost_per_hire: num('Monthly cost of each new hire'),
        price_change_pct: num('One-off price change % from month 1'), churn_shock_pct: num('Extra monthly revenue loss % (e.g. a downturn)'),
        extra_monthly_spend: num('Additional fixed monthly spend'), fundraise_amount: num('Money raised'), fundraise_month: { type: 'integer', description: 'Month number the money arrives' },
        save_as: str('If given, save the scenario under this name'),
      },
    },
  },
  {
    name: 'search_knowledge',
    description: "Search the CEO playbook library (strategy, finance, growth, operations, people, AI, governance frameworks) and the company's own knowledge notes (ICP, pricing policy, board priorities...). Use before giving strategic advice.",
    input_schema: { type: 'object', properties: { query: str('What to look for') }, required: ['query'] },
  },
  {
    name: 'read_knowledge',
    description: 'Read a full playbook or company knowledge note found by search_knowledge.',
    input_schema: { type: 'object', properties: { source: { type: 'string', enum: ['playbook', 'company'] }, id: str('The id from search results') }, required: ['source', 'id'] },
  },
  {
    name: 'list_records',
    description: 'List records: tasks, initiatives, objectives (with key results and progress), risks, decisions, swot, competitors, deals (pipeline), meetings, kpis (custom KPIs with latest values), documents, knowledge, scenarios.',
    input_schema: { type: 'object', properties: { type: { type: 'string', enum: ['tasks', 'initiatives', 'objectives', 'risks', 'decisions', 'swot', 'competitors', 'deals', 'meetings', 'kpis', 'documents', 'knowledge', 'scenarios'] }, status: str('Optional status filter (deals: a stage, or "open")'), query: str('Optional text filter'), limit: { type: 'integer' } }, required: ['type'] },
  },
  {
    name: 'get_report',
    description: 'Build the business report for a period (highlights, narrative, P&L) and get download links (PDF and CSV).',
    input_schema: { type: 'object', properties: { period_type: PERIOD, period_key: str('Optional period key; omit for the latest') }, required: ['period_type'] },
  },
  {
    name: 'create_task', write: true,
    description: 'Add a task to the CEO desk (or another owner).',
    input_schema: { type: 'object', properties: { title: str('Short, action-first title'), due_date: date('Due date'), priority: { type: 'string', enum: ['High', 'Medium', 'Low'] }, owner: str('Who does it (default: the user)'), notes: str('Details') }, required: ['title'] },
  },
  {
    name: 'update_record', write: true,
    description: 'Update fields of an existing record by id, e.g. mark a task Done, change an initiative status/progress, move a deal stage, update a key result\'s current value, change a risk score. Fields must be valid for the type.',
    input_schema: { type: 'object', properties: { type: { type: 'string', enum: ['tasks', 'initiatives', 'objectives', 'key_results', 'risks', 'decisions', 'competitors', 'deals', 'meetings', 'documents', 'knowledge'] }, id: { type: 'integer' }, fields: { type: 'object', description: 'Field names and new values' } }, required: ['type', 'id', 'fields'] },
  },
  {
    name: 'create_initiative', write: true,
    description: 'Create a strategic initiative (a project that delivers strategy).',
    input_schema: { type: 'object', properties: { title: str('Name'), description: str('Scope and expected outcome'), owner: str('Owner'), pillar: str('Strategic pillar, e.g. Growth, Product & AI, Efficiency, People, Governance, Capital'), priority: { type: 'string', enum: ['High', 'Medium', 'Low'] }, start_date: date('Start'), due_date: date('Due'), budget: num('Budget'), objective_id: { type: 'integer', description: 'Objective it supports' } }, required: ['title'] },
  },
  {
    name: 'create_objective', write: true,
    description: 'Create an OKR: an objective with measurable key results.',
    input_schema: {
      type: 'object',
      properties: {
        title: str('Qualitative objective'), description: str('Why it matters'), owner: str('Owner'), period: str('e.g. "Q4 FY 2026-27"'),
        key_results: { type: 'array', items: { type: 'object', properties: { title: str('Measurable outcome'), start_value: { type: 'number' }, target: { type: 'number' }, current: { type: 'number' }, unit: { type: 'string' } }, required: ['title', 'target'] } },
      },
      required: ['title', 'key_results'],
    },
  },
  {
    name: 'add_risk', write: true,
    description: 'Add a risk to the risk register.',
    input_schema: { type: 'object', properties: { title: str('Risk'), category: str('Market, Financial, Operational, People, Technology, Cyber security, Regulatory, Reputational...'), description: str('What could happen'), likelihood: { type: 'integer', minimum: 1, maximum: 5 }, impact: { type: 'integer', minimum: 1, maximum: 5 }, owner: str('Owner'), mitigation: str('Mitigation plan') }, required: ['title', 'likelihood', 'impact'] },
  },
  {
    name: 'log_decision', write: true,
    description: 'Record a decision in the decision log with context and rationale.',
    input_schema: { type: 'object', properties: { title: str('Decision in one line'), context: str('Situation'), decision: str('What was decided'), rationale: str('Why'), alternatives: str('Options rejected'), owner: str('Owner'), date: date('Date decided'), review_date: date('When to review the outcome'), status: { type: 'string', enum: ['Proposed', 'Decided'] } }, required: ['title', 'decision'] },
  },
  {
    name: 'add_swot_item', write: true,
    description: 'Add a strength (S), weakness (W), opportunity (O) or threat (T) to the SWOT board.',
    input_schema: { type: 'object', properties: { kind: { type: 'string', enum: ['S', 'W', 'O', 'T'] }, text: str('The item') }, required: ['kind', 'text'] },
  },
  {
    name: 'add_competitor', write: true,
    description: 'Add a competitor to market intelligence.',
    input_schema: { type: 'object', properties: { name: str('Name'), segment: str('Type of competitor'), positioning: str('How they position'), pricing: str('Pricing'), strengths: str('Strengths'), weaknesses: str('Weaknesses'), recent_moves: str('Recent moves'), threat: { type: 'integer', minimum: 1, maximum: 5 }, website: str('Website') }, required: ['name'] },
  },
  {
    name: 'create_deal', write: true,
    description: 'Add a deal to the sales pipeline.',
    input_schema: { type: 'object', properties: { name: str('Deal name / product'), account: str('Customer'), value: num('Contract value'), stage: { type: 'string', enum: ['Lead', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'] }, owner: str('Owner'), close_date: date('Expected close'), notes: str('Notes') }, required: ['name', 'value'] },
  },
  {
    name: 'schedule_meeting', write: true,
    description: 'Add a meeting with an agenda to the calendar in Meridian.',
    input_schema: { type: 'object', properties: { title: str('Title'), date: date('Date'), time: str('HH:MM'), attendees: str('Attendees'), agenda: str('Agenda, one item per line') }, required: ['title', 'date'] },
  },
  {
    name: 'save_document', write: true,
    description: 'Save a document you drafted (board memo, investor update, strategy paper, email, policy, plan) so the user can edit and download it. Write the body in Markdown.',
    input_schema: { type: 'object', properties: { title: str('Title'), kind: str('Board memo, Investor update, Strategy, Email, Plan, Policy, Other'), body: str('Full document in Markdown') }, required: ['title', 'body'] },
  },
  {
    name: 'save_company_knowledge', write: true,
    description: 'Save a durable fact about the company (policy, customer profile, priority, preference) to the knowledge base so future answers use it. Only when the user asks to remember or record something.',
    input_schema: { type: 'object', properties: { title: str('Title'), body: str('The knowledge'), tags: str('Comma-separated tags') }, required: ['title', 'body'] },
  },
];

const WRITE_TOOLS = new Set(TOOLS.filter((t) => t.write).map((t) => t.name));

// Definitions for the API (without the local `write` flag), limited by the user's role.
// Tool inputs stream as they are generated (eager_input_streaming), so each parsed input
// is checked against its schema before the tool runs: a cut-off input is refused, not run.
export function toolsFor(user) {
  return TOOLS.filter((t) => canWrite(user) || !t.write).map(({ write, ...t }) => ({ ...t, eager_input_streaming: true }));
}

function typeOk(v, schema) {
  if (v === null || v === undefined) return true;
  switch (schema.type) {
    case 'string': return typeof v === 'string' || typeof v === 'number'; // ids may arrive as numbers
    case 'integer': return Number.isInteger(v);
    case 'number': return typeof v === 'number' && Number.isFinite(v);
    case 'boolean': return typeof v === 'boolean';
    case 'array': return Array.isArray(v) && (!schema.items || v.every((x) => typeOk(x, schema.items) && objectProblem(x, schema.items) == null));
    case 'object': return typeof v === 'object' && !Array.isArray(v);
    default: return true;
  }
}

function objectProblem(value, schema) {
  if (schema.type !== 'object') return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'input must be an object';
  for (const k of schema.required || []) if (value[k] === undefined || value[k] === '') return `missing required field "${k}"`;
  for (const [k, v] of Object.entries(value)) {
    const prop = schema.properties?.[k];
    if (!prop) continue;
    if (!typeOk(v, prop)) return `field "${k}" must be ${prop.type}`;
    if (prop.enum && v != null && !prop.enum.includes(v)) return `field "${k}" must be one of: ${prop.enum.join(', ')}`;
  }
  return null;
}

// Returns a problem description, or null when the input matches the tool's schema.
export function inputProblem(name, input) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return `unknown tool ${name}`;
  return objectProblem(input, tool.input_schema);
}

// Compact view of KPIs: formatted values (what to tell the user) plus raw numbers.
function kpiView(k, f) {
  if (!k) return null;
  const out = {};
  for (const [key, m] of Object.entries(METRICS)) if (k[key] !== undefined && k[key] !== null) out[key] = f.metric(k[key], m.format);
  return out;
}

const LINKS = { tasks: '/desk', meetings: '/desk', initiatives: '/strategy?tab=initiatives', objectives: '/strategy', key_results: '/strategy', risks: '/risks', decisions: '/strategy?tab=decisions', swot: '/strategy?tab=swot', competitors: '/market', deals: '/growth', documents: '/documents', knowledge: '/knowledge?tab=company', scenarios: '/forecast' };

// Runs one tool. Returns the text given back to Claude; records actions in ctx.actions.
export async function runTool(name, input, ctx) {
  const c = company();
  const f = makeFormat(c);
  const fy = c?.fy_start_month || 1;
  if (WRITE_TOOLS.has(name) && !canWrite(ctx.user)) return { error: 'This user has a view-only role and cannot change data.' };
  const act = (type, record, verb, label) => ctx.actions.push({ type, id: record.id, verb, label: label || record.title || record.name || record.text, link: LINKS[type] });
  switch (name) {
    case 'get_business_overview': {
      const type = input.period_type || 'monthly';
      const p = input.period_key ? periodFromKey(type, input.period_key, fy) : periodFor(type, dataAsOf() || today(), fy);
      const s = periodSummary(p, fy);
      if (!s.current) return { period: p.label, note: 'No data for this period.' };
      return {
        period: p.label, dates: `${p.start} to ${p.end}`, data_through: s.current.dataTo, complete: s.current.complete,
        compared_with: { previous: s.previousPeriod.label, year_ago: s.yearAgoPeriod.label },
        current: kpiView(s.current, f), previous: kpiView(s.previous, f),
        pct_change_vs_previous: s.change, pct_change_year_on_year: s.changeYoY,
        rule_of_40: s.current.ruleOf40,
        vs_budget: s.vsBudget && Object.fromEntries(Object.entries(s.vsBudget).map(([k, v]) => [k, { plan: f.money(v.plan), variance: f.money(v.variance), pct: v.pct }])),
        alerts: alerts().map((a) => `[${a.level}] ${a.area}: ${a.text}`),
        currency: c.currency,
      };
    }
    case 'get_metric_series': {
      const rows = series(input.granularity, input.start, input.end, fy).slice(-60);
      return rows.map((r) => ({ period: r.label, ...Object.fromEntries((input.metrics || ['revenue']).map((m) => [m, r[m] == null ? null : Math.round(r[m] * 100) / 100])) }));
    }
    case 'forecast_metric': {
      const fc = forecastMetric(input.metric || 'revenue', input.horizon_months || 12, input.method || 'auto');
      const fmt = METRICS[fc.metric]?.format || 'int';
      return {
        metric: fc.label, method: fc.methodLabel, backtest_error_mape_pct: fc.mape,
        recent_history: fc.history.slice(-6).map((h) => `${h.label}: ${f.metric(h.value, fmt)}`),
        forecast: fc.points.map((p) => `${p.label}: ${f.metric(p.value, fmt)} (80% range ${f.metric(p.low, fmt)} to ${f.metric(p.high, fmt)})`),
        next_12_months_total: fmt === 'money' ? f.money(fc.nextTwelveMonths) : Math.round(fc.nextTwelveMonths),
      };
    }
    case 'run_scenario': {
      const base = scenarioBaseline();
      const params = {
        months: input.months ?? 24,
        startRevenue: base.revenue, startOpex: base.opex, startCash: base.cash, startHeadcount: base.headcount,
        revenueGrowth: input.revenue_growth_pct ?? base.growth, grossMargin: input.gross_margin_pct ?? base.grossMargin,
        opexGrowth: input.opex_growth_pct ?? base.opexGrowth, hiresPerMonth: input.hires_per_month ?? 0, costPerHire: input.cost_per_hire ?? base.costPerHead,
        priceChange: input.price_change_pct ?? 0, churnShock: input.churn_shock_pct ?? 0, extraMonthlySpend: input.extra_monthly_spend ?? 0,
        fundraiseAmount: input.fundraise_amount ?? 0, fundraiseMonth: input.fundraise_month ?? null,
      };
      const r = runScenario(params);
      if (input.save_as && canWrite(ctx.user)) {
        const rec = createRecord('scenarios', { name: input.save_as, params, notes: 'Created by the assistant' });
        act('scenarios', rec, 'saved', rec.name);
      }
      const s = r.summary;
      return {
        assumptions: { ...params, startRevenue: f.money(params.startRevenue), startOpex: f.money(params.startOpex), startCash: f.money(params.startCash), costPerHire: f.money(params.costPerHire) },
        baseline_from: base.month,
        result: {
          ending_monthly_revenue: f.money(s.endingRevenueMonthly), ending_run_rate: f.money(s.endingRunRate), ending_cash: f.money(s.endingCash),
          cumulative_burn: f.money(s.cumulativeBurn), breakeven_month: s.breakevenMonth ? `month ${s.breakevenMonth} (${addMonths(`${base.month}-01`, s.breakevenMonth).slice(0, 7)})` : 'not within horizon',
          cash_runs_out: s.runwayEndsMonth ? `month ${s.runwayEndsMonth} (${addMonths(`${base.month}-01`, s.runwayEndsMonth).slice(0, 7)})` : 'not within horizon',
        },
        quarterly_path: r.months.filter((m) => m.month % 3 === 0).map((m) => `M${m.month}: revenue ${f.money(m.revenue)}, EBITDA ${f.money(m.ebitda)}, cash ${f.money(m.cash)}`),
      };
    }
    case 'search_knowledge':
      return searchKnowledge(input.query, 6);
    case 'read_knowledge':
      return readKnowledge(input.source, input.id) || { error: 'Not found' };
    case 'list_records': {
      if (input.type === 'objectives') return objectivesWithProgress().map((o) => ({ id: o.id, title: o.title, owner: o.owner, period: o.period, status: o.status, progress_pct: o.progress, key_results: o.keyResults.map((k) => ({ id: k.id, title: k.title, start: k.start_value, current: k.current, target: k.target, progress_pct: k.progress })) }));
      if (input.type === 'kpis') return customKpis().map((k) => ({ id: k.id, name: k.name, unit: k.unit, target: k.target, latest: k.latest, on_target: k.onTarget, category: k.category }));
      if (input.type === 'deals' && !input.status && !input.query) {
        const p = pipeline();
        return { summary: { open_value: f.money(p.openValue), open_deals: p.openCount, weighted_forecast: f.money(p.weighted), win_rate_pct: p.winRate, by_stage: p.byStage.map((s) => `${s.stage}: ${s.count} (${f.money(s.value)})`) }, deals: listRecords('deals', { limit: 40 }) };
      }
      const rows = listRecords(input.type, { status: input.status, q: input.query, limit: input.limit || 40 });
      return rows.map((r) => (r.body && r.body.length > 600 ? { ...r, body: `${r.body.slice(0, 600)}…` } : r));
    }
    case 'get_report': {
      const r = buildReport(input.period_type, input.period_key);
      if (!r.hasData) return { period: r.period.label, note: 'No data for this period.' };
      const base = `/api/reports/${r.type}/${r.key}`;
      ctx.actions.push({ type: 'report', verb: 'prepared', label: `${r.typeLabel} report: ${r.period.label}`, link: `/reports?type=${r.type}&key=${r.key}`, downloads: { pdf: `${base}/pdf`, csv: `${base}/csv` } });
      return { period: r.period.label, highlights: r.highlights, narrative: r.narrative, alerts: r.alerts.map((a) => a.text), downloads: 'Shown to the user as buttons under your reply.' };
    }
    case 'create_task': {
      const rec = createRecord('tasks', { ...input, owner: input.owner || ctx.user.name, source: 'assistant' });
      act('tasks', rec, 'created');
      return { created: rec };
    }
    case 'update_record': {
      if (!ENTITIES[input.type]) return { error: 'Unknown type' };
      const rec = updateRecord(input.type, input.id, input.fields || {});
      act(input.type, rec, 'updated');
      return { updated: rec };
    }
    case 'create_initiative': {
      const rec = createRecord('initiatives', { status: 'Not started', ...input });
      act('initiatives', rec, 'created');
      return { created: rec };
    }
    case 'create_objective': {
      const rec = createObjective({ status: 'On track', ...input, key_results: (input.key_results || []).map((k) => ({ start_value: 0, current: k.start_value ?? 0, ...k })) });
      act('objectives', rec, 'created');
      return { created: rec, key_results: (input.key_results || []).length };
    }
    case 'add_risk': {
      const rec = createRecord('risks', input);
      act('risks', rec, 'added');
      return { created: rec, severity: rec.likelihood * rec.impact };
    }
    case 'log_decision': {
      const rec = createRecord('decisions', { date: today(), ...input });
      act('decisions', rec, 'logged');
      return { created: rec };
    }
    case 'add_swot_item': {
      const rec = createRecord('swot', input);
      act('swot', rec, 'added', `${{ S: 'Strength', W: 'Weakness', O: 'Opportunity', T: 'Threat' }[rec.kind]}: ${rec.text}`);
      return { created: rec };
    }
    case 'add_competitor': {
      const rec = createRecord('competitors', input);
      act('competitors', rec, 'added');
      return { created: rec };
    }
    case 'create_deal': {
      const rec = createRecord('deals', { stage: 'Lead', ...input });
      act('deals', rec, 'added', `${rec.account ? `${rec.account}: ` : ''}${rec.name}`);
      return { created: rec };
    }
    case 'schedule_meeting': {
      const rec = createRecord('meetings', input);
      act('meetings', rec, 'scheduled');
      return { created: rec };
    }
    case 'save_document': {
      const rec = createRecord('documents', { ...input, source: 'assistant' });
      act('documents', rec, 'saved');
      return { saved: { id: rec.id, title: rec.title }, note: 'The user can open, edit and download it from Documents.' };
    }
    case 'save_company_knowledge': {
      const rec = createRecord('knowledge', input);
      act('knowledge', rec, 'saved');
      return { saved: { id: rec.id, title: rec.title } };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}

// Starting point for scenarios: the latest full month and the recent growth rate.
export function scenarioBaseline() {
  const hist = monthlyHistory('revenue', 13);
  const last = hist[hist.length - 1];
  if (!last) return { month: today().slice(0, 7), revenue: 0, opex: 0, cash: 0, headcount: 0, growth: 0, opexGrowth: 0, grossMargin: 70, costPerHead: 0 };
  const m = series('month', monthStart(`${last.key}-01`), monthEnd(`${last.key}-01`))[0];
  // Six-month compound monthly growth of revenue and operating costs.
  const n = Math.min(6, hist.length - 1);
  const cagr = (a, b) => (a && b && n ? Math.round((Math.pow(b / a, 1 / n) - 1) * 1000) / 10 : 0);
  const opexHist = monthlyHistory('opex', 13);
  return {
    month: last.key, revenue: m.revenue, opex: m.opex, cash: m.cash, headcount: m.headcount,
    growth: cagr(hist[hist.length - 1 - n]?.value, last.value),
    opexGrowth: cagr(opexHist[opexHist.length - 1 - n]?.value, opexHist[opexHist.length - 1]?.value),
    grossMargin: Math.round(m.grossMargin * 10) / 10,
    costPerHead: m.headcount ? Math.round(m.payroll / m.headcount) : 0,
  };
}

export { ValidationError };
