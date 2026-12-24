// One question, asked the same way for a session and for a recording: who is it for? Mostly it is
// the class of last time, so that is already chosen; some students, everyone, or a link are one tap away.
import { useEffect, useState } from 'react';
import { get, put, post } from '../lib/api.js';
import { Icon } from '../ui/icons.jsx';
import { ErrorText, useAction, useToast } from '../ui/common.jsx';
import { fullPhone, showPhone, whatsApp } from '@shared/phone.js';

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const n_ = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const whenLine = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) : '');

// Everyone who can be chosen, and whom the last session was for.
export function useWho() {
  const [who, setWho] = useState(null);
  useEffect(() => { get('/api/live/people').then(setWho, (e) => setWho({ people: [], groups: [], last: null, mail: 'none', error: e.message })); }, []);
  return who;
}
// base: a session being changed, or what a lesson already says.
export function firstChoice(who, base, group) {
  if (base?.audience === 'org' || base?.audience === 'links') return { mode: base.audience, groups: [], people: [] };
  if (base?.people?.length) return { mode: 'some', groups: base.groups || [], people: base.people };
  if (base?.groups?.length) return { mode: 'groups', groups: base.groups, people: [] };
  const known = (g) => who.groups.find((x) => same(x.name, g))?.name;
  const last = who.last;
  if (last?.people?.length) return { mode: 'some', groups: last.groups, people: last.people.filter((id) => who.people.some((p) => p.id === id)) };
  const groups = [...new Set((last?.groups || (group ? [group] : [])).map(known).filter(Boolean))];
  if (groups.length) return { mode: 'groups', groups, people: [] };
  if (who.groups.length) return { mode: 'groups', groups: who.groups.length === 1 ? [who.groups[0].name] : [], people: [] };
  return { mode: 'org', groups: [], people: [] };
}
export const chosenIn = (who, v) => (!who || !v ? [] : v.mode === 'some' ? who.people.filter((p) => v.people.includes(p.id))
  : v.mode === 'org' ? who.people : v.mode === 'groups' ? who.people.filter((p) => p.group && v.groups.some((g) => same(g, p.group))) : []);
export const audienceBody = (v) => ({ audience: v.mode === 'some' ? 'groups' : v.mode, groups: v.mode === 'groups' ? v.groups : [], people: v.mode === 'some' ? v.people : null });
export const whoProblem = (v) => (v?.mode === 'groups' && !v.groups.length ? 'Choose a class or team.' : v?.mode === 'some' && !v.people.length ? 'Tick at least one person.' : '');

export function ForWhom({ who, value: v, onChange, org, title = 'Who is it for?', link = true }) {
  const [find, setFind] = useState('');
  const [only, setOnly] = useState(null); // in “Some people”: the class being looked at
  if (!who || !v) return <section className="for-whom"><h3 className="as-h">{title}</h3><p className="muted">Loading classes…</p></section>;
  const has = (g) => v.groups.some((x) => same(x, g));
  // A class nobody is in any more stays visible while the session still names it.
  const groups = [...who.groups, ...v.groups.filter((g) => !who.groups.some((x) => same(x.name, g))).map((name) => ({ name, count: 0 }))];
  const flip = (g) => onChange({ ...v, groups: has(g) ? v.groups.filter((x) => !same(x, g)) : [...v.groups, g] });
  const modes = [groups.length > 0 && ['groups', 'Whole class'], who.people.length > 0 && ['some', 'Some people'], ['org', `Everyone${org ? ` in ${org}` : ''}`], link && ['links', 'Only people with a link']].filter(Boolean);
  const look = only || (v.mode === 'some' && v.groups[0]) || null;
  const list = who.people.filter((p) => (find ? p.name.toLowerCase().includes(find.trim().toLowerCase()) : !look || look === '*' || (p.group && same(p.group, look))));
  const tick = (id, on) => onChange({ ...v, people: on ? [...v.people, id] : v.people.filter((x) => x !== id) });
  const last = who.last?.people?.length && who.last;
  return (
    <section className="for-whom" aria-labelledby="fw-title" data-testid="for-whom">
      <h3 className="as-h" id="fw-title">{title}</h3>
      <div className="seg as-seg" role="group" aria-label={title}>{modes.map(([k, l]) => <button key={k} type="button" aria-pressed={v.mode === k} onClick={() => onChange({ ...v, mode: k })}>{l}</button>)}</div>
      {v.mode === 'groups' && <div className="as-chips">{groups.map((g) => <button key={g.name} type="button" className="as-chip" aria-pressed={has(g.name)} onClick={() => flip(g.name)}>{has(g.name) && <Icon name="check" size={18} />}{g.name}<span>{g.count}</span></button>)}</div>}
      {v.mode === 'some' && <>
        <div className="fw-find">
          <label className="find"><Icon name="search" size={20} /><input type="search" placeholder="Find a name" aria-label="Find a name" value={find} onChange={(e) => setFind(e.target.value)} /></label>
          {groups.length > 1 && <select className="select" aria-label="Class to choose from" value={look || '*'} onChange={(e) => { setOnly(e.target.value); setFind(''); }}><option value="*">Everyone</option>{groups.map((g) => <option key={g.name} value={g.name}>{g.name}</option>)}</select>}
          {last && last.people.some((id) => !v.people.includes(id)) && <button type="button" className="linkbtn" onClick={() => onChange({ ...v, people: last.people.filter((id) => who.people.some((p) => p.id === id)) })}>Same {last.people.length} as “{last.title}”</button>}
        </div>
        <fieldset className="as-people"><legend>{v.people.length ? `${v.people.length} chosen` : 'Tick who it is for'}</legend>
          {list.length ? list.slice(0, 400).map((p) => <label className="check" key={p.id}><input type="checkbox" checked={v.people.includes(p.id)} onChange={(e) => tick(p.id, e.target.checked)} /><span>{p.name}{look === '*' || find ? p.group && <span className="muted small"> · {p.group}</span> : null}</span></label>) : <p className="muted small">No one by that name.</p>}
        </fieldset>
      </>}
      {v.mode === 'links' && <p className="small muted">Nobody is told. You make a link and give it to people yourself.</p>}
      {who.error && <ErrorText>{who.error}</ErrorText>}
    </section>
  );
}

// WhatsApp, sent by the teacher: one message to the class group, or person by person. Bright Board
// opens each chat with the words written; pressing Send there is the teacher’s. It cannot see
// whether a message went, so it only ever says “Opened”.
export function WhatsAppList({ sessionId, text, onClose }) {
  const [d, setD] = useState(null);
  const [opened, setOpened] = useState([]);
  const [typing, setTyping] = useState({});
  const { busy, error, run } = useAction();
  const toast = useToast();
  useEffect(() => { run(async () => setD(await get(`/api/live/sessions/${encodeURIComponent(sessionId)}/contacts`))); }, [sessionId]); // eslint-disable-line react-hooks/exhaustive-deps
  const words = d ? (typeof text === 'function' ? text(d) : text) : '';
  const mark = (id) => setOpened((l) => (l.includes(id) ? l : [...l, id]));
  const have = d?.people.filter((p) => p.phone) || [], missing = d?.people.filter((p) => !p.phone) || [];
  const next = have.find((p) => !opened.includes(p.id));
  const add = (p) => run(async () => {
    fullPhone(typing[p.id], d.country);
    const r = await put(`/api/live/sessions/${encodeURIComponent(sessionId)}/contacts/${p.id}`, { phone: typing[p.id] });
    setD({ ...d, people: d.people.map((x) => (x.id === p.id ? { ...x, phone: r.phone } : x)) });
    toast(`${p.name}: ${showPhone(r.phone)}`);
  });
  return (
    <div className="wa" data-testid="whatsapp-list">
      <ErrorText>{error}</ErrorText>
      {!d ? !error && <p className="muted">Loading numbers…</p> : <>
        <blockquote className="wa-text">{words}</blockquote>
        <div className="wa-main">
          <a className="btn" href={whatsApp(words)} target="_blank" rel="noopener noreferrer" data-testid="wa-group" onClick={() => mark('group')}><Icon name={opened.includes('group') ? 'check' : 'users'} />Send to a class group</a>
          {next && <a className="btn primary" href={whatsApp(words, next.phone)} target="_blank" rel="noopener noreferrer" data-testid="wa-next" onClick={() => mark(next.id)}><Icon name="send" />{opened.some((x) => x !== 'group') ? 'Next' : 'One by one'}: {next.name}</a>}
          {!next && have.length > 0 && <span className="chip green">All {have.length} opened</span>}
        </div>
        <p className="small muted">WhatsApp opens with the message written. You press Send there. {have.length ? `${n_(have.length, 'number')}${missing.length ? `, ${missing.length} missing` : ''}.` : ''}</p>
        {d.people.length > 0 && <ul className="wa-list">
          {[...have, ...missing].map((p) => (
            <li key={p.id}>
              <b>{p.name}</b>
              {p.phone ? <><span className="muted">{showPhone(p.phone)}</span><a className="btn sm" href={whatsApp(words, p.phone)} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp to ${p.name}`} onClick={() => mark(p.id)}>{opened.includes(p.id) ? <><Icon name="check" size={18} />Opened</> : 'Open chat'}</a></>
                : <form onSubmit={(e) => { e.preventDefault(); add(p); }}><input className="input sm" type="tel" inputMode="tel" autoComplete="off" placeholder={`+${d.country} …`} aria-label={`Mobile number of ${p.name}`} value={typing[p.id] || ''} onChange={(e) => setTyping({ ...typing, [p.id]: e.target.value })} /><button className="btn sm" disabled={busy || !typing[p.id]}>Save</button></form>}
            </li>
          ))}
        </ul>}
      </>}
      {onClose && <button className="btn" onClick={onClose}>Back</button>}
    </div>
  );
}

// What someone has been told about sessions, on their own start page until they put it away.
const SAYS = { new: 'invited you', changed: 'changed the time or details', reminder: 'reminds you', cancelled: 'cancelled this' };
export function Notices({ offline, go }) {
  const [list, setList] = useState([]);
  useEffect(() => {
    if (offline) return undefined;
    const load = () => get('/api/live/notices').then((r) => setList(r.notices), () => {});
    load(); const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [offline]);
  const away = (n) => { setList((l) => l.filter((x) => x.id !== n.id)); post(`/api/live/notices/${n.id}/seen`).catch(() => {}); };
  if (!list.length) return null;
  return (
    <section className="told" aria-label="New for you">
      {list.slice(0, 4).map((n) => (
        <article key={n.id} className={`told-card ${n.kind}`} data-testid="told-card">
          <span className="told-ic"><Icon name={n.kind === 'cancelled' ? 'close' : 'calendar'} /></span>
          <div className="grow"><b>{n.session.title}</b><span>{n.session.host} {SAYS[n.kind]}{n.session.scheduledFor ? ` · ${whenLine(n.session.scheduledFor)}` : ''}</span></div>
          {n.kind !== 'cancelled' && n.session.status === 'live' && <button className="btn primary" onClick={() => { away(n); go(`/live/${n.session.id}`); }}>Join now</button>}
          <button className="btn" onClick={() => away(n)}>OK</button>
        </article>
      ))}
    </section>
  );
}
