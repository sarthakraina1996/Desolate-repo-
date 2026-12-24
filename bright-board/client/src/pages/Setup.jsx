import { useEffect, useMemo, useRef, useState } from 'react';
import { put } from '../lib/api.js';
import { keepsInCloud } from '../lib/sync.js';
import { displaySnapshot } from '../lib/device.js';
import { DESTINATION, listDrives } from '../lib/drives.js';
import { loadDisplayProfile, saveDisplayProfile, DEVICE_TYPES, SCALES, applyScale } from '../lib/display.js';
import { Icon, BRTile } from '../ui/icons.jsx';
import AppShell from '../ui/Shell.jsx';
import { PageHead, TopBar, Steps, Field, ErrorText, useAction, useRouter, Dialog } from '../ui/common.jsx';
import { DIAGONALS, LAYOUTS, plan, describeLayout } from '@shared/layout.js';
import { toProportional, clampToBounds, isDrag } from '@shared/launcher.js';

const LANGUAGES = [
  { value: 'en-IN', label: 'English (India)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'hi-IN', label: 'Hindi' },
];

// Three-step first run: sign in (done), profile, display. Also reused for Settings → Displays.
export default function Setup({ me, refresh, offline, onSignOut, displayOnly }) {
  const { go } = useRouter();
  const [step, setStep] = useState(displayOnly ? 2 : 1);
  if (displayOnly) return <AppShell me={me} refresh={refresh} offline={offline} onSignOut={onSignOut} at="display"><DisplayStep me={me} refresh={refresh} onBack={() => go('/')} displayOnly /></AppShell>;
  return (
    <div className="shell">
      <TopBar><Steps current={step} /></TopBar>
      {step === 1
        ? <ProfileStep me={me} refresh={refresh} onNext={() => setStep(2)} onSignOut={onSignOut} />
        : <main className="content" style={{ maxWidth: '76rem' }}><DisplayStep me={me} refresh={refresh} onBack={() => setStep(1)} /></main>}
    </div>
  );
}

function ProfileStep({ me, refresh, onNext, onSignOut }) {
  const u = me.user;
  const p = u.profile || {};
  const [f, setF] = useState({
    preferredName: p.preferredName || u.displayName.split(' ')[0],
    workspace: p.workspace || u.workspaces[0] || 'education',
    language: p.language || 'en-IN',
    writingHand: p.writingHand || 'right',
    saveDestination: p.saveDestination || (keepsInCloud(u) ? 'organisation' : 'device'),
    sharedDevice: !!p.sharedDevice,
  });
  const { busy, error, run } = useAction();
  const [drives, setDrives] = useState([]);
  useEffect(() => { if (u.permissions?.includes('storage.cloud')) listDrives().then((l) => setDrives(Object.entries(DESTINATION).map(([v, id]) => [v, l.find((d) => d.id === id)]).filter(([, d]) => d?.configured && d.allowed)), () => {}); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const submit = (e) => {
    e.preventDefault();
    run(async () => { await put('/api/me/profile', f); await refresh(); onNext(); });
  };
  return (
    <main className="content narrow">
      <PageHead side={<span className="chip">Step 2 of 3</span>} title="How should we address you?" lead="Your name appears on boards you share with others." />
      <form className="card profile-card" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Display name"><input className="input" required maxLength={60} value={f.preferredName} onChange={set('preferredName')} autoComplete="nickname" /></Field>
          <Field label="Organisation · assigned by admin"><input className="input" readOnly value={u.tenant?.name || ''} /></Field>
          <Field label="Default workspace" hint={u.workspaces.length < 2 ? 'Your access includes this workspace only.' : undefined}>
            <select className="select" value={f.workspace} onChange={set('workspace')} disabled={u.workspaces.length < 2}>
              {u.workspaces.map((w) => <option key={w} value={w}>{w === 'education' ? 'Education' : 'Corporate'}</option>)}
            </select>
          </Field>
          <Field label="Preferred language">
            <select className="select" value={f.language} onChange={set('language')}>
              {LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
          </Field>
          <Field label="Writing hand" hint="The tools start on the other side, so your arm does not cover them.">
            <select className="select" value={f.writingHand} onChange={set('writingHand')}>
              <option value="right">Right</option><option value="left">Left</option>
            </select>
          </Field>
          <Field label="Default save location">
            <select className="select" value={f.saveDestination} onChange={set('saveDestination')}>
              <option value="device">This device only</option>
              {me.user.permissions?.includes('storage.org') && <option value="organisation">{me.desktop ? `This device + ${me.user.tenant?.name || 'organisation'} server` : 'Cloud, and this device when offline'}</option>}
              {drives.map(([v, d]) => <option key={v} value={v} disabled={!d.connected}>This device + {d.label}{d.connected ? '' : ' (connect it from the home screen first)'}</option>)}
            </select>
          </Field>
        </div>
        <div className="well" style={{ marginTop: '2rem' }}>
          <p className="h3" style={{ fontSize: '1.0625rem', marginBottom: '0.5rem' }}>Shared display</p>
          <label className="check"><input type="checkbox" checked={f.sharedDevice} onChange={set('sharedDevice')} /><span className="muted">Hide my files and sign me out when the session ends. Offline use is turned off on shared displays.</span></label>
        </div>
        <ErrorText>{error}</ErrorText>
        <hr className="hr" />
        <div className="spread">
          <button type="button" className="btn" onClick={async () => { await import('../lib/api.js').then((m) => m.post('/api/auth/logout')).catch(() => {}); onSignOut(); }}>Back</button>
          <button className="btn primary lg" disabled={busy}><Icon name="forward" />Set up display</button>
        </div>
      </form>
    </main>
  );
}

function useViewport() {
  const [v, setV] = useState({ width: innerWidth, height: innerHeight });
  useEffect(() => {
    const on = () => setV({ width: innerWidth, height: innerHeight });
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);
  return v;
}

function DisplayStep({ me, refresh, onBack, displayOnly }) {
  const { go } = useRouter();
  const [p, setP] = useState(null);
  const [calibrating, setCalibrating] = useState(false);
  const { busy, error, run } = useAction();
  const vp = useViewport();
  const snap = useMemo(() => displaySnapshot(), [vp]);

  useEffect(() => { loadDisplayProfile(me.user.id, { online: !me.offline }).then(setP); }, [me.user.id, me.offline]);
  useEffect(() => { if (p) applyScale(p.scale); }, [p?.scale]);
  if (!p) return null;

  // Board area at this scale: viewport minus the top bar, bottom tool row and outer gutters.
  const rem = (16 * p.scale) / 100;
  const box = { width: vp.width - 2 * rem * 1.5, height: vp.height - rem * (4.5 + 5.5) - 2 * rem * 1.5 };
  const pl = plan(box, p.diagonal, p.layout, { customInches: p.customInches });
  const set = (k) => (e) => setP({ ...p, [k]: e.target.value, confirmed: true });

  const finish = () => run(async () => {
    const chosen = pl.usable.includes(p.layout) ? p.layout : pl.use;
    await saveDisplayProfile(me.user.id, { ...p, layout: chosen, confirmed: true });
    if (!me.user.profile?.onboardedAt) await put('/api/me/profile', { onboardedAt: new Date().toISOString() });
    await refresh();
    go('/', { replace: true });
  });

  return (
    <>
      <PageHead title="Set up this screen" side={!displayOnly && <span className="chip">Step 3 of 3</span>} lead="Confirm the diagonal size. We’ll suggest layouts that fit the available space." />
      <div className="display-grid">
        <section className="card">
          <h2 className="h2">Display details</h2>
          <div className="form-grid" style={{ marginTop: '1.75rem' }}>
            <Field label="Device">
              <select className="select" value={p.device} onChange={set('device')}>
                {DEVICE_TYPES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
            </Field>
            <Field label="Diagonal">
              <select className="select" value={p.diagonal} onChange={set('diagonal')}>
                {DIAGONALS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
            </Field>
            {p.diagonal === 'custom' && (
              <Field label="Custom size (inches)"><input className="input" inputMode="decimal" value={p.customInches} onChange={set('customInches')} /></Field>
            )}
            <Field label="Resolution" hint={`Reported by this display at ${snap.dpr}× pixel density.`}>
              <input className="input" readOnly value={`${snap.screenWidth} × ${snap.screenHeight}`} />
            </Field>
            <Field label="Interface scale">
              <select className="select" value={p.scale} onChange={(e) => setP({ ...p, scale: Number(e.target.value) })}>
                {SCALES.map((s) => <option key={s} value={s}>{s}%</option>)}
              </select>
            </Field>
          </div>
          <div className="well" style={{ marginTop: '2rem' }}>
            <p className="h3" style={{ fontSize: '1.0625rem' }}>Reach &amp; touch</p>
            <p className="muted" style={{ margin: '0.375rem 0 1rem' }}>{p.launcher ? `Saved: BR starts where you placed it${p.input ? ` · ${p.input.kind} input` : ''}.` : 'Move the BR button and try a pen stroke before saving.'}</p>
            <button className="btn block" onClick={() => setCalibrating(true)}>Calibrate touch</button>
          </div>
          <p className="small muted" style={{ marginTop: '1.5rem' }}>You can change this later in Settings → Displays.</p>
        </section>
        <section className="card">
          <div className="spread">
            <h2 className="h2">Default layout</h2>
            <span className="chip">Up to {Math.max(...pl.usable.map((k) => LAYOUTS[k].panes))} pane{pl.usable.length > 1 ? 's' : ''}</span>
          </div>
          <p className="muted" style={{ marginTop: '0.5rem' }}>Choose a starting point for this display.</p>
          <div className="layout-cards" role="radiogroup" aria-label="Default layout">
            {Object.keys(LAYOUTS).map((k) => {
              const usable = pl.usable.includes(k);
              const selected = (usable ? p.layout : pl.use) === k;
              return (
                <button key={k} role="radio" aria-checked={selected} className="layout-card" disabled={!usable}
                  onClick={() => setP({ ...p, layout: k })} title={usable ? undefined : 'Not enough room on this window for readable panes.'}>
                  <LayoutThumb kind={k} />
                  <span>{selected ? '✓ ' : ''}{LAYOUTS[k].label}{k === pl.suggested && !selected ? ' · suggested' : ''}</span>
                </button>
              );
            })}
          </div>
          <p className="small muted" style={{ marginTop: '1.25rem' }}>{pl.reason || describeLayout(pl.usable.includes(p.layout) ? p.layout : pl.use)}</p>
          {pl.unknownSize && <p className="small muted">Size unknown: confirm the diagonal for a better suggestion.</p>}
        </section>
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="spread" style={{ marginTop: '2.5rem' }}>
        <button className="btn" onClick={onBack}>Back</button>
        <button className="btn primary lg" onClick={finish} disabled={busy}><Icon name="forward" />{displayOnly ? 'Save display' : 'Open Bright Board'}</button>
      </div>
      {calibrating && <Calibrate hand={me.user.profile?.writingHand} initial={p.launcher} onClose={() => setCalibrating(false)}
        onSave={(r) => { setP({ ...p, launcher: r.launcher, input: r.input }); setCalibrating(false); }} />}
    </>
  );
}

export function LayoutThumb({ kind }) {
  const cells = { single: ['a'], two: ['a', 'b'], three: ['a', 'b', 'c'], four: ['a', 'b', 'c', 'd'] }[kind];
  return <span className={`thumb thumb-${kind}`}>{cells.map((c, i) => <i key={c} className={i === 0 ? 'main' : ''} />)}</span>;
}

// Lets the person place BR where they can reach it and try a stroke, so we learn their input type.
function Calibrate({ hand, initial, onClose, onSave }) {
  const area = useRef(null);
  const [pos, setPos] = useState(null);
  const [stroke, setStroke] = useState([]);
  const [input, setInput] = useState(null);
  const drag = useRef(null);
  const SIZE = 64;

  useEffect(() => {
    const b = area.current.getBoundingClientRect();
    const start = initial ? { x: initial.px * (b.width - SIZE - 24) + 12, y: initial.py * (b.height - SIZE - 24) + 12 } : { x: hand === 'left' ? 12 : b.width - SIZE - 12, y: b.height - SIZE - 12 };
    setPos(clampToBounds(start, b, SIZE));
  }, [hand, initial]);

  const down = (e) => {
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { start: { x: e.clientX, y: e.clientY }, from: pos, moved: false };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && !isDrag(d.start, { x: e.clientX, y: e.clientY })) return;
    d.moved = true;
    const b = area.current.getBoundingClientRect();
    setPos(clampToBounds({ x: d.from.x + e.clientX - d.start.x, y: d.from.y + e.clientY - d.start.y }, b, SIZE));
  };
  const up = () => { drag.current = null; };

  const pen = useRef(null);
  const penDown = (e) => {
    const b = area.current.getBoundingClientRect();
    pen.current = { t0: e.timeStamp, n: 0, pressure: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    setStroke([[e.clientX - b.left, e.clientY - b.top]]);
  };
  const penMove = (e) => {
    if (!pen.current) return;
    const b = area.current.getBoundingClientRect();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    pen.current.n += evs.length;
    if (e.pressure > 0 && e.pressure !== 0.5) pen.current.pressure = true;
    setStroke((s) => [...s, ...evs.map((v) => [v.clientX - b.left, v.clientY - b.top])]);
  };
  const penUp = (e) => {
    const p = pen.current;
    if (!p) return;
    pen.current = null;
    const secs = Math.max(0.05, (e.timeStamp - p.t0) / 1000);
    setInput({ kind: e.pointerType === 'pen' ? 'Pen' : e.pointerType === 'touch' ? 'Touch' : 'Mouse', pressure: p.pressure, rate: Math.round(p.n / secs), touches: navigator.maxTouchPoints || 0 });
  };

  return (
    <Dialog title="Calibrate touch" onClose={onClose} wide footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!pos} onClick={() => onSave({ launcher: toProportional(pos, area.current.getBoundingClientRect(), SIZE), input })}>Save</button>
    </>}>
      <p className="muted">Drag BR to a spot you can reach comfortably, then draw a line anywhere in the area.</p>
      <div ref={area} className="calibrate-area" onPointerDown={penDown} onPointerMove={penMove} onPointerUp={penUp} onPointerCancel={penUp}>
        <svg className="calibrate-ink" aria-hidden="true"><polyline points={stroke.map((p) => p.join(',')).join(' ')} /></svg>
        {pos && (
          <BRTile size={SIZE} className="calibrate-br" style={{ left: pos.x, top: pos.y }} role="button" tabIndex={0} aria-label="BR launcher position"
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 48 : 12;
              const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
              if (d) { e.preventDefault(); setPos(clampToBounds({ x: pos.x + d[0], y: pos.y + d[1] }, area.current.getBoundingClientRect(), SIZE)); }
            }} />
        )}
      </div>
      <p className="small muted" style={{ marginTop: '0.75rem' }} aria-live="polite">
        {input ? `${input.kind} detected · ${input.pressure ? 'pressure supported' : 'no pressure data'} · about ${input.rate} samples per second${input.touches > 1 ? ` · up to ${input.touches} touches at once` : ''}.` : 'Waiting for a stroke…'}
      </p>
    </Dialog>
  );
}
