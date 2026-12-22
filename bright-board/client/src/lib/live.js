// Live-room connection. A ticket comes from an authorised REST call; the socket carries chat,
// people, hands, polls and the audience stage (the presented board page). Unexpected drops reconnect with a fresh ticket and back-off; the
// server keeps the attendance record, so a reconnect is a new interval, not a new person.
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { changed } from './room.js';
import { cleanScene, cleanFrame, cleanObject } from '../live/scene.js';

const FINAL = { 4000: 'ended', 4001: 'denied', 4002: 'removed', 4003: 'removed' };
const BACKOFF = [1000, 2000, 4000, 8000, 15000];

const initial = { status: 'connecting', session: null, you: null, people: [], peers: [], ice: [], messages: [], polls: [], notice: null, error: null, waiting: null, serverOffset: 0, attempt: 0, groups: null, groupBoard: null, captions: [], capLive: {}, stage: { scene: null, frame: null, media: {}, ink: {}, pointer: null } };
const INK_STALE_MS = 4000;

// The stage only changes through these messages, and everything is cleaned before it is kept.
function stage(st, m) {
  switch (m.t) {
    case 'scene': {
      const scene = cleanScene(m.scene);
      if (!scene) return st;
      const ids = new Set(scene.objects.map((o) => o.id));
      const ink = Object.fromEntries(Object.entries(st.ink).filter(([id, k]) => !ids.has(id) && Date.now() - k.at < INK_STALE_MS));
      return { ...st, scene, frame: cleanFrame(m.frame) || st.frame, ink };
    }
    case 'frame': return { ...st, frame: cleanFrame(m.frame) || st.frame };
    case 'media': return typeof m.data === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,/.test(m.data) ? { ...st, media: { ...st.media, [m.hash]: m.data } } : st;
    case 'ink': {
      if (m.cancel) { const { [m.cancel]: _, ...rest } = st.ink; return { ...st, ink: rest }; }
      if (!m.stroke?.id) return st;
      return { ...st, ink: { ...st.ink, [m.stroke.id]: { ...m.stroke, at: Date.now() } } };
    }
    case 'pointer': return { ...st, pointer: m.off || !Number.isFinite(m.x) || !Number.isFinite(m.y) ? null : { x: m.x, y: m.y } };
    default: return st;
  }
}

// A group's whiteboard: whole objects by id, newest wins. The view keeps their order.
function groupOps(b, add, remove) {
  const gone = new Set(remove), put = new Map(add.map((o) => [o.id, o]));
  const list = b.objects.filter((o) => !gone.has(o.id)).map((o) => { const n = put.get(o.id); if (n) put.delete(o.id); return n || o; });
  return { ...b, objects: [...list, ...put.values()] };
}
const safeObjects = (list) => (Array.isArray(list) ? list : []).map((o) => (o?.type === 'image' ? null : cleanObject(o))).filter(Boolean);
const board = (s, groups) => (groups?.open && groups.here && s.groupBoard?.group === groups.here ? s.groupBoard : null);
const line = (l, seen) => ({ ...l, text: String(l.text ?? ''), name: String(l.name ?? ''), seen });

function upsert(list, item) {
  const i = list.findIndex((x) => x.id === item.id);
  if (i < 0) return [...list, item];
  const next = list.slice();
  next[i] = item;
  return next;
}

function reducer(s, a) {
  switch (a.type) {
    case 'connecting': return { ...s, status: s.status === 'in' || s.status === 'share' || s.status === 'reconnecting' ? 'reconnecting' : 'connecting', attempt: a.attempt };
    case 'msg': {
      const m = a.msg;
      switch (m.t) {
        case 'welcome': return { ...s, status: 'in', stage: { ...s.stage, ink: {}, pointer: null }, attempt: 0, session: m.session, you: m.you, people: m.people, peers: m.peers || [], ice: Array.isArray(m.ice) ? m.ice : [], messages: m.messages, polls: m.polls, groups: m.groups || null, groupBoard: board(s, m.groups), captions: (m.captions || []).map((l) => line(l, 0)), capLive: {}, waiting: null, error: null, serverOffset: Date.parse(m.serverTime) - Date.now() };
        case 'state': return { ...s, session: m.session, you: m.you, ...changed(s, m), groups: m.groups || null, groupBoard: board(s, m.groups), status: m.you.state === 'in' && s.status !== 'waiting' ? 'in' : s.status };
        case 'bo.board': return m.copy ? s : { ...s, groupBoard: { group: m.group, name: m.name, objects: safeObjects(m.objects) } };
        case 'bo.ops': return s.groupBoard?.group === m.group ? { ...s, groupBoard: groupOps(s.groupBoard, safeObjects(m.add), m.remove || []) } : s;
        case 'cap': {
          const l = line(m.line, Date.now()), { [l.id]: _, ...rest } = s.capLive;
          if (!l.final) return { ...s, capLive: l.text ? { ...rest, [l.id]: l } : rest };
          return { ...s, capLive: rest, captions: l.text ? upsert(s.captions, l.fixed ? { ...l, seen: s.captions.find((x) => x.id === l.id)?.seen || 0 } : l) : s.captions.filter((x) => x.id !== l.id) };
        }
        case 'caps': return { ...s, captions: (m.lines || []).map((l) => line(l, 0)), capLive: {} };
        case 'share.state': return { ...s, session: { ...s.session, captions: m.captions } };
        case 'waiting': return { ...s, status: 'waiting', waiting: m, attempt: 0, people: [], peers: [] };
        case 'message': return { ...s, messages: upsert(s.messages, m.message) };
        case 'message.removed': return { ...s, messages: s.messages.filter((x) => x.id !== m.id) };
        case 'poll': return { ...s, polls: upsert(s.polls, m.poll) };
        case 'notice': return { ...s, notice: { text: m.text, at: Date.now() } };
        case 'error': return { ...s, error: { code: m.code, message: m.message, at: Date.now() } };
        case 'denied': return { ...s, status: 'denied' };
        case 'removed': return { ...s, status: 'removed', removedReason: m.reason };
        case 'ended': return { ...s, status: 'ended' };
        case 'share.welcome': return { ...s, status: 'share', session: m.session, captions: (m.captions || []).map((l) => line(l, 0)), attempt: 0, error: null };
        case 'scene': case 'frame': case 'media': case 'ink': case 'pointer': return { ...s, stage: stage(s.stage, m) };
        default: return s;
      }
    }
    case 'final': return { ...s, status: s.status === 'denied' || s.status === 'removed' || s.status === 'ended' ? s.status : a.status };
    case 'failed': return { ...s, status: 'failed', error: { code: a.code, message: a.message, at: Date.now() } };
    case 'groupOps': return s.groupBoard?.group === a.group ? { ...s, groupBoard: groupOps(s.groupBoard, a.add, a.remove) } : s;
    case 'clearError': return { ...s, error: null };
    default: return s;
  }
}

// getTicket: async () => ticket string. Throws an ApiError when entry is refused.
export function useLiveRoom(getTicket, { enabled = true, key = null } = {}) {
  const [state, dispatch] = useReducer(reducer, initial);
  const ws = useRef(null);
  const stopped = useRef(false);
  const attempt = useRef(0);
  const timer = useRef(0);
  const getTicketRef = useRef(getTicket);
  getTicketRef.current = getTicket;
  // Camera and mic signalling is handled outside React state: listeners get those messages as they arrive.
  const listeners = useRef(new Set());

  const connect = useCallback(async () => {
    if (stopped.current) return;
    dispatch({ type: 'connecting', attempt: attempt.current });
    let ticket;
    try { ticket = await getTicketRef.current(); }
    catch (e) {
      // Refusals (ended, removed, not invited) are final; being offline is retried.
      if (e.code === 'offline' || e.status >= 500) return retry();
      return dispatch({ type: 'failed', code: e.code, message: e.message });
    }
    if (stopped.current) return;
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live/ws?brief=1&ticket=${encodeURIComponent(ticket)}`;
    const sock = new WebSocket(url);
    ws.current = sock;
    sock.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.t === 'rtc' || msg.t === 'media.stopped' || (msg.t === 'bo.board' && msg.copy)) { for (const fn of listeners.current) fn(msg); if (msg.t === 'rtc') return; }
      dispatch({ type: 'msg', msg });
    };
    sock.onopen = () => { attempt.current = 0; };
    sock.onclose = (ev) => {
      if (ws.current === sock) ws.current = null;
      if (stopped.current) return;
      if (FINAL[ev.code]) return dispatch({ type: 'final', status: FINAL[ev.code] });
      retry();
    };
  }, []);

  const retry = useCallback(() => {
    if (stopped.current) return;
    const wait = BACKOFF[Math.min(attempt.current, BACKOFF.length - 1)];
    attempt.current += 1;
    dispatch({ type: 'connecting', attempt: attempt.current });
    clearTimeout(timer.current);
    timer.current = setTimeout(connect, wait);
  }, [connect]);

  useEffect(() => {
    if (!enabled) return undefined;
    stopped.current = false;
    connect();
    const online = () => { if (!ws.current) { clearTimeout(timer.current); attempt.current = 0; connect(); } };
    window.addEventListener('online', online);
    return () => {
      stopped.current = true;
      clearTimeout(timer.current);
      window.removeEventListener('online', online);
      ws.current?.close(1000, 'left');
      ws.current = null;
    };
  }, [enabled, key, connect]);

  const send = useCallback((m) => {
    if (ws.current?.readyState === 1) { ws.current.send(JSON.stringify(m)); return true; }
    return false;
  }, []);
  const leave = useCallback(() => { stopped.current = true; ws.current?.close(1000, 'left'); }, []);
  const clearError = useCallback(() => dispatch({ type: 'clearError' }), []);
  // Own edits to the group board show at once and go to the group.
  const sendOps = useCallback((group, add, remove) => { if (send({ t: 'bo.ops', group, add, remove })) dispatch({ type: 'groupOps', group, add, remove }); }, [send]);
  const listen = useCallback((fn) => { listeners.current.add(fn); return () => listeners.current.delete(fn); }, []);

  return { ...state, send, leave, clearError, listen, groupOps: sendOps, isHost: state.you?.role === 'host' || state.you?.role === 'cohost' };
}
