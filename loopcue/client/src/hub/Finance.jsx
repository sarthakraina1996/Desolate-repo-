// Finance: the ledger, an invoice's payment and message history, client-submitted transfer
// references, and the reminder cadence, templates and delivery log.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BellRing,
  Check as CheckIcon,
  CheckCircle2,
  Clock3,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  IndianRupee,
  Mail,
  MessageCircle,
  RefreshCw,
  Smartphone,
  X,
} from 'lucide-react';
import { fmtDate, fmtDateTime, post, put, rupees } from '../api.js';
import {
  Button,
  Card,
  Check,
  DeliveryPill,
  Drawer,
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
  Select,
  Tabs,
  Textarea,
  useAction,
  useApi,
  useToast,
  CHANNEL_LABEL,
} from '../ui.jsx';
import { RecordPaymentModal } from './Hub.jsx';

const KIND = {
  upcoming: 'Upcoming',
  due_today: 'Due today',
  overdue: 'Overdue',
  receipt: 'Receipt',
};
const CH_ICON = { email: Mail, whatsapp: MessageCircle, inapp: Smartphone };

export function Finance() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'ledger';
  const status = params.get('status') || 'open';
  const org = params.get('org') || '';
  const open = params.get('invoice');
  const ledger = useApi(`/billing/ledger?status=${status}${org ? `&org=${org}` : ''}`, {
    poll: 20000,
    deps: [status, org],
  });
  const subs = useApi('/billing/submissions', { poll: 20000 });
  const clients = useApi('/hub/clients');
  const [pay, setPay] = useState(false);
  const set = (k, v) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    setParams(p);
  };
  const rows = ledger.data?.rows || [];
  const totals = useMemo(
    () => ({
      balance: rows.reduce((s, r) => s + r.balance_paise, 0),
      overdue: rows
        .filter((r) => r.balance_paise > 0 && r.due_date < ledger.data?.today)
        .reduce((s, r) => s + r.balance_paise, 0),
    }),
    [rows, ledger.data],
  );
  return (
    <>
      <PageHead
        kicker="Billing"
        title="Finance ledger"
        sub="Every invoice with its balance, reminders and what happened to each message. Click a row for the full history."
        actions={
          <>
            <a
              className="btn"
              href={`/api/billing/ledger.csv?status=${status}`}
              onClick={(e) => e.preventDefault() || exportCsv(rows)}
            >
              <Download size={16} /> Export
            </a>
            <Button kind="primary" icon={CreditCard} onClick={() => setPay(true)}>
              Record payment
            </Button>
          </>
        }
      />
      <Tabs
        value={tab}
        onChange={(t) => set('tab', t === 'ledger' ? '' : t)}
        tabs={[
          ['ledger', 'Ledger'],
          ['submissions', 'Client payment references', subs.data?.length || 0],
        ]}
      />
      {tab === 'ledger' && (
        <Card>
          <div className="card-head row wrap">
            <div className="seg">
              {[
                ['open', 'Unpaid'],
                ['overdue', 'Overdue'],
                ['paid', 'Paid'],
                ['all', 'All'],
              ].map(([v, l]) => (
                <button
                  key={v}
                  className={status === v ? 'on' : ''}
                  onClick={() => set('status', v === 'open' ? '' : v)}
                >
                  {l}
                </button>
              ))}
            </div>
            <Select
              value={org}
              onChange={(e) => set('org', e.target.value)}
              options={[['', 'All clients'], ...(clients.data || []).map((c) => [c.id, c.name])]}
              style={{ maxWidth: 240 }}
            />
            <div className="right small">
              {status !== 'paid' && (
                <>
                  <span className="muted">Balance </span>
                  <b className="amount">{rupees(totals.balance)}</b>
                  {totals.overdue > 0 && (
                    <>
                      <span className="muted"> · overdue </span>
                      <b className="amount" style={{ color: 'var(--red)' }}>
                        {rupees(totals.overdue)}
                      </b>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
          {ledger.error ? (
            <ErrorState error={ledger.error} onRetry={ledger.reload} />
          ) : ledger.loading && !ledger.data ? (
            <Loading />
          ) : rows.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Client · subscription</th>
                    <th>Billing period</th>
                    <th>Invoice</th>
                    <th className="r">Balance due</th>
                    <th>Due date</th>
                    <th>Last reminder</th>
                    <th>Next reminder</th>
                    <th>Delivery</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr
                      key={r.id}
                      className={`click ${open === String(r.id) ? 'sel' : ''}`}
                      onClick={() => set('invoice', r.id)}
                    >
                      <td>
                        <div style={{ fontWeight: 620 }}>{r.org}</div>
                        <div className="small muted">{r.subscription_name}</div>
                      </td>
                      <td className="nowrap">{r.billing_period_label}</td>
                      <td className="nowrap strong">{r.number}</td>
                      <td className="r">
                        <div className="amount">{rupees(r.balance_paise, r.currency)}</div>
                        {r.amount_paid_paise > 0 && r.balance_paise > 0 && (
                          <div className="tiny muted">of {rupees(r.total_paise)}</div>
                        )}
                      </td>
                      <td className="nowrap">
                        <div>{fmtDate(r.due_date)}</div>
                        <InvoiceStatus inv={r} today={ledger.data.today} />
                      </td>
                      <td className="nowrap small">
                        {r.last_reminder ? (
                          <>
                            {KIND[r.last_reminder.kind]}
                            <div className="muted tiny">{fmtDateTime(r.last_reminder.at)}</div>
                          </>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="nowrap small">
                        {r.next_reminder ? (
                          <>
                            {KIND[r.next_reminder.kind]}
                            <div className="muted tiny">{fmtDateTime(r.next_reminder.at)}</div>
                          </>
                        ) : (
                          <span className="muted">
                            {r.balance_paise > 0 ? 'Scheduling…' : 'None (paid)'}
                          </span>
                        )}
                      </td>
                      <td>
                        <DeliverySummary list={r.delivery_result} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              icon={IndianRupee}
              tone="green"
              title={status === 'overdue' ? 'Nothing overdue' : 'No invoices here'}
            />
          )}
        </Card>
      )}
      {tab === 'submissions' && (
        <Submissions data={subs} onChanged={() => (subs.reload(), ledger.reload())} />
      )}
      {open && (
        <InvoiceDrawer id={open} onClose={() => set('invoice', '')} onChanged={ledger.reload} />
      )}
      {pay && <RecordPaymentModal onClose={() => setPay(false)} onDone={ledger.reload} />}
    </>
  );
}

function exportCsv(rows) {
  const head = [
    'Client',
    'Subscription',
    'Billing period',
    'Invoice',
    'Total',
    'Balance due',
    'Due date',
    'Status',
    'Last reminder',
    'Next reminder',
  ];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((r) =>
    [
      r.org,
      r.subscription_name,
      r.billing_period_label,
      r.number,
      (r.total_paise / 100).toFixed(2),
      (r.balance_paise / 100).toFixed(2),
      r.due_date,
      r.status,
      r.last_reminder?.at || '',
      r.next_reminder?.at || '',
    ]
      .map(esc)
      .join(','),
  );
  const blob = new Blob([[head.map(esc).join(','), ...lines].join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'loopcue-ledger.csv';
  a.click();
}

function DeliverySummary({ list }) {
  if (!list?.length) return <span className="muted small">—</span>;
  const by = {};
  for (const d of list) {
    by[d.channel] = by[d.channel] || { ok: 0, bad: 0 };
    if (['sent', 'delivered', 'read'].includes(d.status)) by[d.channel].ok++;
    else if (d.status === 'failed') by[d.channel].bad++;
  }
  return (
    <div className="row gap-4">
      {Object.entries(by).map(([ch, v]) => {
        const Icon = CH_ICON[ch] || Mail;
        const tone = v.bad && !v.ok ? 'red' : v.bad ? 'amber' : 'green';
        return (
          <span
            key={ch}
            className={`pill sm ${tone}`}
            title={`${CHANNEL_LABEL[ch]}: ${v.ok} delivered, ${v.bad} failed`}
          >
            <Icon size={11} /> {v.bad ? `${v.ok}/${v.ok + v.bad}` : '✓'}
          </span>
        );
      })}
    </div>
  );
}

export function InvoiceDrawer({ id, onClose, onChanged }) {
  const { data, error, loading, reload } = useApi(`/billing/invoices/${id}`, {
    deps: [id],
    poll: 15000,
  });
  const [pay, setPay] = useState(false);
  const [busy, run] = useAction();
  const toast = useToast();
  const refresh = () => {
    reload();
    onChanged?.();
  };
  if (error)
    return (
      <Drawer title="Invoice" onClose={onClose}>
        <ErrorState error={error} />
      </Drawer>
    );
  if (loading || !data)
    return (
      <Drawer title="Invoice" onClose={onClose}>
        <Loading rows={8} />
      </Drawer>
    );
  const inv = data.invoice;
  const today = new Date().toISOString().slice(0, 10);
  const link = `${location.origin}/pay/${inv.pay_token}`;
  const history = [
    ...data.payments.map((p) => ({ t: p.received_at, type: 'payment', p })),
    ...data.messages.map((m) => ({ t: m.created_at, type: 'message', m })),
    ...data.submissions.map((s) => ({ t: s.created_at, type: 'submission', s })),
    { t: inv.created_at, type: 'issued' },
  ].sort((a, b) => (a.t < b.t ? 1 : -1));
  return (
    <Drawer
      title={inv.number}
      sub={`${data.org.name} · ${inv.subscription_name} · ${inv.billing_period_label}`}
      onClose={onClose}
      foot={
        <>
          <Button
            kind="ghost"
            icon={Copy}
            onClick={() => {
              navigator.clipboard?.writeText(link);
              toast('Payment link copied');
            }}
          >
            Copy pay link
          </Button>
          <a className="btn" href={link} target="_blank" rel="noreferrer">
            <ExternalLink size={16} /> View invoice
          </a>
          {inv.balance_paise > 0 && (
            <Button kind="primary" icon={CreditCard} onClick={() => setPay(true)}>
              Record payment
            </Button>
          )}
        </>
      }
    >
      <div className="row top">
        <div className="grow">
          <div className="small muted">Balance due</div>
          <div
            className="amount big"
            style={{
              color: inv.balance_paise > 0 && inv.due_date < today ? 'var(--red)' : 'var(--navy)',
            }}
          >
            {rupees(inv.balance_paise, inv.currency)}
          </div>
          <div className="small muted">
            of {rupees(inv.total_paise)} · due {fmtDate(inv.due_date)}
          </div>
        </div>
        <InvoiceStatus inv={inv} today={today} />
      </div>
      <table className="inv-lines mt-16">
        <tbody>
          <tr>
            <td>
              {inv.subscription_name}
              <div className="tiny muted">
                {fmtDate(inv.period_start)} – {fmtDate(inv.period_end)} ·{' '}
                {inv.pricing_basis === 'per_screen'
                  ? `${inv.screen_quantity} screens × ${rupees(inv.unit_price_paise)}`
                  : 'per account'}
              </div>
            </td>
            <td className="r">{rupees(inv.subtotal_paise)}</td>
          </tr>
          {inv.taxes.map((t) => (
            <tr key={t.name}>
              <td className="muted">
                {t.name} {t.rate}%
              </td>
              <td className="r">{rupees(t.amount_paise)}</td>
            </tr>
          ))}
          <tr className="total">
            <td>Total</td>
            <td className="r">{rupees(inv.total_paise)}</td>
          </tr>
          {inv.amount_paid_paise > 0 && (
            <tr>
              <td className="muted">Paid</td>
              <td className="r" style={{ color: 'var(--green)' }}>
                − {rupees(inv.amount_paid_paise)}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="grid g2 mt-16" style={{ gap: 10 }}>
        <div className="card pad" style={{ padding: 14 }}>
          <div className="small muted">Next reminder</div>
          <div style={{ fontWeight: 620 }}>
            {inv.next_reminder
              ? `${KIND[inv.next_reminder.kind]} · ${fmtDateTime(inv.next_reminder.at)}`
              : inv.balance_paise > 0
                ? 'Being scheduled'
                : 'None. Paid in full.'}
          </div>
        </div>
        <div className="card pad" style={{ padding: 14 }}>
          <div className="small muted">Sent to</div>
          <div style={{ fontWeight: 620 }} className="ellipsis">
            {data.contacts.map((c) => c.name).join(', ') || 'No contacts assigned'}
          </div>
        </div>
      </div>

      {data.submissions.some((s) => s.status === 'pending') && (
        <div className="mt-16">
          <Note tone="amber" icon={Clock3}>
            The client says they've paid. Check your bank statement, then confirm or reject below.
          </Note>
        </div>
      )}

      <h3 className="mt-24" style={{ fontSize: 15 }}>
        Payment and message history
      </h3>
      <div className="timeline mt-8">
        {history.map((h, i) => {
          if (h.type === 'issued')
            return (
              <div key="issued" className="tl-item">
                <span className="ic navy">
                  <FileText size={14} />
                </span>
                <div>
                  <b>Invoice issued</b>
                  <div className="tiny muted">{fmtDateTime(h.t)}</div>
                </div>
              </div>
            );
          if (h.type === 'payment')
            return (
              <div key={`p${h.p.id}`} className="tl-item">
                <span className="ic green">
                  <IndianRupee size={14} />
                </span>
                <div className="grow">
                  <b>{rupees(h.p.amount_paise)} received</b>{' '}
                  <span className="small muted">· {h.p.method.replace('_', ' ')}</span>
                  <div className="tiny muted">
                    {fmtDateTime(h.t)} ·{' '}
                    {h.p.provider
                      ? `Verified ${h.p.provider} webhook · ${h.p.provider_payment_id}`
                      : `Recorded by ${h.p.recorded_by_name || 'finance'}`}{' '}
                    {h.p.reference && `· ${h.p.reference}`}
                  </div>
                </div>
              </div>
            );
          if (h.type === 'submission')
            return (
              <div key={`s${h.s.id}`} className="tl-item">
                <span
                  className={`ic ${h.s.status === 'pending' ? 'amber' : h.s.status === 'confirmed' ? 'green' : 'red'}`}
                >
                  <Clock3 size={14} />
                </span>
                <div className="grow">
                  <b>
                    Client reported {rupees(h.s.amount_paise)} by {h.s.method.replace('_', ' ')}
                  </b>{' '}
                  <span
                    className={`pill sm ${h.s.status === 'pending' ? 'amber' : h.s.status === 'confirmed' ? 'green' : 'red'}`}
                  >
                    {h.s.status}
                  </span>
                  <div className="tiny muted">
                    {fmtDateTime(h.t)} · ref {h.s.reference} · by {h.s.submitted_by_name}
                  </div>
                  {h.s.status === 'pending' && (
                    <div className="row gap-6 mt-8">
                      <Button
                        size="sm"
                        kind="primary"
                        icon={CheckIcon}
                        loading={busy === `c${h.s.id}`}
                        onClick={() =>
                          run(
                            `c${h.s.id}`,
                            () => post(`/billing/submissions/${h.s.id}/confirm`),
                            (r) =>
                              r.settled
                                ? 'Confirmed. Invoice settled and receipt queued.'
                                : 'Confirmed as a part payment',
                          ).then(refresh)
                        }
                      >
                        Confirm funds received
                      </Button>
                      <Button
                        size="sm"
                        icon={X}
                        loading={busy === `r${h.s.id}`}
                        onClick={() =>
                          run(
                            `r${h.s.id}`,
                            () => post(`/billing/submissions/${h.s.id}/reject`),
                            'Reference rejected',
                          ).then(refresh)
                        }
                      >
                        Not received
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          const m = h.m;
          const Icon = CH_ICON[m.channel] || Mail;
          return (
            <div key={`m${m.id}-${i}`} className="tl-item">
              <span
                className={`ic ${m.status === 'failed' ? 'red' : m.kind === 'receipt' ? 'green' : 'blue'}`}
              >
                <Icon size={14} />
              </span>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row wrap gap-6">
                  <b>
                    {KIND[m.kind]} {CHANNEL_LABEL[m.channel].toLowerCase()} to{' '}
                    {m.contact || m.recipient}
                  </b>
                  <DeliveryPill status={m.status} />
                </div>
                <div className="tiny muted">
                  {fmtDateTime(m.sent_at || m.created_at)} · {m.recipient}
                  {m.balance_quoted_paise != null &&
                    m.kind !== 'receipt' &&
                    ` · quoted ${rupees(m.balance_quoted_paise)}`}
                  {m.attempts > 1 && ` · ${m.attempts} attempts`}
                </div>
                {m.status === 'failed' && (
                  <div className="row gap-6 mt-4">
                    <span className="tiny" style={{ color: 'var(--red)' }}>
                      {m.last_error}
                    </span>
                    <Button
                      size="sm"
                      kind="ghost"
                      icon={RefreshCw}
                      loading={busy === `m${m.id}`}
                      onClick={() =>
                        run(
                          `m${m.id}`,
                          () => post(`/billing/deliveries/${m.id}/retry`),
                          'Retrying now',
                        ).then(refresh)
                      }
                    >
                      Retry
                    </Button>
                  </div>
                )}
                <details>
                  <summary
                    className="tiny"
                    style={{ cursor: 'pointer', color: 'var(--blue)', marginTop: 2 }}
                  >
                    Show message
                  </summary>
                  <div className="msg-body">
                    {m.subject && <b style={{ display: 'block', marginBottom: 4 }}>{m.subject}</b>}
                    {m.body}
                  </div>
                </details>
              </div>
            </div>
          );
        })}
      </div>
      {pay && <RecordPaymentModal invoice={inv} onClose={() => setPay(false)} onDone={refresh} />}
    </Drawer>
  );
}

function Submissions({ data, onChanged }) {
  const [busy, run] = useAction();
  const [edit, setEdit] = useState(null);
  if (data.loading && !data.data) return <Loading />;
  const rows = data.data || [];
  return (
    <Card
      title="Payments clients told us about"
      sub="Bank transfers, UPI and cheques reported from the client's billing page. Confirm once the money is in your account: the invoice, reminders and receipt then update exactly as for an online payment."
    >
      {rows.length ? (
        <div className="list">
          {rows.map((s) => (
            <div key={s.id} className="list-item">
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
                <Clock3 size={16} />
              </span>
              <div className="grow">
                <div style={{ fontWeight: 620 }}>
                  {s.org} · {s.number}
                </div>
                <div className="small muted">
                  {s.subscription_name} · {s.method.replace('_', ' ')} ref <b>{s.reference}</b> ·
                  reported by {s.submitted_by_name} {fmtDateTime(s.created_at)}
                </div>
              </div>
              <div style={{ textAlign: 'right', marginRight: 8 }}>
                <div className="amount">{rupees(s.amount_paise)}</div>
                <div className="tiny muted">balance {rupees(s.balance_paise)}</div>
              </div>
              <Button
                size="sm"
                kind="primary"
                icon={CheckIcon}
                loading={busy === `c${s.id}`}
                onClick={() => setEdit(s)}
              >
                Confirm
              </Button>
              <Button
                size="sm"
                icon={X}
                loading={busy === `r${s.id}`}
                onClick={() =>
                  run(
                    `r${s.id}`,
                    () => post(`/billing/submissions/${s.id}/reject`),
                    'Marked as not received',
                  ).then(onChanged)
                }
              >
                Not received
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <Empty icon={CheckCircle2} tone="green" title="Nothing to reconcile" />
      )}
      {edit && (
        <ConfirmSubmission
          s={edit}
          onClose={() => setEdit(null)}
          onConfirm={(amount) =>
            run(
              `c${edit.id}`,
              () => post(`/billing/submissions/${edit.id}/confirm`, { amount }),
              (r) =>
                r.settled
                  ? 'Confirmed. Invoice settled and receipt queued.'
                  : 'Confirmed as a part payment',
            ).then(() => {
              setEdit(null);
              onChanged();
            })
          }
        />
      )}
    </Card>
  );
}
function ConfirmSubmission({ s, onClose, onConfirm }) {
  const [amount, setAmount] = useState((s.amount_paise / 100).toFixed(2));
  return (
    <Modal
      title="Confirm funds received"
      sub={`${s.org} · ${s.number} · ref ${s.reference}`}
      onClose={onClose}
      foot={
        <Button kind="primary" onClick={() => onConfirm(amount)}>
          Confirm and settle
        </Button>
      }
    >
      <Field
        label="Amount that arrived in the bank"
        hint="Change it if the amount received differs from what the client reported"
      >
        <MoneyInput value={amount} onChange={setAmount} />
      </Field>
    </Modal>
  );
}

// ---------- reminders ----------
export function Reminders() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'cadence';
  return (
    <>
      <PageHead
        kicker="Billing"
        title="Reminders"
        sub="When reminders go out, what they say, and whether they arrived. Every message names its subscription and quotes the balance at the moment it is sent."
      />
      <Tabs
        value={tab}
        onChange={(t) => setParams({ tab: t })}
        tabs={[
          ['cadence', 'Schedule'],
          ['templates', 'Message wording'],
          ['deliveries', 'Delivery log'],
        ]}
      />
      {tab === 'cadence' && <Cadence />}
      {tab === 'templates' && <Templates />}
      {tab === 'deliveries' && <Deliveries />}
    </>
  );
}

function Cadence() {
  const { data, reload } = useApi('/hub/settings');
  const toast = useToast();
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading />;
  const r = f || { ...data.reminders, beforeDays: data.reminders.beforeDays.join(', ') };
  const set = (k, v) => setF({ ...r, [k]: v });
  const save = async () => {
    setBusy(true);
    try {
      await put('/hub/settings/reminders', r);
      toast('Reminder schedule saved. Pending reminders were rescheduled.');
      setF(null);
      reload();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const before = String(r.beforeDays)
    .split(',')
    .map((x) => Number(x.trim()))
    .filter((x) => Number.isInteger(x) && x >= 0)
    .sort((a, b) => b - a);
  return (
    <div className="grid g-main">
      <Card
        title="Reminder schedule"
        sub="Applies to every open invoice. Sent in each client's own time zone."
      >
        <div className="card-body form-grid">
          <Field label="Issue invoices" hint="Days before the billing period starts">
            <div className="input-group">
              <input
                className="input"
                type="number"
                min={0}
                max={60}
                value={r.invoiceLeadDays}
                onChange={(e) => set('invoiceLeadDays', e.target.value)}
              />
              <span className="addon">days before</span>
            </div>
          </Field>
          <Field label="Send at" hint="Local time for the client">
            <Input
              type="time"
              value={r.sendTime}
              onChange={(e) => set('sendTime', e.target.value)}
            />
          </Field>
          <Field
            label="Before the due date"
            hint="Days before due, comma separated. 0 means on the due date."
          >
            <Input
              value={r.beforeDays}
              onChange={(e) => set('beforeDays', e.target.value)}
              placeholder="7, 0"
            />
          </Field>
          <Field label="After the due date" hint="Keeps going until the balance is zero">
            <div className="input-group">
              <span className="addon">every</span>
              <input
                className="input"
                type="number"
                min={1}
                max={30}
                value={r.overdueEveryDays}
                onChange={(e) => set('overdueEveryDays', e.target.value)}
              />
              <span className="addon">{Number(r.overdueEveryDays) === 1 ? 'day' : 'days'}</span>
            </div>
          </Field>
          <Field
            label="Channels"
            className="full"
            hint="WhatsApp goes only to contacts who agreed to it"
          >
            <div className="row wrap gap-16">
              {['email', 'whatsapp', 'inapp'].map((c) => (
                <Check
                  key={c}
                  checked={r.channels.includes(c)}
                  onChange={(v) =>
                    set('channels', v ? [...r.channels, c] : r.channels.filter((x) => x !== c))
                  }
                >
                  {CHANNEL_LABEL[c]}
                </Check>
              ))}
            </div>
          </Field>
        </div>
        <div className="card-foot">
          <span className="small muted">Changes are recorded in History.</span>
          <span className="spacer" />
          <Button disabled={!f} onClick={() => setF(null)}>
            Undo
          </Button>
          <Button kind="primary" loading={busy} disabled={!f} onClick={save}>
            Save schedule
          </Button>
        </div>
      </Card>
      <Card title="What a client receives" sub="For an invoice due on the 1st">
        <div className="card-body timeline">
          <div className="tl-item">
            <span className="ic navy">
              <FileText size={14} />
            </span>
            <div>
              <b>Invoice issued</b>
              <div className="small muted">{r.invoiceLeadDays} days before the period starts</div>
            </div>
          </div>
          {before.map((d) => (
            <div key={d} className="tl-item">
              <span className="ic blue">
                <BellRing size={14} />
              </span>
              <div>
                <b>{d === 0 ? 'Due today' : `${d} ${d === 1 ? 'day' : 'days'} before`}</b>
                <div className="small muted">at {r.sendTime}</div>
              </div>
            </div>
          ))}
          <div className="tl-item">
            <span className="ic red">
              <AlertTriangle size={14} />
            </span>
            <div>
              <b>
                Overdue, every{' '}
                {Number(r.overdueEveryDays) === 1 ? 'day' : `${r.overdueEveryDays} days`}
              </b>
              <div className="small muted">
                From the day after the due date, until the balance is zero. A part payment lowers
                the amount quoted.
              </div>
            </div>
          </div>
          <div className="tl-item">
            <span className="ic green">
              <CheckCircle2 size={14} />
            </span>
            <div>
              <b>Receipt, once</b>
              <div className="small muted">
                When a verified payment brings the balance to zero. Pending reminders are cancelled.
              </div>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

function Templates() {
  const { data, reload } = useApi('/billing/templates');
  const [sel, setSel] = useState(null);
  const [lang, setLang] = useState('en');
  if (!data) return <Loading />;
  const list = data.templates.filter((t) => t.language === lang);
  const kinds = ['upcoming', 'due_today', 'overdue', 'receipt'];
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <span className="muted">
          Placeholders such as {'{{balance_due}}'} are filled in at the moment each message is sent.
        </span>
        <span className="spacer" />
        <div className="seg">
          <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>
            English
          </button>
          <button className={lang === 'hi' ? 'on' : ''} onClick={() => setLang('hi')}>
            हिन्दी
          </button>
        </div>
      </div>
      <div className="grid g2">
        {kinds.map((k) => (
          <Card
            key={k}
            title={KIND[k]}
            sub={
              {
                upcoming: 'Before the due date',
                due_today: 'On the due date',
                overdue: 'Every overdue reminder',
                receipt: 'Once, when settled',
              }[k]
            }
          >
            <div className="list">
              {list
                .filter((t) => t.kind === k)
                .map((t) => {
                  const Icon = CH_ICON[t.channel] || Mail;
                  return (
                    <button key={t.id} className="list-item" onClick={() => setSel(t)}>
                      <Icon size={16} color="var(--ink-3)" />
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600 }}>{CHANNEL_LABEL[t.channel]}</div>
                        <div className="small muted ellipsis">{t.body}</div>
                      </div>
                      {t.updated_by_name && <span className="tiny muted">edited</span>}
                    </button>
                  );
                })}
            </div>
          </Card>
        ))}
      </div>
      {sel && (
        <TemplateModal t={sel} vars={data.vars} onClose={() => setSel(null)} onDone={reload} />
      )}
    </>
  );
}
function TemplateModal({ t, vars, onClose, onDone }) {
  const [subject, setSubject] = useState(t.subject || '');
  const [body, setBody] = useState(t.body);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const toast = useToast();
  const show = async () =>
    setPreview(await post('/billing/templates/preview', { subject, body, kind: t.kind }));
  const save = async () => {
    setError('');
    try {
      await put(`/billing/templates/${t.id}`, { subject, body });
      toast('Wording saved');
      onDone();
      onClose();
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <Modal
      wide
      title={`${KIND[t.kind]} · ${CHANNEL_LABEL[t.channel]} · ${t.language === 'hi' ? 'Hindi' : 'English'}`}
      sub={
        t.channel === 'whatsapp'
          ? 'WhatsApp uses an approved template in production; this text is used in the sandbox and for the in-app copy.'
          : undefined
      }
      onClose={onClose}
      foot={
        <>
          <Button onClick={show}>Preview with a real invoice</Button>
          <Button kind="primary" onClick={save}>
            Save wording
          </Button>
        </>
      }
    >
      <div className="col gap-16">
        {t.channel === 'email' && (
          <Field label="Subject">
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
          </Field>
        )}
        <Field label="Message">
          <Textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <div className="row wrap gap-6">
          {vars.map((v) => (
            <button
              key={v}
              type="button"
              className="chip"
              onClick={() => setBody(body + ` {{${v}}}`)}
            >
              {`{{${v}}}`}
            </button>
          ))}
        </div>
        {preview && (
          <div className="msg-body">
            {preview.subject && (
              <b style={{ display: 'block', marginBottom: 6 }}>{preview.subject}</b>
            )}
            {preview.body}
          </div>
        )}
        {error && <div className="error-box">{error}</div>}
      </div>
    </Modal>
  );
}

function Deliveries() {
  const [status, setStatus] = useState('all');
  const { data, reload } = useApi(`/billing/deliveries?status=${status}`, {
    deps: [status],
    poll: 20000,
  });
  const [busy, run] = useAction();
  return (
    <Card
      title="Delivery log"
      sub="Every reminder and receipt, per contact and channel"
      right={
        <div className="seg">
          {[
            ['all', 'All'],
            ['failed', 'Failed'],
            ['queued', 'Queued'],
          ].map(([v, l]) => (
            <button key={v} className={status === v ? 'on' : ''} onClick={() => setStatus(v)}>
              {l}
            </button>
          ))}
        </div>
      }
    >
      {!data ? (
        <Loading />
      ) : data.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Client · invoice</th>
                <th>Type</th>
                <th>To</th>
                <th className="r">Quoted</th>
                <th>Result</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.id}>
                  <td className="nowrap small">{fmtDateTime(d.sent_at || d.created_at)}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{d.org}</div>
                    <div className="small muted">
                      {d.number} · {d.subscription_name}
                    </div>
                  </td>
                  <td className="nowrap">
                    {KIND[d.kind]} · {CHANNEL_LABEL[d.channel]}
                  </td>
                  <td>
                    <div>{d.contact}</div>
                    <div className="small muted">{d.recipient}</div>
                  </td>
                  <td className="r amount">
                    {d.balance_quoted_paise != null && d.kind !== 'receipt'
                      ? rupees(d.balance_quoted_paise)
                      : '—'}
                  </td>
                  <td>
                    <DeliveryPill status={d.status} />
                    {d.status === 'failed' && (
                      <div className="tiny" style={{ color: 'var(--red)', maxWidth: 220 }}>
                        {d.last_error}
                      </div>
                    )}
                  </td>
                  <td className="r">
                    {d.status === 'failed' && (
                      <Button
                        size="sm"
                        icon={RefreshCw}
                        loading={busy === d.id}
                        onClick={() =>
                          run(
                            d.id,
                            () => post(`/billing/deliveries/${d.id}/retry`),
                            'Retrying now',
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
      ) : (
        <Empty icon={Mail} title="No messages" />
      )}
    </Card>
  );
}
