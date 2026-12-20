import { useEffect, useState, useCallback } from 'react';
import { get, post } from '../lib/api.js';
import { Icon } from '../ui/icons.jsx';
import { TopBar, Field, ErrorText, Dialog, useAction, useRouter, useToast, fmtDate, fmtTime } from '../ui/common.jsx';
import { ROLE_LABELS, ASSIGNABLE_BY } from '@shared/roles.js';

const STATUS_CHIP = { active: '', invited: '', suspended: 'grey', cancelled: 'red', expired: 'red' };
const STATUS_LABEL = { active: 'Active', invited: 'Invited', suspended: 'Paused', cancelled: 'Cancelled', expired: 'Expired' };
const WS = { education: 'Education', corporate: 'Corporate', both: 'Both' };

export default function Admin({ me }) {
  const { go } = useRouter();
  const toast = useToast();
  const u = me.user;
  const [tab, setTab] = useState('members');
  const [members, setMembers] = useState(null);
  const [requests, setRequests] = useState([]);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(null);
  const [csv, setCsv] = useState(false);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    try {
      const [m, r] = await Promise.all([get(`/api/admin/members?q=${encodeURIComponent(q)}`), get('/api/admin/requests')]);
      setMembers(m.members); setRequests(r.requests); setLoadError('');
    } catch (e) { setLoadError(e.message); }
  }, [q]);
  useEffect(() => { const t = setTimeout(load, 180); return () => clearTimeout(t); }, [load]);

  return (
    <div className="shell">
      <TopBar onHome={() => go('/')}>
        <button className="btn" onClick={() => go('/')}><Icon name="home" />Home</button>
        <span className="btn lite"><Icon name="user" />Admin</span>
      </TopBar>
      <main className="content">
        <p className="kicker">Organisation / Access</p>
        <h1 className="h1">People &amp; permissions</h1>
        <p className="lead">{u.tenant?.name} · {u.isOwner ? 'Primary admin' : 'Admin'} · {u.displayName}</p>
        <div className="row" role="tablist" style={{ marginTop: '1.5rem' }}>
          {[['members', 'Members'], ['requests', `Requests${requests.length ? ` (${requests.length})` : ''}`], ['audit', 'Audit log']].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={`btn${tab === k ? ' lite' : ''}`} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        <ErrorText>{loadError}</ErrorText>
        {tab === 'members' && (
          <div className="admin-grid">
            <section className="card">
              <div className="spread">
                <h2 className="h2">Members</h2>
                <button className="btn" onClick={() => setCsv(true)}><Icon name="data" />Import CSV</button>
              </div>
              <input className="input" type="search" style={{ margin: '1.5rem 0 0.5rem' }} placeholder="Search by name, ID or email" aria-label="Search members" value={q} onChange={(e) => setQ(e.target.value)} />
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <thead><tr><th>Member</th><th>Role</th><th>Workspace</th><th>Access</th><th><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {(members || []).map((m) => (
                      <tr key={m.id}>
                        <td><b>{m.displayName}</b><div className="small muted">{m.memberId}{m.email ? ` · ${m.email}` : ''}</div></td>
                        <td>{ROLE_LABELS[m.role]}{m.isOwner ? ' · owner' : ''}</td>
                        <td>{WS[m.workspace]}</td>
                        <td><span className={`chip ${STATUS_CHIP[m.status] || ''}`}>{STATUS_LABEL[m.status] || m.status}</span>
                          {m.status === 'invited' && m.invitation?.state === 'expired' && <div className="small muted">Invite expired</div>}</td>
                        <td style={{ textAlign: 'right' }}><button className="btn ghost icon-only" aria-label={`Manage ${m.displayName}`} onClick={() => setSelected(m)}><Icon name="dots" /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {members && !members.length && <p className="muted" style={{ padding: '1.5rem 0.75rem' }}>No members match.</p>}
              </div>
            </section>
            <CreateMember admin={u} onCreated={load} />
          </div>
        )}
        {tab === 'requests' && <Requests requests={requests} admin={u} onDone={load} />}
        {tab === 'audit' && <Audit />}
      </main>
      {selected && <ManageMember member={selected} me={u} onClose={() => setSelected(null)} onChanged={(msg) => { setSelected(null); load(); toast(msg); }} />}
      {csv && <CsvImport admin={u} onClose={() => { setCsv(false); load(); }} />}
    </div>
  );
}

function CreateMember({ admin, onCreated }) {
  const roles = ASSIGNABLE_BY[admin.role] || [];
  const empty = { displayName: '', memberId: '', email: '', role: roles.includes('teacher') ? 'teacher' : roles[0], group: '', workspace: admin.tenant?.kind === 'both' ? 'both' : admin.tenant?.kind, expiresAt: '' };
  const [f, setF] = useState(empty);
  const [review, setReview] = useState(false);
  const [result, setResult] = useState(null);
  const { busy, error, setError, run } = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const create = () => run(async () => {
    const r = await post('/api/admin/members', { ...f, email: f.email || null, expiresAt: f.expiresAt || null });
    setReview(false); setResult({ ...r, email: f.email }); setF(empty); onCreated();
  });
  return (
    <section className="card">
      <h2 className="h2">Create member ID</h2>
      <form className="stack" style={{ gap: '1.125rem', marginTop: '1.25rem' }} onSubmit={(e) => { e.preventDefault(); setError(''); setReview(true); }}>
        <Field label="Full name"><input className="input" required maxLength={80} value={f.displayName} onChange={set('displayName')} /></Field>
        <Field label="Member ID" hint="Letters, digits, dots or dashes, e.g. EDU-0042."><input className="input" required pattern="[A-Za-z0-9._\-]{2,40}" value={f.memberId} onChange={set('memberId')} /></Field>
        <Field label="Invitation email" hint="Leave blank for a student or shared-room ID; you’ll get a one-time activation secret instead.">
          <input className="input" type="email" value={f.email} onChange={set('email')} />
        </Field>
        <div className="form-grid" style={{ gap: '1rem' }}>
          <Field label="Role">
            <select className="select" value={f.role} onChange={set('role')}>{roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>
          </Field>
          <Field label="Group"><input className="input" placeholder="e.g. Class 10" value={f.group} onChange={set('group')} /></Field>
          <Field label="Workspace">
            <select className="select" value={f.workspace} onChange={set('workspace')}>
              {(admin.tenant?.kind === 'both' ? ['both', 'education', 'corporate'] : [admin.tenant?.kind]).map((w) => <option key={w} value={w}>{WS[w]}</option>)}
            </select>
          </Field>
          <Field label="Access ends" hint="Optional"><input className="input" type="date" value={f.expiresAt} onChange={set('expiresAt')} min={new Date().toISOString().slice(0, 10)} /></Field>
        </div>
        <button className="btn primary lg block"><Icon name="next" />Review invitation</button>
      </form>
      {review && (
        <Dialog title="Review invitation" onClose={() => setReview(false)} footer={<>
          <button className="btn" onClick={() => setReview(false)}>Edit</button>
          <button className="btn primary" disabled={busy} onClick={create}>{f.email ? 'Create and send invitation' : 'Create ID'}</button>
        </>}>
          <dl className="review">
            <dt>Name</dt><dd>{f.displayName}</dd>
            <dt>Member ID</dt><dd>{f.memberId}</dd>
            <dt>Role</dt><dd>{ROLE_LABELS[f.role]}{f.group ? ` · ${f.group}` : ''}</dd>
            <dt>Workspace</dt><dd>{WS[f.workspace]}</dd>
            <dt>Sign-in</dt><dd>{f.email ? `Invitation email to ${f.email}, valid 7 days` : 'Organisation ID with a one-time activation secret'}</dd>
            {f.expiresAt && <><dt>Access ends</dt><dd>{fmtDate(f.expiresAt)}</dd></>}
          </dl>
          <ErrorText>{error}</ErrorText>
        </Dialog>
      )}
      {result && (
        <Dialog title={result.activationSecret ? 'Activation details' : 'Invitation sent'} onClose={() => setResult(null)} footer={<button className="btn primary" onClick={() => setResult(null)}>Done</button>}>
          {result.activationSecret ? (
            <div className="stack">
              <p className="muted">Give these to <b>{result.member.displayName}</b> in person. The secret is shown only once and works for 7 days.</p>
              <dl className="review" data-testid="activation">
                <dt>Organisation code</dt><dd><code>{result.orgCode}</code></dd>
                <dt>Member ID</dt><dd><code>{result.member.memberId}</code></dd>
                <dt>Activation secret</dt><dd><code data-testid="activation-secret" style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '0.08em' }}>{result.activationSecret}</code></dd>
              </dl>
              <button className="btn" onClick={() => navigator.clipboard?.writeText(`Organisation code: ${result.orgCode}\nMember ID: ${result.member.memberId}\nActivation secret: ${result.activationSecret}`)}><Icon name="copy" />Copy</button>
            </div>
          ) : <p className="muted">An invitation for <b>{result.member.displayName}</b> was sent to {result.email}. In development, mail is captured locally and never leaves this machine.</p>}
        </Dialog>
      )}
    </section>
  );
}

function ManageMember({ member: m, me, onClose, onChanged }) {
  const { busy, error, run } = useAction();
  const act = (action, msg) => run(async () => { await post(`/api/admin/members/${m.id}/${action}`); onChanged(msg); });
  const protectedMember = m.isOwner || m.id === me.id;
  return (
    <Dialog title={m.displayName} onClose={onClose}>
      <dl className="review">
        <dt>Member ID</dt><dd>{m.memberId}</dd>
        {m.email && <><dt>Email</dt><dd>{m.email}</dd></>}
        <dt>Role</dt><dd>{ROLE_LABELS[m.role]}{m.group ? ` · ${m.group}` : ''}</dd>
        <dt>Status</dt><dd>{STATUS_LABEL[m.status]}{m.invitation ? ` · invitation ${m.invitation.state}` : ''}</dd>
        {m.expiresAt && <><dt>Access ends</dt><dd>{fmtDate(m.expiresAt)}</dd></>}
        <dt>Two-step</dt><dd>{m.mfaEnabled ? 'On' : 'Off'}</dd>
      </dl>
      {protectedMember && <p className="small muted" style={{ marginTop: '1rem' }}>{m.isOwner ? 'The organisation owner cannot be paused or removed here.' : 'You cannot change your own access.'}</p>}
      <ErrorText>{error}</ErrorText>
      <div className="row" style={{ flexWrap: 'wrap', marginTop: '1.5rem' }}>
        {m.status === 'invited' && m.email && <button className="btn" disabled={busy} onClick={() => run(async () => { await post(`/api/admin/members/${m.id}/resend`); onChanged('Invitation resent'); })}><Icon name="mail" />Resend invitation</button>}
        {!protectedMember && m.status === 'active' && <button className="btn" disabled={busy} onClick={() => act('suspend', `${m.displayName} paused and signed out`)}>Pause access</button>}
        {!protectedMember && m.status === 'suspended' && <button className="btn" disabled={busy} onClick={() => act('reactivate', `${m.displayName} reactivated`)}>Reactivate</button>}
        {!protectedMember && m.status !== 'cancelled' && <button className="btn danger" disabled={busy} onClick={() => act('cancel', `${m.displayName} removed`)}><Icon name="trash" />Remove</button>}
      </div>
    </Dialog>
  );
}

function Requests({ requests, admin, onDone }) {
  const roles = (ASSIGNABLE_BY[admin.role] || []).filter((r) => r !== 'admin');
  const [role, setRole] = useState({});
  const { busy, error, run } = useAction();
  const toast = useToast();
  const decide = (r, approve) => run(async () => {
    await post(`/api/admin/requests/${r.id}/${approve ? 'approve' : 'decline'}`, approve ? { role: role[r.id] || 'participant' } : {});
    toast(approve ? `${r.name} can now sign in` : 'Request declined');
    onDone();
  });
  return (
    <section className="card" style={{ marginTop: '1.5rem' }}>
      <h2 className="h2">Access requests</h2>
      <p className="muted" style={{ marginTop: '0.375rem' }}>People who confirmed their email and asked to join. Approving creates their member ID.</p>
      <ErrorText>{error}</ErrorText>
      {requests.length === 0 ? <p className="muted" style={{ padding: '2rem 0 0.5rem' }}>No pending requests.</p> : requests.map((r) => (
        <div key={r.id} className="listrow" style={{ flexWrap: 'wrap' }}>
          <div className="grow"><b>{r.name}</b><div className="sub">{r.email} · {r.provider} · {fmtTime(r.createdAt)}</div>{r.note && <div className="sub">“{r.note}”</div>}</div>
          <select className="select" style={{ width: 'auto', minHeight: '3rem' }} aria-label={`Role for ${r.name}`} value={role[r.id] || 'participant'} onChange={(e) => setRole({ ...role, [r.id]: e.target.value })}>
            {roles.map((x) => <option key={x} value={x}>{ROLE_LABELS[x]}</option>)}
          </select>
          <button className="btn" disabled={busy} onClick={() => decide(r, false)}>Decline</button>
          <button className="btn primary" disabled={busy} onClick={() => decide(r, true)}>Approve</button>
        </div>
      ))}
    </section>
  );
}

function Audit() {
  const [events, setEvents] = useState(null);
  useEffect(() => { get('/api/admin/audit?limit=200').then((r) => setEvents(r.events), () => setEvents([])); }, []);
  return (
    <section className="card" style={{ marginTop: '1.5rem' }}>
      <h2 className="h2">Audit log</h2>
      <p className="muted" style={{ marginTop: '0.375rem' }}>Security and membership events. Codes, tokens and passwords are never recorded.</p>
      <table className="table" style={{ marginTop: '1rem' }}>
        <thead><tr><th>When</th><th>Who</th><th>Event</th></tr></thead>
        <tbody>{(events || []).map((e, i) => (
          <tr key={i}><td className="small">{fmtTime(e.at)}</td><td>{e.actor || 'System'}</td><td>{e.action.replace(/[._]/g, ' ')}</td></tr>
        ))}</tbody>
      </table>
    </section>
  );
}

// CSV columns: name, memberId, email, role, workspace, group. Previewed before anything is created.
function CsvImport({ admin, onClose }) {
  const [rows, setRows] = useState(null);
  const [results, setResults] = useState([]);
  const { busy, error, setError, run } = useAction();
  const parse = async (file) => {
    setError('');
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const split = (l) => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; };
    const head = split(lines[0] || '').map((h) => h.toLowerCase().replace(/\s/g, ''));
    const idx = (k) => head.indexOf(k);
    if (idx('name') < 0 || idx('memberid') < 0 || idx('role') < 0) return setError('The first row must include name, memberId and role columns.');
    if (lines.length > 501) return setError('Import up to 500 people at a time.');
    setRows(lines.slice(1).map(split).map((c) => ({
      displayName: c[idx('name')], memberId: c[idx('memberid')], email: idx('email') >= 0 ? c[idx('email')] || null : null,
      role: (c[idx('role')] || '').toLowerCase(), workspace: idx('workspace') >= 0 ? (c[idx('workspace')] || 'both').toLowerCase() : 'both', group: idx('group') >= 0 ? c[idx('group')] : '',
    })));
  };
  const importAll = () => run(async () => {
    const out = [];
    for (const r of rows) {
      try { const res = await post('/api/admin/members', r); out.push({ r, ok: true, secret: res.activationSecret }); }
      catch (e) { out.push({ r, ok: false, message: e.message }); }
      setResults([...out]);
    }
  });
  return (
    <Dialog title="Import members from CSV" wide onClose={onClose} footer={rows && !results.length ? <><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy} onClick={importAll}>Create {rows.length} members</button></> : <button className="btn primary" onClick={onClose}>Close</button>}>
      {!rows && (
        <div className="stack">
          <p className="muted">Columns: <code>name, memberId, email, role, workspace, group</code>. People with an email get an invitation; others get an activation secret shown here once.</p>
          <input type="file" accept=".csv,text/csv" onChange={(e) => e.target.files[0] && parse(e.target.files[0])} />
        </div>
      )}
      <ErrorText>{error}</ErrorText>
      {rows && (
        <table className="table">
          <thead><tr><th>Name</th><th>ID</th><th>Role</th><th>Result</th></tr></thead>
          <tbody>{rows.map((r, i) => {
            const res = results[i];
            return <tr key={i}><td>{r.displayName}</td><td>{r.memberId}</td><td>{ROLE_LABELS[r.role] || r.role}</td>
              <td className="small">{!res ? (busy ? 'Waiting' : 'Ready') : res.ok ? (res.secret ? <code>{res.secret}</code> : 'Invited') : <span className="error">{res.message}</span>}</td></tr>;
          })}</tbody>
        </table>
      )}
      {!rows && admin && null}
    </Dialog>
  );
}
