// Privacy for administrators: how long things are kept, the notice members read, and erasing
// people who have left.
import { useCallback, useEffect, useState } from 'react';
import { get, post, put } from '../lib/api.js';
import { Icon } from '../ui/icons.jsx';
import { useFresh } from '../ui/fresh.jsx';
import { Dialog, Field, ErrorText, LoadingState, useAction, useToast, fmtDate } from '../ui/common.jsx';
import { DataMap } from './YourData.jsx';

const LIMITS = [
  ['keepMessagesDays', 'Chat, questions and polls', 1, [30, 90, 180, 365]],
  ['keepRecordingsDays', 'Recordings', 1, [30, 90, 180, 365]],
  ['keepAttendanceDays', 'Attendance and guest names', 1, [180, 365, 730, 1825]],
  ['keepAuditDays', 'Audit log', 90, [90, 365, 730, 1825]],
];
const words = (n) => (n % 365 === 0 ? `${n / 365} year${n === 365 ? '' : 's'}` : `${n} days`);

export function PrivacyTab() {
  const toast = useToast();
  const [d, setD] = useState(null), [text, setText] = useState(null), [asking, setAsking] = useState(null), [erasing, setErasing] = useState(null);
  const { busy, error, run } = useAction();
  const load = useCallback(async () => { const r = await get('/api/admin/privacy'); setD(r); setText((t) => t || { privacyNotice: r.privacyNotice, privacyContact: r.privacyContact }); }, []);
  useEffect(() => { run(load); }, [load, run]);
  if (!d) return error ? <ErrorText>{error}</ErrorText> : <LoadingState />;
  const save = (body, msg) => run(async () => { await put('/api/admin/settings', body); await load(); toast(msg); });
  // Setting a limit deletes what is already older, so that is said before it happens.
  const choose = (k, label, v) => { const n = v === '' ? null : Number(v); if (n && (!d[k] || n < d[k])) setAsking({ k, label, n }); else save({ [k]: n }, 'Saved'); };
  const changed = text.privacyNotice !== d.privacyNotice || text.privacyContact !== d.privacyContact;
  return (
    <div className="stack" style={{ gap: '1.5rem', marginTop: '1.5rem' }}>
      <ErrorText>{error}</ErrorText>
      <div className="admin-grid org-grid" style={{ marginTop: 0 }}>
        <section className="card" data-testid="limits">
          <h2 className="h2">How long to keep things</h2>
          <p className="muted" style={{ marginTop: '0.375rem' }}>Counted from when a session ends. Older things are deleted within the hour and cannot be brought back here; backups you made keep them until you delete those.</p>
          <div className="form-grid" style={{ gap: '1rem', marginTop: '1.25rem' }}>
            {LIMITS.map(([k, label, , opts]) => (
              <Field key={k} label={label}>
                <select className="select" value={d[k] ?? ''} disabled={busy} onChange={(e) => choose(k, label, e.target.value)} data-testid={k}>
                  <option value="">Until someone deletes it</option>
                  {[...new Set([...opts, ...(d[k] ? [d[k]] : [])])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{words(n)}</option>)}
                </select>
              </Field>
            ))}
          </div>
        </section>
        <section className="card">
          <h2 className="h2">What members read</h2>
          <form className="stack" style={{ gap: '1rem', marginTop: '1.25rem' }} onSubmit={(e) => { e.preventDefault(); save(text, 'Members see this under Your data and privacy'); }}>
            <Field label="Your privacy notice" hint="Why you use Bright Board, on what basis, and people’s rights. For children, write it so they can understand it."><textarea className="input" rows={5} maxLength={4000} value={text.privacyNotice} onChange={(e) => setText({ ...text, privacyNotice: e.target.value })} /></Field>
            <Field label="Who to contact"><input className="input" maxLength={200} placeholder="An address or a person’s role" value={text.privacyContact} onChange={(e) => setText({ ...text, privacyContact: e.target.value })} /></Field>
            <div><button className="btn primary" disabled={busy || !changed}>Save</button></div>
          </form>
        </section>
      </div>
      <section className="card" data-testid="left">
        <h2 className="h2">People who have left</h2>
        <p className="muted" style={{ marginTop: '0.375rem' }}>Removing someone stops their access and keeps their work. Erasing also deletes what is kept about them.{d.erased ? ` ${d.erased} erased so far.` : ''}</p>
        {!d.left.length ? <p className="muted" style={{ padding: '1.25rem 0 0' }}>No one is waiting. Remove a person under Members first.</p> : d.left.map((p) => (
          <div key={p.id} className="listrow">
            <div className="grow"><b>{p.name}</b><div className="sub">{p.memberId} · removed {fmtDate(p.at)} · {p.boards} board{p.boards === 1 ? '' : 's'} on the server</div></div>
            <button className="btn danger" onClick={() => setErasing(p)}><Icon name="trash" />Erase<span className="sr-only"> {p.name}</span></button>
          </div>
        ))}
      </section>
      <section className="card">
        <h2 className="h2">What Bright Board keeps</h2>
        <DataMap map={d.map} />
      </section>
      {asking && (
        <Dialog title={`Keep ${asking.label.toLowerCase()} for ${words(asking.n)}?`} onClose={() => setAsking(null)} footer={<>
          <button className="btn" onClick={() => setAsking(null)}>Cancel</button>
          <button className="btn danger" onClick={() => { const { k, n } = asking; setAsking(null); save({ [k]: n }, 'Saved. Older things go within the hour.'); }}>Delete anything older</button>
        </>}><p className="muted">Everything of this kind older than {words(asking.n)} is deleted, now and from now on. It cannot be undone.</p></Dialog>
      )}
      {erasing && <Erase person={erasing} onClose={() => { setErasing(null); run(load); }} />}
    </div>
  );
}

function Erase({ person: p, onClose }) {
  const [typed, setTyped] = useState(''), [done, setDone] = useState(null);
  const [people, setPeople] = useState([]), [to, setTo] = useState('');
  useEffect(() => { if (p.boards) get('/api/admin/members').then((r) => setPeople(r.members.filter((m) => m.status === 'active' && !['viewer', 'guest'].includes(m.role))), () => {}); }, [p.boards]);
  const erase = async () => {
    // The code comes first, so boards are not moved for an erasure that then does not happen.
    await fresh(() => post(`/api/admin/members/${p.id}/erase`, { confirm: '' }).catch((e) => { if (e.code !== 'confirm') throw e; }));
    if (to) await post(`/api/admin/members/${p.id}/reassign`, { toMemberId: to });
    setDone(await post(`/api/admin/members/${p.id}/erase`, { confirm: typed }));
  };
  const [prompt, fresh] = useFresh();
  const { busy, error, run } = useAction();
  if (done) return (
    <Dialog title={`${p.name} was erased`} onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <p className="muted">{done.removed.boards} board{done.removed.boards === 1 ? '' : 's'}, the words of {done.removed.messages} message{done.removed.messages === 1 ? '' : 's'}, and their name, address, sign-ins and preferences are gone.</p>
      <h3 className="h3" style={{ marginTop: '1.25rem' }}>Still to know</h3>
      <ul className="plain-list">{done.left.map((l) => <li key={l}>{l}</li>)}</ul>
    </Dialog>
  );
  return (
    <>
      <Dialog title={`Erase ${p.name}?`} onClose={onClose} footer={<>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn danger" form="erase" type="submit" disabled={busy || typed.trim().toLowerCase() !== p.memberId.toLowerCase()}>{busy ? 'Erasing…' : 'Erase for good'}</button>
      </>}>
        <form id="erase" className="stack" onSubmit={(e) => { e.preventDefault(); run(erase); }}>
          <p className="muted">Their name, address, sign-ins, messages and preferences are deleted. Attendance and history stay as counts without a name.</p>
          {p.boards > 0 && <Field label={`Their ${p.boards} board${p.boards === 1 ? '' : 's'}`} hint={to ? 'Moved with every version. What is written on them stays as it is.' : 'Deleted with every version. This cannot be undone.'}>
            <select className="select" value={to} onChange={(e) => setTo(e.target.value)} data-testid="erase-boards"><option value="">Delete {p.boards === 1 ? 'it' : 'them'}</option>{people.map((m) => <option key={m.id} value={m.memberId}>Give {p.boards === 1 ? 'it' : 'them'} to {m.displayName} · {m.memberId}</option>)}</select>
          </Field>}
          <Field label={`Type ${p.memberId} to confirm`}><input className="input" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>
          <ErrorText>{error}</ErrorText>
        </form>
      </Dialog>
      {prompt}
    </>
  );
}
