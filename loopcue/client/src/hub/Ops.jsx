// Operations (players and failed publishes), history, plans and settings.
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  CircleAlert,
  Cpu,
  HardDrive,
  Inbox,
  KeyRound,
  Mail,
  MessageCircle,
  MonitorSmartphone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Wallet,
  Wrench,
} from 'lucide-react';
import { ago, fmtDateTime, plural, post, put, rupees } from '../api.js';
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
  ScreenStatus,
  Select,
  Tabs,
  Textarea,
  canDo,
  useAction,
  useApi,
  useAuth,
  useToast,
  CHANNEL_LABEL,
  DeliveryPill,
} from '../ui.jsx';
import { AuditList } from './Clients.jsx';
import { TestClock } from './Hub.jsx';

const money = (d) => (d?.amount_paise != null ? rupees(d.amount_paise) : '');
// Plain-language line for an audit entry.
export function auditText(a) {
  const d = a.detail || {};
  const map = {
    publish: () =>
      `Published "${d.title}" to ${plural(d.screens || 0, 'screen')}${d.via === 'mobile' ? ' from the phone' : ''}`,
    'publish.submitted': () =>
      `Sent "${d.title}" for head-office approval (${plural(d.screens || 0, 'screen')})`,
    'publish.approved': () => `Approved "${d.title || 'a publish'}"`,
    'publish.rejected': () => `Rejected "${d.title || 'a publish'}"`,
    'publish.retry': () => 'Retried a failed delivery',
    'publish.stopped': () => `Stopped "${d.title}"`,
    'payment.recorded': () =>
      `Recorded ${money(d)} on ${d.number || 'an invoice'}${d.provider ? ` (verified ${d.provider} payment)` : d.method ? ` by ${String(d.method).replace('_', ' ')}` : ''}${d.balance_paise === 0 ? ' · settled' : ''}`,
    'payment.reference_submitted': () =>
      `Client reported a payment of ${money(d)} (ref ${d.reference})`,
    'payment.reference_rejected': () => `Rejected payment reference ${d.reference}`,
    'plan.changed': () => `Changed subscription terms${d.name ? ` for ${d.name}` : ''}`,
    'plan.created': () => `Created plan ${d.name || ''}`,
    'subscription.created': () => `Added subscription ${d.name || ''}`,
    'invoice.created': () =>
      `Issued invoice ${d.number || ''}${d.total_paise ? ` for ${rupees(d.total_paise)}` : ''}`,
    'client.created': () => `Added client ${d.name || ''}`,
    'client.updated': () => 'Updated client details',
    'screen.paired': () =>
      `Paired a screen${d.model ? ` (${d.model}, ${d.ram_mb || '?'} MB RAM, ${d.storage_free_mb || '?'} MB free)` : ''}`,
    'screen.updated': () => 'Updated a screen',
    'screen.capture': () => 'Requested a screen capture',
    'screen.restart': () => 'Restarted a player',
    'screen.identify': () => 'Asked a screen to identify itself',
    'screen.resync': () => 'Asked a player to re-check its files',
    'design.created': () => `Created design ${d.name || ''}`,
    'design.updated': () => `Edited design ${d.name || ''}`,
    'design.branch_copy': () => 'Saved a branch copy of a head-office design',
    'media.uploaded': () => `Uploaded ${plural(d.files || 1, 'file')}`,
    'media.replaced': () => `Replaced "${d.name}" everywhere it is used`,
    'reminders.cadence_changed': () => 'Changed the reminder schedule',
    'template.changed': () =>
      `Changed the ${String(d.kind || '').replace('_', ' ')} ${d.channel || ''} wording`,
    'message.retry': () => `Retried a ${d.channel || ''} message to ${d.recipient || ''}`,
    'test_clock.moved': () =>
      `Moved the test clock to +${Number(d.offset_days || 0).toFixed(1)} days`,
    'user.created': () => 'Added a user',
    'contact.created': () => `Added billing contact ${d.name || ''}`,
    'contact.updated': () => 'Updated a billing contact',
    'branch.created': () => `Added outlet ${d.name || ''}`,
    'event.created': () => `Set up event ${d.name || ''}`,
    'feed.created': () => `Connected feed ${d.name || ''}`,
    'feed.updated': () => 'Feed prices updated',
  };
  return (map[a.action] || (() => a.action.replace(/[._]/g, ' ')))();
}

export function Operations() {
  const { me } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'screens';
  const screens = useApi('/hub/screens', { poll: 20000 });
  const failed = useApi('/hub/publishes?state=failed', { poll: 20000 });
  const home = useApi('/hub/home', { poll: 30000 });
  const [q, setQ] = useState('');
  const [only, setOnly] = useState(true);
  const [busy, run] = useAction();
  const rows = useMemo(
    () =>
      (screens.data || []).filter(
        (s) =>
          (!only || s.status.issues.length) &&
          (!q ||
            `${s.name} ${s.org_name} ${s.branch_name} ${s.code}`
              .toLowerCase()
              .includes(q.toLowerCase())),
      ),
    [screens.data, q, only],
  );
  if (!canDo(me, 'screens.all')) return <Empty title="Operations is for the operations team" />;
  return (
    <>
      <PageHead
        kicker="Control Hub"
        title="Operations"
        sub="Players across every client: who is offline, low on storage or failing to download, and what to retry."
      />
      <Tabs
        value={tab}
        onChange={(t) => setParams({ tab: t })}
        tabs={[
          ['screens', 'Players', screens.data?.filter((s) => s.status.issues.length).length],
          ['failed', 'Failed publishes', failed.data?.length],
          ['alerts', 'Alerts', home.data?.alerts?.length],
        ]}
      />
      {tab === 'screens' && (
        <Card>
          <div className="card-head row wrap">
            <div className="input-group" style={{ maxWidth: 320, flex: 1 }}>
              <span className="addon">
                <Search size={15} />
              </span>
              <input
                className="input"
                placeholder="Search screens, clients, codes"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <Check checked={only} onChange={setOnly}>
              Only screens needing attention
            </Check>
            <div className="right small muted">
              {screens.data &&
                `${screens.data.filter((s) => s.status.online).length} of ${screens.data.length} online`}
            </div>
          </div>
          {!screens.data ? (
            <Loading />
          ) : rows.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Screen</th>
                    <th>Client · outlet</th>
                    <th>Player</th>
                    <th>Storage</th>
                    <th>Last contact</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div style={{ fontWeight: 620 }}>{s.name}</div>
                        <div className="small muted">
                          {s.code} · {s.width}×{s.height}
                        </div>
                      </td>
                      <td>
                        <Link to={`/hub/clients/${s.org_id}?tab=screens`}>{s.org_name}</Link>
                        <div className="small muted">{s.branch_name || '—'}</div>
                      </td>
                      <td>
                        <div className="row gap-6">
                          <Cpu size={14} color="var(--ink-3)" />
                          {s.model || 'Not paired'}
                        </div>
                        <div className="small muted">
                          {s.os} {s.ram_mb ? `· ${s.ram_mb} MB` : ''} · {s.tier || '—'} · v
                          {s.app_version || '?'}
                        </div>
                      </td>
                      <td>
                        <div className="row gap-6 num">
                          <HardDrive size={14} color="var(--ink-3)" />
                          {s.storage_free_mb != null ? `${s.storage_free_mb} MB free` : '—'}
                        </div>
                        {s.storage_total_mb && (
                          <div className="bar mt-4" style={{ width: 110 }}>
                            <span
                              style={{
                                width: `${Math.min(100, 100 - (s.storage_free_mb / s.storage_total_mb) * 100)}%`,
                                background: s.storage_free_mb < 300 ? 'var(--red)' : 'var(--blue)',
                              }}
                            />
                          </div>
                        )}
                      </td>
                      <td className="nowrap small">
                        {s.last_seen_at ? (
                          <>
                            {ago(s.last_seen_at)}
                            <div className="tiny muted">{fmtDateTime(s.last_seen_at)}</div>
                          </>
                        ) : (
                          'Never'
                        )}
                      </td>
                      <td>
                        <ScreenStatus status={s.status} compact />
                        {s.status.issues.length > 1 && (
                          <div className="tiny muted mt-4">
                            {s.status.issues.slice(1).join(' · ')}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              icon={MonitorSmartphone}
              tone="green"
              title={only ? 'Every player is healthy' : 'No screens found'}
            />
          )}
        </Card>
      )}
      {tab === 'failed' && (
        <Card
          title="Failed publishes"
          sub="Deliveries a player could not download or play. Retry sends them again on the player's next check-in."
        >
          {!failed.data ? (
            <Loading />
          ) : failed.data.length ? (
            <div className="list">
              {failed.data.map((t) => (
                <div key={`${t.cue_id}-${t.screen_id}`} className="list-item">
                  <span
                    className="ic red"
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <CircleAlert size={16} />
                  </span>
                  <div className="grow">
                    <div style={{ fontWeight: 620 }}>
                      "{t.title}" → {t.screen}
                    </div>
                    <div className="small muted">
                      {t.org} · published by {t.created_by_name} {ago(t.published_at)}
                    </div>
                    <div className="tiny" style={{ color: 'var(--red)' }}>
                      {t.detail}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    icon={RefreshCw}
                    loading={busy === `${t.cue_id}-${t.screen_id}`}
                    onClick={() =>
                      run(
                        `${t.cue_id}-${t.screen_id}`,
                        () =>
                          post('/hub/targets/retry', { cueId: t.cue_id, screenId: t.screen_id }),
                        'Queued again',
                      ).then(failed.reload)
                    }
                  >
                    Retry
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <Empty icon={CheckCircle2} tone="green" title="No failed publishes" />
          )}
        </Card>
      )}
      {tab === 'alerts' && (
        <Card title="Open alerts" sub="Missed starts, low storage and download problems">
          {!home.data ? (
            <Loading />
          ) : home.data.alerts?.length ? (
            <div className="list">
              {home.data.alerts.map((a) => (
                <div key={a.id} className="list-item">
                  <span
                    className="ic amber"
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <CircleAlert size={16} />
                  </span>
                  <div className="grow">
                    <div style={{ fontWeight: 620 }}>{a.text}</div>
                    <div className="small muted">
                      {a.org} · {ago(a.at)}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    onClick={() =>
                      run(a.id, () => post(`/hub/alerts/${a.id}/resolve`), 'Alert resolved').then(
                        home.reload,
                      )
                    }
                  >
                    Resolve
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <Empty icon={CheckCircle2} tone="green" title="No open alerts" />
          )}
        </Card>
      )}
    </>
  );
}

export function Audit() {
  const [action, setAction] = useState('');
  const [org, setOrg] = useState('');
  const clients = useApi('/hub/clients');
  const { data, error, reload } = useApi(
    `/hub/audit?${action ? `action=${action}&` : ''}${org ? `org=${org}` : ''}`,
    { deps: [action, org] },
  );
  return (
    <>
      <PageHead
        kicker="Admin"
        title="History"
        sub="Who published, approved, changed a plan or recorded a payment, and when."
      />
      <Card
        right={
          <>
            <Select
              value={org}
              onChange={(e) => setOrg(e.target.value)}
              options={[['', 'All clients'], ...(clients.data || []).map((c) => [c.id, c.name])]}
            />
            <Select
              value={action}
              onChange={(e) => setAction(e.target.value)}
              options={[
                ['', 'Everything'],
                ['publish', 'Publishing & approvals'],
                ['payment', 'Payments'],
                ['plan', 'Plan changes'],
                ['invoice', 'Invoices'],
                ['screen', 'Screens'],
                ['reminders', 'Reminder settings'],
              ]}
            />
          </>
        }
        title="Activity"
      >
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : !data ? (
          <Loading />
        ) : (
          <AuditList rows={data} />
        )}
      </Card>
    </>
  );
}

export function Plans() {
  const { data, reload } = useApi('/hub/plans');
  const [edit, setEdit] = useState(null);
  return (
    <>
      <PageHead
        kicker="Billing"
        title="Plans"
        sub="List prices to start subscriptions from. Each client's subscription can carry its own negotiated rate."
        actions={
          <Button kind="primary" icon={Plus} onClick={() => setEdit({})}>
            New plan
          </Button>
        }
      />
      {!data ? (
        <Loading />
      ) : (
        <div className="grid g3">
          {data.map((p) => (
            <Card key={p.id} pad className="col" style={{ gap: 6, opacity: p.active ? 1 : 0.6 }}>
              <div className="row">
                <span className="kicker">
                  {p.billing_period === 'annual' ? 'Annual' : 'Monthly'} ·{' '}
                  {p.pricing_basis === 'per_screen' ? 'per screen' : 'per account'}
                </span>
                <span className="spacer" />
                {!p.active && <span className="pill sm">Retired</span>}
              </div>
              <h3 style={{ fontSize: 17 }}>{p.name}</h3>
              <div className="amount big">{rupees(p.list_price_paise, p.currency)}</div>
              <div className="small muted">
                {p.description} · {p.taxes.map((t) => `${t.name} ${t.rate}%`).join(' + ')}
              </div>
              <div className="row mt-8">
                <span className="small muted">{plural(p.subscribers, 'subscription')}</span>
                <span className="spacer" />
                <Button size="sm" onClick={() => setEdit(p)}>
                  Edit
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      {edit && <PlanModal plan={edit} onClose={() => setEdit(null)} onDone={reload} />}
    </>
  );
}
function PlanModal({ plan, onClose, onDone }) {
  const [f, setF] = useState({
    name: plan.name || '',
    billing_period: plan.billing_period || 'monthly',
    pricing_basis: plan.pricing_basis || 'per_screen',
    list_price: plan.list_price_paise != null ? (plan.list_price_paise / 100).toFixed(2) : '',
    description: plan.description || '',
    taxes: plan.taxes || [
      { name: 'CGST', rate: 9 },
      { name: 'SGST', rate: 9 },
    ],
    active: plan.active !== 0,
  });
  const toast = useToast();
  const save = async () => {
    try {
      if (plan.id) await put(`/hub/plans/${plan.id}`, f);
      else await post('/hub/plans', f);
      toast('Plan saved');
      onDone();
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <Modal
      title={plan.id ? 'Edit plan' : 'New plan'}
      sub="Existing subscriptions keep their own rates."
      onClose={onClose}
      foot={
        <Button kind="primary" disabled={!f.name || !f.list_price} onClick={save}>
          Save plan
        </Button>
      }
    >
      <div className="form-grid">
        <Field label="Name" className="full">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Billing period">
          <Select
            value={f.billing_period}
            onChange={(e) => setF({ ...f, billing_period: e.target.value })}
            options={[
              ['monthly', 'Monthly'],
              ['annual', 'Annual'],
            ]}
          />
        </Field>
        <Field label="Charge">
          <Select
            value={f.pricing_basis}
            onChange={(e) => setF({ ...f, pricing_basis: e.target.value })}
            options={[
              ['per_screen', 'Per screen'],
              ['per_account', 'Per account'],
            ]}
          />
        </Field>
        <Field label="List price">
          <MoneyInput value={f.list_price} onChange={(v) => setF({ ...f, list_price: v })} />
        </Field>
        <Field label="Taxes">
          <Input
            value={f.taxes.map((t) => `${t.name} ${t.rate}`).join(', ')}
            onChange={(e) =>
              setF({
                ...f,
                taxes: e.target.value
                  .split(',')
                  .map((x) => x.trim().split(/\s+/))
                  .filter((x) => x[0])
                  .map(([name, rate]) => ({ name, rate: Number(rate) || 0 })),
              })
            }
            hint="e.g. CGST 9, SGST 9"
          />
        </Field>
        <Field label="Description" className="full">
          <Input
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
          />
        </Field>
        {plan.id && (
          <Check checked={f.active} onChange={(v) => setF({ ...f, active: v })}>
            Offer this plan for new subscriptions
          </Check>
        )}
      </div>
    </Modal>
  );
}

export function HubSettings() {
  const { me } = useAuth();
  const { data, error, reload } = useApi('/hub/settings');
  const outbox = useApi(canDo(me, 'billing.all') ? '/hub/outbox' : null, { poll: 15000 });
  const [busy, run] = useAction();
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const P = data.providers;
  const prov = [
    [
      'Email',
      Mail,
      P.email,
      'EMAIL_PROVIDER=smtp with SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM',
    ],
    [
      'WhatsApp',
      MessageCircle,
      P.whatsapp,
      'WHATSAPP_PROVIDER=meta with WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE',
    ],
    [
      'Payments',
      Wallet,
      P.payments,
      'PAYMENT_PROVIDER=razorpay with RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET',
    ],
  ];
  return (
    <>
      <PageHead
        kicker="Admin"
        title="Settings"
        sub="Providers, seller details and sandbox tools."
      />
      {data.sandbox && (
        <Note tone="amber" icon={KeyRound}>
          LoopCue is running in <b>sandbox mode</b>. Payments use a test checkout with signed test
          webhooks; email and WhatsApp go to the outbox below. Nothing real is charged or sent. Set{' '}
          <code>LOOPCUE_SANDBOX=false</code> and configure the providers to go live.
        </Note>
      )}
      <div className="grid g3 mt-16">
        {prov.map(([name, Icon, p, how]) => (
          <Card key={name} pad>
            <div className="row">
              <span
                className={`ic ${p.provider === 'sandbox' ? 'amber' : p.ready ? 'green' : 'red'}`}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <Icon size={17} />
              </span>
              <div className="grow">
                <b>{name}</b>
                <div className="small muted">
                  {p.provider === 'sandbox' ? 'Sandbox' : p.provider}
                </div>
              </div>
              <span
                className={`pill sm ${p.ready ? (p.provider === 'sandbox' ? 'amber' : 'green') : 'red'}`}
              >
                {p.ready
                  ? p.provider === 'sandbox'
                    ? 'Test mode'
                    : 'Connected'
                  : 'Not configured'}
              </span>
            </div>
            <p className="small ink2">{p.detail}</p>
            {p.from && <p className="tiny muted">From: {p.from}</p>}
            <p className="tiny muted" style={{ marginBottom: 0 }}>
              To go live: <code>{how}</code>
            </p>
          </Card>
        ))}
      </div>
      <div className="grid g2 mt-16">
        <Card title="Seller details" sub="Printed on every invoice">
          <div className="card-body col gap-6 small">
            <div>
              <b>{data.seller.name}</b>
            </div>
            <div>{data.seller.address}</div>
            <div>GSTIN {data.seller.gstin}</div>
            <div>{data.seller.bank}</div>
            <div>UPI {data.seller.upi}</div>
            <div className="muted">Public link base: {P.publicUrl}</div>
          </div>
        </Card>
        <Card title="Server">
          <div className="card-body col gap-6 small">
            <div className="row">
              <span className="grow">Video conversion (ffmpeg)</span>
              <span className={`pill sm ${data.tools.ffmpeg ? 'green' : 'red'}`}>
                {data.tools.ffmpeg ? 'Available' : 'Missing'}
              </span>
            </div>
            <div className="row">
              <span className="grow">PDF conversion (poppler)</span>
              <span className={`pill sm ${data.tools.pdftoppm ? 'green' : 'red'}`}>
                {data.tools.pdftoppm ? 'Available' : 'Missing'}
              </span>
            </div>
            <div className="row">
              <span className="grow">Screens count as offline after</span>
              <b>{data.offlineAfterMinutes} min</b>
            </div>
            <div className="row">
              <span className="grow">Low storage warning below</span>
              <b>{data.lowStorageMb} MB</b>
            </div>
            <div className="row mt-8">
              <span className="grow muted">Background worker runs every 30 seconds</span>
              <Button
                size="sm"
                icon={Wrench}
                loading={busy === 'w'}
                onClick={() => run('w', () => post('/hub/worker/run'), 'Worker ran')}
              >
                Run now
              </Button>
            </div>
          </div>
        </Card>
      </div>
      {data.sandbox && (me.user.role === 'admin' || me.user.role === 'finance') && (
        <TestClock onMoved={() => (reload(), outbox.reload())} />
      )}
      {outbox.data && (
        <Card
          className="mt-16"
          title="Sandbox outbox"
          sub="Email and WhatsApp messages LoopCue would have sent"
          right={<span className="small muted">{plural(outbox.data.length, 'message')}</span>}
        >
          {outbox.data.length ? (
            <div className="list">
              {outbox.data.slice(0, 40).map((m) => (
                <details key={m.id} className="list-item" style={{ display: 'block' }}>
                  <summary className="row" style={{ cursor: 'pointer' }}>
                    {m.channel === 'whatsapp' ? (
                      <MessageCircle size={15} color="var(--green)" />
                    ) : (
                      <Send size={15} color="var(--blue)" />
                    )}
                    <span className="grow ellipsis">
                      <b>{m.recipient}</b> · {m.subject || m.body?.slice(0, 80)}
                    </span>
                    <span className="tiny muted nowrap">{fmtDateTime(m.at)}</span>
                  </summary>
                  <div className="msg-body">{m.body}</div>
                </details>
              ))}
            </div>
          ) : (
            <Empty icon={Inbox} title="Outbox is empty" />
          )}
        </Card>
      )}
    </>
  );
}
