// Industry modules: price feeds (POS / sheet), three-screen menu sets, sponsors, events, venue info.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CalendarRange,
  Copy,
  Download,
  Megaphone,
  MonitorPlay,
  PanelsTopLeft,
  Plus,
  RefreshCw,
  Save,
  School,
  Send,
  Tag,
  Trash2,
} from 'lucide-react';
import { fileUrl, fmtDate, fmtDateTime, plural, post, put, rupees } from '../api.js';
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
  MoneyInput,
  Note,
  PageHead,
  Select,
  Tabs,
  useAction,
  useApi,
  useToast,
} from '../ui.jsx';
import { ContentPicker } from './Content.jsx';

const TABS = [
  ['feeds', 'Prices & stock'],
  ['menus', 'Menu boards'],
  ['sponsors', 'Sponsors'],
  ['events', 'Events & rentals'],
  ['venue', 'Venue info'],
];

export function Modules() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'feeds';
  return (
    <>
      <PageHead
        kicker="Modules"
        title="Connected content"
        sub="Feeds and campaigns that keep screens up to date on their own: change a price once and every menu showing it updates."
      />
      <Tabs value={tab} onChange={(t) => setParams({ tab: t })} tabs={TABS} />
      {tab === 'feeds' && <Feeds />}
      {tab === 'menus' && <MenuSets />}
      {tab === 'sponsors' && <Sponsors />}
      {tab === 'events' && <Events />}
      {tab === 'venue' && <Venue />}
    </>
  );
}

// ---------- price feeds ----------
const SOURCE = {
  scran_pos: 'POS system (pushes updates)',
  spreadsheet_url: 'Published spreadsheet (CSV link)',
  manual: 'Typed in here',
};
function Feeds() {
  const { data, error, reload } = useApi('/modules/feeds');
  const [adding, setAdding] = useState(false);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <div className="col gap-16">
      <div className="row">
        <Note>
          Designs with a price list linked to a feed show the latest price and stock automatically.
          Sold-out items are greyed out on screen.
        </Note>
        <span className="spacer" />
        <Button kind="primary" icon={Plus} onClick={() => setAdding(true)}>
          Connect a feed
        </Button>
      </div>
      {data.length ? (
        data.map((f) => <FeedCard key={f.id} feed={f} reload={reload} />)
      ) : (
        <Card>
          <Empty icon={Tag} title="No feeds yet">
            Connect your POS or a Google Sheet so price changes reach the screens without editing
            designs.
          </Empty>
        </Card>
      )}
      {adding && (
        <AddFeed onClose={() => setAdding(false)} onDone={() => (setAdding(false), reload())} />
      )}
    </div>
  );
}

function FeedCard({ feed, reload }) {
  const toast = useToast();
  const [busy, run] = useAction();
  const [rows, setRows] = useState(() =>
    feed.items.map((i) => ({
      ...i,
      price: (i.price_paise / 100).toString(),
      in_stock: Boolean(i.in_stock),
    })),
  );
  const [dirty, setDirty] = useState(false);
  const edit = (i, patch) => {
    setRows(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
    setDirty(true);
  };
  const save = () =>
    run(
      'save',
      () =>
        post(`/modules/feeds/${feed.id}/items`, {
          items: rows.map((r) => ({
            sku: r.sku,
            name: r.name,
            price: r.price,
            in_stock: r.in_stock,
          })),
        }),
      (r) =>
        r.changed
          ? `${plural(r.changed, 'item')} updated · ${plural(r.affectedPublishes, 'live publish', 'live publishes')} refreshing`
          : 'No changes',
    ).then((r) => {
      if (r) {
        setDirty(false);
        reload();
      }
    });
  const url = `${location.origin}${feed.webhook}`;
  return (
    <Card
      title={feed.name}
      sub={`${SOURCE[feed.source]} · ${feed.last_refreshed_at ? `updated ${fmtDateTime(feed.last_refreshed_at)}` : 'not updated yet'} · used by ${plural(feed.usedBy, 'live publish', 'live publishes')}`}
      right={
        <div className="row">
          {feed.source === 'spreadsheet_url' && (
            <Button
              size="sm"
              icon={RefreshCw}
              loading={busy === 'ref'}
              onClick={() =>
                run(
                  'ref',
                  () => post(`/modules/feeds/${feed.id}/refresh`),
                  (r) => `${plural(r.changed, 'item')} changed`,
                ).then(reload)
              }
            >
              Read sheet now
            </Button>
          )}
          <Button
            size="sm"
            kind="primary"
            icon={Save}
            disabled={!dirty}
            loading={busy === 'save'}
            onClick={save}
          >
            Save prices
          </Button>
        </div>
      }
    >
      {feed.last_error && (
        <div style={{ padding: '0 18px' }}>
          <Note tone="red">Last update failed: {feed.last_error}</Note>
        </div>
      )}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Item</th>
              <th>SKU</th>
              <th style={{ width: 160 }}>Price</th>
              <th>In stock</th>
              <th>Changed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.sku}>
                <td style={{ fontWeight: 600 }}>{r.name}</td>
                <td className="small muted">{r.sku}</td>
                <td>
                  <MoneyInput value={r.price} onChange={(v) => edit(i, { price: v })} />
                </td>
                <td>
                  <Check checked={r.in_stock} onChange={(v) => edit(i, { in_stock: v })}>
                    {r.in_stock ? 'Available' : 'Sold out'}
                  </Check>
                </td>
                <td className="small muted">{fmtDateTime(r.updated_at)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={5} className="muted small">
                  No items yet.{' '}
                  {feed.source === 'scran_pos'
                    ? 'They appear when the POS first sends an update.'
                    : 'Read the sheet to load them.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {feed.source === 'scran_pos' && (
        <div className="card-foot small">
          <b>POS webhook</b> · your POS sends{' '}
          <code>{'{"items":[{"sku":"ICL","price":180,"in_stock":true}]}'}</code> to
          <div className="input-group mt-4">
            <input className="input" readOnly value={url} />
            <button
              className="btn"
              onClick={() =>
                navigator.clipboard.writeText(url).then(() => toast('Webhook link copied'))
              }
            >
              <Copy size={14} /> Copy
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}

function AddFeed({ onClose, onDone }) {
  const [f, setF] = useState({ name: '', source: 'spreadsheet_url', url: '' });
  const [busy, run] = useAction();
  return (
    <Modal
      title="Connect a price feed"
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            kind="primary"
            disabled={!f.name}
            loading={!!busy}
            onClick={() =>
              run('a', () => post('/modules/feeds', f), 'Feed connected').then((r) => r && onDone())
            }
          >
            Connect
          </Button>
        </>
      }
    >
      <div className="col gap-12">
        <Field label="Name">
          <Input
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
            placeholder="e.g. Café menu prices"
            autoFocus
          />
        </Field>
        <Field label="Where do prices come from?">
          <Select
            value={f.source}
            onChange={(e) => setF({ ...f, source: e.target.value })}
            options={Object.entries(SOURCE)}
          />
        </Field>
        {f.source === 'spreadsheet_url' && (
          <Field
            label="CSV link"
            hint="In Google Sheets: File → Share → Publish to web → CSV. Columns: sku, name, price, in_stock."
          >
            <Input
              value={f.url}
              onChange={(e) => setF({ ...f, url: e.target.value })}
              placeholder="https://docs.google.com/…/pub?output=csv"
            />
          </Field>
        )}
      </div>
    </Modal>
  );
}

// ---------- menu sets ----------
function MenuSets() {
  const { data, error, reload } = useApi('/modules/menu-sets', { poll: 10000 });
  const screens = useApi('/studio/screens');
  const designs = useApi('/studio/designs');
  const [edit, setEdit] = useState(null);
  const [busy, run] = useAction();
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <div className="col gap-16">
      <div className="row">
        <Note>
          A menu set is two to six screens side by side above a counter. Each gets its own panel and
          they are published together, so a panel can't be left on an old menu unnoticed.
        </Note>
        <span className="spacer" />
        <Button
          kind="primary"
          icon={Plus}
          onClick={() =>
            setEdit({
              name: '',
              panels: [
                { screenId: '', designId: '' },
                { screenId: '', designId: '' },
                { screenId: '', designId: '' },
              ],
              synced_motion: false,
            })
          }
        >
          New menu set
        </Button>
      </div>
      {data.map((m) => (
        <Card
          key={m.id}
          title={m.name}
          sub={
            m.lastPublish ? `Last published ${fmtDateTime(m.lastPublish.at)}` : 'Not published yet'
          }
          right={
            <div className="row">
              <Button
                size="sm"
                onClick={() =>
                  setEdit({
                    ...m,
                    panels: m.panels.map((p) => ({ screenId: p.screenId, designId: p.designId })),
                  })
                }
              >
                Edit panels
              </Button>
              <Button
                size="sm"
                kind="primary"
                icon={Send}
                loading={busy === m.id}
                onClick={() =>
                  run(
                    m.id,
                    () => post(`/modules/menu-sets/${m.id}/publish`),
                    'Menu set published to every panel',
                  ).then(reload)
                }
              >
                Publish all panels
              </Button>
            </div>
          }
        >
          <div className="card-body row wrap gap-12">
            {m.panels.map((p) => (
              <div
                key={p.position}
                className="card pad"
                style={{
                  flex: '1 1 200px',
                  borderColor: p.olderVersion ? 'var(--red)' : undefined,
                }}
              >
                <div className="row">
                  <span className="pill sm">Panel {p.position}</span>
                  <span className="spacer" />
                  {p.onLatest ? (
                    <span className="pill green sm">Latest</span>
                  ) : p.olderVersion ? (
                    <span className="pill red sm">Older version</span>
                  ) : (
                    <span className="pill sm">—</span>
                  )}
                </div>
                <b className="mt-8" style={{ display: 'block' }}>
                  {p.screen?.name || 'Screen removed'}
                </b>
                <div className="small muted">
                  <PanelsTopLeft size={13} style={{ verticalAlign: -2 }} />{' '}
                  {p.design?.name || 'Design removed'}
                </div>
                {p.delivery && (
                  <div className="tiny muted mt-4">{p.delivery.detail || p.delivery.state}</div>
                )}
              </div>
            ))}
          </div>
        </Card>
      ))}
      {!data.length && (
        <Card>
          <Empty icon={PanelsTopLeft} title="No menu sets yet" />
        </Card>
      )}
      {edit && (
        <Modal
          wide
          title={edit.id ? 'Edit menu set' : 'New menu set'}
          onClose={() => setEdit(null)}
          foot={
            <>
              <Button onClick={() => setEdit(null)}>Cancel</Button>
              <Button
                kind="primary"
                loading={busy === 'save'}
                disabled={!edit.name || edit.panels.some((p) => !p.screenId || !p.designId)}
                onClick={() =>
                  run(
                    'save',
                    () =>
                      edit.id
                        ? put(`/modules/menu-sets/${edit.id}`, edit)
                        : post('/modules/menu-sets', edit),
                    'Saved',
                  ).then((r) => r && (setEdit(null), reload()))
                }
              >
                Save
              </Button>
            </>
          }
        >
          <div className="col gap-12">
            <Field label="Name">
              <Input
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                placeholder="e.g. Counter menu, Connaught Place"
              />
            </Field>
            {edit.panels.map((p, i) => (
              <div key={i} className="row gap-8">
                <span className="pill sm">Panel {i + 1}</span>
                <Select
                  value={p.screenId}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      panels: edit.panels.map((x, k) =>
                        k === i ? { ...x, screenId: Number(e.target.value) } : x,
                      ),
                    })
                  }
                  options={[
                    ['', 'Choose a screen'],
                    ...(screens.data || []).map((s) => [s.id, `${s.name} · ${s.orientation}`]),
                  ]}
                />
                <Select
                  value={p.designId}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      panels: edit.panels.map((x, k) =>
                        k === i ? { ...x, designId: Number(e.target.value) } : x,
                      ),
                    })
                  }
                  options={[
                    ['', 'Choose a design'],
                    ...(designs.data || []).map((d) => [d.id, d.name]),
                  ]}
                />
                <button
                  className="btn icon ghost"
                  disabled={edit.panels.length <= 2}
                  onClick={() =>
                    setEdit({ ...edit, panels: edit.panels.filter((_, k) => k !== i) })
                  }
                  aria-label="Remove panel"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            {edit.panels.length < 6 && (
              <Button
                size="sm"
                kind="ghost"
                icon={Plus}
                onClick={() =>
                  setEdit({ ...edit, panels: [...edit.panels, { screenId: '', designId: '' }] })
                }
              >
                Add panel
              </Button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

// ---------- sponsors ----------
function Sponsors() {
  const { data, error, reload } = useApi('/modules/sponsors');
  const branches = useApi('/studio/branches');
  const [adding, setAdding] = useState(false);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <div className="col gap-16">
      <div className="row">
        <Note>
          Book a share of airtime for an advertiser at chosen venues. Reports count plays the
          players actually recorded.
        </Note>
        <span className="spacer" />
        <Button kind="primary" icon={Plus} onClick={() => setAdding(true)}>
          Book a sponsor
        </Button>
      </div>
      <Card>
        {data.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Advertiser</th>
                  <th>Venues</th>
                  <th>Dates</th>
                  <th className="r">Share</th>
                  <th className="r">Recorded plays</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 650 }}>
                      <Megaphone size={14} color="var(--red)" style={{ verticalAlign: -2 }} />{' '}
                      {s.advertiser}
                    </td>
                    <td className="small">
                      {s.branch_ids.length
                        ? (branches.data || [])
                            .filter((b) => s.branch_ids.includes(b.id))
                            .map((b) => b.name)
                            .join(', ')
                        : 'All venues'}
                    </td>
                    <td className="small nowrap">
                      {fmtDate(s.start_date)} – {fmtDate(s.end_date)}
                    </td>
                    <td className="r">{s.share_percent}%</td>
                    <td className="r amount">
                      {s.actualPlays.toLocaleString('en-IN')}
                      {s.booked_plays ? (
                        <span className="small muted">
                          {' '}
                          / {s.booked_plays.toLocaleString('en-IN')}
                        </span>
                      ) : null}
                    </td>
                    <td className="r">
                      <a
                        className="btn sm"
                        href={fileUrl(`/api/modules/sponsors/${s.id}/report.csv`)}
                      >
                        <Download size={14} /> Report
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon={Megaphone} title="No sponsor campaigns" />
        )}
      </Card>
      {adding && (
        <SponsorModal
          branches={branches.data || []}
          onClose={() => setAdding(false)}
          onDone={() => (setAdding(false), reload())}
        />
      )}
    </div>
  );
}

function SponsorModal({ branches, onClose, onDone }) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({
    advertiser: '',
    share_percent: 10,
    branch_ids: [],
    media_id: null,
    duration_seconds: 10,
    start_date: today,
    end_date: today,
    booked_plays: '',
  });
  const [media, setMedia] = useState(null);
  const [pick, setPick] = useState(false);
  const [busy, run] = useAction();
  return (
    <Modal
      title="Book a sponsor"
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            kind="primary"
            loading={!!busy}
            disabled={!f.advertiser || !f.media_id}
            onClick={() =>
              run(
                's',
                () => post('/modules/sponsors', { ...f, booked_plays: f.booked_plays || null }),
                (r) => `Booked on ${plural(r.screens, 'screen')}`,
              ).then((r) => r && onDone())
            }
          >
            Book and publish
          </Button>
        </>
      }
    >
      <div className="col gap-12">
        <Field label="Advertiser">
          <Input
            value={f.advertiser}
            onChange={(e) => setF({ ...f, advertiser: e.target.value })}
            autoFocus
          />
        </Field>
        <Field label="Advert">
          <div className="row">
            <Button size="sm" onClick={() => setPick(true)}>
              {media ? 'Change' : 'Choose photo or video'}
            </Button>
            {media && <span className="small">{media.label}</span>}
          </div>
        </Field>
        <div className="form-grid">
          <Field label="Share of airtime (%)">
            <Input
              type="number"
              min={1}
              max={50}
              value={f.share_percent}
              onChange={(e) => setF({ ...f, share_percent: e.target.value })}
            />
          </Field>
          <Field label="Seconds per play">
            <Input
              type="number"
              min={3}
              max={120}
              value={f.duration_seconds}
              onChange={(e) => setF({ ...f, duration_seconds: e.target.value })}
            />
          </Field>
          <Field label="Starts">
            <Input
              type="date"
              value={f.start_date}
              onChange={(e) => setF({ ...f, start_date: e.target.value })}
            />
          </Field>
          <Field label="Ends">
            <Input
              type="date"
              value={f.end_date}
              onChange={(e) => setF({ ...f, end_date: e.target.value })}
            />
          </Field>
          <Field label="Booked plays (optional)">
            <Input
              type="number"
              value={f.booked_plays}
              onChange={(e) => setF({ ...f, booked_plays: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Venues" hint="None selected means every venue">
          <div className="row wrap gap-6">
            {branches.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`chip ${f.branch_ids.includes(b.id) ? 'on' : ''}`}
                onClick={() =>
                  setF({
                    ...f,
                    branch_ids: f.branch_ids.includes(b.id)
                      ? f.branch_ids.filter((x) => x !== b.id)
                      : [...f.branch_ids, b.id],
                  })
                }
              >
                {b.name}
              </button>
            ))}
          </div>
        </Field>
      </div>
      {pick && (
        <ContentPicker
          only="media"
          multiple={false}
          onClose={() => setPick(false)}
          onPick={([m]) => {
            setMedia(m);
            setF({ ...f, media_id: m.mediaId });
            setPick(false);
          }}
        />
      )}
    </Modal>
  );
}

// ---------- events ----------
function Events() {
  const { data, error, reload } = useApi('/modules/events', { poll: 15000 });
  const [adding, setAdding] = useState(false);
  const [login, setLogin] = useState(null);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <div className="col gap-16">
      <div className="row">
        <Note>
          Hand chosen displays to an event for a time window. Content is preloaded, takes over at
          the start and the usual playlist comes back by itself at the end. The organiser gets a
          login that expires with the event.
        </Note>
        <span className="spacer" />
        <Button kind="primary" icon={Plus} onClick={() => setAdding(true)}>
          New event
        </Button>
      </div>
      <Card>
        {data.length ? (
          <div className="list">
            {data.map((e) => (
              <div key={e.id} className="list-item">
                <CalendarRange size={18} color="var(--blue)" />
                <div className="grow">
                  <b>{e.name}</b>
                  <div className="small muted">
                    {fmtDateTime(e.starts_at)} – {fmtDateTime(e.ends_at)} ·{' '}
                    {plural(e.screen_ids.length, 'display')}
                    {e.organiser_name ? ` · organiser ${e.organiser_name}` : ''}
                  </div>
                </div>
                <span
                  className={`pill sm ${e.state === 'live' ? 'green' : e.state === 'upcoming' ? 'blue' : ''}`}
                >
                  {e.state}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <Empty icon={CalendarRange} title="No events yet" />
        )}
      </Card>
      {adding && (
        <EventModal
          onClose={() => setAdding(false)}
          onDone={(r) => {
            setAdding(false);
            reload();
            if (r.organiserLogin) setLogin(r.organiserLogin);
          }}
        />
      )}
      {login && (
        <Modal
          title="Organiser login"
          onClose={() => setLogin(null)}
          foot={
            <Button kind="primary" onClick={() => setLogin(null)}>
              Done
            </Button>
          }
        >
          <Note>
            Share these with the organiser. They can only change the event displays, and access ends{' '}
            {fmtDateTime(login.expiresAt)}.
          </Note>
          <div className="col gap-6 mt-12">
            <div>
              Email: <b>{login.email}</b>
            </div>
            <div>
              Temporary password: <code style={{ fontSize: 16 }}>{login.tempPassword}</code>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function EventModal({ onClose, onDone }) {
  const screens = useApi('/studio/screens');
  const pad = (n) => String(n).padStart(2, '0');
  const local = (d) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const t0 = new Date(Date.now() + 86400000);
  t0.setHours(18, 0, 0, 0);
  const [f, setF] = useState({
    name: '',
    organiser_name: '',
    organiser_email: '',
    screen_ids: [],
    starts_at: local(t0),
    ends_at: local(new Date(t0.getTime() + 5 * 3600000)),
  });
  const [items, setItems] = useState([]);
  const [pick, setPick] = useState(false);
  const [busy, run] = useAction();
  return (
    <Modal
      wide
      title="New event"
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            kind="primary"
            loading={!!busy}
            disabled={!f.name || !f.screen_ids.length || !items.length}
            onClick={() =>
              run(
                'e',
                () =>
                  post('/modules/events', {
                    ...f,
                    starts_at: new Date(f.starts_at).toISOString(),
                    ends_at: new Date(f.ends_at).toISOString(),
                    items: items.map(({ type, designId, mediaId, doc, durationMs }) => ({
                      type,
                      designId,
                      mediaId,
                      doc,
                      durationMs,
                    })),
                  }),
                'Event scheduled; content is preloading',
              ).then((r) => r && onDone(r))
            }
          >
            Schedule event
          </Button>
        </>
      }
    >
      <div className="col gap-12">
        <div className="form-grid">
          <Field label="Event name">
            <Input
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder="Sharma–Kapoor wedding reception"
              autoFocus
            />
          </Field>
          <Field label="Organiser name">
            <Input
              value={f.organiser_name}
              onChange={(e) => setF({ ...f, organiser_name: e.target.value })}
            />
          </Field>
          <Field label="Starts">
            <input
              className="input"
              type="datetime-local"
              value={f.starts_at}
              onChange={(e) => setF({ ...f, starts_at: e.target.value })}
            />
          </Field>
          <Field label="Ends">
            <input
              className="input"
              type="datetime-local"
              value={f.ends_at}
              onChange={(e) => setF({ ...f, ends_at: e.target.value })}
            />
          </Field>
          <Field
            label="Organiser email (optional)"
            hint="Gets a login limited to these displays until the event ends"
          >
            <Input
              type="email"
              value={f.organiser_email}
              onChange={(e) => setF({ ...f, organiser_email: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Displays">
          <div className="row wrap gap-6">
            {(screens.data || []).map((s) => (
              <button
                key={s.id}
                type="button"
                className={`chip ${f.screen_ids.includes(s.id) ? 'on' : ''}`}
                onClick={() =>
                  setF({
                    ...f,
                    screen_ids: f.screen_ids.includes(s.id)
                      ? f.screen_ids.filter((x) => x !== s.id)
                      : [...f.screen_ids, s.id],
                  })
                }
              >
                <MonitorPlay size={13} /> {s.name}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Content">
          <div className="row wrap gap-6">
            {items.map((i) => (
              <span key={i.key} className="chip on">
                {i.label}
              </span>
            ))}
            <Button size="sm" icon={Plus} onClick={() => setPick(true)}>
              Add
            </Button>
          </div>
        </Field>
      </div>
      {pick && (
        <ContentPicker
          onClose={() => setPick(false)}
          onPick={(chosen) => {
            setItems([
              ...items,
              ...chosen.map((c) => ({ ...c, durationMs: c.durationMs || 12000 })),
            ]);
            setPick(false);
          }}
        />
      )}
    </Modal>
  );
}

// ---------- venue info ----------
const KIND = {
  banquet_calendar: 'Banquet bookings',
  school_schedule: 'School timetable',
  directory: 'Directory & wayfinding',
};
function Venue() {
  const { data, error, reload } = useApi('/modules/venue-feeds');
  const [adding, setAdding] = useState(false);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <div className="col gap-16">
      <div className="row">
        <Note>
          Today's bookings, timetables and directions shown in a design's schedule zone. Update a
          row here, or link an iCal calendar, and the screens refresh.
        </Note>
        <span className="spacer" />
        <Button kind="primary" icon={Plus} onClick={() => setAdding(true)}>
          Add venue info
        </Button>
      </div>
      {data.map((v) => (
        <VenueCard key={v.id} v={v} reload={reload} />
      ))}
      {!data.length && (
        <Card>
          <Empty icon={School} title="Nothing yet" />
        </Card>
      )}
      {adding && (
        <AddVenue onClose={() => setAdding(false)} onDone={() => (setAdding(false), reload())} />
      )}
    </div>
  );
}

function VenueCard({ v, reload }) {
  const [rows, setRows] = useState(v.entries);
  const [dirty, setDirty] = useState(false);
  const [busy, run] = useAction();
  const set = (i, k, val) => {
    setRows(rows.map((r, j) => (j === i ? { ...r, [k]: val } : r)));
    setDirty(true);
  };
  return (
    <Card
      title={v.name}
      sub={`${KIND[v.kind]} · updated ${fmtDateTime(v.last_refreshed_at)}`}
      right={
        <div className="row">
          {v.ics_url && (
            <Button
              size="sm"
              icon={RefreshCw}
              loading={busy === 'r'}
              onClick={() =>
                run(
                  'r',
                  () => post(`/modules/venue-feeds/${v.id}/refresh`),
                  (r) => `${plural(r.entries.length, 'entry', 'entries')} for today`,
                ).then((r) => r && (setRows(r.entries), reload()))
              }
            >
              Read calendar
            </Button>
          )}
          <Button
            size="sm"
            kind="primary"
            icon={Save}
            disabled={!dirty}
            loading={busy === 's'}
            onClick={() =>
              run(
                's',
                () => put(`/modules/venue-feeds/${v.id}`, { entries: rows }),
                'Saved; screens refreshing',
              ).then((r) => r && setDirty(false))
            }
          >
            Save
          </Button>
        </div>
      }
    >
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th style={{ width: 110 }}>Time</th>
              <th>Title</th>
              <th>Place</th>
              {v.kind === 'directory' && <th style={{ width: 100 }}>Arrow</th>}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>
                  <Input value={r.time} onChange={(e) => set(i, 'time', e.target.value)} />
                </td>
                <td>
                  <Input value={r.title} onChange={(e) => set(i, 'title', e.target.value)} />
                </td>
                <td>
                  <Input value={r.place} onChange={(e) => set(i, 'place', e.target.value)} />
                </td>
                {v.kind === 'directory' && (
                  <td>
                    <Select
                      value={r.direction || ''}
                      onChange={(e) => set(i, 'direction', e.target.value)}
                      options={[
                        ['', '—'],
                        ['←', '← Left'],
                        ['→', '→ Right'],
                        ['↑', '↑ Ahead'],
                        ['↓', '↓ Down'],
                      ]}
                    />
                  </td>
                )}
                <td>
                  <button
                    className="btn icon ghost"
                    onClick={() => (setRows(rows.filter((_, j) => j !== i)), setDirty(true))}
                    aria-label="Remove row"
                  >
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card-foot">
        <Button
          size="sm"
          kind="ghost"
          icon={Plus}
          onClick={() => (
            setRows([...rows, { time: '', title: '', place: '', direction: '' }]),
            setDirty(true)
          )}
        >
          Add row
        </Button>
      </div>
    </Card>
  );
}

function AddVenue({ onClose, onDone }) {
  const [f, setF] = useState({ kind: 'banquet_calendar', name: '', ics_url: '' });
  const [busy, run] = useAction();
  return (
    <Modal
      title="Add venue info"
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            kind="primary"
            disabled={!f.name}
            loading={!!busy}
            onClick={() =>
              run('a', () => post('/modules/venue-feeds', f), 'Added').then((r) => r && onDone())
            }
          >
            Add
          </Button>
        </>
      }
    >
      <div className="col gap-12">
        <Field label="Type">
          <Select
            value={f.kind}
            onChange={(e) => setF({ ...f, kind: e.target.value })}
            options={Object.entries(KIND)}
          />
        </Field>
        <Field label="Name">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
        </Field>
        {f.kind !== 'directory' && (
          <Field
            label="iCal link (optional)"
            hint="From Google Calendar, Outlook or your booking system"
          >
            <Input
              value={f.ics_url}
              onChange={(e) => setF({ ...f, ics_url: e.target.value })}
              placeholder="https://…/basic.ics"
            />
          </Field>
        )}
      </div>
    </Modal>
  );
}
