import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, CheckCircle2, Circle, Download, FileBarChart, Sparkles } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, canWrite } from '../lib/auth.js';
import { useApi, notifyDataChanged } from '../lib/hooks.js';
import { money, pct, relativeDue, shortDate, metric, int } from '../lib/format.js';
import { BarChart, LineChart, HBarChart } from '../components/charts.jsx';
import { Card, ErrorBox, Loading, PageHeader, Progress, Segmented, Status, LinkButton, useAction } from '../components/ui.jsx';
import { MetricStat } from '../components/Stat.jsx';

const PERIODS = [
  { value: 'month', label: 'This month' },
  { value: 'lastFull', label: 'Last month' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'Year' },
];
const REPORT_TYPE = { month: 'monthly', lastFull: 'monthly', quarter: 'quarterly', year: 'yearly' };

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function Alerts({ alerts }) {
  if (!alerts?.length) return null;
  return (
    <div className="alerts">
      {alerts.map((a, i) => (
        <div key={i} className={`alert alert-${a.level}`}>
          <Status value={a.level === 'critical' ? 'Critical' : a.level === 'serious' ? 'Serious' : a.level === 'warning' ? 'Watch' : 'Info'} tone={a.level === 'info' ? 'info' : a.level} />
          <span className="alert-area">{a.area}</span>
          <span>{a.text}</span>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi('/dashboard');
  const [period, setPeriod] = useState('month');
  const [run] = useAction();

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data?.month?.current)
    return (
      <>
        <PageHeader title={`${greeting()}, ${user.name.split(' ')[0]}`} />
        <Card title="Add your numbers to get started">
          <p>Meridian works from your daily or monthly figures: revenue, costs, customers, headcount and cash.</p>
          <p>
            Go to <Link to="/financials?tab=data">Financials → Data</Link> to import a CSV or type figures in, or load the demo company in{' '}
            <Link to="/settings?tab=data">Settings</Link>.
          </p>
        </Card>
      </>
    );

  const s = data[period];
  const cur = s.current;
  const partial = !cur.complete;
  const vsLabel = partial ? `vs ${s.previousPeriod.label} (same ${cur.days} days)` : `vs ${s.previousPeriod.label}`;
  const months = data.months.map((m) => ({ ...m, label: m.label.replace(/ (\d{2})(\d{2})$/, " '$2") }));
  const spark = (k) => data.months.filter((m) => !m.partial).map((m) => m[k]);
  const forecastRows = [
    ...data.forecast.history.map((h) => ({ label: h.label.replace(/ (\d{2})(\d{2})$/, " '$2"), actual: h.value })),
    ...data.forecast.points.map((p) => ({ label: p.label.replace(/ (\d{2})(\d{2})$/, " '$2"), forecast: p.value, low: p.low, high: p.high })),
  ];
  // Join the lines: the forecast starts at the last actual.
  const lastActual = forecastRows.findLastIndex((r) => r.actual != null);
  if (lastActual >= 0) forecastRows[lastActual].forecast = forecastRows[lastActual].actual;

  const toggleTask = async (t) => {
    await run(() => api.put(`/records/tasks/${t.id}`, { status: t.status === 'Done' ? 'To do' : 'Done' }), t.status === 'Done' ? 'Task reopened.' : 'Task done.');
    notifyDataChanged();
  };

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${user.name.split(' ')[0]}`}
        subtitle={`Figures to ${shortDate(data.asOf)} · ${s.period.label}${partial ? ' to date' : ''}`}
        actions={
          <>
            <Segmented options={PERIODS} value={period} onChange={setPeriod} label="Period" />
            <LinkButton href={`/api/reports/${REPORT_TYPE[period]}/${s.period.key}/pdf`} icon={Download}>
              Report PDF
            </LinkButton>
          </>
        }
      />

      <Alerts alerts={data.alerts} />

      <div className="stats">
        <MetricStat k="revenue" summary={s} spark={spark('revenue')} sub={vsLabel} to="/financials" />
        <MetricStat k="grossMargin" summary={s} sub={vsLabel} to="/financials" />
        <MetricStat k="ebitda" summary={s} spark={spark('ebitda')} sub={`margin ${pct(cur.ebitdaMargin)}`} to="/financials" />
        <MetricStat k="cash" summary={s} spark={spark('cash')} sub={`burn ${money(cur.netBurnMonthly)}/mo`} to="/forecast?tab=scenario" />
        <MetricStat k="runwayMonths" summary={s} sub="at trailing 90-day burn" to="/forecast?tab=scenario" />
        <MetricStat k="customers" summary={s} spark={spark('customers')} sub={`+${int(cur.newCustomers)} new · −${int(cur.churnedCustomers)} lost`} to="/growth" />
        <MetricStat k="churnRateMonthly" summary={s} sub="monthly logo churn" to="/growth" />
        <MetricStat k="ltvToCac" summary={s} sub={`CAC payback ${metric(cur.cacPaybackMonths, 'months')}`} to="/growth" />
      </div>

      <div className="grid-2-1">
        <Card
          title="Revenue and EBITDA by month"
          subtitle={months.some((m) => m.partial) ? 'The latest month is to date and shown lighter.' : 'Last 13 months'}
        >
          <BarChart
            data={months}
            series={[
              { key: 'revenue', label: 'Revenue' },
              { key: 'ebitda', label: 'EBITDA' },
            ]}
            format={(v) => money(v, { decimals: 1 })}
            mutedKey="partial"
            xLabel="Month"
            height={330}
          />
        </Card>
        <Card title="Health check" subtitle={`${s.period.label}${partial ? ' to date' : ''}`}>
          <div className="kv">
            <div>
              <span>Rule of 40</span>
              <strong>{cur.ruleOf40 == null ? '—' : cur.ruleOf40.toFixed(0)}</strong>
            </div>
            <div>
              <span>Annual run rate</span>
              <strong>{money(cur.annualRunRate)}</strong>
            </div>
            <div>
              <span>ARPA / month</span>
              <strong>{money(cur.arpaMonthly)}</strong>
            </div>
            <div>
              <span>CAC</span>
              <strong>{money(cur.cac)}</strong>
            </div>
            <div>
              <span>Lead conversion</span>
              <strong>{pct(cur.leadConversion)}</strong>
            </div>
            <div>
              <span>Headcount</span>
              <strong>{int(cur.headcount)}</strong>
            </div>
            <div>
              <span>Revenue / employee (yr)</span>
              <strong>{money(cur.revenuePerEmployeeAnnual)}</strong>
            </div>
          </div>
          {s.vsBudget?.revenue && (
            <>
              <h4 className="mini-head">Against plan</h4>
              <div className="kv">
                {[['revenue', 'Revenue'], ['opex', 'Operating costs'], ['ebitda', 'EBITDA'], ['newCustomers', 'New customers']].map(([k, label]) => {
                  const b = s.vsBudget[k];
                  if (!b) return null;
                  const good = k === 'opex' ? b.variance <= 0 : b.variance >= 0;
                  return (
                    <div key={k}>
                      <span>{label}</span>
                      <strong className={good ? 'text-good' : 'text-bad'}>
                        {b.pct == null ? '—' : `${b.pct > 0 ? '+' : ''}${b.pct.toFixed(1)}%`}
                      </strong>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </Card>
      </div>

      <div className="grid-2-1">
        <Card
          title="Revenue forecast"
          subtitle={`${data.forecast.method} · typical error ${data.forecast.mape}% · shaded band is the likely range`}
          actions={
            <Link to="/forecast" className="link-arrow">
              Forecast & scenarios <ArrowRight size={14} />
            </Link>
          }
        >
          <LineChart
            data={forecastRows}
            series={[
              { key: 'actual', label: 'Actual' },
              { key: 'forecast', label: 'Forecast', dashed: true, color: 'var(--s2)' },
            ]}
            band={{ low: 'low', high: 'high', label: 'Likely range (80%)', color: 'var(--s2)' }}
            format={(v) => money(v, { decimals: 1 })}
            xLabel="Month"
          />
        </Card>
        <Card
          title="Pipeline"
          subtitle={`${data.pipeline.openCount} open deals · win rate ${data.pipeline.winRate ?? '—'}%`}
          actions={
            <Link to="/growth" className="link-arrow">
              Open <ArrowRight size={14} />
            </Link>
          }
        >
          <div className="kv two">
            <div>
              <span>Open value</span>
              <strong>{money(data.pipeline.openValue)}</strong>
            </div>
            <div>
              <span>Weighted</span>
              <strong>{money(data.pipeline.weighted)}</strong>
            </div>
          </div>
          <HBarChart data={data.pipeline.byStage.filter((st) => st.stage !== 'Lost')} label="stage" value="value" format={(v) => money(v)} sub={(d) => ` · ${d.count}`} />
        </Card>
      </div>

      <div className="grid-3">
        <Card
          title="Objectives"
          actions={
            <Link to="/strategy" className="link-arrow">
              All OKRs <ArrowRight size={14} />
            </Link>
          }
        >
          <div className="list">
            {data.okrs.map((o) => (
              <div key={o.id} className="list-item col">
                <div className="row-between">
                  <span className="clamp-1">{o.title}</span>
                  <Status value={o.status} />
                </div>
                <div className="row gap">
                  <Progress value={o.progress} />
                  <span className="muted small nowrap">{o.progress}%</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card
          title="Your tasks"
          actions={
            <Link to="/desk" className="link-arrow">
              My desk <ArrowRight size={14} />
            </Link>
          }
        >
          <div className="list">
            {data.tasks.length === 0 && <p className="muted">No open tasks.</p>}
            {data.tasks.map((t) => {
              const overdue = t.due_date && t.due_date < data.asOf && t.status !== 'Done';
              return (
                <div key={t.id} className="list-item">
                  <button className="check" onClick={() => canWrite(user) && toggleTask(t)} disabled={!canWrite(user)} aria-label={`Mark "${t.title}" done`}>
                    {t.status === 'Done' ? <CheckCircle2 size={18} className="ok" /> : <Circle size={18} />}
                  </button>
                  <div className="grow">
                    <div className="clamp-1">{t.title}</div>
                    <div className={`small ${overdue ? 'text-bad' : 'muted'}`}>
                      {t.due_date ? relativeDue(t.due_date) : 'No due date'}
                      {t.owner ? ` · ${t.owner}` : ''}
                    </div>
                  </div>
                  {t.priority === 'High' && <Status value="High" />}
                </div>
              );
            })}
          </div>
        </Card>
        <Card
          title="Coming up"
          actions={
            <Link to="/desk" className="link-arrow">
              Calendar <ArrowRight size={14} />
            </Link>
          }
        >
          <div className="list">
            {data.meetings.length === 0 && <p className="muted">No meetings scheduled.</p>}
            {data.meetings.map((m) => (
              <div key={m.id} className="list-item">
                <div className="date-chip">
                  <span>{new Date(`${m.date}T00:00:00`).toLocaleString('en', { month: 'short' })}</span>
                  <strong>{Number(m.date.slice(8))}</strong>
                </div>
                <div className="grow">
                  <div className="clamp-1">{m.title}</div>
                  <div className="muted small">
                    <CalendarDays size={12} /> {relativeDue(m.date)}
                    {m.time ? ` · ${m.time}` : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <Link to="/assistant" className="ai-nudge">
            <Sparkles size={15} /> Ask the assistant to prepare a briefing for your next meeting
          </Link>
        </Card>
      </div>

      <div className="grid-3">
        <Card
          title="Top risks"
          actions={
            <Link to="/risks" className="link-arrow">
              Risk register <ArrowRight size={14} />
            </Link>
          }
        >
          <div className="list">
            {data.risks.map((r) => (
              <div key={r.id} className="list-item">
                <span className={`score score-${r.score >= 15 ? 'high' : r.score >= 9 ? 'mid' : 'low'}`}>{r.score}</span>
                <div className="grow">
                  <div className="clamp-1">{r.title}</div>
                  <div className="muted small">{r.owner}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card
          title="Initiatives needing attention"
          actions={
            <Link to="/strategy?tab=initiatives" className="link-arrow">
              All <ArrowRight size={14} />
            </Link>
          }
        >
          <div className="list">
            {data.initiatives.map((i) => (
              <div key={i.id} className="list-item col">
                <div className="row-between">
                  <span className="clamp-1">{i.title}</span>
                  <Status value={i.status} />
                </div>
                <div className="row gap">
                  <Progress value={i.progress} tone={i.status === 'Off track' ? 'critical' : i.status === 'At risk' ? 'warning' : undefined} />
                  <span className="muted small nowrap">{i.due_date ? `due ${shortDate(i.due_date)}` : ''}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card
          title="Scorecard"
          subtitle="Custom KPIs"
          actions={
            <Link to="/strategy?tab=kpis" className="link-arrow">
              All <ArrowRight size={14} />
            </Link>
          }
        >
          <div className="list">
            {data.customKpis.map((k) => (
              <div key={k.id} className="list-item">
                <div className="grow">
                  <div className="clamp-1">{k.name}</div>
                  <div className="muted small">
                    target {k.target}
                    {k.unit === 'percent' ? '%' : ''}
                  </div>
                </div>
                <strong>
                  {k.latest ? (k.unit === 'currency' ? money(k.latest.value) : `${Number(k.latest.value).toFixed(1)}${k.unit === 'percent' ? '%' : ''}`) : '—'}
                </strong>
                <Status value={k.onTarget ? 'On target' : 'Below target'} tone={k.onTarget ? 'good' : 'warning'} />
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="footer-cta">
        <FileBarChart size={16} /> Need the numbers for the board? <Link to="/reports">Open reports</Link> for daily, weekly, monthly, quarterly and yearly
        PDFs and CSVs.
      </div>
    </>
  );
}
