// Collapsible side panel for a live room: chat, moderated questions, people (with the waiting
// room for hosts) and polls. It is a presenter/participant control surface and is never part of
// the audience scene.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Dialog } from '../ui/common.jsx';
import { GroupsTab } from './Groups.jsx';
import { DictateButton } from '../voice/Voice.jsx';
import { AttendanceDialog, CheckinDialog } from './Attendance.jsx';

const ROLE = { host: 'Host', cohost: 'Co-host', participant: '', guest: 'Guest' };
const clock = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export default function LivePanel({ room, onClose, onCopy, initialTab = 'chat' }) {
  const [tab, setTab] = useState(initialTab);
  const waiting = room.isHost ? room.people.filter((p) => p.state === 'waiting') : [];
  const inRoom = room.people.filter((p) => !room.isHost || p.state === 'in');
  const questions = room.messages.filter((m) => m.kind === 'question');
  const pendingQ = room.isHost ? questions.filter((q) => !q.approved && !q.hidden).length : 0;
  const openPolls = room.polls.filter((p) => p.status === 'open' && p.mine === null && !room.isHost).length;
  const tabs = [
    ['chat', 'Chat', 'chat', 0],
    ['questions', 'Q&A', 'quiz', pendingQ],
    ['people', 'People', 'user', waiting.length],
    ['polls', 'Polls', 'vote', openPolls],
    ...(room.isHost || room.groups ? [['groups', 'Groups', 'grid', room.isHost ? (room.groups?.groups || []).filter((g) => g.help).length : room.groups?.open && !room.groups.mine && room.groups.mode === 'choose' ? 1 : 0]] : []),
  ];
  // Surface the waiting room to hosts as soon as someone knocks.
  const knocked = useRef(0);
  useEffect(() => { if (waiting.length > knocked.current && room.isHost) setTab('people'); knocked.current = waiting.length; }, [waiting.length]);

  return (
    <aside className="live-panel" aria-label="Live session panel">
      <div className="live-panel-head">
        <div className="live-tabs" role="tablist" aria-label="Live panel">
          {tabs.map(([id, label, icon, badge]) => (
            <button key={id} role="tab" aria-selected={tab === id} aria-controls={`lp-${id}`} id={`lpt-${id}`} className="live-tab" onClick={() => setTab(id)}>
              <Icon name={icon} size={20} /><span>{label}</span>
              {badge > 0 && <span className="badge" aria-label={`${badge} new`}>{badge}</span>}
            </button>
          ))}
        </div>
        {onClose && <button className="btn ghost icon-only" onClick={onClose} aria-label="Hide live panel" title="Hide panel"><Icon name="close" /></button>}
      </div>
      <div className="live-panel-body" role="tabpanel" id={`lp-${tab}`} aria-labelledby={`lpt-${tab}`}>
        {tab === 'chat' && <Chat room={room} />}
        {tab === 'questions' && <Questions room={room} questions={questions} />}
        {tab === 'people' && <People room={room} waiting={waiting} inRoom={inRoom} />}
        {tab === 'polls' && <Polls room={room} />}
        {tab === 'groups' && <GroupsTab room={room} onCopy={onCopy} />}
      </div>
      {room.error && (
        <div className="live-error" role="alert"><Icon name="warning" size={18} /><span>{room.error.message}</span><button className="linkbtn" onClick={room.clearError}>Dismiss</button></div>
      )}
    </aside>
  );
}

function useAutoscroll(dep) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
  }, [dep]);
  return ref;
}

function Chat({ room }) {
  const msgs = room.messages.filter((m) => m.kind !== 'question');
  const pinned = msgs.filter((m) => m.pinned && !m.hidden);
  const list = useAutoscroll(msgs.length);
  const s = room.session;
  const youMuted = room.you?.muted && !room.isHost;
  const canPublic = room.isHost || (s?.chat === 'everyone' && room.you?.role !== 'guest');
  const privateTargets = room.isHost ? room.people.filter((p) => p.state !== 'waiting' && p.subject !== room.you?.subject && p.role !== 'host' && p.role !== 'cohost') : [];
  const here = room.groups?.groups.find((g) => g.id === room.groups.here);
  const options = [
    ...(here && room.you?.role !== 'guest' && (room.isHost || s?.chat !== 'off') ? [['group', `${here.name} (group)`]] : []),
    ...(canPublic ? [['public', 'Everyone']] : []),
    ...(room.isHost ? [['announcement', 'Announcement']] : []),
    ...(!room.isHost && room.you?.role !== 'guest' && s?.privateChat !== 'off' ? [['private:hosts', 'Hosts only (private)']] : []),
    ...(room.isHost && s?.privateChat !== 'off' ? privateTargets.map((p) => [`private:${p.subject}`, `${p.name} (private)`]) : []),
  ];
  const [to, setTo] = useState(options[0]?.[0] || '');
  useEffect(() => { if (!options.some(([v]) => v === to)) setTo(options[0]?.[0] || ''); }, [options.map((o) => o[0]).join()]);
  // Entering a group turns the chat to the group.
  useEffect(() => { if (options[0]?.[0] === 'group') setTo('group'); }, [here?.id]);
  const [text, setText] = useState('');
  const submit = (e) => {
    e.preventDefault();
    if (!text.trim() || !to) return;
    const [kind, target] = to.startsWith('private:') ? ['private', to.slice(8)] : [to];
    if (room.send({ t: 'chat', kind, text, to: target })) setText('');
  };
  return (
    <>
      {pinned.length > 0 && (
        <div className="pinned" aria-label="Pinned">
          {pinned.map((m) => <p key={m.id}><Icon name="notes" size={16} /><span><b>{m.authorName}:</b> {m.text}</span></p>)}
        </div>
      )}
      <div className="msg-list" ref={list} aria-live="polite" aria-relevant="additions">
        {msgs.length === 0 && <p className="muted small empty-note">No messages yet.{canPublic ? ' Say hello.' : ''}</p>}
        {msgs.map((m) => <Message key={m.id} m={m} room={room} />)}
      </div>
      {options.length ? (
        <form className="composer" onSubmit={submit}>
          {options.length > 1 && (
            <select className="select sm" aria-label="Send to" value={to} onChange={(e) => setTo(e.target.value)}>
              {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          )}
          <div className="composer-row">
            <input className="input" aria-label="Message" placeholder={youMuted ? 'The host paused your chat' : 'Write a message'} value={text} maxLength={1000} disabled={youMuted} onChange={(e) => setText(e.target.value)} />
            {!youMuted && <DictateButton value={text} onChange={(t) => setText(t.slice(0, 1000))} />}
            <button className="btn primary icon-only" aria-label="Send" disabled={!text.trim() || youMuted}><Icon name="send" /></button>
          </div>
        </form>
      ) : <p className="muted small composer-off">{room.you?.role === 'guest' ? 'Guests read the chat and can ask the host in Q&A.' : s?.chat === 'off' ? 'Chat is off for this session.' : 'Only hosts can post in chat right now.'}</p>}
    </>
  );
}

function Message({ m, room }) {
  const mine = m.author === room.you?.subject;
  const groupName = m.kind === 'group' ? room.groups?.groups.find((g) => `bo:${g.id}` === m.recipient)?.name || 'Group' : '';
  const recipientName = m.recipient === 'hosts' ? 'hosts' : room.people.find((p) => p.subject === m.recipient)?.name || 'one person';
  const act = (action) => room.send({ t: 'message', id: m.id, action });
  return (
    <article className={`msg${mine ? ' mine' : ''}${m.kind === 'announcement' ? ' announce' : ''}${m.kind === 'private' ? ' private' : ''}${m.hidden ? ' hidden' : ''}`}>
      <header>
        <b>{mine ? 'You' : m.authorName}</b>
        {ROLE[m.authorRole] && <span className="chip sm">{ROLE[m.authorRole]}</span>}
        {m.kind === 'announcement' && <span className="chip red sm">Announcement</span>}
        {groupName && <span className="chip sm"><Icon name="users" size={12} />{groupName}</span>}
        {m.kind === 'private' && <span className="chip grey sm"><Icon name="lock" size={12} />{mine ? `To ${recipientName}` : 'Private'}</span>}
        <time dateTime={m.createdAt}>{clock(m.createdAt)}</time>
      </header>
      <p>{m.text}</p>
      {(room.isHost || !mine) && (
        <div className="msg-actions">
          {room.isHost && m.kind !== 'private' && m.kind !== 'group' && <button className="linkbtn" onClick={() => act(m.pinned ? 'unpin' : 'pin')}>{m.pinned ? 'Unpin' : 'Pin'}</button>}
          {room.isHost && <button className="linkbtn" onClick={() => act(m.hidden ? 'unhide' : 'hide')}>{m.hidden ? 'Show again' : 'Hide'}</button>}
          {!mine && !room.isHost && <button className="linkbtn" onClick={() => act('report')}>Report</button>}
          {room.isHost && m.reports > 0 && <span className="chip red sm">Reported {m.reports}×</span>}
          {m.hidden && <span className="chip grey sm">Hidden from participants</span>}
        </div>
      )}
    </article>
  );
}

function Questions({ room, questions }) {
  const [text, setText] = useState('');
  const list = useAutoscroll(questions.length);
  const on = room.session?.questions;
  const shown = room.isHost ? [...questions].sort((a, b) => (a.approved === b.approved ? 0 : a.approved ? 1 : -1)) : questions;
  return (
    <>
      <div className="msg-list" ref={list}>
        {shown.length === 0 && <p className="muted small empty-note">{on ? (room.isHost ? 'Questions appear here first. Approve one to show it to everyone.' : 'Ask the host something. Questions appear once the host approves them.') : 'Questions are off for this session.'}</p>}
        {shown.map((q) => (
          <article key={q.id} className={`msg question${q.answered ? ' answered' : ''}${q.hidden ? ' hidden' : ''}`}>
            <header>
              <b>{q.author === room.you?.subject ? 'You' : q.authorName}</b>
              {!q.approved && <span className="chip grey sm">{room.isHost ? 'Waiting for approval' : 'Sent to the host'}</span>}
              {q.answered && <span className="chip green sm"><Icon name="check" size={12} />Answered</span>}
              <time dateTime={q.createdAt}>{clock(q.createdAt)}</time>
            </header>
            <p>{q.text}</p>
            {room.isHost && (
              <div className="msg-actions">
                {!q.approved && <button className="linkbtn" onClick={() => room.send({ t: 'message', id: q.id, action: 'approve' })}>Approve</button>}
                {!q.answered && <button className="linkbtn" onClick={() => room.send({ t: 'message', id: q.id, action: 'answered' })}>Mark answered</button>}
                <button className="linkbtn" onClick={() => room.send({ t: 'message', id: q.id, action: q.hidden ? 'unhide' : 'hide' })}>{q.hidden ? 'Show again' : 'Hide'}</button>
              </div>
            )}
          </article>
        ))}
      </div>
      {on && !room.isHost && (
        <form className="composer" onSubmit={(e) => { e.preventDefault(); if (text.trim() && room.send({ t: 'chat', kind: 'question', text })) setText(''); }}>
          <div className="composer-row">
            <input className="input" aria-label="Your question" placeholder="Ask a question" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
            <button className="btn primary icon-only" aria-label="Ask" disabled={!text.trim()}><Icon name="send" /></button>
          </div>
        </form>
      )}
    </>
  );
}

function People({ room, waiting, inRoom }) {
  const [confirm, setConfirm] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [more, setMore] = useState(null); // whose actions are open
  const live = room.session?.status === 'live';
  return (
    <div className="people">
      {room.isHost && room.session?.id && (
        <div className="people-tools">
          <button className="btn sm" onClick={() => setSheet('attendance')}><Icon name="rollcall" size={16} />Attendance</button>
          <button className="btn sm" disabled={!live} onClick={() => setSheet('checkin')}><Icon name="qr" size={16} />Check-in code</button>
        </div>
      )}
      {sheet === 'attendance' && <AttendanceDialog sessionId={room.session.id} onClose={() => setSheet(null)} />}
      {sheet === 'checkin' && <CheckinDialog sessionId={room.session.id} title={room.session.title} onClose={() => setSheet(null)} />}
      {room.isHost && waiting.length > 0 && (
        <section className="waiting-box" aria-label="Waiting room">
          <div className="spread">
            <h2 className="h3">Waiting <span className="muted">({waiting.length})</span></h2>
            {waiting.length > 1 && <button className="btn sm" disabled={!live} onClick={() => room.send({ t: 'admit', all: true })}>Admit all</button>}
          </div>
          {!live && <p className="small muted">Start the session to let people in.</p>}
          {waiting.map((p) => (
            <div key={p.subject} className="person">
              <Avatar name={p.name} />
              <span className="grow"><b>{p.name}</b>{p.guest && <span className="sub">Guest · not verified</span>}</span>
              <button className="btn sm primary" disabled={!live} onClick={() => room.send({ t: 'admit', subject: p.subject })} aria-label={`Admit ${p.name}`}>Admit</button>
              <button className="btn sm" onClick={() => room.send({ t: 'deny', subject: p.subject })} aria-label={`Deny ${p.name}`}>Deny</button>
            </div>
          ))}
        </section>
      )}
      <h2 className="h3 people-title">In the session <span className="muted">({inRoom.length})</span></h2>
      {inRoom.map((p) => {
        const self = p.subject === room.you?.subject;
        return (
          <div key={p.subject} className="person">
            <Avatar name={p.name} />
            <span className="grow">
              <b>{p.name}{self ? ' (you)' : ''}</b>
              <span className="sub">{[ROLE[p.role], p.guest ? 'Not verified' : '', p.muted ? 'Chat paused' : '', room.isHost && p.devices > 1 ? `${p.devices} devices` : ''].filter(Boolean).join(' · ')}</span>
            </span>
            {p.hand && (room.isHost && !self
              ? <button className="btn sm hand-up" title={`Hand raised at ${clock(p.hand)}`} onClick={() => room.send({ t: 'hand', subject: p.subject, up: false })}>Lower hand</button>
              : <span className="hand-up" title={`Hand raised at ${clock(p.hand)}`}><Icon name="hand" size={16} />Hand</span>)}
            {room.isHost && !self && p.role !== 'host' && p.role !== 'cohost' && (
              <>
                <button className="btn sm ghost icon-only" aria-expanded={more === p.subject} aria-label={`More for ${p.name}`} title="Pause chat or remove" onClick={() => setMore(more === p.subject ? null : p.subject)}><Icon name="dots" size={20} /></button>
                {more === p.subject && (
                  <span className="person-actions">
                    <button className="btn sm" onClick={() => room.send({ t: 'mute', subject: p.subject, on: !p.muted })}>{p.muted ? 'Resume chat' : 'Pause chat'}</button>
                    <button className="btn sm danger" onClick={() => setConfirm(p)} aria-label={`Remove ${p.name}`}>Remove</button>
                  </span>
                )}
              </>
            )}
          </div>
        );
      })}
      {confirm && (
        <Dialog title={`Remove ${confirm.name}?`} onClose={() => setConfirm(null)} footer={<>
          <button className="btn" onClick={() => setConfirm(null)}>Cancel</button>
          <button className="btn primary" onClick={() => { room.send({ t: 'remove', subject: confirm.subject }); setConfirm(null); }}>Remove from session</button>
        </>}>
          <p className="muted">They leave now and cannot rejoin this session. This is recorded in the audit log.</p>
        </Dialog>
      )}
    </div>
  );
}

function Polls({ room }) {
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState(['', '']);
  const polls = useMemo(() => [...room.polls].reverse(), [room.polls]);
  const create = (e) => {
    e.preventDefault();
    if (room.send({ t: 'poll.create', question: q, options: opts })) { setQ(''); setOpts(['', '']); }
  };
  return (
    <div className="polls">
      {room.isHost && (
        <form className="poll-form" onSubmit={create}>
          <input className="input" aria-label="Poll question" placeholder="Ask the room" value={q} maxLength={200} onChange={(e) => setQ(e.target.value)} />
          {opts.map((o, i) => (
            <input key={i} className="input" aria-label={`Option ${i + 1}`} placeholder={`Option ${i + 1}`} value={o} maxLength={80} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? e.target.value : x)))} />
          ))}
          <div className="row">
            {opts.length < 8 && <button type="button" className="btn sm" onClick={() => setOpts([...opts, ''])}><Icon name="plus" size={16} />Option</button>}
            <button className="btn sm primary" disabled={!q.trim() || opts.filter((o) => o.trim()).length < 2}>Start poll</button>
          </div>
        </form>
      )}
      {polls.length === 0 && <p className="muted small empty-note">{room.isHost ? 'No polls yet.' : 'Polls from the host appear here.'}</p>}
      {polls.map((p) => {
        const total = p.counts ? p.counts.reduce((a, b) => a + b, 0) : 0;
        return (
          <article key={p.id} className="poll">
            <header className="spread"><b>{p.question}</b>{p.status === 'closed' ? <span className="chip grey sm">Closed</span> : <span className="chip green sm">Open</span>}</header>
            <div className="poll-options" role="group" aria-label={p.question}>
              {p.options.map((o, i) => {
                const n = p.counts?.[i] ?? 0;
                const pct = total ? Math.round((n / total) * 100) : 0;
                const canVote = !room.isHost && p.status === 'open' && p.mine === null;
                return canVote ? (
                  <button key={i} className="btn poll-choice" onClick={() => room.send({ t: 'poll.vote', id: p.id, choice: i })}>{o}</button>
                ) : (
                  <div key={i} className={`poll-bar${p.mine === i ? ' mine' : ''}`}>
                    <span className="fill" style={{ width: p.counts ? `${pct}%` : 0 }} />
                    <span className="lbl">{o}{p.mine === i ? ' · your vote' : ''}</span>
                    {p.counts && <span className="pct">{n} · {pct}%</span>}
                  </div>
                );
              })}
            </div>
            {room.isHost && p.status === 'open' && <button className="btn sm" onClick={() => room.send({ t: 'poll.close', id: p.id })}>Close poll</button>}
          </article>
        );
      })}
    </div>
  );
}

export function Avatar({ name }) {
  const initials = name.replace(/\(guest\)/, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return <span className="avatar" aria-hidden="true">{initials}</span>;
}
