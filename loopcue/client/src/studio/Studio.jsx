// Client web studio: screens, content, publishing, activity, billing and modules.
import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  BadgeCheck,
  BarChart3,
  Boxes,
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  CreditCard,
  Image,
  LayoutDashboard,
  LayoutTemplate,
  ListVideo,
  MonitorPlay,
  MonitorSmartphone,
  Puzzle,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import Shell from '../Shell.jsx';
import { ago, fileUrl, getActingOrg, plural, post, rupees, setActingOrg } from '../api.js';
import {
  Button,
  Card,
  CueState,
  Empty,
  ErrorState,
  Loading,
  MODE_LABEL,
  PageHead,
  ScreenStatus,
  canDo,
  useAction,
  useApi,
  useAuth,
} from '../ui.jsx';
import { Screens, ScreenDetail } from './Screens.jsx';
import { Library, Loops } from './Content.jsx';
import { Designs, DesignEditor } from './Editor.jsx';
import { Publish, ActivityList, CueDetail } from './Publish.jsx';
import { Billing, ProofOfPlay } from './Account.jsx';
import { Modules } from './Modules.jsx';

export default function Studio() {
  const { me } = useAuth();
  const [params] = useSearchParams();
  const staff = me.user.staff;
  const [org, setOrg] = useState(() => {
    if (!staff) return null;
    const o = params.get('org') || sessionStorage.getItem('lc_acting_org');
    if (o) setActingOrg(o);
    return o;
  });
  useEffect(() => {
    const o = params.get('org');
    if (staff && o && o !== org) {
      setActingOrg(o);
      sessionStorage.setItem('lc_acting_org', o);
      setOrg(o);
    }
  }, [params, staff, org]);
  useEffect(() => {
    if (staff && org) sessionStorage.setItem('lc_acting_org', org);
  }, [staff, org]);
  const overview = useApi(!staff || org ? '/studio/overview' : null, { poll: 30000, deps: [org] });
  if (staff && !org) return <Navigate to="/hub/clients" replace />;
  if (staff && getActingOrg() !== Number(org)) setActingOrg(org);

  const has = (p) => canDo(me, p);
  const billingOnly = me.user.role === 'billing_contact';
  const approvals = overview.data?.approvals || 0;
  const nav = billingOnly
    ? [{ to: '/studio/billing', label: 'Invoices & payments', icon: CreditCard }]
    : [
        { to: '/studio', end: true, label: 'Home', icon: LayoutDashboard },
        { to: '/studio/publish', label: 'Publish', icon: Send },
        { to: '/studio/screens', label: 'Screens', icon: MonitorSmartphone },
        { to: '/studio/activity', label: 'Activity', icon: Activity },
        has('approve') && {
          to: '/studio/approvals',
          label: 'Approvals',
          icon: BadgeCheck,
          count: approvals,
        },
        { section: 'Content' },
        { to: '/studio/designs', label: 'Designs & templates', icon: LayoutTemplate },
        { to: '/studio/library', label: 'Photos & videos', icon: Image },
        { to: '/studio/loops', label: 'Loops', icon: ListVideo },
        { section: 'More' },
        (has('modules') || staff) && { to: '/studio/modules', label: 'Modules', icon: Puzzle },
        { to: '/studio/proof', label: 'Proof of play', icon: BarChart3 },
        has('billing.own') && { to: '/studio/billing', label: 'Billing', icon: CreditCard },
      ].filter(Boolean);
  const name = overview.data?.org?.name || me.user.orgName;
  return (
    <Shell
      sub="Studio"
      nav={nav}
      context={
        <>
          <span className="muted">{staff ? 'Acting for client' : me.user.roleLabel}</span>
          <b>{name || '…'}</b>
        </>
      }
      top={
        staff && (
          <div className="row gap-6">
            <Link to={`/hub/clients/${org}`} className="btn sm">
              <ArrowLeft size={15} /> Back to Control Hub
            </Link>
            <span className="small muted">
              You are working in {name}'s studio as BrainADZ {me.user.roleLabel.toLowerCase()}.
            </span>
          </div>
        )
      }
    >
      <Routes>
        <Route
          index
          element={
            billingOnly ? (
              <Navigate to="/studio/billing" replace />
            ) : (
              <StudioHome overview={overview} />
            )
          }
        />
        <Route path="screens" element={<Screens />} />
        <Route path="screens/:id" element={<ScreenDetail />} />
        <Route path="library" element={<Library />} />
        <Route path="designs" element={<Designs />} />
        <Route path="designs/:id" element={<DesignEditor />} />
        <Route path="loops" element={<Loops />} />
        <Route path="publish" element={<Publish />} />
        <Route path="activity" element={<ActivityList />} />
        <Route path="activity/:id" element={<CueDetail />} />
        <Route path="approvals" element={<Approvals onChange={overview.reload} />} />
        <Route path="billing" element={<Billing />} />
        <Route path="proof" element={<ProofOfPlay />} />
        <Route path="modules" element={<Modules />} />
      </Routes>
    </Shell>
  );
}

function greet() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
const LAYER = {
  override: ['Temporary override', 'amber'],
  schedule: ['Scheduled', 'blue'],
  now: ['Playing now', 'green'],
  fallback: ['Evergreen fallback', ''],
};

function StudioHome({ overview }) {
  const { me } = useAuth();
  const nav = useNavigate();
  const { data, error, reload } = overview;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading rows={6} />;
  const offline = data.screens.filter((s) => !s.status.online);
  return (
    <>
      <PageHead
        kicker={data.org.name}
        title={`${greet()}, ${me.user.name.split(' ')[0]}`}
        sub={
          offline.length
            ? `${plural(offline.length, 'screen')} offline. Anything you publish waits for ${offline.length === 1 ? 'it' : 'them'} and is delivered when they reconnect.`
            : `All ${plural(data.screens.length, 'screen')} are online and playing.`
        }
        actions={
          canDo(me, 'publish') || me.user.staff ? (
            <Button kind="primary" size="lg" icon={Send} onClick={() => nav('/studio/publish')}>
              Publish to screens
            </Button>
          ) : null
        }
      />
      {data.approvals > 0 && (
        <Card
          pad
          className="row"
          style={{ marginBottom: 16, borderColor: 'var(--violet)', background: 'var(--violet-50)' }}
        >
          <BadgeCheck color="var(--violet)" />
          <div className="grow">
            <b>{plural(data.approvals, 'campaign')} waiting for your approval</b>
            <div className="small ink2">
              Chain-wide campaigns from your editors go live once you approve them.
            </div>
          </div>
          <Link to="/studio/approvals" className="btn primary sm">
            Review
          </Link>
        </Card>
      )}
      <div className="row" style={{ marginBottom: 10 }}>
        <h3 style={{ fontSize: 16 }}>Your screens right now</h3>
        <span className="spacer" />
        <Link to="/studio/screens" className="small">
          All screens →
        </Link>
      </div>
      <div className="grid g3">
        {data.screens.map((s) => (
          <ScreenNow key={s.id} s={s} />
        ))}
        {!data.screens.length && (
          <Card>
            <Empty
              icon={MonitorSmartphone}
              title="No screens yet"
              action={
                <Link className="btn primary" to="/studio/screens?pair=1">
                  Pair your first screen
                </Link>
              }
            >
              Open LoopCue Player on your display and pair it with the code it shows.
            </Empty>
          </Card>
        )}
      </div>
      <div className="grid g-main mt-24">
        <Card
          title="Recent publishes"
          right={
            <Link to="/studio/activity" className="small">
              All activity →
            </Link>
          }
        >
          {data.recent.length ? (
            <div className="list">
              {data.recent.map((c) => (
                <Link key={c.id} to={`/studio/activity/${c.id}`} className="list-item">
                  <span
                    className={`ic ${c.mode === 'override' ? 'amber' : c.mode === 'schedule' ? 'blue' : 'green'}`}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    {c.mode === 'schedule' ? (
                      <CalendarClock size={16} />
                    ) : c.mode === 'override' ? (
                      <Sparkles size={16} />
                    ) : (
                      <MonitorPlay size={16} />
                    )}
                  </span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 620 }} className="ellipsis">
                      {c.title}
                    </div>
                    <div className="small muted">
                      {MODE_LABEL[c.mode]} · {c.target_summary} · {c.created_by_name}{' '}
                      {c.created_via === 'mobile' ? 'from phone' : ''} · {ago(c.created_at)}
                    </div>
                  </div>
                  <Counts counts={c.counts} status={c.status} />
                </Link>
              ))}
            </div>
          ) : (
            <Empty icon={Send} title="Nothing published yet" />
          )}
        </Card>
        <div className="col gap-16">
          {data.alerts.length > 0 && (
            <Card title="Needs attention">
              <div className="list">
                {data.alerts.map((a) => (
                  <div key={a.id} className="list-item">
                    <CircleAlert size={16} color="var(--amber)" />
                    <div className="grow small">{a.text}</div>
                    <span className="tiny muted">{ago(a.at)}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}
          {data.billing && (
            <Card
              title="Billing"
              right={
                <Link to="/studio/billing" className="small">
                  Open →
                </Link>
              }
            >
              <div className="card-body">
                {data.billing.open ? (
                  <>
                    <div className="small muted">Outstanding</div>
                    <div className="amount big">{rupees(data.billing.outstanding)}</div>
                    <div className="small muted">{plural(data.billing.open, 'open invoice')}</div>
                    <Link to="/studio/billing" className="btn primary block mt-12">
                      <CreditCard size={16} /> Pay now
                    </Link>
                  </>
                ) : (
                  <div className="row">
                    <CheckCircle2 color="var(--green)" />
                    <b>All invoices are paid</b>
                  </div>
                )}
              </div>
            </Card>
          )}
          <Card title="Quick start">
            <div className="list">
              <Link to="/studio/designs" className="list-item">
                <LayoutTemplate size={16} color="var(--blue)" /> Start from a template
              </Link>
              <Link to="/studio/library" className="list-item">
                <Image size={16} color="var(--blue)" /> Upload photos, videos or PDFs
              </Link>
              <Link to="/studio/loops" className="list-item">
                <ListVideo size={16} color="var(--blue)" /> Build a loop
              </Link>
              <a href="/m" className="list-item">
                <Boxes size={16} color="var(--blue)" /> Publish from your phone
              </a>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function ScreenNow({ s }) {
  const [l, t] = LAYER[s.nowPlaying?.layer] || LAYER.fallback;
  const portrait = s.orientation === 'portrait';
  return (
    <Link to={`/studio/screens/${s.id}`} className="card screen-tile">
      <div className="stage">
        <ScreenThumb id={s.id} portrait={portrait} online={s.status.online} />
      </div>
      <div className="meta">
        <div className="row">
          <div className="grow" style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 650 }} className="ellipsis">
              {s.name}
            </div>
            <div className="small muted">
              {s.branch || 'No outlet'} · {s.code}
            </div>
          </div>
          <ScreenStatus status={s.status} compact />
        </div>
        <div className="row mt-8 small">
          <span className={`pill sm ${t}`}>{l}</span>
          <span className="ellipsis ink2">{s.nowPlaying?.title || 'Evergreen fallback'}</span>
        </div>
      </div>
    </Link>
  );
}

// Live-ish thumbnail: the first frame of what this screen should be showing now.
export function ScreenThumb({ id, portrait, online, height = 150 }) {
  const { data } = useApi(`/studio/screens/${id}/preview`, { deps: [id] });
  const w = portrait ? height * (9 / 16) : height * (16 / 9);
  const f = data?.frames?.[0];
  return (
    <div
      className="screen-frame"
      style={{ padding: 5, borderRadius: 9, opacity: online === false ? 0.75 : 1 }}
    >
      <div
        className="glass"
        style={{
          width: Math.min(w, 260),
          height: portrait ? height : Math.min(w, 260) / (16 / 9),
          borderRadius: 4,
        }}
      >
        {f ? (
          f.type === 'video' ? (
            <video src={fileUrl(f.url)} muted playsInline />
          ) : (
            <img src={fileUrl(f.url)} alt="" loading="lazy" />
          )
        ) : (
          <span className="tiny muted">{data ? 'Evergreen' : ''}</span>
        )}
      </div>
    </div>
  );
}

export function Counts({ counts = {}, status }) {
  if (status === 'pending_approval')
    return <span className="pill violet sm">Awaiting approval</span>;
  if (status === 'cancelled') return <span className="pill sm">Stopped</span>;
  if (status === 'rejected') return <span className="pill red sm">Rejected</span>;
  const order = ['playing', 'saved', 'downloading', 'queued', 'failed', 'expired'];
  const shown = order.filter((k) => counts[k]);
  if (!shown.length) return null;
  return (
    <div className="row gap-4 wrap" style={{ justifyContent: 'flex-end' }}>
      {shown.slice(0, 3).map((k) => (
        <span key={k} title={k}>
          <CueState state={k} />
          {counts[k] > 1 && <span className="tiny muted"> ×{counts[k]}</span>}
        </span>
      ))}
    </div>
  );
}

function Approvals({ onChange }) {
  const { data, error, reload } = useApi('/studio/approvals', { poll: 20000 });
  const [busy, run] = useAction();
  const act = (c, ok) =>
    run(
      `${c.id}${ok}`,
      () => post(`/studio/cues/${c.id}/${ok ? 'approve' : 'reject'}`),
      ok ? `"${c.title}" approved and on its way` : 'Rejected',
    ).then(() => {
      reload();
      onChange?.();
    });
  return (
    <>
      <PageHead
        kicker="Head office"
        title="Approvals"
        sub="Campaigns that reach more than one outlet go live only after head office approves them. Branch managers publish to their own outlet directly."
      />
      {error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !data ? (
        <Loading />
      ) : data.length ? (
        <div className="col gap-16">
          {data.map((c) => (
            <Card
              key={c.id}
              title={c.title}
              sub={`${MODE_LABEL[c.mode]} · requested by ${c.created_by_name} ${ago(c.created_at)}`}
              right={
                <>
                  <Button icon={X} loading={busy === `${c.id}false`} onClick={() => act(c, false)}>
                    Reject
                  </Button>
                  <Button
                    kind="primary"
                    icon={BadgeCheck}
                    loading={busy === `${c.id}true`}
                    onClick={() => act(c, true)}
                  >
                    Approve and publish
                  </Button>
                </>
              }
            >
              <div className="card-body row wrap top gap-20">
                <div>
                  <div className="small muted">Content</div>
                  {c.items.map((i, k) => (
                    <div key={k} style={{ fontWeight: 560 }}>
                      {i.label}{' '}
                      <span className="muted small">· {Math.round(i.durationMs / 1000)} s</span>
                    </div>
                  ))}
                </div>
                <div>
                  <div className="small muted">Screens ({c.screens.length})</div>
                  <div className="row wrap gap-6 mt-4">
                    {c.screens.map((s, k) => (
                      <span key={k} className="pill outline">
                        {s.name} · {s.branch}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="small muted">When</div>
                  <div>
                    {c.expires_at
                      ? `Until ${new Date(c.expires_at).toLocaleString('en-IN')}`
                      : 'No end date'}
                  </div>
                </div>
                <Link className="small" to={`/studio/activity/${c.id}`}>
                  Preview per screen →
                </Link>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <Empty icon={BadgeCheck} tone="green" title="Nothing waiting for approval" />
        </Card>
      )}
    </>
  );
}
