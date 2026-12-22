// For the BrainADZ platform operator: organisations, licences and the server's health. The key is
// kept in this page's memory only, so a reload asks for it again.
import { useState } from 'react';
import { ApiError } from '../lib/api.js';
import { Icon } from '../ui/icons.jsx';
import { TopBar, Dialog, Field, ErrorText, useAction, useToast, fmtDate } from '../ui/common.jsx';
import { licenceChip, LicenceUse } from './AdminServer.jsx';

const caller = (key) => async (path, method = 'GET', body) => {
  const r = await fetch(`/api/operator${path}`, { method, headers: { authorization: `Bearer ${key}`, 'x-bright-board': '1', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }).catch(() => { throw new ApiError(0, 'offline', 'The server could not be reached.'); });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(r.status, d?.error, r.status === 404 && path === '/overview' ? 'This server has no operator access set up.' : d?.message || `Request failed (${r.status}).`);
  return d;
};

export default function Operator() {
  const [key, setKey] = useState(''), [ask, setAsk] = useState(null), [d, setD] = useState(null), [open, setOpen] = useState(null);
  const { busy, error, run } = useAction();
  const toast = useToast();
  const load = (call) => run(async () => { const r = await call('/overview'); setAsk(() => call); setD(r); setKey(''); });
  if (!d) return (
    <div className="shell"><TopBar /><main className="content narrow-form">
      <h1 className="h1">Platform operator</h1>
      <p className="lead">For BrainADZ only. Here you set organisations up and manage licences. You see counts, never people or their boards.</p>
      <form className="card stack" style={{ marginTop: '1.5rem' }} onSubmit={(e) => { e.preventDefault(); load(caller(key.trim())); }}>
        <Field label="Operator key"><input className="input" type="password" autoComplete="off" required value={key} onChange={(e) => setKey(e.target.value)} /></Field>
        <ErrorText>{error}</ErrorText>
        <div><button className="btn primary" disabled={busy}>Open</button></div>
      </form>
    </main></div>
  );
  const s = d.server, done = (msg) => { setOpen(null); toast(msg); load(ask); };
  return (
    <div className="shell">
      <TopBar><button className="btn" disabled={busy} onClick={() => load(ask)}>Refresh</button><button className="btn" onClick={() => { setD(null); setAsk(null); }}><Icon name="signout" />Leave</button></TopBar>
      <main className="content">
        <p className="kicker">Platform operator</p>
        <h1 className="h1">Organisations</h1>
        <p className="lead">Version {s.version} · {s.peopleInRooms} in {s.roomsOpen} live room{s.roomsOpen === 1 ? '' : 's'} · {s.diskFreeMb == null ? 'disk space unknown' : `${Math.round(s.diskFreeMb / 1024)} GB free`} · {s.lastBackup ? `backed up ${fmtDate(s.lastBackup)}` : 'never backed up'}</p>
        <ErrorText>{error}</ErrorText>
        {!d.licences && <div className="notice" style={{ marginTop: '1.25rem' }}><Icon name="info" /><div>This server has no licence key (BB_LICENCE_PUBLIC_KEY), so licences are not checked.</div></div>}
        <section className="card" style={{ marginTop: '1.5rem' }}>
          <div className="spread"><h2 className="h2">{d.organisations.length} organisation{d.organisations.length === 1 ? '' : 's'}</h2><button className="btn primary" disabled={!d.mail} title={d.mail ? undefined : 'This server sends no mail'} onClick={() => setOpen({ kind: 'add' })}><Icon name="plus" />Add</button></div>
          {d.organisations.map((o) => (
            <div key={o.id} className="listrow operator-row" data-testid="organisation">
              <div className="grow">
                <b>{o.name}</b> <span className="small muted">{o.code}</span> {o.status === 'suspended' ? <span className="chip red">Paused</span> : o.licence.state !== 'off' && <span className={`chip ${licenceChip(o.licence)[1]}`}>{licenceChip(o.licence)[0]}</span>}
                <div className="sub">{o.boards} board{o.boards === 1 ? '' : 's'} · {o.people.invited} invited · {o.ownerReady ? 'owner signed in' : 'owner not signed in yet'} · {o.lastUsed ? `last used ${fmtDate(o.lastUsed)}` : 'not used yet'}</div>
                <LicenceUse l={o.licence} />
              </div>
              <div className="row">
                {d.licences && <button className="btn" onClick={() => setOpen({ kind: 'licence', o })}>Licence<span className="sr-only"> for {o.name}</span></button>}
                <button className="btn" onClick={() => (o.status === 'suspended' ? run(async () => { await ask(`/organisations/${o.id}/resume`, 'POST', {}); done(`${o.name} resumed`); }) : setOpen({ kind: 'pause', o }))}>{o.status === 'suspended' ? 'Resume' : 'Pause'}<span className="sr-only"> {o.name}</span></button>
              </div>
            </div>
          ))}
        </section>
      </main>
      {open && <Act key={open.kind} open={open} ask={ask} onClose={() => setOpen(null)} onDone={done} />}
    </div>
  );
}

const TEXT = {
  add: ['Add an organisation', 'Add and invite the owner', 'The owner gets an email and sets the organisation up. You never see their link.'],
  licence: ['Install a licence', 'Install', 'Paste a licence made for this organisation’s code.'],
  pause: ['Pause this organisation?', 'Pause', 'People can still sign in, open, download and delete their work. They cannot save here, join sessions or be added until you resume it. It is noted in the organisation’s own audit log.'],
};
function Act({ open: { kind, o }, ask, onClose, onDone }) {
  const [f, setF] = useState({ kind: 'both' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const { busy, error, run } = useAction();
  const go = (e) => {
    e.preventDefault();
    run(async () => {
      if (kind === 'add') { await ask('/organisations', 'POST', f); onDone(`${f.name} added`); }
      else if (kind === 'licence') { await ask(`/organisations/${o.id}/licence`, 'PUT', { licence: f.licence }); onDone('Licence installed'); }
      else { await ask(`/organisations/${o.id}/pause`, 'POST', { reason: f.reason }); onDone(`${o.name} paused`); }
    });
  };
  const [title, action, text] = TEXT[kind];
  return (
    <Dialog title={title} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className={`btn ${kind === 'pause' ? 'danger' : 'primary'}`} form="operator-act" type="submit" disabled={busy}>{action}</button></>}>
      <form id="operator-act" className="stack" onSubmit={go}>
        <p className="muted">{o && <b>{o.name} ({o.code}). </b>}{text}</p>
        {kind === 'add' && <>
          <Field label="Organisation name"><input className="input" required value={f.name || ''} onChange={set('name')} /></Field>
          <Field label="Organisation code" hint="Letters, digits and dashes. People type it to sign in."><input className="input" required value={f.code || ''} onChange={set('code')} /></Field>
          <Field label="Used for"><select className="select" value={f.kind} onChange={set('kind')}><option value="both">Education and corporate</option><option value="education">Education</option><option value="corporate">Corporate</option></select></Field>
          <Field label="Owner’s name"><input className="input" required value={f.ownerName || ''} onChange={set('ownerName')} /></Field>
          <Field label="Owner’s email"><input className="input" type="email" required value={f.ownerEmail || ''} onChange={set('ownerEmail')} /></Field>
        </>}
        {kind === 'licence' && <Field label="Licence"><textarea className="input mono" rows={4} required spellCheck={false} value={f.licence || ''} onChange={set('licence')} /></Field>}
        {kind === 'pause' && <Field label="Reason" hint="The organisation’s administrators see it."><input className="input" maxLength={200} value={f.reason || ''} onChange={set('reason')} /></Field>}
        <ErrorText>{error}</ErrorText>
      </form>
    </Dialog>
  );
}
