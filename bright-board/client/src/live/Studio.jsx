// Live studio, presenter view: review the audience view, choose who can join and the room
// rules, then start. The preview is what the audience scene contains: the board page only, never
// the dock, launcher, chat, notes, people or notifications.
import { useCallback, useEffect, useRef, useState } from 'react';
import { get, post, patch } from '../lib/api.js';
import { Icon } from '../ui/icons.jsx';
import { useAction, useModal, ErrorText, fmtTime } from '../ui/common.jsx';
import AudienceStage from './AudienceStage.jsx';
import { buildScene } from './scene.js';
import { SessionForm } from '../pages/Live.jsx';

export default function Studio({ me, board, pane, frame, mediaUrl, onStarted, onClose }) {
  // The preview is drawn by the same audience renderer the room uses, from the same scene data.
  const scene = pane ? buildScene(pane) : null;
  const [existing, setExisting] = useState(null);
  const [policy, setPolicy] = useState(null);
  const { busy, error, run } = useAction();

  useEffect(() => {
    get('/api/live/sessions').then((r) => setExisting(r.sessions.filter((s) => (s.boardId === board.id || !s.boardId) && s.status !== 'ended' && (s.role === 'host' || s.role === 'cohost'))), () => setExisting([]));
    get('/api/live/policy').then(setPolicy, () => {});
  }, [board.id]);

  // A session scheduled without a board takes this one.
  const startExisting = (s) => run(async () => {
    if (!s.boardId) await patch(`/api/live/sessions/${s.id}`, { boardId: board.id });
    await post(`/api/live/sessions/${s.id}/start`);
    onStarted(s.id);
  });

  const box = useRef(null);
  const close = useRef(onClose); close.current = onClose;
  const leave = useCallback(() => close.current(), []);
  useModal(box, leave, { screen: true });
  return (
    <div ref={box} tabIndex={-1} className="studio-scrim" role="dialog" aria-modal="true" aria-labelledby="studio-title">
      <div className="studio">
        <div className="spread studio-head">
          <div>
            <p className="kicker">Presenter view / Private</p>
            <h1 className="h1" id="studio-title">Live studio</h1>
            <p className="lead">Review the audience view before starting. Your private panels stay hidden.</p>
          </div>
          <button className="btn ghost icon-only" onClick={onClose} aria-label="Close live studio"><Icon name="close" /></button>
        </div>
        <div className="studio-grid">
          <section className="card preview-card" aria-label="Audience preview">
            <header className="preview-head"><Icon name="board" size={20} /><b>Audience preview</b><span className="muted">/</span><span>Not live</span></header>
            <div className="preview-body">
              {scene ? <AudienceStage scene={scene} frame={frame} mediaUrl={mediaUrl} label={`Audience view of ${pane.title}`} />
                : <p className="muted">Add a whiteboard pane to present it. Documents and other panes are shared in a later update.</p>}
            </div>
            <footer className="preview-foot small muted"><Icon name="lock" size={14} />Only this page, as you frame it, and your laser pointer are shared. Tools, chat, people and notifications are never part of the audience view.</footer>
          </section>
          <section className="card settings-card">
            <h2 className="h2">Session settings</h2>
            {existing?.length > 0 && (
              <div className="existing">
                <p className="small muted">Present in a scheduled session</p>
                {existing.map((s) => (
                  <div key={s.id} className="listrow">
                    <span className="grow"><b>{s.title}</b><span className="sub">{s.status === 'live' ? 'Live now' : s.scheduledFor ? fmtTime(s.scheduledFor) : 'Not started'}</span></span>
                    <button className="btn primary" onClick={() => startExisting(s)} disabled={busy}>{s.status === 'live' ? 'Rejoin' : 'Start'}</button>
                  </div>
                ))}
                <p className="small muted or">or start a new one</p>
              </div>
            )}
            <ErrorText>{error}</ErrorText>
            <SessionForm me={me} policy={policy} boardId={board.id} defaults={{ title: board.title }}
              onSaved={(s) => run(async () => { await post(`/api/live/sessions/${s.id}/start`); onStarted(s.id); })} />
            <button className="btn primary lg block" form="session-form" disabled={busy || !pane}><Icon name="studio" />Review &amp; start</button>
          </section>
        </div>
      </div>
    </div>
  );
}
