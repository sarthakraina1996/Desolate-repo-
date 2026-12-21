// Verified attendance for hosts and admins: one session's register (with audited corrections),
// the rotating in-person check-in code, the check-in page people reach by scanning it, and the
// date-range report. Status comes from join and leave times only; participation is shown apart
// and nothing is inferred from a camera.
import { useEffect, useRef, useState } from 'react';
import { get, post } from '../lib/api.js';
import { download } from '../lib/download.js';
import { Icon } from '../ui/icons.jsx';
import { Dialog, ErrorText, LoadingState, TopBar, useAction, useRouter, useToast, fmtDate } from '../ui/common.jsx';

export const STATUS = {
  present: ['Present', 'green'], late: ['Late', ''], partial: ['Partial', 'grey'], absent: ['Absent', 'red'], excused: ['Excused', 'grey'],
};
const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '–');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function StatusChip({ row }) {
  const [label, tone] = STATUS[row.status];
  return (
    <span className={`chip sm ${tone}`} title={row.correction ? `Corrected by ${row.correction.by}: ${row.correction.reason}. Calculated: ${STATUS[row.computed][0]}` : undefined}>
      {label}{row.correction ? ' · corrected' : ''}
    </span>
  );
}

function Participation({ p }) {
  const parts = [p.messages && plural(p.messages, 'message'), p.questions && plural(p.questions, 'question'), p.votes && plural(p.votes, 'vote')].filter(Boolean);
  return <span className="small muted">{parts.length ? parts.join(' · ') : 'None'}</span>;
}

// ---------- one session ----------
export function AttendanceDialog({ sessionId, onClose }) {
  const [r, setR] = useState(null);
  const [fixing, setFixing] = useState(null);
  const [error, setError] = useState('');
  const { busy, run } = useAction();
  const load = () => get(`/api/live/sessions/${sessionId}/attendance`).then(setR, (e) => setError(e.message));
  useEffect(() => { load(); }, [sessionId]);
  // While the session is live the numbers move; refresh quietly.
  useEffect(() => {
    if (r?.session.status !== 'live') return undefined;
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [r?.session.status]);
  const exp = (format) => run(() => download(`/api/live/sessions/${sessionId}/attendance/export?format=${format}`, `attendance.${format}`));
  const s = r?.session;
  return (
    <Dialog title="Attendance" wide onClose={onClose} footer={<>
      <button className="btn" disabled={busy || !r} onClick={() => exp('csv')}><Icon name="download" />CSV</button>
      <button className="btn" disabled={busy || !r} onClick={() => exp('xlsx')}><Icon name="download" />Excel</button>
      <button className="btn primary" onClick={onClose}>Done</button>
    </>}>
      <ErrorText>{error}</ErrorText>
      {!r ? <LoadingState label="Loading attendance" /> : (
        <div className="attendance">
          <div className="att-head">
            <div>
              <p className="h3">{s.title}</p>
              <p className="small muted">
                {s.startedAt ? `${fmtDate(s.startedAt)} · ${clock(s.startedAt)}–${s.endedAt ? clock(s.endedAt) : 'now'} · ${plural(s.minutes, 'minute')}` : 'Not started yet'}
                {s.status === 'live' && ' · updating live'}
              </p>
            </div>
            <div className="att-totals" aria-label="Totals">
              {Object.entries(STATUS).map(([k, [label, tone]]) => <span key={k} className={`chip sm ${tone}`}>{label} {r.totals[k]}</span>)}
            </div>
          </div>
          <p className="small muted att-rules">
            Late after {plural(r.thresholds.lateMinutes, 'minute')}. Partial below {r.thresholds.partialPercent}% of the session{s.status === 'live' ? ', judged when the session ends' : ''}.
            Time from several devices or reconnections is counted once. Participation is listed separately and does not change the status.
          </p>
          {r.rows.length === 0 ? <p className="muted empty-note">No one is expected in this session yet. People appear here once they join or check in.</p> : (
            <div className="table-wrap">
              <table className="table att-table">
                <thead><tr><th>Name</th><th>Status</th><th>Joined</th><th>Time</th><th>Participation</th><th><span className="sr-only">Correct</span></th></tr></thead>
                <tbody>{r.rows.map((p) => (
                  <tr key={p.userId}>
                    <td><b>{p.name}</b><span className="sub">{[p.memberId, p.group, p.inPerson && 'Checked in on site', p.devices > 1 && plural(p.devices, 'device')].filter(Boolean).join(' · ')}</span></td>
                    <td><StatusChip row={p} /></td>
                    <td className="small">{clock(p.firstJoin)}{p.joins > 1 && <span className="sub">{p.joins} joins</span>}</td>
                    <td className="small">{s.minutes ? `${p.minutes} of ${s.minutes} min` : p.firstJoin ? 'Under a minute' : '–'}</td>
                    <td><Participation p={p.participation} /></td>
                    <td><button className="btn sm" onClick={() => setFixing(p)} aria-label={`Correct ${p.name}`}>Correct</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {r.guests.length > 0 && (
            <section className="att-guests">
              <h3 className="h3">Guests <span className="muted small">not verified, not counted</span></h3>
              <p className="small">{r.guests.map((g) => `${g.name} (${g.minutes} min)`).join(', ')}</p>
            </section>
          )}
        </div>
      )}
      {fixing && <Correct sessionId={sessionId} person={fixing} onClose={() => setFixing(null)} onSaved={(n) => { setR(n); setFixing(null); }} />}
    </Dialog>
  );
}

function Correct({ sessionId, person, onClose, onSaved }) {
  const [status, setStatus] = useState(person.status);
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction();
  const toast = useToast();
  const save = () => run(async () => {
    const r = await post(`/api/live/sessions/${sessionId}/attendance/corrections`, { userId: person.userId, status, reason });
    toast(`${person.name}: ${STATUS[status][0].toLowerCase()}`);
    onSaved(r);
  });
  return (
    <Dialog title={`Correct ${person.name}`} onClose={onClose} labelledBy="fix-title" footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={busy || reason.trim().length < 3} onClick={save}>Save correction</button>
    </>}>
      <p className="small muted">Calculated from join times: <b>{STATUS[person.computed][0]}</b>. Your correction is kept beside it, with your name and reason, and is recorded in the audit log.</p>
      <label className="field">New status
        <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
          {Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <label className="field">Reason
        <input className="input" value={reason} maxLength={300} placeholder="For example, joined from the lab computer" onChange={(e) => setReason(e.target.value)} />
      </label>
      <ErrorText>{error}</ErrorText>
    </Dialog>
  );
}

// ---------- rotating in-person code ----------
export function CheckinDialog({ sessionId, title, onClose }) {
  const [code, setCode] = useState(null);
  const [svg, setSvg] = useState(null);
  const [error, setError] = useState('');
  const timer = useRef(null);
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const c = await get(`/api/live/sessions/${sessionId}/checkin-code`);
        if (stop) return;
        setCode(c); setError('');
        const m = await import('qrcode');
        setSvg(await m.toString(c.url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
        timer.current = setTimeout(tick, Math.max(1000, c.refreshInMs + 250));
      } catch (e) { if (!stop) { setError(e.message); timer.current = setTimeout(tick, 5000); } }
    };
    tick();
    return () => { stop = true; clearTimeout(timer.current); };
  }, [sessionId]);
  return (
    <Dialog title="In-person check-in" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <div className="checkin-show">
        <p className="muted">People in the room scan this with a phone that is signed in to Bright Board. The code changes every 30 seconds, so a photo of it stops working.</p>
        {svg ? <span className="qr big" role="img" aria-label={`Check-in code for ${title || 'this session'}`} dangerouslySetInnerHTML={{ __html: svg }} /> : !error && <LoadingState label="Making the code" />}
        {code && <p className="small muted" data-testid="checkin-code">Code {code.code}</p>}
        <ErrorText>{error}</ErrorText>
      </div>
    </Dialog>
  );
}

// ---------- the page a scan opens ----------
export function CheckinPage({ sessionId, code }) {
  const { go } = useRouter();
  const [state, setState] = useState({ status: 'working' });
  useEffect(() => {
    post(`/api/live/sessions/${sessionId}/checkin`, { code }).then(
      (r) => setState({ status: 'done', ...r }),
      (e) => setState({ status: 'failed', message: e.message, code: e.code }),
    );
  }, [sessionId, code]);
  return (
    <div className="shell">
      <TopBar onHome={() => go('/')} />
      <main className="content narrow">
        <section className="card checkin-card" aria-live="polite">
          {state.status === 'working' && <LoadingState label="Checking you in" />}
          {state.status === 'done' && (
            <>
              <div className="icon-ring ok"><Icon name="check" /></div>
              <h1 className="h2">{state.already ? 'You are already checked in' : 'You are checked in'}</h1>
              <p className="muted">{state.title} · {clock(state.at)}</p>
              <button className="btn primary" onClick={() => go(`/live/${sessionId}`)}>Open the session</button>
            </>
          )}
          {state.status === 'failed' && (
            <>
              <div className="icon-ring warn"><Icon name="warning" /></div>
              <h1 className="h2">Check-in did not work</h1>
              <p className="muted">{state.message}</p>
              <button className="btn" onClick={() => go('/live')}>Live sessions</button>
            </>
          )}
        </section>
      </main>
    </div>
  );
}

// ---------- across sessions ----------
export function AttendanceReport({ embedded = false }) {
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const [q, setQ] = useState({ from: monthAgo, to: today, group: '', member: '' });
  const [r, setR] = useState(null);
  const { busy, error, run } = useAction();
  const query = () => new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString();
  const load = () => run(async () => setR(await get(`/api/live/attendance?${query()}`)));
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [q.from, q.to, q.group, q.member]);
  const sum = (r?.rows || []).reduce((o, x) => ({ ...o, [x.status]: (o[x.status] || 0) + 1 }), {});
  return (
    <section className={embedded ? 'att-report' : 'card att-report'} style={embedded ? undefined : { marginTop: '1.5rem' }}>
      <div className="spread" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          {!embedded && <h2 className="h2">Attendance</h2>}
          <p className="muted" style={{ marginTop: '0.375rem' }}>{embedded ? 'Sessions you host or co-host. ' : ''}From live joins and in-person check-ins, timed by the server. Guests and public viewers are not counted.</p>
        </div>
        <div className="row audit-export">
          <label className="field small">From<input className="input" type="date" value={q.from} onChange={(e) => setQ({ ...q, from: e.target.value })} /></label>
          <label className="field small">To<input className="input" type="date" value={q.to} onChange={(e) => setQ({ ...q, to: e.target.value })} /></label>
          <label className="field small">Class or team<input className="input" value={q.group} placeholder="All" onChange={(e) => setQ({ ...q, group: e.target.value })} /></label>
          <label className="field small">Person<input className="input" value={q.member} placeholder="Name or ID" onChange={(e) => setQ({ ...q, member: e.target.value })} /></label>
          <button className="btn" disabled={busy} onClick={() => run(() => download(`/api/live/attendance/export?${query()}&format=csv`, 'attendance.csv'))}><Icon name="download" />CSV</button>
          <button className="btn" disabled={busy} onClick={() => run(() => download(`/api/live/attendance/export?${query()}&format=xlsx`, 'attendance.xlsx'))}><Icon name="download" />Excel</button>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
      {r && (
        <>
          <p className="small muted" style={{ marginTop: '1rem' }} data-testid="att-summary">
            {plural(r.sessions, 'session')} · {plural(r.rows.length, 'record')}{r.rows.length ? ` · ${Object.entries(STATUS).filter(([k]) => sum[k]).map(([k, [l]]) => `${l.toLowerCase()} ${sum[k]}`).join(', ')}` : ''}
          </p>
          {r.rows.length === 0 ? <p className="muted empty-note">No attendance in this range.</p> : (
            <div className="table-wrap">
              <table className="table att-table" style={{ marginTop: '0.5rem' }}>
                <thead><tr><th>Date</th><th>Session</th><th>Name</th><th>Status</th><th>Time</th><th>Participation</th></tr></thead>
                <tbody>{r.rows.slice(0, 500).map((p) => (
                  <tr key={`${p.sessionId}:${p.userId}`}>
                    <td className="small">{fmtDate(p.date)}</td>
                    <td><b>{p.session}</b><span className="sub">{p.host}</span></td>
                    <td>{p.name}<span className="sub">{[p.memberId, p.group].filter(Boolean).join(' · ')}</span></td>
                    <td><StatusChip row={p} /></td>
                    <td className="small">{p.minutes} of {p.sessionMinutes} min</td>
                    <td><Participation p={p.participation} /></td>
                  </tr>
                ))}</tbody>
              </table>
              {r.rows.length > 500 && <p className="small muted">Showing the first 500. Export for the full list.</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
