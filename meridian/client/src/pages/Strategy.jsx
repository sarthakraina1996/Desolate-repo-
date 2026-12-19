import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarClock, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, canWrite } from '../lib/auth.js';
import { useApi, notifyDataChanged } from '../lib/hooks.js';
import { money, shortDate, todayIso } from '../lib/format.js';
import { Sparkline } from '../components/charts.jsx';
import { useCrud } from '../components/useCrud.jsx';
import { Button, Card, Empty, Field, Loading, Modal, PageHeader, Progress, Status, Tabs, useAction } from '../components/ui.jsx';

function EditButtons({ onEdit, onDelete, label }) {
  return (
    <span className="row-actions">
      <button className="icon-btn small" onClick={onEdit} aria-label={`Edit ${label}`}>
        <Pencil size={14} />
      </button>
      <button className="icon-btn small" onClick={onDelete} aria-label={`Delete ${label}`}>
        <Trash2 size={14} />
      </button>
    </span>
  );
}

function Okrs({ write }) {
  const objectives = useApi('/objectives');
  const crud = useCrud('objectives');
  if (objectives.loading && !objectives.data) return <Loading />;
  return (
    <>
      <div className="toolbar">
        <p className="muted grow">Objectives say where we are going; key results prove we got there. Progress is measured from start value to target.</p>
        {write && (
          <Button variant="primary" icon={Plus} onClick={() => crud.open()}>
            New objective
          </Button>
        )}
      </div>
      {objectives.data?.length === 0 && <Empty title="No objectives yet">Add 3–5 objectives for the quarter, or ask the assistant to draft OKRs from your strategy.</Empty>}
      <div className="okrs">
        {(objectives.data || []).map((o) => (
          <Card
            key={o.id}
            title={o.title}
            subtitle={[o.period, o.owner].filter(Boolean).join(' · ')}
            actions={
              <>
                <Status value={o.status} />
                {write && <EditButtons label={o.title} onEdit={() => crud.open(o)} onDelete={() => crud.remove(o)} />}
              </>
            }
          >
            {o.description && <p className="muted">{o.description}</p>}
            <div className="row gap okr-progress">
              <Progress value={o.progress} />
              <strong>{o.progress}%</strong>
            </div>
            <table className="table compact kr-table">
              <tbody>
                {o.keyResults.map((k) => (
                  <tr key={k.id}>
                    <td>{k.title}</td>
                    <td className="num nowrap muted">
                      {k.start_value ?? 0} → <strong className="text">{k.current ?? 0}</strong> / {k.target} {k.unit || ''}
                    </td>
                    <td style={{ width: 120 }}>
                      <Progress value={k.progress} />
                    </td>
                    <td className="num nowrap">
                      {write && <EditButtons label={k.title} onEdit={() => crud.open(k, {}, 'key_results')} onDelete={() => crud.remove(k, k.title, 'key_results')} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {write && (
              <button className="link small" onClick={() => crud.open({}, { objective_id: o.id }, 'key_results', 'New key result')}>
                <Plus size={13} /> Add key result
              </button>
            )}
          </Card>
        ))}
      </div>
      {crud.form}
    </>
  );
}

function Initiatives({ write }) {
  const crud = useCrud('initiatives');
  const [filter, setFilter] = useState('active');
  if (crud.loading && !crud.data) return <Loading />;
  const rows = (crud.data || []).filter((i) => (filter === 'active' ? i.status !== 'Done' : filter === 'attention' ? ['At risk', 'Off track'].includes(i.status) : true));
  return (
    <>
      <div className="toolbar">
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter">
          <option value="active">Active</option>
          <option value="attention">Needs attention</option>
          <option value="all">All</option>
        </select>
        <div className="grow" />
        {write && (
          <Button variant="primary" icon={Plus} onClick={() => crud.open()}>
            New initiative
          </Button>
        )}
      </div>
      <Card pad={false}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Initiative</th>
                <th>Pillar</th>
                <th>Owner</th>
                <th>Status</th>
                <th>Progress</th>
                <th>Due</th>
                <th className="num">Spent / budget</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.id}>
                  <td>
                    <strong>{i.title}</strong>
                    {i.description && <div className="muted small clamp-2">{i.description}</div>}
                  </td>
                  <td>{i.pillar}</td>
                  <td className="nowrap">{i.owner}</td>
                  <td>
                    <Status value={i.status} />
                  </td>
                  <td style={{ minWidth: 110 }}>
                    <div className="row gap">
                      <Progress value={i.progress} tone={i.status === 'Off track' ? 'critical' : i.status === 'At risk' ? 'warning' : undefined} />
                      <span className="small">{i.progress ?? 0}%</span>
                    </div>
                  </td>
                  <td className={`nowrap ${i.due_date && i.due_date < todayIso() && i.status !== 'Done' ? 'text-bad' : ''}`}>{shortDate(i.due_date)}</td>
                  <td className="num nowrap">
                    {i.budget ? (
                      <>
                        {money(i.spent || 0)} / {money(i.budget)}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="num">{write && <EditButtons label={i.title} onEdit={() => crud.open(i)} onDelete={() => crud.remove(i)} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="muted pad">Nothing here.</p>}
        </div>
      </Card>
      {crud.form}
    </>
  );
}

const QUADRANTS = [
  { kind: 'S', title: 'Strengths', sub: 'Internal advantages to build on' },
  { kind: 'W', title: 'Weaknesses', sub: 'Internal gaps to fix or work around' },
  { kind: 'O', title: 'Opportunities', sub: 'External openings to pursue' },
  { kind: 'T', title: 'Threats', sub: 'External forces to defend against' },
];

function Swot({ write }) {
  const crud = useCrud('swot');
  const [run] = useAction();
  const [adding, setAdding] = useState({});
  if (crud.loading && !crud.data) return <Loading />;
  const add = async (kind) => {
    const text = (adding[kind] || '').trim();
    if (!text) return;
    if (await run(() => api.post('/records/swot', { kind, text }))) {
      setAdding({ ...adding, [kind]: '' });
      notifyDataChanged();
    }
  };
  return (
    <>
      <div className="toolbar">
        <p className="muted grow">Keep this current. The assistant uses it, with the TOWS method, to suggest strategic moves that pair strengths with opportunities.</p>
        <Link className="btn" to={`/assistant?q=${encodeURIComponent('Use our SWOT and the TOWS method to recommend our 3 most important strategic moves for the next 12 months.')}`}>
          <Sparkles size={15} /> <span>Turn SWOT into strategy</span>
        </Link>
      </div>
      <div className="swot">
        {QUADRANTS.map((q) => (
          <Card key={q.kind} title={q.title} subtitle={q.sub} className={`swot-${q.kind}`}>
            <ul className="swot-list">
              {(crud.data || [])
                .filter((i) => i.kind === q.kind)
                .map((i) => (
                  <li key={i.id}>
                    <span>{i.text}</span>
                    {write && (
                      <button className="icon-btn small" onClick={() => crud.remove(i, 'this item')} aria-label="Delete item">
                        <Trash2 size={13} />
                      </button>
                    )}
                  </li>
                ))}
            </ul>
            {write && (
              <form
                className="row gap"
                onSubmit={(e) => {
                  e.preventDefault();
                  add(q.kind);
                }}
              >
                <input placeholder={`Add a ${q.title.toLowerCase().replace(/s$/, '').replace(/ie$/, 'y')}`} value={adding[q.kind] || ''} onChange={(e) => setAdding({ ...adding, [q.kind]: e.target.value })} />
                <Button type="submit" size="small" icon={Plus} aria-label="Add" />
              </form>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}

function Decisions({ write }) {
  const crud = useCrud('decisions');
  if (crud.loading && !crud.data) return <Loading />;
  const today = todayIso();
  return (
    <>
      <div className="toolbar">
        <p className="muted grow">A decision log keeps the reasoning, not just the outcome. Set a review date and check whether the decision worked.</p>
        {write && (
          <Button variant="primary" icon={Plus} onClick={() => crud.open()}>
            Log a decision
          </Button>
        )}
      </div>
      <div className="decisions">
        {(crud.data || []).map((d) => {
          const due = d.review_date && d.review_date <= today && d.status !== 'Reviewed';
          return (
            <Card
              key={d.id}
              title={d.title}
              subtitle={`${shortDate(d.date)}${d.owner ? ` · ${d.owner}` : ''}`}
              actions={
                <>
                  <Status value={d.status} />
                  {write && <EditButtons label={d.title} onEdit={() => crud.open(d)} onDelete={() => crud.remove(d)} />}
                </>
              }
            >
              <dl className="dl">
                {d.context && (
                  <>
                    <dt>Context</dt>
                    <dd>{d.context}</dd>
                  </>
                )}
                {d.decision && (
                  <>
                    <dt>Decision</dt>
                    <dd>{d.decision}</dd>
                  </>
                )}
                {d.rationale && (
                  <>
                    <dt>Why</dt>
                    <dd>{d.rationale}</dd>
                  </>
                )}
                {d.alternatives && (
                  <>
                    <dt>Alternatives</dt>
                    <dd>{d.alternatives}</dd>
                  </>
                )}
                {d.outcome && (
                  <>
                    <dt>Outcome</dt>
                    <dd>{d.outcome}</dd>
                  </>
                )}
              </dl>
              {d.review_date && (
                <div className={`small ${due ? 'text-warn' : 'muted'}`}>
                  <CalendarClock size={13} /> {due ? 'Review due' : 'Review'} {shortDate(d.review_date)}
                </div>
              )}
            </Card>
          );
        })}
      </div>
      {crud.form}
    </>
  );
}

function KpiValueDialog({ kpi, onClose }) {
  const [date, setDate] = useState(todayIso());
  const [value, setValue] = useState('');
  const [run, busy] = useAction();
  return (
    <Modal
      title={`Record ${kpi.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              if (await run(() => api.post(`/kpis/${kpi.id}/values`, { date, value: Number(value) }), 'Value recorded.')) {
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
        <Field label="Date">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={`Value${kpi.unit === 'percent' ? ' (%)' : ''}`}>
          <input type="number" step="any" value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function Kpis({ write }) {
  const kpis = useApi('/kpis');
  const crud = useCrud('kpis');
  const [recording, setRecording] = useState(null);
  if (kpis.loading && !kpis.data) return <Loading />;
  const fmt = (k, v) => (v == null ? '—' : k.unit === 'currency' ? money(v) : `${Number(v).toLocaleString(undefined, { maximumFractionDigits: 1 })}${k.unit === 'percent' ? '%' : ''}`);
  return (
    <>
      <div className="toolbar">
        <p className="muted grow">Your own scorecard beyond the financials: AI adoption, NPS, delivery, people. Record values weekly or monthly.</p>
        {write && (
          <Button variant="primary" icon={Plus} onClick={() => crud.open()}>
            New KPI
          </Button>
        )}
      </div>
      <div className="kpi-grid">
        {(kpis.data || []).map((k) => (
          <Card
            key={k.id}
            title={k.name}
            subtitle={k.category}
            actions={write && <EditButtons label={k.name} onEdit={() => crud.open(k)} onDelete={() => crud.remove(k, k.name)} />}
          >
            <div className="row-between">
              <div>
                <div className="stat-value">{fmt(k, k.latest?.value)}</div>
                <div className="muted small">
                  target {fmt(k, k.target)} · {k.direction === 'down' ? 'lower is better' : 'higher is better'}
                </div>
              </div>
              <Sparkline values={k.values.map((v) => v.value)} width={120} height={36} label={`${k.name} trend`} />
            </div>
            <div className="row-between top-gap">
              <Status value={k.onTarget ? 'On target' : 'Below target'} tone={k.onTarget ? 'good' : 'warning'} />
              {write && (
                <button className="link small" onClick={() => setRecording(k)}>
                  Record value
                </button>
              )}
            </div>
            {k.description && <p className="muted small top-gap">{k.description}</p>}
          </Card>
        ))}
      </div>
      {crud.form}
      {recording && <KpiValueDialog kpi={recording} onClose={() => setRecording(null)} />}
    </>
  );
}

export default function Strategy() {
  const { user, company } = useAuth();
  const write = canWrite(user);
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'okrs';
  return (
    <>
      <PageHeader title="Strategy & OKRs" subtitle={company?.vision ? `Vision: ${company.vision}` : 'Objectives, initiatives, SWOT, decisions and your KPI scorecard.'} />
      <Tabs
        tabs={[
          { id: 'okrs', label: 'OKRs' },
          { id: 'initiatives', label: 'Initiatives' },
          { id: 'swot', label: 'SWOT' },
          { id: 'decisions', label: 'Decision log' },
          { id: 'kpis', label: 'KPI scorecard' },
        ]}
        value={tab}
        onChange={(t) => setParams({ tab: t })}
      />
      {tab === 'okrs' && <Okrs write={write} />}
      {tab === 'initiatives' && <Initiatives write={write} />}
      {tab === 'swot' && <Swot write={write} />}
      {tab === 'decisions' && <Decisions write={write} />}
      {tab === 'kpis' && <Kpis write={write} />}
    </>
  );
}
