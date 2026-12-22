// The licence, how the server is doing, and the organisation's own logo.
import { useEffect, useRef, useState } from 'react';
import { get, put } from '../lib/api.js';
import { saveText } from '../lib/download.js';
import { Icon } from '../ui/icons.jsx';
import { Field, ErrorText, LoadingState, useAction, useToast, fmtDate } from '../ui/common.jsx';

export const licenceChip = (l) => (l.state === 'grace' && !l.installed ? ['Not installed', 'red'] : LICENCE[l.state]);
const LICENCE = { off: ['Not needed here', 'grey'], active: ['Active', 'green'], ending: ['Ending soon', ''], grace: ['Renew now', 'red'], lapsed: ['Ended', 'red'] };
const gb = (b) => { const n = b / 1024 ** 3; return n >= 10 ? `${Math.round(n)} GB` : n >= 0.1 ? `${n.toFixed(1)} GB` : `${Math.round(b / 1048576)} MB`; };

export function LicenceUse({ l }) {
  return (
    <div className="licence-use">
      <div><span className="small muted">People</span><b>{l.used.people}{l.people != null ? ` of ${l.people}` : ''}</b></div>
      <div><span className="small muted">Storage</span><b>{gb(l.used.storageBytes)}{l.storageGb != null ? ` of ${l.storageGb} GB` : ''}</b></div>
      {l.state !== 'off' && <div><span className="small muted">{l.installed ? (l.state === 'grace' || l.state === 'lapsed' ? 'Ended' : 'Ends') : 'Install by'}</span><b>{fmtDate(l.installed ? l.until : l.stopsAt)}</b></div>}
    </div>
  );
}

export function LicenceCard({ refresh }) {
  const toast = useToast();
  const [l, setL] = useState(null), [text, setText] = useState('');
  const { busy, error, run } = useAction();
  useEffect(() => { run(async () => setL(await get('/api/admin/licence'))); }, [run]);
  const install = (e) => { e.preventDefault(); run(async () => { setL(await put('/api/admin/licence', { licence: text })); setText(''); toast('Licence installed'); await refresh?.(); }); };
  return (
    <section className="card" data-testid="licence">
      <div className="spread"><h2 className="h2">Licence</h2>{l && <span className={`chip ${licenceChip(l)[1]}`}>{licenceChip(l)[0]}</span>}</div>
      {!l ? !error && <LoadingState /> : <>
        <p className="muted" style={{ marginTop: '0.375rem' }}>{l.state === 'off' ? 'This server is not set up to check licences, so nothing is limited by one.' : `${l.plan ? `${l.plan}. ` : ''}If a licence ends there are 30 days to renew it. After that no one can be added and no new sessions planned. Everyone can always open, change and download their work.`}</p>
        <LicenceUse l={l} />
        {l.state !== 'off' && <form className="stack" style={{ gap: '0.75rem', marginTop: '1rem' }} onSubmit={install}>
          <Field label={l.installed ? 'Install a new licence' : 'Install your licence'} hint="Paste the text BrainADZ sent you. It is checked on this server; nothing is sent anywhere."><textarea className="input mono" rows={3} spellCheck={false} placeholder="BBL1.…" value={text} onChange={(e) => setText(e.target.value)} /></Field>
          <div><button className="btn" disabled={busy || !text.trim()}>Install</button></div>
        </form>}
      </>}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}

const MARK = { ok: ['check', 'green', 'Fine'], warn: ['info', '', 'Look at this'], bad: ['warning', 'red', 'Needs action'] };
export function ServerCheck() {
  const [d, setD] = useState(null);
  const { busy, error, run } = useAction();
  const load = () => run(async () => setD(await get('/api/admin/diagnostics')));
  useEffect(() => { load(); }, []);
  return (
    <section className="card" data-testid="server-check">
      <div className="spread"><h2 className="h2">Server check</h2><button className="btn" disabled={busy} onClick={load}>Check again</button></div>
      {!d ? !error && <LoadingState /> : <>
        <p className="muted" style={{ marginTop: '0.375rem' }}>Version {d.server.version}, running since {fmtDate(d.server.upSince)}.</p>
        <ul className="check-list">{d.checks.map((c) => <li key={c.title}><span className={`chip ${MARK[c.state][1]}`}><Icon name={MARK[c.state][0]} size={16} />{MARK[c.state][2]}</span><div><b>{c.title}</b><div className="small muted">{c.text}</div></div></li>)}</ul>
        <button className="linkbtn small" onClick={() => saveText(`bright-board-check-${d.at.slice(0, 10)}.json`, JSON.stringify(d, null, 2), 'application/json')}>Download for support (no names, boards or messages)</button>
      </>}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}

// Redrawn here as a small PNG, so an uploaded picture's own data (where it was taken, by what) and
// anything an SVG could carry never reach the server.
async function small(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url;
    await img.decode().catch(() => { throw new Error('That picture could not be read. Use a PNG or JPG.'); });
    for (let h = 96; h >= 32; h -= 16) {
      const k = Math.min(1, h / (img.naturalHeight || h), 320 / (img.naturalWidth || 320)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((img.naturalWidth || 96) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || h) * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const out = c.toDataURL('image/png');
      if (out.length <= 48_000) return out;
    }
    throw new Error('That picture is too detailed for a logo. Use a simpler one.');
  } finally { URL.revokeObjectURL(url); }
}
export function LogoCard({ value, busy, onSave }) {
  const input = useRef(null);
  const { error, run } = useAction();
  return (
    <section className="card" data-testid="logo">
      <h2 className="h2">Logo</h2>
      <p className="muted" style={{ marginTop: '0.375rem' }}>Shown beside your organisation’s name on everyone’s home page.</p>
      <div className="row" style={{ marginTop: '1.25rem', flexWrap: 'wrap' }}>
        <div className="logo-box">{value ? <img src={value} alt="Your logo" /> : <Icon name="board" size={28} />}</div>
        <button className="btn" disabled={busy} onClick={() => input.current.click()}>{value ? 'Change' : 'Choose a picture'}</button>
        {value && <button className="btn ghost" disabled={busy} onClick={() => onSave(null)}>Remove</button>}
        <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) run(async () => onSave(await small(f))); }} />
      </div>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
