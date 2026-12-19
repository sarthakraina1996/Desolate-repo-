import { useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Archive, Download, ExternalLink, FileSpreadsheet, Sparkles } from 'lucide-react';
import { api, inArtifact } from '../lib/api.js';
import { useAuth, canWrite } from '../lib/auth.js';
import { useApi } from '../lib/hooks.js';
import { metric, money, signed, shortDate } from '../lib/format.js';
import { BarChart } from '../components/charts.jsx';
import { Button, Callout, Card, ErrorBox, LinkButton, Loading, PageHeader, Progress, Segmented, Status, useAction } from '../components/ui.jsx';
import { Alerts } from './Dashboard.jsx';

const TYPES = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly', label: 'Yearly' },
];
const TYPE_LABEL = Object.fromEntries(TYPES.map((t) => [t.value, t.label]));

function Delta({ v, good }) {
  if (v == null) return <span className="muted">—</span>;
  return <span className={good == null ? '' : good ? 'text-good' : 'text-bad'}>{signed(v)}</span>;
}

function ReportView({ r, onNarrative, ai, canEdit }) {
  const [run, busy] = useAction();
  const narrative = r.savedNarrative?.narrative || r.narrative;
  const fmt = (v) => money(v, { decimals: 1 });
  return (
    <div className="report">
      <div className="report-cover">
        <div className="kicker">{r.company}</div>
        <h2>
          {r.title}: {r.period.label}
        </h2>
        <div className="muted">
          {shortDate(r.period.start)} – {shortDate(r.period.end)}
          {!r.complete && r.hasData ? ` · in progress, data to ${shortDate(r.dataTo)}` : ''} · compared with {r.comparison.previous} and {r.comparison.yearAgo}
        </div>
      </div>

      {!r.hasData ? (
        <Callout tone="info">There are no figures for this period yet.</Callout>
      ) : (
        <>
          <Card
            title="Executive summary"
            subtitle={r.savedNarrative ? `Written with AI on ${shortDate(r.savedNarrative.generated_at?.slice(0, 10))}` : 'Generated from the figures'}
            actions={
              ai && canEdit ? (
                <Button size="small" icon={Sparkles} loading={busy} onClick={() => run(() => api.post(`/reports/${r.type}/${r.key}/narrative`), 'Summary written and saved with the report.').then((o) => o && onNarrative())}>
                  {r.savedNarrative ? 'Rewrite with AI' : 'Write with AI'}
                </Button>
              ) : null
            }
          >
            {narrative.split(/\n\n+/).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </Card>

          <div className="stats">
            {r.kpis.slice(0, 8).map((k) => (
              <div className="stat" key={k.key}>
                <div className="stat-label">{k.label}</div>
                <div className="stat-value">{metric(k.value, k.format)}</div>
                <div className="stat-foot small">
                  <Delta v={k.change} good={k.good} /> <span className="muted">vs prev</span>
                  {k.yoy != null && (
                    <>
                      {' · '}
                      <Delta v={k.yoy} good={null} /> <span className="muted">YoY</span>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="grid-2-1">
            <Card title="Highlights">
              <ul className="bullets">
                {r.highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </Card>
            <Card title="Watch list">
              {r.alerts.length ? <Alerts alerts={r.alerts} /> : <p className="muted">Nothing flagged.</p>}
            </Card>
          </div>

          <Card title="Profit and loss" pad={false}>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Line</th>
                    <th className="num">{r.period.label}</th>
                    <th className="num">{r.comparison.previous}</th>
                    <th className="num">Change</th>
                    <th className="num">{r.comparison.yearAgo}</th>
                    <th className="num">Plan</th>
                    <th className="num">vs plan</th>
                  </tr>
                </thead>
                <tbody>
                  {r.pnl.map((l) => {
                    const isPct = /margin/i.test(l.label);
                    const f = (v) => (isPct ? metric(v, 'pct') : money(v));
                    const costLine = ['cogs', 'payroll', 'marketing', 'technology', 'operations', 'opex'].includes(l.key);
                    return (
                      <tr key={l.key} className={['grossProfit', 'ebitda', 'revenue'].includes(l.key) ? 'strong' : ''}>
                        <td>{l.label}</td>
                        <td className="num">{f(l.current)}</td>
                        <td className="num">{f(l.previous)}</td>
                        <td className="num">
                          <Delta v={l.change} good={l.change == null || isPct ? null : costLine ? l.change <= 0 : l.change >= 0} />
                        </td>
                        <td className="num">{f(l.yearAgo)}</td>
                        <td className="num">{l.plan == null ? '—' : f(l.plan)}</td>
                        <td className={`num ${l.variance == null ? '' : (costLine ? l.variance <= 0 : l.variance >= 0) ? 'text-good' : 'text-bad'}`}>
                          {l.variance == null ? '—' : money(l.variance)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {r.trend?.points?.length > 1 && (
            <Card title={r.trend.title}>
              <BarChart
                data={r.trend.points}
                series={[
                  { key: 'revenue', label: 'Revenue' },
                  { key: 'ebitda', label: 'EBITDA' },
                ]}
                format={fmt}
                highlightLast
              />
            </Card>
          )}

          <div className="grid-2">
            <Card title="Objectives">
              <div className="list">
                {r.okrs.map((o) => (
                  <div key={o.title} className="list-item col">
                    <div className="row-between">
                      <span>{o.title}</span>
                      <Status value={o.status} />
                    </div>
                    <div className="row gap">
                      <Progress value={o.progress} />
                      <span className="muted small">{o.progress}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            <Card title="Initiatives">
              <div className="list">
                {r.initiatives.map((i) => (
                  <div key={i.title} className="list-item">
                    <span className="grow clamp-1">{i.title}</span>
                    <span className="muted small">{i.progress}%</span>
                    <Status value={i.status} />
                  </div>
                ))}
              </div>
            </Card>
            <Card title="Top risks">
              <div className="list">
                {r.risks.map((x) => (
                  <div key={x.title} className="list-item">
                    <span className={`score score-${x.score >= 15 ? 'high' : x.score >= 9 ? 'mid' : 'low'}`}>{x.score}</span>
                    <span className="grow">{x.title}</span>
                  </div>
                ))}
              </div>
            </Card>
            <Card title="Decisions in the period">
              {r.decisions.length === 0 ? (
                <p className="muted">No decisions logged in this period.</p>
              ) : (
                <div className="list">
                  {r.decisions.map((d) => (
                    <div key={d.title} className="list-item col">
                      <strong>{d.title}</strong>
                      <span className="muted small">
                        {shortDate(d.date)} · {d.owner}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {r.forecast?.points?.length > 0 && (
            <Card title="Revenue outlook" subtitle={`${r.forecast.method}, typical error ${r.forecast.mape}%`} pad={false}>
              <div className="table-wrap">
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
                    {r.forecast.points.map((p) => (
                      <tr key={p.label}>
                        <td>{p.label}</td>
                        <td className="num">{money(p.low)}</td>
                        <td className="num strong">{money(p.value)}</td>
                        <td className="num">{money(p.high)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

export default function Reports() {
  const { user, ai } = useAuth();
  const [params, setParams] = useSearchParams();
  const type = params.get('type') || 'monthly';
  const periods = useApi(`/reports/periods?type=${type}`);
  const key = params.get('key') || periods.data?.find((p) => p.complete)?.key || periods.data?.[0]?.key;
  const report = useApi(key ? `/reports/${type}/${key}` : null);
  const archive = useApi('/reports/archive');

  useEffect(() => {
    if (!params.get('key') && key) setParams({ type, key }, { replace: true });
  }, [key, params, setParams, type]);

  const base = `/api/reports/${type}/${key}`;
  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Board-ready reports for any day, week, month, quarter or year. Download as PDF, or CSV for your own analysis."
        actions={
          key && (
            <>
              <LinkButton href={`${base}/csv`} icon={FileSpreadsheet}>
                CSV
              </LinkButton>
              {!inArtifact() && (
                <a className="btn" href={`${base}/pdf?inline=1`} target="_blank" rel="noreferrer">
                  <ExternalLink size={15} /> <span>View PDF</span>
                </a>
              )}
              <LinkButton href={`${base}/pdf`} icon={Download} variant="primary">
                Download PDF
              </LinkButton>
            </>
          )
        }
      />
      <div className="toolbar">
        <Segmented options={TYPES} value={type} onChange={(t) => setParams({ type: t })} label="Report type" />
        <select value={key || ''} onChange={(e) => setParams({ type, key: e.target.value })} aria-label="Period">
          {(periods.data || []).map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
              {p.complete ? '' : ' (in progress)'}
            </option>
          ))}
        </select>
      </div>
      <div className="grid-main-side">
        <div>
          <ErrorBox error={report.error || periods.error} onRetry={report.reload} />
          {report.loading && !report.data ? <Loading label="Building report…" /> : report.data && <ReportView r={report.data} ai={ai} canEdit={canWrite(user)} onNarrative={report.reload} />}
        </div>
        <aside>
          <Card title="Report archive" subtitle="The latest complete report of each type is filed automatically.">
            <div className="list">
              {(archive.data || []).map((a) => (
                <Link key={a.id} className="list-item archive-item" to={`/reports?type=${a.type}&key=${a.key}`}>
                  <Archive size={15} aria-hidden />
                  <span className="grow">
                    <span className="clamp-1">{a.title}</span>
                    <span className="muted small">
                      {TYPE_LABEL[a.type]} · filed {shortDate(a.generated_at.slice(0, 10))}
                      {a.narrative_source === 'ai' ? ' · AI summary' : ''}
                    </span>
                  </span>
                </Link>
              ))}
              {archive.data?.length === 0 && <p className="muted small">Reports are filed here once a period is complete.</p>}
            </div>
          </Card>
          <Card title="Tip">
            <p className="small">
              Ask the assistant: <em>“Prepare the quarterly board report and draft the cover email”</em>. It builds the report, gives you the PDF and
              drafts the note.
            </p>
          </Card>
        </aside>
      </div>
    </>
  );
}
