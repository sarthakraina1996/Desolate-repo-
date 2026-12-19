import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RotateCcw, Save, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, canWrite } from '../lib/auth.js';
import { useApi } from '../lib/hooks.js';
import { METRICS, metric, money, int } from '../lib/format.js';
import { LineChart } from '../components/charts.jsx';
import { Button, Callout, Card, ErrorBox, Field, Loading, PageHeader, Segmented, Tabs, useAction } from '../components/ui.jsx';
import { Stat } from '../components/Stat.jsx';

const FORECASTABLE = ['revenue', 'grossProfit', 'ebitda', 'opex', 'cash', 'customers', 'newCustomers', 'churnRateMonthly', 'arpaMonthly', 'headcount', 'leads'];
const METHOD_OPTS = [
  { value: 'auto', label: 'Best fit' },
  { value: 'seasonal', label: 'Seasonal' },
  { value: 'holt', label: 'Trend' },
  { value: 'linear', label: 'Straight line' },
];
const short = (label) => label.replace(/ (\d{2})(\d{2})$/, " '$2");

function ForecastTab() {
  const [m, setM] = useState('revenue');
  const [method, setMethod] = useState('auto');
  const [horizon, setHorizon] = useState(12);
  const { data, error, loading, reload } = useApi(`/forecast?metric=${m}&method=${method}&horizon=${horizon}`);
  const def = METRICS[m];
  const fmt = (v) => (def.format === 'money' ? money(v, { decimals: 1 }) : metric(v, def.format));
  const rows = useMemo(() => {
    if (!data) return [];
    const r = [
      ...data.history.map((h, i) => ({ label: short(h.label), actual: h.value, fitted: data.fitted?.[i] ?? null })),
      ...data.points.map((p) => ({ label: short(p.label), forecast: p.value, low: p.low, high: p.high })),
    ];
    const last = data.history.length - 1;
    if (last >= 0) r[last].forecast = r[last].actual;
    return r;
  }, [data]);

  return (
    <>
      <div className="toolbar">
        <select value={m} onChange={(e) => setM(e.target.value)} aria-label="Metric">
          {FORECASTABLE.map((k) => (
            <option key={k} value={k}>
              {METRICS[k].label}
            </option>
          ))}
        </select>
        <Segmented options={METHOD_OPTS} value={method} onChange={setMethod} label="Method" />
        <Segmented options={[{ value: 6, label: '6 mo' }, { value: 12, label: '12 mo' }, { value: 24, label: '24 mo' }]} value={horizon} onChange={setHorizon} label="Horizon" />
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? (
        <Loading />
      ) : data ? (
        <>
          <div className="stats four">
            <Stat label="Model" value={data.methodLabel} sub={method === 'auto' ? 'chosen by back-testing' : 'your choice'} />
            <Stat label="Typical error (MAPE)" value={`${data.mape}%`} sub="on the last 6 months, held out" />
            <Stat label={`${def.label} in ${data.points.at(-1)?.label}`} value={fmt(data.points.at(-1)?.value)} sub={`range ${fmt(data.points.at(-1)?.low)} – ${fmt(data.points.at(-1)?.high)}`} />
            {data.nextTwelveMonths != null && def.format === 'money' && ['revenue', 'grossProfit', 'ebitda', 'opex'].includes(m) ? (
              <Stat label="Next 12 months, total" value={money(data.nextTwelveMonths)} sub="sum of the monthly forecast" />
            ) : (
              <Stat label="Latest actual" value={fmt(data.history.at(-1)?.value)} sub={data.history.at(-1)?.label} />
            )}
          </div>
          <Card title={`${def.label}: history and forecast`} subtitle="Dashed line is the forecast; the shaded band is the 80% likely range. Only complete months are used.">
            <LineChart
              data={rows}
              height={300}
              series={[
                { key: 'actual', label: 'Actual' },
                { key: 'forecast', label: 'Forecast', dashed: true, color: 'var(--s2)' },
              ]}
              band={{ low: 'low', high: 'high', label: 'Likely range (80%)', color: 'var(--s2)' }}
              format={fmt}
              xLabel="Month"
            />
          </Card>
          <div className="grid-2">
            <Card title="How the models compared" subtitle="Average error when each model predicted the last 6 months from earlier data. Lower is better.">
              <div className="list">
                {Object.entries(data.errors || {})
                  .sort((a, b) => a[1] - b[1])
                  .map(([k, v]) => (
                    <div key={k} className="list-item">
                      <span className="grow">{METHOD_OPTS.find((o) => o.value === k)?.label || k}</span>
                      <strong>{Number.isFinite(v) ? `${v.toFixed(1)}%` : 'n/a'}</strong>
                      {k === Object.entries(data.errors).sort((a, b) => a[1] - b[1])[0][0] && <span className="badge badge-good">most accurate</span>}
                    </div>
                  ))}
              </div>
            </Card>
            <Card title="Forecast by month" pad={false}>
              <div className="table-wrap" style={{ maxHeight: 320 }}>
                <table className="table compact">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th className="num">Low</th>
                      <th className="num">Forecast</th>
                      <th className="num">High</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.points.map((p) => (
                      <tr key={p.key}>
                        <td>{p.label}</td>
                        <td className="num">{fmt(p.low)}</td>
                        <td className="num strong">{fmt(p.value)}</td>
                        <td className="num">{fmt(p.high)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      ) : null}
    </>
  );
}

const LEVERS = [
  { key: 'revenueGrowth', label: 'Revenue growth per month', unit: '%', min: -10, max: 20, step: 0.5 },
  { key: 'priceChange', label: 'Price change (one-off)', unit: '%', min: -30, max: 40, step: 1 },
  { key: 'churnShock', label: 'Extra churn per month', unit: '%', min: 0, max: 10, step: 0.5 },
  { key: 'grossMargin', label: 'Gross margin', unit: '%', min: 20, max: 95, step: 0.5 },
  { key: 'opexGrowth', label: 'Operating cost growth per month', unit: '%', min: -5, max: 10, step: 0.1 },
  { key: 'hiresPerMonth', label: 'Net hires per month', unit: '', min: -5, max: 20, step: 1 },
  { key: 'extraMonthlySpend', label: 'Extra monthly spend', unit: 'money', min: 0, max: 0, step: 100000 },
  { key: 'fundraiseAmount', label: 'Fundraise amount', unit: 'money', min: 0, max: 0, step: 1000000 },
  { key: 'fundraiseMonth', label: 'Fundraise in month', unit: '', min: 1, max: 24, step: 1 },
];

function baseParams(b) {
  return {
    months: 24,
    startRevenue: b.revenue,
    startOpex: b.opex,
    startCash: b.cash,
    startHeadcount: b.headcount,
    costPerHire: b.costPerHead,
    revenueGrowth: b.growth,
    priceChange: 0,
    churnShock: 0,
    grossMargin: b.grossMargin,
    opexGrowth: b.opexGrowth,
    hiresPerMonth: 0,
    extraMonthlySpend: 0,
    fundraiseAmount: 0,
    fundraiseMonth: 6,
  };
}

function monthName(startKey, i) {
  if (!startKey) return `Month ${i}`;
  const [y, mo] = startKey.split('-').map(Number);
  const d = new Date(y, mo - 1 + i, 1);
  return `${d.toLocaleString('en', { month: 'short' })} '${String(d.getFullYear()).slice(2)}`;
}

function ScenarioTab() {
  const { user } = useAuth();
  const baseline = useApi('/scenario/baseline');
  const saved = useApi('/records/scenarios');
  const [p, setP] = useState(null);
  const [base, setBase] = useState(null);
  const [out, setOut] = useState(null);
  const [name, setName] = useState('');
  const [run, busy] = useAction();

  useEffect(() => {
    if (baseline.data && !p) setP(baseParams(baseline.data));
  }, [baseline.data, p]);

  useEffect(() => {
    if (!baseline.data) return;
    api.post('/scenario/run', baseParams(baseline.data)).then(setBase).catch(() => {});
  }, [baseline.data]);

  useEffect(() => {
    if (!p) return undefined;
    const t = setTimeout(() => api.post('/scenario/run', p).then(setOut).catch(() => {}), 150);
    return () => clearTimeout(t);
  }, [p]);

  if (baseline.loading) return <Loading />;
  if (baseline.error) return <ErrorBox error={baseline.error} />;
  if (!baseline.data?.revenue)
    return <Callout tone="info">Add at least one full month of figures to model scenarios.</Callout>;
  if (!p || !out || !base) return <Loading />;

  const b = baseline.data;
  const moneyMax = (k) => (k === 'fundraiseAmount' ? Math.max(b.cash * 4, b.revenue * 24) : Math.max(b.opex * 0.5, 100000));
  const rows = out.months.map((mo, i) => ({
    label: monthName(b.month, mo.month),
    cash: mo.cash,
    baseCash: base.months[i]?.cash,
    revenue: mo.revenue,
    costs: mo.cogs + mo.opex,
    ebitda: mo.ebitda,
  }));
  const s = out.summary;
  const bs = base.summary;
  const set = (k, v) => setP({ ...p, [k]: v === '' ? '' : Number(v) });

  return (
    <div className="scenario">
      <Card
        title="Levers"
        subtitle={`Starting point: ${b.month ? monthName(b.month, 0) : 'latest month'} actuals`}
        actions={
          <Button size="small" variant="ghost" icon={RotateCcw} onClick={() => setP(baseParams(b))}>
            Reset
          </Button>
        }
      >
        <div className="levers">
          {LEVERS.map((l) => {
            const max = l.unit === 'money' ? moneyMax(l.key) : l.max;
            const val = p[l.key] ?? 0;
            return (
              <label key={l.key} className="lever">
                <span className="lever-head">
                  <span>{l.label}</span>
                  <strong>{l.unit === 'money' ? money(val) : `${val}${l.unit}`}</strong>
                </span>
                <input type="range" min={l.min} max={max} step={l.unit === 'money' ? Math.max(l.step, Math.round(max / 200 / l.step) * l.step) : l.step} value={val} onChange={(e) => set(l.key, e.target.value)} />
              </label>
            );
          })}
          <div className="form-grid">
            <Field label="Months to model">
              <select value={p.months} onChange={(e) => set('months', e.target.value)}>
                {[12, 18, 24, 36].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Cost per hire / month">
              <input type="number" value={p.costPerHire} onChange={(e) => set('costPerHire', e.target.value)} />
            </Field>
          </div>
        </div>
      </Card>
      <div className="scenario-out">
        <div className="stats four">
          <Stat
            label="Cash runs out"
            value={s.runwayEndsMonth ? monthName(b.month, s.runwayEndsMonth) : `Beyond ${p.months} mo`}
            sub={bs.runwayEndsMonth ? `baseline ${monthName(b.month, bs.runwayEndsMonth)}` : 'baseline: not within horizon'}
            good={s.runwayEndsMonth == null ? true : bs.runwayEndsMonth == null ? false : s.runwayEndsMonth >= bs.runwayEndsMonth}
          />
          <Stat label="Break-even" value={s.breakevenMonth ? monthName(b.month, s.breakevenMonth) : 'Not reached'} sub={bs.breakevenMonth ? `baseline ${monthName(b.month, bs.breakevenMonth)}` : 'baseline: not reached'} />
          <Stat label="Ending cash" value={money(s.endingCash)} sub={`baseline ${money(bs.endingCash)}`} />
          <Stat label="Ending annual run rate" value={money(s.endingRunRate)} sub={`${int(s.endingHeadcount)} people · baseline ${money(bs.endingRunRate)}`} />
        </div>
        <Card title="Cash balance" subtitle="Your scenario against the baseline (current trends continue).">
          <LineChart
            data={rows}
            series={[
              { key: 'cash', label: 'Scenario' },
              { key: 'baseCash', label: 'Baseline', dashed: true },
            ]}
            format={(v) => money(v, { decimals: 1 })}
            zero
            xLabel="Month"
          />
        </Card>
        <Card title="Revenue vs total costs" subtitle="Where the lines cross, the business breaks even.">
          <LineChart
            data={rows}
            series={[
              { key: 'revenue', label: 'Revenue' },
              { key: 'costs', label: 'Total costs', color: 'var(--s2)' },
            ]}
            format={(v) => money(v, { decimals: 1 })}
            xLabel="Month"
          />
        </Card>
        {canWrite(user) && (
          <Card title="Saved scenarios">
            <div className="row gap wrap">
              <input placeholder="Name this scenario" value={name} onChange={(e) => setName(e.target.value)} />
              <Button
                icon={Save}
                loading={busy}
                disabled={!name.trim()}
                onClick={async () => {
                  if (await run(() => api.post('/records/scenarios', { name, params: p, notes: `Runway ${s.runwayEndsMonth ? `ends month ${s.runwayEndsMonth}` : 'beyond horizon'}; ending cash ${money(s.endingCash)}` }), 'Scenario saved.')) {
                    setName('');
                    saved.reload();
                  }
                }}
              >
                Save
              </Button>
            </div>
            <div className="list top-gap">
              {(saved.data || []).map((sc) => (
                <div key={sc.id} className="list-item">
                  <button className="link grow left" onClick={() => setP({ ...baseParams(b), ...(typeof sc.params === 'string' ? JSON.parse(sc.params) : sc.params) })}>
                    {sc.name}
                  </button>
                  <span className="muted small">{sc.notes}</span>
                  <button
                    className="icon-btn small"
                    aria-label={`Delete ${sc.name}`}
                    onClick={async () => {
                      await run(() => api.del(`/records/scenarios/${sc.id}`));
                      saved.reload();
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              {saved.data?.length === 0 && <p className="muted small">No saved scenarios yet. The assistant can also save scenarios for you.</p>}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

export default function Forecast() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'forecast';
  return (
    <>
      <PageHeader title="Forecast & scenarios" subtitle="Statistical forecasts with honest error bars, and a driver-based model to test decisions before you make them." />
      <Tabs
        tabs={[
          { id: 'forecast', label: 'Forecast' },
          { id: 'scenario', label: 'Scenario planner' },
        ]}
        value={tab}
        onChange={(t) => setParams({ tab: t })}
      />
      {tab === 'forecast' ? <ForecastTab /> : <ScenarioTab />}
    </>
  );
}
