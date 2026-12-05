// Clients: list, onboarding, and the client profile (subscriptions, invoices, screens, people,
// communication history and audit history).
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  ExternalLink,
  FileText,
  Mail,
  MapPin,
  MessageSquare,
  MonitorSmartphone,
  Phone,
  Plus,
  QrCode,
  Search,
  StickyNote,
  UserPlus,
  Users,
} from 'lucide-react';
import { ago, fmtDate, fmtDateTime, plural, post, put, rupees } from '../api.js';
import {
  Avatar,
  Button,
  Card,
  Check,
  Empty,
  ErrorState,
  Field,
  Input,
  InvoiceStatus,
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
  useApi,
  useAuth,
  useToast,
  CHANNEL_LABEL,
  DeliveryPill,
} from '../ui.jsx';
import { PairScreenModal, RecordPaymentModal } from './Hub.jsx';
import { InvoiceDrawer } from './Finance.jsx';
import { auditText } from './Ops.jsx';

export function Clients() {
  const { me } = useAuth();
  const { data, error, loading, reload } = useApi('/hub/clients');
  const [q, setQ] = useState('');
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const rows = useMemo(
    () =>
      (data || []).filter(
        (c) =>
          !q || `${c.name} ${c.legal_name} ${c.industry}`.toLowerCase().includes(q.toLowerCase()),
      ),
    [data, q],
  );
  if (error) return <ErrorState error={error} onRetry={reload} />;
  return (
    <>
      <PageHead
        kicker="Control Hub"
        title="Clients"
        sub="Every business on LoopCue, with their screens, subscriptions and balances."
        actions={
          canDo(me, 'clients.write') && (
            <Button kind="primary" icon={Plus} onClick={() => setParams({ new: '1' })}>
              Add client
            </Button>
          )
        }
      />
      <Card>
        <div className="card-head">
          <div className="input-group" style={{ maxWidth: 340, flex: 1 }}>
            <span className="addon">
              <Search size={15} />
            </span>
            <input
              className="input"
              placeholder="Search clients"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="right small muted">{data ? plural(rows.length, 'client') : ''}</div>
        </div>
        {loading ? (
          <Loading />
        ) : rows.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Screens</th>
                  <th>Subscriptions</th>
                  <th>Next renewal</th>
                  <th className="r">Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="click" onClick={() => nav(`/hub/clients/${c.id}`)}>
                    <td>
                      <div className="row">
                        <Avatar name={c.name} />
                        <div>
                          <div style={{ fontWeight: 650 }}>{c.name}</div>
                          <div className="small muted">
                            {c.industry || '—'} · {plural(c.branches, 'outlet')}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="num" style={{ fontWeight: 600 }}>
                        {c.online}/{c.screens}
                      </span>{' '}
                      <span className="muted small">online</span>
                    </td>
                    <td>{c.subscriptions}</td>
                    <td>{fmtDate(c.nextRenewal)}</td>
                    <td className="r">
                      {c.outstandingPaise ? (
                        <>
                          <div className="amount">{rupees(c.outstandingPaise)}</div>
                          {c.overduePaise > 0 && (
                            <div className="tiny" style={{ color: 'var(--red)', fontWeight: 600 }}>
                              overdue
                            </div>
                          )}
                        </>
                      ) : (
                        <span className="pill green sm">Settled</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon={Building2} title="No clients found" />
        )}
      </Card>
      {params.get('new') && (
        <AddClientModal onClose={() => setParams({})} onDone={(id) => nav(`/hub/clients/${id}`)} />
      )}
    </>
  );
}

function AddClientModal({ onClose, onDone }) {
  const [f, setF] = useState({
    name: '',
    legal_name: '',
    gstin: '',
    industry: '',
    state: '',
    preferred_language: 'en',
    timezone: 'Asia/Kolkata',
    branch: '',
    city: '',
    adminName: '',
    adminEmail: '',
    contactName: '',
    contactEmail: '',
    contactPhone: '',
    whatsapp: false,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await post('/hub/clients', {
        name: f.name,
        legal_name: f.legal_name,
        gstin: f.gstin,
        industry: f.industry,
        state: f.state,
        preferred_language: f.preferred_language,
        timezone: f.timezone,
        branches: f.branch ? [{ name: f.branch, city: f.city }] : [],
        admin: { name: f.adminName, email: f.adminEmail },
        contact: f.contactName
          ? {
              name: f.contactName,
              email: f.contactEmail,
              phone: f.contactPhone,
              whatsapp: f.whatsapp,
            }
          : null,
      });
      setDone(r);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (done)
    return (
      <Modal
        title="Client added"
        onClose={() => onDone(done.id)}
        foot={
          <Button kind="primary" onClick={() => onDone(done.id)}>
            Open client
          </Button>
        }
      >
        <Note tone="green">
          {f.name} is on LoopCue. Share this one-time password with {f.adminName}; they'll sign in
          at the studio with {f.adminEmail}.
        </Note>
        <div
          className="slab mt-16"
          style={{
            fontSize: 26,
            letterSpacing: '0.08em',
            textAlign: 'center',
            padding: 14,
            background: 'var(--bg-soft)',
            borderRadius: 12,
          }}
        >
          {done.tempPassword}
        </div>
        <p className="small muted">
          Next: add a subscription and pair their first screen from the client profile.
        </p>
      </Modal>
    );
  return (
    <Modal
      wide
      title="Add a client"
      sub="The business, its first outlet, the person who will run LoopCue, and who receives invoices."
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            kind="primary"
            loading={busy}
            disabled={!f.name || !f.adminName || !f.adminEmail}
            onClick={save}
          >
            Add client
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <div className="kicker full">Business</div>
        <Field label="Trading name">
          <Input
            value={f.name}
            onChange={set('name')}
            placeholder="e.g. Brew & Bake Cafés"
            autoFocus
          />
        </Field>
        <Field label="Legal name" hint="Printed on invoices">
          <Input value={f.legal_name} onChange={set('legal_name')} />
        </Field>
        <Field label="GSTIN">
          <Input value={f.gstin} onChange={set('gstin')} placeholder="15 characters" />
        </Field>
        <Field label="Industry">
          <Input value={f.industry} onChange={set('industry')} placeholder="Café, hotel, school…" />
        </Field>
        <Field label="State">
          <Input value={f.state} onChange={set('state')} />
        </Field>
        <Field label="Language for messages">
          <Select
            value={f.preferred_language}
            onChange={set('preferred_language')}
            options={[
              ['en', 'English'],
              ['hi', 'हिन्दी (Hindi)'],
            ]}
          />
        </Field>
        <Field label="First outlet">
          <Input value={f.branch} onChange={set('branch')} placeholder="e.g. Connaught Place" />
        </Field>
        <Field label="City">
          <Input value={f.city} onChange={set('city')} />
        </Field>
        <div className="kicker full mt-8">Studio administrator</div>
        <Field label="Name">
          <Input value={f.adminName} onChange={set('adminName')} />
        </Field>
        <Field label="Email">
          <Input type="email" value={f.adminEmail} onChange={set('adminEmail')} />
        </Field>
        <div className="kicker full mt-8">Billing contact (optional)</div>
        <Field label="Name">
          <Input value={f.contactName} onChange={set('contactName')} />
        </Field>
        <Field label="Email">
          <Input type="email" value={f.contactEmail} onChange={set('contactEmail')} />
        </Field>
        <Field label="Mobile">
          <Input value={f.contactPhone} onChange={set('contactPhone')} placeholder="+91" />
        </Field>
        <Field label=" ">
          <Check checked={f.whatsapp} onChange={(v) => setF({ ...f, whatsapp: v })}>
            Agreed to WhatsApp reminders
          </Check>
        </Field>
      </div>
      {error && <div className="error-box mt-12">{error}</div>}
    </Modal>
  );
}

export function ClientProfile() {
  const { id } = useParams();
  const { me } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'overview';
  const { data, error, loading, reload } = useApi(`/hub/clients/${id}`, { deps: [id] });
  const [modal, setModal] = useState(null);
  const [drawer, setDrawer] = useState(null);
  const nav = useNavigate();
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data) return <Loading rows={6} />;
  const { org } = data;
  const today = new Date().toISOString().slice(0, 10);
  const outstanding = data.invoices.reduce((s, i) => s + i.balance_paise, 0);
  const overdue = data.invoices
    .filter((i) => i.balance_paise > 0 && i.due_date < today)
    .reduce((s, i) => s + i.balance_paise, 0);
  const online = data.screens.filter((s) => s.status.online).length;
  const billing = canDo(me, 'billing.all');
  const write = canDo(me, 'clients.write');
  const tabs = [
    ['overview', 'Overview'],
    billing && ['subscriptions', 'Subscriptions', data.subscriptions.length],
    billing && ['invoices', 'Invoices & payments', data.invoices.length],
    ['screens', 'Screens', data.screens.length],
    ['people', 'People', data.users.length + data.contacts.length],
    billing && ['comms', 'Communication'],
    ['history', 'History'],
  ].filter(Boolean);
  return (
    <>
      <PageHead
        crumbs={
          <>
            <Link to="/hub/clients">Clients</Link> /
          </>
        }
        title={org.name}
        sub={[org.legal_name, org.industry, org.state, org.gstin && `GSTIN ${org.gstin}`]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            {canDo(me, 'publish.all') && (
              <Button icon={ExternalLink} onClick={() => nav(`/studio?org=${org.id}`)}>
                Open studio
              </Button>
            )}
            {canDo(me, 'screens.all') && (
              <Button icon={QrCode} onClick={() => setModal('pair')}>
                Pair screen
              </Button>
            )}
            {billing && (
              <Button kind="primary" icon={Plus} onClick={() => setModal('payment')}>
                Record payment
              </Button>
            )}
          </>
        }
      />
      <div className="grid g4" style={{ marginBottom: 20 }}>
        <Stat
          label="Screens online"
          value={`${online}/${data.screens.length}`}
          tone={online < data.screens.length ? 'red' : 'green'}
        />
        <Stat label="Outlets" value={data.branches.length} />
        {billing && (
          <Stat
            label="Outstanding"
            value={rupees(outstanding)}
            tone={overdue ? 'red' : ''}
            note={overdue ? `${rupees(overdue)} overdue` : 'Nothing overdue'}
          />
        )}
        {billing && (
          <Stat
            label="Active subscriptions"
            value={data.subscriptions.filter((s) => s.status === 'active').length}
          />
        )}
      </div>
      <Tabs value={tab} onChange={(t) => setParams({ tab: t })} tabs={tabs} />
      {tab === 'overview' && <Overview data={data} write={write} reload={reload} />}
      {tab === 'subscriptions' && (
        <Subscriptions data={data} reload={reload} write={write} onOpenInvoice={setDrawer} />
      )}
      {tab === 'invoices' && (
        <Card
          title="Invoices"
          sub="Each invoice keeps the quantity, period, rate and taxes it was issued with"
        >
          <InvoiceTable rows={data.invoices} today={today} onOpen={setDrawer} />
          {data.payments.length > 0 && (
            <>
              <div className="card-head" style={{ borderTop: '1px solid var(--line-2)' }}>
                <h3>Payments received</h3>
              </div>
              <div className="list">
                {data.payments.map((p) => (
                  <div key={p.id} className="list-item">
                    <div className="grow">
                      <div style={{ fontWeight: 600 }}>
                        {p.number} · {p.subscription_name}
                      </div>
                      <div className="small muted">
                        {p.method.replace('_', ' ')} · {p.reference || 'no reference'} ·{' '}
                        {p.provider
                          ? `verified by ${p.provider}`
                          : `recorded by ${p.recorded_by_name || 'finance'}`}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="amount">{rupees(p.amount_paise)}</div>
                      <div className="tiny muted">{fmtDate(p.received_at)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      )}
      {tab === 'screens' && <ScreensTab data={data} onPair={() => setModal('pair')} />}
      {tab === 'people' && <People data={data} reload={reload} write={write} />}
      {tab === 'comms' && <Comms data={data} reload={reload} />}
      {tab === 'history' && (
        <Card title="History" sub="Publishes, approvals, plan changes and payments for this client">
          <AuditList rows={data.audit} />
        </Card>
      )}
      {modal === 'pair' && (
        <PairScreenModal orgId={org.id} onClose={() => setModal(null)} onDone={reload} />
      )}
      {modal === 'payment' && <RecordPaymentModal onClose={() => setModal(null)} onDone={reload} />}
      {drawer && <InvoiceDrawer id={drawer} onClose={() => setDrawer(null)} onChanged={reload} />}
    </>
  );
}

function Stat({ label, value, note, tone }) {
  return (
    <div className="card pad">
      <div className="small muted">{label}</div>
      <div
        className="slab"
        style={{
          fontSize: 24,
          fontWeight: 700,
          marginTop: 4,
          color: tone === 'red' ? 'var(--red)' : 'var(--navy)',
        }}
      >
        {value}
      </div>
      {note && <div className="tiny muted">{note}</div>}
    </div>
  );
}

function Overview({ data, write, reload }) {
  const toast = useToast();
  const { org } = data;
  const [branch, setBranch] = useState(null);
  const toggle = async (v) => {
    await put(`/hub/clients/${org.id}`, { branch_publish_needs_approval: v });
    toast(
      v
        ? 'Branch publishes now need head-office approval'
        : 'Branch managers can publish to their outlet directly',
    );
    reload();
  };
  return (
    <div className="grid g2">
      <Card title="Details">
        <div className="card-body col gap-6">
          <Row k="Legal name" v={org.legal_name} />
          <Row k="GSTIN" v={org.gstin} />
          <Row k="State" v={org.state} />
          <Row k="Time zone" v={org.timezone} />
          <Row k="Message language" v={org.preferred_language === 'hi' ? 'Hindi' : 'English'} />
          <Row k="Client since" v={fmtDate(org.created_at)} />
          {org.notes && <div className="msg-body">{org.notes}</div>}
        </div>
        {write && (
          <div className="card-foot">
            <Check checked={org.branch_publish_needs_approval} onChange={toggle}>
              Branch managers need head-office approval to publish
            </Check>
          </div>
        )}
      </Card>
      <Card
        title="Outlets"
        right={
          write && (
            <Button
              size="sm"
              icon={Plus}
              onClick={() => setBranch({ name: '', city: '', address: '' })}
            >
              Add outlet
            </Button>
          )
        }
      >
        <div className="list">
          {data.branches.map((b) => (
            <div key={b.id} className="list-item">
              <span
                className="ic navy"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <MapPin size={16} />
              </span>
              <div className="grow">
                <div style={{ fontWeight: 620 }}>{b.name}</div>
                <div className="small muted">
                  {[b.address, b.city].filter(Boolean).join(', ') || '—'}
                </div>
              </div>
              <span className="small muted">
                {plural(data.screens.filter((s) => s.branch_id === b.id).length, 'screen')}
              </span>
            </div>
          ))}
          {!data.branches.length && <Empty icon={MapPin} title="No outlets yet" />}
        </div>
      </Card>
      {branch && (
        <Modal
          title="Add outlet"
          onClose={() => setBranch(null)}
          foot={
            <Button
              kind="primary"
              disabled={!branch.name}
              onClick={async () => {
                await post(`/hub/clients/${org.id}/branches`, branch);
                setBranch(null);
                reload();
              }}
            >
              Add outlet
            </Button>
          }
        >
          <div className="form-grid">
            <Field label="Name" className="full">
              <Input
                value={branch.name}
                onChange={(e) => setBranch({ ...branch, name: e.target.value })}
                autoFocus
              />
            </Field>
            <Field label="City">
              <Input
                value={branch.city}
                onChange={(e) => setBranch({ ...branch, city: e.target.value })}
              />
            </Field>
            <Field label="Address">
              <Input
                value={branch.address}
                onChange={(e) => setBranch({ ...branch, address: e.target.value })}
              />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
const Row = ({ k, v }) => (
  <div className="row">
    <span className="muted" style={{ width: 150 }}>
      {k}
    </span>
    <span style={{ fontWeight: 550 }}>{v || '—'}</span>
  </div>
);

function Subscriptions({ data, reload, write, onOpenInvoice }) {
  const [edit, setEdit] = useState(null);
  const toast = useToast();
  const invoiceNow = async (s) => {
    try {
      await post(`/hub/subscriptions/${s.id}/invoice-now`);
      toast('Invoice issued. It is in the Invoices tab and reminders are scheduled.');
      reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <span className="muted">
          Each subscription has its own billing contacts, dates and price.
        </span>
        <span className="spacer" />
        {write && (
          <Button kind="primary" icon={Plus} onClick={() => setEdit({})}>
            Add subscription
          </Button>
        )}
      </div>
      <div className="grid g2">
        {data.subscriptions.map((s) => {
          const amount =
            s.unit_price_paise * (s.pricing_basis === 'per_screen' ? s.screen_quantity : 1);
          const latest = data.invoices.find((i) => i.subscription_id === s.id);
          return (
            <Card
              key={s.id}
              title={s.name}
              sub={s.plan_name ? `Based on ${s.plan_name}` : 'Custom plan'}
              right={
                <span className={`pill ${s.status === 'active' ? 'green' : ''}`}>{s.status}</span>
              }
              foot={
                write && (
                  <>
                    <Button size="sm" onClick={() => setEdit(s)}>
                      Edit
                    </Button>
                    <Button size="sm" kind="ghost" icon={FileText} onClick={() => invoiceNow(s)}>
                      Issue next invoice now
                    </Button>
                  </>
                )
              }
            >
              <div className="card-body">
                <div className="row" style={{ alignItems: 'baseline' }}>
                  <span className="amount big">{rupees(amount, s.currency)}</span>
                  <span className="muted">
                    /{s.billing_period === 'annual' ? 'year' : 'month'} + tax
                  </span>
                </div>
                <div className="small muted">
                  {s.pricing_basis === 'per_screen'
                    ? `${rupees(s.unit_price_paise, s.currency)} × ${plural(s.screen_quantity, 'screen')}`
                    : 'Flat per account'}{' '}
                  · {s.taxes.map((t) => `${t.name} ${t.rate}%`).join(' + ') || 'no tax'}
                </div>
                <div className="col gap-6 mt-16">
                  <Row k="Started" v={fmtDate(s.start_date)} />
                  <Row k="Next period starts" v={fmtDate(s.next_period_start)} />
                  <Row
                    k="Payment terms"
                    v={
                      s.payment_terms_days
                        ? `${s.payment_terms_days} days after period start`
                        : 'Due when the period starts'
                    }
                  />
                  <Row
                    k="Billing contacts"
                    v={
                      s.contacts.map((c) => c.name).join(', ') ||
                      'None. Reminders will not be sent.'
                    }
                  />
                </div>
                {latest && (
                  <button
                    className="list-item"
                    style={{
                      marginTop: 12,
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'var(--bg-soft)',
                    }}
                    onClick={() => onOpenInvoice(latest.id)}
                  >
                    <FileText size={16} />
                    <div className="grow">
                      <b>{latest.number}</b>{' '}
                      <span className="muted small">· {latest.billing_period_label}</span>
                    </div>
                    <InvoiceStatus inv={latest} today={new Date().toISOString().slice(0, 10)} />
                  </button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      {!data.subscriptions.length && (
        <Card>
          <Empty icon={CalendarClock} title="No subscriptions yet">
            Add one to start invoicing.
          </Empty>
        </Card>
      )}
      {edit && (
        <SubscriptionModal sub={edit} data={data} onClose={() => setEdit(null)} onDone={reload} />
      )}
    </>
  );
}

function SubscriptionModal({ sub, data, onClose, onDone }) {
  const isNew = !sub.id;
  const toast = useToast();
  const [f, setF] = useState(() => ({
    plan_id: sub.plan_id || '',
    name: sub.name || '',
    billing_period: sub.billing_period || 'monthly',
    pricing_basis: sub.pricing_basis || 'per_screen',
    unit_price: sub.unit_price_paise != null ? (sub.unit_price_paise / 100).toFixed(2) : '',
    screen_quantity: sub.screen_quantity || 1,
    payment_terms_days: sub.payment_terms_days || 0,
    start_date: new Date().toISOString().slice(0, 10),
    taxes: sub.taxes || [
      { name: 'CGST', rate: 9 },
      { name: 'SGST', rate: 9 },
    ],
    contact_ids: (sub.contacts || []).map((c) => c.id),
    status: sub.status || 'active',
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pickPlan = (pid) => {
    const p = data.plans.find((x) => String(x.id) === pid);
    if (!p) return setF({ ...f, plan_id: '' });
    setF({
      ...f,
      plan_id: pid,
      billing_period: p.billing_period,
      pricing_basis: p.pricing_basis,
      unit_price: (p.list_price_paise / 100).toFixed(2),
      taxes: typeof p.taxes === 'string' ? JSON.parse(p.taxes) : p.taxes,
      name: f.name || p.name,
    });
  };
  const per =
    (Number(String(f.unit_price).replace(/,/g, '')) || 0) *
    (f.pricing_basis === 'per_screen' ? Number(f.screen_quantity) || 0 : 1);
  const taxTotal = f.taxes.reduce((s, t) => s + (per * Number(t.rate || 0)) / 100, 0);
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      if (isNew) await post(`/hub/clients/${data.org.id}/subscriptions`, f);
      else await put(`/hub/subscriptions/${sub.id}`, f);
      toast(
        isNew
          ? 'Subscription added. The first invoice goes out 10 days before it starts.'
          : 'Subscription updated. Future invoices use the new terms; issued invoices keep theirs.',
      );
      onDone();
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      wide
      title={isNew ? 'Add subscription' : `Edit ${sub.name}`}
      sub="Start from a plan or negotiate your own rate. Changes apply to invoices issued from now on."
      onClose={onClose}
      foot={
        <>
          <span className="muted small" style={{ marginRight: 'auto' }}>
            Each {f.billing_period === 'annual' ? 'year' : 'month'}:{' '}
            <b className="amount">
              ₹
              {(per + taxTotal).toLocaleString('en-IN', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </b>{' '}
            incl. tax
          </span>
          <Button onClick={onClose}>Cancel</Button>
          <Button kind="primary" loading={busy} disabled={!f.name || !f.unit_price} onClick={save}>
            {isNew ? 'Add subscription' : 'Save changes'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Start from a plan">
          <Select
            value={f.plan_id}
            onChange={(e) => pickPlan(e.target.value)}
            options={[
              ['', 'Custom'],
              ...data.plans.map((p) => [p.id, `${p.name} · ${rupees(p.list_price_paise)}`]),
            ]}
          />
        </Field>
        <Field label="Subscription name" hint="Appears on invoices and in every reminder">
          <Input
            value={f.name}
            onChange={set('name')}
            placeholder="e.g. Café Screens · Connaught Place"
          />
        </Field>
        <Field label="Billing period">
          <Select
            value={f.billing_period}
            onChange={set('billing_period')}
            options={[
              ['monthly', 'Monthly'],
              ['annual', 'Annual'],
            ]}
          />
        </Field>
        <Field label="Charge">
          <Select
            value={f.pricing_basis}
            onChange={set('pricing_basis')}
            options={[
              ['per_screen', 'Per screen'],
              ['per_account', 'Per account (flat)'],
            ]}
          />
        </Field>
        <Field
          label={
            f.pricing_basis === 'per_screen' ? 'Negotiated rate per screen' : 'Negotiated rate'
          }
        >
          <MoneyInput value={f.unit_price} onChange={(v) => setF({ ...f, unit_price: v })} />
        </Field>
        {f.pricing_basis === 'per_screen' ? (
          <Field label="Screens">
            <Input
              type="number"
              min={1}
              value={f.screen_quantity}
              onChange={set('screen_quantity')}
            />
          </Field>
        ) : (
          <div />
        )}
        <Field label="Taxes" hint="Applied to every invoice">
          <div className="col gap-6">
            {f.taxes.map((t, i) => (
              <div key={i} className="row gap-6">
                <Input
                  value={t.name}
                  onChange={(e) =>
                    setF({
                      ...f,
                      taxes: f.taxes.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)),
                    })
                  }
                  style={{ flex: 1 }}
                />
                <div className="input-group" style={{ width: 100 }}>
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    value={t.rate}
                    onChange={(e) =>
                      setF({
                        ...f,
                        taxes: f.taxes.map((x, k) =>
                          k === i ? { ...x, rate: e.target.value } : x,
                        ),
                      })
                    }
                  />
                  <span className="addon">%</span>
                </div>
                <Button
                  size="sm"
                  kind="ghost"
                  onClick={() => setF({ ...f, taxes: f.taxes.filter((_, k) => k !== i) })}
                >
                  Remove
                </Button>
              </div>
            ))}
            <div className="row gap-6">
              <Button
                size="sm"
                onClick={() => setF({ ...f, taxes: [...f.taxes, { name: 'IGST', rate: 18 }] })}
              >
                Add tax
              </Button>
              <Button
                size="sm"
                kind="ghost"
                onClick={() => setF({ ...f, taxes: [{ name: 'IGST', rate: 18 }] })}
              >
                Inter-state (IGST 18%)
              </Button>
            </div>
          </div>
        </Field>
        <Field label="Payment terms" hint="Days after the period starts">
          <Input
            type="number"
            min={0}
            max={90}
            value={f.payment_terms_days}
            onChange={set('payment_terms_days')}
          />
        </Field>
        {isNew ? (
          <Field label="First period starts">
            <Input type="date" value={f.start_date} onChange={set('start_date')} />
          </Field>
        ) : (
          <Field label="Status">
            <Select
              value={f.status}
              onChange={set('status')}
              options={[
                ['active', 'Active'],
                ['paused', 'Paused (no new invoices)'],
                ['cancelled', 'Cancelled'],
              ]}
            />
          </Field>
        )}
        <Field
          label="Billing contacts for this subscription"
          className="full"
          hint="Only these people receive this subscription's invoices and reminders"
        >
          <div className="row wrap gap-6">
            {data.contacts.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`chip ${f.contact_ids.includes(c.id) ? 'on' : ''}`}
                onClick={() =>
                  setF({
                    ...f,
                    contact_ids: f.contact_ids.includes(c.id)
                      ? f.contact_ids.filter((x) => x !== c.id)
                      : [...f.contact_ids, c.id],
                  })
                }
              >
                {c.name}
                <span className="muted tiny">{c.email}</span>
              </button>
            ))}
            {!data.contacts.length && (
              <span className="muted small">Add a billing contact in People first.</span>
            )}
          </div>
        </Field>
      </div>
      {error && <div className="error-box mt-12">{error}</div>}
    </Modal>
  );
}

export function InvoiceTable({ rows, today, onOpen, showOrg }) {
  if (!rows.length) return <Empty icon={FileText} title="No invoices" />;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Invoice</th>
            {showOrg && <th>Client</th>}
            <th>Subscription · period</th>
            <th>Due</th>
            <th className="r">Total</th>
            <th className="r">Balance</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i.id} className="click" onClick={() => onOpen(i.id)}>
              <td className="strong nowrap">{i.number}</td>
              {showOrg && <td>{i.org}</td>}
              <td>
                <div>{i.subscription_name}</div>
                <div className="small muted">{i.billing_period_label}</div>
              </td>
              <td className="nowrap">{fmtDate(i.due_date)}</td>
              <td className="r amount">{rupees(i.total_paise, i.currency)}</td>
              <td className="r amount">{rupees(i.balance_paise, i.currency)}</td>
              <td>
                <InvoiceStatus inv={i} today={today} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ScreensTab({ data, onPair }) {
  return (
    <Card
      title="Screens"
      sub="Players report their model, storage and capabilities when they pair"
      right={
        <Button size="sm" icon={QrCode} onClick={onPair}>
          Pair screen
        </Button>
      }
    >
      {data.screens.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Screen</th>
                <th>Outlet</th>
                <th>Player</th>
                <th>Storage free</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.screens.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div style={{ fontWeight: 620 }}>{s.name}</div>
                    <div className="small muted">
                      {s.code} · {s.orientation} {s.width}×{s.height}
                    </div>
                  </td>
                  <td>{s.branch_name || '—'}</td>
                  <td>
                    <div>{s.model || 'Not paired'}</div>
                    <div className="small muted">
                      {s.os || ''} {s.ram_mb ? `· ${s.ram_mb} MB RAM` : ''}{' '}
                      {s.tier ? `· ${s.tier}` : ''}
                    </div>
                  </td>
                  <td className="num">
                    {s.storage_free_mb != null ? `${s.storage_free_mb} MB` : '—'}
                  </td>
                  <td>
                    <ScreenStatus status={s.status} lastSeenAt={s.last_seen_at} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty
          icon={MonitorSmartphone}
          title="No screens yet"
          action={
            <Button kind="primary" icon={QrCode} onClick={onPair}>
              Pair the first screen
            </Button>
          }
        />
      )}
    </Card>
  );
}

const ROLES = [
  ['client_admin', 'Head office admin'],
  ['hq_editor', 'Head office editor'],
  ['branch_manager', 'Branch manager'],
  ['billing_contact', 'Billing contact'],
];
function People({ data, reload, write }) {
  const [user, setUser] = useState(null);
  const [contact, setContact] = useState(null);
  const [temp, setTemp] = useState(null);
  const toast = useToast();
  const saveUser = async () => {
    try {
      const r = await post(`/hub/clients/${data.org.id}/users`, user);
      setUser(null);
      setTemp({ email: user.email, password: r.tempPassword });
      reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const saveContact = async () => {
    try {
      if (contact.id) await put(`/hub/contacts/${contact.id}`, contact);
      else await post(`/hub/clients/${data.org.id}/contacts`, contact);
      setContact(null);
      toast('Contact saved');
      reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <div className="grid g2">
      <Card
        title="Studio users"
        sub="Who can sign in, and what they can do"
        right={
          write && (
            <Button
              size="sm"
              icon={UserPlus}
              onClick={() =>
                setUser({ name: '', email: '', role: 'branch_manager', branchIds: [] })
              }
            >
              Add user
            </Button>
          )
        }
      >
        <div className="list">
          {data.users.map((u) => (
            <div key={u.id} className="list-item">
              <Avatar name={u.name} />
              <div className="grow">
                <div style={{ fontWeight: 620 }}>{u.name}</div>
                <div className="small muted">{u.email}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span className="pill sm">
                  {ROLES.find((r) => r[0] === u.role)?.[1] || u.role.replace('_', ' ')}
                </span>
                {u.branches.length > 0 && (
                  <div className="tiny muted mt-4">{u.branches.join(', ')}</div>
                )}
                <div className="tiny muted">
                  {u.last_login ? `Last seen ${ago(u.last_login)}` : 'Never signed in'}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card
        title="Billing contacts"
        sub="Receive invoices and reminders for the subscriptions they're assigned to"
        right={
          write && (
            <Button
              size="sm"
              icon={Plus}
              onClick={() =>
                setContact({
                  name: '',
                  email: '',
                  phone: '',
                  whatsapp_opt_in: false,
                  language: data.org.preferred_language,
                })
              }
            >
              Add contact
            </Button>
          )
        }
      >
        <div className="list">
          {data.contacts.map((c) => (
            <button key={c.id} className="list-item" onClick={() => write && setContact(c)}>
              <Avatar name={c.name} />
              <div className="grow">
                <div style={{ fontWeight: 620 }}>{c.name}</div>
                <div className="small muted row gap-6">
                  <Mail size={12} /> {c.email || '—'}
                </div>
                <div className="small muted row gap-6">
                  <Phone size={12} /> {c.phone || '—'}{' '}
                  {c.whatsapp_opt_in ? <span className="pill green sm">WhatsApp</span> : null}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span className="pill sm">{c.language === 'hi' ? 'हिन्दी' : 'English'}</span>
                <div className="tiny muted mt-4">
                  {plural(
                    data.subscriptions.filter((s) => s.contacts.some((x) => x.id === c.id)).length,
                    'subscription',
                  )}
                </div>
              </div>
            </button>
          ))}
          {!data.contacts.length && <Empty icon={Users} title="No billing contacts" />}
        </div>
      </Card>
      {user && (
        <Modal
          title="Add a studio user"
          onClose={() => setUser(null)}
          foot={
            <Button kind="primary" disabled={!user.name || !user.email} onClick={saveUser}>
              Add user
            </Button>
          }
        >
          <div className="form-grid">
            <Field label="Name">
              <Input
                value={user.name}
                onChange={(e) => setUser({ ...user, name: e.target.value })}
                autoFocus
              />
            </Field>
            <Field label="Email">
              <Input
                type="email"
                value={user.email}
                onChange={(e) => setUser({ ...user, email: e.target.value })}
              />
            </Field>
            <Field label="Role" className="full">
              <Select
                value={user.role}
                onChange={(e) => setUser({ ...user, role: e.target.value })}
                options={ROLES}
              />
            </Field>
            {user.role === 'branch_manager' && (
              <Field label="Outlets they manage" className="full">
                <div className="row wrap gap-6">
                  {data.branches.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`chip ${user.branchIds.includes(b.id) ? 'on' : ''}`}
                      onClick={() =>
                        setUser({
                          ...user,
                          branchIds: user.branchIds.includes(b.id)
                            ? user.branchIds.filter((x) => x !== b.id)
                            : [...user.branchIds, b.id],
                        })
                      }
                    >
                      {b.name}
                    </button>
                  ))}
                </div>
              </Field>
            )}
          </div>
        </Modal>
      )}
      {temp && (
        <Modal
          title="User added"
          onClose={() => setTemp(null)}
          foot={
            <Button kind="primary" onClick={() => setTemp(null)}>
              Done
            </Button>
          }
        >
          <p>Share this one-time password with {temp.email}:</p>
          <div
            className="slab"
            style={{
              fontSize: 24,
              letterSpacing: '0.08em',
              textAlign: 'center',
              padding: 14,
              background: 'var(--bg-soft)',
              borderRadius: 12,
            }}
          >
            {temp.password}
          </div>
        </Modal>
      )}
      {contact && (
        <Modal
          title={contact.id ? 'Edit billing contact' : 'Add billing contact'}
          onClose={() => setContact(null)}
          foot={
            <Button kind="primary" disabled={!contact.name} onClick={saveContact}>
              Save
            </Button>
          }
        >
          <div className="form-grid">
            <Field label="Name" className="full">
              <Input
                value={contact.name}
                onChange={(e) => setContact({ ...contact, name: e.target.value })}
              />
            </Field>
            <Field label="Email">
              <Input
                type="email"
                value={contact.email || ''}
                onChange={(e) => setContact({ ...contact, email: e.target.value })}
              />
            </Field>
            <Field label="Mobile">
              <Input
                value={contact.phone || ''}
                onChange={(e) => setContact({ ...contact, phone: e.target.value })}
              />
            </Field>
            <Field label="Language">
              <Select
                value={contact.language || 'en'}
                onChange={(e) => setContact({ ...contact, language: e.target.value })}
                options={[
                  ['en', 'English'],
                  ['hi', 'हिन्दी (Hindi)'],
                ]}
              />
            </Field>
            <Field label=" ">
              <Check
                checked={contact.whatsapp_opt_in}
                onChange={(v) => setContact({ ...contact, whatsapp_opt_in: v })}
              >
                Agreed to WhatsApp reminders
              </Check>
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Comms({ data, reload }) {
  const [note, setNote] = useState({ channel: 'call', body: '' });
  const [filter, setFilter] = useState('all');
  const toast = useToast();
  const add = async () => {
    try {
      await post(`/hub/clients/${data.org.id}/notes`, note);
      setNote({ ...note, body: '' });
      toast('Note added');
      reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const rows = data.communications.filter(
    (c) =>
      filter === 'all' ||
      (filter === 'notes' ? c.type === 'note' : c.type === 'message' && c.channel === filter),
  );
  return (
    <div className="grid g-main">
      <Card
        title="Communication history"
        sub="Every reminder, receipt and note, newest first"
        right={
          <Select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            options={[
              ['all', 'Everything'],
              ['notes', 'Notes'],
              ['email', 'Email'],
              ['whatsapp', 'WhatsApp'],
              ['inapp', 'In-app'],
            ]}
          />
        }
      >
        <div className="card-body timeline">
          {rows.slice(0, 80).map((c) => (
            <div key={`${c.type}-${c.id}`} className="tl-item">
              <span
                className={`ic ${c.type === 'note' ? 'navy' : c.status === 'failed' ? 'red' : 'blue'}`}
              >
                {c.type === 'note' ? <StickyNote size={14} /> : <MessageSquare size={14} />}
              </span>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row wrap gap-6">
                  <b>
                    {c.type === 'note'
                      ? `${c.channel === 'note' ? 'Note' : c.channel[0].toUpperCase() + c.channel.slice(1)} by ${c.by_name || 'team'}`
                      : `${CHANNEL_LABEL[c.channel]} ${c.kind.replace('_', ' ')} to ${c.contact || c.recipient}`}
                  </b>
                  {c.type === 'message' && <DeliveryPill status={c.status} />}
                  <span className="tiny muted">{fmtDateTime(c.at)}</span>
                </div>
                {c.number && (
                  <div className="tiny muted">
                    {c.number} · {c.subscription_name}
                  </div>
                )}
                <div className="msg-body">{c.body}</div>
                {c.last_error && c.status === 'failed' && (
                  <div className="tiny" style={{ color: 'var(--red)', marginTop: 4 }}>
                    {c.last_error}
                  </div>
                )}
              </div>
            </div>
          ))}
          {!rows.length && <Empty icon={MessageSquare} title="Nothing here yet" />}
        </div>
      </Card>
      <Card title="Add a note" sub="Calls, meetings and promises to pay">
        <div className="card-body col">
          <Select
            value={note.channel}
            onChange={(e) => setNote({ ...note, channel: e.target.value })}
            options={[
              ['call', 'Phone call'],
              ['meeting', 'Meeting'],
              ['email', 'Email'],
              ['whatsapp', 'WhatsApp'],
              ['note', 'Other note'],
            ]}
          />
          <Textarea
            value={note.body}
            onChange={(e) => setNote({ ...note, body: e.target.value })}
            placeholder="What was discussed?"
          />
          <Button kind="primary" disabled={!note.body} onClick={add}>
            Add note
          </Button>
        </div>
      </Card>
    </div>
  );
}

export function AuditList({ rows }) {
  if (!rows.length) return <Empty title="No history yet" />;
  return (
    <div className="list">
      {rows.map((a) => (
        <div key={a.id} className="list-item">
          <div className="grow" style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 580 }}>{auditText(a)}</div>
            <div className="small muted">
              {a.user_name || 'LoopCue'} {a.org ? `· ${a.org}` : ''}
            </div>
          </div>
          <span className="small muted nowrap">{fmtDateTime(a.at)}</span>
        </div>
      ))}
    </div>
  );
}
