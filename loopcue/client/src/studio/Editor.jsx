// Designs: the template gallery and the split-screen editor with live previews prepared by
// the server at landscape, portrait and LED sizes (the same renderer the players get).
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Copy,
  Image as ImageIcon,
  Languages,
  LayoutTemplate,
  Lock,
  LockOpen,
  Plus,
  QrCode,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import { bytes, del, fileUrl, plural, post, put } from '../api.js';
import {
  Button,
  Card,
  Check,
  Empty,
  ErrorState,
  Field,
  Input,
  Loading,
  PageHead,
  ScreenFrame,
  Seg,
  Select,
  Textarea,
  Warnings,
  canDo,
  useApi,
  useAuth,
  useToast,
} from '../ui.jsx';
import { ContentPicker, DesignSwatch, MediaThumb } from './Content.jsx';

const ZONE_TYPES = [
  ['media', 'Photo or video'],
  ['text', 'Text & price'],
  ['prices', 'Price list'],
  ['qr', 'QR code'],
  ['playlist', 'Playlist'],
  ['schedule', 'Schedule / directory'],
];
const SLOTS = { full: ['a'], split50: ['a', 'b'], split70: ['a', 'b'], three: ['a', 'b', 'c'] };
const LAYOUT_PICK = [
  ['full', 'Full screen', '1fr', '1fr', 1],
  ['split50', 'Equal split', '1fr 1fr', '1fr', 2],
  ['split70', '70 / 30', '7fr 3fr', '1fr', 2],
  ['three', 'Three zones', '2fr 1fr', '1fr 1fr', 3],
  ['grid', 'Custom grid', '1fr 1fr', '1fr 1fr', 4],
];
const SIZES = {
  landscape: { w: 1920, h: 1080, label: 'Landscape 1920×1080' },
  portrait: { w: 1080, h: 1920, label: 'Portrait 1080×1920' },
  led: { w: 1536, h: 384, label: 'LED strip 1536×384' },
};
const LETTERS = 'abcdefghijkl';

export function Designs() {
  const { me } = useAuth();
  const designs = useApi('/studio/designs');
  const templates = useApi('/studio/templates');
  const nav = useNavigate();
  const toast = useToast();
  const [cat, setCat] = useState('all');
  const create = async (t) => {
    try {
      const r = await post('/studio/designs', { name: t.name, templateKey: t.key });
      nav(`/studio/designs/${r.id}`);
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  if (designs.error) return <ErrorState error={designs.error} onRetry={designs.reload} />;
  const cats = [...new Set((templates.data?.templates || []).map((t) => t.category))];
  const canCreate = canDo(me, 'content') || me.user.staff;
  return (
    <>
      <PageHead
        kicker="Content"
        title="Designs & templates"
        sub="Head office sets the logo, fonts and layout; outlets change the approved fields, like a price or today's offer."
      />
      <h3 style={{ fontSize: 16, marginBottom: 12 }}>Your designs</h3>
      {!designs.data ? (
        <Loading />
      ) : designs.data.length ? (
        <div
          className="media-grid"
          style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}
        >
          {designs.data.map((d) => (
            <Link
              key={d.id}
              to={`/studio/designs/${d.id}`}
              className="card media-card"
              style={{ color: 'inherit', textDecoration: 'none' }}
            >
              <div className="ph" style={{ aspectRatio: '16/9' }}>
                <DesignSwatch doc={d.doc} />
              </div>
              <div className="info">
                <div className="row gap-6">
                  <span className="ellipsis grow" style={{ fontWeight: 650 }}>
                    {d.name}
                  </span>
                  {d.locked.length > 0 && (
                    <Lock size={13} color="var(--ink-3)" title="Parts locked by head office" />
                  )}
                </div>
                <div className="tiny muted">
                  {d.branch_name ? `${d.branch_name} copy` : 'Head office'} · edited by{' '}
                  {d.updated_by_name || '—'}
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <Card>
          <Empty icon={LayoutTemplate} title="No designs yet">
            Start from one of the templates below.
          </Empty>
        </Card>
      )}
      {canCreate && (
        <>
          <div className="row mt-24" style={{ marginBottom: 12 }}>
            <h3 style={{ fontSize: 16 }}>Start from a template</h3>
            <span className="spacer" />
            <Seg
              value={cat}
              onChange={setCat}
              options={[['all', 'All'], ...cats.map((c) => [c, c])]}
            />
          </div>
          <div
            className="media-grid"
            style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}
          >
            {(templates.data?.templates || [])
              .filter((t) => cat === 'all' || t.category === cat)
              .map((t) => (
                <button key={t.key} className="card media-card" onClick={() => create(t)}>
                  <div className="ph" style={{ aspectRatio: '16/9' }}>
                    <DesignSwatch doc={t.doc} />
                  </div>
                  <div className="info">
                    <div style={{ fontWeight: 650 }}>{t.name}</div>
                    <div className="tiny muted">{t.description}</div>
                  </div>
                </button>
              ))}
          </div>
        </>
      )}
    </>
  );
}

function useDebounced(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function DesignEditor() {
  const { id } = useParams();
  const { me } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const { data, error, reload } = useApi(`/studio/designs/${id}`, { deps: [id] });
  const templates = useApi('/studio/templates');
  const screens = useApi('/studio/screens');
  const media = useApi('/studio/media');
  const [doc, setDoc] = useState(null);
  const [name, setName] = useState('');
  const [locked, setLocked] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [size, setSize] = useState('landscape');
  const [led, setLed] = useState({ w: 1536, h: 384 });
  const [previews, setPreviews] = useState({});
  const [rendering, setRendering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pick, setPick] = useState(null);
  const reqId = useRef(0);
  useEffect(() => {
    if (data) {
      setDoc(structuredClone(data.doc));
      setName(data.name);
      setLocked(data.locked);
      setDirty(false);
    }
  }, [data]);

  const headOffice =
    me.user.staff ||
    me.user.role === 'client_admin' ||
    (me.user.role === 'hq_editor' && !data?.branch_id);
  const isLocked = (part) => !headOffice && locked.includes(part);
  const update = (fn) => {
    setDoc((d) => {
      const next = structuredClone(d);
      fn(next);
      return next;
    });
    setDirty(true);
  };

  // Live previews: the selected size large, the other two small, so reflow is visible.
  const dDoc = useDebounced(doc, 450);
  const target = size.startsWith('screen:')
    ? { screenId: Number(size.slice(7)) }
    : size === 'led'
      ? { width: led.w, height: led.h }
      : { width: SIZES[size].w, height: SIZES[size].h };
  const dTarget = useDebounced(JSON.stringify(target), 300);
  useEffect(() => {
    if (!dDoc) return;
    const my = ++reqId.current;
    setRendering(true);
    const sizes = { main: JSON.parse(dTarget) };
    for (const k of ['landscape', 'portrait', 'led'])
      if (k !== size)
        sizes[k] =
          k === 'led' ? { width: led.w, height: led.h } : { width: SIZES[k].w, height: SIZES[k].h };
    Promise.all(
      Object.entries(sizes).map(([k, t]) =>
        post('/studio/designs/preview', { doc: dDoc, ...t })
          .then((r) => [k, r])
          .catch((e) => [k, { error: e.message, frames: [], warnings: [] }]),
      ),
    ).then((list) => {
      if (my === reqId.current) {
        setPreviews(Object.fromEntries(list));
        setRendering(false);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dDoc, dTarget]);

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!doc || !data) return <Loading rows={8} />;

  const save = async (andPublish) => {
    setSaving(true);
    try {
      const r = await put(`/studio/designs/${data.id}`, { doc, name, locked });
      setDirty(false);
      if (r.copied) toast('Saved as your outlet’s own copy. Head office’s original is unchanged.');
      else toast('Design saved');
      if (andPublish) nav(`/studio/publish?design=${r.id}`);
      else if (r.copied) nav(`/studio/designs/${r.id}`, { replace: true });
      else reload();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };
  const duplicate = async () => {
    const r = await post('/studio/designs', { name: `${name} (copy)`, doc, locked });
    nav(`/studio/designs/${r.id}`);
  };
  const remove = async () => {
    if (!confirm(`Archive "${name}"? Publishes that already use it keep playing.`)) return;
    try {
      await del(`/studio/designs/${data.id}`);
      nav('/studio/designs');
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const setLayout = (layout) =>
    update((d) => {
      d.layout = layout;
      const slots = layout === 'grid' ? gridSlots(d) : SLOTS[layout];
      if (layout === 'grid' && !d.grid) {
        d.grid = { cols: 2, rows: 2, cells: [] };
        d.grid.cells = autoCells(2, 2);
      }
      for (const s of slots)
        if (!d.zones.find((z) => z.id === s))
          d.zones.push({ id: s, type: 'text', title: 'Your text', title_hi: '' });
      d.zones.sort((a, b) => a.id.localeCompare(b.id));
    });
  const main = previews.main;
  const frame = main?.frames?.[0];
  const mainSize = size.startsWith('screen:')
    ? (() => {
        const s = screens.data?.find((x) => x.id === Number(size.slice(7)));
        return s ? { w: s.width, h: s.height } : SIZES.landscape;
      })()
    : size === 'led'
      ? led
      : SIZES[size];
  const slots = doc.layout === 'grid' ? gridSlots(doc) : SLOTS[doc.layout] || ['a'];
  const visibleZones = doc.zones.filter((z) => slots.includes(z.id));
  const allWarnings = [
    ...(main?.warnings || []).map((w) => ({ ...w, text: w.text })),
    ...['landscape', 'portrait', 'led']
      .filter((k) => previews[k] && k !== size)
      .flatMap((k) =>
        (previews[k].warnings || [])
          .filter((w) => !(main?.warnings || []).some((m) => m.text === w.text))
          .map((w) => ({ ...w, text: `${SIZES[k].label.split(' ')[0]}: ${w.text}` })),
      ),
  ];

  return (
    <>
      <PageHead
        crumbs={
          <>
            <Link to="/studio/designs">Designs</Link> /
          </>
        }
        title={
          <input
            className="input slab"
            value={name}
            onChange={(e) => (setName(e.target.value), setDirty(true))}
            style={{
              fontSize: 24,
              fontWeight: 700,
              height: 46,
              border: '1px solid transparent',
              background: 'transparent',
              padding: '0 6px',
              marginLeft: -7,
              width: 'min(560px, 100%)',
            }}
            aria-label="Design name"
          />
        }
        sub={
          data.branch_id
            ? 'Your outlet’s copy of a head-office design.'
            : locked.length
              ? headOffice
                ? 'You are head office: you can change locked parts and choose what outlets may edit.'
                : 'Head office has locked some parts of this design. Fields you can change are open.'
              : 'Changes preview instantly at each screen size.'
        }
        actions={
          <>
            <Button kind="ghost" icon={Copy} onClick={duplicate}>
              Duplicate
            </Button>
            <Button kind="ghost" icon={Trash2} onClick={remove} aria-label="Archive" />
            <Button icon={Save} loading={saving} disabled={!dirty} onClick={() => save(false)}>
              {dirty ? 'Save' : 'Saved'}
            </Button>
            <Button kind="primary" icon={Send} loading={saving} onClick={() => save(true)}>
              Save & publish
            </Button>
          </>
        }
      />
      <div className="editor">
        {/* left: layout, theme, header, ticker */}
        <div className="col gap-16">
          <Card title="Layout" right={isLocked('theme') && <LockBadge />}>
            <div className="card-body">
              <div className="layout-pick">
                {LAYOUT_PICK.map(([k, l, cols, rows, n]) => (
                  <button
                    key={k}
                    className={doc.layout === k ? 'on' : ''}
                    disabled={isLocked('theme')}
                    onClick={() => setLayout(k)}
                  >
                    <span
                      className="mini"
                      style={{ gridTemplateColumns: cols, gridTemplateRows: rows }}
                    >
                      {Array.from({ length: n }, (_, i) => (
                        <i
                          key={i}
                          style={k === 'three' && i === 0 ? { gridRow: '1 / 3' } : undefined}
                        />
                      ))}
                    </span>
                    {l}
                  </button>
                ))}
              </div>
              {doc.layout === 'grid' && (
                <div className="row mt-12">
                  <Field label="Columns">
                    <Input
                      type="number"
                      min={1}
                      max={4}
                      value={doc.grid?.cols || 2}
                      disabled={isLocked('theme')}
                      onChange={(e) =>
                        update(
                          (d) => (
                            (d.grid.cols = clamp(e.target.value, 1, 4)),
                            (d.grid.cells = autoCells(d.grid.cols, d.grid.rows)),
                            ensureZones(d)
                          ),
                        )
                      }
                    />
                  </Field>
                  <Field label="Rows">
                    <Input
                      type="number"
                      min={1}
                      max={3}
                      value={doc.grid?.rows || 2}
                      disabled={isLocked('theme')}
                      onChange={(e) =>
                        update(
                          (d) => (
                            (d.grid.rows = clamp(e.target.value, 1, 3)),
                            (d.grid.cells = autoCells(d.grid.cols, d.grid.rows)),
                            ensureZones(d)
                          ),
                        )
                      }
                    />
                  </Field>
                </div>
              )}
              <Field
                label="Safe margin"
                className="mt-12"
                hint="Keeps text clear of screen edges and bezels"
              >
                <Select
                  value={String(doc.safeMargin ?? 0.03)}
                  disabled={isLocked('theme')}
                  onChange={(e) => update((d) => (d.safeMargin = Number(e.target.value)))}
                  options={[
                    ['0', 'None (edge to edge)'],
                    ['0.03', 'Standard (3%)'],
                    ['0.06', 'Wide (6%) for bezels and LED'],
                  ]}
                />
              </Field>
            </div>
          </Card>
          <Card
            title="Look"
            sub="Logo, fonts and colours"
            right={
              isLocked('theme') ? (
                <LockBadge />
              ) : (
                headOffice && (
                  <LockToggle
                    part="theme"
                    locked={locked}
                    setLocked={(l) => (setLocked(l), setDirty(true))}
                  />
                )
              )
            }
          >
            <div className="card-body col">
              <Field label="Font">
                <div className="col gap-6">
                  {(templates.data?.fonts || []).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      disabled={isLocked('theme')}
                      className={`choice ${doc.theme.font === f.key ? 'on' : ''}`}
                      style={{ padding: '9px 12px' }}
                      onClick={() => update((d) => (d.theme.font = f.key))}
                    >
                      <div>
                        <b
                          style={{
                            fontFamily:
                              f.key === 'DejaVu Serif'
                                ? 'Georgia, serif'
                                : f.key === 'FreeSans'
                                  ? 'Arial, "Noto Sans Devanagari", sans-serif'
                                  : 'var(--sans)',
                            fontSize: 15,
                          }}
                        >
                          {f.sample}
                        </b>
                        <span>{f.label}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </Field>
              <div className="grid g2" style={{ gap: 8 }}>
                {[
                  ['bg', 'Background'],
                  ['panel', 'Panels'],
                  ['fg', 'Text'],
                  ['accent', 'Accent & prices'],
                ].map(([k, l]) => (
                  <label
                    key={k}
                    className="row gap-6 small"
                    style={{
                      padding: 6,
                      border: '1px solid var(--line)',
                      borderRadius: 10,
                      opacity: isLocked('theme') ? 0.6 : 1,
                    }}
                  >
                    <input
                      type="color"
                      value={doc.theme[k] || '#ffffff'}
                      disabled={isLocked('theme')}
                      onChange={(e) => update((d) => (d.theme[k] = e.target.value))}
                      style={{ width: 28, height: 28, border: 0, padding: 0, background: 'none' }}
                    />
                    {l}
                  </label>
                ))}
              </div>
              <Field label="Logo">
                <div className="row">
                  {doc.theme.logoMediaId ? (
                    <MediaThumb
                      m={{ id: doc.theme.logoMediaId, kind: 'image', status: 'ready' }}
                      size={64}
                    />
                  ) : (
                    <span className="small muted grow">No logo</span>
                  )}
                  <Button
                    size="sm"
                    disabled={isLocked('theme')}
                    onClick={() => setPick({ kind: 'logo' })}
                  >
                    {doc.theme.logoMediaId ? 'Change' : 'Choose'}
                  </Button>
                </div>
              </Field>
              <Field label="Brand name">
                <Input
                  value={doc.theme.brandName || ''}
                  disabled={isLocked('theme')}
                  onChange={(e) => update((d) => (d.theme.brandName = e.target.value))}
                />
              </Field>
            </div>
          </Card>
          <Card
            title="Header strip"
            right={
              isLocked('header') ? (
                <LockBadge />
              ) : (
                headOffice && (
                  <LockToggle
                    part="header"
                    locked={locked}
                    setLocked={(l) => (setLocked(l), setDirty(true))}
                  />
                )
              )
            }
          >
            <div className="card-body col">
              <Check
                checked={doc.header?.enabled}
                disabled={isLocked('header')}
                onChange={(v) => update((d) => (d.header = { ...(d.header || {}), enabled: v }))}
              >
                Show logo and title across the top
              </Check>
              {doc.header?.enabled && (
                <Bilingual
                  obj={doc.header}
                  field="title"
                  disabled={isLocked('header')}
                  onChange={(f, v) => update((d) => (d.header[f] = v))}
                />
              )}
            </div>
          </Card>
          <Card title="Footer ticker">
            <div className="card-body col">
              <Check
                checked={doc.ticker?.enabled}
                onChange={(v) => update((d) => (d.ticker = { ...(d.ticker || {}), enabled: v }))}
              >
                Scrolling message along the bottom
              </Check>
              {doc.ticker?.enabled && (
                <Bilingual
                  obj={doc.ticker}
                  field="text"
                  onChange={(f, v) => update((d) => (d.ticker[f] = v))}
                />
              )}
            </div>
          </Card>
        </div>

        {/* centre: preview */}
        <div className="col gap-16" style={{ position: 'sticky', top: 72 }}>
          <Card>
            <div className="card-head row wrap">
              <Select
                value={size}
                onChange={(e) => setSize(e.target.value)}
                options={[
                  ['landscape', 'Landscape · 1920×1080'],
                  ['portrait', 'Portrait · 1080×1920'],
                  ['led', `LED · ${led.w}×${led.h}`],
                  ...(screens.data || []).map((s) => [
                    `screen:${s.id}`,
                    `${s.name} · ${s.width}×${s.height}`,
                  ]),
                ]}
                style={{ maxWidth: 280 }}
              />
              {size === 'led' && (
                <div className="row gap-6">
                  <Input
                    type="number"
                    value={led.w}
                    onChange={(e) => setLed({ ...led, w: clamp(e.target.value, 64, 7680) })}
                    style={{ width: 90 }}
                  />
                  ×
                  <Input
                    type="number"
                    value={led.h}
                    onChange={(e) => setLed({ ...led, h: clamp(e.target.value, 64, 7680) })}
                    style={{ width: 90 }}
                  />
                </div>
              )}
              <div className="right">
                <div className="seg">
                  <button
                    className={doc.lang !== 'hi' ? 'on' : ''}
                    onClick={() => update((d) => (d.lang = 'en'))}
                  >
                    English
                  </button>
                  <button
                    className={doc.lang === 'hi' ? 'on' : ''}
                    onClick={() => update((d) => (d.lang = 'hi'))}
                  >
                    हिन्दी
                  </button>
                </div>
              </div>
            </div>
            <div
              className="card-body"
              style={{
                display: 'grid',
                placeItems: 'center',
                background: 'linear-gradient(180deg, var(--bg-soft), #fff)',
                minHeight: 300,
              }}
            >
              <div
                style={{
                  position: 'relative',
                  opacity: rendering ? 0.75 : 1,
                  transition: 'opacity .2s',
                }}
              >
                <ScreenFrame
                  w={mainSize.w}
                  h={mainSize.h}
                  src={frame ? fileUrl(frame.url) : null}
                  type={frame?.type}
                  label="Design preview"
                  maxW={560}
                  maxH={420}
                />
              </div>
              {main?.frames?.length > 1 && (
                <div className="small muted">
                  Playlist zone: {plural(main.frames.length, 'frame')} in rotation
                </div>
              )}
              {main?.error && <div className="error-box mt-8">{main.error}</div>}
            </div>
            <div className="card-foot small">
              <span className="muted">
                {rendering
                  ? 'Updating preview…'
                  : `Download for this screen: ${bytes(main?.bytes)}`}
              </span>
              <span className="spacer" />
              <span className="muted">Prepared by the same renderer your players use</span>
            </div>
          </Card>
          <Card title="Reflow check" sub="The same design on the other screen shapes">
            <div
              className="card-body row wrap"
              style={{ justifyContent: 'center', gap: 20, alignItems: 'flex-end' }}
            >
              {['landscape', 'portrait', 'led']
                .filter((k) => k !== size)
                .map((k) => {
                  const p = previews[k];
                  const s = k === 'led' ? led : SIZES[k];
                  const f = p?.frames?.[0];
                  const bad = (p?.warnings || []).length;
                  return (
                    <button
                      key={k}
                      onClick={() => setSize(k)}
                      style={{
                        border: 0,
                        background: 'none',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <ScreenFrame
                        w={s.w}
                        h={s.h}
                        src={f ? fileUrl(f.url) : null}
                        type={f?.type}
                        maxW={200}
                        maxH={150}
                        stand={false}
                      />
                      <span className="small" style={{ fontWeight: 600 }}>
                        {SIZES[k].label.split(' ')[0]}{' '}
                        {bad ? (
                          <span className="pill amber sm">{plural(bad, 'warning')}</span>
                        ) : (
                          <span className="pill green sm">OK</span>
                        )}
                      </span>
                    </button>
                  );
                })}
            </div>
          </Card>
          {allWarnings.length > 0 && (
            <Card
              title="Check before publishing"
              sub="Text that doesn't fit, crops into protected areas, and layouts some players can't show"
            >
              <div className="card-body">
                <Warnings list={allWarnings} />
              </div>
            </Card>
          )}
        </div>

        {/* right: zones */}
        <div className="col gap-16">
          <div className="row">
            <h3 style={{ fontSize: 15 }}>Zones</h3>
            <span className="small muted">{plural(visibleZones.length, 'zone')}</span>
          </div>
          {visibleZones.map((z) => (
            <ZoneEditor
              key={z.id}
              z={z}
              doc={doc}
              media={media.data || []}
              locked={isLocked(`zone:${z.id}`)}
              headOffice={headOffice}
              lockedList={locked}
              setLocked={(l) => (setLocked(l), setDirty(true))}
              typeLocked={isLocked('theme')}
              onChange={(fn) =>
                update((d) =>
                  fn(
                    d.zones.find((x) => x.id === z.id),
                    d,
                  ),
                )
              }
              onPick={(kind) => setPick({ kind, zone: z.id })}
            />
          ))}
          <Card title="Sound">
            <div className="card-body">
              <Select
                value={doc.audio || 'mute'}
                onChange={(e) => update((d) => (d.audio = e.target.value))}
                options={[
                  ['mute', 'Muted'],
                  ...visibleZones
                    .filter((z) => z.type === 'media')
                    .map((z) => [z.id, `Play sound from zone ${z.id.toUpperCase()}`]),
                ]}
              />
              <div className="tiny muted mt-4">
                Only one zone can play sound. Many venues prefer muted screens.
              </div>
            </div>
          </Card>
        </div>
      </div>
      {pick && (
        <ContentPicker
          only="media"
          multiple={pick.kind === 'playlist'}
          onClose={() => setPick(null)}
          onPick={(chosen) => {
            update((d) => {
              if (pick.kind === 'logo') d.theme.logoMediaId = chosen[0].mediaId;
              else {
                const z = d.zones.find((x) => x.id === pick.zone);
                if (pick.kind === 'playlist')
                  z.items = [
                    ...(z.items || []),
                    ...chosen.map((c) => ({
                      mediaId: c.mediaId,
                      durationMs: c.durationMs || 8000,
                    })),
                  ];
                else {
                  z.mediaId = chosen[0].mediaId;
                  const m = chosen[0].m;
                  if (m) z.focal = { x: m.focal_x ?? 0.5, y: m.focal_y ?? 0.5 };
                }
              }
            });
            setPick(null);
          }}
        />
      )}
    </>
  );
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, Math.round(Number(v) || a)));
function autoCells(cols, rows) {
  const cells = [];
  let i = 0;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      cells.push({ zone: LETTERS[i++], col: c, row: r, colSpan: 1, rowSpan: 1 });
  return cells;
}
const gridSlots = (d) => (d.grid?.cells || []).map((c) => c.zone);
function ensureZones(d) {
  for (const s of gridSlots(d))
    if (!d.zones.find((z) => z.id === s)) d.zones.push({ id: s, type: 'text', title: 'Your text' });
}

const LockBadge = () => (
  <span className="pill sm" title="Locked by head office">
    <Lock size={11} /> Locked
  </span>
);
function LockToggle({ part, locked, setLocked }) {
  const on = locked.includes(part);
  return (
    <button
      type="button"
      className={`pill sm ${on ? 'navy' : 'outline'}`}
      style={{ cursor: 'pointer', border: on ? 0 : undefined }}
      onClick={() => setLocked(on ? locked.filter((x) => x !== part) : [...locked, part])}
      title={
        on
          ? 'Outlets cannot change this. Click to allow.'
          : 'Outlets can change this. Click to lock.'
      }
    >
      {on ? <Lock size={11} /> : <LockOpen size={11} />}{' '}
      {on ? 'Locked for outlets' : 'Outlets can edit'}
    </button>
  );
}

// English and Hindi side by side; the screen shows the language chosen above the preview.
function Bilingual({ obj, field, onChange, disabled, multiline, label }) {
  const C = multiline ? Textarea : Input;
  return (
    <div className="col gap-6">
      {label && (
        <span className="small" style={{ fontWeight: 600, color: 'var(--ink-2)' }}>
          {label}
        </span>
      )}
      <C
        value={obj?.[field] || ''}
        disabled={disabled}
        onChange={(e) => onChange(field, e.target.value)}
        placeholder="English"
        rows={multiline ? 3 : undefined}
      />
      <div className="input-group">
        <span className="addon">
          <Languages size={14} />
        </span>
        <input
          className="input"
          lang="hi"
          value={obj?.[`${field}_hi`] || ''}
          disabled={disabled}
          onChange={(e) => onChange(`${field}_hi`, e.target.value)}
          placeholder="हिन्दी (optional)"
        />
      </div>
    </div>
  );
}

function ZoneEditor({
  z,
  doc,
  media,
  locked,
  headOffice,
  lockedList,
  setLocked,
  typeLocked,
  onChange,
  onPick,
}) {
  const m = z.mediaId ? media.find((x) => x.id === z.mediaId) : null;
  const set = (k, v) => onChange((zz) => (zz[k] = v));
  const changeType = (type) =>
    onChange((zz) => {
      const keep = { id: zz.id, type };
      Object.keys(zz).forEach((k) => delete zz[k]);
      Object.assign(
        zz,
        keep,
        type === 'media'
          ? { mediaId: null, fit: 'fill', focal: { x: 0.5, y: 0.5 } }
          : type === 'text'
            ? { title: 'Your text', title_hi: '' }
            : type === 'prices'
              ? { heading: 'Menu', items: [{ name: 'Item', price_paise: 10000 }] }
              : type === 'qr'
                ? { url: 'https://', caption: 'Scan to order' }
                : type === 'schedule'
                  ? {
                      heading: "Today's events",
                      rows: [{ time: '10:00', title: 'Event', place: 'Hall', direction: 'right' }],
                    }
                  : { items: [] },
      );
    });
  return (
    <div className={`zone-card ${locked ? 'locked' : ''}`}>
      <div className="zh">
        <span className="zone-badge">{z.id}</span>
        <Select
          value={z.type}
          disabled={locked || typeLocked}
          onChange={(e) => changeType(e.target.value)}
          options={ZONE_TYPES}
          style={{ height: 32, flex: 1 }}
        />
        {locked ? (
          <LockBadge />
        ) : (
          headOffice && (
            <LockToggle part={`zone:${z.id}`} locked={lockedList} setLocked={setLocked} />
          )
        )}
      </div>
      <fieldset
        disabled={locked}
        style={{ border: 0, padding: 0, margin: 0 }}
        className="col gap-6"
      >
        {z.type === 'media' && (
          <>
            <div className="row">
              {z.mediaId ? (
                <MediaThumb m={m || { id: z.mediaId, kind: 'image', status: 'ready' }} size={72} />
              ) : (
                <span className="thumb" style={{ width: 72, height: 54 }}>
                  <ImageIcon size={18} />
                </span>
              )}
              <div className="grow small">
                <div style={{ fontWeight: 600 }} className="ellipsis">
                  {m?.name || (z.mediaId ? 'Photo' : 'No photo yet')}
                </div>
                <div className="muted tiny">
                  {m?.kind === 'video' ? 'Video · Lite players get one video stream' : 'Photo'}
                </div>
              </div>
              <Button size="sm" onClick={() => onPick('media')}>
                {z.mediaId ? 'Change' : 'Choose'}
              </Button>
            </div>
            <div className="row gap-6">
              <Seg
                value={z.fit || 'fill'}
                onChange={(v) => set('fit', v)}
                options={[
                  ['fill', 'Fill (crop)'],
                  ['fit', 'Fit (whole)'],
                ]}
              />
            </div>
            {(z.fit || 'fill') === 'fill' && z.mediaId && (
              <FocalPicker
                mediaId={z.mediaId}
                focal={z.focal || { x: 0.5, y: 0.5 }}
                protect={z.protect}
                onChange={(f) => set('focal', f)}
                onProtect={(p) => set('protect', p)}
              />
            )}
          </>
        )}
        {z.type === 'text' && (
          <>
            <Bilingual obj={z} field="kicker" label="Small heading" onChange={set} />
            <Bilingual obj={z} field="title" label="Main text" onChange={set} />
            <Field label="Price (optional)">
              <div className="row gap-6">
                <div className="input-group">
                  <span className="addon">₹</span>
                  <input
                    className="input money"
                    inputMode="decimal"
                    value={z.price_paise != null ? z.price_paise / 100 : ''}
                    onChange={(e) =>
                      set(
                        'price_paise',
                        e.target.value === '' ? null : Math.round(Number(e.target.value) * 100),
                      )
                    }
                  />
                </div>
              </div>
            </Field>
            <Bilingual obj={z} field="body" label="Details" onChange={set} />
            <div className="row gap-16">
              <Check
                checked={z.align === 'center'}
                onChange={(v) => set('align', v ? 'center' : 'start')}
              >
                Centre
              </Check>
              <Check checked={z.inverse} onChange={(v) => set('inverse', v)}>
                Dark panel
              </Check>
            </div>
          </>
        )}
        {z.type === 'prices' && (
          <>
            <Bilingual obj={z} field="heading" label="Heading" onChange={set} />
            {z.feedId && (
              <div className="note-box" style={{ padding: '8px 10px', fontSize: 12 }}>
                Prices and sold-out marks update from your POS feed automatically.
              </div>
            )}
            <div className="col gap-6">
              {(z.items || []).map((it, i) => (
                <div
                  key={i}
                  className="col gap-4"
                  style={{ padding: 8, borderRadius: 10, background: 'var(--bg-soft)' }}
                >
                  <div className="price-row">
                    <Input
                      value={it.name}
                      onChange={(e) => onChange((zz) => (zz.items[i].name = e.target.value))}
                      placeholder="Item"
                    />
                    <div className="input-group">
                      <span className="addon">₹</span>
                      <input
                        className="input money"
                        inputMode="decimal"
                        value={it.price_paise / 100}
                        onChange={(e) =>
                          onChange(
                            (zz) =>
                              (zz.items[i].price_paise = Math.round(
                                Number(e.target.value || 0) * 100,
                              )),
                          )
                        }
                      />
                    </div>
                    <Button
                      size="sm"
                      kind="ghost"
                      icon={Trash2}
                      onClick={() => onChange((zz) => zz.items.splice(i, 1))}
                      aria-label="Remove"
                    />
                  </div>
                  <div className="row gap-6">
                    <input
                      className="input"
                      lang="hi"
                      style={{ height: 32 }}
                      value={it.name_hi || ''}
                      onChange={(e) => onChange((zz) => (zz.items[i].name_hi = e.target.value))}
                      placeholder="हिन्दी नाम"
                    />
                    <Check
                      checked={it.sold_out}
                      onChange={(v) => onChange((zz) => (zz.items[i].sold_out = v))}
                    >
                      <span className="nowrap small">Sold out</span>
                    </Check>
                  </div>
                </div>
              ))}
              <Button
                size="sm"
                icon={Plus}
                onClick={() =>
                  onChange((zz) => (zz.items = [...(zz.items || []), { name: '', price_paise: 0 }]))
                }
              >
                Add item
              </Button>
            </div>
          </>
        )}
        {z.type === 'qr' && (
          <>
            <Field label="Link">
              <Input
                value={z.url || ''}
                onChange={(e) => set('url', e.target.value)}
                placeholder="https://"
              />
            </Field>
            <Field label="Caption">
              <Input value={z.caption || ''} onChange={(e) => set('caption', e.target.value)} />
            </Field>
            <div className="tiny muted row gap-6">
              <QrCode size={13} /> Generated sharp at every screen size
            </div>
          </>
        )}
        {z.type === 'playlist' && (
          <>
            {(z.items || []).map((it, i) => (
              <div key={i} className="row gap-6">
                <MediaThumb m={{ id: it.mediaId, kind: 'image', status: 'ready' }} size={44} />
                <span className="grow small ellipsis">
                  {media.find((x) => x.id === it.mediaId)?.name || 'Photo'}
                </span>
                <div className="input-group" style={{ width: 80 }}>
                  <input
                    className="input"
                    type="number"
                    value={Math.round(it.durationMs / 1000)}
                    onChange={(e) =>
                      onChange(
                        (zz) =>
                          (zz.items[i].durationMs =
                            Math.max(2, Number(e.target.value) || 2) * 1000),
                      )
                    }
                  />
                  <span className="addon">s</span>
                </div>
                <Button
                  size="sm"
                  kind="ghost"
                  icon={Trash2}
                  onClick={() => onChange((zz) => zz.items.splice(i, 1))}
                  aria-label="Remove"
                />
              </div>
            ))}
            <Button size="sm" icon={Plus} onClick={() => onPick('playlist')}>
              Add photos
            </Button>
            <div className="tiny muted">
              The rest of the design stays still while this zone rotates.
            </div>
          </>
        )}
        {z.type === 'schedule' && (
          <>
            <Bilingual obj={z} field="heading" label="Heading" onChange={set} />
            {z.venueFeedId ? (
              <div className="note-box" style={{ padding: '8px 10px', fontSize: 12 }}>
                Rows come from your venue calendar and refresh automatically.
              </div>
            ) : (
              <>
                {(z.rows || []).map((row, i) => (
                  <div key={i} className="row gap-4">
                    <Input
                      value={row.time}
                      onChange={(e) => onChange((zz) => (zz.rows[i].time = e.target.value))}
                      style={{ width: 70 }}
                    />
                    <Input
                      value={row.title}
                      onChange={(e) => onChange((zz) => (zz.rows[i].title = e.target.value))}
                      placeholder="Title"
                    />
                    <Input
                      value={row.place || ''}
                      onChange={(e) => onChange((zz) => (zz.rows[i].place = e.target.value))}
                      placeholder="Place"
                    />
                    <Select
                      value={row.direction || ''}
                      onChange={(e) => onChange((zz) => (zz.rows[i].direction = e.target.value))}
                      options={[
                        ['', '—'],
                        ['left', '←'],
                        ['right', '→'],
                        ['up', '↑'],
                        ['down', '↓'],
                      ]}
                      style={{ width: 60 }}
                    />
                  </div>
                ))}
                <Button
                  size="sm"
                  icon={Plus}
                  onClick={() =>
                    onChange(
                      (zz) => (zz.rows = [...(zz.rows || []), { time: '', title: '', place: '' }]),
                    )
                  }
                >
                  Add row
                </Button>
              </>
            )}
          </>
        )}
      </fieldset>
    </div>
  );
}

// Click to set the focal point; shift-drag to mark a protected area (a face, a logo) that a
// crop must not cut into.
function FocalPicker({ mediaId, focal, protect, onChange, onProtect }) {
  const [mode, setMode] = useState('focal');
  const start = useRef(null);
  const pos = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  };
  return (
    <div className="col gap-6">
      <div className="row gap-6">
        <Seg
          value={mode}
          onChange={setMode}
          options={[
            ['focal', 'Focal point'],
            ['protect', 'Protect area'],
          ]}
        />
        {protect && (
          <Button size="sm" kind="ghost" onClick={() => onProtect(null)}>
            Clear
          </Button>
        )}
      </div>
      <div
        style={{
          position: 'relative',
          cursor: 'crosshair',
          borderRadius: 10,
          overflow: 'hidden',
          userSelect: 'none',
          touchAction: 'none',
        }}
        onPointerDown={(e) => {
          const p = pos(e);
          if (mode === 'focal') onChange({ x: +p.x.toFixed(3), y: +p.y.toFixed(3) });
          else start.current = p;
        }}
        onPointerMove={(e) => {
          if (mode !== 'protect' || !start.current || e.buttons !== 1) return;
          const p = pos(e);
          const s = start.current;
          onProtect({
            x: +Math.min(s.x, p.x).toFixed(3),
            y: +Math.min(s.y, p.y).toFixed(3),
            w: +Math.abs(p.x - s.x).toFixed(3),
            h: +Math.abs(p.y - s.y).toFixed(3),
          });
        }}
        onPointerUp={() => (start.current = null)}
      >
        <img
          src={fileUrl(`/api/studio/files/thumb/${mediaId}`)}
          alt=""
          style={{ display: 'block', width: '100%', pointerEvents: 'none' }}
        />
        {protect && (
          <span
            style={{
              position: 'absolute',
              left: `${protect.x * 100}%`,
              top: `${protect.y * 100}%`,
              width: `${protect.w * 100}%`,
              height: `${protect.h * 100}%`,
              border: '2px dashed #fff',
              background: 'rgba(200,32,42,.25)',
              boxShadow: '0 0 0 1px var(--red)',
            }}
          />
        )}
        <span
          style={{
            position: 'absolute',
            left: `${focal.x * 100}%`,
            top: `${focal.y * 100}%`,
            width: 20,
            height: 20,
            marginLeft: -10,
            marginTop: -10,
            borderRadius: '50%',
            border: '3px solid #fff',
            boxShadow: '0 0 0 2px var(--blue)',
          }}
        />
      </div>
      <div className="tiny muted">
        {mode === 'focal'
          ? 'Click the part that must stay in view when the photo is cropped.'
          : 'Drag over a face or logo. You get a warning if a screen’s crop cuts into it.'}
      </div>
    </div>
  );
}
