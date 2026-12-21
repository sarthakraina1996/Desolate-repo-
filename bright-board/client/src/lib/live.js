// Live-room connection. A ticket comes from an authorised REST call; the socket carries chat,
// people, hands and polls. Unexpected drops reconnect with a fresh ticket and back-off; the
// server keeps the attendance record, so a reconnect is a new interval, not a new person.
import { useCallback, useEffect, useReducer, useRef } from 'react';

const FINAL = { 4000: 'ended', 4001: 'denied', 4002: 'removed', 4003: 'removed' };
const BACKOFF = [1000, 2000, 4000, 8000, 15000];

const initial = { status: 'connecting', session: null, you: null, people: [], messages: [], polls: [], notice: null, error: null, waiting: null, serverOffset: 0, attempt: 0 };

function upsert(list, item) {
  const i = list.findIndex((x) => x.id === item.id);
  if (i < 0) return [...list, item];
  const next = list.slice();
  next[i] = item;
  return next;
}

function reducer(s, a) {
  switch (a.type) {
    case 'connecting': return { ...s, status: s.status === 'in' || s.status === 'reconnecting' ? 'reconnecting' : 'connecting', attempt: a.attempt };
    case 'msg': {
      const m = a.msg;
      switch (m.t) {
        case 'welcome': return { ...s, status: 'in', attempt: 0, session: m.session, you: m.you, people: m.people, messages: m.messages, polls: m.polls, waiting: null, error: null, serverOffset: Date.parse(m.serverTime) - Date.now() };
        case 'state': return { ...s, session: m.session, you: m.you, people: m.people, status: m.you.state === 'in' && s.status !== 'waiting' ? 'in' : s.status };
        case 'waiting': return { ...s, status: 'waiting', waiting: m, attempt: 0 };
        case 'message': return { ...s, messages: upsert(s.messages, m.message) };
        case 'message.removed': return { ...s, messages: s.messages.filter((x) => x.id !== m.id) };
        case 'poll': return { ...s, polls: upsert(s.polls, m.poll) };
        case 'notice': return { ...s, notice: { text: m.text, at: Date.now() } };
        case 'error': return { ...s, error: { code: m.code, message: m.message, at: Date.now() } };
        case 'denied': return { ...s, status: 'denied' };
        case 'removed': return { ...s, status: 'removed', removedReason: m.reason };
        case 'ended': return { ...s, status: 'ended' };
        default: return s;
      }
    }
    case 'final': return { ...s, status: s.status === 'denied' || s.status === 'removed' || s.status === 'ended' ? s.status : a.status };
    case 'failed': return { ...s, status: 'failed', error: { code: a.code, message: a.message, at: Date.now() } };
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
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live/ws?ticket=${encodeURIComponent(ticket)}`;
    const sock = new WebSocket(url);
    ws.current = sock;
    sock.onmessage = (ev) => { try { dispatch({ type: 'msg', msg: JSON.parse(ev.data) }); } catch { /* ignore malformed */ } };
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

  return { ...state, send, leave, clearError, isHost: state.you?.role === 'host' || state.you?.role === 'cohost' };
}
