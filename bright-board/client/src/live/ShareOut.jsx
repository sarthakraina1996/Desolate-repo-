// What the audience sees right now, and how to show it in another app. Bright Board has no
// connection to Discord, Teams, Zoom, Meet or YouTube: the host opens a clean share window and
// picks that window in the other app. Nothing is sent to those services from here.
import { useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Dialog } from '../ui/common.jsx';
import AudienceStage from './AudienceStage.jsx';

const GUIDES = {
  discord: ['Discord', [
    'Open the share window below and leave it open.',
    'In a Discord server, join a voice channel and choose Share Your Screen.',
    'Pick the Applications or Windows tab and choose the window titled “… · Bright Board audience view”, then Go Live.',
    'Keep teaching here. Only the share window is streamed, so your tools, chat and people list stay private.',
  ]],
  teams: ['Teams', [
    'Open the share window below.',
    'In the Teams meeting, choose Share, then Window, and pick the Bright Board audience view.',
    'Share a window rather than your whole screen, so notifications and other apps stay private.',
  ]],
  zoom: ['Zoom', [
    'Open the share window below.',
    'In Zoom, choose Share Screen and select the Bright Board audience view window, then Share.',
    'Avoid sharing the desktop: a window share keeps your private panels out of the meeting.',
  ]],
  meet: ['Meet', [
    'Open the share window below.',
    'In Google Meet, choose Present now, then A window, and pick the Bright Board audience view.',
  ]],
  youtube: ['YouTube Live', [
    'Bright Board does not stream to YouTube itself yet.',
    'Use an encoder you control, such as OBS Studio: add a Window Capture of the Bright Board audience view, then stream with the key from YouTube Studio.',
    'Your stream key stays in your encoder; Bright Board never asks for it.',
  ]],
};

export default function ShareOut({ sessionId, scene, frame, mediaUrl, onClose }) {
  const [app, setApp] = useState('discord');
  const [opened, setOpened] = useState(false);
  const open = () => {
    window.open(`/live/${encodeURIComponent(sessionId)}/share`, `bb-share-${sessionId}`, 'popup,width=1280,height=760');
    setOpened(true);
  };
  return (
    <Dialog title="Audience view" wide onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <div className="shareout">
        <section>
          <div className="shareout-preview">
            {scene ? <AudienceStage scene={scene} frame={frame} mediaUrl={mediaUrl} label={`Audience view of ${scene.pane.title}`} />
              : <p className="muted">Add a whiteboard pane to present it.</p>}
          </div>
          <p className="small muted shareout-note"><Icon name="lock" size={14} />Everyone in the room sees exactly this: the board page and your laser pointer. Tools, chat, people, private messages, attendance and notifications are never included.</p>
          <button className="btn primary" onClick={open}><Icon name="external" />Open share window</button>
          {opened && <p className="small muted" role="status" style={{ marginTop: '0.5rem' }}>The share window opened. If nothing appeared, allow pop-ups for Bright Board and try again.</p>}
        </section>
        <section>
          <h3 className="h3">Present in another app</h3>
          <div className="seg" role="tablist" aria-label="App">
            {Object.entries(GUIDES).map(([k, [label]]) => (
              <button key={k} role="tab" aria-selected={app === k} className={`seg-btn${app === k ? ' on' : ''}`} onClick={() => setApp(k)}>{label}</button>
            ))}
          </div>
          <ol className="guide-steps" aria-label={`${GUIDES[app][0]} steps`}>
            {GUIDES[app][1].map((t, i) => <li key={i}>{t}</li>)}
          </ol>
          <p className="small muted">Bright Board is not connected to these apps. You choose the window in the app yourself, and you can stop sharing there at any time.</p>
        </section>
      </div>
    </Dialog>
  );
}
