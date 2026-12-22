// /live/<id>/share: a clean window for sharing into Discord, Teams, Zoom, Meet or an encoder.
// It shows the audience stage and nothing else: no toolbar, panel, chat, people, cursor hints or
// notifications. Only a host or co-host can open it, and it is not counted as a person.
import { useCallback, useEffect } from 'react';
import { post } from '../lib/api.js';
import { useLiveRoom } from '../lib/live.js';
import AudienceStage from './AudienceStage.jsx';
import { CaptionLines } from './Captions.jsx';

export default function ShareWindow({ sessionId }) {
  const getTicket = useCallback(async () => (await post(`/api/live/sessions/${encodeURIComponent(sessionId)}/ticket`, { mode: 'share' })).ticket, [sessionId]);
  const room = useLiveRoom(getTicket, { key: `share:${sessionId}` });
  const title = room.session?.title;
  useEffect(() => { document.title = title ? `${title} · Bright Board audience view` : 'Bright Board audience view'; }, [title]);
  const quiet = (text) => <div className="share-window empty"><p>{text}</p></div>;
  if (room.status === 'failed') return quiet(room.error?.message || 'This share window cannot open.');
  if (room.status === 'ended' || room.status === 'removed') return quiet('The session has ended. You can close this window.');
  if (!room.stage.scene) return quiet(room.status === 'share' ? 'The board appears here when you present it.' : 'Connecting…');
  return <div className="share-window"><AudienceStage {...room.stage} /><CaptionLines room={room} size={1.4} /></div>;
}
