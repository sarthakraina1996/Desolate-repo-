// What the audience sees right now, and how to show it in another app. Bright Board has no
// connection to Discord, Teams, Zoom, Meet or YouTube: the host opens a clean share window and
// picks that window in the other app. Nothing is sent to those services from here.
import { useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Dialog } from '../ui/common.jsx';
import AudienceStage from './AudienceStage.jsx';
import { GUIDES } from './guides.js';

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
