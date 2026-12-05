// Publishing: choose content, choose screens, choose when, check the per-screen preview and
// download size, publish. Then track each screen separately, retry, stop or restore.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Download,
  History,
  Layers,
  ListVideo,
  MapPin,
  MonitorPlay,
  MonitorSmartphone,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Store,
  WifiOff,
} from 'lucide-react';
import { ago, bytes, fileUrl, fmtDateTime, plural, post } from '../api.js';
import {
  Button,
  Card,
  CueState,
  Empty,
  ErrorState,
  Field,
  Input,
  Loading,
  MODE_LABEL,
  Note,
  PageHead,
  ScreenFrame,
  Select,
  StateTrack,
  Warnings,
  canDo,
  useAction,
  useApi,
  useAuth,
  useToast,
} from '../ui.jsx';
import { ContentPicker, LoopItems } from './Content.jsx';
import { Counts } from './Studio.jsx';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n) => String(n).padStart(2, '0');
const localInput = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function Publish() {
  const { me } = useAuth();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const designs = useApi('/studio/designs');
  const loops = useApi('/studio/playlists');
  const screens = useApi('/studio/screens');
  const branches = useApi('/studio/branches');
  const groups = useApi('/studio/groups');
  const [step, setStep] = useState(0);
  const [items, setItems] = useState([]);
  const [title, setTitle] = useState('');
  const [pick, setPick] = useState(false);
  const [target, setTarget] = useState({
    kind: 'screens',
    screenIds: [],
    branchIds: [],
    groupIds: [],
    orientation: '',
  });
  const [when, setWhen] = useState({
    mode: 'now',
    until: '',
    days: [0, 1, 2, 3, 4, 5, 6],
    start: '07:00',
    end: '11:00',
    from: '',
    to: '',
    overrideEnd: localInput(new Date(Date.now() + 2 * 3600000)),
  });
  const [count, setCount] = useState(null);
  const [est, setEst] = useState(null);
  const [estimating, setEstimating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  // Preload from ?design=, ?loop= or ?screen=.
  useEffect(() => {
    if (!designs.data || !loops.data) return;
    const d = params.get('design');
    const l = params.get('loop');
    const s = params.get('screen');
    if (d && !items.length) {
      const x = designs.data.find((y) => String(y.id) === d);
      if (x) {
        setItems([
          {
            key: `d${x.id}`,
            type: 'design',
            designId: x.id,
            durationMs: 15000,
            label: x.name,
            doc: x.doc,
          },
        ]);
        setTitle(x.name);
      }
    }
    if (l && !items.length) {
      const x = loops.data.find((y) => String(y.id) === l);
      if (x) {
        setItems(
          x.items.map((it, i) => ({
            ...it,
            key: `l${i}`,
            label:
              it.type === 'design'
                ? designs.data.find((y) => y.id === it.designId)?.name
                : 'Photo or video',
            doc:
              it.type === 'design'
                ? designs.data.find((y) => y.id === it.designId)?.doc
                : undefined,
          })),
        );
        setTitle(x.name);
      }
    }
    if (s) setTarget((t) => ({ ...t, kind: 'screens', screenIds: [Number(s)] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designs.data, loops.data]);

  const targetBody = useMemo(() => {
    if (target.kind === 'all') return { all: true, orientation: target.orientation || undefined };
    if (target.kind === 'branches')
      return { branchIds: target.branchIds, orientation: target.orientation || undefined };
    if (target.kind === 'groups')
      return { groupIds: target.groupIds, orientation: target.orientation || undefined };
    return { screenIds: target.screenIds };
  }, [target]);
  useEffect(() => {
    let live = true;
    post('/studio/publish/targets', { target: targetBody })
      .then((r) => live && setCount(r))
      .catch(() => live && setCount(null));
    return () => (live = false);
  }, [targetBody]);

  const summary = () => {
    if (target.kind === 'all')
      return `Whole chain${target.orientation ? ` · ${target.orientation} only` : ''}`;
    if (target.kind === 'branches')
      return (branches.data || [])
        .filter((b) => target.branchIds.includes(b.id))
        .map((b) => b.name)
        .join(', ');
    if (target.kind === 'groups')
      return (groups.data || [])
        .filter((g) => target.groupIds.includes(g.id))
        .map((g) => g.name)
        .join(', ');
    return `${plural(target.screenIds.length, 'screen')}`;
  };
  const payload = () => {
    const body = {
      title: title || items[0]?.label || 'Untitled',
      items: items.map(({ type, designId, mediaId, durationMs, fit, doc }) => ({
        type,
        designId,
        mediaId,
        durationMs,
        fit,
        doc,
      })),
      target: targetBody,
      targetSummary: `${summary()} · ${plural(count?.count || 0, 'screen')}`,
      via: 'web',
      mode: when.mode,
    };
    if (when.mode === 'now' && when.until) body.expiresAt = new Date(when.until).toISOString();
    if (when.mode === 'schedule') {
      body.recurrence = { days: when.days, start: when.start, end: when.end };
      if (when.from) body.startsAt = new Date(when.from + 'T00:00').toISOString();
      if (when.to) body.expiresAt = new Date(when.to + 'T23:59').toISOString();
    }
    if (when.mode === 'override') body.expiresAt = new Date(when.overrideEnd).toISOString();
    return body;
  };
  const runEstimate = async () => {
    setEstimating(true);
    setEst(null);
    try {
      setEst(
        await post('/studio/publish/estimate', { items: payload().items, target: targetBody }),
      );
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setEstimating(false);
    }
  };
  const go = (n) => {
    setStep(n);
    if (n === 3) runEstimate();
  };
  const publish = async () => {
    setBusy(true);
    try {
      const r = await post('/studio/publish', payload());
      setDone(r);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const canNext = [
    items.length > 0,
    (count?.count || 0) > 0,
    when.mode !== 'schedule' || when.days.length > 0,
    true,
  ][step];
  const steps = ['What', 'Where', 'When', 'Check & publish'];

  if (done)
    return (
      <Card
        pad
        className="col"
        style={{
          alignItems: 'center',
          textAlign: 'center',
          padding: 48,
          gap: 10,
          maxWidth: 640,
          margin: '40px auto',
        }}
      >
        <span
          className={`ic ${done.needsApproval ? 'violet' : 'green'}`}
          style={{ width: 64, height: 64, borderRadius: 20, display: 'grid', placeItems: 'center' }}
        >
          {done.needsApproval ? <BadgeCheck size={30} /> : <CheckCircle2 size={30} />}
        </span>
        <h2 className="slab" style={{ fontSize: 26 }}>
          {done.needsApproval ? 'Sent for approval' : 'Published'}
        </h2>
        <p className="ink2" style={{ maxWidth: 440 }}>
          {done.needsApproval
            ? 'Head office will review this campaign. It goes to the screens as soon as it is approved.'
            : 'Your screens are collecting it now. Online screens usually show it within a minute; offline screens get it when they reconnect. You can close this page: delivery continues on its own.'}
        </p>
        <div className="row mt-8">
          <Button onClick={() => window.location.reload()}>Publish something else</Button>
          <Button
            kind="primary"
            icon={MonitorPlay}
            onClick={() => nav(`/studio/activity/${done.cueId}`)}
          >
            Track each screen
          </Button>
        </div>
      </Card>
    );

  return (
    <>
      <PageHead
        kicker="Publish"
        title="Publish to your screens"
        sub="Four short steps. LoopCue prepares a version for each screen's shape and tells you the download size before anything is sent."
      />
      <div className="steps">
        {steps.map((s, i) => (
          <button
            key={s}
            className={`step ${step === i ? 'on' : i < step ? 'done' : ''}`}
            onClick={() => i < step && go(i)}
            style={{ cursor: i < step ? 'pointer' : 'default' }}
          >
            <span className="n">{i < step ? <Check size={13} /> : i + 1}</span>
            {s}
          </button>
        ))}
      </div>

      {step === 0 && (
        <div className="grid g-main">
          <Card
            title="What should play?"
            sub="Designs, photos and videos play in this order, then repeat"
          >
            <div className="card-body">
              {items.length ? (
                <LoopItems items={items} setItems={setItems} />
              ) : (
                <Empty icon={ListVideo} title="Nothing added yet">
                  Choose a design, a photo or a whole loop.
                </Empty>
              )}
              <div className="row mt-12 wrap">
                <Button icon={Plus} onClick={() => setPick(true)}>
                  Add designs, photos or videos
                </Button>
                {items.some((i) => i.type === 'design') && items.length === 1 && (
                  <Link className="btn ghost" to={`/studio/designs/${items[0].designId}`}>
                    Edit this design first
                  </Link>
                )}
              </div>
            </div>
          </Card>
          <div className="col gap-16">
            <Card title="Or start from a loop">
              <div className="list">
                {(loops.data || []).map((l) => (
                  <button
                    key={l.id}
                    className="list-item"
                    onClick={() => {
                      setItems(
                        l.items.map((it, i) => ({
                          ...it,
                          key: `l${l.id}-${i}`,
                          label:
                            it.type === 'design'
                              ? designs.data?.find((y) => y.id === it.designId)?.name
                              : 'Photo or video',
                          doc:
                            it.type === 'design'
                              ? designs.data?.find((y) => y.id === it.designId)?.doc
                              : undefined,
                        })),
                      );
                      setTitle(l.name);
                    }}
                  >
                    <ListVideo size={16} color="var(--blue)" />
                    <span className="grow">{l.name}</span>
                    <span className="small muted">{plural(l.items.length, 'item')}</span>
                  </button>
                ))}
                {!loops.data?.length && <div className="list-item small muted">No loops yet</div>}
              </div>
            </Card>
            <Card title="Name this publish" sub="So you can find it in Activity">
              <div className="card-body">
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={items[0]?.label || 'e.g. Iced latte offer'}
                />
              </div>
            </Card>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="grid g-main">
          <Card title="Which screens?">
            <div className="card-body col gap-16">
              <div className="grid g4" style={{ gap: 8 }}>
                {[
                  ['screens', 'Pick screens', MonitorSmartphone],
                  ['branches', 'Outlets', Store],
                  ['groups', 'Groups', Layers],
                  ['all', 'Whole chain', MapPin],
                ].map(([k, l, Icon]) => (
                  <button
                    key={k}
                    type="button"
                    className={`choice ${target.kind === k ? 'on' : ''}`}
                    onClick={() => setTarget({ ...target, kind: k })}
                    style={{ flexDirection: 'column', alignItems: 'flex-start' }}
                  >
                    <span className="ic blue">
                      <Icon size={17} />
                    </span>
                    <b>{l}</b>
                  </button>
                ))}
              </div>
              {target.kind === 'screens' && (
                <div className="col gap-6">
                  {(screens.data || []).map((s) => {
                    const on = target.screenIds.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        className={`choice ${on ? 'on' : ''}`}
                        style={{ padding: '10px 12px', alignItems: 'center' }}
                        onClick={() =>
                          setTarget({
                            ...target,
                            screenIds: on
                              ? target.screenIds.filter((x) => x !== s.id)
                              : [...target.screenIds, s.id],
                          })
                        }
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          readOnly
                          style={{ width: 16, height: 16, accentColor: 'var(--blue)' }}
                        />
                        <div className="grow">
                          <b>{s.name}</b>
                          <span>
                            {s.branch_name || 'No outlet'} · {s.orientation} · {s.code}
                          </span>
                        </div>
                        {!s.status.online && (
                          <span className="pill red sm">
                            <WifiOff size={11} /> Offline · {ago(s.last_seen_at)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <div className="row">
                    <Button
                      size="sm"
                      kind="ghost"
                      onClick={() =>
                        setTarget({ ...target, screenIds: (screens.data || []).map((s) => s.id) })
                      }
                    >
                      Select all
                    </Button>
                    <Button
                      size="sm"
                      kind="ghost"
                      onClick={() => setTarget({ ...target, screenIds: [] })}
                    >
                      Clear
                    </Button>
                  </div>
                </div>
              )}
              {target.kind === 'branches' && (
                <div className="row wrap gap-6">
                  {(branches.data || []).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`chip ${target.branchIds.includes(b.id) ? 'on' : ''}`}
                      onClick={() =>
                        setTarget({
                          ...target,
                          branchIds: target.branchIds.includes(b.id)
                            ? target.branchIds.filter((x) => x !== b.id)
                            : [...target.branchIds, b.id],
                        })
                      }
                    >
                      <Store size={14} /> {b.name} <span className="muted tiny">{b.city}</span>
                    </button>
                  ))}
                </div>
              )}
              {target.kind === 'groups' && (
                <div className="row wrap gap-6">
                  {(groups.data || []).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className={`chip ${target.groupIds.includes(g.id) ? 'on' : ''}`}
                      onClick={() =>
                        setTarget({
                          ...target,
                          groupIds: target.groupIds.includes(g.id)
                            ? target.groupIds.filter((x) => x !== g.id)
                            : [...target.groupIds, g.id],
                        })
                      }
                    >
                      <Layers size={14} /> {g.name} <span className="muted tiny">{g.screens}</span>
                    </button>
                  ))}
                </div>
              )}
              {target.kind !== 'screens' && (
                <Field label="Only screens that are">
                  <Select
                    value={target.orientation}
                    onChange={(e) => setTarget({ ...target, orientation: e.target.value })}
                    options={[
                      ['', 'Any shape'],
                      ['landscape', 'Landscape'],
                      ['portrait', 'Portrait'],
                    ]}
                  />
                </Field>
              )}
            </div>
          </Card>
          <TargetSummary count={count} />
        </div>
      )}

      {step === 2 && (
        <div className="grid g-main">
          <Card title="When should it play?">
            <div className="card-body col gap-16">
              <div className="grid g3" style={{ gap: 8 }}>
                {[
                  [
                    'now',
                    'Play now',
                    'Replaces what is playing, until you change it',
                    MonitorPlay,
                    'green',
                  ],
                  [
                    'schedule',
                    'On a schedule',
                    'Dayparts like breakfast or lunch, every week',
                    CalendarClock,
                    'blue',
                  ],
                  [
                    'override',
                    'Temporary override',
                    'Takes over for a while, then the normal schedule resumes',
                    Sparkles,
                    'amber',
                  ],
                ].map(([k, l, d, Icon, tone]) => (
                  <button
                    key={k}
                    type="button"
                    className={`choice ${when.mode === k ? 'on' : ''}`}
                    onClick={() => setWhen({ ...when, mode: k })}
                    style={{ flexDirection: 'column', alignItems: 'flex-start' }}
                  >
                    <span className={`ic ${tone}`}>
                      <Icon size={17} />
                    </span>
                    <b>{l}</b>
                    <span>{d}</span>
                  </button>
                ))}
              </div>
              {when.mode === 'now' && (
                <Field
                  label="Stop automatically (optional)"
                  hint="Leave empty to keep playing until you publish something else. After it ends, screens skip it, even ones that were offline."
                >
                  <input
                    className="input"
                    type="datetime-local"
                    value={when.until}
                    onChange={(e) => setWhen({ ...when, until: e.target.value })}
                    style={{ maxWidth: 260 }}
                  />
                </Field>
              )}
              {when.mode === 'schedule' && (
                <>
                  <Field label="Days">
                    <div className="row wrap gap-6">
                      {DAYS.map((d, i) => (
                        <button
                          key={d}
                          type="button"
                          className={`chip ${when.days.includes(i) ? 'on' : ''}`}
                          onClick={() =>
                            setWhen({
                              ...when,
                              days: when.days.includes(i)
                                ? when.days.filter((x) => x !== i)
                                : [...when.days, i].sort(),
                            })
                          }
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </Field>
                  <div className="form-grid">
                    <Field label="Daily from" hint="In each screen's own time zone">
                      <Input
                        type="time"
                        value={when.start}
                        onChange={(e) => setWhen({ ...when, start: e.target.value })}
                      />
                    </Field>
                    <Field label="Until">
                      <Input
                        type="time"
                        value={when.end}
                        onChange={(e) => setWhen({ ...when, end: e.target.value })}
                      />
                    </Field>
                    <Field label="Campaign starts (optional)">
                      <Input
                        type="date"
                        value={when.from}
                        onChange={(e) => setWhen({ ...when, from: e.target.value })}
                      />
                    </Field>
                    <Field label="Campaign ends (optional)">
                      <Input
                        type="date"
                        value={when.to}
                        onChange={(e) => setWhen({ ...when, to: e.target.value })}
                      />
                    </Field>
                  </div>
                  <div className="row gap-6 wrap">
                    {[
                      ['Breakfast', '07:00', '11:00'],
                      ['Lunch', '12:00', '15:30'],
                      ['Evening', '17:00', '22:00'],
                      ['All day', '00:00', '23:59'],
                    ].map(([l, a, b]) => (
                      <button
                        key={l}
                        type="button"
                        className="chip"
                        onClick={() => setWhen({ ...when, start: a, end: b })}
                      >
                        <Clock size={13} /> {l} {a}–{b}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {when.mode === 'override' && (
                <Field
                  label="Ends at"
                  hint="When it ends, each screen goes back to whatever its schedule says is valid at that moment."
                >
                  <input
                    className="input"
                    type="datetime-local"
                    value={when.overrideEnd}
                    onChange={(e) => setWhen({ ...when, overrideEnd: e.target.value })}
                    style={{ maxWidth: 260 }}
                  />
                </Field>
              )}
            </div>
          </Card>
          <TargetSummary count={count} />
        </div>
      )}

      {step === 3 && (
        <div className="col gap-16">
          <Card
            title="Check each screen"
            sub="Each screen gets a version prepared for its shape and player"
            right={
              est && (
                <span className="small">
                  <Download size={14} style={{ verticalAlign: -2 }} />{' '}
                  {est.totalDownloadBytes ? (
                    <>
                      Total download <b>{bytes(est.totalDownloadBytes)}</b> across{' '}
                      {plural(est.targetCount, 'screen')}
                    </>
                  ) : (
                    'Nothing new to download: the players already have these files'
                  )}
                </span>
              )
            }
          >
            {estimating || !est ? (
              <div className="card-body col" style={{ alignItems: 'center', padding: 40 }}>
                <RefreshCw className="spin" color="var(--blue)" />
                <div className="muted">Preparing a version for each screen…</div>
              </div>
            ) : (
              <div className="card-body">
                <div className="row wrap" style={{ gap: 18, alignItems: 'flex-start' }}>
                  {est.screens.map((s) => {
                    const scr = screens.data?.find((x) => x.id === s.screenId);
                    const f = s.preview[0];
                    return (
                      <div
                        key={s.screenId}
                        className="col gap-6"
                        style={{ width: s.orientation === 'portrait' ? 150 : 270 }}
                      >
                        <ScreenFrame
                          w={s.width}
                          h={s.height}
                          src={f ? fileUrl(f.url) : null}
                          type={f?.type}
                          maxW={s.orientation === 'portrait' ? 136 : 256}
                          maxH={240}
                          stand={false}
                        />
                        <div>
                          <div style={{ fontWeight: 650 }} className="ellipsis">
                            {s.name}
                          </div>
                          <div className="tiny muted">
                            {s.width}×{s.height} · {s.tier} ·{' '}
                            {s.downloadBytes
                              ? `${bytes(s.downloadBytes)} to download`
                              : 'already on the player'}
                          </div>
                          {scr && !scr.status.online && (
                            <div className="tiny" style={{ color: 'var(--red)', fontWeight: 600 }}>
                              Offline since {fmtDateTime(scr.last_seen_at)}: delivered when it
                              reconnects
                            </div>
                          )}
                          {s.fits === false && (
                            <div className="tiny" style={{ color: 'var(--red)', fontWeight: 600 }}>
                              Not enough free storage
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {est.targetCount > est.screens.length && (
                  <div className="small muted mt-12">
                    Showing {est.screens.length} of {est.targetCount} screens.
                  </div>
                )}
                <div className="mt-16">
                  <Warnings
                    list={[
                      ...new Map(
                        est.screens.flatMap((s) =>
                          s.warnings.map((w) => [w.text, { ...w, text: `${s.name}: ${w.text}` }]),
                        ),
                      ).values(),
                    ]}
                  />
                </div>
              </div>
            )}
          </Card>
          <Card pad>
            <div className="row wrap gap-20">
              <div>
                <div className="small muted">Publishing</div>
                <b>{title || items[0]?.label}</b>
                <div className="small muted">{plural(items.length, 'item')}</div>
              </div>
              <div>
                <div className="small muted">To</div>
                <b>{plural(count?.count || 0, 'screen')}</b>
                <div className="small muted">{summary()}</div>
              </div>
              <div>
                <div className="small muted">When</div>
                <b>{MODE_LABEL[when.mode]}</b>
                <div className="small muted">
                  {when.mode === 'schedule'
                    ? `${when.days.map((d) => DAYS[d]).join(', ')} · ${when.start}–${when.end}`
                    : when.mode === 'override'
                      ? `until ${new Date(when.overrideEnd).toLocaleString('en-IN')}`
                      : when.until
                        ? `until ${new Date(when.until).toLocaleString('en-IN')}`
                        : 'until replaced'}
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      <div className="row mt-24">
        {step > 0 && (
          <Button icon={ArrowLeft} onClick={() => go(step - 1)}>
            Back
          </Button>
        )}
        <span className="spacer" />
        {step < 3 ? (
          <Button kind="primary" size="lg" disabled={!canNext} onClick={() => go(step + 1)}>
            Next: {steps[step + 1]} <ArrowRight size={18} />
          </Button>
        ) : (
          <Button
            kind="primary"
            size="lg"
            icon={Send}
            loading={busy}
            disabled={!est || estimating || (!canDo(me, 'publish') && !me.user.staff)}
            onClick={publish}
          >
            Publish to {plural(count?.count || 0, 'screen')}
          </Button>
        )}
      </div>
      {pick && (
        <ContentPicker
          onClose={() => setPick(false)}
          onPick={(chosen) => {
            setItems([
              ...items,
              ...chosen.map((c, i) => ({
                ...c,
                key: `${Date.now()}-${i}`,
                durationMs: c.durationMs || 12000,
              })),
            ]);
            if (!title) setTitle(chosen[0].label);
            setPick(false);
          }}
        />
      )}
    </>
  );
}

function TargetSummary({ count }) {
  const offline = (count?.screens || []).filter((s) => !s.online);
  return (
    <Card title="Final count" sub="Screens this will reach">
      <div className="card-body">
        <div className="amount big">{count ? count.count : '…'}</div>
        <div className="small muted">{count ? plural(count.count, 'screen') : 'Counting'}</div>
        {count?.outsideScope > 0 && (
          <div className="mt-8">
            <Note tone="red">
              {plural(count.outsideScope, 'screen')} are outside your outlet and will be left out.
            </Note>
          </div>
        )}
        {offline.length > 0 && (
          <div className="mt-12">
            <Note tone="amber" icon={WifiOff}>
              {plural(offline.length, 'screen is', 'screens are')} offline. They will get this when
              they reconnect, unless it has ended by then.
            </Note>
          </div>
        )}
      </div>
      {count?.screens?.length > 0 && (
        <div className="list">
          {count.screens.slice(0, 12).map((s) => (
            <div key={s.id} className="list-item small">
              <span className="dot" style={{ color: s.online ? 'var(--green)' : 'var(--red)' }} />
              <span className="grow ellipsis">{s.name}</span>
              <span className="muted">{s.orientation}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export function ActivityList() {
  const { data, error, reload } = useApi('/studio/cues?limit=80', { poll: 15000 });
  const [mode, setMode] = useState('all');
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const rows = (data || []).filter((c) => mode === 'all' || c.mode === mode);
  return (
    <>
      <PageHead
        kicker="Activity"
        title="Publish history"
        sub="Everything published, with the delivery state on each screen. Open one to retry, stop or restore it."
      />
      <Card
        right={
          <div className="seg">
            {[
              ['all', 'All'],
              ['now', 'Play now'],
              ['schedule', 'Scheduled'],
              ['override', 'Overrides'],
            ].map(([v, l]) => (
              <button key={v} className={mode === v ? 'on' : ''} onClick={() => setMode(v)}>
                {l}
              </button>
            ))}
          </div>
        }
        title={data ? plural(rows.length, 'publish', 'publishes') : 'Loading'}
      >
        {!data ? (
          <Loading />
        ) : rows.length ? (
          <div className="list">
            {rows.map((c) => (
              <Link key={c.id} to={`/studio/activity/${c.id}`} className="list-item">
                <span
                  className={`ic ${c.mode === 'override' ? 'amber' : c.mode === 'schedule' ? 'blue' : 'green'}`}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    display: 'grid',
                    placeItems: 'center',
                    flex: 'none',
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
                  <div className="small muted ellipsis">
                    {MODE_LABEL[c.mode]}
                    {c.recurrence ? ` · ${c.recurrence.start}–${c.recurrence.end}` : ''} ·{' '}
                    {c.target_summary} · {c.created_by_name}
                    {c.created_via === 'mobile' ? ' (phone)' : ''} · {fmtDateTime(c.created_at)}
                    {c.expires_at ? ` · ends ${fmtDateTime(c.expires_at)}` : ''}
                  </div>
                </div>
                <Counts counts={c.counts} status={c.status} />
              </Link>
            ))}
          </div>
        ) : (
          <Empty icon={History} title="Nothing here yet" />
        )}
      </Card>
    </>
  );
}

export function CueDetail() {
  const { id } = useParams();
  const { me } = useAuth();
  const nav = useNavigate();
  const { data, error, reload } = useApi(`/studio/cues/${id}`, { poll: 5000, deps: [id] });
  const [busy, run] = useAction();
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading rows={6} />;
  const { cue, targets } = data;
  const failed = targets.filter((t) => t.state === 'failed').length;
  const by = targets.reduce((m, t) => ((m[t.state] = (m[t.state] || 0) + 1), m), {});
  const canPub = canDo(me, 'publish') || me.user.staff;
  return (
    <>
      <PageHead
        crumbs={
          <>
            <Link to="/studio/activity">Activity</Link> /
          </>
        }
        kicker={MODE_LABEL[cue.mode]}
        title={cue.title}
        sub={`${cue.target_summary || plural(targets.length, 'screen')} · published by ${cue.created_by_name}${cue.created_via === 'mobile' ? ' from the phone' : ''} ${fmtDateTime(cue.created_at)}${cue.expires_at ? ` · ends ${fmtDateTime(cue.expires_at)}` : ''}${cue.restored_from ? ` · restored from #${cue.restored_from}` : ''}`}
        actions={
          canPub && (
            <>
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
                  Retry failed
                </Button>
              )}
              {cue.status === 'active' && (
                <Button
                  kind="danger"
                  icon={Square}
                  loading={busy === 'stop'}
                  onClick={() =>
                    confirm('Stop this on every screen? They go back to their schedule.') &&
                    run('stop', () => post(`/studio/cues/${cue.id}/stop`), 'Stopped').then(reload)
                  }
                >
                  Stop
                </Button>
              )}
              <Button
                kind="primary"
                icon={RotateCcw}
                loading={busy === 'restore'}
                onClick={() =>
                  run(
                    'restore',
                    () => post(`/studio/cues/${cue.id}/restore`),
                    'Restored to the same screens',
                  ).then((r) => r && nav(`/studio/activity/${r.cueId}`))
                }
              >
                Restore this version
              </Button>
            </>
          )
        }
      />
      {cue.status === 'pending_approval' && (
        <div style={{ marginBottom: 16 }}>
          <Note tone="amber" icon={BadgeCheck}>
            Waiting for head-office approval. Nothing has been sent to the screens yet.
          </Note>
        </div>
      )}
      <div className="grid g4" style={{ marginBottom: 16 }}>
        {[
          ['playing', 'Playing'],
          ['saved', 'Saved, ready'],
          ['queued', 'Waiting'],
          ['failed', 'Failed'],
        ].map(([k, l]) => (
          <div key={k} className="card pad">
            <div className="small muted">{l}</div>
            <div
              className="slab"
              style={{
                fontSize: 26,
                fontWeight: 700,
                color: k === 'failed' && by[k] ? 'var(--red)' : 'var(--navy)',
              }}
            >
              {k === 'queued' ? (by.queued || 0) + (by.downloading || 0) : by[k] || 0}
            </div>
          </div>
        ))}
      </div>
      <Card title="Each screen" sub="Updates live. Delivery continues after you close this page.">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Screen</th>
                <th>Progress</th>
                <th>State</th>
                <th>Detail</th>
                <th>Last contact</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {targets.map((t) => (
                <tr key={t.screen_id}>
                  <td>
                    <Link
                      to={`/studio/screens/${t.screen_id}`}
                      style={{ fontWeight: 620, color: 'var(--navy)' }}
                    >
                      {t.name}
                    </Link>
                    <div className="small muted">
                      {t.branch || '—'} · {t.orientation}
                    </div>
                  </td>
                  <td>
                    <StateTrack state={t.state} />
                    {t.state === 'downloading' && t.bytes_total ? (
                      <div className="bar mt-4" style={{ width: 90 }}>
                        <span
                          style={{ width: `${(100 * (t.bytes_done || 0)) / t.bytes_total}%` }}
                        />
                      </div>
                    ) : null}
                  </td>
                  <td>
                    <CueState state={t.state} />
                  </td>
                  <td className="small ink2" style={{ maxWidth: 320 }}>
                    {t.detail || '—'}
                    <div className="tiny muted">
                      updated {ago(t.updated_at, Date.parse(data.serverTime))}
                    </div>
                  </td>
                  <td className="small nowrap">
                    {t.online ? (
                      <span className="pill green sm">Online</span>
                    ) : (
                      <>
                        <span className="pill red sm">
                          <WifiOff size={11} /> Offline
                        </span>
                        <div className="tiny muted mt-4">
                          {t.last_seen_at ? fmtDateTime(t.last_seen_at) : 'never'}
                        </div>
                      </>
                    )}
                  </td>
                  <td className="r">
                    {t.state === 'failed' && canPub && (
                      <Button
                        size="sm"
                        icon={RefreshCw}
                        onClick={() =>
                          run(
                            `r${t.screen_id}`,
                            () => post(`/studio/cues/${cue.id}/retry`, { screenId: t.screen_id }),
                            'Retrying',
                          ).then(reload)
                        }
                      >
                        Retry
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card className="mt-16" title="Content">
        <div className="list">
          {cue.items.map((i, k) => (
            <div key={k} className="list-item">
              <span className="tiny muted" style={{ width: 18 }}>
                {k + 1}
              </span>
              <span className="grow" style={{ fontWeight: 580 }}>
                {i.label}
              </span>
              <span className="small muted">{Math.round(i.durationMs / 1000)} s</span>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
