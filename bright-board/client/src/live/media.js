// Camera, microphone and screen for a live room, peer to peer over WebRTC.
//
// The room socket carries signalling only (offers, answers, ICE candidates); media flows directly
// between browsers, or through a TURN relay when the server is configured with one. Every pair
// of admitted people where at least one is sending gets one RTCPeerConnection, negotiated with
// the "perfect negotiation" pattern so either side may start. The server decides who may send
// (and tells everyone who is sending); this side only renders what the server says is on, so a
// camera the host turned off is not shown even if a modified client keeps sending.
//
// Privacy: capture starts only from a person's own click, stops when they turn it off, leave or
// lose access, and a shared screen is previewed before anyone else receives it. The tab running
// Bright Board is excluded from the screen picker where the browser supports it, because that
// tab holds private panels.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';

const KINDS = ['mic', 'cam', 'screen'];
const anyOn = (m) => !!m && (m.mic || m.cam || m.screen);
const BITRATE = { cam: 900_000, camLow: 150_000, screen: 2_500_000, screenLow: 500_000 };

export const mediaSupported = () => typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof RTCPeerConnection === 'function';
export const screenSupported = () => typeof window !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;

// Human messages for capture errors. "denied" is the common case: the person or the browser
// blocked the device; the room keeps working without it.
export function captureProblem(e, kind) {
  const what = kind === 'mic' ? 'microphone' : kind === 'cam' ? 'camera' : 'screen';
  switch (e?.name) {
    case 'NotAllowedError': case 'SecurityError':
      return kind === 'screen' ? 'Screen sharing was cancelled or blocked.' : `Your ${what} is blocked for this site. Allow it in the browser’s site settings, then try again.${kind === 'cam' ? ' You can keep going with your microphone and the board.' : ''}`;
    case 'NotFoundError': case 'OverconstrainedError': return `No ${what} was found. Connect one, then choose it in Devices.`;
    case 'NotReadableError': case 'AbortError': return `Your ${what} is in use by another app or could not start. Close the other app, then try again.`;
    default: return `Your ${what} could not start.`;
  }
}

function reducer(s, a) {
  switch (a.type) {
    case 'set': return { ...s, ...a.patch };
    case 'error': return { ...s, errors: { ...s.errors, [a.kind]: a.message } };
    case 'remote': return { ...s, remoteRev: s.remoteRev + 1 };
    default: return s;
  }
}
const initial = {
  mic: false, cam: false, screen: false, pendingScreen: null, starting: null,
  errors: { mic: null, cam: null, screen: null },
  devices: { audioinput: [], videoinput: [], audiooutput: [] },
  micId: '', camId: '', outId: '', low: false, audioOnly: false,
  perm: { mic: 'unknown', cam: 'unknown' }, notice: null, remoteRev: 0,
};

export function useMedia(room) {
  const [s, dispatch] = useReducer(reducer, initial);
  const set = (patch) => dispatch({ type: 'set', patch });
  const local = useRef(null);
  if (!local.current) local.current = { cam: typeof MediaStream === 'function' ? new MediaStream() : null, screen: typeof MediaStream === 'function' ? new MediaStream() : null, mic: null, camTrack: null, screenTrack: null };
  const peers = useRef(new Map());
  const roomRef = useRef(room);
  roomRef.current = room;
  const sRef = useRef(s);
  sRef.current = s;
  const live = room.status === 'in';
  const myCid = room.you?.cid || null;

  // ---------- local devices ----------
  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const list = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const by = { audioinput: [], videoinput: [], audiooutput: [] };
    list.forEach((d, i) => { if (by[d.kind]) by[d.kind].push({ id: d.deviceId, label: d.label || `${d.kind === 'audioinput' ? 'Microphone' : d.kind === 'videoinput' ? 'Camera' : 'Speaker'} ${by[d.kind].length + 1}`, i }); });
    set({ devices: by });
  }, []);
  useEffect(() => {
    refreshDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);
    // Permission state, where the browser reports it, so the Devices panel can explain a block.
    const watch = [];
    for (const [k, name] of [['mic', 'microphone'], ['cam', 'camera']]) {
      navigator.permissions?.query({ name }).then((p) => {
        const upd = () => dispatch({ type: 'set', patch: { perm: { ...sRef.current.perm, [k]: p.state } } });
        upd(); p.onchange = upd; watch.push(p);
      }, () => {});
    }
    return () => { navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices); watch.forEach((p) => { p.onchange = null; }); };
  }, [refreshDevices]);

  // ---------- signalling ----------
  const send = (m) => roomRef.current.send(m);
  const streamMap = () => ({ ...(local.current.cam ? { [local.current.cam.id]: 'cam' } : {}), ...(local.current.screen ? { [local.current.screen.id]: 'screen' } : {}) });

  // What this side sends to one peer: nothing of a kind that is off, and no video to a peer that asked for audio only.
  const trackFor = (peer, kind) => {
    const L = local.current;
    if (kind === 'mic') return L.mic;
    if (peer.prefs.audioOnly) return null;
    return kind === 'cam' ? L.camTrack : L.screenTrack;
  };
  const applyBitrate = async (peer, kind, sender) => {
    if (kind === 'mic' || !sender.getParameters) return;
    const low = sRef.current.low || peer.prefs.low;
    const p = sender.getParameters();
    if (!p.encodings?.length) p.encodings = [{}];
    const max = BITRATE[low ? `${kind}Low` : kind];
    if (p.encodings[0].maxBitrate === max) return;
    p.encodings[0].maxBitrate = max;
    await sender.setParameters(p).catch(() => {});
  };
  const syncSenders = (peer) => {
    for (const kind of KINDS) {
      const track = trackFor(peer, kind);
      const sender = peer.senders[kind];
      if (sender) {
        if (sender.track !== track) sender.replaceTrack(track).catch(() => {});
        if (track) applyBitrate(peer, kind, sender);
      } else if (track) {
        try {
          peer.senders[kind] = peer.pc.addTrack(track, kind === 'screen' ? local.current.screen : local.current.cam);
          applyBitrate(peer, kind, peer.senders[kind]);
        } catch { /* closed */ }
      }
    }
  };
  const syncAll = () => { for (const p of peers.current.values()) syncSenders(p); };

  const closePeer = (cid) => {
    const p = peers.current.get(cid);
    if (!p) return;
    peers.current.delete(cid);
    try { p.pc.close(); } catch { /* already closed */ }
    dispatch({ type: 'remote' });
  };

  const createPeer = (info) => {
    const r = roomRef.current;
    const pc = new RTCPeerConnection({ iceServers: r.ice || [] });
    const peer = { cid: info.cid, pc, polite: (r.you?.cid || '') > info.cid, makingOffer: false, ignoreOffer: false, senders: {}, kinds: {}, remote: { cam: null, screen: null }, prefs: { low: false, audioOnly: false }, chain: Promise.resolve() };
    peers.current.set(info.cid, peer);
    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        send({ t: 'rtc', to: peer.cid, desc: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }, streams: streamMap() });
      } catch { /* superseded */ } finally { peer.makingOffer = false; }
    };
    pc.onicecandidate = ({ candidate }) => { if (candidate) send({ t: 'rtc', to: peer.cid, cand: candidate.toJSON() }); };
    pc.ontrack = ({ track, streams }) => {
      const stream = streams[0] || new MediaStream([track]);
      const kind = peer.kinds[stream.id] || 'cam';
      peer.remote[kind] = stream;
      track.onunmute = track.onmute = track.onended = () => dispatch({ type: 'remote' });
      dispatch({ type: 'remote' });
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') pc.restartIce?.();
      dispatch({ type: 'remote' });
    };
    const st = sRef.current;
    if (st.low || st.audioOnly) send({ t: 'rtc', to: peer.cid, prefs: { low: st.low, audioOnly: st.audioOnly } });
    syncSenders(peer);
    return peer;
  };

  const onSignal = async (peer, m) => {
    const { pc } = peer;
    if (m.streams) {
      Object.assign(peer.kinds, m.streams);
      // A stream that arrived before its label is re-sorted.
      for (const k of ['cam', 'screen']) {
        const st = peer.remote[k];
        if (st && peer.kinds[st.id] && peer.kinds[st.id] !== k) { peer.remote[peer.kinds[st.id]] = st; peer.remote[k] = null; }
      }
      dispatch({ type: 'remote' });
    }
    if (m.prefs) { peer.prefs = m.prefs; syncSenders(peer); }
    if (m.desc) {
      const collision = m.desc.type === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
      peer.ignoreOffer = !peer.polite && collision;
      if (peer.ignoreOffer) return;
      await pc.setRemoteDescription(m.desc);
      if (m.desc.type === 'offer') {
        await pc.setLocalDescription();
        send({ t: 'rtc', to: peer.cid, desc: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }, streams: streamMap() });
      }
    }
    if (m.cand) {
      try { await pc.addIceCandidate(m.cand); } catch (e) { if (!peer.ignoreOffer) console.warn('[bright-board] ICE candidate', e?.name); }
    }
  };

  // Incoming signalling and "turn this off" orders from the server.
  useEffect(() => room.listen((m) => {
    if (m.t === 'media.stopped') {
      for (const k of m.kinds || []) stopKind(k);
      const names = (m.kinds || []).map((k) => ({ mic: 'microphone', cam: 'camera', screen: 'screen sharing' }[k]));
      const what = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
      if (m.reason === 'host') set({ notice: { text: `${m.by || 'The host'} turned off your ${what}.`, at: Date.now() } });
      return;
    }
    const info = roomRef.current.peers.find((p) => p.cid === m.from);
    if (!info) return;
    const peer = peers.current.get(m.from) || createPeer(info);
    peer.chain = peer.chain.then(() => onSignal(peer, m)).catch((e) => console.warn('[bright-board] signalling', e?.name, e?.message));
  }), [room.listen]);

  // Connections follow the server's list: one per peer while either side sends anything.
  const iSend = anyOn(room.you?.media);
  const peersKey = (room.peers || []).map((p) => `${p.cid}:${anyOn(p.media) ? 1 : 0}`).join(',');
  useEffect(() => {
    if (!live || !myCid || !mediaSupported()) { for (const cid of [...peers.current.keys()]) closePeer(cid); return; }
    const want = new Set((room.peers || []).filter((p) => iSend || anyOn(p.media)).map((p) => p.cid));
    for (const cid of [...peers.current.keys()]) if (!want.has(cid)) closePeer(cid);
    for (const p of room.peers || []) if (want.has(p.cid) && !peers.current.has(p.cid)) createPeer(p);
  }, [live, myCid, iSend, peersKey]);

  // After a reconnect the server starts from "off": tell it what this device is still sending.
  useEffect(() => {
    if (!live || !myCid) return;
    const st = sRef.current;
    if (st.mic || st.cam || st.screen) send({ t: 'media.state', mic: st.mic, cam: st.cam, screen: st.screen });
  }, [live, myCid]);

  // ---------- capture ----------
  const announce = (patch) => {
    const st = { ...sRef.current, ...patch };
    set(patch);
    send({ t: 'media.state', mic: st.mic, cam: st.cam, screen: st.screen });
  };
  const camConstraints = (low, id) => ({ ...(id ? { deviceId: { exact: id } } : {}), width: { ideal: low ? 320 : 1280 }, height: { ideal: low ? 180 : 720 }, frameRate: { ideal: low ? 12 : 24 } });
  const micConstraints = (id) => ({ ...(id ? { deviceId: { exact: id } } : {}), echoCancellation: true, noiseSuppression: true, autoGainControl: true });

  function putTrack(kind, track) {
    const L = local.current;
    const key = kind === 'mic' ? 'mic' : kind === 'cam' ? 'camTrack' : 'screenTrack';
    const container = kind === 'screen' ? L.screen : L.cam;
    if (L[key]) { L[key].stop(); container?.removeTrack(L[key]); }
    L[key] = track;
    if (track) container?.addTrack(track);
  }
  function stopKind(kind) {
    putTrack(kind, null);
    syncAll();
    set({ [kind]: false, ...(kind === 'screen' ? { pendingScreen: null } : {}) });
  }

  const acquire = async (kind, deviceId) => {
    const st = sRef.current;
    const stream = await navigator.mediaDevices.getUserMedia(kind === 'mic' ? { audio: micConstraints(deviceId ?? st.micId) } : { video: camConstraints(st.low, deviceId ?? st.camId) });
    refreshDevices();
    return stream.getTracks()[0];
  };

  const setMic = useCallback(async (on) => {
    if (!on) { stopKind('mic'); announce({ mic: false }); return; }
    set({ starting: 'mic' });
    try {
      const track = await acquire('mic');
      putTrack('mic', track);
      dispatch({ type: 'error', kind: 'mic', message: null });
      syncAll();
      announce({ mic: true, starting: null });
    } catch (e) { dispatch({ type: 'error', kind: 'mic', message: captureProblem(e, 'mic') }); set({ starting: null }); }
  }, []);

  const setCam = useCallback(async (on) => {
    if (!on) { stopKind('cam'); announce({ cam: false }); return; }
    set({ starting: 'cam' });
    try {
      const track = await acquire('cam');
      track.onended = () => { stopKind('cam'); announce({ cam: false }); };
      putTrack('cam', track);
      dispatch({ type: 'error', kind: 'cam', message: null });
      syncAll();
      announce({ cam: true, starting: null });
    } catch (e) { dispatch({ type: 'error', kind: 'cam', message: captureProblem(e, 'cam') }); set({ starting: null }); }
  }, []);

  // Screen: pick in the browser's own picker, preview here, and only then send.
  const pickScreen = useCallback(async () => {
    set({ starting: 'screen' });
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: sRef.current.low ? 5 : 15 } }, audio: false,
        selfBrowserSurface: 'exclude', surfaceSwitching: 'include', systemAudio: 'exclude', preferCurrentTab: false,
      });
      const track = stream.getVideoTracks()[0];
      track.contentHint = 'detail';
      track.onended = () => {
        if (local.current.screenTrack === track) { stopKind('screen'); announce({ screen: false }); }
        else if (sRef.current.pendingScreen === stream) set({ pendingScreen: null });
      };
      dispatch({ type: 'error', kind: 'screen', message: null });
      set({ pendingScreen: stream, starting: null });
    } catch (e) { dispatch({ type: 'error', kind: 'screen', message: e?.name === 'NotAllowedError' ? null : captureProblem(e, 'screen') }); set({ starting: null }); }
  }, []);
  const confirmScreen = useCallback(() => {
    const stream = sRef.current.pendingScreen;
    const track = stream?.getVideoTracks()[0];
    if (!track || track.readyState !== 'live') { set({ pendingScreen: null }); return; }
    putTrack('screen', track);
    syncAll();
    announce({ screen: true, pendingScreen: null });
  }, []);
  const cancelScreen = useCallback(() => { sRef.current.pendingScreen?.getTracks().forEach((t) => t.stop()); set({ pendingScreen: null }); }, []);
  const stopScreen = useCallback(() => { stopKind('screen'); announce({ screen: false }); }, []);

  const chooseMic = useCallback(async (id) => {
    set({ micId: id });
    if (!sRef.current.mic) return;
    try { putTrack('mic', await acquire('mic', id)); syncAll(); } catch (e) { dispatch({ type: 'error', kind: 'mic', message: captureProblem(e, 'mic') }); }
  }, []);
  const chooseCam = useCallback(async (id) => {
    set({ camId: id });
    if (!sRef.current.cam) return;
    try { putTrack('cam', await acquire('cam', id)); syncAll(); dispatch({ type: 'remote' }); } catch (e) { dispatch({ type: 'error', kind: 'cam', message: captureProblem(e, 'cam') }); }
  }, []);
  const chooseOutput = useCallback((id) => set({ outId: id }), []);

  // Low bandwidth: smaller camera, slower screen, and peers asked to send less to this device.
  const setLow = useCallback(async (low) => {
    set({ low });
    const t = local.current.camTrack;
    if (t) await t.applyConstraints(camConstraints(low, sRef.current.camId)).catch(() => {});
    for (const p of peers.current.values()) send({ t: 'rtc', to: p.cid, prefs: { low, audioOnly: sRef.current.audioOnly } });
    setTimeout(syncAll, 0);
  }, []);
  // Audio only: peers stop sending video to this device; voices and the board continue.
  const setAudioOnly = useCallback((audioOnly) => {
    set({ audioOnly });
    for (const p of peers.current.values()) send({ t: 'rtc', to: p.cid, prefs: { low: sRef.current.low, audioOnly } });
  }, []);

  const testSound = useCallback(async () => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const out = sRef.current.outId;
    if (out && ctx.setSinkId) await ctx.setSinkId(out).catch(() => {});
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(660, ctx.currentTime);
    o.frequency.setValueAtTime(880, ctx.currentTime + 0.25);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.65);
    o.onended = () => ctx.close();
  }, []);

  // Leaving the room, being removed or closing the board stops every device.
  useEffect(() => {
    if (live) return undefined;
    for (const k of KINDS) if (sRef.current[k]) stopKind(k);
    sRef.current.pendingScreen?.getTracks().forEach((t) => t.stop());
    return undefined;
  }, [live]);
  useEffect(() => () => {
    for (const k of ['mic', 'camTrack', 'screenTrack']) local.current[k]?.stop();
    sRef.current.pendingScreen?.getTracks().forEach((t) => t.stop());
    for (const cid of [...peers.current.keys()]) { try { peers.current.get(cid).pc.close(); } catch { /* closed */ } }
    peers.current.clear();
  }, []);

  // ---------- what to show ----------
  // Remote media is shown only when the server says that person has it on.
  const remote = useMemo(() => (room.peers || []).map((p) => {
    const peer = peers.current.get(p.cid);
    const cam = peer?.remote.cam || null;
    return {
      cid: p.cid, subject: p.subject, name: p.name, role: p.role, media: p.media,
      cam: p.media.cam && !s.audioOnly && cam?.getVideoTracks().some((t) => t.readyState === 'live') ? cam : null,
      audio: p.media.mic && cam?.getAudioTracks().length ? cam : null,
      screen: p.media.screen && !s.audioOnly && peer?.remote.screen ? peer.remote.screen : null,
      connection: peer ? peer.pc.iceConnectionState : 'none',
    };
  }), [room.peers, s.remoteRev, s.audioOnly]);

  return {
    ...s, remote, localCam: s.cam ? local.current.cam : null, localScreen: s.screen ? local.current.screen : null, micTrack: s.mic ? local.current.mic : null,
    may: room.you?.may || { mic: false, cam: false, screen: false }, supported: mediaSupported(), screenSupported: screenSupported(),
    relay: (room.ice || []).length > 0,
    setMic, setCam, pickScreen, confirmScreen, cancelScreen, stopScreen, chooseMic, chooseCam, chooseOutput, setLow, setAudioOnly, testSound,
    clearNotice: () => set({ notice: null }),
  };
}

// Microphone level, 0–1, sampled about twelve times a second.
export function useLevel(track) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!track) { setLevel(0); return undefined; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return undefined;
    const ctx = new Ctx();
    const src = ctx.createMediaStreamSource(new MediaStream([track]));
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const buf = new Float32Array(an.fftSize);
    let raf = 0; let last = 0;
    const tick = (t) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 80) return;
      last = t;
      an.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); src.disconnect(); ctx.close(); };
  }, [track]);
  return level;
}
