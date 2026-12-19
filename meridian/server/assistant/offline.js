// Built-in assistant used when no Anthropic credential is set. It understands common
// requests (briefings, metric questions, forecasts, tasks, OKRs, risks, pipeline,
// reports) and answers strategy questions from the playbook library.
import { company } from '../db.js';
import { canWrite } from '../auth.js';
import { today, addDays, periodFor, shortDate } from '../lib/dates.js';
import { METRICS } from '../lib/metrics.js';
import { makeFormat, signed } from '../lib/format.js';
import { periodSummary, alerts, pipeline, objectivesWithProgress, forecastMetric, dataAsOf } from '../services/business.js';
import { searchKnowledge, readKnowledge } from '../services/knowledge.js';
import { listRecords, createRecord } from '../services/records.js';
import { getPlaybook } from '../knowledge/playbooks.js';
import { availablePeriods, buildReport } from '../services/reports.js';

const WORDS = {
  revenue: ['revenue', 'sales', 'turnover', 'top line', 'income'], grossMargin: ['gross margin', 'margin'], ebitda: ['ebitda', 'profit', 'loss', 'profitability'],
  cash: ['cash', 'bank balance'], runwayMonths: ['runway'], netBurnMonthly: ['burn'], customers: ['customers', 'clients'], churnRateMonthly: ['churn'],
  cac: ['cac', 'acquisition cost'], ltvToCac: ['ltv', 'lifetime value'], headcount: ['headcount', 'employees', 'team size', 'people count'], arpaMonthly: ['arpa', 'arpu', 'average revenue'],
};

// Parses "tomorrow", "next week", "in 3 days", "on 2026-12-30", "by friday" into a date.
export function parseDue(text) {
  const t = text.toLowerCase();
  const iso = t.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  if (/\btoday\b/.test(t)) return today();
  if (/\btomorrow\b/.test(t)) return addDays(today(), 1);
  if (/\bnext week\b/.test(t)) return addDays(today(), 7);
  if (/\bnext month\b/.test(t)) return addDays(today(), 30);
  const inN = t.match(/\bin (\d+) (day|days|week|weeks)\b/);
  if (inN) return addDays(today(), Number(inN[1]) * (inN[2].startsWith('week') ? 7 : 1));
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const dm = t.match(/\b(?:by|on|this|next)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (dm) {
    const now = new Date(`${today()}T00:00:00Z`).getUTCDay();
    let diff = (days.indexOf(dm[1]) - now + 7) % 7 || 7;
    return addDays(today(), diff);
  }
  return null;
}

function taskTitle(text) {
  return text
    .replace(/^(please\s+)?(add|create|make|set up|put)\s+(a\s+)?(new\s+)?(task|to-?do|reminder)\s*(to|for|:)?\s*/i, '')
    .replace(/^(please\s+)?remind me (to\s+)?/i, '')
    .replace(/\b(by|on|due)?\s*(today|tomorrow|next week|next month|in \d+ (days?|weeks?)|\d{4}-\d{2}-\d{2}|(this |next )?(monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
}

export function offlineAnswer(text, user) {
  const c = company() || {};
  const f = makeFormat(c);
  const fy = c.fy_start_month || 1;
  const t = text.toLowerCase();
  const actions = [];
  const asOf = dataAsOf() || today();

  // Create a task.
  if (/^(please\s+)?(add|create|make|put)\b.*\b(task|to-?do|reminder)\b|^(please\s+)?remind me\b/i.test(text)) {
    if (!canWrite(user)) return { text: 'Your role is view-only, so I cannot add tasks.', actions };
    const title = taskTitle(text);
    if (!title) return { text: 'What should the task say? For example: "Add a task to review the board deck by Friday".', actions };
    const due = parseDue(text);
    const rec = createRecord('tasks', { title, due_date: due, owner: user.name, priority: /\b(urgent|asap|high)\b/i.test(text) ? 'High' : 'Medium', source: 'assistant' });
    actions.push({ type: 'tasks', id: rec.id, verb: 'created', label: rec.title, link: '/desk' });
    return { text: `Added to your desk: **${rec.title}**${due ? `, due ${shortDate(due)}` : ""}.`, actions };
  }

  // Daily brief / overview.
  if (/\b(brief|briefing|overview|summary|how are we doing|how is the business|status|update me|what should i focus)\b/.test(t)) {
    const s = periodSummary(periodFor('monthly', asOf, fy), fy);
    const k = s.current;
    if (!k) return { text: 'There is no business data yet. Add daily figures or import a CSV under **Financials**.', actions };
    const al = alerts();
    const tasks = listRecords('tasks', { limit: 50 }).filter((x) => x.status !== 'Done' && x.due_date && x.due_date <= addDays(today(), 3));
    return {
      text: [
        `### Briefing for ${today()}`,
        `**${s.period.label} to date:** revenue ${f.money(k.revenue)} (${signed(s.change.revenue)} vs the same days last month${s.vsBudget?.revenue?.pct != null ? `, ${signed(s.vsBudget.revenue.pct)} vs plan` : ''}), gross margin ${f.pct(k.grossMargin)}, EBITDA ${f.money(k.ebitda)}.`,
        `**Cash:** ${f.money(k.cash)} · burn ${f.money(k.netBurnMonthly)}/month · runway ${f.months(k.runwayMonths)}.`,
        `**Customers:** ${f.int(k.customers)} (${k.newCustomers} new, ${k.churnedCustomers} lost this month).`,
        al.length ? `\n**Needs your attention**\n${al.slice(0, 6).map((a) => `- **${a.area}:** ${a.text}`).join('\n')}` : '\nNo alerts. 🎯',
        tasks.length ? `\n**Due in the next 3 days**\n${tasks.slice(0, 6).map((x) => `- ${x.title} (${x.due_date}${x.due_date < today() ? ', overdue' : ''})`).join('\n')}` : '',
      ].filter(Boolean).join('\n'),
      actions,
    };
  }

  // Forecast.
  if (/\b(forecast|predict|projection|project|next (quarter|year|12 months|six months))\b/.test(t)) {
    const metric = /\bebitda|profit\b/.test(t) ? 'ebitda' : /\bcustomer/.test(t) ? 'customers' : 'revenue';
    try {
      const fc = forecastMetric(metric, 6);
      const fmt = METRICS[metric].format;
      return { text: `### ${fc.label} forecast\n${fc.methodLabel}, back-tested error ${fc.mape}%.\n\n| Month | Forecast | 80% range |\n|---|---|---|\n${fc.points.map((p) => `| ${p.label} | ${f.metric(p.value, fmt)} | ${f.metric(p.low, fmt)} – ${f.metric(p.high, fmt)} |`).join('\n')}\n\nOpen **Forecast & scenarios** to change the horizon or model what-ifs.`, actions };
    } catch (e) {
      return { text: `I could not forecast yet: ${e.message}`, actions };
    }
  }

  if (/\b(okr|okrs|objective|key result|goals?)\b/.test(t)) {
    const o = objectivesWithProgress();
    if (!o.length) return { text: 'No OKRs yet. Add them under **Strategy**.', actions };
    return { text: `### OKR progress\n${o.map((x) => `- **${x.title}** — ${x.progress}% (${x.status})\n${x.keyResults.map((k) => `  - ${k.title}: ${k.current} of ${k.target} (${k.progress}%)`).join('\n')}`).join('\n')}`, actions };
  }

  if (/\b(risk|risks|threat)\b/.test(t) && !/\bswot\b/.test(t)) {
    const r = listRecords('risks', { limit: 6 }).filter((x) => x.status !== 'Closed');
    return { text: `### Top risks\n| Risk | Severity | Owner | Mitigation |\n|---|---|---|---|\n${r.map((x) => `| ${x.title} | ${x.likelihood * x.impact}/25 | ${x.owner || ''} | ${x.mitigation || ''} |`).join('\n')}`, actions };
  }

  if (/\b(pipeline|deals?|bookings)\b/.test(t)) {
    const p = pipeline();
    const open = listRecords('deals', { status: 'open', limit: 8 });
    return { text: `### Pipeline\nOpen pipeline **${f.money(p.openValue)}** across ${p.openCount} deals; weighted forecast **${f.money(p.weighted)}**${p.winRate != null ? `; win rate ${p.winRate}%` : ''}.\n\n| Deal | Stage | Value | Close |\n|---|---|---|---|\n${open.map((d) => `| ${d.account || ''} — ${d.name} | ${d.stage} | ${f.money(d.value)} | ${d.close_date || ''} |`).join('\n')}`, actions };
  }

  if (/\binitiative|projects?\b/.test(t)) {
    const r = listRecords('initiatives', { limit: 12 }).filter((x) => x.status !== 'Done');
    return { text: `### Strategic initiatives\n${r.map((x) => `- **${x.title}** — ${x.status}, ${x.progress}% (${x.owner || 'no owner'}, due ${x.due_date || 'n/a'})`).join('\n')}`, actions };
  }

  if (/\b(tasks?|to-?dos?|my desk|what('s| is) due)\b/.test(t)) {
    const r = listRecords('tasks', { limit: 40 }).filter((x) => x.status !== 'Done').slice(0, 10);
    return { text: `### Open tasks\n${r.map((x) => `- ${x.title} — ${x.priority}${x.due_date ? `, due ${x.due_date}` : ''}${x.due_date && x.due_date < today() ? ' (**overdue**)' : ''}`).join('\n') || 'Nothing open.'}`, actions };
  }

  if (/\breports?\b/.test(t)) {
    // Prepare the latest complete report of the type asked for (monthly by default).
    const type = /\bdaily\b|\byesterday\b/.test(t) ? 'daily' : /\bweekly\b|\bweek\b/.test(t) ? 'weekly' : /\bquarter(ly)?\b|\bboard\b/.test(t) ? 'quarterly' : /\b(yearly|annual|year)\b/.test(t) ? 'yearly' : 'monthly';
    const latest = availablePeriods(type, 3).find((p) => p.complete);
    if (!latest) return { text: 'There is no complete period with data yet. Reports are under **Reports**.', actions: [{ type: 'report', label: 'Open Reports', link: '/reports' }] };
    const r = buildReport(type, latest.key);
    const base = `/api/reports/${r.type}/${r.key}`;
    return {
      text: `### ${r.title}: ${r.period.label}\n${r.highlights.map((h) => `- ${h}`).join('\n')}\n\nDownload it below, or open it to read the full report. Ask for a *daily*, *weekly*, *quarterly* or *yearly* report to get those instead.`,
      actions: [{ type: 'report', verb: 'prepared', label: `${r.typeLabel} report: ${r.period.label}`, link: `/reports?type=${r.type}&key=${r.key}`, downloads: { pdf: `${base}/pdf`, csv: `${base}/csv` } }],
    };
  }

  // Metric questions.
  const metric = Object.entries(WORDS).find(([, ws]) => ws.some((w) => t.includes(w)))?.[0];
  if (metric && /\b(what|how|show|tell|is|are|our|current|this|last)\b/.test(t)) {
    const type = /\byear|annual|fy\b/.test(t) ? 'yearly' : /\bquarter\b/.test(t) ? 'quarterly' : /\bweek\b/.test(t) ? 'weekly' : /\b(today|yesterday|daily)\b/.test(t) ? 'daily' : 'monthly';
    const s = periodSummary(periodFor(type, asOf, fy), fy);
    if (s.current) {
      const m = METRICS[metric];
      return { text: `**${m.label}** for ${s.period.label}${s.current.complete ? '' : ' (to date)'}: **${f.metric(s.current[metric], m.format)}**${s.change[metric] != null ? ` (${signed(s.change[metric])} vs ${s.previousPeriod.label}${s.changeYoY[metric] != null ? `, ${signed(s.changeYoY[metric])} year on year` : ''})` : ''}.`, actions };
    }
  }

  // Everything else: answer from the playbooks and company knowledge.
  const hits = searchKnowledge(text, 3);
  if (hits.length) {
    const top = hits[0];
    const pb = top.source === 'playbook' ? getPlaybook(top.id) : null;
    const body = pb
      ? `### ${pb.title}\n${pb.summary}\n\n**When to use:** ${pb.when}\n\n**How to do it**\n${pb.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\n**Questions to ask:** ${pb.questions.join(' ')}\n\n**Measure:** ${pb.metrics.join(', ')}`
      : `### ${top.title}\n${readKnowledge('company', top.id)?.text || ''}`;
    const more = hits.slice(1).map((h) => `- ${h.title}`).join('\n');
    return { text: `${body}${more ? `\n\n**Related:**\n${more}` : ''}`, actions: [{ type: 'knowledge', verb: 'open', label: 'Browse all playbooks', link: '/knowledge' }] };
  }
  return { text: helpText(), actions };
}

export function helpText() {
  return `I'm the built-in assistant (no AI key is set, so I follow set patterns). Try:
- **"Give me my briefing"** – today's numbers, alerts and what's due
- **"What is our runway?"**, **"How is revenue this quarter?"**
- **"Forecast revenue"**
- **"Add a task to call the Zestra CEO tomorrow"**
- **"How are our OKRs?"**, **"Top risks"**, **"Pipeline"**
- Any strategy question, e.g. **"How should we price our AI features?"** – I'll answer from the playbook library

With an Anthropic API key, I become a full AI chief of staff: I reason over all your data, run scenarios, draft board memos and do work across the app.`;
}
