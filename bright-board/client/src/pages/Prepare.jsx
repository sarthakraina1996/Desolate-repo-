// After a session: what the server knows (questions left open, polls, attendance), the host's
// review, and a private draft for the next session written section by section. Astra can write a
// draft of any part; every part stays editable, and nothing reaches students or other hosts until
// the host approves it.
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { get, post, put, patch } from '../lib/api.js';
import { getBoard, readJournal, getMedia } from '../lib/idb.js';
import { applyOp } from '@shared/board-model.js';
import { createBoard } from '../lib/boards.js';
import { savePlan } from '../lib/plans.js';
import { planFromPrep } from '@shared/plans.js';
import { uid } from '@shared/board-model.js';
import { collect } from '../astra/extract.js';
import { Icon } from '../ui/icons.jsx';
import AppShell from '../ui/Shell.jsx';
import { PageHead, ErrorText, LoadingState, useAction, useRouter, useToast, fmtTime, fmtDate } from '../ui/common.jsx';

const ACTIVE = new Set(['queued', 'running']);
const blankAction = () => ({ text: '', ownerId: null, due: null });

export default function Prepare({ sessionId, prepId, ...who }) {
  const { me, offline } = who;
  return <Who.Provider value={who}>{prepId ? <SharedPrep me={me} offline={offline} prepId={prepId} /> : <Review me={me} offline={offline} sessionId={sessionId} />}</Who.Provider>;
}

// A co-host of the next session opens an approved draft directly.
function SharedPrep({ me, offline, prepId }) {
  return (
    <Frame>
      <PageHead kicker={<>Live studio · Prepared</>} title={<>Prepared for the next session</>} />
      <section className="card prep-card" style={{ marginTop: '1.5rem' }}><PrepEditor prepId={prepId} me={me} offline={offline} /></section>
    </Frame>
  );
}

function Review({ me, offline, sessionId }) {
  const { go } = useRouter();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const { busy, error: actionError, run } = useAction();
  const lastJob = useRef(null);

  const load = (replace = false) => get(`/api/prep/sessions/${sessionId}/review`).then((r) => {
    setData(r);
    const finished = lastJob.current && ACTIVE.has(lastJob.current) && r.job && !ACTIVE.has(r.job.status);
    lastJob.current = r.job?.status || null;
    if (replace || finished) { setForm(r.review.data); setDirty(false); }
    if (finished) toast(r.job.status === 'done' ? 'Astra’s draft is ready to check' : 'Astra could not draft the review');
  }, (e) => setError(e.message));
  useEffect(() => { load(true); }, [sessionId]);
  useEffect(() => {
    if (!data?.job || !ACTIVE.has(data.job.status)) return undefined;
    const t = setInterval(() => load(), 1200);
    return () => clearInterval(t);
  }, [data?.job?.status]);

  if (error) return <Frame><h1 className="h1">Session review</h1><ErrorText>{error}</ErrorText></Frame>;
  if (!data || !form) return <LoadingState page label="Loading the session" />;
  const s = data.session;
  const meeting = s.kind === 'meeting';
  const approved = data.review.status === 'approved';
  const set = (patchObj) => { setForm((f) => ({ ...f, ...patchObj })); setDirty(true); };

  const save = () => run(async () => {
    const r = await put(`/api/prep/sessions/${s.id}/review`, { data: cleanReview(form, meeting) });
    setForm(r.review.data); setDirty(false);
    await load();
    toast('Review saved');
  });
  const approve = () => run(async () => {
    await put(`/api/prep/sessions/${s.id}/review`, { data: cleanReview(form, meeting) });
    await post(`/api/prep/sessions/${s.id}/review/approve`);
    await load(true);
    toast(meeting ? 'Minutes approved' : 'Review approved');
  });
  // Astra reads the session's board on this device (typed text, documents, PDF text, checked
  // recognised text) plus the session's questions and polls on the server.
  const draft = () => run(async () => {
    let sources = [];
    const board = s.boardId ? await openLocalBoard(me.user.id, s.boardId) : null;
    if (board) {
      const urls = new Map();
      const store = { mediaUrl: async (hash) => { if (!urls.has(hash)) { const m = await getMedia(me.user.id, hash); urls.set(hash, m ? URL.createObjectURL(m.blob) : null); } return urls.get(hash); } };
      const c = await collect(store, board, null, 'board', null);
      sources = c.sources.map((x) => ({ label: x.label, text: x.text }));
    }
    const r = await post(`/api/prep/sessions/${s.id}/review/draft`, { sources });
    lastJob.current = r.job.status;
    setData((d) => ({ ...d, job: r.job }));
    if (!board) toast('The session’s board is not on this device, so Astra reads only its questions and polls.');
  });

  const jobActive = data.job && ACTIVE.has(data.job.status);
  const modelReady = data.model?.state === 'ready';
  return (
    <Frame>
      <PageHead kicker={<>Live studio · {meeting ? 'Minutes and next meeting' : 'Review and next lesson'}</>} title={<>{s.title}</>} lead={<>{[s.endedAt ? `Ended ${fmtTime(s.endedAt)}` : s.status === 'live' ? 'Live now' : 'Not started yet', s.groups?.length ? s.groups.join(', ') : null].filter(Boolean).join(' · ')}</>} />

      {s.status !== 'ended' ? (
        <section className="card prep-card"><p className="muted">You can review this session once it has ended.</p></section>
      ) : (
        <div className="prep-grid">
          <section className="card prep-card" aria-labelledby="facts-h">
            <h2 className="h3" id="facts-h">What the session recorded</h2>
            <Facts facts={data.facts} meeting={meeting} />
          </section>

          <section className="card prep-card" aria-labelledby="review-h" data-testid="review">
            <div className="spread">
              <h2 className="h3" id="review-h">{meeting ? 'Minutes' : 'Review'}</h2>
              <span className={`chip ${approved ? 'green' : ''}`} data-testid="review-status">{approved ? 'Approved' : dirty ? 'Not saved' : data.review.saved ? 'Draft' : 'Not started'}</span>
            </div>
            <p className="small muted">Only hosts of this session see this. {data.review.draftedByAstra ? 'Astra drafted parts of it: check each item against its source.' : ''}</p>
            <div className="prep-astra">
              <button className="btn" onClick={draft} disabled={busy || jobActive || offline || !modelReady} data-testid="review-draft"><Icon name="astra" size={18} />{data.review.saved ? 'Redraft with Astra' : 'Draft with Astra'}</button>
              <span className="small muted">{jobActive ? <span role="status" className="row"><span className="spinner" aria-hidden="true" />Astra is reading the board and the session…</span>
                : !modelReady ? `${data.model?.message || 'No Astra model is connected.'} You can write it yourself.`
                : 'Reads the session’s board on this device, its questions and polls. Replaces the current draft.'}</span>
            </div>
            {data.job?.status === 'failed' && <div className="notice warn" role="alert"><Icon name="warning" size={20} /><span>{data.job.message}</span></div>}
            {data.job?.status === 'done' && data.job.message && <div className="notice" data-testid="review-note"><Icon name="astra" size={20} /><span>{data.job.message}</span></div>}

            {meeting
              ? <MinutesEditor form={form} set={set} people={data.facts.participants} />
              : <LessonReview form={form} set={set} outline={data.outline} sessionId={s.id} onOutline={(o) => setData((d) => ({ ...d, outline: o }))} />}
            <label className="field">Notes for yourself<textarea className="textarea sm" value={form.notes || ''} maxLength={2000} onChange={(e) => set({ notes: e.target.value })} /></label>
            <ErrorText>{actionError}</ErrorText>
            <div className="row wrap">
              <button className="btn" onClick={save} disabled={busy || offline} data-testid="review-save">Save</button>
              <button className="btn primary" onClick={approve} disabled={busy || offline} data-testid="review-approve"><Icon name="check" size={18} />{approved && !dirty ? 'Approve again' : 'Approve'}</button>
              {meeting && <span className="small muted">Approving adds the decisions and actions to the team’s open items.</span>}
            </div>
          </section>

          {meeting && data.openItems?.length > 0 && (
            <section className="card prep-card" aria-labelledby="items-h">
              <h2 className="h3" id="items-h">Open decisions and actions</h2>
              <OpenItems items={data.openItems} onChange={() => load()} />
            </section>
          )}

          <section className="card prep-card" aria-labelledby="next-h" data-testid="next">
            <h2 className="h3" id="next-h">{meeting ? 'Next meeting' : 'Next lesson'}</h2>
            {!approved ? <p className="muted">Approve the {meeting ? 'minutes' : 'review'} first: the draft for the next {meeting ? 'meeting' : 'lesson'} is built from it.</p>
              : data.prep ? <PrepEditor prepId={data.prep.id} me={me} offline={offline} />
              : <StartPrep data={data} onStarted={() => load()} offline={offline} />}
          </section>
        </div>
      )}
    </Frame>
  );
}

// The board as it was last left on this device: the checkpoint plus newer journal entries.
async function openLocalBoard(owner, id) {
  const b = await getBoard(owner, id);
  if (!b) return null;
  for (const row of await readJournal(id, b.seq || 0)) { applyOp(b, row.op); b.seq = row.seq; }
  return b;
}

const Who = createContext(null); // who is signed in, for the frame around each of these pages
function Frame({ children }) {
  return <AppShell {...useContext(Who)} at="live" className="prep">{children}</AppShell>;
}

function cleanReview(f, meeting) {
  const list = (xs) => (xs || []).map((x) => ({ text: x.text.trim(), ...(x.cites?.length ? { cites: x.cites } : {}) })).filter((x) => x.text);
  if (meeting) {
    return {
      summary: f.summary || '', notes: f.notes || '', decisions: list(f.decisions),
      actions: (f.actions || []).filter((a) => a.text.trim()).map((a) => ({ text: a.text.trim(), ownerId: a.ownerId || null, due: a.due || null, ...(a.cites?.length ? { cites: a.cites } : {}) })),
    };
  }
  return { covered: list(f.covered), gaps: list(f.gaps), homework: f.homework || '', homeworkCites: f.homework ? f.homeworkCites || [] : [], outlineDone: f.outlineDone || [], notes: f.notes || '' };
}

// ---------- facts ----------
function Facts({ facts, meeting }) {
  const t = facts.attendance.totals || {};
  return (
    <div className="stack">
      <div className="row wrap" aria-label="Attendance">
        <span className="chip">{facts.attendance.minutes} min</span>
        {facts.attendance.expected > 0 && <span className="chip green">{(t.present || 0) + (t.late || 0)} present</span>}
        {(t.partial || 0) > 0 && <span className="chip">{t.partial} partly</span>}
        {(t.absent || 0) > 0 && <span className="chip red">{t.absent} absent</span>}
        {facts.attendance.guests > 0 && <span className="chip grey">{facts.attendance.guests} guest{facts.attendance.guests === 1 ? '' : 's'}</span>}
      </div>
      <div>
        <p className="menu-label">Questions not answered ({facts.openQuestions.length}) · {facts.answered} answered</p>
        {facts.openQuestions.length ? <ul className="prep-list" data-testid="open-questions">{facts.openQuestions.map((q) => <li key={q.id}>{q.text}{!q.approved && <span className="chip grey sm">not published</span>}</li>)}</ul>
          : <p className="small muted">None.</p>}
      </div>
      {facts.polls.length > 0 && (
        <div>
          <p className="menu-label">Polls</p>
          {facts.polls.map((p) => (
            <div key={p.id} className="prep-poll">
              <b>{p.question}</b>
              {p.options.map((o) => (
                <div key={o.label} className="prep-bar"><span>{o.label}</span><span className="bar" aria-hidden="true"><i style={{ width: `${p.total ? (o.votes / p.total) * 100 : 0}%` }} /></span><span className="small">{o.votes}</span></div>
              ))}
            </div>
          ))}
        </div>
      )}
      {meeting && facts.participants.length > 0 && <p className="small muted">Participants: {facts.participants.map((p) => p.name).join(', ')}</p>}
    </div>
  );
}

// ---------- review editors ----------
function ItemList({ label, items, onChange, placeholder, testid }) {
  const list = items.length ? items : [];
  return (
    <div className="prep-items" data-testid={testid}>
      <p className="menu-label">{label}</p>
      {list.map((it, i) => (
        <div key={i} className="prep-item">
          <input className="input sm" value={it.text} maxLength={300} placeholder={placeholder} aria-label={`${label} ${i + 1}`} onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
          <button className="btn ghost icon-only" aria-label="Remove" title="Remove" onClick={() => onChange(list.filter((_, j) => j !== i))}><Icon name="close" size={18} /></button>
          {it.cites?.length > 0 && <span className="cites">From: {it.cites.join('; ')}</span>}
        </div>
      ))}
      <button className="btn sm ghost" onClick={() => onChange([...list, { text: '' }])}><Icon name="plus" size={16} />Add</button>
    </div>
  );
}

function LessonReview({ form, set, outline, sessionId, onOutline }) {
  const [module, setModule] = useState('');
  const { run, busy } = useAction();
  const saveOutline = (items) => run(async () => { const r = await put(`/api/prep/sessions/${sessionId}/outline`, { items }); onOutline(r.outline); });
  const done = new Set(form.outlineDone || []);
  return (
    <>
      <ItemList label="Covered" items={form.covered || []} onChange={(covered) => set({ covered })} placeholder="A topic covered" testid="review-covered" />
      <label className="field">Homework set<textarea className="textarea sm" value={form.homework || ''} maxLength={1500} onChange={(e) => set({ homework: e.target.value, homeworkCites: [] })} data-testid="review-homework" /></label>
      <ItemList label="Gaps to come back to" items={form.gaps || []} onChange={(gaps) => set({ gaps })} placeholder="Something students found hard" testid="review-gaps" />
      <div className="prep-items" data-testid="outline">
        <p className="menu-label">Course outline · tick what this session completed</p>
        {outline.length === 0 && <p className="small muted">No outline for this class yet. Add the modules so the next lesson can move on to what remains.</p>}
        {outline.map((m) => (
          <div key={m.id} className="prep-item">
            <label className="check grow">
              <input type="checkbox" checked={done.has(m.id)} disabled={!!m.doneIn && m.doneIn !== sessionId} onChange={(e) => set({ outlineDone: e.target.checked ? [...done, m.id] : [...done].filter((x) => x !== m.id) })} />
              <span>{m.title}{m.doneIn && m.doneIn !== sessionId && <span className="chip grey sm">done earlier</span>}</span>
            </label>
            <button className="btn ghost icon-only" aria-label={`Remove ${m.title}`} title="Remove" disabled={busy} onClick={() => saveOutline(outline.filter((x) => x.id !== m.id))}><Icon name="close" size={18} /></button>
          </div>
        ))}
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (module.trim()) { saveOutline([...outline, { title: module.trim() }]); setModule(''); } }}>
          <input className="input sm" value={module} maxLength={160} placeholder="Add a module, e.g. Lenses" aria-label="New module" onChange={(e) => setModule(e.target.value)} data-testid="outline-new" />
          <button className="btn sm" disabled={busy || !module.trim()}><Icon name="plus" size={16} />Add module</button>
        </form>
      </div>
    </>
  );
}

function MinutesEditor({ form, set, people }) {
  const actions = form.actions || [];
  const setAction = (i, p) => set({ actions: actions.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  return (
    <>
      <label className="field">Summary<textarea className="textarea sm" value={form.summary || ''} maxLength={2000} onChange={(e) => set({ summary: e.target.value })} data-testid="minutes-summary" /></label>
      <ItemList label="Decisions" items={form.decisions || []} onChange={(decisions) => set({ decisions })} placeholder="What was decided" testid="minutes-decisions" />
      <div className="prep-items" data-testid="minutes-actions">
        <p className="menu-label">Actions · an owner or date is never filled in unless someone said it</p>
        {actions.map((a, i) => (
          <div key={i} className="prep-action">
            <input className="input sm" value={a.text} maxLength={300} placeholder="What will be done" aria-label={`Action ${i + 1}`} onChange={(e) => setAction(i, { text: e.target.value })} />
            <select className={`select sm${a.ownerId ? '' : ' unset'}`} value={a.ownerId || ''} aria-label={`Owner of action ${i + 1}`} onChange={(e) => setAction(i, { ownerId: e.target.value || null })}>
              <option value="">Owner not set</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              {a.ownerId && a.owner && !people.some((p) => p.id === a.ownerId) && <option value={a.ownerId}>{a.owner.name}</option>}
            </select>
            <input className="input sm" type="date" value={a.due || ''} aria-label={`Due date of action ${i + 1}`} onChange={(e) => setAction(i, { due: e.target.value || null })} />
            <button className="btn ghost icon-only" aria-label="Remove" title="Remove" onClick={() => set({ actions: actions.filter((_, j) => j !== i) })}><Icon name="close" size={18} /></button>
            {a.cites?.length > 0 && <span className="cites">From: {a.cites.join('; ')}</span>}
          </div>
        ))}
        <button className="btn sm ghost" onClick={() => set({ actions: [...actions, blankAction()] })}><Icon name="plus" size={16} />Add action</button>
      </div>
    </>
  );
}

function OpenItems({ items, onChange }) {
  const { run, busy } = useAction();
  return (
    <ul className="prep-open" data-testid="open-items">
      {items.map((i) => (
        <li key={i.id}>
          <span className={`chip sm ${i.kind === 'decision' ? '' : 'grey'}`}>{i.kind === 'decision' ? 'Decision' : 'Action'}</span>
          <span className="grow">{i.text}<span className="sub">{[i.owner ? i.owner.name : i.kind === 'action' ? 'No owner yet' : null, i.due ? `due ${fmtDate(i.due)}` : null].filter(Boolean).join(' · ')}</span></span>
          {i.overdue && <span className="chip red sm">Overdue</span>}
          <button className="btn sm" disabled={busy} onClick={() => run(async () => { await patch(`/api/prep/items/${i.id}`, { status: 'done' }); onChange(); })}>Done</button>
        </li>
      ))}
    </ul>
  );
}

// ---------- the next session ----------
function StartPrep({ data, onStarted, offline }) {
  const [target, setTarget] = useState(data.next?.id || '');
  const { busy, error, run } = useAction();
  return (
    <div className="stack">
      <label className="field">Prepare for
        <select className="select" value={target} onChange={(e) => setTarget(e.target.value)} data-testid="prep-target">
          <option value="">No session scheduled yet</option>
          {data.upcoming.map((u) => <option key={u.id} value={u.id}>{u.title}{u.scheduledFor ? ` · ${fmtTime(u.scheduledFor)}` : ''}{u.groups?.length ? ` · ${u.groups.join(', ')}` : ''}</option>)}
        </select>
      </label>
      <p className="small muted">{data.next ? `Suggested: the next session for ${data.next.groups?.join(', ') || 'this series'}.` : 'Schedule the next session in Live sessions to link this draft to it; you can also link it later.'}</p>
      <ErrorText>{error}</ErrorText>
      <button className="btn primary" disabled={busy || offline} onClick={() => run(async () => { await post(`/api/prep/sessions/${data.session.id}/prepare`, { targetId: target || undefined }); onStarted(); })} data-testid="prep-start"><Icon name="lesson" size={18} />Start the draft</button>
    </div>
  );
}

export function PrepEditor({ prepId, me, offline }) {
  const { go } = useRouter();
  const toast = useToast();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const { busy, error: actionError, run } = useAction();
  const load = () => get(`/api/prep/drafts/${prepId}`).then(setD, (e) => setError(e.message));
  useEffect(() => { load(); }, [prepId]);
  const active = d?.prep.sections.some((s) => s.job && ACTIVE.has(s.job.status));
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(load, 1200);
    return () => clearInterval(t);
  }, [active]);
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!d) return <p className="muted">Loading the draft…</p>;
  const p = d.prep;
  const ready = d.model?.state === 'ready';
  const owner = p.owner;
  const empty = p.sections.filter((s) => (s.status || 'empty') === 'empty' && !(s.job && ACTIVE.has(s.job.status)));
  const meta = (body) => run(async () => setD(await patch(`/api/prep/drafts/${p.id}`, body)));
  const writeAll = () => run(async () => {
    for (const s of empty) await post(`/api/prep/drafts/${p.id}/sections/${s.key}/generate`, {});
    await load();
  });
  const approveAll = () => run(async () => { setD(await post(`/api/prep/drafts/${p.id}/approve`)); toast('Draft approved'); });
  const makePlan = () => run(async () => { const made = await savePlan(me.user.id, planFromPrep(p, uid)); go(`/lesson/${made.id}`); });
  const addToBoard = () => run(async () => {
    let boardId = p.target?.boardId || null;
    if (!boardId || !(await getBoard(me.user.id, boardId))) {
      const b = await createBoard(me.user.id, { title: p.target?.title || p.source.title, workspace: me.user.profile?.workspace, layout: 'single' });
      boardId = b.id;
      if (p.target && owner) await patch(`/api/live/sessions/${p.target.id}`, { boardId }).catch(() => {});
    }
    sessionStorage.setItem('bb-prep-add', JSON.stringify({ prep: p.id, board: boardId }));
    go(`/board/${boardId}`);
  });

  return (
    <div className="stack" data-testid="prep">
      <div className="spread">
        <p className="small">{p.target ? <>For <b>{p.target.title}</b>{p.target.scheduledFor ? ` · ${fmtTime(p.target.scheduledFor)}` : ''}</> : 'Not linked to a scheduled session yet.'}</p>
        <span className={`chip ${p.status === 'approved' ? 'green' : ''}`} data-testid="prep-status">{p.status === 'approved' ? 'Approved' : `Draft · ${p.approved} of ${p.total} approved`}</span>
      </div>
      {owner && (
        <div className="prep-meta">
          <label className="field">Session
            <select className="select sm" value={p.target?.id || ''} onChange={(e) => meta({ targetId: e.target.value || null })} disabled={busy}>
              <option value="">Not linked</option>
              {p.upcoming.map((u) => <option key={u.id} value={u.id}>{u.title}{u.scheduledFor ? ` · ${fmtTime(u.scheduledFor)}` : ''}</option>)}
            </select>
          </label>
          <label className="field">Length (min)<input className="input sm" type="number" min={5} max={240} defaultValue={p.minutes} onBlur={(e) => Number(e.target.value) !== p.minutes && meta({ minutes: Number(e.target.value) })} data-testid="prep-minutes" /></label>
          <label className="field wide">Anything Astra should focus on (optional)<input className="input sm" defaultValue={p.focus} maxLength={600} placeholder="e.g. more practice on ray diagrams" onBlur={(e) => e.target.value !== p.focus && meta({ focus: e.target.value })} data-testid="prep-focus" /></label>
        </div>
      )}
      <p className="small muted">{owner ? 'Only you can see this draft until you approve it; then hosts of the linked session can too. Students never see it, and quiz answers stay with hosts.' : 'Approved by the person who prepared it. You can read it; only they can change it.'}</p>
      {owner && (
        <div className="prep-astra">
          <button className="btn" onClick={writeAll} disabled={busy || offline || !ready || !empty.length} data-testid="prep-write-all"><Icon name="astra" size={18} />Write the empty sections with Astra</button>
          <span className="small muted">{ready ? `Astra uses the approved ${p.kind === 'agenda' ? 'minutes, open items' : 'review, the course outline'}, the session board if saved to your organisation, and library boards you can open. Each section cites what it used.` : `${d.model?.message || 'No Astra model is connected.'} Write the sections yourself.`}</span>
        </div>
      )}
      {p.kind === 'agenda' && p.openItems?.length > 0 && (
        <div className="well"><p className="menu-label">Open from earlier meetings</p><ul className="prep-list">{p.openItems.map((i) => <li key={i.id}>{i.text}{i.owner ? ` · ${i.owner.name}` : ''}{i.due ? ` · due ${fmtDate(i.due)}` : ''}{i.overdue && <span className="chip red sm">Overdue</span>}</li>)}</ul></div>
      )}
      {p.sections.map((s) => <Section key={s.key} s={s} prep={p} owner={owner} ready={ready} offline={offline} onChange={setD} reload={load} />)}
      <ErrorText>{actionError}</ErrorText>
      <div className="row wrap">
        {owner && p.status !== 'approved' && <button className="btn primary" onClick={approveAll} disabled={busy || offline} data-testid="prep-approve"><Icon name="check" size={18} />Approve the draft</button>}
        <button className="btn" onClick={addToBoard} disabled={busy || !p.approved} data-testid="prep-board"><Icon name="board" size={18} />Add approved sections to a board</button>
        {p.sections.some((s) => ['plan', 'agenda'].includes(s.key) && s.status === 'approved') && <button className="btn" onClick={makePlan} disabled={busy}><Icon name="plan" size={18} />{p.kind === 'agenda' ? 'Make an agenda' : 'Make a lesson plan'}</button>}
      </div>
    </div>
  );
}

const STATUS = { empty: ['Not written', 'grey'], draft: ['Draft', ''], approved: ['Approved', 'green'], skipped: ['Skipped', 'grey'] };

function blank(key) {
  if (key === 'objectives') return { items: [''] };
  if (key === 'plan') return { items: [{ minutes: 10, activity: '' }] };
  if (key === 'agenda') return { items: [{ title: '', minutes: 10, refs: [] }] };
  if (key === 'examples') return { items: [{ problem: '', solution: '' }] };
  if (key === 'diagram') return { title: '', layout: 'flow', nodes: [], edges: [] };
  if (key === 'quiz') return { title: 'Quiz', questions: [{ question: '', options: ['', ''], answer: 0 }] };
  return { text: '' };
}
// What is saved: empty rows dropped; a diagram edited here becomes a chain (flow) or a star (mind map).
function normalise(key, v) {
  if (key === 'objectives') return { items: v.items.map((x) => x.trim()).filter(Boolean) };
  if (key === 'plan') return { items: v.items.filter((i) => i.activity.trim()).map((i) => ({ minutes: Math.max(1, Math.round(Number(i.minutes) || 1)), activity: i.activity.trim() })) };
  if (key === 'agenda') return { items: v.items.filter((i) => i.title.trim()).map((i) => ({ title: i.title.trim(), minutes: Math.max(1, Math.round(Number(i.minutes) || 1)), refs: i.refs || [] })) };
  if (key === 'examples') return { items: v.items.filter((i) => i.problem.trim()).map((i) => ({ problem: i.problem.trim(), solution: i.solution.trim() || '—' })) };
  if (key === 'quiz') return { title: v.title.trim() || 'Quiz', questions: v.questions.filter((q) => q.question.trim()).map((q) => { const options = q.options.map((o) => o.trim()).filter(Boolean); return { question: q.question.trim(), options, answer: Math.min(q.answer, options.length - 1) }; }) };
  if (key === 'diagram') {
    if (v.lines === undefined) return v;
    const labels = v.lines.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 10);
    const nodes = labels.map((label, i) => ({ id: String(i + 1), label: label.slice(0, 60) }));
    const edges = v.layout === 'mindmap' ? nodes.slice(1).map((n) => ({ from: '1', to: n.id })) : nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id }));
    return { title: v.title.trim() || 'Diagram', layout: v.layout, nodes, edges };
  }
  return { text: v.text.trim() };
}

function Section({ s, prep, owner, ready, offline, onChange, reload }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(null);
  const { busy, error, run } = useAction();
  const status = s.status || 'empty';
  const job = s.job && ACTIVE.has(s.job.status);
  const begin = () => {
    const c = s.content ? structuredClone(s.content) : blank(s.key);
    if (s.key === 'diagram') c.lines = (c.nodes || []).map((n) => n.label).join('\n');
    if (s.key === 'objectives' && !c.items.length) c.items = [''];
    setValue(c); setEditing(true);
  };
  const act = (path, body) => run(async () => { onChange(await post(`/api/prep/drafts/${prep.id}/sections/${s.key}/${path}`, body)); });
  const save = () => run(async () => { onChange(await put(`/api/prep/drafts/${prep.id}/sections/${s.key}`, { content: normalise(s.key, value) })); setEditing(false); });
  const generate = () => run(async () => { await post(`/api/prep/drafts/${prep.id}/sections/${s.key}/generate`, {}); await reload(); });

  return (
    <article className={`prep-section ${status}`} data-testid={`section-${s.key}`}>
      <header className="spread">
        <h3 className="h4">{s.label}</h3>
        <span className="row">
          {s.by === 'astra' && status !== 'empty' && <span className="chip sm"><Icon name="astra" size={14} />Astra</span>}
          <span className={`chip sm ${STATUS[status][1]}`} data-testid="section-status">{job ? 'Astra is writing…' : STATUS[status][0]}</span>
        </span>
      </header>
      {s.job?.status === 'failed' && !job && <p className="astra-note" role="alert"><Icon name="warning" size={16} />{s.job.message}</p>}
      {editing ? <SectionForm k={s.key} value={value} setValue={setValue} openItems={prep.openItems || []} />
        : s.content ? <SectionView k={s.key} c={s.content} openItems={prep.openItems || []} />
        : <p className="small muted">{job ? 'Astra is writing this section…' : 'Not written yet.'}</p>}
      {!editing && s.warnings?.length > 0 && <p className="astra-note"><Icon name="warning" size={16} />{s.warnings.join(' ')}</p>}
      {!editing && s.cites?.length > 0 && <p className="cites">Sources: {s.cites.join('; ')}</p>}
      <ErrorText>{error}</ErrorText>
      {owner && (
        <div className="row wrap">
          {editing ? (
            <>
              <button className="btn sm primary" onClick={save} disabled={busy} data-testid="section-save">Save</button>
              <button className="btn sm" onClick={() => setEditing(false)}>Cancel</button>
            </>
          ) : (
            <>
              <button className="btn sm" onClick={begin} disabled={busy || job || offline} data-testid="section-edit">{s.content ? 'Edit' : 'Write'}</button>
              <button className="btn sm" onClick={generate} disabled={busy || job || offline || !ready} data-testid="section-generate"><Icon name="astra" size={16} />{s.content ? 'Regenerate' : 'Write with Astra'}</button>
              {status === 'draft' && <button className="btn sm primary" onClick={() => act('approve')} disabled={busy || offline} data-testid="section-approve"><Icon name="check" size={16} />Approve</button>}
              {(status === 'draft' || status === 'empty') && <button className="btn sm ghost" onClick={() => act('skip')} disabled={busy || offline} data-testid="section-skip">Skip</button>}
              {(status === 'approved' || status === 'skipped') && <button className="btn sm ghost" onClick={() => act('reopen')} disabled={busy || offline}>Reopen</button>}
            </>
          )}
        </div>
      )}
    </article>
  );
}

function SectionView({ k, c, openItems }) {
  if (k === 'objectives') return <ul className="prep-list">{c.items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
  if (k === 'plan' || k === 'agenda') {
    let at = 0;
    return (
      <ol className="prep-timed">
        {c.items.map((x, i) => {
          const start = at; at += x.minutes;
          const refs = (x.refs || []).map((r) => openItems.find((o) => o.id === r)).filter(Boolean);
          return <li key={i}><span className="t">{start}–{at} min</span><span>{x.activity || x.title}{refs.length > 0 && <span className="sub">Follows up: {refs.map((r) => `${r.text}${r.owner ? ` (${r.owner.name})` : ''}`).join('; ')}</span>}</span></li>;
        })}
      </ol>
    );
  }
  if (k === 'examples') return <ol className="prep-list">{c.items.map((x, i) => <li key={i}><b>{x.problem}</b><span className="sub pre">{x.solution}</span></li>)}</ol>;
  if (k === 'diagram') return <div><b>{c.title}</b> <span className="small muted">({c.layout === 'mindmap' ? 'mind map' : 'flow'})</span><p className="small">{diagramLine(c)}</p></div>;
  if (k === 'quiz') {
    return (
      <div><b>{c.title}</b>
        <ol className="prep-list">{c.questions.map((q, i) => <li key={i}>{q.question}<span className="sub">{q.options.map((o, j) => `${'ABCD'[j]}. ${o}${j === q.answer ? ' ✓' : ''}`).join('   ')}</span></li>)}</ol>
        <p className="small muted">✓ marks the answer key. It is not written on the board page.</p>
      </div>
    );
  }
  return <p className="pre">{c.text}</p>;
}

// A chain of arrows reads as one line (A → B → C); anything else lists each arrow.
function diagramLine(c) {
  const label = (id) => c.nodes.find((n) => n.id === id)?.label;
  const chain = [];
  const edges = [...c.edges];
  if (edges.length) {
    chain.push(edges[0].from, edges[0].to);
    for (let i = 1; i < edges.length && edges[i].from === chain[chain.length - 1]; i++) chain.push(edges[i].to);
  }
  if (edges.length && chain.length === edges.length + 1) return chain.map(label).join(' → ');
  return edges.map((e) => `${label(e.from)} → ${label(e.to)}`).join(' · ') || c.nodes.map((n) => n.label).join(' · ');
}

function SectionForm({ k, value, setValue, openItems }) {
  const v = value;
  const setItem = (i, p) => setValue({ ...v, items: v.items.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const remove = (i) => setValue({ ...v, items: v.items.filter((_, j) => j !== i) });
  if (k === 'objectives') return <textarea className="textarea sm" aria-label="Objectives, one per line" value={v.items.join('\n')} onChange={(e) => setValue({ items: e.target.value.split('\n') })} />;
  if (k === 'plan' || k === 'agenda') {
    return (
      <div className="stack">
        {v.items.map((x, i) => (
          <div key={i} className="prep-row">
            <input className="input sm min" type="number" min={1} max={120} value={x.minutes} aria-label="Minutes" onChange={(e) => setItem(i, { minutes: e.target.value })} />
            <input className="input sm" value={k === 'plan' ? x.activity : x.title} maxLength={k === 'plan' ? 240 : 160} aria-label={k === 'plan' ? 'Activity' : 'Agenda item'} onChange={(e) => setItem(i, k === 'plan' ? { activity: e.target.value } : { title: e.target.value })} />
            {k === 'agenda' && (
              <select className="select sm" aria-label="Follows up" value={x.refs?.[0] || ''} onChange={(e) => setItem(i, { refs: e.target.value ? [e.target.value] : [] })}>
                <option value="">Follows up nothing</option>
                {openItems.map((o) => <option key={o.id} value={o.id}>{o.text.slice(0, 60)}</option>)}
              </select>
            )}
            <button className="btn ghost icon-only" aria-label="Remove" onClick={() => remove(i)}><Icon name="close" size={18} /></button>
          </div>
        ))}
        <button className="btn sm ghost" onClick={() => setValue({ ...v, items: [...v.items, k === 'plan' ? { minutes: 10, activity: '' } : { title: '', minutes: 10, refs: [] }] })}><Icon name="plus" size={16} />Add</button>
      </div>
    );
  }
  if (k === 'examples') {
    return (
      <div className="stack">
        {v.items.map((x, i) => (
          <div key={i} className="stack prep-example">
            <input className="input sm" value={x.problem} maxLength={400} placeholder="Problem" aria-label={`Example ${i + 1} problem`} onChange={(e) => setItem(i, { problem: e.target.value })} />
            <textarea className="textarea sm" value={x.solution} maxLength={800} placeholder="Solution, step by step" aria-label={`Example ${i + 1} solution`} onChange={(e) => setItem(i, { solution: e.target.value })} />
          </div>
        ))}
        {v.items.length < 4 && <button className="btn sm ghost" onClick={() => setValue({ ...v, items: [...v.items, { problem: '', solution: '' }] })}><Icon name="plus" size={16} />Add example</button>}
      </div>
    );
  }
  if (k === 'diagram') {
    return (
      <div className="stack">
        <div className="prep-row">
          <input className="input sm" value={v.title} maxLength={120} placeholder="Title" aria-label="Diagram title" onChange={(e) => setValue({ ...v, title: e.target.value })} />
          <select className="select sm" value={v.layout} aria-label="Layout" onChange={(e) => setValue({ ...v, layout: e.target.value })}><option value="flow">Flow</option><option value="mindmap">Mind map</option></select>
        </div>
        <textarea className="textarea sm" value={v.lines} aria-label="Boxes, one per line" placeholder="One box per line" onChange={(e) => setValue({ ...v, lines: e.target.value })} />
        <p className="small muted">Flow: boxes are joined in order. Mind map: the first box is the centre.</p>
      </div>
    );
  }
  if (k === 'quiz') {
    const setQ = (i, p) => setValue({ ...v, questions: v.questions.map((q, j) => (j === i ? { ...q, ...p } : q)) });
    return (
      <div className="stack">
        <input className="input sm" value={v.title} maxLength={120} aria-label="Quiz title" onChange={(e) => setValue({ ...v, title: e.target.value })} />
        {v.questions.map((q, i) => (
          <fieldset key={i} className="prep-q">
            <legend className="sr-only">Question {i + 1}</legend>
            <input className="input sm" value={q.question} maxLength={300} placeholder={`Question ${i + 1}`} aria-label={`Question ${i + 1}`} onChange={(e) => setQ(i, { question: e.target.value })} />
            {q.options.map((o, j) => (
              <label key={j} className="prep-opt">
                <input type="radio" name={`answer-${i}`} checked={q.answer === j} onChange={() => setQ(i, { answer: j })} aria-label={`Option ${'ABCD'[j]} is the answer`} />
                <input className="input sm" value={o} maxLength={120} placeholder={`Option ${'ABCD'[j]}`} aria-label={`Question ${i + 1} option ${'ABCD'[j]}`} onChange={(e) => setQ(i, { options: q.options.map((x, m) => (m === j ? e.target.value : x)) })} />
              </label>
            ))}
            <div className="row">
              {q.options.length < 4 && <button className="btn sm ghost" onClick={() => setQ(i, { options: [...q.options, ''] })}>Add option</button>}
              <button className="btn sm ghost" onClick={() => setValue({ ...v, questions: v.questions.filter((_, j) => j !== i) })}>Remove question</button>
            </div>
          </fieldset>
        ))}
        {v.questions.length < 8 && <button className="btn sm ghost" onClick={() => setValue({ ...v, questions: [...v.questions, { question: '', options: ['', ''], answer: 0 }] })}><Icon name="plus" size={16} />Add question</button>}
        <p className="small muted">The selected option is the answer key. It stays with hosts.</p>
      </div>
    );
  }
  return <textarea className="textarea" value={v.text} maxLength={k === 'homework' ? 1000 : 1200} aria-label={k} onChange={(e) => setValue({ text: e.target.value })} data-testid="section-text" />;
}
