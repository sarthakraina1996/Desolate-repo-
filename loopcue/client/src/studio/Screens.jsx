// Screens: pairing, the screen list, and one screen's preview, player details, remote controls
// and delivery history.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Camera,
  Cpu,
  Eye,
  HardDrive,
  Layers,
  MonitorPlay,
  MonitorSmartphone,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  Settings2,
  Wifi,
} from 'lucide-react';
import { ago, bytes, fileUrl, fmtDateTime, plural, post, put } from '../api.js';
import {
  Button,
  Card,
  CueState,
  Empty,
  ErrorState,
  Field,
  Input,
  Loading,
  Modal,
  MODE_LABEL,
  Note,
  PageHead,
  ScreenFrame,
  ScreenStatus,
  Select,
  Seg,
  StateTrack,
  Warnings,
  canDo,
  useAction,
  useApi,
  useAuth,
  useToast,
} from '../ui.jsx';
import { ScreenThumb } from './Studio.jsx';

const TIMEZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
  'America/New_York',
  'Asia/Kathmandu',
  'Asia/Dhaka',
];

export function Screens() {
  const { me } = useAuth();
  const { data, error, reload } = useApi('/studio/screens', { poll: 20000 });
  const groups = useApi('/studio/groups');
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState('all');
  const [groupModal, setGroupModal] = useState(false);
  const rows = useMemo(
    () =>
      (data || []).filter(
        (s) =>
          filter === 'all' || (filter === 'offline' ? !s.status.online : s.orientation === filter),
      ),
    [data, filter],
  );
  const byBranch = useMemo(() => {
    const m = new Map();
    for (const s of rows) {
      const k = s.branch_name || 'No outlet';
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(s);
    }
    return [...m.entries()];
  }, [rows]);
  const canPair = canDo(me, 'screens.manage') || me.user.role === 'branch_manager' || me.user.staff;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  return (
    <>
      <PageHead
        kicker="Screens"
        title="Your screens"
        sub="Each screen's live status, what it should be playing, and its last contact. Offline screens keep playing what they saved."
        actions={
          <>
            {canDo(me, 'screens.manage') && (
              <Button icon={Layers} onClick={() => setGroupModal(true)}>
                Groups
              </Button>
            )}
            {canPair && (
              <Button kind="primary" icon={QrCode} onClick={() => setParams({ pair: '1' })}>
                Pair a screen
              </Button>
            )}
          </>
        }
      />
      <div className="row" style={{ marginBottom: 16 }}>
        <Seg
          value={filter}
          onChange={setFilter}
          options={[
            ['all', `All ${data ? `(${data.length})` : ''}`],
            [
              'offline',
              `Offline ${data ? `(${data.filter((s) => !s.status.online).length})` : ''}`,
            ],
            ['landscape', 'Landscape'],
            ['portrait', 'Portrait'],
          ]}
        />
      </div>
      {!data ? (
        <Loading rows={4} />
      ) : rows.length ? (
        byBranch.map(([branch, list]) => (
          <div key={branch} style={{ marginBottom: 24 }}>
            <div className="row" style={{ marginBottom: 10 }}>
              <h3 style={{ fontSize: 15 }}>{branch}</h3>
              <span className="small muted">{plural(list.length, 'screen')}</span>
            </div>
            <div className="grid g3">
              {list.map((s) => (
                <Link key={s.id} to={`/studio/screens/${s.id}`} className="card screen-tile">
                  <div className="stage">
                    <ScreenThumb
                      id={s.id}
                      portrait={s.orientation === 'portrait'}
                      online={s.status.online}
                    />
                  </div>
                  <div className="meta">
                    <div className="row">
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 650 }} className="ellipsis">
                          {s.name}
                        </div>
                        <div className="small muted">
                          {s.code} · {s.orientation} · {s.width}×{s.height}
                        </div>
                      </div>
                      <ScreenStatus status={s.status} compact />
                    </div>
                    <div className="small mt-8 row gap-6">
                      <MonitorPlay size={14} color="var(--ink-3)" />
                      <span className="ellipsis ink2">
                        {s.nowPlaying?.title || 'Evergreen fallback'}
                      </span>
                    </div>
                    <div className="tiny muted mt-4">
                      {s.status.online
                        ? `Checked in ${ago(s.last_seen_at)}`
                        : s.last_seen_at
                          ? `Last contact ${fmtDateTime(s.last_seen_at)}`
                          : 'Never connected'}{' '}
                      ·{' '}
                      {s.storage_free_mb != null
                        ? `${s.storage_free_mb} MB free`
                        : 'storage unknown'}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        ))
      ) : (
        <Card>
          <Empty
            icon={MonitorSmartphone}
            title={filter === 'offline' ? 'Every screen is online' : 'No screens here'}
          />
        </Card>
      )}
      {params.get('pair') && (
        <PairModal onClose={() => setParams({})} onDone={reload} groups={groups.data || []} />
      )}
      {groupModal && (
        <GroupsModal groups={groups} screens={data || []} onClose={() => setGroupModal(false)} />
      )}
    </>
  );
}

export function PairModal({ onClose, onDone, groups = [] }) {
  const { me } = useAuth();
  const branches = useApi('/studio/branches');
  const toast = useToast();
  const [f, setF] = useState({
    code: '',
    name: '',
    branchId: me.user.branchIds?.[0] || '',
    orientation: 'landscape',
    width: '',
    height: '',
    timezone: me.user.timezone || 'Asia/Kolkata',
    groupIds: [],
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await post('/studio/screens/pair', {
        ...f,
        branchId: f.branchId ? Number(f.branchId) : null,
        width: f.orientation === 'custom' ? f.width : undefined,
        height: f.orientation === 'custom' ? f.height : undefined,
      });
      setDone(r);
      onDone?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (done)
    return (
      <Modal
        title="Screen paired"
        onClose={onClose}
        foot={
          <Button kind="primary" onClick={onClose}>
            Done
          </Button>
        }
      >
        <Note tone="green">
          <b>{f.name}</b> is connected and will download its content in a moment.
        </Note>
        <div className="grid g2 mt-16" style={{ gap: 10 }}>
          <Spec
            icon={Cpu}
            k="Player"
            v={`${done.player.model || 'Unknown'} · ${done.player.os || ''}`}
          />
          <Spec
            icon={Cpu}
            k="Memory"
            v={done.player.ramMb ? `${done.player.ramMb} MB RAM` : 'Not reported'}
          />
          <Spec
            icon={HardDrive}
            k="Free storage"
            v={
              done.player.storageFreeMb != null ? `${done.player.storageFreeMb} MB` : 'Not reported'
            }
          />
          <Spec
            icon={Layers}
            k="Plays"
            v={
              done.tier === 'lite'
                ? 'Lite: precomposed images or one video'
                : done.tier === 'pro'
                  ? 'Pro: multi-zone video'
                  : 'Standard'
            }
          />
        </div>
        <p className="small muted">
          LoopCue measured the player's storage and video decoding when it paired, and prepares
          content to match.
        </p>
      </Modal>
    );
  return (
    <Modal
      title="Pair a screen"
      sub="Open LoopCue Player on the display. It shows a QR code and a 6-character code that expire after 10 minutes. Scan the QR from your phone, or type the code here."
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            kind="primary"
            loading={busy}
            disabled={f.code.length < 6 || !f.name}
            onClick={save}
          >
            Pair screen
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Code on the screen" className="full">
          <input
            className="input slab"
            style={{ fontSize: 26, letterSpacing: '0.32em', height: 58, textAlign: 'center' }}
            maxLength={6}
            value={f.code}
            onChange={(e) =>
              setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })
            }
            placeholder="ABC123"
            autoFocus
          />
        </Field>
        <Field label="Name">
          <Input value={f.name} onChange={set('name')} placeholder="e.g. Counter menu" />
        </Field>
        <Field label="Outlet">
          <Select
            value={f.branchId}
            onChange={set('branchId')}
            options={[
              ...(me.user.role === 'branch_manager' ? [] : [['', 'No outlet']]),
              ...(branches.data || [])
                .filter(
                  (b) => me.user.role !== 'branch_manager' || me.user.branchIds.includes(b.id),
                )
                .map((b) => [b.id, b.name]),
            ]}
          />
        </Field>
        <Field label="Orientation">
          <Select
            value={f.orientation}
            onChange={set('orientation')}
            options={[
              ['landscape', 'Landscape (wide)'],
              ['portrait', 'Portrait (tall)'],
              ['custom', 'Custom LED size'],
            ]}
          />
        </Field>
        <Field label="Time zone" hint="Schedules follow the screen's local time">
          <Select value={f.timezone} onChange={set('timezone')} options={TIMEZONES} />
        </Field>
        {f.orientation === 'custom' && (
          <>
            <Field label="Width (pixels)">
              <Input
                type="number"
                value={f.width}
                onChange={set('width')}
                placeholder="e.g. 1536"
              />
            </Field>
            <Field label="Height (pixels)">
              <Input
                type="number"
                value={f.height}
                onChange={set('height')}
                placeholder="e.g. 384"
              />
            </Field>
          </>
        )}
        {groups.length > 0 && (
          <Field label="Groups" className="full">
            <div className="row wrap gap-6">
              {groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={`chip ${f.groupIds.includes(g.id) ? 'on' : ''}`}
                  onClick={() =>
                    setF({
                      ...f,
                      groupIds: f.groupIds.includes(g.id)
                        ? f.groupIds.filter((x) => x !== g.id)
                        : [...f.groupIds, g.id],
                    })
                  }
                >
                  {g.name}
                </button>
              ))}
            </div>
          </Field>
        )}
      </div>
      {error && <div className="error-box mt-12">{error}</div>}
    </Modal>
  );
}

function GroupsModal({ groups, screens, onClose }) {
  const [name, setName] = useState('');
  const toast = useToast();
  const add = async () => {
    try {
      await post('/studio/groups', { name });
      setName('');
      groups.reload();
      toast('Group added. Add screens to it from each screen’s settings.');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <Modal
      title="Screen groups"
      sub="Publish to a group, like all menu boards or all standees, in one step."
      onClose={onClose}
    >
      <div className="list card">
        {(groups.data || []).map((g) => (
          <div key={g.id} className="list-item">
            <Layers size={16} color="var(--ink-3)" />
            <div className="grow" style={{ fontWeight: 600 }}>
              {g.name}
            </div>
            <span className="small muted">{plural(g.screens, 'screen')}</span>
          </div>
        ))}
      </div>
      <div className="row mt-16">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New group name"
        />
        <Button kind="primary" icon={Plus} disabled={!name} onClick={add}>
          Add
        </Button>
      </div>
      <p className="tiny muted">{plural(screens.length, 'screen')} in total.</p>
    </Modal>
  );
}

const Spec = ({ icon: Icon, k, v }) => (
  <div
    className="row top gap-6"
    style={{ padding: '8px 10px', background: 'var(--bg-soft)', borderRadius: 10 }}
  >
    <Icon size={15} color="var(--ink-3)" style={{ marginTop: 2 }} />
    <div style={{ minWidth: 0 }}>
      <div className="tiny muted">{k}</div>
      <div className="small" style={{ fontWeight: 600 }}>
        {v}
      </div>
    </div>
  </div>
);

const pad = (n) => String(n).padStart(2, '0');
const localInput = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function ScreenDetail() {
  const { id } = useParams();
  const { me } = useAuth();
  const nav = useNavigate();
  const { data, error, reload } = useApi(`/studio/screens/${id}`, { poll: 15000, deps: [id] });
  const [at, setAt] = useState('');
  const preview = useApi(
    `/studio/screens/${id}/preview${at ? `?at=${encodeURIComponent(new Date(at).toISOString())}` : ''}`,
    { deps: [id, at], poll: at ? 0 : 30000 },
  );
  const [view, setView] = useState('design');
  const [frame, setFrame] = useState(0);
  const [edit, setEdit] = useState(false);
  const [busy, run] = useAction();
  const toast = useToast();
  useEffect(() => {
    setFrame(0);
  }, [preview.data?.cueId, at]);
  useEffect(() => {
    const n = preview.data?.frames?.length || 0;
    if (n < 2 || view !== 'design') return;
    const t = setTimeout(
      () => setFrame((f) => (f + 1) % n),
      Math.min(preview.data.frames[frame]?.durationMs || 6000, 6000),
    );
    return () => clearTimeout(t);
  }, [frame, preview.data, view]);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading rows={6} />;
  const s = data.screen;
  const caps = s.capabilities || {};
  const command = (c) =>
    run(
      c,
      () => post(`/studio/screens/${s.id}/command`, { command: c }),
      (r) => r.message,
    );
  const webPlayer = async () => {
    try {
      const r = await post(`/studio/screens/${s.id}/web-player`);
      window.open(`/player?token=${encodeURIComponent(r.token)}`, '_blank');
      toast('Web player opened in a new tab. It replaces the demo player for this screen.');
      reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const p = preview.data;
  const f = p?.frames?.[frame];
  const capture = data.captures[0];
  return (
    <>
      <PageHead
        crumbs={
          <>
            <Link to="/studio/screens">Screens</Link> /
          </>
        }
        title={s.name}
        sub={`${s.branch_name || 'No outlet'} · ${s.code} · ${s.orientation} ${s.width}×${s.height} · ${s.timezone}`}
        actions={
          <>
            <ScreenStatus status={s.status} lastSeenAt={s.last_seen_at} />
            {canDo(me, 'screens.manage') || me.user.staff ? (
              <Button icon={Settings2} onClick={() => setEdit(true)}>
                Settings
              </Button>
            ) : null}
            <Button
              kind="primary"
              icon={MonitorPlay}
              onClick={() => nav(`/studio/publish?screen=${s.id}`)}
            >
              Publish here
            </Button>
          </>
        }
      />
      {!s.status.online && (
        <div style={{ marginBottom: 16 }}>
          <Note tone="red" icon={Wifi}>
            <b>Offline since {fmtDateTime(s.last_seen_at)}.</b> The player keeps playing what it
            saved. New publishes wait and are delivered when it reconnects; anything that expires in
            the meantime is skipped.
          </Note>
        </div>
      )}
      <div className="grid g-main">
        <Card
          title="What's on this screen"
          right={
            <Seg
              value={view}
              onChange={setView}
              options={[
                ['design', 'Design preview', Eye],
                ['reported', 'Player-reported', MonitorPlay],
                ['capture', 'Last capture', Camera],
              ]}
            />
          }
        >
          <div className="card-body">
            {view === 'design' && (
              <>
                <div className="row wrap" style={{ marginBottom: 14 }}>
                  <Field label="Preview at">
                    <div className="row gap-6">
                      <input
                        className="input"
                        type="datetime-local"
                        value={at || localInput(new Date())}
                        onChange={(e) => setAt(e.target.value)}
                        style={{ width: 220 }}
                      />
                      {at && (
                        <Button size="sm" kind="ghost" onClick={() => setAt('')}>
                          Now
                        </Button>
                      )}
                    </div>
                  </Field>
                  <div className="grow" />
                  {p && (
                    <div style={{ textAlign: 'right' }}>
                      <div className="small muted">
                        {p.layer === 'fallback'
                          ? 'Nothing scheduled'
                          : MODE_LABEL[p.layer === 'now' ? 'now' : p.layer] || p.layer}
                      </div>
                      <div style={{ fontWeight: 650 }}>{p.title}</div>
                      {p.expiresAt && (
                        <div className="tiny muted">
                          until {fmtDateTime(p.expiresAt, { timeZone: s.timezone })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div style={{ display: 'grid', placeItems: 'center', padding: '10px 0' }}>
                  <ScreenFrame
                    w={s.width}
                    h={s.height}
                    src={f ? fileUrl(f.url) : null}
                    type={f?.type}
                    label="Design preview"
                    labelTone="design"
                    maxW={600}
                    maxH={380}
                  />
                </div>
                {p?.frames?.length > 1 && (
                  <div className="row" style={{ justifyContent: 'center', gap: 6 }}>
                    {p.frames.map((x, i) => (
                      <button
                        key={i}
                        onClick={() => setFrame(i)}
                        aria-label={`Frame ${i + 1}`}
                        style={{
                          width: i === frame ? 22 : 8,
                          height: 8,
                          borderRadius: 4,
                          border: 0,
                          background: i === frame ? 'var(--blue)' : 'var(--line)',
                          cursor: 'pointer',
                          transition: 'width .2s',
                        }}
                      />
                    ))}
                  </div>
                )}
                <div className="small muted mt-12" style={{ textAlign: 'center' }}>
                  Prepared for this screen's size
                  {p?.frames?.length
                    ? ` · ${plural(p.frames.length, 'item')} · ${bytes(p.frames.reduce((a, x) => a + (x.bytes || 0), 0))}`
                    : ''}
                  {p?.sponsors?.length ? ` · sponsor slots: ${p.sponsors.join(', ')}` : ''}
                </div>
                {p?.warnings?.length > 0 && (
                  <div className="mt-12">
                    <Warnings list={p.warnings} />
                  </div>
                )}
              </>
            )}
            {view === 'reported' && (
              <div style={{ display: 'grid', placeItems: 'center', padding: '10px 0' }}>
                {p?.lastPlayback ? (
                  <>
                    <ScreenFrame
                      w={s.width}
                      h={s.height}
                      label="Player-reported playback"
                      labelTone="reported"
                      maxW={600}
                      maxH={380}
                    >
                      <div style={{ textAlign: 'center', padding: 20 }}>
                        <MonitorPlay size={34} color="var(--green)" />
                        <div className="slab mt-8" style={{ fontSize: 22, fontWeight: 700 }}>
                          {p.lastPlayback.creative}
                        </div>
                        <div className="small muted">
                          reported {ago(p.lastPlayback.at)} · {fmtDateTime(p.lastPlayback.at)}
                        </div>
                      </div>
                    </ScreenFrame>
                    <p className="small muted" style={{ maxWidth: 520, textAlign: 'center' }}>
                      This is what the player itself says it last played. It is a log entry, not a
                      picture: use Last capture for a photo of the screen.
                    </p>
                  </>
                ) : (
                  <Empty icon={MonitorPlay} title="No playback reported yet">
                    The player reports what it plays each time it checks in.
                  </Empty>
                )}
              </div>
            )}
            {view === 'capture' && (
              <div style={{ display: 'grid', placeItems: 'center', padding: '10px 0' }}>
                {capture ? (
                  <>
                    <ScreenFrame
                      w={s.width}
                      h={s.height}
                      src={fileUrl(`/api/studio/files/capture/${capture.id}`)}
                      label={`Last-known capture · ${fmtDateTime(capture.captured_at)}`}
                      labelTone="capture"
                      maxW={600}
                      maxH={380}
                    />
                    <p className="small muted">
                      Taken by the player {ago(capture.captured_at)}. It may not match the screen
                      now.
                    </p>
                  </>
                ) : (
                  <Empty
                    icon={Camera}
                    title="No captures yet"
                    action={
                      caps.capture && (
                        <Button icon={Camera} onClick={() => command('capture')}>
                          Request a capture
                        </Button>
                      )
                    }
                  >
                    {caps.capture
                      ? 'Ask the player to photograph its screen.'
                      : "This player can't take screen captures."}
                  </Empty>
                )}
                {data.captures.length > 1 && (
                  <div className="row wrap mt-12" style={{ justifyContent: 'center' }}>
                    {data.captures.slice(1).map((c) => (
                      <a
                        key={c.id}
                        href={fileUrl(`/api/studio/files/capture/${c.id}`)}
                        target="_blank"
                        rel="noreferrer"
                        className="thumb"
                        style={{ width: 96, height: 60 }}
                        title={fmtDateTime(c.captured_at)}
                      >
                        <img src={fileUrl(`/api/studio/files/capture/${c.id}`)} alt="" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </Card>
        <div className="col gap-16">
          <Card title="Remote controls" sub="Only what this player supports is shown">
            <div className="card-body row wrap gap-6">
              <Button
                size="sm"
                icon={Eye}
                loading={busy === 'identify'}
                onClick={() => command('identify')}
              >
                Identify
              </Button>
              {caps.capture && (
                <Button
                  size="sm"
                  icon={Camera}
                  loading={busy === 'capture'}
                  onClick={() => command('capture')}
                >
                  Capture screen
                </Button>
              )}
              <Button
                size="sm"
                icon={RefreshCw}
                loading={busy === 'resync'}
                onClick={() => command('resync')}
              >
                Re-check files
              </Button>
              {caps.remoteRestart && (
                <Button
                  size="sm"
                  kind="danger"
                  icon={Power}
                  loading={busy === 'restart'}
                  onClick={() =>
                    confirm('Restart this player? It will be dark for about a minute.') &&
                    command('restart')
                  }
                >
                  Restart
                </Button>
              )}
              {me.sandbox && (
                <Button size="sm" kind="ghost" icon={MonitorSmartphone} onClick={webPlayer}>
                  Open as web player
                </Button>
              )}
            </div>
          </Card>
          <Card title="Player">
            <div className="card-body grid g2" style={{ gap: 8 }}>
              <Spec icon={Cpu} k="Model" v={s.model || 'Not paired'} />
              <Spec icon={Cpu} k="System" v={s.os || '—'} />
              <Spec icon={Cpu} k="Memory" v={s.ram_mb ? `${s.ram_mb} MB` : '—'} />
              <Spec
                icon={HardDrive}
                k="Storage free"
                v={
                  s.storage_free_mb != null
                    ? `${s.storage_free_mb} of ${s.storage_total_mb || '?'} MB`
                    : '—'
                }
              />
              <Spec
                icon={MonitorSmartphone}
                k="Resolution"
                v={s.resolution_w ? `${s.resolution_w}×${s.resolution_h}` : '—'}
              />
              <Spec
                icon={Layers}
                k="Tier"
                v={s.tier === 'lite' ? 'Lite (one video stream)' : s.tier || '—'}
              />
            </div>
            <div className="card-body" style={{ paddingTop: 0 }}>
              <div className="tiny muted" style={{ marginBottom: 6 }}>
                Capabilities
              </div>
              <div className="row wrap gap-4">
                {[
                  ['video720', '720p video'],
                  ['video1080', '1080p video'],
                  ['video4k', '4K video'],
                  ['multiZone', 'Multi-zone video'],
                  ['capture', 'Screen capture'],
                  ['remoteRestart', 'Remote restart'],
                  ['touch', 'Touch'],
                ].map(([k, l]) => (
                  <span
                    key={k}
                    className={`pill sm ${caps[k] ? 'green' : 'outline'}`}
                    style={
                      caps[k]
                        ? undefined
                        : { color: 'var(--ink-4)', textDecoration: 'line-through' }
                    }
                  >
                    {l}
                  </span>
                ))}
              </div>
              <div className="tiny muted mt-12">
                {s.player_kind === 'virtual' ? 'Demo player (sandbox) · ' : ''}App{' '}
                {s.app_version || '—'} · cache {s.cache_ready ? 'ready' : 'filling'}
                {s.cache_note ? ` · ${s.cache_note}` : ''} · last contact{' '}
                {s.last_seen_at ? fmtDateTime(s.last_seen_at) : 'never'}
              </div>
            </div>
          </Card>
        </div>
      </div>
      <Card
        className="mt-16"
        title="Publish history on this screen"
        sub="Per-screen delivery: queued, downloading, saved, playing, failed or expired"
      >
        {data.deliveries.length ? (
          <div className="list">
            {data.deliveries.map((d) => (
              <Link key={d.cue_id} to={`/studio/activity/${d.cue_id}`} className="list-item">
                <div className="grow" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 620 }} className="ellipsis">
                    {d.title}
                  </div>
                  <div className="small muted">
                    {MODE_LABEL[d.mode]} · {d.created_by_name} · {fmtDateTime(d.published_at)}
                    {d.detail ? ` · ${d.detail}` : ''}
                  </div>
                </div>
                <StateTrack state={d.state} />
                <CueState state={d.state} />
              </Link>
            ))}
          </div>
        ) : (
          <Empty icon={MonitorPlay} title="Nothing published to this screen yet" />
        )}
      </Card>
      {edit && (
        <ScreenSettings
          s={s}
          branches={data.branches}
          onClose={() => setEdit(false)}
          onDone={() => (reload(), preview.reload())}
        />
      )}
    </>
  );
}

function ScreenSettings({ s, branches, onClose, onDone }) {
  const groups = useApi('/studio/groups');
  const media = useApi('/studio/media');
  const toast = useToast();
  const [f, setF] = useState({
    name: s.name,
    branchId: s.branch_id || '',
    orientation: s.orientation,
    width: s.width,
    height: s.height,
    timezone: s.timezone,
    groupIds: (s.groups || []).map((g) => g.id),
    fallbackMediaId: s.fallback_media_id || '',
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    try {
      await put(`/studio/screens/${s.id}`, {
        ...f,
        branchId: f.branchId || null,
        fallbackMediaId: f.fallbackMediaId || null,
      });
      toast('Screen updated. Its content is re-prepared for the new size.');
      onDone();
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <Modal
      title="Screen settings"
      onClose={onClose}
      foot={
        <Button kind="primary" onClick={save}>
          Save
        </Button>
      }
    >
      <div className="form-grid">
        <Field label="Name" className="full">
          <Input value={f.name} onChange={set('name')} />
        </Field>
        <Field label="Outlet">
          <Select
            value={f.branchId}
            onChange={set('branchId')}
            options={[['', 'No outlet'], ...branches.map((b) => [b.id, b.name])]}
          />
        </Field>
        <Field label="Time zone">
          <Select
            value={f.timezone}
            onChange={set('timezone')}
            options={[...new Set([f.timezone, ...TIMEZONES])]}
          />
        </Field>
        <Field label="Orientation">
          <Select
            value={f.orientation}
            onChange={(e) => {
              const o = e.target.value;
              const big = Math.max(f.width, f.height);
              const small = Math.min(f.width, f.height);
              setF({
                ...f,
                orientation: o,
                ...(o === 'portrait'
                  ? { width: small, height: big }
                  : o === 'landscape'
                    ? { width: big, height: small }
                    : {}),
              });
            }}
            options={[
              ['landscape', 'Landscape'],
              ['portrait', 'Portrait'],
              ['custom', 'Custom LED size'],
            ]}
          />
        </Field>
        <Field label="Size (pixels)">
          <div className="row gap-6">
            <Input type="number" value={f.width} onChange={set('width')} />
            <span className="muted">×</span>
            <Input type="number" value={f.height} onChange={set('height')} />
          </div>
        </Field>
        <Field
          label="Evergreen fallback"
          className="full"
          hint="Shown when nothing is scheduled. Plays from the player's cache, even offline."
        >
          <Select
            value={f.fallbackMediaId}
            onChange={set('fallbackMediaId')}
            options={[
              ['', 'Account default'],
              ...(media.data || [])
                .filter((m) => m.kind === 'image' && m.status === 'ready')
                .map((m) => [m.id, m.name]),
            ]}
          />
        </Field>
        <Field label="Groups" className="full">
          <div className="row wrap gap-6">
            {(groups.data || []).map((g) => (
              <button
                key={g.id}
                type="button"
                className={`chip ${f.groupIds.includes(g.id) ? 'on' : ''}`}
                onClick={() =>
                  setF({
                    ...f,
                    groupIds: f.groupIds.includes(g.id)
                      ? f.groupIds.filter((x) => x !== g.id)
                      : [...f.groupIds, g.id],
                  })
                }
              >
                {g.name}
              </button>
            ))}
          </div>
        </Field>
      </div>
    </Modal>
  );
}
