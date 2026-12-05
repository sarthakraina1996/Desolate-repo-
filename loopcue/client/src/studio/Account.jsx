// Client-side account pages: invoices and payments (with in-app reminders), and proof of play.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  CalendarDays,
  CreditCard,
  Download,
  FileText,
  Inbox,
  Landmark,
  MailOpen,
  Receipt,
} from 'lucide-react';
import { fileUrl, fmtDate, fmtDateTime, plural, post, rupees } from '../api.js';
import {
  Button,
  Card,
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
  canDo,
  useApi,
  useAuth,
  useToast,
} from '../ui.jsx';

export function Billing() {
  const { me } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'invoices';
  const { data, error, reload } = useApi('/my/billing');
  const inbox = useApi('/my/inbox');
  const [refFor, setRefFor] = useState(null);
  const [paying, setPaying] = useState(null);
  const toast = useToast();
  const canPay = canDo(me, 'billing.own');
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading rows={6} />;
  const open = data.invoices.filter((i) => i.balance_paise > 0 && i.status !== 'void');
  const due = open.reduce((s, i) => s + i.balance_paise, 0);
  const overdue = open.filter((i) => i.due_date < data.today);
  const nextDue = [...open].sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
  const unread = (inbox.data || []).filter((m) => !m.read_at).length;

  const payNow = async (inv) => {
    setPaying(inv.id);
    try {
      const r = await post(`/my/invoices/${inv.id}/checkout`);
      window.location.href = r.payUrl;
    } catch (e) {
      toast(e.message, 'error');
      setPaying(null);
    }
  };

  return (
    <>
      <PageHead
        kicker="Account"
        title="Invoices & payments"
        sub="What you owe BrainADZ Live, what you have paid, and every reminder we have sent."
      />
      <div className="grid g3" style={{ marginBottom: 16 }}>
        <div className={`card pad qcard ${due ? (overdue.length ? 'red' : 'amber') : 'green'}`}>
          <div className="small muted">Balance due</div>
          <div className="amount big">{rupees(due)}</div>
          <div className="small">
            {due
              ? overdue.length
                ? `${plural(overdue.length, 'invoice')} overdue`
                : `Next due ${fmtDate(nextDue.due_date)}`
              : 'All paid. Thank you!'}
          </div>
          {nextDue && canPay && (
            <Button
              kind="primary"
              className="mt-12"
              icon={CreditCard}
              loading={paying === nextDue.id}
              onClick={() => payNow(nextDue)}
            >
              Pay {rupees(nextDue.balance_paise)} now
            </Button>
          )}
        </div>
        <div className="card pad">
          <div className="small muted">Subscriptions</div>
          {data.subscriptions.map((s) => (
            <div key={s.id} className="row mt-8" style={{ alignItems: 'flex-start' }}>
              <Receipt size={16} color="var(--blue)" style={{ marginTop: 3 }} />
              <div className="grow">
                <b>{s.name}</b>
                <div className="small muted">
                  {rupees(s.unit_price_paise)}{' '}
                  {s.pricing_basis === 'per_screen'
                    ? `per screen × ${s.screen_quantity}`
                    : 'per account'}{' '}
                  · {s.billing_period === 'annual' ? 'yearly' : 'monthly'}
                </div>
                <div className="tiny muted">Next period starts {fmtDate(s.next_period_start)}</div>
              </div>
            </div>
          ))}
        </div>
        <div className="card pad">
          <div className="small muted">Paying by bank transfer or UPI?</div>
          <p className="small ink2 mt-4">
            Pay to the account on the invoice, then send us the reference. Finance matches it and
            confirms by email.
          </p>
          <div className="small mt-8">
            <Landmark size={14} style={{ verticalAlign: -2 }} /> Bank or UPI details are on each
            invoice
          </div>
        </div>
      </div>
      <Tabs
        value={tab}
        onChange={(t) => setParams(t === 'invoices' ? {} : { tab: t })}
        tabs={[
          ['invoices', 'Invoices', data.invoices.length],
          ['inbox', 'Reminders & receipts', unread || undefined],
        ]}
      />
      {tab === 'invoices' && (
        <Card>
          {data.invoices.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Subscription & period</th>
                    <th className="r">Total</th>
                    <th className="r">Balance</th>
                    <th>Due</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.invoices.map((i) => (
                    <tr key={i.id}>
                      <td className="nowrap">
                        <b>{i.number}</b>
                        <div className="tiny muted">issued {fmtDate(i.issue_date)}</div>
                      </td>
                      <td>
                        {i.subscription_name}
                        <div className="small muted">{i.billing_period_label}</div>
                      </td>
                      <td className="r amount">{rupees(i.total_paise, i.currency)}</td>
                      <td className="r amount">
                        {i.balance_paise ? rupees(i.balance_paise, i.currency) : '—'}
                      </td>
                      <td className="nowrap">{fmtDate(i.due_date)}</td>
                      <td>
                        <InvoiceStatus inv={i} today={data.today} />
                      </td>
                      <td className="r nowrap">
                        <a
                          className="btn sm ghost"
                          href={`/pay/${i.pay_token}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <FileText size={14} /> View
                        </a>
                        {i.balance_paise > 0 && canPay && (
                          <>
                            <Button size="sm" onClick={() => setRefFor(i)}>
                              I paid by transfer
                            </Button>
                            <Button
                              size="sm"
                              kind="primary"
                              loading={paying === i.id}
                              onClick={() => payNow(i)}
                            >
                              Pay now
                            </Button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty icon={Receipt} title="No invoices yet" />
          )}
        </Card>
      )}
      {tab === 'inbox' && <InboxList list={inbox.data} reload={inbox.reload} />}
      {refFor && (
        <ReferenceModal
          inv={refFor}
          onClose={() => setRefFor(null)}
          onDone={() => {
            setRefFor(null);
            reload();
          }}
        />
      )}
    </>
  );
}

function InboxList({ list, reload }) {
  const [openId, setOpenId] = useState(null);
  if (!list) return <Loading />;
  if (!list.length)
    return (
      <Card>
        <Empty icon={Inbox} title="No messages">
          Reminders and receipts also appear here, besides email and WhatsApp.
        </Empty>
      </Card>
    );
  return (
    <Card>
      <div className="list">
        {list.map((m) => (
          <div key={m.id}>
            <button
              className="list-item"
              style={{ width: '100%' }}
              onClick={() => {
                setOpenId(openId === m.id ? null : m.id);
                if (!m.read_at) post(`/my/inbox/${m.id}/read`).then(reload);
              }}
            >
              {m.read_at ? (
                <MailOpen size={16} color="var(--muted)" />
              ) : (
                <Bell size={16} color="var(--red)" />
              )}
              <span
                className="grow"
                style={{ fontWeight: m.read_at ? 500 : 700, textAlign: 'left' }}
              >
                {m.subject}
              </span>
              <span className="small muted nowrap">{fmtDateTime(m.created_at)}</span>
            </button>
            {openId === m.id && (
              <div className="msg-body" style={{ margin: '0 16px 14px' }}>
                {m.body}
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

export function ReferenceModal({ inv, onClose, onDone, submit }) {
  const toast = useToast();
  const [f, setF] = useState({
    amount: (inv.balance_paise / 100).toFixed(2),
    method: 'upi',
    reference: '',
  });
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await (submit ? submit(f) : post(`/my/invoices/${inv.id}/reference`, f));
      toast('Thanks. Finance will match this and confirm by email.');
      onDone();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="I paid by bank transfer or UPI"
      sub={`${inv.number} · balance ${rupees(inv.balance_paise)}`}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            kind="primary"
            loading={busy}
            disabled={!f.reference.trim() || !f.amount}
            onClick={go}
          >
            Send reference
          </Button>
        </>
      }
    >
      <div className="col gap-12">
        <Note>
          The invoice stays open until finance confirms the money has arrived. You'll get a receipt
          then.
        </Note>
        <div className="form-grid">
          <Field label="Amount paid">
            <MoneyInput value={f.amount} onChange={(v) => setF({ ...f, amount: v })} />
          </Field>
          <Field label="Paid by">
            <Select
              value={f.method}
              onChange={(e) => setF({ ...f, method: e.target.value })}
              options={[
                ['upi', 'UPI'],
                ['bank_transfer', 'Bank transfer (NEFT / RTGS / IMPS)'],
                ['cheque', 'Cheque'],
              ]}
            />
          </Field>
        </div>
        <Field
          label={
            f.method === 'upi'
              ? 'UPI transaction ID (UTR)'
              : f.method === 'cheque'
                ? 'Cheque number and bank'
                : 'Bank reference (UTR)'
          }
        >
          <Input
            value={f.reference}
            onChange={(e) => setF({ ...f, reference: e.target.value })}
            placeholder={f.method === 'cheque' ? '004512 · HDFC' : 'e.g. 412398765432'}
            autoFocus
          />
        </Field>
      </div>
    </Modal>
  );
}

export function ProofOfPlay() {
  const today = new Date();
  const iso = (d) => d.toISOString().slice(0, 10);
  const [from, setFrom] = useState(iso(new Date(today.getTime() - 6 * 86400000)));
  const [to, setTo] = useState(iso(today));
  const [screenId, setScreenId] = useState('');
  const screens = useApi('/studio/screens');
  const q = `from=${from}&to=${to}${screenId ? `&screenId=${screenId}` : ''}`;
  const { data, error, reload } = useApi(`/studio/pop?${q}`, { deps: [q] });
  const totals = useMemo(() => {
    const rows = data?.rows || [];
    return {
      plays: rows.reduce((s, r) => s + r.plays, 0),
      hours: rows.reduce((s, r) => s + r.ms, 0) / 3600000,
      creatives: new Set(rows.map((r) => r.creative)).size,
    };
  }, [data]);
  return (
    <>
      <PageHead
        kicker="Reports"
        title="Proof of play"
        sub="What each screen actually played, as reported by the player itself, not what was scheduled."
        actions={
          <a className="btn" href={fileUrl(`/api/studio/pop.csv?${q}`)}>
            <Download size={16} /> Download CSV
          </a>
        }
      />
      <Card pad style={{ marginBottom: 16 }}>
        <div className="row wrap gap-12" style={{ alignItems: 'flex-end' }}>
          <Field label="From">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="To">
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Field label="Screen">
            <Select
              value={screenId}
              onChange={(e) => setScreenId(e.target.value)}
              options={[
                ['', 'All screens'],
                ...(screens.data || []).map((s) => [String(s.id), s.name]),
              ]}
            />
          </Field>
          <span className="spacer" />
          <div className="row gap-20">
            <div>
              <div className="small muted">Plays</div>
              <div className="amount big">{totals.plays.toLocaleString('en-IN')}</div>
            </div>
            <div>
              <div className="small muted">Hours on screen</div>
              <div className="amount big">{totals.hours.toFixed(1)}</div>
            </div>
            <div>
              <div className="small muted">Creatives</div>
              <div className="amount big">{totals.creatives}</div>
            </div>
          </div>
        </div>
      </Card>
      {error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : (
        <Card
          title="Daily plays"
          sub={data?.source}
          right={<span className="pill sm reported">Player-reported playback</span>}
        >
          {!data ? (
            <Loading />
          ) : data.rows.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Screen</th>
                    <th>Creative</th>
                    <th className="r">Plays</th>
                    <th className="r">Time on screen</th>
                    <th>First – last</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r, i) => (
                    <tr key={i}>
                      <td className="nowrap">
                        <CalendarDays size={13} style={{ verticalAlign: -2 }} /> {fmtDate(r.day)}
                      </td>
                      <td>{r.screen}</td>
                      <td style={{ fontWeight: 580 }}>{r.creative}</td>
                      <td className="r amount">{r.plays.toLocaleString('en-IN')}</td>
                      <td className="r">{Math.round(r.ms / 60000).toLocaleString('en-IN')} min</td>
                      <td className="small muted nowrap">
                        {new Date(r.first).toLocaleTimeString('en-IN', {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}{' '}
                        –{' '}
                        {new Date(r.last).toLocaleTimeString('en-IN', {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty icon={BarChart3} title="No plays in this range">
              Players send playback reports when they are online. Offline screens send them when
              they reconnect.
            </Empty>
          )}
        </Card>
      )}
    </>
  );
}
