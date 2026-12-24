// Recording a live session: consent, the persistent indicator, pause/resume/stop, the review
// that follows, recovery after an interruption, and saving to the session for delivery.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Dialog, useToast, ErrorText } from '../ui/common.jsx';
import { deviceId } from '../lib/device.js';
import { app } from '../lib/native.js';
import { saveBlob } from '../lib/download.js';
import AudienceStage from './AudienceStage.jsx';
import { ALONE, CLAUDE } from '../edition.js';
import { createRecorder, recordingSupported, recBlob, recDelete, recGet, recInterrupted, recPut } from './recorder.js';

export const fmtDuration = (ms) => {
  const t = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const s = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};
export const fmtBytes = (n) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// A tiny store for live ink and the laser, so the hidden recording view can follow them
// without re-rendering the whole board screen.
export function createFeed() {
  let v = { ink: {}, pointer: null };
  const subs = new Set();
  return { get: () => v, set: (p) => { v = { ...v, ...p }; subs.forEach((f) => f()); }, sub: (f) => { subs.add(f); return () => subs.delete(f); } };
}

// The audience view, drawn off screen for the recorder only. It takes the same scene data the
// audience receives and nothing else.
export function RecordingSource({ scene, frame, mediaUrl, feed, sourceRef }) {
  const live = useSyncExternalStore(feed.sub, feed.get);
  return (
    <div className="recording-source" ref={sourceRef} aria-hidden="true" data-testid="recording-source">
      {scene && <AudienceStage scene={scene} frame={frame} mediaUrl={mediaUrl} ink={live.ink} pointer={live.pointer} label="Recording view" />}
    </div>
  );
}

// source(): { svg, screen, cams }; audio(): tracks. Keeps the room's indicator in step.
export function useRecording({ room, owner, sessionId, title, source, audio }) {
  const toast = useToast();
  const [rec, setRec] = useState(null);
  const [review, setReview] = useState(null);
  const [interrupted, setInterrupted] = useState([]);
  const r = useRef(null);
  const inClass = useRef(false); // a recording of the session itself; one made alone is nobody else’s news
  const tellRoom = useCallback((state) => { if (inClass.current) room.send({ t: 'rec', state }); }, [room.send]);
  const src = useRef({ source, audio });
  src.current = { source, audio };

  useEffect(() => { recInterrupted(owner, r.current?.id).then(setInterrupted, () => {}); }, [owner]);

  const start = useCallback(async () => {
    if (r.current) return;
    const recorder = createRecorder({
      owner, sessionId, title,
      source: () => src.current.source(), audio: () => src.current.audio(),
      onChange: (st) => setRec(st.state === 'finished' ? null : st),
      onStop: ({ reason }) => toast(reason === 'space' ? 'Recording stopped because this device is almost out of space. What was recorded is kept.' : 'Recording stopped because of a problem saving it. What was recorded is kept.'),
    });
    r.current = recorder; inClass.current = !!sessionId;
    try {
      await recorder.start();
      tellRoom('recording');
    } catch (e) {
      r.current = null;
      throw e;
    }
  }, [owner, sessionId, title, room.send]);
  const pause = useCallback(async () => { await r.current?.pause(); tellRoom('paused'); }, [room.send]);
  const resume = useCallback(async () => { await r.current?.resume(); tellRoom('recording'); }, [room.send]);
  const stop = useCallback(async () => {
    const recorder = r.current;
    if (!recorder) return;
    r.current = null;
    const meta = await recorder.stop();
    tellRoom('off');
    setRec(null);
    setReview(meta);
  }, [room.send]);

  // After a reconnect, tell the room again that this device is recording.
  useEffect(() => {
    if (room.status === 'in' && r.current && rec) tellRoom(rec.state === 'paused' ? 'paused' : 'recording');
  }, [room.status, room.you?.cid]);
  // The session ending or this person leaving finishes the recording and opens the review.
  useEffect(() => { if (r.current && inClass.current && ['ended', 'removed', 'failed', 'denied'].includes(room.status)) stop(); }, [room.status]);
  // Ask before closing the tab mid-recording; the chunks so far are safe either way.
  useEffect(() => {
    if (!rec) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [!!rec]);
  // A second-by-second clock for the indicator.
  const [, tickClock] = useState(0);
  useEffect(() => { if (!rec) return undefined; const t = setInterval(() => tickClock((n) => n + 1), 1000); return () => clearInterval(t); }, [!!rec]);

  const recover = useCallback(async (meta) => {
    const fixed = { ...meta, state: 'finished', recovered: true };
    await recPut(fixed);
    setInterrupted((l) => l.filter((x) => x.id !== meta.id));
    setReview(fixed);
  }, []);

  return {
    rec: rec && { ...rec, durationMs: r.current?.durationMs() ?? rec.durationMs }, review, interrupted,
    supported: recordingSupported(), start, pause, resume, stop, recover,
    closeReview: () => setReview(null), openReview: setReview,
  };
}

// The record button, consent, and while recording: time, pause/resume and stop.
export function RecordControls({ recording, room, compact }) {
  const [consent, setConsent] = useState(false);
  const toast = useToast();
  const busy = room.session?.rec && !room.session.rec.mine;
  if (!room.you?.mayRecord) return null;
  if (!recording.supported) return <button className="btn" disabled title="This browser cannot record here. Use a current Chrome, Edge or Firefox."><Icon name="record" />{!compact && 'Record'}</button>;
  const r = recording.rec;
  if (r && !r.sessionId) return null; // made alone: it has its own controls
  if (r) {
    return (
      <div className="rec-controls" role="group" aria-label="Recording">
        <span className={`rec-pill${r.state === 'paused' ? ' paused' : ''}`} role="status" data-testid="rec-indicator"><span className="dot" />{r.state === 'paused' ? 'Paused' : 'Rec'} {fmtDuration(r.durationMs)}</span>
        {r.state === 'paused'
          ? <button className="btn icon-only" onClick={recording.resume} aria-label="Resume recording" title="Resume recording"><Icon name="record" /></button>
          : <button className="btn icon-only" onClick={recording.pause} aria-label="Pause recording" title="Pause recording"><Icon name="pause" /></button>}
        <button className="btn icon-only" onClick={recording.stop} aria-label="Stop recording" title="Stop recording" data-testid="rec-stop"><Icon name="stop" /></button>
      </div>
    );
  }
  return (
    <>
      <button className={`btn${compact ? ' icon-only' : ''}`} onClick={() => setConsent(true)} disabled={!!busy} aria-label={compact ? 'Record' : undefined}
        title={busy ? `${room.session.rec.name} is already recording.` : 'Record this session on this device'} data-testid="rec-start"><Icon name="record" />{!compact && 'Record'}</button>
      {consent && <ConsentDialog onClose={() => setConsent(false)} onStart={async () => {
        try { await recording.start(); setConsent(false); toast('Recording. Everyone in the session sees the indicator.'); }
        catch (e) { toast(e.message || 'Recording could not start.'); }
      }} />}
    </>
  );
}

function ConsentDialog({ onClose, onStart }) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title="Record this session?" onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!ok || busy} onClick={async () => { setBusy(true); await onStart(); setBusy(false); }} data-testid="rec-confirm"><Icon name="record" />Start recording</button>
    </>}>
      <div className="stack" style={{ gap: '0.875rem' }}>
        <p>The recording is made and kept on this device. You review it before anything is saved to the session or shared.</p>
        <div className="consent-cols">
          <div><p className="menu-label">Recorded</p><ul className="small"><li>The board page you present, as the audience sees it</li><li>A screen you share</li><li>Cameras that are on</li><li>Voices of people with their mic on</li></ul></div>
          <div><p className="menu-label">Never recorded</p><ul className="small"><li>Private and side chat</li><li>Your tools, panels and notes</li><li>Attendance and the people list</li><li>Notifications</li></ul></div>
        </div>
        <p className="small muted">Everyone in the session sees a recording indicator until you stop.</p>
        <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} data-testid="rec-consent" /><span>Participants have been told, and I have permission to record this session under my organisation’s policy.</span></label>
      </div>
    </Dialog>
  );
}

// Upload with progress. The client key makes a retry after a lost response safe.
function upload(sessionId, meta, blob, title, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', sessionId ? `/api/live/sessions/${encodeURIComponent(sessionId)}/recordings` : '/api/live/recordings');
    x.setRequestHeader('content-type', (meta.mime || 'video/webm').split(';')[0]);
    x.setRequestHeader('x-bright-board', '1');
    x.setRequestHeader('x-bb-device', deviceId());
    x.setRequestHeader('x-bb-title', encodeURIComponent(title));
    x.setRequestHeader('x-bb-duration', String(Math.round(meta.durationMs || 0)));
    x.setRequestHeader('x-bb-client-key', meta.id);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => {
      let data = null;
      try { data = JSON.parse(x.responseText); } catch { /* not JSON */ }
      if (x.status >= 200 && x.status < 300) resolve(data);
      else reject(new Error(data?.message || `Saving failed (${x.status}).`));
    };
    x.onerror = () => reject(new Error('You appear to be offline. The recording stays on this device; try again when you are connected.'));
    x.send(blob);
  });
}

// The device’s own way of sending a file: WhatsApp, email and Drive among them, where it has one.
const canHand = (f) => { try { return !!navigator.canShare?.({ files: [f] }); } catch { return false; } };

// After stopping: watch it back, then save it to the session or send it, download it or delete it.
export function ReviewDialog({ meta, onClose, onSaved }) {
  const toast = useToast();
  const [url, setUrl] = useState(null);
  const [blob, setBlob] = useState(null);
  const [title, setTitle] = useState(meta.title || 'Session recording');
  const alone = !meta.sessionId;
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saved, setSaved] = useState(meta.state === 'uploaded' ? meta.serverId : null);
  useEffect(() => {
    let u = null;
    recBlob(meta.id).then((b) => { setBlob(b); u = URL.createObjectURL(b); setUrl(u); }, () => setError('This recording could not be read from this device.'));
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [meta.id]);
  const ext = (meta.mime || '').includes('mp4') ? 'mp4' : 'webm';
  const fileName = `${title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'recording'}.${ext}`;
  const file = blob && new File([blob], fileName, { type: (meta.mime || 'video/webm').split(';')[0] });
  const save = async () => {
    setError(''); setProgress(0);
    try {
      const r = await upload(meta.sessionId, meta, blob, title, setProgress);
      // The server's copy is complete when its size matches; only then is the local copy marked saved.
      if (r?.recording?.sizeBytes !== blob.size) throw new Error('The saved copy is incomplete. Try again.');
      await recPut({ ...(await recGet(meta.id)), state: 'uploaded', serverId: r.recording.id });
      setSaved(r.recording.id);
      if (alone) onSaved?.(r.recording.id, meta); else toast('Saved to the session. You can share it now.');
    } catch (e) { setError(e.message); } finally { setProgress(null); }
  };
  return (
    <Dialog title="Review the recording" wide onClose={onClose} footer={<>
      <button className="btn danger" onClick={() => setConfirmDelete(true)}><Icon name="trash" />Delete</button>
      <span className="grow" />
      {url && (app || CLAUDE) && <button className="btn" onClick={() => saveBlob(fileName, blob).catch((e) => setError(e.message))}><Icon name="download" />{alone ? 'Save the file' : 'Download'}</button>}
      {url && !app && !CLAUDE && <a className="btn" href={url} download={fileName}><Icon name="download" />{alone ? 'Save the file' : 'Download'}</a>}
      {ALONE && file && canHand(file) && <button className="btn primary" onClick={() => navigator.share({ files: [file], title }).catch(() => {})}><Icon name="send" />Send the file…</button>}
      {ALONE ? null : saved ? <button className="btn primary" onClick={() => onSaved?.(saved, meta)} data-testid="rec-share"><Icon name="share" />Share…</button>
        : <button className="btn primary" onClick={save} disabled={!blob || progress !== null} data-testid="rec-save"><Icon name="cloud" />{progress !== null ? `Saving ${Math.round(progress * 100)}%` : alone ? 'Save and send' : 'Save to session'}</button>}
    </>}>
      <div className="review-grid">
        <div className="review-player">{url ? <video src={url} controls playsInline data-testid="review-video" aria-label="Recording preview" /> : <div className="device-preview-off">Loading…</div>}</div>
        <div className="stack" style={{ gap: '0.75rem' }}>
          <label className="field"><span className="label">Title</span><input className="input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} disabled={!!saved} /></label>
          <dl className="facts">
            <dt>Length</dt><dd data-testid="rec-length">{fmtDuration(meta.durationMs || 0)}</dd>
            <dt>Size</dt><dd>{blob ? fmtBytes(blob.size) : '…'}</dd>
            <dt>Recorded</dt><dd>{new Date(meta.startedAt).toLocaleString()}</dd>
            {meta.recovered && <><dt>Note</dt><dd>Recovered after an interruption. It ends at the last second saved.</dd></>}
          </dl>
          <p className="small muted">{ALONE ? 'It is on this device only, until you delete it. Save the file to send it by WhatsApp or email yourself.' : alone ? (saved ? 'Saved on your organisation’s server. Only the people you send it to can open it.' : 'It is on this device only. “Save and send” puts a copy on your organisation’s server, then you choose who gets it.') : saved ? 'Saved to the session. Only hosts see it until you share it.' : 'It is on this device only. Saving puts a copy on your organisation’s server so you can share it; this copy stays until you delete it.'}</p>
          <ErrorText>{error}</ErrorText>
        </div>
      </div>
      {confirmDelete && (
        <Dialog title="Delete this recording from this device?" onClose={() => setConfirmDelete(false)} footer={<>
          <button className="btn" onClick={() => setConfirmDelete(false)}>Keep it</button>
          <button className="btn danger" onClick={async () => { await recDelete(meta.id); setConfirmDelete(false); onClose(); toast('Recording deleted from this device'); }}>Delete</button>
        </>}>
          <p className="muted">{saved ? 'The copy saved on the server is not affected.' : 'It has not been saved anywhere else. This cannot be undone.'}</p>
        </Dialog>
      )}
    </Dialog>
  );
}

export function RecoveryNotice({ recording }) {
  if (!recording.interrupted.length) return null;
  const r = recording.interrupted[0];
  return (
    <div className="toast recovery" role="alert">
      <Icon name="warning" size={20} />
      <span>A recording of <b>{r.title}</b> stopped unexpectedly after {fmtDuration(r.durationMs || 0)}. The part recorded so far is on this device.</span>
      <button className="linkbtn" onClick={() => recording.recover(r)}>Recover</button>
    </div>
  );
}
