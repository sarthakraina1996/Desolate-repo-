import { useEffect, useState } from 'react';
import { get } from '../lib/api.js';
import { TopBar, fmtTime, useRouter } from '../ui/common.jsx';

// Development only: shows mail captured locally instead of being sent. The server exposes this
// only in non-production capture mode and only to loopback requests.
export default function DevMailbox() {
  const { go } = useRouter();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const load = () => get('/api/dev/mailbox').then(setData, (e) => setErr(e.status === 404 ? 'The local mailbox is off (production mode, SMTP transport or a non-local request).' : e.message));
  useEffect(() => { load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, []);
  const linkify = (text) => text.split(/(https?:\/\/\S+)/g).map((part, i) => (/^https?:\/\//.test(part) ? <a key={i} href={part.replace(/^https?:\/\/[^/]+/, '')}>{part}</a> : part));
  return (
    <div className="shell">
      <TopBar onHome={() => go('/')}><span className="chip red">Development mailbox · nothing is sent</span></TopBar>
      <main className="content narrow">
        <p className="kicker">Local test mail</p>
        <h1 className="h1">Captured messages</h1>
        {err && <p className="error" style={{ marginTop: '1rem' }}>{err}</p>}
        <div className="stack" style={{ marginTop: '1.5rem' }}>
          {(data?.messages || []).map((m) => (
            <article key={m.id} className="card" style={{ padding: '1.5rem' }} data-testid="mail">
              <div className="spread"><b>{m.subject}</b><span className="small muted">{fmtTime(m.createdAt)}</span></div>
              <p className="small muted">To {m.to}</p>
              <pre style={{ whiteSpace: 'pre-wrap', font: 'inherit', marginTop: '0.75rem' }}>{linkify(m.text)}</pre>
            </article>
          ))}
          {data && !data.messages.length && <p className="muted">No messages yet.</p>}
        </div>
      </main>
    </div>
  );
}
