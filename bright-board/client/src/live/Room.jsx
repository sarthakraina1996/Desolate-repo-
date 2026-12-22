// A live room for participants, guests and a host who is not presenting from a board. The stage
// shows only what the audience may see; the side panel holds chat, questions, people and polls.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Wordmark, LoadingState, Spinner, Dialog, useToast } from '../ui/common.jsx';
import { post } from '../lib/api.js';
import { useLiveRoom } from '../lib/live.js';
import LivePanel from './LivePanel.jsx';
import CaptionBar from './Captions.jsx';
import { GroupBoard } from './Groups.jsx';
import AudienceStage from './AudienceStage.jsx';
import { useMedia } from './media.js';
import { useRecording, RecordControls, ReviewDialog, RecoveryNotice } from './Recording.jsx';
import { RecordingsDialog } from './Delivery.jsx';
import { MediaControls, DevicesDialog, ScreenPreviewDialog, RemoteAudios, VideoTiles, Video, sharedScreen } from './MediaUI.jsx';

// Shown to everyone in the room while a host records; it cannot be hidden.
export function RecIndicator({ rec }) {
  if (!rec) return null;
  return (
    <span className={`rec-pill${rec.state === 'paused' ? ' paused' : ''}`} role="status" data-testid="rec-indicator" title={`${rec.name} is recording this session on their device. Private chat is never recorded.`}>
      <span className="dot" />{rec.state === 'paused' ? 'Recording paused' : 'Recording'}
    </span>
  );
}

export function CaptionSwitch({ room, compact }) {
  const on = !!room.session?.captions;
  return <button className={`btn${on ? ' on' : ''}${compact ? ' icon-only' : ''}`} aria-pressed={on} onClick={() => room.send({ t: 'caps.set', on: !on })} aria-label="CC, live captions" title={on ? 'Live captions are on. Press to turn them off.' : 'Turn on live captions'} data-testid="caps-switch"><b aria-hidden="true">CC</b></button>;
}

export default function Room({ getTicket, onHome, homeLabel = 'Back to home', me }) {
  const room = useLiveRoom(getTicket);
  const toast = useToast();
  const [panel, setPanel] = useState(true);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [devices, setDevices] = useState(false);
  const media = useMedia(room);
  const stageRef = useRef(null);
  const [share, setShare] = useState(null);
  const [mainStage, setMainStage] = useState(false); // in a group, look at the host's board instead
  useEffect(() => setMainStage(false), [room.groupBoard?.group]);
  // A host recording from this console records the audience stage as shown here.
  const recording = useRecording({
    room, owner: me?.user?.id || 'local', sessionId: room.session?.id, title: room.session?.title || 'Session',
    source: () => {
      const scr = sharedScreen(media);
      return { svg: stageRef.current?.querySelector('svg.audience-stage') || null, screen: scr?.screen || media.localScreen || null,
        cams: [...(media.localCam ? [{ name: room.you?.name || 'Host', stream: media.localCam }] : []), ...media.remote.filter((x) => x.cam).map((x) => ({ name: x.name, stream: x.cam }))] };
    },
    audio: () => [media.micTrack, ...media.remote.filter((x) => x.audio).flatMap((x) => x.audio.getAudioTracks())],
  });
  useEffect(() => { if (room.notice) toast(room.notice.text); }, [room.notice?.at]);
  useEffect(() => { if (media.notice) toast(media.notice.text); }, [media.notice?.at]);
  useEffect(() => { const e = media.errors.cam || media.errors.mic || media.errors.screen; if (e) toast(e); }, [media.errors.cam, media.errors.mic, media.errors.screen]);
  useEffect(() => { document.title = room.session ? `${room.session.title} · Live · Bright Board` : 'Live · Bright Board'; return () => { document.title = 'Bright Board'; }; }, [room.session?.title]);

  const end = (title, text) => (
    <div className="shell">
      <header className="topbar"><Wordmark onClick={onHome} /></header>
      <main className="state">
        <div className="icon-ring"><Icon name="studio" /></div>
        <h1 className="h2">{title}</h1>
        <p className="muted" style={{ maxWidth: '30rem' }}>{text}</p>
        {onHome && <button className="btn primary" onClick={onHome}>{homeLabel}</button>}
      </main>
    </div>
  );

  if (room.status === 'connecting') return <LoadingState page label="Joining the session" />;
  if (room.status === 'failed') return end('You cannot join this session', room.error?.message || 'Ask the host for a new link.');
  if (room.status === 'denied') return end('The host did not let you in', 'You can ask the host for another invitation.');
  if (room.status === 'removed') return end('You left the session', room.removedReason === 'link_revoked' ? 'The host turned off the link you joined with.' : room.removedReason === 'access' ? 'Your access to this organisation has changed.' : 'The host removed you from this session.');
  if (room.status === 'ended') return end('The session has ended', 'Thanks for joining. Shared notes and recordings appear when the host sends them.');
  if (room.status === 'waiting') {
    const w = room.waiting;
    return (
      <div className="shell">
        <header className="topbar"><Wordmark onClick={onHome} /><button className="btn" onClick={() => { room.leave(); onHome?.(); }}>Leave</button></header>
        <main className="state">
          <Spinner label="Waiting" />
          <h1 className="h2">{w.reason === 'not_started' ? 'The session has not started yet' : 'Waiting for the host to let you in'}</h1>
          <p className="muted" style={{ maxWidth: '30rem' }}><b>{w.session?.title}</b> with {w.session?.host}. {w.reason === 'not_started' ? 'Keep this page open. You join as soon as the host starts and lets you in.' : 'Keep this page open. The host has been told you are here.'}</p>
        </main>
      </div>
    );
  }

  const s = room.session;
  const host = room.isHost;
  const isLive = s?.status === 'live';
  const handUp = room.you?.hand;
  const screen = sharedScreen(media);
  const inGroup = !!room.groupBoard && !mainStage;
  return (
    <div className="room-screen">
      <header className="topbar room-top">
        <div className="row" style={{ minWidth: 0 }}>
          <Wordmark onClick={onHome} />
          <span className="room-title" title={s?.title}>{s?.title}</span>
          {isLive ? <span className="live-pill" data-testid="live-pill"><span className="dot" />Live</span> : <span className="chip grey">Not started</span>}
          {room.status === 'reconnecting' && <span className="chip grey" role="status">Reconnecting…</span>}
          <RecIndicator rec={s?.rec} />
        </div>
        <div className="row">
          <MediaControls media={media} room={room} compact onDevices={() => setDevices(true)} />
          <RecordControls recording={recording} room={room} compact />
          {host && <CaptionSwitch room={room} />}
          {!host && <button className="btn" aria-pressed={!!handUp} onClick={() => room.send({ t: 'hand', up: !handUp })}><Icon name="user" />{handUp ? 'Lower hand' : 'Raise hand'}</button>}
          {host && !isLive && <button className="btn primary" onClick={() => post(`/api/live/sessions/${s.id}/start`).catch((e) => toast(e.message))}><Icon name="studio" />Start session</button>}
          {room.you?.role === 'host' && isLive && <button className="btn danger" onClick={() => setConfirmEnd(true)}>End session</button>}
          <button className="btn" aria-pressed={panel} onClick={() => setPanel(!panel)}><Icon name="chat" />Panel</button>
          <button className="btn" onClick={() => { room.leave(); onHome?.(); }}><Icon name="signout" />Leave</button>
        </div>
      </header>
      <div className="room-body">
        <main className="room-stage" aria-label="Session stage" ref={stageRef}>
          <h1 className="sr-only">{s?.title || 'Live session'}</h1>
          <VideoTiles media={media} room={room} className="stage-tiles" />
          {room.groupBoard && room.stage.scene && <div className="seg stage-switch" role="radiogroup" aria-label="What to show"><button role="radio" className="btn sm" aria-checked={!mainStage} onClick={() => setMainStage(false)}>Group board</button><button role="radio" className="btn sm" aria-checked={mainStage} onClick={() => setMainStage(true)}>Main board</button></div>}
          {inGroup ? <GroupBoard room={room} toast={toast} /> : screen ? (
            <div className="stage-frame">
              <Video stream={screen.screen} label={`${screen.name}’s shared screen`} className="stage-screen" testid="shared-screen" />
              <span className="stage-caption">{screen.name}’s screen</span>
            </div>
          ) : media.localScreen ? (
            <div className="stage-frame">
              <Video stream={media.localScreen} label="Your shared screen" className="stage-screen" />
              <span className="stage-caption">You are sharing your screen · <button className="linkbtn" onClick={media.stopScreen}>Stop sharing</button></span>
            </div>
          ) : room.stage.scene ? (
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
          <CaptionBar room={room} media={media} />
        </main>
        {panel && <LivePanel room={room} media={media} onClose={() => setPanel(false)} />}
      </div>
      <RemoteAudios media={media} />
      <ScreenPreviewDialog media={media} />
      {devices && <DevicesDialog media={media} onClose={() => setDevices(false)} />}
      {room.you?.mayRecord && <RecoveryNotice recording={recording} />}
      {recording.review && <ReviewDialog meta={recording.review} onClose={recording.closeReview} onSaved={(id) => { recording.closeReview(); setShare({ sessionId: recording.review.sessionId, recordingId: id }); }} />}
      {share && <RecordingsDialog sessionId={share.sessionId} openShare={share.recordingId} onClose={() => setShare(null)} />}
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
