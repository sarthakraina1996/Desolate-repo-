import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BookOpen, Bot, Briefcase, Compass, FileBarChart, FileText, Gauge, KeyRound, LineChart, LogOut, Menu, Moon, Settings, ShieldAlert, Sparkles, Sun,
  Target, TrendingUp, Users, Wallet, X,
} from 'lucide-react';
import { useAuth } from '../lib/auth.js';
import { notifyDataChanged, useLocalState } from '../lib/hooks.js';
import { api, inArtifact, getTransport } from '../lib/api.js';
import Assistant from './Assistant.jsx';
import { Button, Field, Modal, useAction } from './ui.jsx';

const NAV = [
  { group: 'Overview', items: [
    { to: '/', label: 'Command centre', icon: Gauge, end: true },
    { to: '/desk', label: 'My desk', icon: Briefcase },
    { to: '/assistant', label: 'AI assistant', icon: Bot },
  ] },
  { group: 'Performance', items: [
    { to: '/financials', label: 'Financials', icon: Wallet },
    { to: '/forecast', label: 'Forecast & scenarios', icon: LineChart },
    { to: '/reports', label: 'Reports', icon: FileBarChart },
  ] },
  { group: 'Strategy', items: [
    { to: '/strategy', label: 'Strategy & OKRs', icon: Target },
    { to: '/growth', label: 'Growth & pipeline', icon: TrendingUp },
    { to: '/market', label: 'Market & competitors', icon: Compass },
    { to: '/risks', label: 'Risks', icon: ShieldAlert },
  ] },
  { group: 'Knowledge', items: [
    { to: '/knowledge', label: 'Playbooks', icon: BookOpen },
    { to: '/documents', label: 'Documents', icon: FileText },
  ] },
];

function PasswordDialog({ onClose }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [run, busy] = useAction();
  const { refresh } = useAuth();
  return (
    <Modal
      title="Change password"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              const ok = await run(() => api.post('/auth/password', { current, next }), 'Password changed.');
              if (ok) {
                refresh();
                onClose();
              }
            }}
          >
            Change password
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Current password" wide>
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
        </Field>
        <Field label="New password" hint="At least 10 characters, with a letter and a digit." wide>
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </Field>
      </div>
    </Modal>
  );
}

export default function Layout({ children }) {
  const { user, company, logout, ai } = useAuth();
  const [navOpen, setNavOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState(false);
  const [pw, setPw] = useState(false);
  const [theme, setTheme] = useLocalState('meridian:theme', window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const loc = useLocation();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    setNavOpen(false);
    setMenu(false);
  }, [loc.pathname]);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setDrawer((d) => !d);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={`shell ${navOpen ? 'nav-open' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <svg width="28" height="28" viewBox="0 0 64 64" aria-hidden>
            <circle cx="32" cy="32" r="22" fill="none" stroke="#6aabf1" strokeWidth="4" />
            <path d="M32 9 L38 32 L32 55 L26 32 Z" fill="#fff" />
            <path d="M32 9 L38 32 L26 32 Z" fill="#f47230" />
          </svg>
          <div>
            <div className="brand-name">Meridian</div>
            <div className="brand-sub">CEO command centre</div>
          </div>
          <button className="icon-btn nav-close" onClick={() => setNavOpen(false)} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>
        <nav>
          {NAV.map((g) => (
            <div key={g.group} className="nav-group">
              <div className="nav-group-label">{g.group}</div>
              {g.items.map((it) => (
                <NavLink key={it.to} to={it.to} end={it.end} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                  <it.icon size={17} aria-hidden />
                  {it.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <NavLink to="/settings" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Settings size={17} aria-hidden /> Settings
          </NavLink>
          <div className={`ai-status ${ai ? 'on' : ''}`}>
            <Sparkles size={13} aria-hidden /> {ai ? 'AI connected' : 'Built-in assistant'}
          </div>
        </div>
      </aside>
      <div className="scrim" onClick={() => setNavOpen(false)} />

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setNavOpen(true)} aria-label="Open menu">
            <Menu size={20} />
          </button>
          <div className="topbar-company">
            <strong>{company?.name}</strong>
            {company?.demo ? <span className="badge badge-info">Demo data</span> : null}
            {inArtifact() && <SaveState />}
          </div>
          <div className="topbar-actions">
            <button className="btn btn-ai" onClick={() => setDrawer(true)}>
              <Sparkles size={15} /> <span>Ask Meridian</span> <kbd>⌘K</kbd>
            </button>
            <button className="icon-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle dark mode" title="Toggle dark mode">
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <div className="user-menu">
              <button className="avatar" onClick={() => setMenu(!menu)} aria-label="Account menu" aria-expanded={menu}>
                {user.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
              </button>
              {menu && (
                <div className="menu-pop" onMouseLeave={() => setMenu(false)}>
                  <div className="menu-user">
                    <strong>{user.name}</strong>
                    <span className="muted small">{user.title || user.email}</span>
                    <span className="badge">{user.role}</span>
                  </div>
                  {inArtifact() ? (
                    <p className="muted small menu-note">Running on Claude. Everyone who can open this page works on the same company.</p>
                  ) : (
                    <>
                      <button onClick={() => { setPw(true); setMenu(false); }}>
                        <KeyRound size={15} /> Change password
                      </button>
                      {user.role === 'owner' && (
                        <NavLink to="/settings?tab=users">
                          <Users size={15} /> Team & access
                        </NavLink>
                      )}
                      <button onClick={logout}>
                        <LogOut size={15} /> Sign out
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>
        {user.must_change ? (
          <div className="banner">
            Please set your own password.{' '}
            <button className="link" onClick={() => setPw(true)}>
              Change password
            </button>
          </div>
        ) : null}
        <main className="content">{children}</main>
      </div>

      {drawer && (
        <div className="drawer-wrap" onMouseDown={(e) => e.target === e.currentTarget && setDrawer(false)}>
          <aside className="drawer" aria-label="AI assistant">
            <header className="drawer-head">
              <div>
                <Sparkles size={16} /> <strong>Ask Meridian</strong>
              </div>
              <div>
                <NavLink to="/assistant" className="btn btn-small btn-ghost" onClick={() => setDrawer(false)}>
                  Open full view
                </NavLink>
                <button className="icon-btn" onClick={() => setDrawer(false)} aria-label="Close assistant">
                  <X size={18} />
                </button>
              </div>
            </header>
            <Assistant compact onDataChanged={notifyDataChanged} />
          </aside>
        </div>
      )}
      {pw && <PasswordDialog onClose={() => setPw(false)} />}
    </div>
  );
}

// Claude artifact build: whether changes are being kept in the artifact's storage.
const SAVE_LABEL = {
  saved: 'Saved',
  saving: 'Saving…',
  readonly: 'View only',
  local: 'Not saved',
  unconfirmed: 'Not saved yet',
  error: 'Not saved',
};
const SAVE_TITLE = {
  saved: 'Changes are saved with this page.',
  readonly: 'You can view this company, but your changes are not saved.',
  local: 'Storage is not available here, so changes last until you close the page.',
  unconfirmed: 'Could not confirm the saved copy yet; changes are not saved until it answers.',
};

function SaveState() {
  const [state, setState] = useState(() => getTransport()?.storageMode?.() || 'local');
  const [message, setMessage] = useState('');
  useEffect(() => {
    const on = (e) => {
      setState(e.detail.state);
      setMessage(e.detail.message || '');
    };
    window.addEventListener('meridian:storage', on);
    return () => window.removeEventListener('meridian:storage', on);
  }, []);
  const tone = state === 'saved' || state === 'saving' ? '' : 'badge-warning';
  return (
    <span className={`badge ${tone} save-state`} title={message || SAVE_TITLE[state] || ''} role="status">
      {SAVE_LABEL[state] || state}
    </span>
  );
}
