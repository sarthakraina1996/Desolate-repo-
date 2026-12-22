import { useEffect, useState, useCallback } from 'react';
import { get, post, put, patch, ApiError } from '../lib/api.js';
import { download } from '../lib/download.js';
import { AttendanceReport } from '../live/Attendance.jsx';
import { Connections } from './Connections.jsx';
import { Icon } from '../ui/icons.jsx';
import { TopBar, Field, ErrorText, Dialog, LoadingState, useAction, useRouter, useToast, fmtDate, fmtTime, timeAgo } from '../ui/common.jsx';
import { ROLE_LABELS, ASSIGNABLE_BY, ROLE_PERMISSIONS } from '@shared/roles.js';

const STATUS_CHIP = { active: '', invited: '', suspended: 'grey', cancelled: 'red', expired: 'red' };
const STATUS_LABEL = { active: 'Active', invited: 'Invited', suspended: 'Paused', cancelled: 'Cancelled', expired: 'Expired' };
const WS = { education: 'Education', corporate: 'Corporate', both: 'Both' };

export default function Admin({ me, refresh }) {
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
  // Reload when the search changes and whenever a tab is opened, so lists are never stale.
  useEffect(() => { const t = setTimeout(load, 180); return () => clearTimeout(t); }, [load, tab]);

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
        <div className="row" role="tablist" style={{ marginTop: '1.5rem', flexWrap: 'wrap' }}>
          {[['members', 'Members'], ['requests', `Requests${requests.length ? ` (${requests.length})` : ''}`], ['org', 'Organisation'], ['attendance', 'Attendance'], ['connections', 'Connections'], ['audit', 'Audit log']].map(([k, l]) => (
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
            <CreateMember admin={u} mail={me.mail !== false} onCreated={load} />
          </div>
        )}
        {tab === 'requests' && <Requests requests={requests} admin={u} onDone={load} />}
        {tab === 'org' && <Organisation me={u} members={members || []} refresh={refresh} onChanged={load} />}
        {tab === 'attendance' && <AttendanceReport />}
        {tab === 'connections' && <Connections />}
        {tab === 'audit' && <Audit />}
      </main>
      {selected && <ManageMember member={selected} me={u} mail={me.mail !== false} members={members || []} onClose={() => { setSelected(null); load(); }} onChanged={(msg) => { setSelected(null); load(); toast(msg); }} />}
      {csv && <CsvImport admin={u} onClose={() => { setCsv(false); load(); }} />}
    </div>
  );
}

function CreateMember({ admin, mail, onCreated }) {
  const roles = ASSIGNABLE_BY[admin.role] || [];
  const empty = { displayName: '', memberId: '', email: '', role: roles.includes('teacher') ? 'teacher' : roles[0], group: '', workspace: admin.tenant?.kind === 'both' ? 'both' : admin.tenant?.kind, expiresAt: '' };
  const [f, setF] = useState(empty);
  const [review, setReview] = useState(false);
  const [result, setResult] = useState(null);
  // Boards this admin keeps on the server, which can be shared with the new member.
  const [myBoards, setMyBoards] = useState([]);
  const [share, setShare] = useState({});
  const { busy, error, setError, run } = useAction();
  useEffect(() => { get('/api/boards').then((r) => setMyBoards(r.boards.filter((b) => b.access === 'owner')), () => setMyBoards([])); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const shared = Object.entries(share).map(([id, access]) => ({ id, access }));
  const create = () => run(async () => {
    const r = await post('/api/admin/members', { ...f, email: f.email || null, expiresAt: f.expiresAt || null, boards: shared });
    setReview(false); setResult({ ...r, email: f.email }); setF(empty); setShare({}); onCreated();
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
        {myBoards.length > 0 && (
          <fieldset className="perm-group assign-boards">
            <legend>Share your boards</legend>
            {myBoards.slice(0, 12).map((b) => (
              <div key={b.id} className="assign-row">
                <label className="check grow">
                  <input type="checkbox" checked={!!share[b.id]} onChange={(e) => { const n = { ...share }; if (e.target.checked) n[b.id] = 'view'; else delete n[b.id]; setShare(n); }} />
                  <span>{b.title}</span>
                </label>
                {share[b.id] && (
                  <select className="select sm" aria-label={`Access to ${b.title}`} value={share[b.id]} onChange={(e) => setShare({ ...share, [b.id]: e.target.value })}>
                    <option value="view">Can view</option><option value="edit">Can edit</option>
                  </select>
                )}
              </div>
            ))}
          </fieldset>
        )}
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
            <dt>Sign-in</dt><dd>{f.email && mail ? `Invitation email to ${f.email}, valid 7 days` : 'Organisation ID with a one-time activation secret'}</dd>
            {f.expiresAt && <><dt>Access ends</dt><dd>{fmtDate(f.expiresAt)}</dd></>}
            {shared.length > 0 && <><dt>Boards</dt><dd>{shared.map((x) => `${myBoards.find((b) => b.id === x.id)?.title} (${x.access === 'edit' ? 'can edit' : 'can view'})`).join(', ')}</dd></>}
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
          ) : <p className="muted">An invitation for <b>{result.member.displayName}</b> was sent to {result.email}.</p>}
        </Dialog>
      )}
    </section>
  );
}

// Friendly names for the switches an admin can turn off for one person.
const PERM_GROUPS = [
  ['Boards', [['board.create', 'Create boards'], ['board.edit', 'Write and edit'], ['board.present', 'Present'], ['board.export', 'Export PDF and images'], ['board.download', 'Download packages']]],
  ['Sessions', [['session.run', 'Run live sessions'], ['session.invite', 'Invite people'], ['media.camera', 'Camera'], ['media.mic', 'Microphone'], ['media.record', 'Record'], ['chat.use', 'Chat']]],
  ['Tools and storage', [['ai.use', 'Astra AI'], ['web.research', 'Web research'], ['storage.cloud', 'Drive and OneDrive'], ['storage.org', 'Organisation server storage']]],
  ['Administration', [['members.manage', 'Manage members'], ['policy.manage', 'Organisation policy'], ['audit.view', 'Audit log']]],
];
const MB = 1024 * 1024;
const fmtMb = (bytes) => (bytes >= 1024 * MB ? `${(bytes / (1024 * MB)).toFixed(1)} GB` : `${Math.max(0, bytes / MB).toFixed(bytes < 10 * MB ? 1 : 0)} MB`);
const dateInput = (iso) => (iso ? iso.slice(0, 10) : '');

// Sensitive admin actions need two-step verification from the last few minutes. When the server
// asks for it, this prompts for a code, verifies it and retries the action once.
function useFresh() {
  const [pending, setPending] = useState(null);
  const fresh = useCallback(async (fn) => {
    try { return await fn(); } catch (e) {
      if (e.code !== 'reauth_required') throw e;
      await new Promise((resolve, reject) => setPending({ resolve, reject }));
      return fn();
    }
  }, []);
  const prompt = pending && (
    <ReauthDialog
      onDone={() => { pending.resolve(); setPending(null); }}
      onCancel={() => { pending.reject(new ApiError(0, 'cancelled', 'Cancelled. Nothing was changed.')); setPending(null); }}
    />
  );
  return [prompt, fresh];
}

function ReauthDialog({ onDone, onCancel }) {
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  const { busy, error, run } = useAction();
  const submit = (e) => {
    e.preventDefault();
    run(async () => { await post('/api/mfa/verify', recovery ? { recoveryCode: code } : { code }); onDone(); });
  };
  return (
    <Dialog title="Confirm it’s you" labelledBy="reauth-title" onClose={onCancel}>
      <form className="stack" onSubmit={submit}>
        <p className="muted">This is a sensitive admin action, so it needs a fresh code from your authenticator app.</p>
        <Field label={recovery ? 'Recovery code' : 'Six-digit code'}>
          {recovery
            ? <input className="input" required autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
            : <input className="input code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} data-testid="reauth-code" />}
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="spread">
          <button type="button" className="linkbtn" onClick={() => { setRecovery(!recovery); setCode(''); }}>{recovery ? 'Use the authenticator app' : 'Use a recovery code'}</button>
          <div className="row">
            <button type="button" className="btn" onClick={onCancel}>Cancel</button>
            <button className="btn primary" disabled={busy}>Confirm</button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

function ManageMember({ member: initial, me, mail, members = [], onClose, onChanged }) {
  const [d, setD] = useState(null);
  const [f, setF] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [secret, setSecret] = useState(null);
  const [moveTo, setMoveTo] = useState('');
  const [keep, setKeep] = useState('none');
  const [reauth, fresh] = useFresh();
  const { busy, error, setError, run } = useAction();
  const toast = useToast();
  const m = d?.member || initial;

  const take = useCallback((detail) => {
    setD(detail);
    const x = detail.member;
    setF({ role: x.role, group: x.group || '', workspace: x.workspace, expiresAt: dateInput(x.expiresAt), storageLimitMb: x.storageLimitMb ?? '', features: x.features || {} });
  }, []);
  useEffect(() => { get(`/api/admin/members/${initial.id}/detail`).then(take, (e) => setError(e.message)); }, [initial.id, take, setError]);

  const isSelf = m.id === me.id;
  const protectedMember = m.isOwner || isSelf;
  const roles = ASSIGNABLE_BY[me.role] || [];
  const rolePerms = ROLE_PERMISSIONS[f?.role] || new Set();
  const dirty = d && f && (f.role !== d.member.role || f.group !== (d.member.group || '') || f.workspace !== d.member.workspace
    || f.expiresAt !== dateInput(d.member.expiresAt) || String(f.storageLimitMb) !== String(d.member.storageLimitMb ?? '')
    || JSON.stringify(f.features) !== JSON.stringify(d.member.features || {}));

  const save = () => run(async () => {
    const body = { group: f.group, workspace: f.workspace, storageLimitMb: f.storageLimitMb === '' ? null : Number(f.storageLimitMb), features: f.features };
    if (f.role !== d.member.role) body.role = f.role;
    if (f.expiresAt !== dateInput(d.member.expiresAt)) body.expiresAt = f.expiresAt ? new Date(`${f.expiresAt}T23:59:59`).toISOString() : null;
    take(await patch(`/api/admin/members/${m.id}`, body));
    toast('Changes saved. They apply straight away.');
  });
  const status = (action, msg) => run(async () => { await post(`/api/admin/members/${m.id}/${action}`); onChanged(msg); });
  const signOut = (sessionId) => run(async () => {
    take(await post(`/api/admin/members/${m.id}/sessions/revoke`, sessionId ? { sessionId } : {}));
    toast(sessionId ? 'That device is signed out' : `${m.displayName} is signed out everywhere`);
  });
  const doConfirm = () => run(async () => {
    const c = confirm;
    setConfirm(null);
    if (c === 'reset-access') {
      const r = await post(`/api/admin/members/${m.id}/reset-access`);
      take(r);
      if (r.activationSecret) setSecret(r); else toast(`${m.displayName} is signed out and confirms their email at next sign-in`);
    } else if (c === 'move') {
      const r = await post(`/api/admin/members/${m.id}/reassign`, { toMemberId: moveTo, keepAccess: keep });
      take(r);
      setMoveTo('');
      toast(`Moved ${r.moved} board${r.moved === 1 ? '' : 's'} to ${r.to.name}`);
    } else if (c === 'reset-mfa') {
      take(await fresh(() => post(`/api/admin/members/${m.id}/reset-mfa`)));
      toast('Two-step verification cleared. They set it up again at next sign-in.');
    } else {
      await post(`/api/admin/members/${m.id}/${c}`);
      onChanged({ suspend: `${m.displayName} paused and signed out`, cancel: `${m.displayName} removed` }[c]);
    }
  });
  const toggle = (perm) => {
    const next = { ...f.features };
    if (next[perm] === false) delete next[perm]; else next[perm] = false;
    setF({ ...f, features: next });
  };

  const CONFIRM = {
    'reset-access': m.email
      ? ['Reset access?', `${m.displayName} will be signed out on every device and must confirm their email again to sign in.`, 'Reset access']
      : ['Issue a new activation secret?', `${m.displayName}'s current password stops working at once and they are signed out everywhere. You will see a new one-time secret to hand over in person.`, 'Issue new secret'],
    'reset-mfa': ['Reset two-step verification?', `${m.displayName} is signed out and must set up a new authenticator before using admin tools. Use this only after checking who is asking.`, 'Reset two-step'],
    move: ['Move boards?', `${d?.boards} board${d?.boards === 1 ? '' : 's'} owned by ${m.displayName} will belong to ${members.find((x) => x.memberId === moveTo)?.displayName}, with every saved version. ${keep === 'none' ? `${m.displayName} loses access to them.` : `${m.displayName} keeps ${keep === 'edit' ? 'edit' : 'view'} access.`}`, 'Move boards'],
    suspend: ['Pause access?', `${m.displayName} is signed out everywhere and cannot sign in until reactivated. Their boards are kept.`, 'Pause access'],
    cancel: ['Remove this member?', `${m.displayName}'s ID is cancelled and they are signed out. Boards they saved on the server are kept for the organisation.`, 'Remove'],
  };

  return (
    <>
      <Dialog title={m.displayName} wide="member" onClose={onClose} footer={<>
        <button className="btn" onClick={onClose}>Close</button>
        <button className="btn primary" disabled={!dirty || busy} onClick={save} data-testid="member-save"><Icon name="check" />Save changes</button>
      </>}>
        <div className="member-head">
          <span className="chip">{ROLE_LABELS[m.role]}{m.isOwner ? ' · owner' : ''}</span>
          <span className={`chip ${STATUS_CHIP[m.status] || ''}`}>{STATUS_LABEL[m.status] || m.status}</span>
          <span className={`chip ${m.mfaEnabled ? 'green' : 'grey'}`}><Icon name="shield" />Two-step {m.mfaEnabled ? 'on' : 'off'}</span>
          <span className="small muted">{m.memberId}{m.email ? ` · ${m.email}` : ''}</span>
        </div>
        {d?.usage && (
          <div className="usage" aria-label="Server storage used">
            <div className="spread small"><b>Server storage</b><span className="muted">{fmtMb(d.usage.usedBytes)} of {fmtMb(d.usage.limitBytes)} · {d.boards} board{d.boards === 1 ? '' : 's'}</span></div>
            <div className="meter"><span style={{ width: `${Math.min(100, (d.usage.usedBytes / Math.max(1, d.usage.limitBytes)) * 100)}%` }} /></div>
          </div>
        )}
        {!f ? <LoadingState label="Loading member" /> : (
          <div className="member-grid">
            <section>
              <h3 className="h3">Access</h3>
              <div className="form-grid" style={{ gap: '1rem', marginTop: '0.875rem' }}>
                <Field label="Role" hint={m.isOwner ? 'The owner stays an admin.' : isSelf ? 'You cannot change your own role.' : undefined}>
                  <select className="select" value={f.role} disabled={protectedMember} onChange={(e) => setF({ ...f, role: e.target.value })} data-testid="member-role">
                    {(roles.includes(f.role) ? roles : [f.role, ...roles]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                  </select>
                </Field>
                <Field label="Class or team"><input className="input" maxLength={60} value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })} /></Field>
                <Field label="Workspace">
                  <select className="select" value={f.workspace} onChange={(e) => setF({ ...f, workspace: e.target.value })}>
                    {(me.tenant?.kind === 'both' ? ['both', 'education', 'corporate'] : [me.tenant?.kind]).map((w) => <option key={w} value={w}>{WS[w]}</option>)}
                  </select>
                </Field>
                <Field label="Access ends" hint={m.isOwner ? 'Not for the owner' : 'Blank for no end date'}>
                  <input className="input" type="date" disabled={m.isOwner} value={f.expiresAt} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setF({ ...f, expiresAt: e.target.value })} />
                </Field>
                <Field label="Storage limit (MB)" hint="Blank uses the organisation default">
                  <input className="input" type="number" min={0} max={1000000} step={1} value={f.storageLimitMb} onChange={(e) => setF({ ...f, storageLimitMb: e.target.value })} data-testid="member-quota" />
                </Field>
              </div>
              <h3 className="h3" style={{ marginTop: '1.75rem' }}>Features</h3>
              <p className="small muted" style={{ marginTop: '0.25rem' }}>Switches can only turn off what the role allows.</p>
              <div className="perm-groups">
                {PERM_GROUPS.map(([g, perms]) => {
                  const shown = perms.filter(([k]) => rolePerms.has(k));
                  if (!shown.length) return null;
                  return (
                    <fieldset key={g} className="perm-group">
                      <legend>{g}</legend>
                      {shown.map(([k, label]) => {
                        const selfAdmin = isSelf && (k === 'members.manage' || k === 'policy.manage');
                        return (
                          <label key={k} className="check">
                            <input type="checkbox" checked={f.features[k] !== false} disabled={selfAdmin} onChange={() => toggle(k)} />
                            <span>{label}</span>
                          </label>
                        );
                      })}
                    </fieldset>
                  );
                })}
                {!rolePerms.size && <p className="small muted">This role has no features to switch.</p>}
              </div>
            </section>
            <section>
              <h3 className="h3">Signed-in devices</h3>
              <div data-testid="member-sessions">
                {(d.sessions || []).length === 0 ? <p className="small muted" style={{ padding: '0.875rem 0' }}>Not signed in anywhere.</p> : d.sessions.map((s) => (
                  <div key={s.id} className="listrow">
                    <div className="grow">
                      <b>{s.shared ? 'Shared display' : 'Personal device'} <span className="muted small">{s.deviceId}</span></b>
                      <div className="sub">{s.provider === 'org' ? 'Organisation ID' : s.provider === 'email' ? 'Email code' : s.provider} · active {timeAgo(s.lastSeenAt)}</div>
                    </div>
                    <button className="btn" disabled={busy} onClick={() => signOut(s.id)}><Icon name="signout" />Sign out</button>
                  </div>
                ))}
              </div>
              {!isSelf && (d.sessions || []).length > 1 && <button className="btn block" disabled={busy} onClick={() => signOut()}>Sign out everywhere</button>}
              <p className="small muted" style={{ marginTop: '0.625rem' }}>Offline devices stop at their next connection or when their offline period ends.</p>

              {d.boards > 0 && (
                <>
                  <h3 className="h3" style={{ marginTop: '1.75rem' }}>Boards on the server</h3>
                  <p className="small muted" style={{ marginTop: '0.25rem' }}>{d.boards} board{d.boards === 1 ? '' : 's'}. Move them to someone else, for example before removing this member.</p>
                  <div className="stack" style={{ marginTop: '0.875rem', gap: '0.75rem' }}>
                    <select className="select" aria-label="Move boards to" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} data-testid="move-to">
                      <option value="">Move boards to…</option>
                      {members.filter((x) => x.id !== m.id && x.status === 'active' && !['viewer', 'guest'].includes(x.role)).map((x) => <option key={x.id} value={x.memberId}>{x.displayName} · {x.memberId}</option>)}
                    </select>
                    <div className="row">
                      <select className="select" aria-label={`${m.displayName} keeps`} value={keep} onChange={(e) => setKeep(e.target.value)}>
                        <option value="none">{m.displayName.split(' ')[0]} keeps no access</option>
                        <option value="view">{m.displayName.split(' ')[0]} can still view</option>
                        <option value="edit">{m.displayName.split(' ')[0]} can still edit</option>
                      </select>
                      <button className="btn" style={{ flex: 'none' }} disabled={busy || !moveTo} onClick={() => setConfirm('move')}>Move</button>
                    </div>
                  </div>
                </>
              )}
              <h3 className="h3" style={{ marginTop: '1.75rem' }}>Account</h3>
              {protectedMember && <p className="small muted" style={{ marginTop: '0.25rem' }}>{m.isOwner ? 'The owner cannot be paused, removed or reset here. Use ownership handover in Organisation.' : 'You cannot pause, remove or reset yourself.'}</p>}
              <div className="row" style={{ flexWrap: 'wrap', marginTop: '0.875rem' }}>
                {m.status === 'invited' && m.email && mail && <button className="btn" disabled={busy} onClick={() => run(async () => { await post(`/api/admin/members/${m.id}/resend`); onChanged('Invitation resent'); })}><Icon name="mail" />Resend invitation</button>}
                {!protectedMember && ['active', 'invited'].includes(m.status) && <button className="btn" disabled={busy} onClick={() => setConfirm('reset-access')}><Icon name="key" />{m.email && mail ? 'Reset access' : 'New activation secret'}</button>}
                {!protectedMember && m.role === 'admin' && m.mfaEnabled && <button className="btn" disabled={busy} onClick={() => setConfirm('reset-mfa')}><Icon name="shield" />Reset two-step</button>}
                {!protectedMember && m.status === 'active' && <button className="btn" disabled={busy} onClick={() => setConfirm('suspend')}>Pause access</button>}
                {!protectedMember && m.status === 'suspended' && <button className="btn" disabled={busy} onClick={() => status('reactivate', `${m.displayName} reactivated`)}>Reactivate</button>}
                {!protectedMember && m.status !== 'cancelled' && <button className="btn danger" disabled={busy} onClick={() => setConfirm('cancel')}><Icon name="trash" />Remove</button>}
              </div>
            </section>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </Dialog>
      {confirm && (
        <Dialog title={CONFIRM[confirm][0]} labelledBy="confirm-title" onClose={() => setConfirm(null)} footer={<>
          <button className="btn" onClick={() => setConfirm(null)}>Cancel</button>
          <button className={`btn ${confirm === 'cancel' ? 'danger' : 'primary'}`} onClick={doConfirm}>{CONFIRM[confirm][2]}</button>
        </>}>
          <p className="muted">{CONFIRM[confirm][1]}</p>
        </Dialog>
      )}
      {secret && (
        <Dialog title="New activation details" labelledBy="secret-title" onClose={() => setSecret(null)} footer={<button className="btn primary" onClick={() => setSecret(null)}>Done</button>}>
          <p className="muted">Give these to <b>{m.displayName}</b> in person. The secret is shown only once.</p>
          <dl className="review" style={{ marginTop: '1rem' }}>
            <dt>Organisation code</dt><dd><code>{secret.orgCode}</code></dd>
            <dt>Member ID</dt><dd><code>{m.memberId}</code></dd>
            <dt>Activation secret</dt><dd><code data-testid="reset-secret" style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '0.08em' }}>{secret.activationSecret}</code></dd>
          </dl>
        </Dialog>
      )}
      {reauth}
    </>
  );
}

function ThresholdField({ label, hint, value, min, max, busy, onSave, testid }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const n = Math.floor(Number(v));
  return (
    <form className="field" onSubmit={(e) => { e.preventDefault(); onSave(n); }}>
      <label htmlFor={testid}>{label}</label>
      <div className="row">
        <input id={testid} className="input" type="number" min={min} max={max} value={v} onChange={(e) => setV(e.target.value)} data-testid={testid} aria-describedby={`${testid}-hint`} />
        <button className="btn" disabled={busy || v === '' || n === value || n < min || n > max}>Save</button>
      </div>
      <span className="hint" id={`${testid}-hint`}>{hint}</span>
    </form>
  );
}

function Organisation({ me, members, refresh, onChanged }) {
  const [settings, setSettings] = useState(null);
  const [quota, setQuota] = useState('');
  const [handover, setHandover] = useState(undefined);
  const [target, setTarget] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [reauth, fresh] = useFresh();
  const { busy, error, run } = useAction();
  const toast = useToast();

  const load = useCallback(async () => {
    const [s, h] = await Promise.all([get('/api/admin/settings'), get('/api/admin/handover')]);
    setSettings(s); setQuota(s.defaultQuotaMb ?? ''); setHandover(h.handover);
  }, []);
  useEffect(() => { run(load); }, [load, run]);

  const owner = members.find((x) => x.isOwner);
  const eligible = members.filter((x) => x.role === 'admin' && x.status === 'active' && x.mfaEnabled && x.id !== me.id);
  const saveSettings = (patchBody) => run(async () => {
    setSettings(await put('/api/admin/settings', patchBody));
    toast('Organisation settings saved');
  });
  const start = () => run(async () => {
    setConfirm(null);
    const chosen = eligible.find((x) => x.id === target);
    const r = await fresh(() => post('/api/admin/handover', { memberId: chosen.memberId }));
    setHandover(r.handover);
    toast(`Ownership request sent to ${chosen.displayName}`);
  });
  const accept = () => run(async () => {
    setConfirm(null);
    await fresh(() => post('/api/admin/handover/accept'));
    toast('You are now the primary owner');
    await refresh?.();
    onChanged(); load();
  });
  const cancel = () => run(async () => {
    await post('/api/admin/handover/cancel');
    toast(handover?.to.id === me.id ? 'You declined the ownership request' : 'Ownership request cancelled');
    load();
  });

  return (
    <div className="admin-grid org-grid">
      <section className="card">
        <h2 className="h2">Server storage</h2>
        <p className="muted" style={{ marginTop: '0.375rem' }}>Where members can keep boards besides their own device. Nothing here is sent to Drive or OneDrive.</p>
        {!settings ? <LoadingState /> : (
          <div className="stack" style={{ marginTop: '1.25rem', gap: '1.25rem' }}>
            <label className="check">
              <input type="checkbox" checked={settings.orgStorage} disabled={busy} onChange={(e) => saveSettings({ orgStorage: e.target.checked })} data-testid="org-storage" />
              <span>Allow saving boards on the organisation server<div className="small muted">When off, boards stay on each device. Saved versions are kept.</div></span>
            </label>
            <form className="field" onSubmit={(e) => { e.preventDefault(); saveSettings({ defaultQuotaMb: quota === '' ? null : Math.floor(Number(quota)) }); }}>
              <label htmlFor="org-quota">Default storage per person (MB)</label>
              <div className="row">
                <input id="org-quota" className="input" type="number" min={0} max={1000000} value={quota} placeholder={String(settings.serverDefaultQuotaMb)} onChange={(e) => setQuota(e.target.value)} data-testid="org-quota" aria-describedby="org-quota-hint" />
                <button className="btn" disabled={busy || String(quota) === String(settings.defaultQuotaMb ?? '')}>Save</button>
              </div>
              <span className="hint" id="org-quota-hint">Blank uses the server default of {settings.serverDefaultQuotaMb} MB. A person’s own limit wins.</span>
            </form>
          </div>
        )}
      </section>

      <section className="card" data-testid="live-policy">
        <h2 className="h2">Live sessions</h2>
        <p className="muted" style={{ marginTop: '0.375rem' }}>Rules every host’s sessions follow. Attendance thresholds apply when a session sets none of its own.</p>
        {!settings ? <LoadingState /> : (
          <div className="stack" style={{ marginTop: '1.25rem', gap: '1.25rem' }}>
            <label className="check">
              <input type="checkbox" checked={settings.liveGuests} disabled={busy} onChange={(e) => saveSettings({ liveGuests: e.target.checked })} data-testid="live-guests" />
              <span>Allow guests through signed links<div className="small muted">Guests give a name only, always wait for the host, and never count as verified attendance.</div></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={settings.peerPrivateChat} disabled={busy} onChange={(e) => saveSettings({ peerPrivateChat: e.target.checked })} data-testid="peer-private" />
              <span>Allow private chat between participants<div className="small muted">Leave off where participants are minors. Private messages with hosts stay available.</div></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={settings.recording} disabled={busy} onChange={(e) => saveSettings({ recording: e.target.checked })} data-testid="live-recording" />
              <span>Allow hosts to record sessions<div className="small muted">Recordings are made on the host’s device, show an indicator to everyone, and never include private chat.</div></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={settings.shareLinks} disabled={busy} onChange={(e) => saveSettings({ shareLinks: e.target.checked })} data-testid="share-links" />
              <span>Allow recordings to be shared with anyone who has the link<div className="small muted">Off: recordings open only for signed-in people invited to the session. Leave off where participants are minors.</div></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={settings.groupTalk} disabled={busy} onChange={(e) => saveSettings({ groupTalk: e.target.checked })} data-testid="group-talk" />
              <span>Allow talking inside breakout groups<div className="small muted">Hosts choose each time. Off: groups work by chat and a shared board, which hosts can always read.</div></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={settings.cloudDrives} disabled={busy} onChange={(e) => saveSettings({ cloudDrives: e.target.checked })} data-testid="cloud-drives" />
              <span>Allow saving to a person’s own Google Drive or OneDrive<div className="small muted">Each person connects their own and chooses which boards go there. Off: existing connections stop working here.</div></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={settings.voice} disabled={busy} onChange={(e) => saveSettings({ voice: e.target.checked })} data-testid="voice-on" />
              <span>Allow voice typing and spoken captions<div className="small muted">Speech is read on the person’s device, or on your own speech server if one is set up. Audio is never stored.</div></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={settings.browserCloudSpeech} disabled={busy || !settings.voice} onChange={(e) => saveSettings({ browserCloudSpeech: e.target.checked })} data-testid="voice-cloud" />
              <span>Allow the browser maker’s online speech service<div className="small muted">Voices are then sent to that company (Google for Chrome) once a person agrees. Leave off where participants are minors.</div></span>
            </label>
            <ThresholdField label="Late after (minutes)" hint="Joining this long after the start counts as late." value={settings.lateMinutes} min={0} max={240} busy={busy} onSave={(v) => saveSettings({ lateMinutes: v })} testid="late-minutes" />
            <ThresholdField label="Partial below (% of session)" hint="Attending less than this share of the session counts as partial." value={settings.partialPercent} min={1} max={100} busy={busy} onSave={(v) => saveSettings({ partialPercent: v })} testid="partial-percent" />
          </div>
        )}
      </section>

      <section className="card" data-testid="astra-policy">
        <h2 className="h2">Astra</h2>
        <p className="muted" style={{ marginTop: '0.375rem' }}>The assistant on the board. It reads only the scope a person chooses and cites its sources. Its model is set up on the server (see docs/ASTRA.md); no paid AI service is used.</p>
        {!settings ? <LoadingState /> : (
          <div className="stack" style={{ marginTop: '1.25rem', gap: '1.25rem' }}>
            <AstraModelStatus />
            <label className="check">
              <input type="checkbox" checked={settings.astra} disabled={busy} onChange={(e) => saveSettings({ astra: e.target.checked })} data-testid="astra-on" />
              <span>Allow members to use Astra<div className="small muted">Only people whose role includes Astra can use it. Each use is logged without its words.</div></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={settings.astraCloud} disabled={busy} onChange={(e) => saveSettings({ astraCloud: e.target.checked })} data-testid="astra-cloud" />
              <span>Allow a model on a cloud server<div className="small muted">Off: Astra works only with a model on this server or on your own network, so board content stays inside.</div></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={settings.astraLibrary} disabled={busy} onChange={(e) => saveSettings({ astraLibrary: e.target.checked })} data-testid="astra-library" />
              <span>Astra library<div className="small muted">Board owners can add saved boards; Astra then searches them for people who can open them.</div></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={settings.astraWeb} disabled={busy} onChange={(e) => saveSettings({ astraWeb: e.target.checked })} data-testid="astra-web" />
              <span>Live web lookup through Google<div className="small muted">Sends only a short public query that the person approves (no board content, names, contacts or figures) to Google, using this server’s key and daily limit. Off: people can still open a Google search themselves.</div></span>
            </label>
          </div>
        )}
      </section>

      <section className="card" data-testid="ownership">
        <h2 className="h2">Ownership</h2>
        <p className="muted" style={{ marginTop: '0.375rem' }}>The primary owner can’t be removed. Ownership moves only when another admin accepts it, and both confirm with two-step verification.</p>
        <div className="well" style={{ marginTop: '1.25rem' }}>
          <div className="small muted">Primary owner</div>
          <b>{owner ? `${owner.displayName} · ${owner.memberId}` : '…'}</b>
        </div>
        {handover === undefined ? null : handover ? (
          <div className="notice" style={{ marginTop: '1rem' }}>
            <Icon name="key" />
            <div className="grow">
              {handover.expired
                ? <b>The request to {handover.to.name} has expired.</b>
                : handover.to.id === me.id
                  ? <b>{handover.from.name} wants to make you the primary owner.</b>
                  : <b>Waiting for {handover.to.name} to accept ownership.</b>}
              <div className="small muted">Requested {fmtTime(handover.createdAt)} · {handover.expired ? 'expired' : 'expires'} {fmtTime(handover.expiresAt)}</div>
              <div className="row" style={{ marginTop: '0.875rem', flexWrap: 'wrap' }}>
                {handover.to.id === me.id && !handover.expired && <button className="btn primary" disabled={busy} onClick={() => setConfirm('accept')}>Accept ownership</button>}
                {(handover.to.id === me.id || handover.from.id === me.id) && <button className="btn" disabled={busy} onClick={cancel}>{handover.to.id === me.id ? 'Decline' : 'Cancel request'}</button>}
              </div>
            </div>
          </div>
        ) : me.isOwner ? (
          eligible.length ? (
            <form className="field" style={{ marginTop: '1.25rem' }} onSubmit={(e) => { e.preventDefault(); if (target) setConfirm('start'); }}>
              <label htmlFor="handover-target">Hand ownership to</label>
              <div className="row">
                <select id="handover-target" className="select" required value={target} onChange={(e) => setTarget(e.target.value)} data-testid="handover-target">
                  <option value="">Choose an admin</option>
                  {eligible.map((x) => <option key={x.id} value={x.id}>{x.displayName} · {x.memberId}</option>)}
                </select>
                <button className="btn" style={{ flex: 'none' }} disabled={busy || !target}>Request handover</button>
              </div>
            </form>
          ) : <p className="small muted" style={{ marginTop: '1rem' }}>To hand over, first add another admin who has turned on two-step verification.</p>
        ) : <p className="small muted" style={{ marginTop: '1rem' }}>Only the primary owner can start a handover.</p>}
        <ErrorText>{error}</ErrorText>
      </section>

      {confirm && (
        <Dialog title={confirm === 'start' ? 'Request ownership handover?' : 'Accept ownership?'} labelledBy="handover-title" onClose={() => setConfirm(null)} footer={<>
          <button className="btn" onClick={() => setConfirm(null)}>Cancel</button>
          <button className="btn primary" onClick={confirm === 'start' ? start : accept}>{confirm === 'start' ? 'Send request' : 'Accept ownership'}</button>
        </>}>
          <p className="muted">{confirm === 'start'
            ? `${eligible.find((x) => x.id === target)?.displayName} will be asked to accept within 72 hours. You stay the owner until they do, then you remain an admin.`
            : 'You become the primary owner. The current owner stays an admin. This is recorded in the audit log.'}</p>
        </Dialog>
      )}
      {reauth}
    </div>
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
  const [range, setRange] = useState({ from: '', to: '' });
  const { busy, error, run } = useAction();
  useEffect(() => { get('/api/admin/audit?limit=200').then((r) => setEvents(r.events), () => setEvents([])); }, []);
  // Downloads the CSV through fetch so the request carries this device's headers.
  const exportCsv = () => run(async () => {
    const q = new URLSearchParams(Object.entries(range).filter(([, v]) => v));
    await download(`/api/admin/audit/export?${q}`, 'audit.csv');
  });
  return (
    <section className="card" style={{ marginTop: '1.5rem' }}>
      <div className="spread" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div>
          <h2 className="h2">Audit log</h2>
          <p className="muted" style={{ marginTop: '0.375rem' }}>Security and membership events. Codes, tokens and passwords are never recorded.</p>
        </div>
        <div className="row audit-export">
          <label className="field small">From<input className="input" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
          <label className="field small">To<input className="input" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
          <button className="btn" disabled={busy} onClick={exportCsv}><Icon name="download" />Export CSV</button>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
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

function AstraModelStatus() {
  const [s, setS] = useState(null);
  useEffect(() => { get('/api/astra/status').then(setS, (e) => setS({ error: e.message })); }, []);
  if (!s) return <div className="small muted">Checking Astra’s model…</div>;
  if (s.error) return <div className="small muted">{s.error}</div>;
  const m = s.model;
  return (
    <div className="well" data-testid="astra-model-status">
      <div className="small muted">Model</div>
      <b>{m.state === 'ready' ? `${m.model} · ${m.where}` : m.state === 'off' ? 'Not connected' : m.state === 'blocked' ? 'Blocked' : 'Not answering'}</b>
      {m.state !== 'ready' && <div className="small muted">{m.message}</div>}
    </div>
  );
}
