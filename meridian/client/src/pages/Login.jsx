import { useEffect, useState } from 'react';
import { ArrowRight, BarChart3, Bot, FileBarChart, Target } from 'lucide-react';
import { api } from '../lib/api.js';
import { Button, ErrorBox } from '../components/ui.jsx';

export default function Login({ onSignedIn }) {
  const [config, setConfig] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/auth/config').then(setConfig).catch(() => setConfig({}));
  }, []);

  const signIn = async (e, creds) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/auth/login', creds || { email, password });
      await onSignedIn();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <div className="login-hero">
        <div className="brand big">
          <svg width="40" height="40" viewBox="0 0 64 64" aria-hidden>
            <circle cx="32" cy="32" r="22" fill="none" stroke="#6aabf1" strokeWidth="4" />
            <path d="M32 9 L38 32 L32 55 L26 32 Z" fill="#fff" />
            <path d="M32 9 L38 32 L26 32 Z" fill="#f47230" />
          </svg>
          <div className="brand-name">Meridian</div>
        </div>
        <h1>The AI command centre for CEOs.</h1>
        <p>Strategy, forecasts, performance and board-ready reports in one place, with an AI chief of staff that does the work with you.</p>
        <ul className="login-points">
          <li><BarChart3 size={18} /> Live financials, unit economics and runway</li>
          <li><Target size={18} /> OKRs, initiatives, decisions and risks</li>
          <li><FileBarChart size={18} /> Daily to yearly reports as PDF and CSV</li>
          <li><Bot size={18} /> An assistant grounded in 45 CEO playbooks and your data</li>
        </ul>
      </div>
      <div className="login-panel">
        <form className="login-form" onSubmit={signIn}>
          <h2>Sign in{config?.company ? ` to ${config.company}` : ''}</h2>
          <label className="field">
            <span className="field-label">Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required autoFocus />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          <ErrorBox error={error} />
          <Button variant="primary" type="submit" loading={busy} className="wide">
            Sign in
          </Button>
        </form>
        {config?.demo && (
          <div className="demo-box">
            <div className="demo-title">Explore the demo company</div>
            <p className="muted small">Each login sees what that role is allowed to do. Password: {config.demo.password}</p>
            {config.demo.users.map((u) => (
              <button key={u.email} className="demo-user" disabled={busy} onClick={() => signIn(null, { email: u.email, password: config.demo.password })}>
                <span className="avatar small">{u.name.split(' ').map((p) => p[0]).join('')}</span>
                <span>
                  <strong>{u.name}</strong>
                  <span className="muted small">
                    {u.title} · {u.role}
                  </span>
                </span>
                <ArrowRight size={16} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
