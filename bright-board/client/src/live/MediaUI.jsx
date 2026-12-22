// Controls and views for camera, microphone and screen in a live room. These are participant
// and presenter controls: none of them is part of the audience scene or of a recording's
// controls (a recording draws video frames, never this interface).
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Dialog } from '../ui/common.jsx';
import { useLevel } from './media.js';

// A <video> bound to a MediaStream.
export function Video({ stream, mirror, label, muted = true, className = '', testid }) {
  const ref = useRef(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (v.srcObject !== stream) v.srcObject = stream || null;
    if (stream) v.play?.().catch(() => {});
  }, [stream]);
  return <video ref={ref} className={`media-video${mirror ? ' mirror' : ''} ${className}`} autoPlay playsInline muted={muted} aria-label={label} data-testid={testid} />;
}

// Remote voices. Browsers may block sound until the person interacts with the page; then a
// button asks them to turn sound on.
export function RemoteAudios({ media }) {
  const [blocked, setBlocked] = useState(false);
  const voices = media.remote.filter((r) => r.audio);
  return (
    <>
      {voices.map((r) => <Audio key={r.cid} stream={r.audio} sinkId={media.outId} onBlocked={() => setBlocked(true)} />)}
      {blocked && voices.length > 0 && (
        <button className="btn primary sound-unblock" onClick={() => { setBlocked(false); document.querySelectorAll('audio[data-voice]').forEach((a) => a.play().catch(() => setBlocked(true))); }}>
          <Icon name="sound" />Turn on sound
        </button>
      )}
    </>
  );
}
function Audio({ stream, sinkId, onBlocked }) {
  const ref = useRef(null);
  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    if (a.srcObject !== stream) a.srcObject = stream;
    a.play().catch((e) => { if (e?.name === 'NotAllowedError') onBlocked(); });
  }, [stream]);
  useEffect(() => { if (sinkId && ref.current?.setSinkId) ref.current.setSinkId(sinkId).catch(() => {}); }, [sinkId]);
  return <audio ref={ref} autoPlay data-voice hidden />;
}

function Meter({ level, label = 'Microphone level' }) {
  return (
    <span className="mic-meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
      <span style={{ transform: `scaleX(${Math.max(0.02, level)})` }} />
    </span>
  );
}

// Mic, camera, screen and devices. Disabled buttons say why.
export function MediaControls({ media, room, compact, onDevices }) {
  const level = useLevel(media.micTrack);
  const rec = room.session?.rec;
  const recNote = rec ? ' This session is being recorded.' : '';
  if (!media.supported) return <span className="chip grey" title="This browser cannot use a camera or microphone here.">No camera or mic support</span>;
  const why = (k) => (room.you?.role === 'guest' ? 'Guests listen and watch.' : k === 'screen' ? 'Only hosts share their screen.' : 'The host has not turned on cameras and mics for participants.');
  const btn = (k, on, icon, offIcon, label, run) => {
    const may = media.may[k];
    const busy = media.starting === k;
    return (
      <button className={`btn media-btn${on ? ' on' : ''}${compact ? ' icon-only' : ''}`} aria-pressed={on} disabled={!may || busy}
        title={may ? `${label}${on ? ' is on' : ' is off'}.${recNote}` : why(k)} aria-label={compact ? label : undefined} onClick={run} data-testid={`media-${k}`}>
        <Icon name={on ? icon : offIcon} />{!compact && <span>{busy ? 'Starting…' : label}</span>}
        {k === 'mic' && on && <Meter level={level} />}
      </button>
    );
  };
  return (
    <div className="media-controls" role="group" aria-label="Camera and microphone">
      {btn('mic', media.mic, 'mic', 'micOff', 'Mic', () => media.setMic(!media.mic))}
      {btn('cam', media.cam, 'camera', 'cameraOff', 'Camera', () => media.setCam(!media.cam))}
      {room.isHost && media.screenSupported && btn('screen', media.screen, 'screen', 'screen', media.screen ? 'Stop sharing' : 'Share screen', () => (media.screen ? media.stopScreen() : media.pickScreen()))}
      <button className={`btn${compact ? ' icon-only' : ''}`} onClick={onDevices} aria-label={compact ? 'Camera and mic settings' : undefined} title="Choose devices, test sound, low bandwidth"><Icon name="settings" />{!compact && <span>Devices</span>}</button>
    </div>
  );
}

// Device selection, live camera preview, mic level, test sound and bandwidth choices.
export function DevicesDialog({ media, onClose }) {
  const level = useLevel(media.micTrack);
  const sinkOk = typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
  const perm = (k, what) => (media.perm[k] === 'denied'
    ? <p className="small warn-text" role="note"><Icon name="warning" size={16} />The browser blocks your {what} for this site. Allow it in the site settings (the icon beside the address), then turn it on again.</p>
    : null);
  return (
    <Dialog title="Camera and microphone" wide onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <div className="devices-grid">
        <div className="device-preview">
          {media.localCam ? <Video stream={media.localCam} mirror label="Your camera preview" testid="self-preview" />
            : <div className="device-preview-off"><Icon name="cameraOff" size={32} /><span>Camera is off</span></div>}
          <div className="row" style={{ gap: '0.5rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
            <button className={`btn${media.cam ? ' on' : ''}`} aria-pressed={media.cam} disabled={!media.may.cam} onClick={() => media.setCam(!media.cam)}><Icon name={media.cam ? 'camera' : 'cameraOff'} />{media.cam ? 'Turn camera off' : 'Turn camera on'}</button>
            <button className={`btn${media.mic ? ' on' : ''}`} aria-pressed={media.mic} disabled={!media.may.mic} onClick={() => media.setMic(!media.mic)}><Icon name={media.mic ? 'mic' : 'micOff'} />{media.mic ? 'Turn mic off' : 'Turn mic on'}</button>
          </div>
        </div>
        <div className="stack" style={{ gap: '1rem' }}>
          <label className="field"><span className="label">Microphone</span>
            <select className="select" value={media.micId} onChange={(e) => media.chooseMic(e.target.value)}>
              <option value="">System default</option>
              {media.devices.audioinput.filter((d) => d.id && d.id !== 'default').map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
          </label>
          <div className="row" style={{ gap: '0.75rem' }}><span className="small muted" style={{ minWidth: '5.5rem' }}>Level</span>{media.mic ? <Meter level={level} /> : <span className="small muted">Turn the mic on to see its level.</span>}</div>
          {media.errors.mic && <p className="small warn-text" role="alert">{media.errors.mic}</p>}
          {perm('mic', 'microphone')}
          <label className="field"><span className="label">Camera</span>
            <select className="select" value={media.camId} onChange={(e) => media.chooseCam(e.target.value)}>
              <option value="">System default</option>
              {media.devices.videoinput.filter((d) => d.id).map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
          </label>
          {media.errors.cam && <p className="small warn-text" role="alert" data-testid="cam-error">{media.errors.cam}</p>}
          {perm('cam', 'camera')}
          {sinkOk && (
            <label className="field"><span className="label">Speaker</span>
              <select className="select" value={media.outId} onChange={(e) => media.chooseOutput(e.target.value)}>
                <option value="">System default</option>
                {media.devices.audiooutput.filter((d) => d.id && d.id !== 'default').map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </label>
          )}
          <button className="btn" onClick={media.testSound} style={{ alignSelf: 'flex-start' }}><Icon name="sound" />Play test sound</button>
          <label className="check"><input type="checkbox" checked={media.low} onChange={(e) => media.setLow(e.target.checked)} data-testid="low-bandwidth" />
            <span>Low bandwidth<span className="hint">Sends a smaller, slower camera and asks others to send less video to you.</span></span></label>
          <label className="check"><input type="checkbox" checked={media.audioOnly} onChange={(e) => media.setAudioOnly(e.target.checked)} data-testid="audio-only" />
            <span>Audio only<span className="hint">Others stop sending you video. Voices, chat and the board continue.</span></span></label>
          <p className="small muted">Echo cancellation and noise suppression are on.{media.relay ? '' : ' This server has no relay (TURN) configured, so cameras and mics connect only between devices that can reach each other directly, such as on the same network.'}</p>
        </div>
      </div>
    </Dialog>
  );
}

// What a screen share will send, before anyone receives it.
export function ScreenPreviewDialog({ media }) {
  if (!media.pendingScreen) return null;
  return (
    <Dialog title="Share this screen?" wide onClose={media.cancelScreen} footer={<>
      <button className="btn" onClick={media.cancelScreen}>Cancel</button>
      <button className="btn primary" onClick={media.confirmScreen} data-testid="confirm-screen"><Icon name="screen" />Share to the room</button>
    </>}>
      <div className="screen-preview"><Video stream={media.pendingScreen} label="Preview of the screen you chose" testid="screen-preview" /></div>
      <p className="small muted" style={{ marginTop: '0.75rem' }}>Everyone in the session sees exactly this. Notifications and other windows that appear on a shared screen are visible too, so share a single window when you can. The Bright Board tab with your private panels is left out of the picker where your browser allows it.</p>
    </Dialog>
  );
}

function Tile({ name, stream, mirror, mic, cam, host, onStop, testid }) {
  return (
    <figure className="media-tile" data-testid={testid}>
      {stream && cam ? <Video stream={stream} mirror={mirror} label={`${name}’s camera`} /> : <div className="media-tile-off" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</div>}
      <figcaption>
        <Icon name={mic ? 'mic' : 'micOff'} size={14} label={mic ? 'Mic on' : 'Mic off'} />
        <span className="name">{name}</span>
        {host && onStop && (mic || cam) && <button className="linkbtn tile-stop" onClick={onStop} title={`Turn off ${name}’s camera and mic`}>Turn off</button>}
      </figcaption>
    </figure>
  );
}

// Camera tiles: yourself first, then everyone with a camera or mic on.
export function VideoTiles({ media, room, className = '' }) {
  const others = media.remote.filter((r) => r.media.cam || r.media.mic);
  const self = media.cam || media.mic;
  if (!self && !others.length) return null;
  return (
    <div className={`media-tiles ${className}`} role="group" aria-label="Cameras">
      {self && <Tile name={`${room.you?.name || 'You'} (you)`} stream={media.localCam} mirror cam={media.cam} mic={media.mic} testid="tile-self" />}
      {others.map((r) => (
        <Tile key={r.cid} name={r.name} stream={r.cam} cam={!!r.cam} mic={r.media.mic} host={room.isHost && r.role !== 'host'}
          onStop={() => room.send({ t: 'media.stop', subject: r.subject })} testid={`tile-${r.name}`} />
      ))}
    </div>
  );
}

// A host's shared screen, shown on the stage in place of the board.
export function sharedScreen(media) {
  return media.remote.find((r) => r.screen && (r.role === 'host' || r.role === 'cohost')) || null;
}
