import { StrictMode, Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BrowserRouter,
  MemoryRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { ArrowRight, Lock, Mail } from 'lucide-react';
import './styles.css';
import { api, post } from './api.js';
import {
  AuthCtx,
  Button,
  Field,
  HexArt,
  Input,
  LoopMark,
  Product,
  ToastProvider,
  Wordmark,
  useAuth,
} from './ui.jsx';

const Hub = lazy(() => import('./hub/Hub.jsx'));
const Studio = lazy(() => import('./studio/Studio.jsx'));
const Mobile = lazy(() => import('./mobile/Mobile.jsx'));
const PayPage = lazy(() => import('./pay/PayPage.jsx'));

const DEMO = [
  ['admin@brainadzlive.com', 'Sarthak Raina', 'BrainADZ admin'],
  ['ops@brainadzlive.com', 'Rakesh Singh', 'Players & publishes'],
  ['finance@brainadzlive.com', 'Anand Upadhyay', 'Invoices & receipts'],
  ['anita@brewbake.in', 'Anita Kapoor', 'Café head office'],
  ['meera@brewbake.in', 'Meera Iyer', 'HQ content editor'],
  ['rohan@brewbake.in', 'Rohan Mehta', 'Branch manager, CP'],
  ['accounts@brewbake.in', 'Kavita Arora', 'Billing contact'],
  ['principal@sunrise.edu.in', 'Sunrise School', 'Second client'],
];

function Login({ mobile }) {
  const { refresh, sandbox } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e, as) => {
    e?.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post('/auth/login', as ? { email: as, password: 'LoopCue@2026' } : { email, password });
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="login">
      <div className="pane">
        <HexArt size={300} style={{ left: -90, bottom: -60 }} />
        <Wordmark size={28} />
        <div className="formbox">
          <div className="kicker">LoopCue · Digital signage</div>
          <h1 className="mt-8">{mobile ? 'Publish from your phone' : 'Welcome back'}</h1>
          <p className="ink2" style={{ fontSize: 15, margin: '10px 0 26px' }}>
            Sign in to manage your screens, publish offers and keep billing on track.
          </p>
          <form className="col gap-16" onSubmit={submit}>
            <Field label="Email">
              <div className="input-group">
                <span className="addon">
                  <Mail size={16} />
                </span>
                <input
                  className="input"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  required
                />
              </div>
            </Field>
            <Field label="Password">
              <div className="input-group">
                <span className="addon">
                  <Lock size={16} />
                </span>
                <input
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </Field>
            {error && <div className="error-box">{error}</div>}
            <Button kind="primary" size="lg" loading={busy} type="submit">
              Sign in <ArrowRight size={18} />
            </Button>
          </form>
          {sandbox && (
            <div className="mt-24">
              <div className="small muted" style={{ marginBottom: 8 }}>
                Demo sign-ins (sandbox only)
              </div>
              <div className="demo-logins">
                {DEMO.map(([e, n, r]) => (
                  <button key={e} type="button" onClick={() => submit(null, e)} disabled={busy}>
                    <b>{n}</b>
                    <span className="muted">{r}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="small muted">© BrainADZ Live · LoopCue</div>
      </div>
      <div className="pane art">
        <HexArt size={520} style={{ right: -140, top: -120, opacity: 0.12 }} />
        <HexArt size={300} style={{ left: -60, bottom: -40 }} />
        <div style={{ margin: 'auto', position: 'relative', width: '100%', maxWidth: 520 }}>
          <div
            className="row"
            style={{ alignItems: 'flex-end', gap: 18, justifyContent: 'center' }}
          >
            <div
              className="arch"
              style={{
                width: 150,
                height: 250,
                background: 'linear-gradient(180deg,#F6E7D3,#E7C9A5)',
                display: 'grid',
                placeItems: 'center',
                boxShadow: 'var(--shadow)',
              }}
            >
              <div style={{ textAlign: 'center', color: '#2B1B12' }}>
                <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.1em' }}>TODAY</div>
                <div className="slab" style={{ fontSize: 26, fontWeight: 800 }}>
                  Iced Latte
                </div>
                <div className="slab" style={{ fontSize: 34, fontWeight: 800, color: '#C8202A' }}>
                  ₹180
                </div>
              </div>
            </div>
            <div
              className="arch"
              style={{
                width: 170,
                height: 300,
                background: 'var(--brand)',
                display: 'grid',
                placeItems: 'center',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <div style={{ textAlign: 'center', color: '#fff' }}>
                <LoopMark size={56} />
                <div className="slab" style={{ fontSize: 24, fontWeight: 800, marginTop: 8 }}>
                  LoopCue
                </div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>by BrainADZ Live</div>
              </div>
            </div>
            <div
              className="arch"
              style={{
                width: 150,
                height: 250,
                background: '#fff',
                border: '1px solid var(--line)',
                display: 'grid',
                placeItems: 'center',
                boxShadow: 'var(--shadow)',
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <div className="kicker">Welcome</div>
                <div
                  className="slab"
                  style={{
                    fontSize: 20,
                    fontWeight: 800,
                    color: 'var(--navy)',
                    lineHeight: 1.1,
                    marginTop: 4,
                  }}
                >
                  Grand
                  <br />
                  Ballroom
                </div>
                <div className="small muted mt-4">Level 2 · Left →</div>
              </div>
            </div>
          </div>
          <div style={{ textAlign: 'center', marginTop: 36 }}>
            <div className="slab" style={{ fontSize: 26, fontWeight: 700, color: 'var(--navy)' }}>
              One loop. Every screen.
            </div>
            <p className="ink2" style={{ maxWidth: 420, margin: '8px auto 0' }}>
              Change a price on your phone and watch it reach the counter menu, the standee and the
              outlet across town, even when one of them is offline.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Splash() {
  return (
    <div style={{ minHeight: '100%', display: 'grid', placeItems: 'center' }}>
      <Product />
    </div>
  );
}

function Home() {
  const { me } = useAuth();
  const small = window.matchMedia('(max-width: 700px)').matches;
  if (me.user.staff) return <Navigate to="/hub" replace />;
  return <Navigate to={small ? '/m' : '/studio'} replace />;
}

// QR codes shown by players: a pairing code, or a paired screen's code for quick targeting.
function PairRedirect() {
  const [params] = useSearchParams();
  return (
    <Navigate to={`/m/screens?pair=${encodeURIComponent(params.get('code') || '')}`} replace />
  );
}
function ScreenRedirect() {
  const { code } = useParams();
  return <Navigate to={`/m/publish?screen=${encodeURIComponent(code)}`} replace />;
}

function Gate({ children, mobile }) {
  const { me } = useAuth();
  if (!me) return <Splash />;
  if (!me.user) return <Login mobile={mobile} />;
  return children;
}

function App() {
  const [me, setMe] = useState(null);
  const loc = useLocation();
  const nav = useNavigate();
  const refresh = useCallback(async () => {
    try {
      setMe(await api('/auth/me'));
    } catch {
      setMe({ user: null, offline: true });
    }
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);
  const logout = async () => {
    await post('/auth/logout').catch(() => {});
    setMe({ user: null, sandbox: me?.sandbox });
    nav(loc.pathname.startsWith('/m') ? '/m' : '/');
  };
  return (
    <AuthCtx.Provider value={{ me, refresh, logout, sandbox: me?.sandbox }}>
      <Suspense fallback={<Splash />}>
        <Routes>
          <Route path="/pay/:token" element={<PayPage />} />
          <Route path="/pair" element={<PairRedirect />} />
          <Route path="/s/:code" element={<ScreenRedirect />} />
          <Route
            path="/m/*"
            element={
              <Gate mobile>
                <Mobile />
              </Gate>
            }
          />
          <Route
            path="/hub/*"
            element={
              <Gate>
                <Hub />
              </Gate>
            }
          />
          <Route
            path="/studio/*"
            element={
              <Gate>
                <Studio />
              </Gate>
            }
          />
          <Route
            path="*"
            element={
              <Gate>
                <Home />
              </Gate>
            }
          />
        </Routes>
      </Suspense>
    </AuthCtx.Provider>
  );
}

// The claude.ai artifact build (loopcue/artifact) runs each device in a frame of one page:
// routes live in memory, start where the frame last was, and are reported to the host page.
function FrameRouteSync() {
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => {
    window.__lcSetNavigator?.((to) => nav(to));
  }, [nav]);
  useEffect(() => {
    window.__lcRoute?.(loc.pathname + loc.search);
  }, [loc]);
  return null;
}
function ArtifactRouter({ children }) {
  return (
    <MemoryRouter initialEntries={[window.__lcBoot?.route || '/']}>
      <FrameRouteSync />
      {children}
    </MemoryRouter>
  );
}
const Router = import.meta.env.VITE_ARTIFACT ? ArtifactRouter : BrowserRouter;

if ('serviceWorker' in navigator && import.meta.env.PROD && !import.meta.env.VITE_ARTIFACT) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Router>
      <ToastProvider>
        <App />
      </ToastProvider>
    </Router>
  </StrictMode>,
);
