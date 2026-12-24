// Going live, in one place: to the class in Bright Board, to YouTube, into a Discord, Zoom, Meet or
// Teams call, or to another place that takes a stream. And recording the board without a class.
// Nothing goes out until the last button is pressed, and what goes out is said beside it.
import { useEffect, useState } from 'react';
import { api, get, post, put } from '../lib/api.js';
import { app } from '../lib/native.js';
import { Icon } from '../ui/icons.jsx';
import { Pic } from '../ui/pics.jsx';
import { Dialog, Field, ErrorText, useAction, useToast } from '../ui/common.jsx';
import { ALONE } from '../edition.js';
import { GUIDES } from './guides.js';
import { fmtDuration } from './Recording.jsx';
import { streamingSupported, wholeBoardSupported, windowSupported } from './onair.js';

const PLACES = [
  ['class', 'live', 'Your class', 'Students join in Bright Board, with chat, quiz and roll call', 'sky'],
  ['youtube', 'play', 'YouTube', 'A live video. You choose there who can watch', 'coral'],
  ['call', 'screen', 'Discord, Zoom, Meet or Teams', 'Show the board in a call you are in', 'lilac'],
  ['other', 'web', 'Another place', 'Facebook, Twitch or a server that gives you an address and a key', 'mint'],
];
const NEEDS = { class: 1, youtube: 1, other: 1 };

export function PlacesGrid({ onPick, busy, liveNow }) {
  return (
    <div className="go-places">
      {PLACES.map(([k, pic, name, text, tint]) => {
        const off = ALONE && NEEDS[k];
        return <button key={k} type="button" className="go-place" disabled={busy || off} onClick={() => onPick(k)}>
          <span className={`tinted ${tint}`}><Pic name={pic} size={40} /></span>
          <span><b>{name}</b><span>{off ? 'Needs your school’s Bright Board server' : k === 'class' && liveNow ? 'You are live now' : text}</span></span>
        </button>;
      })}
    </div>
  );
}

// What is shown and heard. The same three choices for a stream, a window and a recording.
function Showing({ v, set, hasPage, sound = true, live }) {
  const whole = wholeBoardSupported();
  if (live) return <p className="small muted">It shows the page your class sees, with your own microphone and camera when they are on. Students are never shown or heard.</p>;
  return (
    <section className="showing">
      <h3 className="as-h">What is shown</h3>
      <div className="seg as-seg" role="group" aria-label="What is shown">
        <button type="button" aria-pressed={!v.whole} disabled={!hasPage} onClick={() => set({ ...v, whole: false })}>The whiteboard page</button>
        <button type="button" aria-pressed={v.whole} disabled={!whole} onClick={() => set({ ...v, whole: true })}>Everything on the board</button>
      </div>
      <p className="small muted">{v.whole ? 'Experiments, files and tools are shown too. Your browser asks which tab: choose this one.' : 'Only the page and your pointer. Tools and other windows stay out.'}</p>
      <div className="showing-on">
        {sound && <label className="check"><input type="checkbox" checked={v.mic} onChange={(e) => set({ ...v, mic: e.target.checked })} /><span>My voice</span></label>}
        <label className="check"><input type="checkbox" checked={v.cam} onChange={(e) => set({ ...v, cam: e.target.checked })} /><span>My camera, small in a corner</span></label>
      </div>
    </section>
  );
}
// Turns on what was chosen, the tab first because the browser wants a fresh press for it.
export async function takeUp(own, v) {
  if (v.whole && !(await own.start('screen'))) return 'Nothing was chosen to show. Try again, or show the whiteboard page.';
  if (v.mic && !(await own.start('mic'))) { own.stopAll(); return 'The microphone did not start. Allow it, or turn “My voice” off.'; }
  if (v.cam && !(await own.start('cam'))) { own.stopAll(); return 'The camera did not start. Allow it, or turn “My camera” off.'; }
  return '';
}

export default function GoLive({ me, kind: first, own, air, liveNow, hasPage, offline, onClass, onAudience, onClose }) {
  const [kind, setKind] = useState(first || null);
  const [v, set] = useState({ whole: !hasPage, mic: true, cam: false });
  const { busy, error, setError, run } = useAction();
  const pick = (k) => { setError(''); if (k === 'class') onClass(); else setKind(k); };
  useEffect(() => { if (first === 'class') onClass(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const back = first ? null : <button className="btn" onClick={() => setKind(null)}>Back</button>;
  const start = (go, sound = true) => run(async () => {
    if (!liveNow) { const bad = await takeUp(own, { ...v, mic: sound && v.mic }); if (bad) throw new Error(bad); }
    try { go(); } catch (e) { own.stopAll(); throw e; }
    onClose();
  });
  if (!kind || kind === 'class') return (
    <Dialog title="Go live" wide onClose={onClose}><PlacesGrid onPick={pick} liveNow={liveNow} busy={busy} />{offline && <p className="small muted">You are offline. Going live needs the internet.</p>}</Dialog>
  );
  if (air.out) return <Dialog title="Go live" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Close</button><button className="btn danger" onClick={() => { air.stop(); }}>Stop it</button></>}><p className="muted">The board is already {air.out.kind === 'stream' ? `streaming to ${air.out.name}` : 'shown in a window'}. Stop that first.</p></Dialog>;
  if (kind === 'call') return (
    <Dialog title="Show the board in a call" wide onClose={onClose} footer={<>{back}<button className="btn primary" disabled={busy || !windowSupported()} onClick={() => (liveNow ? onAudience() : start(() => air.show(), false))}><Icon name="external" />Open the window</button></>}>
      <Call v={v} set={set} hasPage={hasPage} live={liveNow} /><ErrorText>{error}</ErrorText>
    </Dialog>
  );
  return <StreamSetup key={kind} me={me} kind={kind} back={back} busy={busy} error={error} offline={offline} onClose={onClose}
    showing={<Showing v={v} set={set} hasPage={hasPage} live={liveNow} />} onStart={(place) => start(() => air.stream(place))} />;
}

function Call({ v, set, hasPage, live }) {
  const [which, setWhich] = useState('discord');
  if (!windowSupported()) return <p className="notice"><Icon name="screen" /><span>{app ? 'On this panel, open the Discord, Zoom, Meet or Teams app and share the screen from there. Bright Board cannot open a second window here.' : 'This browser cannot show the board in a window of its own. Share the screen from the call instead.'}</span></p>;
  return (
    <div className="stack">
      <div className="seg as-seg" role="group" aria-label="The call">{Object.entries(GUIDES).map(([k, [name]]) => <button key={k} type="button" aria-pressed={which === k} onClick={() => setWhich(k)}>{name}</button>)}</div>
      <ol className="guide-steps" aria-label={`${GUIDES[which][0]} steps`}>{GUIDES[which][1].map((t, i) => <li key={i}>{t}</li>)}</ol>
      <Showing v={v} set={set} hasPage={hasPage} live={live} sound={false} />
      <p className="small muted">The window has no sound of its own: people hear you through the call. Bright Board is not connected to these apps; you choose the window there yourself.</p>
    </div>
  );
}

const HELP = {
  youtube: ['Where is my key?', [
    'Open YouTube Studio on this computer or your phone, and press Create, then Go live.',
    'The first time, YouTube asks you to confirm your phone number and can take up to 24 hours to allow it.',
    'Choose Stream. Set who can watch to Unlisted, so that only people with the link find it.',
    'Copy the stream key and paste it here. Give your students the video’s own link from YouTube.',
  ]],
  other: ['Where are they?', [
    'The place you stream to shows a server address, starting with rtmps:// or rtmp://, and a stream key.',
    'Facebook: Live Producer, Streaming software. Twitch: Settings, Stream, and its list of ingest servers.',
    'Prefer an address that starts with rtmps://. The other kind is not encrypted on its way.',
  ]],
};
function StreamSetup({ me, kind, back, busy: starting, error: startError, offline, showing, onStart, onClose }) {
  const [s, setS] = useState(null);
  const [on, setOn] = useState(null); // the place chosen
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: '', address: '', key: '' });
  const [ok, setOk] = useState(false);
  const { busy, error, run } = useAction();
  const toast = useToast();
  const load = () => get('/api/streams').then((r) => { setS(r); const l = r.places.filter((p) => p.kind === kind); setOn((o) => o || l[0]?.id || null); setAdding(!l.length); return r; });
  useEffect(() => { run(load); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const places = s?.places.filter((p) => p.kind === kind) || [];
  const place = places.find((p) => p.id === on);
  const name = kind === 'youtube' ? 'YouTube' : 'Another place';
  const save = () => run(async () => {
    const r = await post('/api/streams/places', { kind, name: f.name, key: f.key, ...(f.address.trim() ? { address: f.address.trim() } : {}) });
    setF({ name: '', address: '', key: '' }); setOn(r.place.id); await load(); setAdding(false); toast('Saved. The key is locked away on your server.');
  });
  const admin = me.user.role === 'admin';
  const blocked = !s ? null
    : !streamingSupported() ? <p className="notice warn"><Icon name="warning" /><span>This browser cannot stream. Use Chrome or Edge.</span></p>
    : !s.allowed ? <div className="notice"><Icon name="lock" /><div><b>Streaming is off for your organisation</b><p className="small">A stream leaves Bright Board and can be public, so an administrator decides.{admin ? '' : ' Ask one to turn it on under Admin, Organisation.'}</p>
      {admin && <button className="btn" style={{ marginTop: '0.75rem' }} disabled={busy} onClick={() => run(async () => { await put('/api/admin/settings', { streaming: true }); await load(); })}>Allow teachers to stream</button>}</div></div>
    : !s.ready ? <p className="notice warn"><Icon name="warning" /><span>Your Bright Board server needs one more program, FFmpeg, before it can stream. The setup guide says how to add it.</span></p> : null;
  const form = adding && !blocked && s && (
    <form className="stack stream-form" id="stream-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
      {kind === 'other' && <Field label="Server address"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="rtmps://…" autoComplete="off" spellCheck={false} required /></Field>}
      <Field label="Stream key" hint="Kept locked on your server. It is never shown again, not even to you."><input className="input" type="password" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} autoComplete="off" spellCheck={false} required /></Field>
      {(kind === 'other' || places.length > 0) && <Field label="Name"><input className="input" value={f.name} maxLength={60} placeholder={kind === 'other' ? 'School page' : 'Physics channel'} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>}
      <details className="more-rules"><summary>{HELP[kind][0]}</summary><ol className="guide-steps">{HELP[kind][1].map((t, i) => <li key={i}>{t}</li>)}</ol></details>
      {kind === 'youtube' && <details className="more-rules"><summary>The stream does not start?</summary><div className="rules-in"><Field label="Stream URL" hint="Compare it with the one YouTube Studio shows under Stream URL, and paste that one if it differs."><input className="input" value={f.address} placeholder={s.youtube} onChange={(e) => setF({ ...f, address: e.target.value })} autoComplete="off" spellCheck={false} /></Field></div></details>}
    </form>
  );
  return (
    <Dialog title={kind === 'youtube' ? 'Go live on YouTube' : 'Stream to another place'} wide onClose={onClose} footer={<>{back}
      {form ? <>{places.length > 0 && <button className="btn" onClick={() => setAdding(false)}>Cancel</button>}<button className="btn primary" form="stream-form" disabled={busy}>Save the key</button></>
        : <button className="btn primary" disabled={!!blocked || !place || !ok || busy || starting || offline} onClick={() => onStart(place)} data-testid="stream-start"><Icon name="studio" />{place ? `Go live on ${place.name}` : 'Go live'}</button>}
    </>}>
      <div className="stack">
        {!s && !error && <p className="muted">Loading…</p>}
        {blocked}
        {form}
        {s && !blocked && !adding && <>
          <section aria-label={name} className="place-list">
            {places.map((p) => <div key={p.id} className="listrow"><label className="check grow"><input type="radio" name="place" checked={on === p.id} onChange={() => setOn(p.id)} /><span>{p.name}{kind === 'other' && <span className="hint">{p.address}{p.secure ? '' : ' · not encrypted'}</span>}</span></label>
              <button className="btn ghost icon-only" aria-label={`Remove ${p.name}`} onClick={() => run(async () => { await api(`/api/streams/places/${p.id}`, { method: 'DELETE' }); setOn(null); await load(); })}><Icon name="trash" size={20} /></button></div>)}
            <button className="linkbtn" onClick={() => setAdding(true)}>{kind === 'youtube' ? 'Add another channel or a new key' : 'Add another place'}</button>
          </section>
          {showing}
          <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} data-testid="stream-consent" /><span>I have checked there who can watch<span className="hint">A public stream can be seen by anyone, and copied. People in the room who may be heard have been told.</span></span></label>
        </>}
        <ErrorText>{error || startError}</ErrorText>
      </div>
    </Dialog>
  );
}

// Recording the board on its own: no class, no session.
export function RecordSetup({ own, recording, hasPage, onClose }) {
  const [v, set] = useState({ whole: !hasPage, mic: true, cam: false });
  const { busy, error, run } = useAction();
  return (
    <Dialog title="Record this board" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={busy || !recording.supported || (v.whole && !wholeBoardSupported())} data-testid="solo-record" onClick={() => run(async () => {
        const bad = await takeUp(own, v); if (bad) throw new Error(bad);
        try { await recording.start(); } catch (e) { own.stopAll(); throw e; }
        onClose();
      })}><Icon name="record" />Start recording</button></>}>
      <div className="stack">
        <Showing v={v} set={set} hasPage={hasPage} />
        <p className="small muted">It stays on this device until you have watched it and chosen what to do with it. If others in the room may be heard, tell them first.</p>
        {!recording.supported && <p className="notice warn"><Icon name="warning" /><span>This browser cannot record. Use Chrome or Edge.</span></p>}
        <ErrorText>{error}</ErrorText>
      </div>
    </Dialog>
  );
}

// While something is recorded or sent out: what, how long, and how to stop it. Always in sight.
export function OnAirBar({ air, recording, solo, own, live }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const o = air.out, r = solo ? recording.rec : null;
  if (!o && !r) return null;
  const says = o && (o.state === 'connecting' ? `${o.name}: connecting` : o.state === 'reconnecting' ? `${o.name}: reconnecting` : o.kind === 'window' ? o.name : `${o.name} ${fmtDuration(Date.now() - o.since)}`);
  const flip = (k, icon, off, label) => <button className={`btn icon-only${own[k] ? ' on' : ''}`} aria-pressed={!!own[k]} aria-label={label} title={`${label} is ${own[k] ? 'on' : 'off'}`} onClick={() => (own[k] ? own.stop(k) : own.start(k))}><Icon name={own[k] ? icon : off} /></button>;
  return (
    <div className="on-air" role="group" aria-label="On air">
      {o && <><span className={`rec-pill${o.state === 'live' ? '' : ' paused'}`} role="status" data-testid="air-pill" title={o.message || undefined}><span className="dot" />{says}{o.slow ? ' · slow' : ''}</span>
        {o.kind === 'window' && <button className="btn icon-only" aria-label="Bring the window to the front" title="Bring the window to the front" onClick={air.focus}><Icon name="external" /></button>}
        <button className="btn end-live" onClick={air.stop} data-testid="air-stop">{o.kind === 'window' ? 'Close' : 'Stop stream'}</button></>}
      {r && <><span className={`rec-pill${r.state === 'paused' ? ' paused' : ''}`} role="status" data-testid="rec-indicator"><span className="dot" />{r.state === 'paused' ? 'Paused' : 'Rec'} {fmtDuration(r.durationMs)}</span>
        {r.state === 'paused' ? <button className="btn icon-only" onClick={recording.resume} aria-label="Resume recording" title="Resume recording"><Icon name="record" /></button> : <button className="btn icon-only" onClick={recording.pause} aria-label="Pause recording" title="Pause recording"><Icon name="pause" /></button>}
        <button className="btn icon-only" onClick={recording.stop} aria-label="Stop recording" title="Stop recording" data-testid="rec-stop"><Icon name="stop" /></button></>}
      {!live && <>{!(o?.kind === 'window' && !r) && flip('mic', 'mic', 'micOff', 'My voice')}{flip('cam', 'camera', 'cameraOff', 'My camera')}</>}
    </div>
  );
}
