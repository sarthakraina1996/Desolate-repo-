// BrainADZ Control Hub: the operator's view across every client.
import { useState } from 'react';
import { Link, Route, Routes, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Building2,
  CalendarClock,
  ClipboardList,
  Clock3,
  CreditCard,
  FastForward,
  IndianRupee,
  LayoutDashboard,
  MailWarning,
  MonitorSmartphone,
  MonitorX,
  Plus,
  QrCode,
  RotateCcw,
  Send,
  Settings,
  Tags,
  Wrench,
} from 'lucide-react';
import Shell from '../Shell.jsx';
import { ago, fmtDate, plural, post, rupees } from '../api.js';
import {
  Button,
  Card,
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
  canDo,
  useAction,
  useApi,
  useAuth,
  useToast,
  CHANNEL_LABEL,
} from '../ui.jsx';
import { Clients, ClientProfile } from './Clients.jsx';
import { Finance, Reminders } from './Finance.jsx';
import { Operations, Audit, HubSettings, Plans } from './Ops.jsx';

export default function Hub() {
  const { me } = useAuth();
  if (!me.user.staff)
    return (
      <Empty title="This area is for the BrainADZ team">
        Sign in with a BrainADZ account, or open the <a href="/studio">studio</a>.
      </Empty>
    );
  const has = (p) => canDo(me, p);
  const nav = [
    { to: '/hub', end: true, label: 'Home', icon: LayoutDashboard },
    { to: '/hub/clients', label: 'Clients', icon: Building2 },
    has('screens.all') && { to: '/hub/operations', label: 'Operations', icon: Wrench },
    has('billing.all') && { section: 'Billing' },
    has('billing.all') && { to: '/hub/finance', label: 'Finance ledger', icon: IndianRupee },
    has('billing.all') && { to: '/hub/reminders', label: 'Reminders', icon: BellRing },
    has('plans') && { to: '/hub/plans', label: 'Plans', icon: Tags },
    { section: 'Admin' },
    { to: '/hub/audit', label: 'History', icon: ClipboardList },
    { to: '/hub/settings', label: 'Settings', icon: Settings },
  ].filter(Boolean);
  return (
    <Shell
      sub="BrainADZ Control Hub"
      nav={nav}
      context={
        <>
          <span className="muted">Signed in to</span>
          <b>BrainADZ Live</b>
        </>
      }
    >
      <Routes>
        <Route index element={<HubHome />} />
        <Route path="clients" element={<Clients />} />
        <Route path="clients/:id" element={<ClientProfile />} />
        <Route path="operations" element={<Operations />} />
        <Route path="finance" element={<Finance />} />
        <Route path="reminders" element={<Reminders />} />
        <Route path="plans" element={<Plans />} />
        <Route path="audit" element={<Audit />} />
        <Route path="settings" element={<HubSettings />} />
      </Routes>
    </Shell>
  );
}

function greet() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function HubHome() {
  const { me } = useAuth();
  const { data, error, loading, reload } = useApi('/hub/home', { poll: 30000 });
  const [modal, setModal] = useState(null);
  const nav = useNavigate();
  const has = (p) => canDo(me, p);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data) return <Loading rows={6} />;
  const failedGroups = groupFailed(data.failedReminders || []);
  const att = data.screens?.attention || [];
  return (
    <>
      <PageHead
        kicker={new Date(data.today + 'T00:00:00').toLocaleDateString('en-IN', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        })}
        title={`${greet()}, ${me.user.name.split(' ')[0]}`}
        sub="Four things worth a look today. Everything else is running."
        actions={
          <>
            {has('clients.write') && (
              <Button icon={Plus} onClick={() => nav('/hub/clients?new=1')}>
                Add client
              </Button>
            )}
            {has('screens.all') && (
              <Button icon={QrCode} onClick={() => setModal('pair')}>
                Pair screen
              </Button>
            )}
            {has('publish.all') && (
              <Button icon={Send} onClick={() => setModal('publish')}>
                Publish
              </Button>
            )}
            {has('billing.all') && (
              <Button kind="primary" icon={CreditCard} onClick={() => setModal('payment')}>
                Record payment
              </Button>
            )}
          </>
        }
      />

      <div className="grid g4">
        {data.screens && (
          <Link to="/hub/operations" className="card qcard">
            <div className="q">
              <span className={`ic ${att.length ? 'red' : 'green'}`}>
                <MonitorX size={16} />
              </span>
              Which screens need attention?
            </div>
            <div className="a">{att.length}</div>
            <div className="d">
              {data.screens.online} of {plural(data.screens.total, 'screen')} online now
            </div>
          </Link>
        )}
        {data.renewals && (
          <Link to="/hub/clients" className="card qcard">
            <div className="q">
              <span className="ic blue">
                <CalendarClock size={16} />
              </span>
              What renews soon?
            </div>
            <div className="a">{data.renewals.length}</div>
            <div className="d">
              {data.renewals[0]
                ? `Next: ${data.renewals[0].org} in ${plural(data.renewals[0].inDays, 'day')}`
                : 'Nothing in the next 45 days'}
            </div>
          </Link>
        )}
        {data.outstanding && (
          <Link to="/hub/finance" className="card qcard">
            <div className="q">
              <span className={`ic ${data.outstanding.overduePaise ? 'amber' : 'green'}`}>
                <IndianRupee size={16} />
              </span>
              How much is outstanding?
            </div>
            <div className="a">{rupees(data.outstanding.totalPaise)}</div>
            <div className="d">
              {data.outstanding.overduePaise ? (
                <span style={{ color: 'var(--red)', fontWeight: 600 }}>
                  {rupees(data.outstanding.overduePaise)} overdue
                </span>
              ) : (
                'Nothing overdue'
              )}{' '}
              · {plural(data.outstanding.openCount, 'open invoice')}
            </div>
          </Link>
        )}
        {data.failedReminders && (
          <Link to="/hub/reminders" className="card qcard">
            <div className="q">
              <span className={`ic ${failedGroups.length ? 'red' : 'green'}`}>
                <MailWarning size={16} />
              </span>
              Which reminders failed?
            </div>
            <div className="a">{failedGroups.length}</div>
            <div className="d">
              {failedGroups.length
                ? `${plural(failedGroups.length, 'address', 'addresses')} not reachable`
                : 'Every reminder was delivered'}
            </div>
          </Link>
        )}
      </div>

      {data.pendingSubmissions > 0 && (
        <div className="mt-16">
          <Note tone="amber" icon={Clock3}>
            <b>{plural(data.pendingSubmissions, 'payment reference')}</b> from clients waiting for
            you to reconcile. <Link to="/hub/finance?tab=submissions">Review now →</Link>
          </Note>
        </div>
      )}

      <div className="grid g2 mt-16">
        {data.screens && (
          <Card
            title="Screens needing attention"
            sub="Offline players, failed downloads and low storage"
            right={
              <Link to="/hub/operations" className="small">
                All screens →
              </Link>
            }
          >
            {att.length ? (
              <div className="list">
                {att.map((s) => (
                  <Link key={s.id} to={`/hub/clients/${s.orgId}?tab=screens`} className="list-item">
                    <span
                      className="ic red"
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      <MonitorSmartphone size={16} />
                    </span>
                    <div className="grow">
                      <div style={{ fontWeight: 620 }}>{s.name}</div>
                      <div className="small muted">
                        {s.org} · {s.branch || 'No branch'}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="pill red sm">{s.issues.join(' · ')}</div>
                      <div className="tiny muted mt-4">Last contact {ago(s.lastSeenAt)}</div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <Empty icon={MonitorSmartphone} tone="green" title="All screens are healthy" />
            )}
            {data.failedPublishes?.length > 0 && (
              <div className="card-foot">
                <AlertTriangle size={15} color="var(--red)" />
                <span className="small">
                  {plural(data.failedPublishes.length, 'failed delivery', 'failed deliveries')} ·{' '}
                  <Link to="/hub/operations?tab=failed">Retry from Operations</Link>
                </span>
              </div>
            )}
          </Card>
        )}
        {data.outstanding && (
          <Card
            title="Outstanding by client"
            sub="Open balances, overdue first"
            right={
              <Link to="/hub/finance" className="small">
                Ledger →
              </Link>
            }
          >
            {data.outstanding.byClient.length ? (
              <div className="list">
                {data.outstanding.byClient.map((c) => (
                  <Link key={c.orgId} to={`/hub/finance?org=${c.orgId}`} className="list-item">
                    <div className="grow">
                      <div style={{ fontWeight: 620 }}>{c.org}</div>
                      <div className="small muted">{plural(c.invoices, 'open invoice')}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="amount">{rupees(c.balancePaise)}</div>
                      {c.overduePaise > 0 && (
                        <div className="tiny" style={{ color: 'var(--red)', fontWeight: 600 }}>
                          {rupees(c.overduePaise)} overdue
                        </div>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <Empty icon={IndianRupee} tone="green" title="Nothing outstanding" />
            )}
          </Card>
        )}
        {data.renewals && (
          <Card
            title="Upcoming renewals"
            sub="Next 45 days. Invoices go out 10 days before a period starts."
          >
            {data.renewals.length ? (
              <div className="list">
                {data.renewals.map((s) => (
                  <Link
                    key={s.id}
                    to={`/hub/clients/${s.orgId}?tab=subscriptions`}
                    className="list-item"
                  >
                    <div style={{ width: 52, textAlign: 'center' }}>
                      <div
                        className="slab"
                        style={{ fontSize: 20, fontWeight: 700, lineHeight: 1 }}
                      >
                        {s.inDays}
                      </div>
                      <div className="tiny muted">{s.inDays === 1 ? 'day' : 'days'}</div>
                    </div>
                    <div className="grow">
                      <div style={{ fontWeight: 620 }}>{s.name}</div>
                      <div className="small muted">
                        {s.org} · renews {fmtDate(s.renewsOn)}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="amount">
                        {rupees(s.unitPricePaise * (s.basis === 'per_screen' ? s.quantity : 1))}
                      </div>
                      <div className="tiny muted">
                        {s.billingPeriod === 'annual' ? 'per year' : 'per month'} + tax
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <Empty icon={CalendarClock} title="No renewals coming up" />
            )}
          </Card>
        )}
        {data.failedReminders && (
          <Card
            title="Failed reminders"
            sub="Grouped by address. Fix the contact, then retry."
            right={
              <Link to="/hub/reminders?tab=deliveries" className="small">
                All messages →
              </Link>
            }
          >
            {failedGroups.length ? (
              <div className="list">
                {failedGroups.map((g) => (
                  <Link
                    key={g.key}
                    to={`/hub/finance?invoice=${g.invoice_id}`}
                    className="list-item"
                  >
                    <span
                      className="ic red"
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      <MailWarning size={16} />
                    </span>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 620 }} className="ellipsis">
                        {g.contact || g.recipient}
                      </div>
                      <div className="small muted ellipsis">
                        {CHANNEL_LABEL[g.channel]} · {g.recipient}
                      </div>
                      <div className="tiny" style={{ color: 'var(--red)' }}>
                        {g.last_error}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="small" style={{ fontWeight: 600 }}>
                        {g.number}
                      </div>
                      <div className="tiny muted">
                        {plural(g.count, 'attempt')} · {ago(g.created_at)}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <Empty icon={BellRing} tone="green" title="No failed reminders" />
            )}
          </Card>
        )}
      </div>

      {me.sandbox && (me.user.role === 'admin' || me.user.role === 'finance') && (
        <TestClock onMoved={reload} />
      )}

      {modal === 'payment' && <RecordPaymentModal onClose={() => setModal(null)} onDone={reload} />}
      {modal === 'pair' && <PairScreenModal onClose={() => setModal(null)} onDone={reload} />}
      {modal === 'publish' && (
        <ChooseClientModal
          title="Publish for a client"
          sub="Opens the publishing studio for that client."
          onClose={() => setModal(null)}
          onPick={(id) => nav(`/studio/publish?org=${id}`)}
        />
      )}
    </>
  );
}

function groupFailed(rows) {
  const m = new Map();
  for (const r of rows) {
    const key = `${r.recipient}|${r.channel}|${r.invoice_id}`;
    if (!m.has(key)) m.set(key, { ...r, key, count: 0 });
    m.get(key).count++;
  }
  return [...m.values()];
}

// Sandbox only: moves LoopCue's clock forward so renewals, reminders and expiries can be shown.
export function TestClock({ onMoved }) {
  const { me, refresh } = useAuth();
  const [busy, run] = useAction();
  const move = (body, msg) =>
    run(
      JSON.stringify(body),
      async () => {
        await post('/hub/clock', body);
        await refresh();
        onMoved?.();
      },
      msg,
    );
  const offsetDays = (me.clockOffsetMs || 0) / 86400000;
  return (
    <Card
      className="mt-16"
      title="Test clock"
      sub="Sandbox only. Moves LoopCue's time forward and runs the reminder worker, so you can watch renewals, reminders and expiries happen."
    >
      <div className="card-body row wrap">
        <div className="grow">
          <div className="small muted">LoopCue time</div>
          <div style={{ fontWeight: 650 }}>
            {new Date(me.serverTime).toLocaleString('en-IN', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              hour: 'numeric',
              minute: '2-digit',
            })}
            {offsetDays > 0 && (
              <span className="pill amber sm" style={{ marginLeft: 8 }}>
                +{offsetDays.toFixed(offsetDays % 1 ? 1 : 0)} days
              </span>
            )}
          </div>
        </div>
        <Button
          size="sm"
          icon={FastForward}
          loading={busy === '{"hours":2}'}
          onClick={() => move({ hours: 2 }, 'Clock moved 2 hours')}
        >
          +2 hours
        </Button>
        <Button
          size="sm"
          icon={FastForward}
          loading={busy === '{"days":1}'}
          onClick={() => move({ days: 1 }, 'Clock moved 1 day')}
        >
          +1 day
        </Button>
        <Button
          size="sm"
          icon={FastForward}
          loading={busy === '{"days":7}'}
          onClick={() => move({ days: 7 }, 'Clock moved 7 days')}
        >
          +7 days
        </Button>
        <Button
          size="sm"
          kind="ghost"
          icon={RotateCcw}
          disabled={!offsetDays}
          loading={busy === '{"reset":true}'}
          onClick={() => move({ reset: true }, 'Back to real time')}
        >
          Reset
        </Button>
      </div>
    </Card>
  );
}

export function ChooseClientModal({ title, sub, onClose, onPick }) {
  const { data } = useApi('/hub/clients');
  const [org, setOrg] = useState('');
  return (
    <Modal
      title={title}
      sub={sub}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button kind="primary" disabled={!org} onClick={() => onPick(org)}>
            Continue <ArrowRight size={16} />
          </Button>
        </>
      }
    >
      <Field label="Client">
        <Select
          value={org}
          onChange={(e) => setOrg(e.target.value)}
          options={[['', 'Choose a client…'], ...(data || []).map((c) => [c.id, c.name])]}
        />
      </Field>
    </Modal>
  );
}

const METHODS = [
  ['bank_transfer', 'Bank transfer (NEFT/RTGS/IMPS)'],
  ['upi', 'UPI'],
  ['cheque', 'Cheque'],
  ['cash', 'Cash'],
];
export function RecordPaymentModal({ invoice, onClose, onDone }) {
  const { data } = useApi(invoice ? null : '/billing/ledger?status=open');
  const toast = useToast();
  const [invId, setInvId] = useState(invoice?.id || '');
  const inv = invoice || data?.rows.find((r) => String(r.id) === String(invId));
  const [amount, setAmount] = useState(invoice ? (invoice.balance_paise / 100).toFixed(2) : '');
  const [method, setMethod] = useState('bank_transfer');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await post(`/billing/invoices/${inv.id}/payments`, { amount, method, reference });
      toast(
        r.settled
          ? `${inv.number} is now fully paid. A receipt is on its way.`
          : `Payment recorded. ${rupees(r.balance)} still due.`,
      );
      onDone?.();
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Record a payment"
      sub="For money received outside online checkout. The invoice balance, reminders and receipt update straight away."
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button kind="primary" loading={busy} disabled={!inv || !amount} onClick={save}>
            Record payment
          </Button>
        </>
      }
    >
      <div className="col gap-16">
        {!invoice && (
          <Field label="Invoice">
            <Select
              value={invId}
              onChange={(e) => {
                setInvId(e.target.value);
                const r = data?.rows.find((x) => String(x.id) === e.target.value);
                if (r) setAmount((r.balance_paise / 100).toFixed(2));
              }}
              options={[
                ['', data ? 'Choose an open invoice…' : 'Loading…'],
                ...(data?.rows || []).map((r) => [
                  r.id,
                  `${r.number} · ${r.org} · ${r.subscription_name} · ${rupees(r.balance_paise)} due`,
                ]),
              ]}
            />
          </Field>
        )}
        {inv && (
          <div className="note-box">
            <IndianRupee size={16} />
            <div>
              <b>{inv.subscription_name}</b> · {inv.billing_period_label}
              <br />
              Balance due <b>{rupees(inv.balance_paise)}</b> of {rupees(inv.total_paise)} · due{' '}
              {fmtDate(inv.due_date)}
            </div>
          </div>
        )}
        <div className="form-grid">
          <Field label="Amount received" hint="A smaller amount is recorded as a part payment">
            <MoneyInput value={amount} onChange={setAmount} />
          </Field>
          <Field label="Method">
            <Select value={method} onChange={(e) => setMethod(e.target.value)} options={METHODS} />
          </Field>
          <Field
            label="Reference"
            className="full"
            hint={method === 'cash' ? 'Optional for cash' : 'UTR, UPI reference or cheque number'}
          >
            <Input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g. NEFT HDFC 0012 3456"
            />
          </Field>
        </div>
        {error && <div className="error-box">{error}</div>}
      </div>
    </Modal>
  );
}

export function PairScreenModal({ orgId: fixedOrg, onClose, onDone }) {
  const clients = useApi(fixedOrg ? null : '/hub/clients');
  const [org, setOrg] = useState(fixedOrg || '');
  const branches = useApi(org ? `/hub/clients/${org}` : null, { deps: [org] });
  const toast = useToast();
  const [f, setF] = useState({ code: '', name: '', branchId: '', orientation: 'landscape' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await post('/studio/screens/pair', {
        ...f,
        orgId: Number(org),
        branchId: f.branchId || null,
      });
      toast(
        `Paired. ${r.player.model}: ${r.player.ramMb || '?'} MB RAM, ${r.player.storageFreeMb || '?'} MB free, ${r.tier} tier.`,
      );
      onDone?.();
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Pair a screen"
      sub="Open LoopCue Player on the display. It shows a 6-character code and a QR code that expire after 10 minutes."
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            kind="primary"
            loading={busy}
            disabled={!org || f.code.length < 6 || !f.name}
            onClick={save}
          >
            Pair screen
          </Button>
        </>
      }
    >
      <div className="form-grid">
        {!fixedOrg && (
          <Field label="Client" className="full">
            <Select
              value={org}
              onChange={(e) => setOrg(e.target.value)}
              options={[
                ['', 'Choose a client…'],
                ...(clients.data || []).map((c) => [c.id, c.name]),
              ]}
            />
          </Field>
        )}
        <Field label="Code on the screen" className="full">
          <input
            className="input slab"
            style={{
              fontSize: 24,
              letterSpacing: '0.3em',
              textTransform: 'uppercase',
              height: 54,
              textAlign: 'center',
            }}
            maxLength={6}
            value={f.code}
            onChange={(e) =>
              setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })
            }
            placeholder="ABC123"
          />
        </Field>
        <Field label="Screen name">
          <Input value={f.name} onChange={set('name')} placeholder="e.g. Counter menu" />
        </Field>
        <Field label="Outlet">
          <Select
            value={f.branchId}
            onChange={set('branchId')}
            options={[
              ['', 'No outlet'],
              ...(branches.data?.branches || []).map((b) => [b.id, b.name]),
            ]}
          />
        </Field>
        <Field label="Orientation" className="full">
          <Select
            value={f.orientation}
            onChange={set('orientation')}
            options={[
              ['landscape', 'Landscape (wide)'],
              ['portrait', 'Portrait (tall standee)'],
              ['custom', 'Custom LED size'],
            ]}
          />
        </Field>
      </div>
      {error && <div className="error-box mt-12">{error}</div>}
    </Modal>
  );
}
