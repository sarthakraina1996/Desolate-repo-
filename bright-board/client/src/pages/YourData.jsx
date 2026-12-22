// What this organisation's Bright Board keeps about the person signed in, and their own copy of it.
import { useEffect, useState } from 'react';
import { get } from '../lib/api.js';
import { download } from '../lib/download.js';
import { Icon } from '../ui/icons.jsx';
import { TopBar, ErrorText, LoadingState, useAction, useRouter, useToast } from '../ui/common.jsx';

export function DataMap({ map }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="table datamap">
        <thead><tr><th>What</th><th>Kept</th><th>If the person is erased</th></tr></thead>
        <tbody>{map.map((m, i) => <tr key={i}><td><b>{m.group}</b><div className="small">{m.holds}</div></td><td>{m.keep}</td><td>{m.erase}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

export default function YourData() {
  const { go } = useRouter();
  const toast = useToast();
  const [d, setD] = useState(null);
  const { busy, error, run } = useAction();
  useEffect(() => { run(async () => setD(await get('/api/me/privacy'))); }, [run]);
  return (
    <div className="shell">
      <TopBar onHome={() => go('/')}><button className="btn" onClick={() => go('/')}><Icon name="home" />Home</button></TopBar>
      <main className="content">
        <p className="kicker">{d?.organisation || 'Your organisation'}</p>
        <h1 className="h1">Your data and privacy</h1>
        <p className="lead">What {d?.organisation || 'your organisation'} keeps about you in Bright Board, for how long, and a copy for yourself.</p>
        <ErrorText>{error}</ErrorText>
        {!d ? !error && <LoadingState /> : (
          <div className="stack" style={{ gap: '1.5rem', marginTop: '1.5rem' }}>
            <section className="card">
              <div className="spread" style={{ flexWrap: 'wrap', gap: '1rem' }}>
                <div style={{ flex: '1 1 24rem' }}>
                  <h2 className="h2">Take a copy</h2>
                  <p className="muted" style={{ marginTop: '0.375rem' }}>A zip with your records and every board you own on the server. Boards kept only on a device are not on the server, so save those from the board itself.</p>
                </div>
                <button className="btn primary" disabled={busy} onClick={() => run(async () => { await download('/api/me/export', 'bright-board-data.zip'); toast('Your copy was downloaded'); })} data-testid="take-copy"><Icon name="data" />{busy ? 'Preparing…' : 'Download my data'}</button>
              </div>
            </section>
            <section className="card">
              <h2 className="h2">From {d.organisation}</h2>
              {d.notice ? <p className="notice-text">{d.notice}</p> : <p className="muted" style={{ marginTop: '0.375rem' }}>Your organisation has not written a privacy notice here.</p>}
              <p className="muted" style={{ marginTop: '0.75rem' }}>{d.contact ? <>To correct or remove what is kept about you, contact <b>{d.contact}</b>.</> : 'To correct or remove what is kept about you, ask an administrator.'}</p>
            </section>
            <section className="card">
              <h2 className="h2">What is kept</h2>
              <p className="muted" style={{ marginTop: '0.375rem' }}>Your organisation runs this server and decides these times. Administrators cannot open your boards. They can move them to someone else, for example when a person leaves, and that is noted in the audit log.</p>
              <DataMap map={d.map} />
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
