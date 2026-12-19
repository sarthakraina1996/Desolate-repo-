import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Sparkles } from 'lucide-react';
import { useAuth, canWrite } from '../lib/auth.js';
import { shortDate, todayIso } from '../lib/format.js';
import { RiskMatrix } from '../components/charts.jsx';
import { useCrud } from '../components/useCrud.jsx';
import { Button, Card, Loading, PageHeader, Status } from '../components/ui.jsx';

export default function Risks() {
  const { user } = useAuth();
  const write = canWrite(user);
  const crud = useCrud('risks');
  const [showClosed, setShowClosed] = useState(false);
  if (crud.loading && !crud.data) return <Loading />;
  const all = crud.data || [];
  const live = all.filter((r) => r.status !== 'Closed');
  const rows = showClosed ? all : live;
  const today = todayIso();
  return (
    <>
      <PageHeader
        title="Risks"
        subtitle="Score each risk by likelihood and impact (1–5). Scores of 15 or more need a named owner and an active plan."
        actions={
          <>
            <Link className="btn" to={`/assistant?q=${encodeURIComponent('Review our risk register. Which risks are under-managed, what is missing given our market and financials, and what should we do this month?')}`}>
              <Sparkles size={15} /> <span>Review with AI</span>
            </Link>
            {write && (
              <Button variant="primary" icon={Plus} onClick={() => crud.open()}>
                Add risk
              </Button>
            )}
          </>
        }
      />
      <div className="grid-1-2">
        <Card title="Heat map" subtitle={`${live.length} open risks`}>
          <RiskMatrix risks={live} onSelect={(r) => write && crud.open(r)} />
        </Card>
        <Card
          title="Register"
          pad={false}
          actions={
            <label className="check-label">
              <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Show closed
            </label>
          }
        >
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th className="num">Score</th>
                  <th>Risk</th>
                  <th>Owner</th>
                  <th>Status</th>
                  <th>Review</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const score = r.likelihood * r.impact;
                  return (
                    <tr key={r.id}>
                      <td className="num">
                        <span className={`score score-${score >= 15 ? 'high' : score >= 9 ? 'mid' : 'low'}`} title={`Likelihood ${r.likelihood} × impact ${r.impact}`}>
                          {score}
                        </span>
                      </td>
                      <td>
                        <strong>{r.title}</strong>
                        <div className="muted small">{r.category}</div>
                        {r.mitigation && <div className="small clamp-2">Plan: {r.mitigation}</div>}
                      </td>
                      <td className="nowrap">{r.owner}</td>
                      <td>
                        <Status value={r.status} />
                      </td>
                      <td className={`nowrap small ${r.review_date && r.review_date < today && r.status !== 'Closed' ? 'text-bad' : ''}`}>{shortDate(r.review_date)}</td>
                      <td className="num nowrap">
                        {write && (
                          <>
                            <button className="link small" onClick={() => crud.open(r)}>
                              Edit
                            </button>{' '}
                            <button className="link small danger" onClick={() => crud.remove(r)}>
                              Delete
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      {crud.form}
    </>
  );
}
