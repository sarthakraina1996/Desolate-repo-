import { useCallback, useEffect, useState, lazy, Suspense } from 'react';
import { get, post, ApiError } from './lib/api.js';
import { kvGet, kvSet, kvDel } from './lib/idb.js';
import { startSync, keepsInCloud, onCaughtUp, namePlace, STATE_LABEL } from './lib/sync.js';
import { ALONE } from './edition.js';
import { app } from './lib/native.js';
import { usePhone, phoneMayOpen } from './lib/phone.js';
import { START_KEY, takeSetupKey } from './pages/Welcome.jsx';
import BigScreen from './pages/BigScreen.jsx';
import { Icon } from './ui/icons.jsx';
import { Router, useRouter, useToast, ToastHost, LoadingState, BoardNote, OfflineBanner } from './ui/common.jsx';
import SignIn from './pages/SignIn.jsx';
import Invite from './pages/Invite.jsx';
import Setup from './pages/Setup.jsx';
import Mfa from './pages/Mfa.jsx';
import Home from './pages/Home.jsx';
import { can } from '@shared/roles.js';
import { startPlans } from './lib/plans.js';
import { givesWork, getsWork } from './lib/assignments.js';

const Admin = !ALONE && lazy(() => import('./pages/Admin.jsx'));
const Operator = !ALONE && lazy(() => import('./pages/Operator.jsx'));
const YourData = !ALONE && lazy(() => import('./pages/YourData.jsx'));
const DevMailbox = !ALONE && lazy(() => import('./pages/DevMailbox.jsx'));
const BoardScreen = lazy(() => import('./board/BoardScreen.jsx'));
const Lessons = lazy(() => import('./pages/Lessons.jsx'));
const Assignments = !ALONE && lazy(() => import('./pages/Assignments.jsx'));
const Work = !ALONE && lazy(() => import('./pages/Work.jsx'));
const Live = !ALONE && lazy(() => import('./pages/Live.jsx'));
const Prepare = !ALONE && lazy(() => import('./pages/Prepare.jsx'));
const LiveRoom = !ALONE && lazy(() => import('./live/MemberRoom.jsx'));
const ShareWindow = !ALONE && lazy(() => import('./live/ShareWindow.jsx'));
const Join = !ALONE && lazy(() => import('./live/Join.jsx'));
const Replay = !ALONE && lazy(() => import('./live/Replay.jsx'));
const Checkin = !ALONE && lazy(() => import('./live/Attendance.jsx').then((m) => ({ default: m.CheckinPage })));

if (!ALONE) takeSetupKey();

export default function App() {
  return (
    <Router>
      <ToastHost>
        <Session />
      </ToastHost>
    </Router>
  );
}

// The session state machine. The server decides who someone is; the client only caches the
// last good answer so a personal device can keep working offline until its lease ends.
function Session() {
  const { path, go } = useRouter();
  const [me, setMe] = useState(null);
  const [offline, setOffline] = useState(false);
  const phone = usePhone();
  const toast = useToast();

  const refresh = useCallback(async () => {
    try {
      const m = await get('/api/me');
      // Google and others refuse to show their sign-in inside another app.
      if (app && m.providers) m.providers = [];
      setOffline(false);
      if (m.state === 'active' && m.offlineLeaseUntil) await kvSet('me', m).catch(() => {});
      else if (!ALONE) await kvDel('me').catch(() => {});
      setMe(m);
      return m;
    } catch (e) {
      if (e instanceof ApiError && e.code === 'offline') {
        const cached = await kvGet('me').catch(() => null);
        setOffline(true);
        if (cached && cached.offlineLeaseUntil && new Date(cached.offlineLeaseUntil) > new Date()) {
          setMe({ ...cached, offline: true });
        } else setMe({ state: 'offline-signed-out' });
        return null;
      }
      setMe({ state: 'error', message: e.message });
      return null;
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const on = () => refresh();
    window.addEventListener('online', on);
    const off = () => setOffline(true);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [refresh]);
  // A connection can come back without the device noticing, so it is also looked for.
  useEffect(() => {
    if (!offline || ALONE) return undefined;
    const t = setInterval(() => { if (navigator.onLine && document.visibilityState === 'visible') get('/api/me').then(refresh, () => {}); }, 20_000);
    return () => clearInterval(t);
  }, [offline, refresh]);

  // Organisation storage sync runs while signed in with a live session (not on an offline lease:
  // the server would refuse it, and edits are queued on the device anyway).
  const syncOwner = me?.state === 'active' && !me.offline && me.user.permissions?.includes('storage.org') ? me.user.id : null;
  useEffect(() => (syncOwner ? startSync(syncOwner) : undefined), [syncOwner]);
  useEffect(() => onCaughtUp((n) => toast(`You are back online. ${n === 1 ? 'Your board is' : `${n} boards are`} ${STATE_LABEL.synced.toLowerCase()}.`)), [toast]);
  if (me?.desktop !== undefined) namePlace(me.desktop);

  // Lesson plans go where the person keeps their boards.
  const planOwner = syncOwner && can(me.user, 'session.run') && keepsInCloud(me.user) ? syncOwner : null;
  useEffect(() => (planOwner ? startPlans(planOwner) : undefined), [planOwner]);

  const signedOut = useCallback(async () => {
    await kvDel('me').catch(() => {});
    setMe(null);
    await refresh();
    go('/', { replace: true });
  }, [refresh, go]);

  const pathname = path.split('?')[0]; // without a server only home, boards and display have names
  const fallback = <LoadingState page />;

  if (pathname.startsWith('/invite/')) {
    return <Invite token={decodeURIComponent(pathname.slice(8))} me={me} refresh={refresh} />;
  }
  // Join links work before sign-in: guests never need an account.
  if (pathname.startsWith('/join/')) return <Suspense fallback={fallback}><Join token={decodeURIComponent(pathname.slice(6))} me={me} /></Suspense>;
  // Shared recordings: the page explains when sign-in is needed.
  if (pathname.startsWith('/r/')) return <Suspense fallback={fallback}><Replay token={decodeURIComponent(pathname.slice(3))} /></Suspense>;
  if (pathname === '/dev/mailbox') return <Suspense fallback={fallback}><DevMailbox /></Suspense>;
  // The platform operator has a key, not an account here.
  if (Operator && pathname === '/operator') return <Suspense fallback={fallback}><Operator /></Suspense>;
  if (phone && ALONE) return <BigScreen />;
  if (!me) return fallback;

  if (me.state === 'error') {
    return <div className="shell"><BoardNote title="Bright Board could not start" actions={<button className="btn primary" onClick={refresh}>Try again</button>}><p>{me.message}</p></BoardNote></div>;
  }
  if (me.state === 'offline-signed-out') {
    return (
      <div className="shell"><BoardNote title="You are offline" actions={<button className="btn primary" onClick={refresh}>Try again</button>}>
        <p>Sign in once while connected to use Bright Board offline on this device. Shared devices always need a connection to sign in.</p>
      </BoardNote></div>
    );
  }
  // A scanned check-in code comes back here after sign-in.
  if (me.state !== 'active') {
    // On a computer of its own, someone who chose to write without an account goes straight there.
    if (me.device && pathname === '/' && localStorage.getItem(START_KEY) === 'device') { location.replace('/device/'); return fallback; }
    if (pathname.startsWith('/checkin/')) sessionStorage.setItem('bb-return', pathname + window.location.search);
    return <SignIn me={me} refresh={refresh} />;
  }

  // Admins must set up and pass MFA in every session before anything else.
  if (me.mfa?.required && !me.offline && (!me.mfa.enabled || !me.mfa.verified)) {
    return <Mfa me={me} refresh={refresh} onSignOut={signedOut} />;
  }
  if (phone && !phoneMayOpen(pathname) && !sessionStorage.getItem('bb-return')) {
    return <BigScreen me={me} onSignOut={async () => { await post('/api/auth/logout').catch(() => {}); signedOut(); }} />;
  }
  if (!phone && !me.user.profile?.onboardedAt) return <Setup me={me} refresh={refresh} onSignOut={signedOut} />;

  // Someone who signed in from a join link goes back to it.
  const back = sessionStorage.getItem('bb-return');
  if (back && !me.offline) { sessionStorage.removeItem('bb-return'); setTimeout(() => go(back, { replace: true })); }

  const shared = { me, refresh, offline, onSignOut: signedOut };
  let page;
  if (pathname.startsWith('/board/')) page = <BoardScreen {...shared} boardId={decodeURIComponent(pathname.slice(7))} />;
  else if (Admin && pathname === '/admin' && ['members.manage', 'policy.manage', 'audit.view'].some((p) => can(me.user, p))) page = <Admin {...shared} />;
  else if (/^\/lessons?(\/|$)/.test(pathname) && can(me.user, 'session.run')) page = <Lessons {...shared} id={pathname.startsWith('/lesson/') ? decodeURIComponent(pathname.slice(8)) : null} />;
  else if (/^\/assignments?(\/|$)/.test(pathname) && givesWork(me.user)) page = <Assignments {...shared} id={pathname.startsWith('/assignment/') ? decodeURIComponent(pathname.slice(12)) : null} />;
  else if (/^\/work(\/|$)/.test(pathname) && getsWork(me.user)) page = <Work {...shared} id={pathname.startsWith('/work/') ? decodeURIComponent(pathname.slice(6)) : null} />;
  else if (pathname === '/live') page = <Live {...shared} />;
  else if (pathname.startsWith('/review/')) page = <Prepare {...shared} sessionId={decodeURIComponent(pathname.slice(8))} />;
  else if (pathname.startsWith('/prepare/')) page = <Prepare {...shared} prepId={decodeURIComponent(pathname.slice(9))} />;
  else if (pathname.startsWith('/checkin/')) page = <Checkin sessionId={decodeURIComponent(pathname.slice(9))} code={new URLSearchParams(window.location.search).get('c') || ''} />;
  else if (/^\/live\/[^/]+\/share$/.test(pathname)) page = <ShareWindow sessionId={decodeURIComponent(pathname.split('/')[2])} />;
  else if (pathname.startsWith('/live/')) page = <LiveRoom {...shared} sessionId={decodeURIComponent(pathname.slice(6))} />;
  else if (pathname === '/settings/display') page = <Setup {...shared} displayOnly />;
  else if (YourData && pathname === '/settings/data') page = <YourData {...shared} />;
  else page = <Home {...shared} view={{ '/boards': 'boards', '/templates': 'templates' }[pathname]} />;
  return (
    <>
      {!pathname.startsWith('/board/') && !pathname.startsWith('/live/') && <OfflineBanner offline={offline} leaseUntil={me.offlineLeaseUntil} cloud={!me.desktop && keepsInCloud(me.user)} />}
      {me.user.tenant?.paused && !pathname.startsWith('/board/') && <div className="banner" role="status"><Icon name="lock" />{me.user.tenant.name} is paused. You can open and download your work; changes stay on this device.</div>}
      <Suspense fallback={fallback}>{page}</Suspense>
    </>
  );
}

export { ApiError };
