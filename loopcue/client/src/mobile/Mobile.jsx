// Mobile controller: publish from a phone in Create → Preview → Target → Track, then manage.
// Drafts are kept on the phone and synced when the connection comes back.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  Activity as ActivityIcon,
  ArrowLeft,
  BadgeCheck,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CloudOff,
  CreditCard,
  Eye,
  FileText,
  Home,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  LogOut,
  MapPin,
  Monitor,
  MonitorPlay,
  MonitorSmartphone,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanLine,
  Send,
  Sparkles,
  Store,
  Trash2,
  User,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  ApiError,
  ago,
  api,
  bytes,
  fileUrl,
  fmtDate,
  fmtDateTime,
  plural,
  post,
  rupees,
} from '../api.js';
import {
  Avatar,
  Button,
  CueState,
  Empty,
  Field,
  Input,
  InvoiceStatus,
  LoopMark,
  Note,
  Select,
  StateTrack,
  Warnings,
  canDo,
  useAction,
  useApi,
  useAuth,
  useToast,
} from '../ui.jsx';

// ---------- connection and drafts ----------
function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

const DKEY = 'lc_drafts';
const readDrafts = () => {
  try {
    return JSON.parse(localStorage.getItem(DKEY) || '[]');
  } catch {
    return [];
  }
};
const writeDrafts = (list) => {
  localStorage.setItem(DKEY, JSON.stringify(list));
  window.dispatchEvent(new Event('lc-drafts'));
};
export function saveLocalDraft(d) {
  const list = readDrafts();
  const i = list.findIndex((x) => x.localId === d.localId);
  const row = { ...d, updatedAt: new Date().toISOString(), synced: false };
  if (i >= 0) list[i] = row;
  else list.unshift(row);
  writeDrafts(list.slice(0, 30));
  return row;
}
export function removeLocalDraft(localId) {
  const d = readDrafts().find((x) => x.localId === localId);
  writeDrafts(readDrafts().filter((x) => x.localId !== localId));
  if (d?.id && navigator.onLine)
    api(`/studio/drafts/${d.id}`, { method: 'DELETE' }).catch(() => {});
}
// Pushes drafts made offline to the account, so they also show up in the web studio.
async function syncDrafts() {
  if (!navigator.onLine) return;
  const list = readDrafts();
  let changed = false;
  for (const d of list) {
    if (d.synced) continue;
    try {
      const r = await post('/studio/drafts', { id: d.id, title: d.title, data: d.data });
      d.id = r.id;
      d.synced = true;
      changed = true;
    } catch {
      break;
    }
  }
  if (changed) writeDrafts(list);
}
function useDrafts() {
  const [list, setList] = useState(readDrafts);
  useEffect(() => {
    const f = () => setList(readDrafts());
    window.addEventListener('lc-drafts', f);
    window.addEventListener('storage', f);
    return () => {
      window.removeEventListener('lc-drafts', f);
      window.removeEventListener('storage', f);
    };
  }, []);
  return list;
}

// ---------- shell ----------
export default function Mobile() {
  const { me } = useAuth();
  const online = useOnline();
  useEffect(() => {
    if (online) syncDrafts();
  }, [online]);
  if (me.user.staff)
    return (
      <div
        className="m-app"
        style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', padding: 24 }}
      >
        <div className="m-card" style={{ padding: 24, textAlign: 'center' }}>
          <LoopMark size={40} />
          <h2 className="slab mt-12">The phone app is for clients</h2>
          <p className="ink2 mt-8">
            BrainADZ staff work in the Control Hub, where you can also publish on behalf of a
            client.
          </p>
          <Link className="btn primary mt-16" to="/hub">
            Open Control Hub
          </Link>
        </div>
      </div>
    );
  const billingOnly = !canDo(me, 'publish') && canDo(me, 'billing.own');
  return (
    <div className="m-app">
      {!online && (
        <div
          style={{
            background: 'var(--navy)',
            color: '#fff',
            padding: '8px 16px',
            fontSize: 13,
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            position: 'sticky',
            top: 0,
            zIndex: 30,
          }}
        >
          <WifiOff size={15} /> You're offline. Drafts are saved on this phone and synced later.
        </div>
      )}
      <Routes>
        <Route
          index
          element={billingOnly ? <Navigate to="account" replace /> : <MHome online={online} />}
        />
        <Route path="publish" element={<QuickPublish online={online} />} />
        <Route path="screens" element={<MScreens />} />
        <Route path="screens/:id" element={<MScreen />} />
        <Route path="activity" element={<MActivity />} />
        <Route path="activity/:id" element={<MTrack />} />
        <Route path="account" element={<MAccount />} />
        <Route path="*" element={<Navigate to="/m" replace />} />
      </Routes>
      <MNav billingOnly={billingOnly} />
    </div>
  );
}

function MNav({ billingOnly }) {
  const nav = useNavigate();
  if (billingOnly)
    return (
      <nav className="m-nav" style={{ gridTemplateColumns: '1fr' }}>
        <NavLink to="/m/account">
          <CreditCard size={21} />
          Bills
        </NavLink>
      </nav>
    );
  return (
    <nav className="m-nav">
      <NavLink to="/m" end>
        <Home size={21} />
        Home
      </NavLink>
      <NavLink to="/m/screens">
        <MonitorSmartphone size={21} />
        Screens
      </NavLink>
      <div>
        <button className="m-fab" onClick={() => nav('/m/publish')} aria-label="Quick Publish">
          <Zap size={26} />
        </button>
        <div className="m-fab-label">Quick Publish</div>
      </div>
      <NavLink to="/m/activity">
        <ActivityIcon size={21} />
        Activity
      </NavLink>
      <NavLink to="/m/account">
        <User size={21} />
        Account
      </NavLink>
    </nav>
  );
}

function MTop({ title, back, right, sub }) {
  const nav = useNavigate();
  return (
    <header className="m-top">
      {back && (
        <button
          className="btn icon ghost"
          onClick={() => (window.history.length > 1 ? nav(-1) : nav(back))}
          aria-label="Back"
        >
          <ArrowLeft size={20} />
        </button>
      )}
      <div className="grow" style={{ minWidth: 0 }}>
        <h1 className="ellipsis">{title}</h1>
        {sub && <div className="small muted ellipsis">{sub}</div>}
      </div>
      {right}
    </header>
  );
}

const greet = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

// ---------- home ----------
function MHome({ online }) {
  const { me } = useAuth();
  const nav = useNavigate();
  const { data, reload } = useApi('/studio/overview', { poll: 20000 });
  const approvals = useApi(canDo(me, 'approve') ? '/studio/approvals' : null);
  const drafts = useDrafts();
  const [busy, run] = useAction();
  const offline = (data?.screens || []).filter((s) => !s.status.online);
  return (
    <>
      <MTop
        title="LoopCue"
        sub={me.user.orgName}
        right={
          <Link to="/m/account">
            <Avatar name={me.user.name} />
          </Link>
        }
      />
      <div className="m-body">
        <div className="m-hero">
          <div className="small" style={{ opacity: 0.8 }}>
            {greet()}, {me.user.name.split(' ')[0]}
          </div>
          <h2 className="mt-4">
            {data
              ? offline.length
                ? `${plural(offline.length, 'screen')} offline`
                : `All ${plural(data.screens.length, 'screen')} online`
              : 'Your screens'}
          </h2>
          <div className="small mt-4" style={{ opacity: 0.85 }}>
            {data
              ? `${data.screens.filter((s) => s.status.online).length} of ${data.screens.length} online`
              : 'Loading…'}
          </div>
          <button
            className="btn lg mt-16"
            style={{
              background: '#fff',
              color: 'var(--brand)',
              width: '100%',
              justifyContent: 'center',
              fontWeight: 700,
            }}
            onClick={() => nav('/m/publish')}
          >
            <Zap size={19} /> Quick Publish
          </button>
        </div>

        {approvals.data?.length > 0 && (
          <div className="m-card" style={{ padding: 14 }}>
            <div className="row">
              <BadgeCheck size={18} color="var(--violet)" />
              <b className="grow">Waiting for your approval</b>
            </div>
            {approvals.data.map((c) => (
              <div key={c.id} className="mt-12">
                <div style={{ fontWeight: 650 }}>{c.title}</div>
                <div className="small muted">
                  {c.created_by_name} · {plural(c.screens.length, 'screen')}
                </div>
                <div className="row mt-8">
                  <Button
                    size="sm"
                    kind="primary"
                    icon={Check}
                    loading={busy === `a${c.id}`}
                    onClick={() =>
                      run(
                        `a${c.id}`,
                        () => post(`/studio/cues/${c.id}/approve`),
                        'Approved and sent to the screens',
                      ).then(() => (approvals.reload(), reload()))
                    }
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    loading={busy === `r${c.id}`}
                    onClick={() =>
                      run(`r${c.id}`, () => post(`/studio/cues/${c.id}/reject`), 'Rejected').then(
                        approvals.reload,
                      )
                    }
                  >
                    Reject
                  </Button>
                  <span className="spacer" />
                  <Link className="small" to={`/m/activity/${c.id}`}>
                    Details
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {drafts.length > 0 && (
          <div className="m-card">
            <div className="row" style={{ padding: '12px 14px 4px' }}>
              <FileText size={16} color="var(--blue)" />
              <b className="grow">Drafts on this phone</b>
              {!online && <span className="pill sm amber">Offline</span>}
            </div>
            {drafts.map((d) => (
              <div key={d.localId} className="list-item" style={{ padding: '10px 14px' }}>
                <button
                  className="grow"
                  style={{ textAlign: 'left', background: 'none', border: 0, padding: 0 }}
                  onClick={() => nav(`/m/publish?draft=${d.localId}`)}
                >
                  <div style={{ fontWeight: 600 }}>{d.title || 'Untitled draft'}</div>
                  <div className="tiny muted">
                    saved {ago(d.updatedAt)} ·{' '}
                    {d.synced ? 'synced to your account' : 'only on this phone'}
                  </div>
                </button>
                <button
                  className="btn icon ghost"
                  onClick={() => removeLocalDraft(d.localId)}
                  aria-label="Delete draft"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}

        {data?.billing?.outstanding > 0 && (
          <div className="m-card row" style={{ padding: 14 }}>
            <CreditCard size={20} color="var(--red)" />
            <div className="grow">
              <b>{rupees(data.billing.outstanding)} due</b>
              <div className="small muted">{plural(data.billing.open, 'open invoice')}</div>
            </div>
            <Link className="btn primary sm" to="/m/account">
              Pay Now
            </Link>
          </div>
        )}

        <div className="m-card">
          <div className="row" style={{ padding: '12px 14px 4px' }}>
            <b className="grow">Screens right now</b>
            <Link className="small" to="/m/screens">
              All
            </Link>
          </div>
          {(data?.screens || []).slice(0, 4).map((s) => (
            <Link
              key={s.id}
              to={`/m/screens/${s.id}`}
              className="list-item"
              style={{ padding: '10px 14px' }}
            >
              <span
                className="dot"
                style={{ color: s.status.online ? 'var(--green)' : 'var(--red)' }}
              />
              <div className="grow" style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }} className="ellipsis">
                  {s.name}
                </div>
                <div className="tiny muted ellipsis">
                  {s.status.online
                    ? s.nowPlaying?.title || 'Evergreen fallback'
                    : `Offline · last seen ${ago(s.status.lastSeenAt)}`}
                </div>
              </div>
              <ChevronRight size={16} color="var(--muted)" />
            </Link>
          ))}
        </div>

        {data?.recent?.length > 0 && (
          <div className="m-card">
            <div className="row" style={{ padding: '12px 14px 4px' }}>
              <b className="grow">Recent publishes</b>
              <Link className="small" to="/m/activity">
                All
              </Link>
            </div>
            {data.recent.slice(0, 3).map((c) => (
              <CueRow key={c.id} c={c} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function CueRow({ c }) {
  const counts = c.counts || {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const st =
    c.status === 'pending_approval'
      ? ['Awaiting approval', 'violet']
      : c.status === 'cancelled'
        ? ['Stopped', '']
        : c.status === 'rejected'
          ? ['Rejected', 'red']
          : counts.failed
            ? [`${counts.failed} failed`, 'red']
            : counts.playing === total && total
              ? ['Playing', 'green']
              : counts.playing || counts.saved
                ? [`${(counts.playing || 0) + (counts.saved || 0)}/${total} ready`, 'blue']
                : ['Sending', 'amber'];
  return (
    <Link to={`/m/activity/${c.id}`} className="list-item" style={{ padding: '10px 14px' }}>
      <div className="grow" style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 600 }} className="ellipsis">
          {c.title}
        </div>
        <div className="tiny muted ellipsis">
          {c.target_summary} · {ago(c.created_at)}
          {c.created_via === 'mobile' ? ' · phone' : ''}
        </div>
      </div>
      <span className={`pill sm ${st[1]}`}>{st[0]}</span>
    </Link>
  );
}

// ---------- quick publish ----------
const STEPS = ['Create', 'Preview', 'Target', 'Send'];
const newData = () => ({
  source: null,
  title: '',
  target: { kind: 'screens', screenIds: [], branchIds: [], groupIds: [], screenCodes: [] },
  when: { mode: 'now', until: '', start: '07:00', end: '11:00' },
});

function QuickPublish({ online }) {
  const nav = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const [localId] = useState(() => params.get('draft') || `d${Date.now()}`);
  const existing = readDrafts().find((d) => d.localId === localId);
  const [data, setData] = useState(() => {
    const d = existing?.data || newData();
    const code = params.get('screen');
    if (code)
      d.target = {
        ...d.target,
        kind: 'screens',
        screenCodes: [...new Set([...(d.target.screenCodes || []), code.toUpperCase()])],
      };
    return d;
  });
  const [step, setStep] = useState(existing?.data?.source ? 1 : 0);
  const [sending, setSending] = useState(false);
  const set = (patch) => setData((d) => ({ ...d, ...patch }));
  const title = data.title || data.label || 'Quick publish';

  const saveDraft = (quiet) => {
    saveLocalDraft({ localId, id: existing?.id, title, data });
    syncDrafts();
    if (!quiet)
      toast(
        online ? 'Draft saved' : 'Draft saved on this phone. It syncs when you are back online.',
      );
  };
  const close = () => {
    if (data.source && !sending) saveDraft(true);
    nav('/m');
  };
  const targetBody = () => {
    const t = data.target;
    if (t.kind === 'all') return { all: true };
    if (t.kind === 'branches') return { branchIds: t.branchIds };
    if (t.kind === 'groups') return { groupIds: t.groupIds };
    return { screenIds: t.screenIds, screenCodes: t.screenCodes };
  };
  const items = () =>
    data.source === 'design'
      ? [{ type: 'design', designId: data.designId, doc: data.doc, durationMs: 15000 }]
      : [
          {
            type: 'media',
            mediaId: data.mediaId,
            durationMs: data.mediaKind === 'video' ? data.durationMs || 15000 : 15000,
            fit: data.fit || 'fill',
          },
        ];
  const publish = async () => {
    if (!online) {
      saveDraft();
      return;
    }
    setSending(true);
    try {
      const w = data.when;
      const body = {
        title,
        items: items(),
        target: targetBody(),
        targetSummary: data.targetSummary,
        via: 'mobile',
        mode: w.mode,
        draftId: existing?.id,
      };
      if (w.mode === 'override') body.expiresAt = new Date(w.until).toISOString();
      if (w.mode === 'schedule')
        body.recurrence = { days: [0, 1, 2, 3, 4, 5, 6], start: w.start, end: w.end };
      const r = await post('/studio/publish', body);
      removeLocalDraft(localId);
      nav(`/m/activity/${r.cueId}?new=1`, { replace: true });
    } catch (e) {
      if (!(e instanceof ApiError)) {
        saveDraft();
      } else toast(e.message, 'error');
    } finally {
      setSending(false);
    }
  };
  const ready = [
    Boolean(data.source && (data.source === 'design' ? data.doc : data.mediaReady)),
    true,
    (data.targetCount || 0) > 0 && (data.when.mode !== 'override' || data.when.until),
    true,
  ][step];

  return (
    <div className="m-sheet">
      <header className="m-top">
        <button
          className="btn icon ghost"
          onClick={() => (step ? setStep(step - 1) : close())}
          aria-label={step ? 'Back' : 'Close'}
        >
          {step ? <ArrowLeft size={20} /> : <X size={20} />}
        </button>
        <div className="grow">
          <h1 style={{ fontSize: 19 }}>Quick Publish</h1>
          <div className="row gap-4 mt-4">
            {STEPS.map((s, i) => (
              <span key={s} style={{ flex: 1 }}>
                <span
                  style={{
                    display: 'block',
                    height: 4,
                    borderRadius: 4,
                    background: i <= step ? 'var(--blue)' : 'var(--line)',
                  }}
                />
                <span
                  className="tiny"
                  style={{
                    color: i === step ? 'var(--blue)' : 'var(--muted)',
                    fontWeight: i === step ? 700 : 500,
                  }}
                >
                  {s}
                </span>
              </span>
            ))}
          </div>
        </div>
        {data.source && (
          <button className="btn sm ghost" onClick={() => saveDraft()}>
            Save draft
          </button>
        )}
      </header>
      <div className="m-sheet-body">
        {step === 0 && <CreateStep data={data} set={set} online={online} />}
        {step === 1 && <PreviewStep data={data} online={online} />}
        {step === 2 && <TargetStep data={data} set={set} online={online} />}
        {step === 3 && (
          <SendStep
            data={data}
            set={set}
            items={items}
            targetBody={targetBody}
            online={online}
            title={title}
          />
        )}
      </div>
      <div className="m-sheet-foot">
        {step < 3 ? (
          <Button
            kind="primary"
            size="lg"
            style={{ flex: 1, justifyContent: 'center' }}
            disabled={!ready}
            onClick={() => setStep(step + 1)}
          >
            Next: {STEPS[step + 1]}
          </Button>
        ) : (
          <Button
            kind="primary"
            size="lg"
            icon={online ? Send : CloudOff}
            style={{ flex: 1, justifyContent: 'center' }}
            loading={sending}
            onClick={publish}
          >
            {online
              ? `Publish to ${plural(data.targetCount || 0, 'screen')}`
              : 'Save draft for later'}
          </Button>
        )}
      </div>
    </div>
  );
}

// Step 1: camera, gallery or a design; then the everyday edits (price, sold out, offer strip).
function CreateStep({ data, set, online }) {
  const designs = useApi(online ? '/studio/designs' : null);
  const camRef = useRef();
  const galRef = useRef();
  const [progress, setProgress] = useState(null);
  const toast = useToast();
  const [choosing, setChoosing] = useState(false);

  const upload = async (file) => {
    if (!file) return;
    if (!online)
      return toast(
        'You need a connection to upload a photo. Choose a design to edit offline.',
        'error',
      );
    setProgress(0);
    try {
      const r = await new Promise((resolve, reject) => {
        const fd = new FormData();
        fd.append('files', file);
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/studio/media');
        xhr.setRequestHeader('X-Requested-With', 'loopcue');
        xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(e.loaded / e.total);
        xhr.onload = () => {
          const b = JSON.parse(xhr.responseText || '{}');
          xhr.status < 300 ? resolve(b) : reject(new Error(b.error || 'Upload failed'));
        };
        xhr.onerror = () => reject(new Error('Upload failed. Check your connection.'));
        xhr.send(fd);
      });
      const m = r[0];
      set({
        source: 'media',
        mediaId: m.id,
        mediaKind: m.kind,
        label: m.name,
        title: data.title || m.name,
        mediaReady: m.status === 'ready',
        designId: null,
        doc: null,
      });
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setProgress(null);
    }
  };

  // Wait for conversion of an uploaded photo or video.
  useEffect(() => {
    if (data.source !== 'media' || data.mediaReady || !online) return;
    const t = setInterval(async () => {
      const list = await api('/studio/media').catch(() => null);
      const m = list?.find((x) => x.id === data.mediaId);
      if (m?.status === 'ready') set({ mediaReady: true, durationMs: m.duration_ms || undefined });
      if (m?.status === 'failed') {
        toast(m.error || "This file couldn't be converted", 'error');
        set({ source: null });
      }
    }, 1500);
    return () => clearInterval(t);
  }, [data.source, data.mediaId, data.mediaReady, online]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickDesign = (d) => {
    set({
      source: 'design',
      designId: d.id,
      doc: structuredClone(d.doc),
      label: d.name,
      title: d.name,
      mediaId: null,
    });
    setChoosing(false);
  };

  if (!data.source || choosing)
    return (
      <div className="col gap-16 mt-8">
        <h2 className="slab" style={{ fontSize: 22 }}>
          What do you want to show?
        </h2>
        <div className="m-tile-grid">
          <button className="m-tile" onClick={() => camRef.current.click()}>
            <span className="ic red">
              <Camera size={20} />
            </span>
            Camera
          </button>
          <button className="m-tile" onClick={() => galRef.current.click()}>
            <span className="ic blue">
              <ImageIcon size={20} />
            </span>
            Gallery
          </button>
          <button className="m-tile" onClick={() => setChoosing('design')}>
            <span className="ic violet">
              <LayoutTemplate size={20} />
            </span>
            Design
          </button>
        </div>
        <input
          ref={camRef}
          type="file"
          accept="image/*,video/*"
          capture="environment"
          hidden
          onChange={(e) => upload(e.target.files[0])}
        />
        <input
          ref={galRef}
          type="file"
          accept="image/*,video/*"
          hidden
          onChange={(e) => upload(e.target.files[0])}
        />
        {progress != null && (
          <div className="m-card" style={{ padding: 14 }}>
            <div className="small">Uploading… {Math.round(progress * 100)}%</div>
            <div className="bar mt-8">
              <span style={{ width: `${progress * 100}%` }} />
            </div>
          </div>
        )}
        <div>
          <div className="small muted" style={{ fontWeight: 650, marginBottom: 8 }}>
            {choosing ? 'Choose a design to edit' : 'Or start from one of your designs'}
          </div>
          {!online && !designs.data && (
            <Note icon={CloudOff}>
              Designs need a connection the first time. Open a saved draft from Home to keep editing
              offline.
            </Note>
          )}
          <div className="col gap-8">
            {(designs.data || []).map((d) => (
              <button
                key={d.id}
                className="m-card row"
                style={{ padding: 10, textAlign: 'left' }}
                onClick={() => pickDesign(d)}
              >
                <MiniDesign doc={d.doc} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650 }} className="ellipsis">
                    {d.name}
                  </div>
                  <div className="tiny muted">
                    {d.branch_name ? `Branch copy · ${d.branch_name}` : 'Head office design'}
                  </div>
                </div>
                <ChevronRight size={16} color="var(--muted)" />
              </button>
            ))}
          </div>
        </div>
      </div>
    );

  if (data.source === 'media')
    return (
      <div className="col gap-16 mt-8">
        <div className="m-card" style={{ overflow: 'hidden' }}>
          <div
            style={{
              aspectRatio: '16/9',
              background: '#0d1530',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            {data.mediaReady ? (
              data.mediaKind === 'video' ? (
                <video
                  src={fileUrl(`/api/studio/files/media/${data.mediaId}`)}
                  muted
                  playsInline
                  controls
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              ) : (
                <img
                  src={fileUrl(`/api/studio/files/thumb/${data.mediaId}`)}
                  alt=""
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: data.fit === 'fit' ? 'contain' : 'cover',
                  }}
                />
              )
            ) : (
              <div className="col" style={{ alignItems: 'center', color: '#fff' }}>
                <RefreshCw className="spin" />
                <div className="small">Preparing it for your screens…</div>
              </div>
            )}
          </div>
          <div style={{ padding: 14 }}>
            <Field label="Name">
              <Input value={data.title} onChange={(e) => set({ title: e.target.value })} />
            </Field>
            <div className="row mt-12 gap-6">
              {[
                ['fill', 'Fill the screen'],
                ['fit', 'Show it whole'],
              ].map(([v, l]) => (
                <button
                  key={v}
                  className={`chip ${(data.fit || 'fill') === v ? 'on' : ''}`}
                  onClick={() => set({ fit: v })}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
        </div>
        <Button kind="ghost" onClick={() => set({ source: null })}>
          Choose something else
        </Button>
      </div>
    );

  return <QuickEdits data={data} set={set} onChange={() => setChoosing(true)} />;
}

function MiniDesign({ doc }) {
  const t = doc?.theme || {};
  return (
    <span
      style={{
        width: 64,
        height: 36,
        borderRadius: 6,
        background: t.bg || '#f6efe6',
        border: '1px solid var(--line)',
        display: 'flex',
        overflow: 'hidden',
        flex: 'none',
      }}
    >
      <span style={{ flex: 2, background: t.accent || '#c8202a', opacity: 0.85 }} />
      <span style={{ flex: 1, background: t.panel || '#fff' }} />
    </span>
  );
}

// The everyday changes a manager makes from the floor.
function QuickEdits({ data, set, onChange }) {
  const doc = data.doc;
  const upd = (fn) => {
    const d = structuredClone(doc);
    fn(d);
    set({ doc: d });
  };
  const priceZones = doc.zones
    .map((z, i) => [z, i])
    .filter(([z]) => z.type === 'prices' || (z.type === 'text' && z.price_paise != null));
  return (
    <div className="col gap-14 mt-8">
      <div className="m-card row" style={{ padding: 12 }}>
        <MiniDesign doc={doc} />
        <div className="grow">
          <b>{data.label}</b>
          <div className="tiny muted">Make quick changes, then preview</div>
        </div>
        <button className="btn sm ghost" onClick={onChange}>
          Change
        </button>
      </div>
      <Field label="Name for this publish">
        <Input value={data.title} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      {priceZones.map(([z, zi]) =>
        z.type === 'text' ? (
          <div key={zi} className="m-card" style={{ padding: 14 }}>
            <div className="small muted" style={{ fontWeight: 650 }}>
              Offer price
            </div>
            <div className="row mt-8">
              <div className="grow" style={{ fontWeight: 650 }}>
                {z.title}
              </div>
              <PriceBox
                paise={z.price_paise}
                onChange={(p) => upd((d) => (d.zones[zi].price_paise = p))}
              />
            </div>
          </div>
        ) : (
          <div key={zi} className="m-card">
            <div className="small muted" style={{ fontWeight: 650, padding: '12px 14px 4px' }}>
              {z.heading || 'Prices'}
              {z.feedId ? ' · from your price feed' : ''}
            </div>
            {z.items.map((it, k) => (
              <div
                key={k}
                className="row"
                style={{
                  padding: '8px 14px',
                  borderTop: k ? '1px solid var(--line-2)' : 0,
                  opacity: it.sold_out ? 0.6 : 1,
                }}
              >
                <div className="grow" style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      textDecoration: it.sold_out ? 'line-through' : 'none',
                    }}
                    className="ellipsis"
                  >
                    {it.name}
                  </div>
                  <button
                    className={`chip mt-4 ${it.sold_out ? 'on' : ''}`}
                    style={{ padding: '3px 9px', fontSize: 11.5 }}
                    onClick={() => upd((d) => (d.zones[zi].items[k].sold_out = !it.sold_out))}
                  >
                    {it.sold_out ? 'Sold out' : 'Mark sold out'}
                  </button>
                </div>
                <PriceBox
                  paise={it.price_paise}
                  onChange={(p) => upd((d) => (d.zones[zi].items[k].price_paise = p))}
                />
              </div>
            ))}
          </div>
        ),
      )}
      <div className="m-card" style={{ padding: 14 }}>
        <div className="row">
          <div className="grow small muted" style={{ fontWeight: 650 }}>
            Offer strip along the bottom
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(doc.ticker?.enabled)}
              onChange={(e) =>
                upd((d) => (d.ticker = { ...(d.ticker || {}), enabled: e.target.checked }))
              }
            />{' '}
            Show
          </label>
        </div>
        {doc.ticker?.enabled && (
          <textarea
            className="input mt-8"
            rows={2}
            value={doc.ticker.text || ''}
            onChange={(e) => upd((d) => (d.ticker.text = e.target.value))}
            placeholder="e.g. Happy hours 4–6 pm · 20% off all cold coffees"
          />
        )}
      </div>
    </div>
  );
}

function PriceBox({ paise, onChange }) {
  const [v, setV] = useState(paise != null ? String(paise / 100) : '');
  return (
    <div className="input-group" style={{ width: 120, flex: 'none' }}>
      <span className="addon">₹</span>
      <input
        className="input money"
        inputMode="decimal"
        value={v}
        onChange={(e) => {
          const s = e.target.value.replace(/[^0-9.]/g, '');
          setV(s);
          if (s !== '' && !Number.isNaN(Number(s))) onChange(Math.round(Number(s) * 100));
        }}
      />
    </div>
  );
}

// Step 2: what it will look like on a landscape and a portrait screen.
function PreviewStep({ data, online }) {
  const [frames, setFrames] = useState({});
  const [err, setErr] = useState(null);
  useEffect(() => {
    if (data.source !== 'design' || !online) return;
    let live = true;
    setErr(null);
    Promise.all(
      [
        ['landscape', 1920, 1080],
        ['portrait', 1080, 1920],
      ].map(([k, width, height]) =>
        post('/studio/designs/preview', { doc: data.doc, width, height }).then((r) => [k, r]),
      ),
    )
      .then((rows) => live && setFrames(Object.fromEntries(rows)))
      .catch((e) => live && setErr(e.message));
    return () => {
      live = false;
    };
  }, [data.doc, data.source, online]);
  if (data.source === 'design' && !online)
    return (
      <Empty icon={CloudOff} title="Preview needs a connection">
        Your changes are safe. Save the draft and preview when you're back online.
      </Empty>
    );
  const pane = (k, w, h) => {
    const f = frames[k]?.frames?.[0];
    const src =
      data.source === 'media'
        ? fileUrl(`/api/studio/files/thumb/${data.mediaId}`)
        : f && fileUrl(f.url);
    return (
      <div
        className="col gap-6"
        style={{ alignItems: 'center', flex: k === 'landscape' ? 1.8 : 1 }}
      >
        <div className="screen-frame" style={{ padding: 5, borderRadius: 9, width: '100%' }}>
          <div
            className="glass"
            style={{
              aspectRatio: `${w}/${h}`,
              width: '100%',
              borderRadius: 4,
              display: 'grid',
              placeItems: 'center',
            }}
          >
            {src ? (
              <img
                src={src}
                alt=""
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: data.source === 'media' && data.fit === 'fit' ? 'contain' : 'cover',
                }}
              />
            ) : (
              <RefreshCw className="spin" color="#fff" size={18} />
            )}
          </div>
        </div>
        <div className="tiny muted">
          {k === 'landscape' ? 'Landscape' : 'Portrait'}
          {frames[k]?.bytes ? ` · ${bytes(frames[k].bytes)}` : ''}
        </div>
      </div>
    );
  };
  const warns = [
    ...(frames.landscape?.warnings || []),
    ...(frames.portrait?.warnings || []).map((w) => ({ ...w, text: `Portrait: ${w.text}` })),
  ];
  return (
    <div className="col gap-16 mt-8">
      <div className="row" style={{ alignItems: 'center' }}>
        <h2 className="slab grow" style={{ fontSize: 22 }}>
          Preview
        </h2>
        <span className="preview-label design" style={{ position: 'static' }}>
          Design preview
        </span>
      </div>
      <div className="row" style={{ alignItems: 'flex-end', gap: 12 }}>
        {pane('landscape', 16, 9)}
        {pane('portrait', 9, 16)}
      </div>
      {err && <Note tone="red">{err}</Note>}
      <Warnings list={warns} />
      <Note icon={Eye}>
        LoopCue lays the design out again for each screen's shape. After publishing you'll see what
        each screen reports it is actually playing.
      </Note>
    </div>
  );
}

// Step 3: which screens, and when.
function TargetStep({ data, set, online }) {
  const screens = useApi(online ? '/studio/screens' : null);
  const branches = useApi(online ? '/studio/branches' : null);
  const groups = useApi(online ? '/studio/groups' : null);
  const [scan, setScan] = useState(false);
  const [code, setCode] = useState('');
  const t = data.target;
  const setT = (patch) => set({ target: { ...t, ...patch } });
  const toggle = (k, v) =>
    setT({ [k]: t[k].includes(v) ? t[k].filter((x) => x !== v) : [...t[k], v] });
  const body = useMemo(
    () =>
      t.kind === 'all'
        ? { all: true }
        : t.kind === 'branches'
          ? { branchIds: t.branchIds }
          : t.kind === 'groups'
            ? { groupIds: t.groupIds }
            : { screenIds: t.screenIds, screenCodes: t.screenCodes },
    [t],
  );
  const [count, setCount] = useState(null);
  useEffect(() => {
    if (!online) return;
    let live = true;
    post('/studio/publish/targets', { target: body })
      .then((r) => {
        if (!live) return;
        setCount(r);
        const summary =
          t.kind === 'all'
            ? 'Whole chain'
            : t.kind === 'branches'
              ? `${plural(t.branchIds.length, 'outlet')}`
              : t.kind === 'groups'
                ? `${plural(t.groupIds.length, 'group')}`
                : t.screenCodes.length
                  ? 'Scanned and chosen screens'
                  : 'Chosen screens';
        set({ targetCount: r.count, targetSummary: summary });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [body, online]); // eslint-disable-line react-hooks/exhaustive-deps
  const addCode = (c) => {
    const v = String(c || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    if (v && !t.screenCodes.includes(v))
      setT({ kind: 'screens', screenCodes: [...t.screenCodes, v] });
    setCode('');
  };
  const pad = (n) => String(n).padStart(2, '0');
  const later = (h) => {
    const d = new Date(Date.now() + h * 3600000);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const w = data.when;
  const setW = (patch) => set({ when: { ...w, ...patch } });
  if (!online)
    return (
      <Empty icon={CloudOff} title="Choosing screens needs a connection">
        Save the draft now and finish when you're back online.
      </Empty>
    );
  return (
    <div className="col gap-16 mt-8">
      <h2 className="slab" style={{ fontSize: 22 }}>
        Which screens?
      </h2>
      <button
        className="m-card row"
        style={{
          padding: 14,
          textAlign: 'left',
          borderColor: 'var(--blue)',
          background: 'var(--blue-50)',
        }}
        onClick={() => setScan(true)}
      >
        <span
          className="ic blue"
          style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center' }}
        >
          <ScanLine size={20} />
        </span>
        <div className="grow">
          <b>Scan the screen in front of you</b>
          <div className="tiny muted">
            Point the camera at the QR code a screen shows when you tap Identify
          </div>
        </div>
      </button>
      <div className="row gap-6 wrap">
        {[
          ['screens', 'Screens', Monitor],
          ['branches', 'Outlets', Store],
          ['groups', 'Groups', Layers],
          ['all', 'Everywhere', MapPin],
        ].map(([k, l, I]) => (
          <button
            key={k}
            className={`chip ${t.kind === k ? 'on' : ''}`}
            onClick={() => setT({ kind: k })}
          >
            <I size={14} /> {l}
          </button>
        ))}
      </div>
      {t.kind === 'screens' && (
        <div className="m-card">
          {t.screenCodes.map((c) => (
            <div key={c} className="list-item" style={{ padding: '10px 14px' }}>
              <QrCode size={16} color="var(--blue)" />
              <span className="grow">
                Scanned <b>{c}</b>{' '}
                {screens.data?.find((s) => s.code === c)?.name
                  ? `· ${screens.data.find((s) => s.code === c).name}`
                  : ''}
              </span>
              <button
                className="btn icon ghost"
                onClick={() => setT({ screenCodes: t.screenCodes.filter((x) => x !== c) })}
                aria-label="Remove"
              >
                <X size={15} />
              </button>
            </div>
          ))}
          {(screens.data || [])
            .filter((s) => !t.screenCodes.includes(s.code))
            .map((s) => (
              <label key={s.id} className="list-item" style={{ padding: '10px 14px' }}>
                <input
                  type="checkbox"
                  checked={t.screenIds.includes(s.id)}
                  onChange={() => toggle('screenIds', s.id)}
                  style={{ width: 20, height: 20, accentColor: 'var(--blue)' }}
                />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }} className="ellipsis">
                    {s.name}
                  </div>
                  <div className="tiny muted">
                    {s.branch_name} · {s.orientation} ·{' '}
                    {s.status.online ? 'online' : `offline, last seen ${ago(s.last_seen_at)}`}
                  </div>
                </div>
                <span
                  className="dot"
                  style={{ color: s.status.online ? 'var(--green)' : 'var(--red)' }}
                />
              </label>
            ))}
        </div>
      )}
      {t.kind === 'branches' && (
        <div className="row wrap gap-6">
          {(branches.data || []).map((b) => (
            <button
              key={b.id}
              className={`chip ${t.branchIds.includes(b.id) ? 'on' : ''}`}
              onClick={() => toggle('branchIds', b.id)}
            >
              {b.name}
            </button>
          ))}
        </div>
      )}
      {t.kind === 'groups' && (
        <div className="row wrap gap-6">
          {(groups.data || []).map((g) => (
            <button
              key={g.id}
              className={`chip ${t.groupIds.includes(g.id) ? 'on' : ''}`}
              onClick={() => toggle('groupIds', g.id)}
            >
              {g.name} · {g.screens}
            </button>
          ))}
        </div>
      )}

      <h2 className="slab mt-8" style={{ fontSize: 22 }}>
        When?
      </h2>
      <div className="col gap-8">
        {[
          ['now', 'Now', 'Replaces what is playing', Zap],
          ['override', 'Now, for a while', 'Then the usual schedule comes back', Sparkles],
          ['schedule', 'Every day at set times', 'e.g. breakfast or lunch', Clock],
        ].map(([k, l, d, I]) => (
          <button
            key={k}
            className={`choice ${w.mode === k ? 'on' : ''}`}
            onClick={() =>
              setW({ mode: k, until: k === 'override' && !w.until ? later(2) : w.until })
            }
          >
            <I size={18} color="var(--blue)" />
            <div>
              <b>{l}</b>
              <span>{d}</span>
            </div>
          </button>
        ))}
      </div>
      {w.mode === 'override' && (
        <Field label="Until">
          <input
            className="input"
            type="datetime-local"
            value={w.until}
            onChange={(e) => setW({ until: e.target.value })}
          />
          <div className="row gap-6 mt-8">
            {[1, 2, 4, 8].map((h) => (
              <button key={h} className="chip" onClick={() => setW({ until: later(h) })}>
                {h} h
              </button>
            ))}
          </div>
        </Field>
      )}
      {w.mode === 'schedule' && (
        <div className="row gap-8">
          <Field label="From">
            <Input type="time" value={w.start} onChange={(e) => setW({ start: e.target.value })} />
          </Field>
          <Field label="Until">
            <Input type="time" value={w.end} onChange={(e) => setW({ end: e.target.value })} />
          </Field>
        </div>
      )}
      <div className="m-card row" style={{ padding: 14 }}>
        <div className="amount big">{count ? count.count : '…'}</div>
        <div className="grow">
          <b>{count ? plural(count.count, 'screen') : 'Counting'}</b>
          <div className="tiny muted">
            {count
              ? `${count.screens.filter((s) => !s.online).length} offline: they get it when they reconnect`
              : ''}
          </div>
        </div>
      </div>
      {count?.outsideScope > 0 && (
        <Note tone="red">
          {plural(count.outsideScope, 'screen')} outside your outlet will be left out.
        </Note>
      )}
      {scan && (
        <Scanner
          onClose={() => setScan(false)}
          onCode={(text) => {
            const m = text.match(/\/s\/([A-Z0-9]+)/i) || text.match(/^([A-Z]{2,4}\d{2,4})$/i);
            if (m) addCode(m[1]);
            setScan(false);
          }}
          manual={
            <div className="row gap-6">
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Or type the code, e.g. CPM101"
              />
              <Button
                kind="primary"
                disabled={!code}
                onClick={() => {
                  addCode(code);
                  setScan(false);
                }}
              >
                Add
              </Button>
            </div>
          }
        />
      )}
    </div>
  );
}

// Camera QR scanner (BarcodeDetector where the browser has it), with a typed-code fallback.
function Scanner({ onClose, onCode, manual, title = 'Scan the QR code on the screen' }) {
  const video = useRef();
  const [msg, setMsg] = useState('Starting camera…');
  useEffect(() => {
    let stream;
    let stop = false;
    (async () => {
      if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
        setMsg("This browser can't scan QR codes. Type the code shown on the screen instead.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        video.current.srcObject = stream;
        await video.current.play();
        setMsg('Point at the QR code');
        const det = new window.BarcodeDetector({ formats: ['qr_code'] });
        const tick = async () => {
          if (stop) return;
          const codes = await det.detect(video.current).catch(() => []);
          if (codes[0]?.rawValue) return onCode(codes[0].rawValue);
          setTimeout(tick, 250);
        };
        tick();
      } catch {
        setMsg('Camera not available. Type the code shown on the screen instead.');
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="m-sheet" style={{ zIndex: 90, background: '#0b1230', color: '#fff' }}>
      <header className="m-top" style={{ background: 'transparent', color: '#fff' }}>
        <button
          className="btn icon ghost"
          style={{ color: '#fff' }}
          onClick={onClose}
          aria-label="Close"
        >
          <X size={20} />
        </button>
        <h1 style={{ fontSize: 18, color: '#fff' }}>{title}</h1>
      </header>
      <div className="m-sheet-body col gap-16" style={{ alignItems: 'center' }}>
        <div
          style={{
            width: '100%',
            aspectRatio: '1',
            borderRadius: 20,
            overflow: 'hidden',
            background: '#000',
            position: 'relative',
          }}
        >
          <video
            ref={video}
            muted
            playsInline
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
          <div
            style={{
              position: 'absolute',
              inset: '18%',
              border: '3px solid rgba(255,255,255,.85)',
              borderRadius: 18,
            }}
          />
        </div>
        <div className="small" style={{ opacity: 0.85, textAlign: 'center' }}>
          {msg}
        </div>
        <div
          style={{
            width: '100%',
            background: '#fff',
            borderRadius: 14,
            padding: 12,
            color: 'var(--navy)',
          }}
        >
          {manual}
        </div>
      </div>
    </div>
  );
}

// Step 4: final check with download size, then publish.
function SendStep({ data, items, targetBody, online, title }) {
  const [est, setEst] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    if (!online) return;
    post('/studio/publish/estimate', { items: items(), target: targetBody() })
      .then(setEst)
      .catch((e) => setErr(e.message));
  }, [online]); // eslint-disable-line react-hooks/exhaustive-deps
  const w = data.when;
  const when =
    w.mode === 'now'
      ? 'Now, until you change it'
      : w.mode === 'override'
        ? `Now, until ${new Date(w.until).toLocaleString('en-IN', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })}`
        : `Every day ${w.start}–${w.end}`;
  const warns = est
    ? [...new Map(est.screens.flatMap((s) => s.warnings.map((x) => [x.text, x]))).values()]
    : [];
  return (
    <div className="col gap-14 mt-8">
      <h2 className="slab" style={{ fontSize: 22 }}>
        Ready to send
      </h2>
      <div className="m-card">
        {[
          ['What', title],
          ['Where', `${data.targetSummary || ''} · ${plural(data.targetCount || 0, 'screen')}`],
          ['When', when],
          [
            'Download',
            est
              ? est.totalDownloadBytes
                ? `${bytes(est.totalDownloadBytes)} in total`
                : 'Nothing new: already on the players'
              : online
                ? 'Working it out…'
                : '—',
          ],
        ].map(([k, v]) => (
          <div
            key={k}
            className="row"
            style={{
              padding: '12px 14px',
              borderTop: k === 'What' ? 0 : '1px solid var(--line-2)',
            }}
          >
            <span className="small muted" style={{ width: 80 }}>
              {k}
            </span>
            <b className="grow">{v}</b>
          </div>
        ))}
      </div>
      {est && (
        <div className="row gap-8" style={{ overflowX: 'auto', paddingBottom: 4 }}>
          {est.screens.map((s) => (
            <div
              key={s.screenId}
              style={{ flex: 'none', width: s.orientation === 'portrait' ? 70 : 150 }}
            >
              <div className="screen-frame" style={{ padding: 4, borderRadius: 7 }}>
                <div
                  className="glass"
                  style={{ aspectRatio: `${s.width}/${s.height}`, borderRadius: 3 }}
                >
                  {s.preview[0] && <img src={fileUrl(s.preview[0].url)} alt="" />}
                </div>
              </div>
              <div className="tiny ellipsis mt-4" style={{ fontWeight: 600 }}>
                {s.name}
              </div>
            </div>
          ))}
        </div>
      )}
      {err && <Note tone="red">{err}</Note>}
      <Warnings list={warns} />
      {!online && (
        <Note icon={CloudOff}>
          You're offline. This will be saved as a draft; publish it from Home when you're back
          online.
        </Note>
      )}
    </div>
  );
}

// ---------- track a publish ----------
function MTrack() {
  const { id } = useParams();
  const { me } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { data, error, reload } = useApi(`/studio/cues/${id}`, { poll: 3000, deps: [id] });
  const [busy, run] = useAction();
  if (error) return <Empty title="Couldn't load this publish">{error.message}</Empty>;
  if (!data)
    return (
      <>
        <MTop title="Tracking" back="/m/activity" />
        <div className="m-body">
          <div className="skeleton" style={{ height: 120 }} />
        </div>
      </>
    );
  const { cue, targets } = data;
  const by = (s) => targets.filter((t) => t.state === s).length;
  const done = by('playing') + by('saved');
  const failed = by('failed');
  const canPub = canDo(me, 'publish');
  return (
    <>
      <MTop
        title={cue.title}
        sub={`${cue.target_summary || ''} · ${fmtDateTime(cue.created_at)}`}
        back="/m/activity"
      />
      <div className="m-body">
        {params.get('new') && cue.status === 'active' && (
          <div
            className="m-card row"
            style={{ padding: 14, borderColor: 'var(--green)', background: 'var(--green-50)' }}
          >
            <CheckCircle2 color="var(--green)" />
            <div className="grow small">
              <b>Published.</b> Screens are collecting it now. You can leave this page; delivery
              carries on.
            </div>
          </div>
        )}
        {cue.status === 'pending_approval' && (
          <div className="m-card" style={{ padding: 14, borderColor: 'var(--violet)' }}>
            <div className="row">
              <BadgeCheck color="var(--violet)" />
              <b className="grow">Waiting for head-office approval</b>
            </div>
            <div className="small muted mt-4">
              Nothing goes to the screens until it is approved.
            </div>
            {canDo(me, 'approve') && (
              <div className="row mt-12">
                <Button
                  kind="primary"
                  size="sm"
                  loading={busy === 'ap'}
                  onClick={() =>
                    run('ap', () => post(`/studio/cues/${cue.id}/approve`), 'Approved').then(reload)
                  }
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  loading={busy === 'rj'}
                  onClick={() =>
                    run('rj', () => post(`/studio/cues/${cue.id}/reject`), 'Rejected').then(reload)
                  }
                >
                  Reject
                </Button>
              </div>
            )}
          </div>
        )}
        <div className="m-card" style={{ padding: 16 }}>
          <div className="row">
            <div className="grow">
              <div className="amount big">
                {done}/{targets.length}
              </div>
              <div className="small muted">screens ready or playing</div>
            </div>
            {failed > 0 && <span className="pill red">{failed} failed</span>}
          </div>
          <div className="bar mt-12" style={{ height: 8 }}>
            <span
              style={{
                width: `${targets.length ? (100 * done) / targets.length : 0}%`,
                background: 'var(--green)',
              }}
            />
          </div>
        </div>
        <div className="m-card">
          {targets.map((t) => (
            <Link
              key={t.screen_id}
              to={`/m/screens/${t.screen_id}`}
              className="list-item"
              style={{ padding: '12px 14px', alignItems: 'flex-start' }}
            >
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row">
                  <b className="grow ellipsis">{t.name}</b>
                  <CueState state={t.state} />
                </div>
                <div className="mt-4">
                  <StateTrack state={t.state} />
                </div>
                <div className="tiny muted mt-4">{t.detail}</div>
                <div
                  className="tiny mt-4"
                  style={{ color: t.online ? 'var(--green)' : 'var(--red)', fontWeight: 600 }}
                >
                  {t.online
                    ? 'Online'
                    : `Offline · last contact ${t.last_seen_at ? fmtDateTime(t.last_seen_at) : 'never'}`}
                </div>
              </div>
            </Link>
          ))}
        </div>
        {canPub && (
          <div className="col gap-8">
            {failed > 0 && (
              <Button
                icon={RefreshCw}
                loading={busy === 'retry'}
                onClick={() =>
                  run(
                    'retry',
                    () => post(`/studio/cues/${cue.id}/retry`),
                    (r) => `Retrying ${plural(r.retried, 'screen')}`,
                  ).then(reload)
                }
              >
                Retry failed screens
              </Button>
            )}
            <Button
              icon={RotateCcw}
              loading={busy === 'restore'}
              onClick={() =>
                run(
                  'restore',
                  () => post(`/studio/cues/${cue.id}/restore`, { via: 'mobile' }),
                  'Restored',
                ).then((r) => r && nav(`/m/activity/${r.cueId}?new=1`, { replace: true }))
              }
            >
              Publish this version again
            </Button>
            {cue.status === 'active' && (
              <Button
                kind="danger"
                icon={X}
                loading={busy === 'stop'}
                onClick={() =>
                  confirm('Stop this on every screen?') &&
                  run('stop', () => post(`/studio/cues/${cue.id}/stop`), 'Stopped').then(reload)
                }
              >
                Stop
              </Button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

function MActivity() {
  const { data } = useApi('/studio/cues?limit=40', { poll: 15000 });
  return (
    <>
      <MTop title="Activity" sub="Everything published, newest first" />
      <div className="m-body">
        <div className="m-card">
          {data ? (
            data.map((c) => <CueRow key={c.id} c={c} />)
          ) : (
            <div className="skeleton" style={{ height: 160 }} />
          )}
          {data && !data.length && <Empty title="Nothing published yet" />}
        </div>
      </div>
    </>
  );
}

// ---------- screens ----------
function MThumb({ id, portrait, height = 64 }) {
  const { data } = useApi(`/studio/screens/${id}/preview`, { deps: [id] });
  const f = data?.frames?.[0];
  const w = portrait ? height * 0.5625 : height * 1.778;
  return (
    <div className="screen-frame" style={{ padding: 3, borderRadius: 6, flex: 'none' }}>
      <div className="glass" style={{ width: w, height, borderRadius: 3 }}>
        {f && f.type !== 'video' && <img src={fileUrl(f.url)} alt="" loading="lazy" />}
      </div>
    </div>
  );
}

function MScreens() {
  const { me } = useAuth();
  const { data, reload } = useApi('/studio/screens', { poll: 20000 });
  const [params, setParams] = useSearchParams();
  const pairCode = params.get('pair');
  const canPair = canDo(me, 'screens.manage') || me.user.role === 'branch_manager';
  const groups = useMemo(() => {
    const m = new Map();
    for (const s of data || []) {
      const k = s.branch_name || 'No outlet';
      m.set(k, [...(m.get(k) || []), s]);
    }
    return [...m];
  }, [data]);
  return (
    <>
      <MTop
        title="Screens"
        sub={data ? `${data.filter((s) => s.status.online).length} of ${data.length} online` : ''}
        right={
          canPair && (
            <Button size="sm" icon={Plus} onClick={() => setParams({ pair: '' })}>
              Pair
            </Button>
          )
        }
      />
      <div className="m-body">
        {groups.map(([b, list]) => (
          <div key={b}>
            <div className="small muted" style={{ fontWeight: 650, margin: '4px 2px 8px' }}>
              <Store size={13} style={{ verticalAlign: -2 }} /> {b}
            </div>
            <div className="m-card">
              {list.map((s) => (
                <Link
                  key={s.id}
                  to={`/m/screens/${s.id}`}
                  className="list-item"
                  style={{ padding: '10px 12px' }}
                >
                  <MThumb id={s.id} portrait={s.orientation === 'portrait'} height={48} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 650 }} className="ellipsis">
                      {s.name}
                    </div>
                    <div className="tiny muted ellipsis">
                      {s.status.online
                        ? s.nowPlaying?.title || 'Evergreen'
                        : `Last seen ${ago(s.last_seen_at)}`}
                    </div>
                  </div>
                  <span className={`pill sm ${s.status.online ? 'green' : 'red'}`}>
                    {s.status.online ? 'Online' : 'Offline'}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        ))}
        {data && !data.length && <Empty icon={MonitorPlay} title="No screens yet" />}
      </div>
      {pairCode != null && (
        <PairSheet
          initial={pairCode}
          onClose={() => setParams({})}
          onDone={() => {
            setParams({});
            reload();
          }}
        />
      )}
    </>
  );
}

function PairSheet({ initial, onClose, onDone }) {
  const branches = useApi('/studio/branches');
  const toast = useToast();
  const [f, setF] = useState({
    code: initial || '',
    name: '',
    branchId: '',
    orientation: 'landscape',
  });
  const [scan, setScan] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  useEffect(() => {
    if (branches.data?.length === 1 && !f.branchId)
      setF((x) => ({ ...x, branchId: branches.data[0].id }));
  }, [branches.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = async () => {
    setBusy(true);
    try {
      setDone(
        await post('/studio/screens/pair', {
          ...f,
          branchId: f.branchId || null,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      );
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="m-sheet">
      <MTop
        title="Pair a screen"
        right={
          <button className="btn icon ghost" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        }
      />
      <div className="m-sheet-body col gap-14">
        {done ? (
          <div className="m-card" style={{ padding: 18, textAlign: 'center' }}>
            <CheckCircle2 size={36} color="var(--green)" />
            <h2 className="slab mt-8">Paired</h2>
            <p className="small ink2 mt-4">
              {done.player.model || 'Player'} ·{' '}
              {done.player.ramMb ? `${done.player.ramMb} MB memory` : ''} ·{' '}
              {done.player.storageFreeMb ? `${done.player.storageFreeMb} MB free` : ''}
            </p>
            <span className="pill blue mt-8">{done.tier} player</span>
          </div>
        ) : (
          <>
            <button
              className="m-card row"
              style={{ padding: 14, textAlign: 'left' }}
              onClick={() => setScan(true)}
            >
              <ScanLine size={22} color="var(--blue)" />
              <div className="grow">
                <b>Scan the QR code on the screen</b>
                <div className="tiny muted">Or type the 6-letter code below</div>
              </div>
            </button>
            <Field label="Pairing code">
              <Input
                value={f.code}
                onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })}
                placeholder="e.g. K7Q2MX"
                style={{ fontSize: 22, letterSpacing: 4, fontWeight: 700, textAlign: 'center' }}
              />
            </Field>
            <Field label="Screen name">
              <Input
                value={f.name}
                onChange={(e) => setF({ ...f, name: e.target.value })}
                placeholder="e.g. Counter menu left"
              />
            </Field>
            <Field label="Outlet">
              <Select
                value={f.branchId}
                onChange={(e) => setF({ ...f, branchId: e.target.value })}
                options={[
                  ['', 'Choose an outlet'],
                  ...(branches.data || []).map((b) => [b.id, b.name]),
                ]}
              />
            </Field>
            <div className="row gap-6">
              {[
                ['landscape', 'Landscape', Monitor],
                ['portrait', 'Portrait', MonitorSmartphone],
              ].map(([k, l, I]) => (
                <button
                  key={k}
                  className={`chip ${f.orientation === k ? 'on' : ''}`}
                  onClick={() => setF({ ...f, orientation: k })}
                >
                  <I size={14} /> {l}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="m-sheet-foot">
        {done ? (
          <Button
            kind="primary"
            size="lg"
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={onDone}
          >
            Done
          </Button>
        ) : (
          <Button
            kind="primary"
            size="lg"
            style={{ flex: 1, justifyContent: 'center' }}
            loading={busy}
            disabled={f.code.length < 6 || !f.name}
            onClick={go}
          >
            Pair screen
          </Button>
        )}
      </div>
      {scan && (
        <Scanner
          title="Scan the pairing QR"
          onClose={() => setScan(false)}
          onCode={(text) => {
            const m = text.match(/code=([A-Z0-9]+)/i);
            if (m) setF((x) => ({ ...x, code: m[1].toUpperCase() }));
            setScan(false);
          }}
          manual={
            <div className="small">
              Can't scan? Close this and type the code shown on the screen.
            </div>
          }
        />
      )}
    </div>
  );
}

function MScreen() {
  const { id } = useParams();
  const { me } = useAuth();
  const { data, reload } = useApi(`/studio/screens/${id}`, { poll: 10000, deps: [id] });
  const preview = useApi(`/studio/screens/${id}/preview`, { poll: 30000, deps: [id] });
  const [view, setView] = useState('design');
  const [busy, run] = useAction();
  if (!data)
    return (
      <>
        <MTop title="Screen" back="/m/screens" />
        <div className="m-body">
          <div className="skeleton" style={{ height: 200 }} />
        </div>
      </>
    );
  const s = data.screen;
  const caps = s.capabilities || {};
  const portrait = s.orientation === 'portrait';
  const p = preview.data;
  const f = p?.frames?.[0];
  const src =
    view === 'capture' ? p?.lastCapture && fileUrl(p.lastCapture.url) : f && fileUrl(f.url);
  const label =
    view === 'capture'
      ? p?.lastCapture
        ? `Last-known capture · ${fmtDateTime(p.lastCapture.capturedAt)}`
        : 'No capture yet'
      : view === 'reported'
        ? 'Player-reported playback'
        : 'Design preview';
  const cmd = (c) =>
    run(
      c,
      () => post(`/studio/screens/${s.id}/command`, { command: c }),
      (r) => r.message,
    ).then(reload);
  return (
    <>
      <MTop title={s.name} sub={`${s.branch_name || 'No outlet'} · ${s.code}`} back="/m/screens" />
      <div className="m-body">
        <div className="m-card" style={{ padding: 14 }}>
          <div style={{ display: 'grid', placeItems: 'center' }}>
            <div
              className="screen-frame"
              style={{ padding: 6, borderRadius: 10, width: portrait ? '55%' : '100%' }}
            >
              <div
                className="glass"
                style={{
                  aspectRatio: `${s.width}/${s.height}`,
                  borderRadius: 4,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {view === 'reported' ? (
                  <div className="col" style={{ color: '#fff', padding: 14, textAlign: 'center' }}>
                    <b>{s.last_playback?.creative || 'No report yet'}</b>
                    <span className="tiny" style={{ opacity: 0.75 }}>
                      {s.last_playback?.at ? `reported ${ago(s.last_playback.at)}` : ''}
                    </span>
                  </div>
                ) : src ? (
                  <img src={src} alt="" />
                ) : (
                  <span className="tiny" style={{ color: '#fff', opacity: 0.7 }}>
                    {view === 'capture' ? 'No capture yet' : 'Evergreen fallback'}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div
            className={`preview-label ${view === 'capture' ? 'capture' : view === 'reported' ? 'reported' : 'design'} mt-8`}
            style={{ position: 'static', display: 'inline-flex' }}
          >
            {label}
          </div>
          <div className="seg mt-8" style={{ width: '100%' }}>
            {[
              ['design', 'Preview'],
              ['reported', 'Reported'],
              ['capture', 'Capture'],
            ].map(([v, l]) => (
              <button
                key={v}
                className={view === v ? 'on' : ''}
                style={{ flex: 1 }}
                onClick={() => setView(v)}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="m-card row" style={{ padding: 14 }}>
          <span
            className="dot"
            style={{ color: s.status.online ? 'var(--green)' : 'var(--red)' }}
          />
          <div className="grow">
            <b>{s.status.online ? 'Online' : 'Offline'}</b>
            <div className="tiny muted">
              Last contact {s.last_seen_at ? fmtDateTime(s.last_seen_at) : 'never'} ·{' '}
              {s.status.issues.join(' · ') || 'no issues'}
            </div>
          </div>
        </div>
        <div className="m-tile-grid">
          <button
            className="m-tile"
            disabled={!s.player_id || busy}
            onClick={() => cmd('identify')}
          >
            <span className="ic blue">
              <QrCode size={19} />
            </span>
            Identify
          </button>
          <button
            className="m-tile"
            disabled={!caps.capture || busy}
            style={{ opacity: caps.capture ? 1 : 0.45 }}
            onClick={() => cmd('capture')}
          >
            <span className="ic violet">
              <Camera size={19} />
            </span>
            Capture
          </button>
          <button className="m-tile" disabled={!s.player_id || busy} onClick={() => cmd('resync')}>
            <span className="ic green">
              <RefreshCw size={19} />
            </span>
            Re-sync
          </button>
          {caps.remoteRestart && (
            <button
              className="m-tile"
              disabled={busy}
              onClick={() => confirm('Restart this player?') && cmd('restart')}
            >
              <span className="ic amber">
                <RotateCw size={19} />
              </span>
              Restart
            </button>
          )}
          {canDo(me, 'publish') && (
            <Link className="m-tile" to={`/m/publish?screen=${s.code}`}>
              <span className="ic red">
                <Zap size={19} />
              </span>
              Publish here
            </Link>
          )}
        </div>
        <div className="m-card">
          <div style={{ padding: '12px 14px 4px', fontWeight: 650 }}>Publish history</div>
          {data.deliveries.slice(0, 10).map((d) => (
            <Link
              key={d.cue_id}
              to={`/m/activity/${d.cue_id}`}
              className="list-item"
              style={{ padding: '10px 14px' }}
            >
              <div className="grow" style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }} className="ellipsis">
                  {d.title}
                </div>
                <div className="tiny muted">{fmtDateTime(d.published_at)}</div>
              </div>
              <CueState state={d.state} />
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}

// ---------- account and bills ----------
function MAccount() {
  const { me, logout } = useAuth();
  const toast = useToast();
  const billing = useApi(canDo(me, 'billing.own') ? '/my/billing' : null);
  const inbox = useApi(me.user.contactId ? '/my/inbox' : null);
  const [paying, setPaying] = useState(null);
  const [openMsg, setOpenMsg] = useState(null);
  const payNow = async (inv) => {
    setPaying(inv.id);
    try {
      const r = await post(`/my/invoices/${inv.id}/checkout`);
      window.location.href = r.payUrl;
    } catch (e) {
      toast(e.message, 'error');
      setPaying(null);
    }
  };
  const open = (billing.data?.invoices || []).filter(
    (i) => i.balance_paise > 0 && i.status !== 'void',
  );
  const due = open.reduce((s, i) => s + i.balance_paise, 0);
  return (
    <>
      <MTop title="Account" />
      <div className="m-body">
        <div className="m-card row" style={{ padding: 14 }}>
          <Avatar name={me.user.name} />
          <div className="grow">
            <b>{me.user.name}</b>
            <div className="tiny muted">
              {me.user.roleLabel || me.user.role} · {me.user.orgName}
            </div>
          </div>
        </div>
        {billing.data && (
          <>
            <div
              className="m-hero"
              style={{ background: due ? 'linear-gradient(140deg,#8f1820,#c8202a)' : undefined }}
            >
              <div className="small" style={{ opacity: 0.85 }}>
                Balance due
              </div>
              <h2 style={{ fontSize: 30 }}>{rupees(due)}</h2>
              <div className="small" style={{ opacity: 0.85 }}>
                {due ? `${plural(open.length, 'invoice')} open` : 'All paid. Thank you!'}
              </div>
              {open[0] && (
                <button
                  className="btn lg mt-12"
                  style={{
                    background: '#fff',
                    color: 'var(--red)',
                    width: '100%',
                    justifyContent: 'center',
                    fontWeight: 700,
                  }}
                  disabled={paying}
                  onClick={() =>
                    payNow([...open].sort((a, b) => a.due_date.localeCompare(b.due_date))[0])
                  }
                >
                  <CreditCard size={18} /> Pay Now
                </button>
              )}
            </div>
            <div className="m-card">
              <div style={{ padding: '12px 14px 4px', fontWeight: 650 }}>Invoices</div>
              {billing.data.invoices.map((i) => (
                <div key={i.id} className="list-item" style={{ padding: '10px 14px' }}>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{i.number}</div>
                    <div className="tiny muted ellipsis">
                      {i.subscription_name} · due {fmtDate(i.due_date)}
                    </div>
                    <div className="mt-4">
                      <InvoiceStatus inv={i} today={billing.data.today} />
                    </div>
                  </div>
                  <div className="col" style={{ alignItems: 'flex-end', gap: 6 }}>
                    <b className="amount">{rupees(i.balance_paise || i.total_paise)}</b>
                    {i.balance_paise > 0 ? (
                      <Button
                        size="sm"
                        kind="primary"
                        loading={paying === i.id}
                        onClick={() => payNow(i)}
                      >
                        Pay
                      </Button>
                    ) : (
                      <a className="small" href={`/pay/${i.pay_token}`}>
                        View
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        {inbox.data?.length > 0 && (
          <div className="m-card">
            <div style={{ padding: '12px 14px 4px', fontWeight: 650 }}>Reminders & receipts</div>
            {inbox.data.slice(0, 8).map((m) => (
              <div key={m.id}>
                <button
                  className="list-item"
                  style={{ padding: '10px 14px', width: '100%', textAlign: 'left' }}
                  onClick={() => {
                    setOpenMsg(openMsg === m.id ? null : m.id);
                    if (!m.read_at) post(`/my/inbox/${m.id}/read`).then(inbox.reload);
                  }}
                >
                  <Bell size={15} color={m.read_at ? 'var(--muted)' : 'var(--red)'} />
                  <span className="grow" style={{ fontWeight: m.read_at ? 500 : 700 }}>
                    {m.subject}
                  </span>
                  <span className="tiny muted">{ago(m.created_at)}</span>
                </button>
                {openMsg === m.id && (
                  <div className="msg-body" style={{ margin: '0 14px 12px' }}>
                    {m.body}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        <div className="m-card">
          {canDo(me, 'publish') && (
            <Link to="/studio" className="list-item" style={{ padding: '12px 14px' }}>
              <Monitor size={17} />
              <span className="grow">Open the web studio</span>
              <ChevronRight size={16} color="var(--muted)" />
            </Link>
          )}
          <button
            className="list-item"
            style={{ padding: '12px 14px', width: '100%', color: 'var(--red)' }}
            onClick={logout}
          >
            <LogOut size={17} />
            <span className="grow" style={{ textAlign: 'left' }}>
              Sign out
            </span>
          </button>
        </div>
        <div className="tiny muted" style={{ textAlign: 'center' }}>
          LoopCue by BrainADZ Live · From Vision to Visibility
        </div>
      </div>
    </>
  );
}
