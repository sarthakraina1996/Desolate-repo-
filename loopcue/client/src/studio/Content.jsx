// Photos & videos (upload, conversion status, focal point, shared-asset replacement) and loops.
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  FileText,
  Film,
  GripVertical,
  Image as ImageIcon,
  LayoutTemplate,
  ListVideo,
  Loader2,
  Plus,
  Repeat,
  Replace,
  Send,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { bytes, del, fileUrl, getActingOrg, plural, post, put } from '../api.js';
import {
  Button,
  Card,
  Check,
  Empty,
  ErrorState,
  Field,
  Input,
  Loading,
  Modal,
  Note,
  PageHead,
  Seg,
  Select,
  useApi,
  useToast,
} from '../ui.jsx';

const KIND_ICON = { image: ImageIcon, video: Film, pdf: FileText };
const KIND_LABEL = { image: 'Photo', video: 'Video', pdf: 'PDF' };
const ACCEPT = 'image/*,video/*,application/pdf,.heic,.mov,.mkv,.3gp';

function uploadFiles(url, files, field, onProgress) {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    for (const f of files) fd.append(field, f);
    const xhr = new XMLHttpRequest();
    const org = getActingOrg();
    xhr.open('POST', `/api${url}${org ? `?org=${org}` : ''}`);
    xhr.setRequestHeader('X-Requested-With', 'loopcue');
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      let body = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* not JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body);
      else reject(new Error(body.error || `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection.'));
    xhr.send(fd);
  });
}

export function MediaThumb({ m, size = 56 }) {
  const Icon = KIND_ICON[m.kind] || ImageIcon;
  return (
    <span className="thumb" style={{ width: size, height: size * 0.75 }}>
      {m.status === 'ready' ? (
        <img
          src={fileUrl(`/api/studio/files/thumb/${m.id}`)}
          alt=""
          loading="lazy"
          onError={(e) => (e.currentTarget.style.display = 'none')}
        />
      ) : (
        <Icon size={18} />
      )}
    </span>
  );
}

export function Library() {
  const { data, error, reload } = useApi('/studio/media', { poll: 5000 });
  const [kind, setKind] = useState('all');
  const [sel, setSel] = useState(null);
  const [progress, setProgress] = useState(null);
  const [over, setOver] = useState(false);
  const input = useRef();
  const toast = useToast();
  const top = useMemo(
    () => (data || []).filter((m) => !m.parent_id && (kind === 'all' || m.kind === kind)),
    [data, kind],
  );
  const pages = (id) => (data || []).filter((m) => m.parent_id === id);
  const upload = async (files) => {
    if (!files.length) return;
    setProgress(0);
    try {
      const r = await uploadFiles('/studio/media', files, 'files', setProgress);
      toast(
        `${plural(r.length, 'file')} uploaded. LoopCue is converting ${r.length === 1 ? 'it' : 'them'} for your screens.`,
      );
      reload();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setProgress(null);
    }
  };
  if (error) return <ErrorState error={error} onRetry={reload} />;
  return (
    <>
      <PageHead
        kicker="Content"
        title="Photos & videos"
        sub="Upload from your computer. Videos are converted for each player and PDFs become one slide per page."
        actions={
          <Button kind="primary" icon={Upload} onClick={() => input.current.click()}>
            Upload
          </Button>
        }
      />
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        hidden
        onChange={(e) => upload([...e.target.files])}
      />
      <div
        className={`dropzone ${over ? 'over' : ''}`}
        onClick={() => input.current.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          upload([...e.dataTransfer.files]);
        }}
      >
        {progress != null ? (
          <div className="col" style={{ alignItems: 'center' }}>
            <Loader2 className="spin" />
            <b>Uploading… {Math.round(progress * 100)}%</b>
            <div className="bar" style={{ width: 240 }}>
              <span style={{ width: `${progress * 100}%` }} />
            </div>
          </div>
        ) : (
          <>
            <Upload size={22} color="var(--blue)" />
            <div style={{ fontWeight: 650, marginTop: 6 }}>
              Drop photos, videos or PDFs here, or click to choose
            </div>
            <div className="small muted">JPG, PNG, HEIC, MP4, MOV and PDF · up to 500 MB each</div>
          </>
        )}
      </div>
      <div className="row mt-16" style={{ marginBottom: 14 }}>
        <Seg
          value={kind}
          onChange={setKind}
          options={[
            ['all', 'All'],
            ['image', 'Photos'],
            ['video', 'Videos'],
            ['pdf', 'PDFs'],
          ]}
        />
        <span className="spacer" />
        <span className="small muted">{data && plural(top.length, 'item')}</span>
      </div>
      {!data ? (
        <Loading />
      ) : top.length ? (
        <div className="media-grid">
          {top.map((m) => {
            const Icon = KIND_ICON[m.kind];
            return (
              <button key={m.id} className="card media-card" onClick={() => setSel(m)}>
                <div className="ph">
                  {m.status === 'ready' ? (
                    <img src={fileUrl(`/api/studio/files/thumb/${m.id}`)} alt="" loading="lazy" />
                  ) : (
                    <div style={{ height: '100%', display: 'grid', placeItems: 'center' }}>
                      {m.status === 'failed' ? (
                        <TriangleAlert color="var(--red)" />
                      ) : (
                        <Loader2 className="spin" color="var(--ink-3)" />
                      )}
                    </div>
                  )}
                  <span className="kind pill sm" style={{ background: 'rgba(255,255,255,.92)' }}>
                    <Icon size={11} /> {KIND_LABEL[m.kind]}
                    {m.kind === 'pdf' && ` · ${pages(m.id).length} pages`}
                    {m.kind === 'video' && m.duration_ms
                      ? ` · ${Math.round(m.duration_ms / 1000)} s`
                      : ''}
                  </span>
                </div>
                <div className="info">
                  <div className="ellipsis" style={{ fontWeight: 620 }}>
                    {m.name}
                  </div>
                  <div className="tiny muted">
                    {m.status === 'processing' ? (
                      'Converting…'
                    ) : m.status === 'failed' ? (
                      <span style={{ color: 'var(--red)' }}>{m.error || 'Conversion failed'}</span>
                    ) : (
                      `${m.width ? `${m.width}×${m.height} · ` : ''}${bytes(m.bytes)}${m.version > 1 ? ` · v${m.version}` : ''}`
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <Card>
          <Empty icon={ImageIcon} title="Nothing here yet">
            Upload a photo of today's special to get started.
          </Empty>
        </Card>
      )}
      {sel && (
        <MediaModal
          m={data.find((x) => x.id === sel.id) || sel}
          pages={pages(sel.id)}
          onClose={() => setSel(null)}
          onChanged={reload}
        />
      )}
    </>
  );
}

function MediaModal({ m, pages, onClose, onChanged }) {
  const toast = useToast();
  const [name, setName] = useState(m.name);
  const [focal, setFocal] = useState({ x: m.focal_x ?? 0.5, y: m.focal_y ?? 0.5 });
  const [busy, setBusy] = useState(false);
  const rep = useRef();
  const save = async () => {
    try {
      await put(`/studio/media/${m.id}`, { name, focal_x: focal.x, focal_y: focal.y });
      toast('Saved. Crops on your screens now centre on the point you chose.');
      onChanged();
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const replace = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const r = await uploadFiles(`/studio/media/${m.id}/replace`, [file], 'file');
      toast(
        r.activePublishes
          ? `Replaced everywhere. ${plural(r.activePublishes, 'active publish', 'active publishes')} will pick up the new version on the next check-in.`
          : 'Replaced. Anything using it shows the new version.',
      );
      onChanged();
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!confirm(`Delete "${m.name}"?`)) return;
    try {
      await del(`/studio/media/${m.id}`);
      toast('Deleted');
      onChanged();
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <Modal
      wide
      title={m.name}
      sub={`${KIND_LABEL[m.kind]} · ${m.width ? `${m.width}×${m.height} · ` : ''}${bytes(m.bytes)} · uploaded by ${m.created_by_name || 'someone'}`}
      onClose={onClose}
      foot={
        <>
          <Button kind="danger" icon={Trash2} onClick={remove} style={{ marginRight: 'auto' }}>
            Delete
          </Button>
          {m.kind !== 'pdf' && (
            <Button icon={Replace} loading={busy} onClick={() => rep.current.click()}>
              Replace everywhere
            </Button>
          )}
          <Button kind="primary" onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <input
        ref={rep}
        type="file"
        accept="image/*,video/*"
        hidden
        onChange={(e) => replace(e.target.files[0])}
      />
      <div className="grid g-main">
        <div>
          {m.kind === 'pdf' ? (
            <div
              className="media-grid"
              style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))' }}
            >
              {pages.map((p) => (
                <div key={p.id} className="card" style={{ overflow: 'hidden' }}>
                  <img
                    src={fileUrl(`/api/studio/files/thumb/${p.id}`)}
                    alt=""
                    style={{ display: 'block', width: '100%' }}
                  />
                  <div className="tiny muted" style={{ padding: 6 }}>
                    Page {p.page}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div
              style={{
                position: 'relative',
                cursor: 'crosshair',
                borderRadius: 12,
                overflow: 'hidden',
                background: 'var(--bg-tint)',
              }}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setFocal({
                  x: +((e.clientX - r.left) / r.width).toFixed(3),
                  y: +((e.clientY - r.top) / r.height).toFixed(3),
                });
              }}
            >
              {m.kind === 'video' && m.status === 'ready' ? (
                <video
                  src={fileUrl(`/api/studio/files/media/${m.id}`)}
                  muted
                  loop
                  autoPlay
                  playsInline
                  style={{ display: 'block', width: '100%' }}
                />
              ) : (
                <img
                  src={fileUrl(
                    m.status === 'ready'
                      ? `/api/studio/files/media/${m.id}`
                      : `/api/studio/files/thumb/${m.id}`,
                  )}
                  alt=""
                  style={{ display: 'block', width: '100%' }}
                />
              )}
              <span
                style={{
                  position: 'absolute',
                  left: `${focal.x * 100}%`,
                  top: `${focal.y * 100}%`,
                  width: 26,
                  height: 26,
                  marginLeft: -13,
                  marginTop: -13,
                  borderRadius: '50%',
                  border: '3px solid #fff',
                  boxShadow: '0 0 0 2px var(--blue), 0 2px 8px rgba(0,0,0,.4)',
                }}
              />
            </div>
          )}
        </div>
        <div className="col gap-16">
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          {m.kind !== 'pdf' && (
            <Note icon={ImageIcon}>
              <b>Focal point.</b> Click the most important part of the picture. When a screen crops
              it to fit, this point stays in view.
            </Note>
          )}
          {m.kind !== 'pdf' && (
            <Note tone="amber" icon={Replace}>
              <b>Replace everywhere</b> swaps this file in every design, loop and active publish
              that uses it. Screens pick up the new version on their next check-in.
            </Note>
          )}
          {m.status === 'failed' && (
            <Note tone="red" icon={TriangleAlert}>
              {m.error || 'This file could not be converted.'}
            </Note>
          )}
        </div>
      </div>
    </Modal>
  );
}

// Chooses photos, videos and designs to add to a loop or publish.
export function ContentPicker({ onClose, onPick, multiple = true, only }) {
  const media = useApi('/studio/media');
  const designs = useApi('/studio/designs');
  const [tab, setTab] = useState(only || 'designs');
  const [chosen, setChosen] = useState([]);
  const items =
    tab === 'designs'
      ? (designs.data || []).map((d) => ({
          key: `d${d.id}`,
          type: 'design',
          designId: d.id,
          label: d.name,
          sub: d.branch_name ? `Branch copy · ${d.branch_name}` : 'Design',
          doc: d.doc,
        }))
      : (media.data || [])
          .filter((m) => m.status === 'ready' && m.kind !== 'pdf')
          .map((m) => ({
            key: `m${m.id}`,
            type: 'media',
            mediaId: m.id,
            label: m.parent_id ? `${m.name}` : m.name,
            sub:
              m.kind === 'video'
                ? `Video · ${Math.round((m.duration_ms || 0) / 1000)} s`
                : m.parent_id
                  ? `PDF page ${m.page}`
                  : 'Photo',
            m,
            durationMs: m.kind === 'video' && m.duration_ms ? m.duration_ms : 10000,
          }));
  const toggle = (it) => {
    if (!multiple) return onPick([it]);
    setChosen((c) =>
      c.some((x) => x.key === it.key) ? c.filter((x) => x.key !== it.key) : [...c, it],
    );
  };
  return (
    <Modal
      wide
      title="Add content"
      onClose={onClose}
      foot={
        multiple && (
          <>
            <span className="small muted" style={{ marginRight: 'auto' }}>
              {plural(chosen.length, 'item')} selected
            </span>
            <Button onClick={onClose}>Cancel</Button>
            <Button kind="primary" disabled={!chosen.length} onClick={() => onPick(chosen)}>
              Add
            </Button>
          </>
        )
      }
    >
      {!only && (
        <div style={{ marginBottom: 14 }}>
          <Seg
            value={tab}
            onChange={setTab}
            options={[
              ['designs', 'Designs', LayoutTemplate],
              ['media', 'Photos & videos', ImageIcon],
            ]}
          />
        </div>
      )}
      <div
        className="media-grid"
        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}
      >
        {items.map((it) => (
          <button
            key={it.key}
            className={`card media-card ${chosen.some((x) => x.key === it.key) ? 'sel' : ''}`}
            onClick={() => toggle(it)}
          >
            <div className="ph">
              {it.type === 'media' ? (
                <img src={fileUrl(`/api/studio/files/thumb/${it.mediaId}`)} alt="" loading="lazy" />
              ) : (
                <DesignSwatch doc={it.doc} />
              )}
              {chosen.some((x) => x.key === it.key) && (
                <span style={{ position: 'absolute', top: 8, right: 8 }}>
                  <CheckCircle2 color="#fff" fill="var(--blue)" />
                </span>
              )}
            </div>
            <div className="info">
              <div className="ellipsis" style={{ fontWeight: 620 }}>
                {it.label}
              </div>
              <div className="tiny muted">{it.sub}</div>
            </div>
          </button>
        ))}
      </div>
      {!items.length && <Empty title="Nothing to add yet" />}
    </Modal>
  );
}

// A small, layout-accurate sketch of a design (zones and colours) for lists.
export function DesignSwatch({ doc, style }) {
  if (!doc) return null;
  const t = doc.theme || {};
  const z = doc.zones || [];
  const cols =
    {
      full: '1fr',
      split50: '1fr 1fr',
      split70: '7fr 3fr',
      three: '2fr 1fr',
      grid: `repeat(${doc.grid?.cols || 2}, 1fr)`,
    }[doc.layout] || '1fr';
  const zone = (zz, i) => (
    <div
      key={zz.id || i}
      style={{
        background: zz.type === 'media' ? `${t.accent || '#233E85'}33` : t.panel || '#F2F5FC',
        borderRadius: 3,
        display: 'grid',
        placeItems: 'center',
        fontSize: 9,
        color: t.fg || '#14214D',
        fontWeight: 700,
        padding: 3,
        overflow: 'hidden',
      }}
    >
      {zz.type === 'prices'
        ? '₹ ₹ ₹'
        : zz.type === 'text'
          ? (zz.title || '').slice(0, 14)
          : zz.type === 'qr'
            ? '▦'
            : zz.type === 'schedule'
              ? '☰'
              : zz.type === 'playlist'
                ? '▶ ▶'
                : ''}
    </div>
  );
  return (
    <div
      style={{
        height: '100%',
        background: t.bg || '#fff',
        padding: 6,
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
        ...style,
      }}
    >
      {doc.header?.enabled && (
        <div
          style={{ height: 10, background: t.accent || '#C8202A', borderRadius: 2, opacity: 0.85 }}
        />
      )}
      <div
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: cols,
          gridTemplateRows: doc.layout === 'three' ? '1fr 1fr' : '1fr',
          gap: 3,
        }}
      >
        {doc.layout === 'three' ? (
          <>
            <div style={{ gridRow: '1 / 3', display: 'grid' }}>{z[0] && zone(z[0], 0)}</div>
            {z.slice(1, 3).map(zone)}
          </>
        ) : (
          z.map(zone)
        )}
      </div>
      {doc.ticker?.enabled && (
        <div style={{ height: 7, background: t.fg || '#14214D', borderRadius: 2, opacity: 0.8 }} />
      )}
    </div>
  );
}

// ---------- loops ----------
export function Loops() {
  const { data, error, reload } = useApi('/studio/playlists');
  const [edit, setEdit] = useState(null);
  const nav = useNavigate();
  if (error) return <ErrorState error={error} onRetry={reload} />;
  return (
    <>
      <PageHead
        kicker="Content"
        title="Loops"
        sub="An ordered set of designs, photos and videos that plays on repeat. Reuse a loop across screens and in a playlist zone."
        actions={
          <Button
            kind="primary"
            icon={Plus}
            onClick={() => setEdit({ name: '', items: [], repeat: true })}
          >
            New loop
          </Button>
        }
      />
      {!data ? (
        <Loading />
      ) : data.length ? (
        <div className="grid g3">
          {data.map((p) => {
            const total = p.items.reduce((s, i) => s + i.durationMs, 0);
            return (
              <Card key={p.id} pad className="col" style={{ gap: 8 }}>
                <div className="row">
                  <span
                    className="ic blue"
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <ListVideo size={17} />
                  </span>
                  <div className="grow">
                    <b>{p.name}</b>
                    <div className="small muted">
                      {plural(p.items.length, 'item')} · {Math.round(total / 1000)} s{' '}
                      {p.repeat ? '· repeats' : ''}
                    </div>
                  </div>
                </div>
                <div className="row mt-8">
                  <Button size="sm" onClick={() => setEdit(p)}>
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    kind="primary"
                    icon={Send}
                    onClick={() => nav(`/studio/publish?loop=${p.id}`)}
                  >
                    Publish
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <Empty
            icon={ListVideo}
            title="No loops yet"
            action={
              <Button
                kind="primary"
                icon={Plus}
                onClick={() => setEdit({ name: '', items: [], repeat: true })}
              >
                Build your first loop
              </Button>
            }
          >
            Put your menu, today's offer and a sponsor slide in one loop.
          </Empty>
        </Card>
      )}
      {edit && <LoopEditor loop={edit} onClose={() => setEdit(null)} onDone={reload} />}
    </>
  );
}

export function LoopItems({ items, setItems, labels = {} }) {
  const [drag, setDrag] = useState(null);
  const move = (from, to) => {
    if (from === to || to < 0 || to >= items.length) return;
    const next = [...items];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    setItems(next);
  };
  return (
    <div className="col gap-6">
      {items.map((it, i) => (
        <div
          key={it.key || i}
          className={`loop-row ${drag === i ? 'dragging' : ''}`}
          draggable
          onDragStart={() => setDrag(i)}
          onDragOver={(e) => {
            e.preventDefault();
            if (drag != null && drag !== i) {
              move(drag, i);
              setDrag(i);
            }
          }}
          onDragEnd={() => setDrag(null)}
        >
          <GripVertical size={16} className="grip" />
          <span className="tiny muted" style={{ width: 16 }}>
            {i + 1}
          </span>
          {it.type === 'media' ? (
            <MediaThumb m={{ id: it.mediaId, kind: 'image', status: 'ready' }} size={52} />
          ) : (
            <span className="thumb" style={{ width: 52, height: 39 }}>
              <DesignSwatch doc={it.doc} style={{ width: '100%', padding: 3 }} />
            </span>
          )}
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="ellipsis" style={{ fontWeight: 600 }}>
              {it.label || labels[it.key] || (it.type === 'design' ? 'Design' : 'Photo or video')}
            </div>
            <div className="tiny muted">{it.type === 'design' ? 'Design' : 'Photo or video'}</div>
          </div>
          <div className="input-group" style={{ width: 92 }}>
            <input
              className="input"
              type="number"
              min={2}
              max={3600}
              value={Math.round(it.durationMs / 1000)}
              onChange={(e) =>
                setItems(
                  items.map((x, k) =>
                    k === i
                      ? { ...x, durationMs: Math.max(2, Number(e.target.value) || 2) * 1000 }
                      : x,
                  ),
                )
              }
              aria-label="Seconds"
            />
            <span className="addon">s</span>
          </div>
          {it.type === 'media' && (
            <Select
              value={it.fit || 'fill'}
              onChange={(e) =>
                setItems(items.map((x, k) => (k === i ? { ...x, fit: e.target.value } : x)))
              }
              options={[
                ['fill', 'Fill'],
                ['fit', 'Fit'],
              ]}
              style={{ width: 84 }}
            />
          )}
          <Button
            size="sm"
            kind="ghost"
            icon={Trash2}
            onClick={() => setItems(items.filter((_, k) => k !== i))}
            aria-label="Remove"
          />
        </div>
      ))}
    </div>
  );
}

function LoopEditor({ loop, onClose, onDone }) {
  const designs = useApi('/studio/designs');
  const media = useApi('/studio/media');
  const toast = useToast();
  const [name, setName] = useState(loop.name);
  const [repeat, setRepeat] = useState(loop.repeat !== false);
  const [items, setItems] = useState(() =>
    loop.items.map((it, i) => ({ ...it, key: `${i}-${it.mediaId || it.designId}` })),
  );
  const [pick, setPick] = useState(false);
  const label = (it) =>
    it.type === 'design'
      ? designs.data?.find((d) => d.id === it.designId)?.name
      : media.data?.find((m) => m.id === it.mediaId)?.name;
  const withLabels = items.map((it) => ({
    ...it,
    label: it.label || label(it),
    doc: it.doc || designs.data?.find((d) => d.id === it.designId)?.doc,
  }));
  const total = items.reduce((s, i) => s + i.durationMs, 0);
  const save = async () => {
    try {
      const body = {
        name,
        repeat,
        items: items.map(({ type, mediaId, designId, durationMs, fit }) => ({
          type,
          mediaId,
          designId,
          durationMs,
          fit,
        })),
      };
      if (loop.id) await put(`/studio/playlists/${loop.id}`, body);
      else await post('/studio/playlists', body);
      toast('Loop saved');
      onDone();
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <Modal
      wide
      title={loop.id ? 'Edit loop' : 'New loop'}
      sub="Drag to change the order. Each item shows for the seconds you set."
      onClose={onClose}
      foot={
        <>
          {loop.id && (
            <Button
              kind="danger"
              icon={Trash2}
              style={{ marginRight: 'auto' }}
              onClick={async () => {
                if (!confirm('Delete this loop?')) return;
                await del(`/studio/playlists/${loop.id}`);
                onDone();
                onClose();
              }}
            >
              Delete
            </Button>
          )}
          <span className="small muted row gap-6">
            <Clock size={14} /> {Math.floor(total / 60000)}:
            {String(Math.round((total % 60000) / 1000)).padStart(2, '0')} per cycle
          </span>
          <Button kind="primary" disabled={!name || !items.length} onClick={save}>
            Save loop
          </Button>
        </>
      }
    >
      <div className="row" style={{ marginBottom: 14 }}>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Loop name, e.g. Evening menu"
          style={{ flex: 1 }}
        />
        <Check checked={repeat} onChange={setRepeat}>
          <Repeat size={14} /> Repeat
        </Check>
      </div>
      <LoopItems
        items={withLabels}
        setItems={(next) => setItems(next.map(({ label: _l, doc: _d, ...rest }) => rest))}
      />
      <Button className="mt-12" icon={Plus} onClick={() => setPick(true)}>
        Add designs, photos or videos
      </Button>
      {pick && (
        <ContentPicker
          onClose={() => setPick(false)}
          onPick={(chosen) => {
            setItems([
              ...items,
              ...chosen.map((c, i) => ({
                type: c.type,
                mediaId: c.mediaId,
                designId: c.designId,
                durationMs: c.durationMs || 10000,
                fit: 'fill',
                key: `${Date.now()}-${i}`,
              })),
            ]);
            setPick(false);
          }}
        />
      )}
    </Modal>
  );
}
