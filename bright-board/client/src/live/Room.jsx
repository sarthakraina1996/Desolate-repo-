// A live room for participants, guests and a host who is not presenting from a board. The stage
// shows only what the audience may see; the side panel holds chat, questions, people and polls.
import { useEffect, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Wordmark, LoadingState, Spinner, Dialog, useToast } from '../ui/common.jsx';
import { post } from '../lib/api.js';
import { useLiveRoom } from '../lib/live.js';
import LivePanel from './LivePanel.jsx';
import AudienceStage from './AudienceStage.jsx';

export default function Room({ getTicket, onHome, homeLabel = 'Back to home' }) {
  const room = useLiveRoom(getTicket);
  const toast = useToast();
  const [panel, setPanel] = useState(true);
  const [confirmEnd, setConfirmEnd] = useState(false);
  useEffect(() => { if (room.notice) toast(room.notice.text); }, [room.notice?.at]);
  useEffect(() => { document.title = room.session ? `${room.session.title} · Live · Bright Board` : 'Live · Bright Board'; return () => { document.title = 'Bright Board'; }; }, [room.session?.title]);

  const end = (title, text) => (
    <div className="shell">
      <header className="topbar"><Wordmark onClick={onHome} /></header>
      <div className="state">
        <div className="icon-ring"><Icon name="studio" /></div>
        <h1 className="h2">{title}</h1>
        <p className="muted" style={{ maxWidth: '30rem' }}>{text}</p>
        {onHome && <button className="btn primary" onClick={onHome}>{homeLabel}</button>}
      </div>
    </div>
  );

  if (room.status === 'connecting') return <LoadingState label="Joining the session" />;
  if (room.status === 'failed') return end('You cannot join this session', room.error?.message || 'Ask the host for a new link.');
  if (room.status === 'denied') return end('The host did not let you in', 'You can ask the host for another invitation.');
  if (room.status === 'removed') return end('You left the session', room.removedReason === 'link_revoked' ? 'The host turned off the link you joined with.' : room.removedReason === 'access' ? 'Your access to this organisation has changed.' : 'The host removed you from this session.');
  if (room.status === 'ended') return end('The session has ended', 'Thanks for joining. Shared notes and recordings appear when the host sends them.');
  if (room.status === 'waiting') {
    const w = room.waiting;
    return (
      <div className="shell">
        <header className="topbar"><Wordmark onClick={onHome} /><button className="btn" onClick={() => { room.leave(); onHome?.(); }}>Leave</button></header>
        <div className="state">
          <Spinner label="Waiting" />
          <h1 className="h2">{w.reason === 'not_started' ? 'The session has not started yet' : 'Waiting for the host to let you in'}</h1>
          <p className="muted" style={{ maxWidth: '30rem' }}><b>{w.session?.title}</b> with {w.session?.host}. {w.reason === 'not_started' ? 'Keep this page open. You join as soon as the host starts and lets you in.' : 'Keep this page open. The host has been told you are here.'}</p>
        </div>
      </div>
    );
  }

  const s = room.session;
  const host = room.isHost;
  const isLive = s?.status === 'live';
  const handUp = room.you?.hand;
  return (
    <div className="room-screen">
      <header className="topbar room-top">
        <div className="row" style={{ minWidth: 0 }}>
          <Wordmark onClick={onHome} />
          <span className="room-title" title={s?.title}>{s?.title}</span>
          {isLive ? <span className="live-pill" data-testid="live-pill"><span className="dot" />Live</span> : <span className="chip grey">Not started</span>}
          {room.status === 'reconnecting' && <span className="chip grey" role="status">Reconnecting…</span>}
        </div>
        <div className="row">
          {!host && <button className="btn" aria-pressed={!!handUp} onClick={() => room.send({ t: 'hand', up: !handUp })}><Icon name="user" />{handUp ? 'Lower hand' : 'Raise hand'}</button>}
          {host && !isLive && <button className="btn primary" onClick={() => post(`/api/live/sessions/${s.id}/start`).catch((e) => toast(e.message))}><Icon name="studio" />Start session</button>}
          {room.you?.role === 'host' && isLive && <button className="btn danger" onClick={() => setConfirmEnd(true)}>End session</button>}
          <button className="btn" aria-pressed={panel} onClick={() => setPanel(!panel)}><Icon name="chat" />Panel</button>
          <button className="btn" onClick={() => { room.leave(); onHome?.(); }}><Icon name="signout" />Leave</button>
        </div>
      </header>
      <div className="room-body">
        <main className="room-stage" aria-label="Session stage">
          {room.stage.scene ? (
            <div className="stage-frame">
              <AudienceStage {...room.stage} />
              <span className="stage-caption">{room.stage.scene.pane.title} · page {room.stage.scene.page.index + 1} of {room.stage.scene.page.count}</span>
            </div>
          ) : (
            <div className="stage-card">
              <div className="icon-ring"><Icon name="board" /></div>
              <p className="h3">{s?.title}</p>
              <p className="muted">{host ? 'Present a board from the board screen with Live studio. This console runs the room without one.' : 'The host has not shared a board yet. Chat, questions and polls work in the panel.'}</p>
            </div>
          )}
        </main>
        {panel && <LivePanel room={room} onClose={() => setPanel(false)} />}
      </div>
      {confirmEnd && (
        <Dialog title="End the session for everyone?" onClose={() => setConfirmEnd(false)} footer={<>
          <button className="btn" onClick={() => setConfirmEnd(false)}>Keep going</button>
          <button className="btn primary" onClick={() => { setConfirmEnd(false); post(`/api/live/sessions/${s.id}/end`).catch((e) => toast(e.message)); }}>End session</button>
        </>}>
          <p className="muted">Everyone leaves, attendance closes and guest links stop working.</p>
        </Dialog>
      )}
    </div>
  );
}
