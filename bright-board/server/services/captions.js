// Live captions. Speech becomes text on the speaker's own device (or on the organisation's speech
// server); this relays the words to the people who can hear that speaker. Lines stay in memory
// until the session ends, so late joiners can read back and hosts can correct them. Nothing is
// written to the database: a host who wants a transcript saves it themselves.
import { now } from '../db.js';

const MAX_LINES = 3000;
const PER_SECOND = 12;
export const LANG = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/;

export function createCaptions({ send, err, clean, isHost, broadcastState, audit, mayCaption, groupOf, watching }) {
  const state = (room) => (room.caps ||= { on: false, lines: [] });
  const hears = (room, c, g) => (c.mode === 'share' ? g === null : groupOf(room, c) === g);
  const toGroup = (room, g, m, except) => { for (const x of room.conns) if (x !== except && watching(x) && hears(room, x, g)) send(x, m); };
  const linesFor = (room, c) => state(room).lines.filter((l) => l.group === null || isHost(c) || l.group === (c.mode === 'share' ? null : groupOf(room, c)) || l.subject === c.subject).slice(-500);

  function handle(room, c, msg) {
    const s = state(room);
    if (msg.t === 'caps.set') {
      if (!isHost(c)) return err(c, 'not_host', 'Only hosts turn captions on.');
      s.on = msg.on === true;
      audit({ tenantId: room.tenantId, actorId: c.userId, action: s.on ? 'live.captions_on' : 'live.captions_off', targetType: 'live_session', targetId: room.id });
      return broadcastState(room);
    }
    if (msg.t === 'cap') {
      if (!s.on) return undefined;
      if (!mayCaption(room, c)) return err(c, 'caption_not_allowed', 'Only people who can use a mic here can add captions.');
      const t = Math.floor(Date.now() / 1000);
      if (c.capAt !== t) { c.capAt = t; c.capN = 0; }
      if ((c.capN += 1) > PER_SECOND) return undefined;
      const text = clean(msg.text, 600), id = `${c.cid.slice(0, 8)}-${String(msg.id || '').replace(/[^\w-]/g, '').slice(0, 24)}`;
      const line = { id, subject: c.subject, name: c.name, text, lang: LANG.test(msg.lang || '') ? msg.lang : 'en', typed: msg.typed === true, at: now(), group: groupOf(room, c), final: msg.final === true };
      if (line.final) {
        if (text) { s.lines = [...s.lines.filter((l) => l.id !== id), line].slice(-MAX_LINES); }
      }
      return toGroup(room, line.group, { t: 'cap', line });
    }
    if (msg.t === 'cap.fix') {
      const l = s.lines.find((x) => x.id === String(msg.id || ''));
      if (!l) return err(c, 'not_found', 'That line is gone.');
      if (!isHost(c) && l.subject !== c.subject) return err(c, 'not_host', 'Only the host or the speaker corrects a line.');
      const text = clean(msg.text, 600);
      if (text) { l.text = text; l.fixed = true; } else s.lines = s.lines.filter((x) => x !== l);
      for (const x of room.conns) if (watching(x) && (hears(room, x, l.group) || isHost(x))) send(x, { t: 'cap', line: { ...l, text } });
      return undefined;
    }
    if (msg.t === 'caps.clear') {
      if (!isHost(c)) return err(c, 'not_host', 'Only hosts clear captions.');
      s.lines = [];
      for (const x of room.conns) if (watching(x)) send(x, { t: 'caps', lines: [] });
      return undefined;
    }
    return err(c, 'bad_message', 'Unknown action.');
  }
  return { handle, linesFor, on: (room) => !!room.caps?.on };
}
