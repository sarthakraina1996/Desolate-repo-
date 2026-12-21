// /live/<id>: a signed-in member joins a session they are invited to.
import { useCallback } from 'react';
import { post } from '../lib/api.js';
import { useRouter } from '../ui/common.jsx';
import Room from './Room.jsx';

export default function MemberRoom({ sessionId, me }) {
  const { go } = useRouter();
  const getTicket = useCallback(async () => (await post(`/api/live/sessions/${encodeURIComponent(sessionId)}/ticket`)).ticket, [sessionId]);
  return <Room key={sessionId} me={me} getTicket={getTicket} onHome={() => go('/live')} homeLabel="Back to sessions" />;
}
