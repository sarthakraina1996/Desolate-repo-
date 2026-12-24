// Live sessions: what is live now, what is coming up, and (for hosts) scheduling, join links
// and room rules. Links are shown in full once, when created; only a keyed hash is stored.
import { useEffect, useState } from 'react';
import { get, post, patch } from '../lib/api.js';
import { Icon } from '../ui/icons.jsx';
import AppShell from '../ui/Shell.jsx';
import { PageHead, Dialog, Field, ErrorText, useAction, useRouter, useToast, fmtTime } from '../ui/common.jsx';
import { can } from '@shared/roles.js';
import { AttendanceDialog, AttendanceReport, CheckinDialog } from '../live/Attendance.jsx';
import { CalendarDialog } from './Connections.jsx';
import { RecordingsDialog } from '../live/Delivery.jsx';
import { ForWhom, useWho, firstChoice, audienceBody, chosenIn, whoProblem, WhatsAppList, Notices, whenLine } from '../live/ForWhom.jsx';
import { PlacesGrid } from '../live/GoLive.jsx';
import { listBoards } from '../lib/idb.js';
import { createBoard } from '../lib/boards.js';
import { keepsInCloud } from '../lib/sync.js';
import { isPhone } from '../lib/phone.js';

const EMAIL_KEY = 'bb-tell-email';
const EXPIRY = [[1, '1 hour'], [8, '8 hours'], [24, '1 day'], [168, '7 days'], [720, '30 days']];

export default function Live({ me, refresh, offline, onSignOut }) {
  const { go } = useRouter();
  const u = me.user;
  const [sessions, setSessions] = useState(null);
  const [policy, setPolicy] = useState(null);
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState(null);
  const [register, setRegister] = useState(null);
  const [recordings, setRecordings] = useState(null);
  const [reports, setReports] = useState(false);
  const [cal, setCal] = useState(false);
  const [ready, setReady] = useState(null);
  const [live, setLive] = useState(false);
  const [mine, setMine] = useState(false);
  const [error, setError] = useState('');
  const [prep, setPrep] = useState({ reviews: {}, preps: {} });
  const host = can(u, 'session.run');
  const load = () => {
    if (host) get('/api/prep/summary').then(setPrep, () => {});
    return get('/api/live/sessions').then((r) => setSessions(r.sessions), (e) => { setError(e.message); setSessions([]); });
  };
  useEffect(() => { load(); if (host) get('/api/live/policy').then(setPolicy, () => {}); }, []);
  // Live state changes on other devices; refresh while the page is open.
  useEffect(() => { const t = setInterval(load, 15000); return () => clearInterval(t); }, []);

  const groups = (sessions || []).reduce((acc, s) => { (acc[s.status] = acc[s.status] || []).push(s); return acc; }, {});
  return (
    <AppShell me={me} refresh={refresh} offline={offline} onSignOut={onSignOut} at="live">
        <PageHead title={<>Live sessions</>} side={<>
        <button className="btn icon-only" onClick={() => setCal(true)} disabled={offline} aria-label="Add to your calendar" title="Add to your calendar"><Icon name="calendar" /></button>
        {host && <button className="btn" onClick={() => setMine(true)} disabled={offline}><Icon name="play" />My recordings</button>}
        {host && <button className="btn" onClick={() => setReports(true)} disabled={offline}><Icon name="rollcall" />Attendance</button>}
        {host && !isPhone() && <button className="btn" onClick={() => setLive(true)}><Icon name="studio" />Go live</button>}
        {host && <button className="btn primary" onClick={() => setCreating(true)} disabled={offline}><Icon name="plus" />New session</button>}
        </>} lead={<>{host ? 'Private classrooms and meetings. People join with their own account; guests only through a link you create.' : 'Sessions you are invited to appear here. Join when the host starts.'}</>} />
        <ErrorText>{error}</ErrorText>
        <Notices offline={offline} go={go} join={false} />
        {sessions === null ? <p className="muted" style={{ padding: '2rem 0' }}>Loading…</p>
          : sessions.length === 0 ? (
            <section className="card empty" style={{ marginTop: '2rem' }}>
              <div className="empty-boards" aria-hidden="true"><i /><i /><i /></div>
              <p className="h3">No sessions yet</p>
              <p className="muted">{host ? 'Schedule one, or open a board and choose Go live to present it.' : 'When a host schedules a session for your class or team, it shows up here.'}</p>
              {host && <button className="btn primary" style={{ marginTop: '0.75rem' }} onClick={() => setCreating(true)} disabled={offline}><Icon name="calendar" />Schedule a session</button>}
            </section>
          ) : ['live', 'scheduled', 'ended'].filter((k) => groups[k]).map((k) => (
            <section key={k} className={`card live-list${k === 'live' ? ' now' : ''}`}>
              <h2 className="h2">{k === 'live' ? 'Live now' : k === 'scheduled' ? 'Coming up' : 'Recently ended'}</h2>
              {groups[k].map((s) => (
                <div key={s.id} className="listrow">
                  <DateTile session={s} />
                  <span className="grow">
                    <b>{s.title}</b>
                    <span className="sub">{[s.host.id === u.id ? 'You host' : `Hosted by ${s.host.name}`, s.scheduledFor && fmtTime(s.scheduledFor), s.people ? `${s.people.length} ${s.people.length === 1 ? 'person' : 'people'} chosen` : s.groups?.length ? s.groups.join(', ') : s.audience === 'org' ? 'Whole organisation' : s.audience === 'links' ? 'Link only' : ''].filter(Boolean).join(' · ')}</span>
                  </span>
                  {s.status === 'live' && <span className="live-pill"><span className="dot" />Live now</span>}
                  {prep.preps[s.id] && (
                    <button className="btn" onClick={() => go(prep.preps[s.id].owner === false ? `/prepare/${prep.preps[s.id].id}` : `/review/${prep.preps[s.id].sourceId}`)} data-testid="session-prep">
                      <Icon name={s.kind === 'meeting' ? 'tasks' : 'lesson'} />{prep.preps[s.id].status === 'approved' ? (s.kind === 'meeting' ? 'Agenda ready' : 'Lesson ready') : `Preparing · ${prep.preps[s.id].approved}/${prep.preps[s.id].total}`}
                    </button>
                  )}
                  {(s.role === 'host' || s.role === 'cohost') && s.status === 'ended' && (
                    <button className="btn" onClick={() => go(`/review/${s.id}`)} data-testid="session-review">
                      <Icon name={s.kind === 'meeting' ? 'notes' : 'homework'} />{s.kind === 'meeting' ? 'Minutes' : 'Review'}{prep.reviews[s.id] === 'approved' ? ' ✓' : ''}
                    </button>
                  )}
                  {(s.role === 'host' || s.role === 'cohost') && s.status !== 'scheduled' && <button className="btn" onClick={() => setRegister(s)}><Icon name="rollcall" />Attendance</button>}
                  {(s.role === 'host' || s.role === 'cohost') && s.status !== 'scheduled' && <button className="btn" onClick={() => setRecordings(s)} data-testid="session-recordings"><Icon name="play" />Recordings</button>}
                  {(s.role === 'host' || s.role === 'cohost') && s.status !== 'ended' && <button className="btn" onClick={() => setManaging(s)}><Icon name="settings" />Manage</button>}
                  {s.status !== 'ended' && <button className={`btn${s.status === 'live' ? ' primary' : ''}`} onClick={() => go(`/live/${s.id}`)} disabled={offline}>{s.role === 'host' || s.role === 'cohost' ? 'Open room' : 'Join'}</button>}
                </div>
              ))}
            </section>
          ))}
      {cal && <CalendarDialog onClose={() => setCal(false)} />}
      {creating && <SessionForm me={me} policy={policy} onClose={() => setCreating(false)} onSaved={(s, told) => { setCreating(false); load(); setReady({ session: s, told }); }} />}
      {ready && <Ready {...ready} onClose={() => setReady(null)} onMore={() => { setManaging(ready.session); setReady(null); }} />}
      {live && <LiveFrom me={me} onClose={() => setLive(false)} />}
      {mine && <RecordingsDialog onClose={() => setMine(false)} />}
      {managing && <Manage initial={managing} policy={policy} onClose={() => { setManaging(null); load(); }} />}
      {reports && <Dialog title="Attendance reports" wide onClose={() => setReports(false)} footer={<button className="btn primary" onClick={() => setReports(false)}>Done</button>}><AttendanceReport embedded /></Dialog>}
      {register && <AttendanceDialog sessionId={register.id} onClose={() => setRegister(null)} />}
      {recordings && <RecordingsDialog sessionId={recordings.id} onClose={() => setRecordings(null)} />}
    </AppShell>
  );
}

// The day a session is on, like a leaf of a calendar; what kind it is when it has no day.
function DateTile({ session: s }) {
  const d = s.scheduledFor || (s.status === 'ended' && s.endedAt);
  if (!d || s.status === 'live') return <span className="session-ic"><Icon name={s.kind === 'meeting' ? 'decision' : 'lesson'} /></span>;
  const at = new Date(d);
  return <span className={`date-tile${s.status === 'ended' ? ' past' : ''}`} aria-hidden="true"><i>{at.toLocaleDateString(undefined, { month: 'short' })}</i><b>{at.getDate()}</b></span>;
}

export function SessionForm({ me, policy, session, defaults, boardId, onClose, onSaved, submitLabel }) {
  const u = me.user;
  const base = session || defaults || {};
  const st = base.settings || {};
  const who = useWho();
  const [w, setW] = useState(null);
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (who && !w) setW(firstChoice(who, session || (base.groups ? base : null), u.group)); }, [who]);
  const [v, setV] = useState({
    title: base.title || '', kind: base.kind || (u.profile?.workspace === 'corporate' ? 'meeting' : 'classroom'),
    scheduledFor: base.scheduledFor ? toLocalInput(base.scheduledFor) : '',
    waitingRoom: st.waitingRoom ?? true, chat: st.chat || 'everyone', questions: st.questions ?? true, privateChat: st.privateChat || 'hosts', allowGuests: st.allowGuests ?? false, media: st.media || 'hosts',
  });
  const [email, setEmail] = useState(() => { try { return localStorage.getItem(EMAIL_KEY) === '1'; } catch { return false; } });
  const [tell, setTell] = useState(true);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const { busy, error, setError, run } = useAction();
  const people = chosenIn(who, w), mails = people.filter((p) => p.email).length;
  // Changing the room rules is nobody’s news; a new time or other people are.
  const news = !session || touched || v.scheduledFor !== (session.scheduledFor ? toLocalInput(session.scheduledFor) : '') || v.title !== session.title;
  const save = (e) => {
    e.preventDefault();
    run(async () => {
      const bad = whoProblem(w);
      if (!w || bad) throw new Error(bad || 'The classes are still loading. Try again in a moment.');
      const mail = email && mails > 0 && who.mail !== 'none';
      if (news && tell) { try { localStorage.setItem(EMAIL_KEY, email ? '1' : '0'); } catch { /* asked again next time */ } }
      const body = {
        title: v.title, kind: v.kind, ...(session && !touched ? {} : audienceBody(w)),
        scheduledFor: v.scheduledFor ? new Date(v.scheduledFor).toISOString() : null,
        settings: { waitingRoom: v.waitingRoom, chat: v.chat, questions: v.questions, privateChat: v.privateChat, allowGuests: v.allowGuests, media: v.media, zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' },
        ...(boardId ? { boardId } : {}), ...(news && tell && w.mode !== 'links' ? { tell: { email: mail } } : {}),
      };
      const r = session ? await patch(`/api/live/sessions/${session.id}`, body) : await post('/api/live/sessions', body);
      onSaved(r.session, r.told);
    });
  };
  const form = (
    <form className="stack" onSubmit={save} id="session-form">
      <Field label="Title"><input className="input" value={v.title} onChange={set('title')} maxLength={120} required /></Field>
      <Field label="Starts" hint={boardId ? 'It starts now. Give a time only if you are planning ahead.' : 'Leave empty to start it whenever you are ready.'}>
        <input className="input" type="datetime-local" value={v.scheduledFor} onChange={set('scheduledFor')} />
      </Field>
      <ForWhom who={who} value={w} org={u.tenant?.name} onChange={(n) => { setTouched(true); setW(n); setError(''); }} />
      {w && w.mode !== 'links' && news && people.length > 0 && (
        <section className="tell" aria-label="Telling them">
          {session ? <label className="check"><input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} data-testid="tell-change" /><span>Tell them about the change</span></label>
            : <p className="tell-who"><Icon name="check" size={20} /><span><b>{people.length} {people.length === 1 ? 'person sees' : 'people see'} it</b> on their Bright Board start page.</span></p>}
          {tell && who.mail !== 'none' && mails > 0 && <label className="check"><input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} data-testid="tell-email" /><span>Email {mails === people.length ? 'them' : `the ${mails} with an address`} too</span></label>}
          {!session && !boardId && <p className="small muted">You can send it on WhatsApp in the next step.</p>}
        </section>
      )}
      <details className="more-rules">
      <summary>Room rules</summary>
      <div className="rules-in">
        <Field label="Type">
          <select className="select" value={v.kind} onChange={set('kind')}><option value="classroom">Private classroom</option><option value="meeting">Private meeting</option></select>
        </Field>
        <label className="check"><input type="checkbox" checked={v.waitingRoom} onChange={set('waitingRoom')} /><span>Waiting room<span className="hint">You let each person in. Guests always wait.</span></span></label>
        <label className="check"><input type="checkbox" checked={v.questions} onChange={set('questions')} /><span>Questions<span className="hint">Questions reach hosts first and appear once approved.</span></span></label>
        <div className="form-grid">
          <Field label="Chat">
            <select className="select" value={v.chat} onChange={set('chat')}><option value="everyone">Everyone can post</option><option value="hosts">Hosts only</option><option value="off">Off</option></select>
          </Field>
          <Field label="Cameras and mics" hint="Guests never send video or sound.">
            <select className="select" value={v.media} onChange={set('media')} data-testid="media-rule"><option value="hosts">Hosts only</option><option value="everyone">Everyone can turn theirs on</option></select>
          </Field>
          <Field label="Private messages">
            <select className="select" value={v.privateChat} onChange={set('privateChat')}>
              <option value="off">Off</option>
              <option value="hosts">With hosts only</option>
              <option value="everyone" disabled={!policy?.peerPrivateChat}>Between participants{policy?.peerPrivateChat ? '' : ' (not allowed by your organisation)'}</option>
            </select>
          </Field>
        </div>
        <label className="check"><input type="checkbox" checked={v.allowGuests} onChange={set('allowGuests')} disabled={!policy?.liveGuests && !v.allowGuests} />
          <span>Allow guests through a link<span className="hint">{policy?.liveGuests ? 'Guests join with a name only and are never counted as verified attendance.' : 'Your organisation has not allowed guests. An admin can change this in Admin → Organisation.'}</span></span></label>
      </div>
      </details>
      <ErrorText>{error}</ErrorText>
    </form>
  );
  if (!onClose) return form;
  return (
    <Dialog title={session ? 'Change the session' : 'New live session'} wide onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" form="session-form" disabled={busy}>{submitLabel || (session ? 'Save' : 'Create session')}</button>
    </>}>{form}</Dialog>
  );
}

function Manage({ initial, policy, onClose }) {
  const [s, setS] = useState(initial);
  const [fresh, setFresh] = useState(null);
  const [kind, setKind] = useState('member');
  const [hours, setHours] = useState(24);
  const [label, setLabel] = useState('');
  const [editing, setEditing] = useState(false);
  const [checkin, setCheckin] = useState(false);
  const [wa, setWa] = useState(false);
  const [off, setOff] = useState(false);
  const [told, setTold] = useState(null);
  useEffect(() => { get(`/api/live/sessions/${initial.id}/told`).then(setTold, () => {}); }, [initial.id]);
  const remind = () => run(async () => { setTold(await post(`/api/live/sessions/${s.id}/remind`, {})); toast('They see it on their start page again'); });
  const { busy, error, run } = useAction();
  const toast = useToast();
  useEffect(() => { get(`/api/live/sessions/${initial.id}`).then((r) => setS(r.session), () => {}); }, [initial.id]);
  const create = () => run(async () => {
    const r = await post(`/api/live/sessions/${s.id}/links`, { kind, expiresInHours: hours, label });
    setFresh(r.link); setS(r.session); setLabel('');
  });
  const active = (s.links || []).filter((l) => l.state === 'active');
  if (checkin) return <CheckinDialog sessionId={s.id} title={s.title} onClose={() => setCheckin(false)} />;
  if (editing) return <SessionForm me={{ user: { tenant: { name: s.org }, profile: {} } }} policy={policy} session={s} onClose={() => setEditing(false)} onSaved={(n, told) => { setS(n); setEditing(false); toast(told ? 'Saved, and they are told' : 'Saved'); }} />;
  if (wa) return <Dialog title="Send it on WhatsApp" wide onClose={() => setWa(false)} footer={<button className="btn primary" onClick={() => setWa(false)}>Done</button>}><WhatsAppList sessionId={s.id} text={invitation(s)} /></Dialog>;
  if (off) return <CancelSession session={s} onBack={() => setOff(false)} onDone={onClose} />;
  return (
    <Dialog title={s.title} wide onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      {s.audience !== 'links' && (
        <section className="told-line" aria-label="Who knows">
          <Icon name="users" />
          <p className="grow"><b>{s.people ? `${s.people.length} chosen` : s.audience === 'org' ? 'Everyone' : s.groups.join(', ')}</b>{told && <span>{told.told ? `${told.told} told, ${told.seen} seen` : 'Not told yet'}{told.email.sent ? ` · ${told.email.sent} emailed` : ''}{told.email.failed ? ` · ${told.email.failed} emails failed` : ''}</span>}</p>
          <button className="btn" onClick={remind} disabled={busy}><Icon name="send" />{told?.told ? 'Remind' : 'Tell them'}</button>
          <button className="btn" onClick={() => setWa(true)}><Icon name="chat" />WhatsApp</button>
        </section>)}
      <div className="manage-grid">
        <section>
          <h3 className="h3">Join links</h3>
          <p className="small muted">A link opens this session only and stops working when it expires, when you turn it off, or when the session ends.</p>
          <div className="link-maker">
            <select className="select sm" aria-label="Link type" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="member">Members sign in</option>
              <option value="guest" disabled={!policy?.liveGuests || !s.settings?.allowGuests}>Guests by name</option>
            </select>
            <select className="select sm" aria-label="Link expires after" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
              {EXPIRY.map(([h, l]) => <option key={h} value={h}>{l}</option>)}
            </select>
            <input className="input sm" aria-label="Link label" placeholder="Label (optional)" value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
            <button className="btn primary" onClick={create} disabled={busy}><Icon name="plus" />Create link</button>
          </div>
          {fresh && <NewLink link={fresh} />}
          <ErrorText>{error}</ErrorText>
          {active.length > 0 && (
            <div className="link-list">
              {active.map((l) => (
                <div key={l.id} className="listrow">
                  <Icon name={l.kind === 'guest' ? 'user' : 'lock'} size={20} />
                  <span className="grow"><b>{l.label || (l.kind === 'guest' ? 'Guest link' : 'Member link')}</b><span className="sub">{l.kind === 'guest' ? 'Guests' : 'Members'} · until {fmtTime(l.expiresAt)} · used {l.uses}×</span></span>
                  <button className="btn sm" onClick={() => run(async () => { const r = await post(`/api/live/sessions/${s.id}/links/${l.id}/revoke`); setS(r.session); if (fresh?.id === l.id) setFresh(null); toast('Link turned off'); })}>Turn off</button>
                </div>
              ))}
            </div>
          )}
        </section>
        <section>
          <h3 className="h3">Room rules</h3>
          <ul className="rule-list">
            <li><Icon name="check" size={16} />{s.settings?.waitingRoom ? 'Waiting room on' : 'People go straight in'}</li>
            <li><Icon name="chat" size={16} />Chat: {{ everyone: 'everyone', hosts: 'hosts only', off: 'off' }[s.settings?.chat]}</li>
            <li><Icon name="quiz" size={16} />Questions {s.settings?.questions ? 'on, approved by hosts' : 'off'}</li>
            <li><Icon name="lock" size={16} />Private messages: {{ off: 'off', hosts: 'with hosts', everyone: 'between participants' }[s.settings?.privateChat]}</li>
            <li><Icon name="user" size={16} />Guests {s.settings?.allowGuests ? 'allowed by link' : 'not allowed'}</li>
          </ul>
          <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
            {s.role === 'host' && <button className="btn" onClick={() => setEditing(true)}><Icon name="settings" />Change time, people or rules</button>}
            {s.role === 'host' && s.status === 'scheduled' && <button className="btn danger" onClick={() => setOff(true)}><Icon name="trash" />Cancel this session</button>}
            {s.status === 'live' && <button className="btn" onClick={() => setCheckin(true)}><Icon name="qr" />In-person check-in</button>}
          </div>
          {s.cohosts?.length > 0 && <p className="small muted" style={{ marginTop: '1rem' }}>Co-hosts: {s.cohosts.map((c) => c.name).join(', ')}</p>}
        </section>
      </div>
    </Dialog>
  );
}

const invitation = (s) => (d) => [`${s.title}`, s.scheduledFor && whenLine(s.scheduledFor), d.link && `Join: ${d.link}`].filter(Boolean).join('\n');

// Right after planning: it is there, these people know, and anything more is one tap away.
function Ready({ session: s, told, onClose, onMore }) {
  const [wa, setWa] = useState(false);
  const mail = told ? told.email.queued + told.email.sent : 0;
  return (
    <Dialog title={wa ? 'Send it on WhatsApp' : s.title} wide onClose={onClose} footer={<>{wa && <button className="btn" onClick={() => setWa(false)}>Back</button>}<button className="btn primary" onClick={onClose}>Done</button></>}>
      {wa ? <WhatsAppList sessionId={s.id} text={invitation(s)} /> : (
        <div className="sess-ready" data-testid="session-ready">
          <p className="ready-when"><Icon name="calendar" /><b>{s.scheduledFor ? whenLine(s.scheduledFor) : 'Ready when you are'}</b></p>
          {told ? <ul className="ready-list">
            <li><Icon name="check" size={20} />{told.told} {told.told === 1 ? 'person sees' : 'people see'} it on their start page</li>
            {mail > 0 && <li><Icon name="mail" size={20} />{mail} {mail === 1 ? 'email' : 'emails'} on the way</li>}
          </ul> : <p className="muted">Nobody has been told. Make a link and share it.</p>}
          <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
            {told && <button className="btn" onClick={() => setWa(true)}><Icon name="chat" />Send on WhatsApp</button>}
            <button className={`btn${told ? '' : ' primary'}`} onClick={onMore}><Icon name="link" />{told ? 'Links and room rules' : 'Make a link'}</button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function CancelSession({ session: s, onBack, onDone }) {
  const { busy, error, run } = useAction();
  const toast = useToast();
  const [tell, setTell] = useState(true);
  let email = false; try { email = localStorage.getItem(EMAIL_KEY) === '1'; } catch { /* the start page only */ }
  return (
    <Dialog title={`Cancel “${s.title}”?`} onClose={onBack} footer={<>
      <button className="btn" onClick={onBack}>Keep it</button>
      <button className="btn danger" disabled={busy} onClick={() => run(async () => { const r = await post(`/api/live/sessions/${s.id}/cancel`, tell ? { tell: { email } } : {}); toast(r.told?.told ? `Cancelled. ${r.told.told} told.` : 'Cancelled'); onDone(); })}>Cancel the session</button>
    </>}>
      <div className="stack">
        <p className="muted">It leaves everyone’s list and its links stop working. Nobody is marked absent.</p>
        <label className="check"><input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} /><span>Tell the people who knew about it</span></label>
        <ErrorText>{error}</ErrorText>
      </div>
    </Dialog>
  );
}

// Going live needs a board to show: the newest is offered, or a clean one.
function LiveFrom({ me, onClose }) {
  const { go } = useRouter();
  const u = me.user;
  const [boards, setBoards] = useState([]);
  const [on, setOn] = useState('new');
  const { busy, error, run } = useAction();
  useEffect(() => { listBoards(u.id).then((l) => { setBoards(l.slice(0, 20)); if (l[0]) setOn(l[0].id); }, () => {}); }, [u.id]);
  const pick = (kind) => run(async () => {
    const id = on === 'new' ? (await createBoard(u.id, { workspace: u.profile?.workspace || u.workspaces[0], storage: keepsInCloud(u) ? 'org' : 'device' })).id : on;
    sessionStorage.setItem('bb-open', `golive:${kind}`);
    go(`/board/${id}`);
  });
  return (
    <Dialog title="Go live" wide onClose={onClose}>
      <div className="stack">
        <Field label="Show this board"><select className="select" value={on} onChange={(e) => setOn(e.target.value)}><option value="new">A new board</option>{boards.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></Field>
        <PlacesGrid onPick={pick} busy={busy} />
        <ErrorText>{error}</ErrorText>
      </div>
    </Dialog>
  );
}

function NewLink({ link }) {
  const [qr, setQr] = useState(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { import('qrcode').then((m) => m.toString(link.url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })).then(setQr, () => setQr(null)); }, [link.url]);
  return (
    <div className="new-link">
      <div className="grow">
        <p className="small"><b>Copy this link now.</b> For safety it is not shown again.</p>
        <div className="composer-row">
          <input className="input sm" readOnly value={link.url} aria-label="New join link" onFocus={(e) => e.target.select()} />
          <button className="btn sm" onClick={async () => { await navigator.clipboard?.writeText(link.url).catch(() => {}); setCopied(true); }}><Icon name="copy" size={16} />{copied ? 'Copied' : 'Copy'}</button>
        </div>
      </div>
      {qr && <span className="qr" role="img" aria-label="QR code for the join link" dangerouslySetInnerHTML={{ __html: qr }} />}
    </div>
  );
}

function toLocalInput(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
