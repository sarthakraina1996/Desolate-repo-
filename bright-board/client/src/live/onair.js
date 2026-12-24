// The board outside a class: the teacher's own microphone, camera and screen, and sending the
// picture out as a stream or into a window. A student's camera or voice is never part of it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { post } from '../lib/api.js';
import { app } from '../lib/native.js';
import { captureProblem } from './media.js';
import { createMixer } from './recorder.js';

export const streamingSupported = () => typeof MediaRecorder === 'function' && typeof WebSocket === 'function' && !!HTMLCanvasElement.prototype.captureStream;
export const wholeBoardSupported = () => !app && !!navigator.mediaDevices?.getDisplayMedia;
export const windowSupported = () => !app && !!HTMLCanvasElement.prototype.captureStream;

// The teacher's own devices, for as long as something is being recorded or shown.
export function useOwnMedia(toast) {
  const [on, setOn] = useState({ mic: null, cam: null, screen: null });
  const now = useRef(on); now.current = on;
  const put = (k, stream) => { now.current = { ...now.current, [k]: stream }; setOn(now.current); };
  const stop = useCallback((k) => { now.current[k]?.getTracks().forEach((t) => t.stop()); if (now.current[k]) put(k, null); }, []);
  const stopAll = useCallback(() => { for (const k of ['mic', 'cam', 'screen']) stop(k); }, [stop]);
  const start = useCallback(async (k) => {
    if (now.current[k]) return true;
    try {
      const md = navigator.mediaDevices;
      if (!md) throw Object.assign(new Error('no devices'), { name: 'NotSupportedError' });
      const stream = k === 'mic' ? await md.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
        : k === 'cam' ? await md.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 } } })
          // This tab alone is offered first, so that messages from other programs stay out.
          : await md.getDisplayMedia({ video: { displaySurface: 'browser', frameRate: 15 }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include' });
      stream.getTracks()[0].addEventListener('ended', () => { if (now.current[k] === stream) { put(k, null); if (k === 'screen') toast('The board is no longer being shared.'); } });
      put(k, stream);
      return true;
    } catch (e) { toast(captureProblem(e, k)); return false; }
  }, [toast]);
  useEffect(() => stopAll, [stopAll]);
  return { ...on, start, stop, stopAll };
}

// Sends the picture to this organisation's server, which passes it on. onState({ state, message, slow }).
export function createStreamer({ placeId, source, audio, onState }) {
  const mixer = createMixer({ source, audio });
  let stream = null, ws = null, mr = null, over = false, tries = 0, ever = false, timer = 0;
  const end = (state, message) => {
    if (over) return; over = true; clearTimeout(timer);
    try { if (mr?.state !== 'inactive') mr?.stop(); } catch { /* it had stopped */ }
    ws?.close(); mixer.stop();
    onState({ state, message });
  };
  const again = (message) => {
    if (over) return;
    if (tries >= 6) { end('failed', message); return; }
    onState({ state: 'reconnecting', message });
    timer = setTimeout(open, Math.min(12_000, 1000 * 2 ** tries)); tries += 1;
  };
  async function open() {
    let ticket;
    try { ({ ticket } = await post('/api/streams/start', { placeId })); }
    catch (e) { if (ever && (!e.status || e.status >= 500 || e.code === 'already')) again('The line to your server dropped.'); else end('failed', e.message); return; }
    if (over) return;
    const sock = new WebSocket(`${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/api/streams/ws?ticket=${encodeURIComponent(ticket)}`);
    ws = sock;
    sock.onopen = () => {
      if (over) { sock.close(); return; }
      const mimeType = ['video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported?.(m));
      const rec = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 3_000_000, audioBitsPerSecond: 128_000 });
      mr = rec;
      rec.ondataavailable = (e) => {
        if (!e.data.size || sock.readyState !== 1 || over) return;
        if (sock.bufferedAmount > 20e6) { end('failed', 'The connection to your server is too slow to stream.'); return; }
        sock.send(e.data);
      };
      rec.start(250);
    };
    sock.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.state === 'ended' || m.state === 'failed') { end(m.state, m.message); return; }
      if (m.state === 'live') { ever = true; tries = 0; }
      onState(m);
    };
    sock.onclose = () => {
      if (over || ws !== sock) return;
      try { if (mr?.state !== 'inactive') mr?.stop(); } catch { /* it had stopped */ }
      if (ever) again('The line to your server dropped.'); else end('failed', 'The stream could not start. Check the connection to your server.');
    };
  }
  onState({ state: 'connecting' });
  stream = mixer.start();
  open();
  return { stop: () => { if (ws?.readyState === 1) ws.send('stop'); end('ended'); } };
}

// A window with nothing but the picture in it, to pick in Discord, Zoom, Meet or Teams.
export function createWindow({ title, source, audio, onClose }) {
  const w = window.open('', 'bb-shown', 'popup,width=1280,height=760');
  if (!w) throw new Error('The window was blocked. Allow pop-ups for Bright Board, then try again.');
  const mixer = createMixer({ source, audio });
  const d = w.document, v = d.createElement('video');
  d.title = `${title} · Bright Board audience view`; d.documentElement.lang = 'en';
  Object.assign(d.documentElement.style, { height: '100%' });
  Object.assign(d.body.style, { margin: '0', height: '100%', background: '#fff' });
  Object.assign(v.style, { width: '100%', height: '100%', objectFit: 'contain', display: 'block' });
  // Quiet on purpose: the call hears the teacher through its own microphone, not twice.
  Object.assign(v, { muted: true, autoplay: true, playsInline: true, srcObject: mixer.start() });
  v.setAttribute('aria-label', 'The board'); d.body.replaceChildren(v); v.play().catch(() => {});
  let over = false;
  const stop = () => { if (over) return; over = true; clearInterval(t); mixer.stop(); if (!w.closed) w.close(); onClose(); };
  const t = setInterval(() => { if (w.closed) stop(); }, 700);
  window.addEventListener('pagehide', stop, { once: true });
  return { stop, focus: () => w.focus() };
}

// What the board is doing outside a class: streaming, or shown in a window. The source and sound
// are read afresh for every frame, so turning a camera on or changing page shows at once.
export function useOnAir({ source, audio, title, toast }) {
  const [out, setOut] = useState(null);
  const job = useRef(null);
  const src = useRef({}); src.current = { source, audio, title };
  const parts = { source: () => src.current.source(), audio: () => src.current.audio() };
  const stream = useCallback((place) => {
    if (job.current) return;
    setOut({ kind: 'stream', name: place.name, state: 'connecting', since: null });
    job.current = createStreamer({ ...parts, placeId: place.id, onState: (m) => {
      if (m.state === 'ended' || m.state === 'failed') { job.current = null; setOut(null); toast(m.message || `The stream to ${place.name} has ended.`, undefined, m.state === 'failed' ? 10_000 : undefined); return; }
      setOut((o) => o && { ...o, state: m.state, slow: !!m.slow, message: m.message, since: o.since || (m.state === 'live' ? Date.now() : null) });
    } });
  }, [toast]); // eslint-disable-line react-hooks/exhaustive-deps
  const show = useCallback(() => {
    if (job.current) { job.current.focus?.(); return; }
    job.current = createWindow({ ...parts, title: src.current.title, onClose: () => { job.current = null; setOut(null); } });
    setOut({ kind: 'window', name: 'In a window', state: 'live', since: Date.now() });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const stop = useCallback(() => job.current?.stop(), []);
  useEffect(() => stop, [stop]);
  useEffect(() => {
    if (out?.kind !== 'stream') return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [out?.kind]);
  return { out, stream, show, stop, focus: () => job.current?.focus?.() };
}
