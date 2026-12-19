import { Plus } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, canWrite } from '../lib/auth.js';
import { useApi, notifyDataChanged } from '../lib/hooks.js';
import { money, metric, pct, shortDate, todayIso, monthIsPartial } from '../lib/format.js';
import { BarChart, LineChart } from '../components/charts.jsx';
import { useCrud } from '../components/useCrud.jsx';
import { Button, Card, Loading, PageHeader, useAction } from '../components/ui.jsx';
import { Stat } from '../components/Stat.jsx';

const STAGES = ['Lead', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'];

export default function Growth() {
  const { user } = useAuth();
  const write = canWrite(user);
  const deals = useCrud('deals');
  const series = useApi('/financials/series?granularity=month');
  const [run] = useAction();

  const all = deals.data || [];
  const open = all.filter((d) => !['Won', 'Lost'].includes(d.stage));
  const won = all.filter((d) => d.stage === 'Won');
  const lost = all.filter((d) => d.stage === 'Lost');
  const openValue = open.reduce((s, d) => s + (d.value || 0), 0);
  const weighted = open.reduce((s, d) => s + ((d.value || 0) * (d.probability ?? 0)) / 100, 0);
  const winRate = won.length + lost.length ? (won.length / (won.length + lost.length)) * 100 : null;
  const rows = (series.data?.rows || []).map((r) => ({ ...r, label: r.label.replace(/ (\d{2})(\d{2})$/, " '$2"), partial: monthIsPartial(r) }));
  const full = rows.filter((r) => !r.partial);
  const last = full.at(-1);
  const today = todayIso();

  const move = async (d, stage) => {
    if (await run(() => api.put(`/records/deals/${d.id}`, { stage }), `Moved to ${stage}.`)) notifyDataChanged();
  };

  return (
    <>
      <PageHeader
        title="Growth & pipeline"
        subtitle="Deals, customers and unit economics."
        actions={
          write && (
            <Button variant="primary" icon={Plus} onClick={() => deals.open()}>
              New deal
            </Button>
          )
        }
      />
      <div className="stats four">
        <Stat label="Open pipeline" value={money(openValue)} sub={`${open.length} deals`} />
        <Stat label="Weighted pipeline" value={money(weighted)} sub="value × probability" />
        <Stat label="Win rate" value={winRate == null ? '—' : pct(winRate, 0)} sub={`${won.length} won · ${lost.length} lost`} />
        <Stat label="Slipping" value={String(open.filter((d) => d.close_date && d.close_date < today).length)} sub="open deals past their close date" />
      </div>

      {deals.loading && !deals.data ? (
        <Loading />
      ) : (
        <div className="kanban">
          {STAGES.map((st) => {
            const items = all.filter((d) => d.stage === st);
            return (
              <div key={st} className={`kanban-col stage-${st.toLowerCase()}`}>
                <div className="kanban-head">
                  <strong>{st}</strong>
                  <span className="muted small">
                    {items.length} · {money(items.reduce((s, d) => s + (d.value || 0), 0))}
                  </span>
                </div>
                {items.map((d) => (
                  <div key={d.id} className="deal" onDoubleClick={() => write && deals.open(d)}>
                    <strong className="clamp-2" title={d.account || d.name}>{d.account || d.name}</strong>
                    <div className="row-between small">
                      <span className="muted clamp-1">{d.name}</span>
                      <strong className="nowrap">{money(d.value)}</strong>
                    </div>
                    <div className="row-between small top-gap">
                      <span className={d.close_date && d.close_date < today && !['Won', 'Lost'].includes(st) ? 'text-bad' : 'muted'}>
                        {d.close_date ? shortDate(d.close_date) : 'no date'}
                        {d.owner ? ` · ${d.owner.split(' ')[0]}` : ''}
                      </span>
                      <span className="muted">{d.probability ?? 0}%</span>
                    </div>
                    {write && (
                      <div className="deal-actions">
                        <select value={d.stage} onChange={(e) => move(d, e.target.value)} aria-label={`Stage of ${d.name}`}>
                          {STAGES.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                        <button className="link small" onClick={() => deals.open(d)}>
                          Edit
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {series.data && (
        <>
          <div className="stats four">
            <Stat label="CAC" value={money(last?.cac)} sub={last?.label} />
            <Stat label="Customer lifetime value" value={money(last?.ltv)} sub="gross-margin basis" />
            <Stat label="LTV : CAC" value={metric(last?.ltvToCac, 'ratio')} sub="healthy is 3x or more" good={last?.ltvToCac == null ? null : last.ltvToCac >= 3} />
            <Stat label="CAC payback" value={metric(last?.cacPaybackMonths, 'months')} sub="healthy is under 18 months" good={last?.cacPaybackMonths == null ? null : last.cacPaybackMonths <= 18} />
          </div>
          <div className="grid-2">
            <Card title="Customers won and lost" subtitle="The latest month is to date and shown lighter.">
              <BarChart
                data={rows}
                series={[
                  { key: 'newCustomers', label: 'Won' },
                  { key: 'churnedCustomers', label: 'Lost' },
                ]}
                format={(v) => Math.round(v).toLocaleString()}
                mutedKey="partial"
                xLabel="Month"
              />
            </Card>
            <Card title="Monthly churn rate" subtitle="Share of customers lost each month.">
              <LineChart data={full} series={[{ key: 'churnRateMonthly', label: 'Churn' }]} format={(v) => pct(v)} zero xLabel="Month" />
            </Card>
          </div>
        </>
      )}
      {deals.form}
    </>
  );
}
