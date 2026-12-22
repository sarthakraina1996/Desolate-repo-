// Connections to other systems (administrators), and each person's own calendar address.
import { useEffect, useState } from 'react';
import { get, post, api } from '../lib/api.js';
import { Icon } from '../ui/icons.jsx';
import { Dialog, Field, ErrorText, useAction, useToast, fmtTime, fmtDate } from '../ui/common.jsx';

const del = (p) => api(p, { method: 'DELETE' });
const KIND = {
  oneroster: ['Class lists by OneRoster', 'Reads classes and people from systems that offer OneRoster 1.1 or 1.2.', 'rollcall'],
  moodle: ['Class lists from Moodle', 'Reads courses and enrolments with a web service token.', 'lesson'],
  webhook: ['Tell another system', 'Sends a signed notice when a session is scheduled or ends.', 'link'],
};
const base = '/api/admin/connectors';

// Something shown once: select it or copy it, then it is gone.
function Once({ label, value, hint }) {
  const toast = useToast();
  return (
    <Field label={label} hint={hint}>
      <div className="row once"><input className="input" readOnly value={value} onFocus={(e) => e.target.select()} data-testid="once" />
        <button type="button" className="btn" onClick={() => navigator.clipboard.writeText(value).then(() => toast('Copied'), () => toast('Select the text and copy it'))}><Icon name="copy" />Copy</button></div>
    </Field>
  );
}

export function Connections() {
  const toast = useToast();
  const [data, setData] = useState(null), [adding, setAdding] = useState(null), [lists, setLists] = useState(null), [secret, setSecret] = useState(null), [removing, setRemoving] = useState(null);
  const { busy, error, run } = useAction();
  const load = () => get(base).then(setData);
  useEffect(() => { run(load); }, []);
  if (!data) return <><p className="muted" style={{ padding: '2rem 0' }}>Loading…</p><ErrorText>{error}</ErrorText></>;
  const act = (c, path, body, msg) => run(async () => { await post(`${base}/${c.id}/${path}`, body); if (msg) toast(msg); if (path === 'test') await new Promise((r) => { setTimeout(r, 700); }); await load(); });
  return (
    <div className="stack" style={{ marginTop: '1.5rem', gap: '1.5rem' }}>
      <section className="card">
        <h2 className="h2">Connections</h2>
        <p className="muted" style={{ marginTop: '0.375rem' }}>Link Bright Board to your learning or business systems. Class lists are always shown to you before anything changes, and passwords are never read or sent.</p>
        <div className="connect-kinds">
          {Object.entries(KIND).map(([k, [name, text, icon]]) => <button key={k} className="connect-kind" onClick={() => setAdding(k)}><Icon name={icon} size={28} /><span><b>{name}</b><span>{text}</span></span></button>)}
        </div>
        {data.connectors.map((c) => (
          <div key={c.id} className="listrow connect-row" data-testid="connection">
            <Icon name={KIND[c.kind][2]} />
            <div className="grow">
              <b>{c.name}</b> {c.paused ? <span className="chip grey">Paused</span> : c.lastOk === false ? <span className="chip red">Needs attention</span> : c.lastOk ? <span className="chip green">Working</span> : <span className="chip">New</span>}
              <div className="sub">{new URL(c.url).host}{c.lastAt ? ` · ${c.lastNote} · ${fmtTime(c.lastAt)}` : ''}</div>
              {!!c.deliveries?.length && <details className="small"><summary>Recent notices</summary><ul className="deliveries">{c.deliveries.map((d) => <li key={d.id}><span>{data.events[d.event] || 'Test'} · {fmtTime(d.createdAt)}</span><span className={d.state === 'failed' ? 'error' : 'muted'}>{d.state === 'sent' ? 'Delivered' : d.state === 'failed' ? `Gave up after ${d.attempts} tries` : d.attempts ? `${d.note}, will try again` : 'Sending'}</span></li>)}</ul></details>}
            </div>
            <div className="row">
              {c.kind === 'webhook' ? <button className="btn" disabled={busy || c.paused} onClick={() => act(c, 'test', {}, 'Test sent')}>Send a test</button> : <button className="btn" disabled={c.paused} onClick={() => setLists(c)}>Choose classes</button>}
              <button className="btn" disabled={busy} onClick={() => act(c, 'pause', { on: !c.paused })}>{c.paused ? 'Resume' : 'Pause'}</button>
              <button className="btn ghost icon-only" aria-label={`Remove ${c.name}`} onClick={() => setRemoving(c)}><Icon name="trash" size={20} /></button>
            </div>
          </div>
        ))}
      </section>
      <section className="card">
        <div className="spread"><h2 className="h2">Keys for reports</h2><button className="btn" disabled={busy} onClick={() => run(async () => { const r = await post('/api/admin/data-keys', { name: 'Reports' }); setSecret({ title: 'Your new key', label: 'Key', value: r.key, hint: 'Shown once. It can read sessions and attendance for your organisation, and nothing else, for one year.' }); await load(); })}><Icon name="key" />New key</button></div>
        <p className="muted" style={{ marginTop: '0.375rem' }}>A business system can fetch attendance itself, read only: <code>{data.dataUrl}/attendance?from=2026-04-01</code> and <code>/sessions</code>, with the header <code>Authorization: Bearer</code> and the key.</p>
        {data.keys.map((k) => <div key={k.id} className="listrow"><Icon name="key" /><div className="grow"><b>{k.name}</b><div className="sub">Made {fmtDate(k.createdAt)} · {k.lastUsedAt ? `last used ${fmtTime(k.lastUsedAt)}` : 'never used'} · ends {fmtDate(k.expiresAt)}</div></div><button className="linkbtn" disabled={busy} onClick={() => run(async () => { await del(`/api/admin/data-keys/${k.id}`); await load(); toast('Key revoked. It stopped working now.'); })}>Revoke</button></div>)}
      </section>
      <ErrorText>{error}</ErrorText>
      {adding && <AddConnection kind={adding} events={data.events} onClose={() => setAdding(null)} onAdded={(r) => { setAdding(null); load(); if (r.signingSecret) setSecret({ title: 'Signing secret', label: 'Secret', value: r.signingSecret, hint: 'Shown once. Paste it into the other system so it can check that a notice really came from here.' }); else setLists(r.connector); }} />}
      {lists && <ClassLists c={lists} onClose={() => { setLists(null); load(); }} />}
      {secret && <Dialog title={secret.title} onClose={() => setSecret(null)} footer={<button className="btn primary" onClick={() => setSecret(null)}>I have saved it</button>}><Once {...secret} /></Dialog>}
      {removing && <Dialog title={`Remove ${removing.name}?`} onClose={() => setRemoving(null)} footer={<><button className="btn" onClick={() => setRemoving(null)}>Keep it</button><button className="btn primary" disabled={busy} onClick={() => run(async () => { await del(`${base}/${removing.id}`); setRemoving(null); await load(); })}>Remove</button></>}><p className="muted">Bright Board forgets its sign-in details. People already brought in stay as they are.</p></Dialog>}
    </div>
  );
}

function AddConnection({ kind, events, onClose, onAdded }) {
  const [f, setF] = useState({ name: '', url: '', tokenUrl: '', clientId: '', secret: '', events: ['session.ended'], attendance: false });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const { busy, error, run } = useAction();
  const save = (e) => { e.preventDefault(); run(async () => onAdded(await post(base, { ...f, kind }))); };
  return (
    <Dialog title={KIND[kind][0]} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy} form="add-connection" type="submit">{busy ? 'Adding…' : 'Add'}</button></>}>
      <form id="add-connection" className="stack" onSubmit={save} autoComplete="off">
        <Field label="Name"><input className="input" value={f.name} onChange={set('name')} maxLength={60} placeholder={kind === 'webhook' ? 'Payroll' : 'School LMS'} required /></Field>
        <Field label={kind === 'oneroster' ? 'OneRoster address' : kind === 'moodle' ? 'Moodle address' : 'Send notices to'} hint={kind === 'oneroster' ? 'Ends in /v1p1 or /v1p2' : kind === 'moodle' ? 'The site’s home address' : undefined}><input className="input" type="url" value={f.url} onChange={set('url')} placeholder="https://" required /></Field>
        {kind === 'oneroster' && <><Field label="Sign-in address" hint="The OAuth 2 token address"><input className="input" type="url" value={f.tokenUrl} onChange={set('tokenUrl')} placeholder="https://" required /></Field><Field label="Client ID"><input className="input" value={f.clientId} onChange={set('clientId')} required /></Field></>}
        {kind !== 'webhook' ? <Field label={kind === 'moodle' ? 'Web service token' : 'Client secret'} hint={kind === 'moodle' ? 'It needs core_course_get_courses and core_enrol_get_enrolled_users. Kept encrypted; never shown again.' : 'Read-only roster access is enough. Kept encrypted; never shown again.'}><input className="input" type="password" autoComplete="new-password" value={f.secret} onChange={set('secret')} required /></Field>
          : <fieldset className="rules"><legend>When</legend>{Object.entries(events).map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={f.events.includes(k)} onChange={(e) => setF({ ...f, events: e.target.checked ? [...f.events, k] : f.events.filter((x) => x !== k) })} /><span>{l}</span></label>)}
            <label className="check"><input type="checkbox" checked={f.attendance} disabled={!f.events.includes('session.ended')} onChange={set('attendance')} /><span>Include attendance when it ends<span className="hint">Member IDs, status and minutes. Names are left out.</span></span></label></fieldset>}
        <ErrorText>{error}</ErrorText>
      </form>
    </Dialog>
  );
}

const DOES = { create: ['Add', 'green'], move: ['Move class', ''], same: ['Already here', 'grey'], skip: ['Left alone', 'grey'] };
function ClassLists({ c, onClose }) {
  const [classes, setClasses] = useState(null), [q, setQ] = useState(''), [pick, setPick] = useState({}), [prev, setPrev] = useState(null), [ticks, setTicks] = useState(new Set()), [done, setDone] = useState(null);
  const { busy, error, run } = useAction();
  useEffect(() => { run(async () => { try { setClasses((await post(`${base}/${c.id}/classes`)).classes); } catch (e) { setClasses([]); throw e; } }); }, []);
  const chosen = Object.entries(pick).map(([id, group]) => ({ id, group }));
  const look = () => run(async () => { const r = await post(`${base}/${c.id}/preview`, { classes: chosen }); setPrev(r); setTicks(new Set(r.people.filter((p) => p.action === 'create' || p.action === 'move').map((p) => p.externalId))); });
  const apply = () => run(async () => setDone((await post(`${base}/${c.id}/apply`, { classes: chosen, people: [...ticks] })).results));
  const invites = prev?.people.filter((p) => p.action === 'create' && p.email && ticks.has(p.externalId)).length;
  const shown = (classes || []).filter((x) => !q || `${x.name} ${x.code}`.toLowerCase().includes(q.toLowerCase())).slice(0, 60);
  const secrets = done?.filter((r) => r.activationSecret);
  return (
    <Dialog title={`${c.name}: class lists`} wide onClose={onClose} footer={done ? <button className="btn primary" onClick={onClose}>Done</button> : prev
      ? <><button className="btn" disabled={busy} onClick={() => setPrev(null)}>Back</button><button className="btn primary" disabled={busy || !ticks.size} onClick={apply}>{busy ? 'Working…' : `Apply to ${ticks.size} ${ticks.size === 1 ? 'person' : 'people'}`}</button></>
      : <><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !chosen.length || chosen.some((x) => !x.group.trim())} onClick={look}>{busy && classes ? 'Reading…' : 'See what would change'}</button></>}>
      <ErrorText>{error}</ErrorText>
      {done ? (
        <>
          <p><b>{done.filter((r) => r.ok).length} done</b>{done.some((r) => !r.ok) && `, ${done.filter((r) => !r.ok).length} not changed`}.</p>
          {done.filter((r) => !r.ok).map((r) => <p key={r.externalId} className="small error">{r.name}: {r.why}</p>)}
          {!!secrets.length && <><p className="muted">These people have no email. Hand each their one-time secret with organisation code <b>{secrets[0].orgCode}</b>. They are shown only now.</p><table className="table"><thead><tr><th>Name</th><th>ID</th><th>Secret</th></tr></thead><tbody>{secrets.map((r) => <tr key={r.externalId}><td>{r.name}</td><td>{r.memberId}</td><td><code>{r.activationSecret}</code></td></tr>)}</tbody></table></>}
        </>
      ) : prev ? (
        <>
          <p className="muted">Nothing has changed yet. Untick anyone to leave out.{invites ? ` ${invites} ${invites === 1 ? 'person' : 'people'} will be emailed an invitation.` : ''}</p>
          <div style={{ overflowX: 'auto' }}><table className="table" data-testid="roster-preview"><thead><tr><th><span className="sr-only">Include</span></th><th>Name</th><th>Role</th><th>Class</th><th>What happens</th></tr></thead><tbody>
            {prev.people.map((p) => { const can = p.action === 'create' || p.action === 'move'; return (
              <tr key={p.externalId}><td><input type="checkbox" aria-label={`Include ${p.name}`} disabled={!can} checked={ticks.has(p.externalId)} onChange={(e) => { const n = new Set(ticks); if (e.target.checked) n.add(p.externalId); else n.delete(p.externalId); setTicks(n); }} /></td>
                <td><b>{p.name || 'No name'}</b><div className="small muted">{p.memberId}{p.email ? ` · ${p.email}` : ''}</div></td><td>{p.role === 'teacher' ? 'Teacher' : 'Student'}</td><td style={{ whiteSpace: 'nowrap' }}>{p.from ? `${p.from} → ${p.group}` : p.group}</td>
                <td><span className={`chip ${DOES[p.action][1]}`}>{DOES[p.action][0]}</span>{(p.why || p.also) && <div className="small muted">{p.why || 'Also on another chosen list; the first is used'}</div>}</td></tr>); })}
          </tbody></table></div>
          {!!prev.gone.length && <p className="well small">No longer on these lists: {prev.gone.map((g) => `${g.name} (${g.memberId})`).join(', ')}. They keep their access until you change it in Members.</p>}
        </>
      ) : !classes ? <p className="muted">Reading classes from {c.name}…</p> : !!classes.length && (
        <>
          <input className="input" type="search" placeholder="Search classes" aria-label="Search classes" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="class-pick">{shown.map((x) => (
            <li key={x.id}><label className="check"><input type="checkbox" checked={x.id in pick} onChange={(e) => { const n = { ...pick }; if (e.target.checked) n[x.id] = x.code || x.name; else delete n[x.id]; setPick(n); }} /><span>{x.name}{x.code && x.code !== x.name && <span className="small muted"> · {x.code}</span>}</span></label>
              {x.id in pick && <input className="input" aria-label={`Name for ${x.name} in Bright Board`} title="Class name in Bright Board" value={pick[x.id]} maxLength={60} onChange={(e) => setPick({ ...pick, [x.id]: e.target.value })} />}</li>))}</ul>
          {classes.length > shown.length && <p className="small muted">Showing {shown.length} of {classes.length}. Search to find others.</p>}
        </>
      )}
    </Dialog>
  );
}

// Anyone: their own sessions in Google Calendar, Outlook or Apple Calendar.
export function CalendarDialog({ onClose }) {
  const [state, setState] = useState(null), [url, setUrl] = useState('');
  const { busy, error, run } = useAction();
  useEffect(() => { run(async () => setState(await get('/api/me/calendar'))); }, []);
  const make = () => run(async () => { setUrl((await post('/api/me/calendar')).url); setState(await get('/api/me/calendar')); });
  return (
    <Dialog title="Sessions in your calendar" onClose={onClose}>
      <p className="muted">Add one private address to Google Calendar, Outlook or Apple Calendar, and your scheduled sessions appear there and stay up to date.</p>
      {url ? <Once label="Your calendar address" value={url} hint="In your calendar choose “Add from URL” or “Subscribe”. Anyone with this address can see your session titles and times, so keep it to yourself." />
        : state && <p>{state.feed ? <>You have an address, made {fmtDate(state.feed.createdAt)}{state.feed.lastUsedAt ? ` and last read ${fmtTime(state.feed.lastUsedAt)}` : ', not read yet'}. For safety it is not shown again.</> : 'You have no calendar address yet.'}</p>}
      <div className="row" style={{ marginTop: '1.25rem', flexWrap: 'wrap' }}>
        {!url && <button className="btn primary" disabled={busy || !state} onClick={make}>{state?.feed ? 'Make a new address' : 'Make my address'}</button>}
        {state?.feed && <button className="btn" disabled={busy} onClick={() => run(async () => { await del('/api/me/calendar'); setUrl(''); setState({ feed: null }); })}>Turn off</button>}
      </div>
      {state?.feed && !url && <p className="small muted" style={{ marginTop: '0.75rem' }}>A new address replaces the old one, which stops working.</p>}
      <ErrorText>{error}</ErrorText>
    </Dialog>
  );
}
