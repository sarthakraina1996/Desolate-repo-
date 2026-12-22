// Breakout groups inside a live room. Each group has its own people, voices, chat and a small
// shared whiteboard. The room's host sees who is where, can visit, answer calls for help, speak
// to everyone, set a timer and bring a group's work back. Attendance does not change: a person in
// a group is still in the session.
//
// Groups live with the room in memory, like raised hands: they end with the session. Group chat
// is stored with the session's messages and is always readable by hosts; members are told so.
import { randomId } from '../security.js';
import { now } from '../db.js';
import { cleanObject } from '../../shared/board-model.js';

const MAX_GROUPS = 30;
const MAX_OBJECTS = 3000;
const MAX_BYTES = 4_000_000;
export const isGroupChat = (m) => m.kind === 'private' && String(m.recipient || '').startsWith('bo:');

export function createBreakouts({ send, err, clean, isHost, broadcastState, enforceMedia, audit, talkAllowed }) {
  const group = (room, id) => room.bo?.groups.find((g) => g.id === String(id || '')) || null;
  // Which group a connection is in now; null is the main room.
  function groupOf(room, c) {
    if (!room.bo?.open) return null;
    return (isHost(c) ? c.visit : room.bo.assign.get(c.subject)) || null;
  }
  const assignedTo = (room, c) => room.bo?.assign.get(c.subject) || null;
  // Someone may read a group's chat and board if they are one of its members or a host.
  const belongs = (room, c, id) => isHost(c) || assignedTo(room, c) === id;
  const inGroup = (room, id) => [...room.conns].filter((c) => c.state === 'in' && groupOf(room, c) === id);
  const mayTalk = (room, c) => !!room.bo?.open && room.bo.talk && talkAllowed(room) && !!groupOf(room, c);

  const size = (room, id) => [...room.bo.assign.values()].filter((g) => g === id).length;
  const present = (room) => [...new Set([...room.conns].filter((c) => c.state === 'in' && !isHost(c)).map((c) => c.subject))];
  const smallest = (room) => room.bo.groups.reduce((a, g) => (size(room, g.id) < size(room, a.id) ? g : a));

  function stateFor(room, c) {
    const b = room.bo;
    if (!b) return null;
    const host = isHost(c), mine = host ? (b.open ? c.visit || null : null) : assignedTo(room, c);
    const names = new Map([...room.conns].filter((x) => x.state === 'in').map((x) => [x.subject, x.name]));
    return {
      open: b.open, mode: b.mode, task: b.task, talk: b.talk && talkAllowed(room), endsAt: b.endsAt, mine, here: groupOf(room, c),
      groups: b.groups.map((g) => ({ id: g.id, name: g.name, n: size(room, g.id), objects: host ? g.board.size : undefined, help: host || g.id === mine ? g.help : null,
        members: host || g.id === mine ? [...b.assign].filter(([, v]) => v === g.id).map(([s]) => ({ subject: s, name: names.get(s) || b.names.get(s) || 'Away', away: !names.has(s) })) : undefined })),
      ...(host ? { unassigned: present(room).filter((s) => !b.assign.has(s)).map((s) => ({ subject: s, name: names.get(s) })) } : {}),
    };
  }
  const sendBoard = (room, c, id = groupOf(room, c)) => { const g = group(room, id); if (g) send(c, { t: 'bo.board', group: g.id, name: g.name, objects: [...g.board.values()] }); };

  function timer(room) {
    clearTimeout(room.bo?.timer);
    if (!room.bo?.open || !room.bo.endsAt) return;
    room.bo.timer = setTimeout(() => close(room, null), Math.max(0, Date.parse(room.bo.endsAt) - Date.now()));
    room.bo.timer.unref?.();
  }
  function close(room, c) {
    const b = room.bo;
    if (!b?.open) return;
    clearTimeout(b.timer);
    b.open = false; b.endsAt = null;
    for (const g of b.groups) g.help = null;
    for (const x of room.conns) { x.visit = null; if (x.state === 'in') send(x, { t: 'notice', text: isHost(x) ? 'The groups have ended. Everyone is back in the main room.' : 'The groups have ended. You are back in the main room.' }); }
    audit({ tenantId: room.tenantId, actorId: c?.userId, action: 'live.groups_closed', targetType: 'live_session', targetId: room.id, detail: { reason: c ? 'host' : 'time' } });
    enforceMedia(room);
    broadcastState(room);
  }
  // Someone who joins while automatic groups are open goes to the smallest one.
  function onAdmit(room, c) {
    if (!room.bo?.open || isHost(c)) return;
    if (room.bo.mode === 'auto' && !room.bo.assign.has(c.subject)) { room.bo.assign.set(c.subject, smallest(room).id); room.bo.names.set(c.subject, c.name); }
    sendBoard(room, c);
  }

  function handle(room, c, msg) {
    const b = room.bo;
    const hostOnly = ['bo.create', 'bo.move', 'bo.rename', 'bo.open', 'bo.time', 'bo.close', 'bo.clear', 'bo.visit'];
    if (hostOnly.includes(msg.t) && !isHost(c)) return err(c, 'not_host', 'Only hosts manage groups.');
    if (msg.t !== 'bo.create' && !b) return err(c, 'no_groups', 'There are no groups in this session.');
    switch (msg.t) {
      case 'bo.create': {
        if (b?.open) return err(c, 'groups_open', 'Close the groups first.');
        const count = Number(msg.count);
        if (!Number.isInteger(count) || count < 1 || count > MAX_GROUPS) return err(c, 'bad_count', `Choose between 1 and ${MAX_GROUPS} groups.`);
        const mode = ['auto', 'manual', 'choose'].includes(msg.mode) ? msg.mode : 'auto';
        const names = Array.isArray(msg.names) ? msg.names : [];
        room.bo = { open: false, mode, talk: false, task: '', endsAt: null, timer: 0, assign: new Map(), names: new Map(),
          groups: Array.from({ length: count }, (_, i) => ({ id: `bo${randomId().slice(0, 12)}`, name: clean(names[i], 40) || `Group ${i + 1}`, help: null, board: new Map(), bytes: 0 })) };
        if (mode === 'auto') {
          const list = present(room);
          for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
          list.forEach((s, i) => room.bo.assign.set(s, room.bo.groups[i % count].id));
        }
        for (const x of room.conns) room.bo.names.set(x.subject, x.name);
        return broadcastState(room);
      }
      case 'bo.move': {
        const s = String(msg.subject || ''), to = msg.group ? group(room, msg.group) : null;
        if (msg.group && !to) return err(c, 'bad_group', 'No such group.');
        const conns = [...room.conns].filter((x) => x.subject === s && x.state === 'in');
        if (!conns.length || conns.some(isHost)) return err(c, 'bad_target', 'That person cannot be moved.');
        if (to) b.assign.set(s, to.id); else b.assign.delete(s);
        b.names.set(s, conns[0].name);
        enforceMedia(room); broadcastState(room);
        if (b.open) for (const x of conns) { send(x, { t: 'notice', text: to ? `You are now in ${to.name}.` : 'You are now in the main room.' }); sendBoard(room, x); }
        return undefined;
      }
      case 'bo.rename': { const g = group(room, msg.group), n = clean(msg.name, 40); if (g && n) g.name = n; return broadcastState(room); }
      case 'bo.open': {
        if (room.session.status !== 'live') return err(c, 'not_live', 'Start the session first.');
        const mins = msg.minutes == null ? null : Number(msg.minutes);
        if (mins !== null && !(mins >= 1 && mins <= 180)) return err(c, 'bad_time', 'Groups last between 1 and 180 minutes.');
        b.open = true; b.talk = msg.talk === true; b.task = clean(msg.task, 500); b.endsAt = mins ? new Date(Date.now() + mins * 60_000).toISOString() : null;
        timer(room);
        audit({ tenantId: room.tenantId, actorId: c.userId, action: 'live.groups_opened', targetType: 'live_session', targetId: room.id, detail: { groups: b.groups.length, talk: b.talk } });
        enforceMedia(room); broadcastState(room);
        for (const x of room.conns) if (x.state === 'in' && !isHost(x)) { const g = group(room, groupOf(room, x)); if (g) { send(x, { t: 'notice', text: `You are in ${g.name}. The host can read the group’s chat and visit.` }); sendBoard(room, x); } }
        return undefined;
      }
      case 'bo.time': {
        if (!b.open) return undefined;
        const mins = Number(msg.minutes);
        if (!(mins >= 0.5 && mins <= 180)) return err(c, 'bad_time', 'Choose a time.');
        b.endsAt = new Date(Date.now() + mins * 60_000).toISOString();
        timer(room);
        for (const x of room.conns) if (x.state === 'in' && !isHost(x) && groupOf(room, x)) send(x, { t: 'notice', text: mins === 1 ? 'One minute left in your group.' : `${mins} minutes left in your group.` });
        return broadcastState(room);
      }
      case 'bo.close': return close(room, c);
      case 'bo.clear': { if (b.open) close(room, c); room.bo = null; return broadcastState(room); }
      case 'bo.visit': {
        if (!b.open) return undefined;
        const g = msg.group ? group(room, msg.group) : null;
        c.visit = g ? g.id : null;
        if (g) g.help = null;
        broadcastState(room);
        return sendBoard(room, c);
      }
      case 'bo.join': {
        const g = group(room, msg.group);
        if (!b.open || b.mode !== 'choose' || !g || isHost(c)) return err(c, 'bad_group', 'You cannot choose a group now.');
        b.assign.set(c.subject, g.id); b.names.set(c.subject, c.name);
        enforceMedia(room); broadcastState(room);
        for (const x of room.conns) if (x.subject === c.subject && x.state === 'in') sendBoard(room, x);
        return undefined;
      }
      case 'bo.help': {
        const g = group(room, groupOf(room, c));
        if (!g || isHost(c)) return undefined;
        g.help = msg.on === false ? null : g.help || now();
        if (g.help) for (const h of room.conns) if (isHost(h) && h.state === 'in') send(h, { t: 'notice', text: `${g.name} asks for help.` });
        return broadcastState(room);
      }
      case 'bo.get': { const g = group(room, msg.group); if (!g || !belongs(room, c, g.id)) return err(c, 'bad_group', 'No such group.'); return send(c, { t: 'bo.board', group: g.id, name: g.name, objects: [...g.board.values()], copy: true }); }
      // The group's whiteboard: whole objects are added, replaced or removed by id. The newest wins.
      case 'bo.ops': {
        const g = group(room, groupOf(room, c));
        if (!g || g.id !== msg.group) return err(c, 'bad_group', 'You are not in that group now.');
        if (room.muted.has(c.subject) && !isHost(c)) return err(c, 'muted', 'The host has paused you.');
        const add = (Array.isArray(msg.add) ? msg.add : []).slice(0, 200).filter((o) => typeof o?.id === 'string' && o.type !== 'image').map(cleanObject).filter(Boolean);
        const remove = (Array.isArray(msg.remove) ? msg.remove : []).slice(0, MAX_OBJECTS).map(String);
        const weigh = (o) => JSON.stringify(o).length;
        for (const id of remove) { const o = g.board.get(id); if (o) { g.bytes -= weigh(o); g.board.delete(id); } }
        const took = [];
        for (const o of add) {
          const was = g.board.get(o.id), w = weigh(o);
          if ((!was && g.board.size >= MAX_OBJECTS) || g.bytes + w > MAX_BYTES) { err(c, 'group_full', 'This group’s board is full.'); sendBoard(room, c); break; }
          if (was) g.bytes -= weigh(was);
          g.board.set(o.id, o); g.bytes += w; took.push(o);
        }
        for (const x of inGroup(room, g.id)) if (x !== c) send(x, { t: 'bo.ops', group: g.id, add: took, remove });
        return undefined;
      }
      default: return err(c, 'bad_message', 'Unknown action.');
    }
  }
  const stop = (room) => clearTimeout(room.bo?.timer);
  return { groupOf, belongs, mayTalk, stateFor, handle, onAdmit, sendBoard, stop, group, assignedTo };
}
