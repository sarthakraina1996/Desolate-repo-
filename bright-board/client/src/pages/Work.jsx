// Work someone has been given: what is still to do, what is waiting to be marked, and what came back.
// The list and the answer being typed are kept on this device, so work goes on without a connection;
// starting something new and handing it in need one, and the page says so.
import { useEffect, useRef, useState } from 'react';
import { useMyWork, getAnswer, keepAnswer, openWorkBoard, readyToHand, handIn, fetchPackage, paths } from '../lib/assignments.js';
import { getBoard } from '../lib/idb.js';
import { Icon } from '../ui/icons.jsx';
import AppShell from '../ui/Shell.jsx';
import { PageHead, Dialog, Field, ErrorText, LoadingState, useAction, useRouter, useToast, fmtTime, timeAgo } from '../ui/common.jsx';
import Papers from './Papers.jsx';
import { Parts } from './Assignments.jsx';
import { mayHandIn, scoreText, num, dueText, LIMIT } from '@shared/assignments.js';

const overdue = (w) => w.dueAt && ['pending', 'again'].includes(w.state) && Date.parse(w.dueAt) < Date.now();
export const toDo = (list) => (list || []).filter((w) => w.status === 'open' && ['pending', 'again'].includes(w.state)).sort((a, b) => (a.dueAt || '9').localeCompare(b.dueAt || '9'));

export default function Work({ id, ...rest }) {
  const mine = useMyWork(rest.me.user, rest.offline), at = useRef(id);
  useEffect(() => { if (at.current !== id) { at.current = id; mine.load(); } }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return id ? <One key={id} id={id} mine={mine} {...rest} /> : <List mine={mine} {...rest} />;
}

function List({ me, refresh, offline, onSignOut, mine }) {
  const { go } = useRouter();
  const all = mine.work, todo = toDo(all);
  const groups = [['To do', todo], ['Handed in', (all || []).filter((w) => w.state === 'review')], ['Marked', (all || []).filter((w) => w.state === 'marked')], ['Closed', (all || []).filter((w) => w.status === 'closed' && ['pending', 'again'].includes(w.state))]].filter(([, l]) => l.length);
  return (
    <AppShell me={me} refresh={refresh} offline={offline} onSignOut={onSignOut} at="work" className="lessons">
      <PageHead title="My work" />
      <ErrorText>{mine.error}</ErrorText>
      {all === null ? <p className="muted">Loading…</p> : !all.length ? !mine.error && (
        <div className="empty"><span className="empty-boards" aria-hidden="true"><i /><i /><i /></span><p className="h3">Nothing to do yet</p><p className="muted">Work your teacher gives you appears here.</p></div>
      ) : groups.map(([label, list]) => (
        <section key={label} className="plan-group"><h2 className="h3">{label}</h2>
          <ul className="plan-list">{list.map((w) => (
            <li key={w.id} className="plan-row" data-testid="work-row">
              <button className="plan-open" onClick={() => go(`/work/${w.id}`)}><b>{w.title}</b>
                <span className="sub">{[w.teacher, w.state === 'marked' ? `Returned ${timeAgo(w.result.at)}` : w.state === 'review' ? `Handed in ${timeAgo(w.handedIn.at)}` : dueText(w.dueAt)].filter(Boolean).join(' · ')}</span></button>
              {w.state === 'marked' ? w.result.score !== null && <span className="red-pen small-pen">{scoreText(w.result.score, w.outOf)}</span> : w.state === 'again' ? <span className="chip coral-chip">Try again</span> : overdue(w) && w.status === 'open' ? <span className="chip red">Overdue</span> : null}
            </li>))}
          </ul></section>
      ))}
    </AppShell>
  );
}

function One({ me, refresh, offline, onSignOut, mine, id }) {
  const u = me.user;
  const { go } = useRouter();
  const toast = useToast();
  const w = mine.work?.find((x) => x.id === id);
  const [answer, setAnswer] = useState(null);
  const [typing, setTyping] = useState(false);
  const [here, setHere] = useState(null); // my board for it, if it is on this device
  const [handing, setHanding] = useState(false);
  const { busy, error, run } = useAction();
  const wait = useRef(0), text = useRef('');
  useEffect(() => { if (w && answer === null) getAnswer(u.id, w).then((t) => { text.current = t; setAnswer(t); if (t) setTyping(true); }); }, [w]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { let on = true; if (w?.boardId) getBoard(u.id, w.boardId).then((b) => on && setHere(b)); return () => { on = false; }; }, [w?.boardId, u.id]);
  const keep = () => { if (!wait.current) return undefined; clearTimeout(wait.current); wait.current = 0; return keepAnswer(u.id, w, text.current); };
  const latest = useRef(keep); latest.current = keep;
  useEffect(() => { const f = () => { latest.current(); }; window.addEventListener('pagehide', f); return () => { window.removeEventListener('pagehide', f); f(); }; }, []);
  const write = (t) => { text.current = t; setAnswer(t); clearTimeout(wait.current); wait.current = setTimeout(() => latest.current(), 400); };
  const shell = (children) => <AppShell me={me} refresh={refresh} offline={offline} onSignOut={onSignOut} at="work" className="lessons">{children}</AppShell>;
  const back = <button className="btn ghost" onClick={() => go('/work')}><Icon name="back" size={20} />My work</button>;
  if (mine.work === null) return <LoadingState page label="Opening your work" />;
  if (!w) return shell(<><div className="plan-top">{back}</div><PageHead title="You do not have this work" lead={mine.error || 'It may have been taken back, or given to another class.'} /></>);
  const may = mayHandIn(w), marked = w.state === 'marked' || w.state === 'again';
  const begin = () => run(async () => { await latest.current(); go(`/board/${await openWorkBoard(me, w)}`); });
  const needsNet = offline && !here, begun = !!(here || answer?.trim()); // one main button: what to do next
  const openMarked = () => run(async () => { // a copy of what came back, as a board of one's own to look through and learn from
    const { board, media } = await fetchPackage(paths.myMarked(w.id));
    const { putMedia, checkpoint } = await import('../lib/idb.js'), { uid } = await import('@shared/board-model.js'), { summarise } = await import('../lib/boards.js');
    for (const [hash, m] of media) await putMedia(u.id, hash, new Blob([m.bytes], { type: m.mime }), { name: m.name, mime: m.mime, size: m.bytes.byteLength });
    const now = new Date().toISOString(), b = { ...board, id: uid('bb'), owner: u.id, title: `${w.title} (marked)`.slice(0, 120), storage: 'device', seq: 0, gen: 1, createdAt: now, updatedAt: now, paneSummary: summarise(board) };
    await checkpoint(b); go(`/board/${b.id}`);
  });
  return shell(
    <>
      <div className="plan-top">{back}</div>
      <div className="plan-grid work-grid">
        <section className="card work-main" aria-labelledby="work-h">
          <h1 className="h2 plan-title" id="work-h">{w.title}</h1>
          {w.instructions && <p className="as-words">{w.instructions}</p>}
          {marked && <div className="work-result" data-testid="result">
            {w.state === 'again' ? <p className="h3">Have another try</p> : <><p className="red-pen">{w.result.score === null ? 'Marked' : scoreText(w.result.score, w.outOf)}</p>{w.parts.length > 0 && <Parts a={w} result={w.result} />}</>}
            {w.result.feedback && <blockquote className="as-answer"><p className="as-words">{w.result.feedback}</p><footer>{w.teacher}</footer></blockquote>}
            {w.result.marked && !offline && <><Papers path={paths.myMarked(w.id)} label="Your work, with your teacher’s writing" /><button className="btn" disabled={busy} onClick={openMarked}><Icon name="copy" size={18} />Keep a copy as a board</button></>}
          </div>}
          {w.state !== 'marked' && <>
            <div className="work-start"><button className={`btn${begun ? '' : ' primary'}`} disabled={busy || needsNet || (!may && !here)} onClick={begin}><Icon name="board" size={20} />{here || w.handedIn?.board ? 'Carry on with your board' : w.sheet ? 'Start on the board' : 'Use a board'}</button>
              {may && !typing && <button className="btn" onClick={() => setTyping(true)}><Icon name="text" size={20} />Type an answer</button>}</div>
            {needsNet && <p className="small muted">Starting needs a connection. Once started, you can work without one.</p>}
            {typing && <Field label="Your answer" hint={may ? 'Kept on this device until you hand it in.' : undefined}><textarea className="textarea" readOnly={!may} value={answer ?? ''} maxLength={LIMIT.answer} onChange={(e) => write(e.target.value)} /></Field>}
          </>}
          <ErrorText>{error}</ErrorText>
        </section>
        <section className="card work-side" aria-label="About this work">
          <dl className="work-facts">
            <div><dt>Due</dt><dd className={overdue(w) ? 'late' : ''}>{w.dueAt ? dueText(w.dueAt).replace(/^Due /, '').replace(/^./, (c) => c.toUpperCase()) : 'Any time'}</dd></div>
            <div><dt>From</dt><dd>{w.teacher}</dd></div>
            <div><dt>Marks</dt><dd>{w.outOf ? `Out of ${num(w.outOf)}` : 'Feedback'}</dd></div>
          </dl>
          {w.parts.length > 0 && w.state !== 'marked' && <ul className="work-parts">{w.parts.map((p) => <li key={p.id}><span>{p.label}</span><b>{num(p.marks)}</b></li>)}</ul>}
          {w.handedIn && <p className="work-in"><Icon name="check" size={20} /><span>Handed in {fmtTime(w.handedIn.at)}{w.handedIn.late ? ', late' : ''}{w.tries > 1 ? `, try ${w.tries}` : ''}</span></p>}
          {may ? <><button className={`btn wide${begun ? ' primary' : ''}`} disabled={busy || offline} onClick={() => run(async () => { await latest.current(); setHanding(true); })}><Icon name="send" size={20} />{w.state === 'review' ? 'Hand in again' : 'Hand in'}</button>
            <p className="small muted">{offline ? 'Handing in needs a connection. Your work is safe on this device.' : w.state === 'review' ? 'You can change it until it is marked.' : ''}</p></>
            : w.status === 'closed' && w.state !== 'marked' ? <p className="small muted">Your teacher has closed this work.</p> : null}
        </section>
      </div>
      {handing && <HandIn me={me} w={w} onClose={() => setHanding(false)} onDone={() => { setHanding(false); toast(`Handed in to ${w.teacher || 'your teacher'}`); }} />}
    </>,
  );
}

// Says exactly what is about to be handed in, and hands it in once that is confirmed.
export function HandIn({ me, w, onClose, onDone }) {
  const [what, setWhat] = useState(null);
  const { busy, error, run } = useAction();
  useEffect(() => { run(async () => setWhat(await readyToHand(me.user.id, w))); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pages = what?.board ? what.board.panes.filter((p) => p.type === 'board').reduce((n, p) => n + p.pages.length, 0) : 0;
  const files = what?.board ? what.board.panes.filter((p) => !['board', 'empty'].includes(p.type)).map((p) => p.title) : [];
  const nothing = what && !what.board && !what.answer;
  return (
    <Dialog title={`Hand in “${w.title}”?`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Not yet</button><button className="btn primary" disabled={busy || !what || nothing} onClick={() => run(async () => onDone(await handIn(me.user.id, w)))}><Icon name="send" size={20} />{busy && what ? 'Handing in…' : 'Hand in'}</button></>}>
      {!what ? <p className="muted">Looking at your work…</p> : nothing ? <p className="muted">There is nothing to hand in yet. Work on the board, or type an answer.</p> : <>
        <p>{w.teacher || 'Your teacher'} gets a copy of:</p>
        <ul className="hand-list">{what.board && <li><Icon name="board" size={20} />{['Your board', pages && `${pages} page${pages === 1 ? '' : 's'}`, ...files].filter(Boolean).join(', ')}</li>}{what.answer && <li><Icon name="text" size={20} />Your typed answer</li>}</ul>
        {w.boardId && !what.board && <p className="notice"><Icon name="info" size={20} /><span>Your board for this is not on this device, or is empty, so only your answer goes.</span></p>}
        <p className="small muted">You can hand it in again until it is marked.</p></>}
      <ErrorText>{error}</ErrorText>
    </Dialog>
  );
}
