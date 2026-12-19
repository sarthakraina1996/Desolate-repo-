import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, FileUp, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, canWrite } from '../lib/auth.js';
import { useApi, notifyDataChanged } from '../lib/hooks.js';
import { METRICS, metric, money, int, shortDate, todayIso, monthIsPartial } from '../lib/format.js';
import { BarChart, LineChart, HBarChart } from '../components/charts.jsx';
import { Button, Card, Callout, ErrorBox, Field, LinkButton, Loading, Modal, PageHeader, Segmented, Tabs, useAction } from '../components/ui.jsx';

const GRAN = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
  { value: 'quarter', label: 'Quarterly' },
];
const PNL_ROWS = [
  ['revenue'], ['cogs'], ['grossProfit', true], ['grossMargin'], ['payroll'], ['marketing'], ['technology'], ['operations'], ['opex', true], ['ebitda', true], ['ebitdaMargin'],
  ['cash', true], ['netBurnMonthly'], ['runwayMonths'], ['customers', true], ['newCustomers'], ['churnRateMonthly'], ['leads'], ['leadConversion'], ['arpaMonthly'], ['cac'], ['ltvToCac'], ['cacPaybackMonths'], ['headcount'],
];
const CHART_METRICS = ['revenue', 'grossProfit', 'ebitda', 'opex', 'cash', 'customers', 'newCustomers', 'grossMargin', 'churnRateMonthly', 'cac', 'ltvToCac', 'headcount'];
const FLOW_METRICS = new Set(['revenue', 'grossProfit', 'ebitda', 'opex', 'newCustomers', 'cogs', 'payroll', 'marketing', 'technology', 'operations', 'leads']);

function Overview() {
  const [gran, setGran] = useState('month');
  const [m, setM] = useState('revenue');
  const { data, error, loading, reload } = useApi(`/financials/series?granularity=${gran}`);
  const rows = data?.rows || [];
  const def = METRICS[m];
  const fmt = (v) => (def.format === 'money' ? money(v, { decimals: 1 }) : metric(v, def.format));
  const chartRows = rows.map((r) => ({ ...r, label: gran === 'day' ? shortDate(r.key) : r.label.replace(/ (\d{2})(\d{2})$/, " '$2"), partial: gran === 'month' && monthIsPartial(r) }));
  const latest = rows.filter((r) => gran !== 'month' || !monthIsPartial(r)).at(-1);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  return (
    <>
      <div className="toolbar">
        <Segmented options={GRAN} value={gran} onChange={setGran} label="Granularity" />
        <select value={m} onChange={(e) => setM(e.target.value)} aria-label="Metric">
          {CHART_METRICS.map((k) => (
            <option key={k} value={k}>
              {METRICS[k].label}
            </option>
          ))}
        </select>
      </div>
      {loading && !data ? (
        <Loading />
      ) : (
        <>
          <div className="grid-2-1">
            <Card title={`${def.label}, ${GRAN.find((g) => g.value === gran).label.toLowerCase()}`}>
              {FLOW_METRICS.has(m) ? (
                <BarChart data={chartRows} series={[{ key: m, label: def.label }]} format={fmt} xLabel="Period" mutedKey="partial" />
              ) : (
                <LineChart data={chartRows} series={[{ key: m, label: def.label }]} format={fmt} xLabel="Period" area />
              )}
            </Card>
            <Card title="Where the money goes" subtitle={latest ? latest.label : ''}>
              {latest && (
                <HBarChart
                  data={[
                    { label: 'Cost of revenue', value: latest.cogs },
                    { label: 'Payroll', value: latest.payroll },
                    { label: 'Sales & marketing', value: latest.marketing },
                    { label: 'Technology & R&D', value: latest.technology },
                    { label: 'Operations & admin', value: latest.operations },
                  ]}
                  format={(v) => money(v)}
                  sub={(d) => ` · ${((d.value / (latest.cogs + latest.opex)) * 100).toFixed(0)}%`}
                />
              )}
              <p className="muted small top-gap">Share of total spend in the latest full period.</p>
            </Card>
          </div>
          <Card title="Profit and loss and key metrics" subtitle="Scroll sideways for earlier periods. Rates and balances are for the period end." pad={false}>
            <div className="table-wrap">
              <table className="table pnl">
                <thead>
                  <tr>
                    <th className="sticky">Metric</th>
                    {rows.map((r) => (
                      <th key={r.key} className="num">
                        {gran === 'day' ? shortDate(r.key) : r.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PNL_ROWS.map(([k, strong]) => (
                    <tr key={k} className={strong ? 'strong' : ''}>
                      <td className="sticky">{METRICS[k].label}</td>
                      {rows.map((r) => (
                        <td key={r.key} className={`num ${r[k] < 0 && METRICS[k].format === 'money' ? 'text-bad' : ''}`}>
                          {metric(r[k], METRICS[k].format)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  );
}

function fyBounds(asOf, fyStart) {
  const y = Number(asOf.slice(0, 4));
  const mth = Number(asOf.slice(5, 7));
  const startYear = mth >= fyStart ? y : y - 1;
  const months = [];
  for (let i = 0; i < 12; i++) {
    const mm = ((fyStart - 1 + i) % 12) + 1;
    const yy = startYear + Math.floor((fyStart - 1 + i) / 12);
    months.push(`${yy}-${String(mm).padStart(2, '0')}`);
  }
  return months;
}

const BUDGET_COLS = [
  ['revenue', 'Revenue'],
  ['cogs', 'Cost of revenue'],
  ['payroll', 'Payroll'],
  ['marketing', 'Sales & marketing'],
  ['technology', 'Technology & R&D'],
  ['operations', 'Operations & admin'],
  ['new_customers', 'New customers'],
];

function BudgetDialog({ month, row, onClose }) {
  const [v, setV] = useState(() => Object.fromEntries(BUDGET_COLS.map(([k]) => [k, row?.[k] != null ? Math.round(row[k]) : ''])));
  const [run, busy] = useAction();
  return (
    <Modal
      title={`Plan for ${month}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              if (await run(() => api.put(`/budget/${month}`, v), 'Budget saved.')) {
                notifyDataChanged();
                onClose();
              }
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="form-grid">
        {BUDGET_COLS.map(([k, label]) => (
          <Field key={k} label={label}>
            <input type="number" step="any" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
          </Field>
        ))}
      </div>
    </Modal>
  );
}

function Budget() {
  const { company, user } = useAuth();
  const budget = useApi('/budget');
  const asOf = useApi('/daily?start=1900-01-01&end=1900-01-01');
  const last = asOf.data?.last || todayIso();
  const months = useMemo(() => fyBounds(last, company.fy_start_month || 1), [last, company.fy_start_month]);
  const series = useApi(asOf.data ? `/financials/series?granularity=month&start=${months[0]}-01&end=${last}` : null);
  const [edit, setEdit] = useState(null);
  if (budget.loading || !series.data) return <Loading />;
  const plan = Object.fromEntries((budget.data || []).map((b) => [b.month, b]));
  const actual = Object.fromEntries(series.data.rows.map((r) => [r.key, r]));
  const rows = months.map((mo) => {
    const p = plan[mo];
    const a = actual[mo];
    const planOpex = p ? (p.payroll || 0) + (p.marketing || 0) + (p.technology || 0) + (p.operations || 0) : null;
    const planEbitda = p ? (p.revenue || 0) - (p.cogs || 0) - planOpex : null;
    return { mo, label: a?.label || mo, p, a, planOpex, planEbitda, full: a && !monthIsPartial(a) };
  });
  const chart = rows.map((r) => ({ label: r.label.replace(/ (\d{2})(\d{2})$/, " '$2"), plan: r.p?.revenue ?? null, actual: r.a?.revenue ?? null, partial: r.a && !r.full }));
  const ytd = rows.filter((r) => r.full);
  const sum = (arr, f) => arr.reduce((s, r) => s + (f(r) || 0), 0);
  const ytdRev = sum(ytd, (r) => r.a.revenue);
  const ytdPlan = sum(ytd, (r) => r.p?.revenue);

  return (
    <>
      <div className="stats three">
        <div className="stat">
          <div className="stat-label">Revenue, full months this year</div>
          <div className="stat-value">{money(ytdRev)}</div>
          <div className="stat-foot muted">plan {money(ytdPlan)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Variance to plan</div>
          <div className={`stat-value ${ytdRev >= ytdPlan ? 'text-good' : 'text-bad'}`}>{ytdPlan ? `${(((ytdRev - ytdPlan) / ytdPlan) * 100).toFixed(1)}%` : '—'}</div>
          <div className="stat-foot muted">{money(ytdRev - ytdPlan)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Full-year revenue plan</div>
          <div className="stat-value">{money(sum(rows, (r) => r.p?.revenue))}</div>
          <div className="stat-foot muted">{rows[0].label} to {rows[11].label}</div>
        </div>
      </div>
      <Card title="Revenue: plan vs actual" subtitle="The current month is to date and shown lighter.">
        <BarChart data={chart} series={[{ key: 'actual', label: 'Actual' }, { key: 'plan', label: 'Plan' }]} format={(v) => money(v, { decimals: 1 })} mutedKey="partial" xLabel="Month" />
      </Card>
      <Card title="Monthly plan" subtitle="Click a month to edit its plan." pad={false}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Month</th>
                <th className="num">Revenue plan</th>
                <th className="num">Actual</th>
                <th className="num">Variance</th>
                <th className="num">Opex plan</th>
                <th className="num">Actual</th>
                <th className="num">EBITDA plan</th>
                <th className="num">Actual</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const varPct = r.p?.revenue && r.a ? ((r.a.revenue - r.p.revenue) / r.p.revenue) * 100 : null;
                return (
                  <tr key={r.mo}>
                    <td>
                      {r.label}
                      {r.a && !r.full ? <span className="muted small"> (to date)</span> : ''}
                    </td>
                    <td className="num">{money(r.p?.revenue)}</td>
                    <td className="num">{r.a ? money(r.a.revenue) : '—'}</td>
                    <td className={`num ${varPct == null || !r.full ? '' : varPct >= 0 ? 'text-good' : 'text-bad'}`}>{varPct == null || !r.full ? '—' : `${varPct > 0 ? '+' : ''}${varPct.toFixed(1)}%`}</td>
                    <td className="num">{money(r.planOpex)}</td>
                    <td className="num">{r.a ? money(r.a.opex) : '—'}</td>
                    <td className="num">{money(r.planEbitda)}</td>
                    <td className="num">{r.a ? money(r.a.ebitda) : '—'}</td>
                    <td className="num">
                      {canWrite(user) && (
                        <button className="icon-btn small" onClick={() => setEdit(r)} aria-label={`Edit plan for ${r.label}`}>
                          <Pencil size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      {edit && (
        <BudgetDialog
          month={edit.mo}
          row={edit.p}
          onClose={() => {
            setEdit(null);
            budget.reload();
          }}
        />
      )}
    </>
  );
}

const DAY_FIELDS = [
  ['revenue', 'Revenue'], ['cogs', 'Cost of revenue'], ['payroll', 'Payroll'], ['marketing', 'Sales & marketing'], ['technology', 'Technology & R&D'], ['operations', 'Operations & admin'],
  ['financing', 'Financing in (equity/debt)'], ['leads', 'Leads'], ['new_customers', 'New customers'], ['churned_customers', 'Lost customers'], ['customers', 'Customers (end of day)'], ['headcount', 'Headcount'], ['cash', 'Cash balance'],
];

function DayDialog({ row, onClose }) {
  const [date, setDate] = useState(row?.date || todayIso());
  const [v, setV] = useState(() => Object.fromEntries(DAY_FIELDS.map(([k]) => [k, row?.[k] ?? ''])));
  const [run, busy] = useAction();
  return (
    <Modal
      title={row ? `Figures for ${shortDate(row.date)}` : 'Add a day'}
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              if (await run(() => api.put(`/daily/${date}`, v), 'Figures saved.')) {
                notifyDataChanged();
                onClose();
              }
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="form-grid three">
        <Field label="Date">
          <input type="date" value={date} disabled={!!row} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {DAY_FIELDS.map(([k, label]) => (
          <Field key={k} label={label}>
            <input type="number" step="any" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
          </Field>
        ))}
      </div>
      <p className="muted small">Money is in your company currency. Leave a field empty to keep it unchanged. Balances (customers, headcount, cash) are end-of-day values.</p>
    </Modal>
  );
}

function ImportDialog({ onClose }) {
  const [csv, setCsv] = useState('');
  const [run, busy] = useAction();
  const [result, setResult] = useState(null);
  return (
    <Modal
      title="Import figures from CSV"
      onClose={onClose}
      wide
      footer={
        <>
          <LinkButton href="/api/daily/template.csv" icon={Download} variant="ghost">
            Template
          </LinkButton>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button
            variant="primary"
            icon={Upload}
            loading={busy}
            disabled={!csv.trim()}
            onClick={async () => {
              const out = await run(() => api.post('/daily/import', { csv }), (o) => `Imported ${o.days} days${o.months ? ` (${o.months} monthly rows spread over days)` : ''}.`);
              if (out) {
                setResult(out);
                notifyDataChanged();
              }
            }}
          >
            Import
          </Button>
        </>
      }
    >
      <p>
        One row per <strong>day</strong> (date as YYYY-MM-DD) or per <strong>month</strong> (YYYY-MM; flows are spread evenly over the days). Columns can be
        in any order: revenue, cogs, payroll, marketing, technology, operations, financing, leads, new_customers, churned_customers, customers, headcount, cash.
        Existing days are updated.
      </p>
      <Field label="Choose a file or paste CSV" wide>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) setCsv(await f.text());
          }}
        />
      </Field>
      <textarea className="mono" rows={10} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={'date,revenue,cogs,payroll,...\n2026-11,35000000,9300000,...'} />
      {result && (
        <Callout tone="good">
          Imported {result.days} days. {result.skipped ? `${result.skipped} rows skipped.` : ''}
        </Callout>
      )}
    </Modal>
  );
}

function Data() {
  const { user } = useAuth();
  const [month, setMonth] = useState('');
  const range = month ? `?start=${month}-01&end=${month}-31` : '';
  const { data, loading, error, reload } = useApi(`/daily${range}`);
  const [edit, setEdit] = useState(null);
  const [importing, setImporting] = useState(false);
  const [run] = useAction();
  const write = canWrite(user);

  return (
    <>
      <div className="toolbar">
        <Field label="Month">
          <input type="month" value={month || data?.end?.slice(0, 7) || ''} onChange={(e) => setMonth(e.target.value)} />
        </Field>
        <div className="grow" />
        <LinkButton href="/api/daily/export.csv" icon={Download}>
          Export all (CSV)
        </LinkButton>
        {write && (
          <>
            <Button icon={FileUp} onClick={() => setImporting(true)}>
              Import CSV
            </Button>
            <Button variant="primary" icon={Plus} onClick={() => setEdit({})}>
              Add day
            </Button>
          </>
        )}
      </div>
      {data && (
        <p className="muted small">
          Data from {shortDate(data.first)} to {shortDate(data.last)}. Showing {shortDate(data.start)} – {shortDate(data.end)}.
        </p>
      )}
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? (
        <Loading />
      ) : (
        <Card pad={false}>
          <div className="table-wrap">
            <table className="table compact">
              <thead>
                <tr>
                  <th>Date</th>
                  {DAY_FIELDS.map(([k, l]) => (
                    <th key={k} className="num">
                      {l.replace(' (end of day)', '').replace(' (equity/debt)', '')}
                    </th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {data?.rows.map((r) => (
                  <tr key={r.date}>
                    <td className="nowrap">{shortDate(r.date)}</td>
                    {DAY_FIELDS.map(([k]) => (
                      <td key={k} className="num">
                        {['leads', 'new_customers', 'churned_customers', 'customers', 'headcount'].includes(k) ? int(r[k]) : money(r[k])}
                      </td>
                    ))}
                    <td className="num nowrap">
                      {write && (
                        <>
                          <button className="icon-btn small" onClick={() => setEdit(r)} aria-label={`Edit ${r.date}`}>
                            <Pencil size={14} />
                          </button>
                          <button
                            className="icon-btn small"
                            aria-label={`Delete ${r.date}`}
                            onClick={async () => {
                              if (!confirm(`Delete the figures for ${r.date}?`)) return;
                              await run(() => api.del(`/daily/${r.date}`), 'Day deleted.');
                              notifyDataChanged();
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data?.rows.length === 0 && <p className="muted pad">No figures for this range.</p>}
          </div>
        </Card>
      )}
      {edit && (
        <DayDialog
          row={edit.date ? edit : null}
          onClose={() => {
            setEdit(null);
            reload();
          }}
        />
      )}
      {importing && (
        <ImportDialog
          onClose={() => {
            setImporting(false);
            reload();
          }}
        />
      )}
    </>
  );
}

export default function Financials() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'overview';
  return (
    <>
      <PageHeader title="Financials" subtitle="Profit and loss, unit economics, plan vs actual and the figures behind them." />
      <Tabs
        tabs={[
          { id: 'overview', label: 'Performance' },
          { id: 'budget', label: 'Plan vs actual' },
          { id: 'data', label: 'Data' },
        ]}
        value={tab}
        onChange={(t) => setParams({ tab: t })}
      />
      {tab === 'overview' && <Overview />}
      {tab === 'budget' && <Budget />}
      {tab === 'data' && <Data />}
    </>
  );
}
