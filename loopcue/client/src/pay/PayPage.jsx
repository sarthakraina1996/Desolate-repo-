// Public invoice page, reached through the private link in every reminder. The invoice is marked
// paid only after the payment provider's verified callback, so this page waits for that.
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  Landmark,
  Loader2,
  Printer,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { fmtDate, fmtDateTime, get, post, rupees } from '../api.js';
import {
  Button,
  ErrorState,
  Field,
  HexArt,
  Input,
  Loading,
  Modal,
  MoneyInput,
  Note,
  Select,
  Wordmark,
  useToast,
} from '../ui.jsx';

const BASIS = { per_screen: 'per screen', per_account: 'per account' };
const METHOD = {
  bank_transfer: 'Bank transfer',
  upi: 'UPI',
  cheque: 'Cheque',
  card: 'Card',
  online: 'Online payment',
  cash: 'Cash',
};

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error("Couldn't load the payment window. Check your connection."));
    document.head.appendChild(s);
  });
}

export default function PayPage() {
  const { token } = useParams();
  const toast = useToast();
  const [inv, setInv] = useState(null);
  const [error, setError] = useState(null);
  const [stage, setStage] = useState('idle'); // idle | checkout | confirming | paid
  const [order, setOrder] = useState(null);
  const [showRef, setShowRef] = useState(false);
  const startBalance = useRef(null);
  const load = () =>
    get(`/public/invoice/${token}`)
      .then((d) => {
        setInv(d);
        return d;
      })
      .catch(setError);
  useEffect(() => {
    load();
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  // After the provider says "done", wait for its signed callback to settle the invoice.
  useEffect(() => {
    if (stage !== 'confirming') return;
    let n = 0;
    const t = setInterval(async () => {
      const d = await load();
      n++;
      if (d && (d.balancePaise < startBalance.current || d.status === 'paid')) {
        clearInterval(t);
        setStage('paid');
      } else if (n > 40) {
        clearInterval(t);
        setStage('idle');
        toast(
          "We haven't had confirmation from the payment provider yet. If money left your account, it will show here shortly; you don't need to pay again.",
          'error',
        );
      }
    }, 1500);
    return () => clearInterval(t);
  }, [stage]); // eslint-disable-line react-hooks/exhaustive-deps

  const pay = async () => {
    try {
      startBalance.current = inv.balancePaise;
      const o = await post(`/public/invoice/${token}/checkout`);
      if (o.provider === 'razorpay') {
        await loadRazorpay();
        const rz = new window.Razorpay({
          key: o.keyId,
          order_id: o.orderId,
          amount: o.amountPaise,
          currency: o.currency,
          name: inv.seller?.name || 'BrainADZ Live',
          description: `Invoice ${inv.number}`,
          handler: () => setStage('confirming'),
          theme: { color: '#233E85' },
        });
        rz.open();
      } else {
        setOrder(o);
        setStage('checkout');
      }
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  if (error)
    return (
      <div className="pay-page">
        <div className="pay-card">
          <ErrorState error={error} />
        </div>
      </div>
    );
  if (!inv)
    return (
      <div className="pay-page">
        <div className="pay-card">
          <Loading rows={8} />
        </div>
      </div>
    );
  const open = inv.balancePaise > 0 && inv.status !== 'void';
  const today = new Date().toISOString().slice(0, 10);
  const overdue = open && inv.dueDate < today;

  return (
    <div className="pay-page">
      <HexArt
        className="no-print"
        style={{
          position: 'absolute',
          right: -140,
          top: 60,
          width: 420,
          opacity: 0.35,
          pointerEvents: 'none',
        }}
      />
      <div className="pay-card col gap-16">
        <div className="row no-print">
          <Wordmark size={22} />
          <span className="spacer" />
          <Button size="sm" kind="ghost" icon={Printer} onClick={() => window.print()}>
            Print or save PDF
          </Button>
        </div>

        {stage === 'paid' || (!open && inv.status === 'paid') ? (
          <div className="card pad" style={{ textAlign: 'center', borderColor: 'var(--green)' }}>
            <CheckCircle2 size={44} color="var(--green)" />
            <h2 className="slab mt-8" style={{ fontSize: 26 }}>
              {stage === 'paid' ? 'Payment received. Thank you!' : 'This invoice is paid'}
            </h2>
            <p className="ink2 mt-4">
              {stage === 'paid'
                ? 'Confirmed by the payment provider. A receipt is on its way by email.'
                : `Paid on ${fmtDate(inv.paidAt)}.`}
            </p>
          </div>
        ) : (
          <div className="card pad" style={{ borderColor: overdue ? 'var(--red)' : undefined }}>
            <div className="row wrap gap-16" style={{ alignItems: 'center' }}>
              <div className="grow">
                <div className="small muted">
                  {overdue
                    ? `Overdue since ${fmtDate(inv.dueDate)}`
                    : `Due ${fmtDate(inv.dueDate)}`}
                </div>
                <div
                  className="amount"
                  style={{ fontSize: 38, color: overdue ? 'var(--red)' : 'var(--navy)' }}
                >
                  {rupees(inv.balancePaise, inv.currency)}
                </div>
                <div className="small muted">
                  Invoice {inv.number} · {inv.client?.name}
                </div>
              </div>
              {open && stage !== 'confirming' && (
                <div className="col gap-8 no-print" style={{ minWidth: 220 }}>
                  <Button
                    kind="primary"
                    size="lg"
                    icon={CreditCard}
                    onClick={pay}
                    style={{ justifyContent: 'center' }}
                  >
                    Pay {rupees(inv.balancePaise, inv.currency)}
                  </Button>
                  <Button
                    icon={Landmark}
                    onClick={() => setShowRef(!showRef)}
                    style={{ justifyContent: 'center' }}
                  >
                    I paid by bank transfer or UPI
                  </Button>
                </div>
              )}
              {stage === 'confirming' && (
                <div className="row gap-8" style={{ color: 'var(--blue)' }}>
                  <Loader2 className="spin" /> <b>Confirming with the payment provider…</b>
                </div>
              )}
            </div>
            {inv.pendingReferences.length > 0 && (
              <div className="mt-12">
                <Note>
                  We have your reference{' '}
                  {inv.pendingReferences
                    .map((r) => `${r.reference} (${rupees(r.amount_paise)})`)
                    .join(', ')}
                  . Finance will confirm it once the money arrives.
                </Note>
              </div>
            )}
            <div className="tiny muted mt-12 row gap-4 no-print">
              <ShieldCheck size={13} /> Payments are processed by{' '}
              {inv.provider === 'razorpay' ? 'Razorpay' : 'the sandbox test provider'}. The invoice
              updates only when they confirm the payment.
            </div>
          </div>
        )}

        {showRef && open && (
          <ReferenceForm token={token} inv={inv} onDone={() => (setShowRef(false), load())} />
        )}

        <div className="card pad">
          <div className="row wrap" style={{ alignItems: 'flex-start' }}>
            <div className="grow">
              <div className="kicker">Tax invoice</div>
              <h2 className="slab" style={{ fontSize: 22 }}>
                {inv.number}
              </h2>
              <div className="small muted">
                Issued {fmtDate(inv.issueDate)} · due {fmtDate(inv.dueDate)}
              </div>
            </div>
            <div className="small" style={{ textAlign: 'right' }}>
              <b>{inv.seller?.name}</b>
              <div className="muted">{inv.seller?.address}</div>
              {inv.seller?.gstin && <div className="muted">GSTIN {inv.seller.gstin}</div>}
            </div>
          </div>
          <div className="mt-16 small">
            <div className="muted">Billed to</div>
            <b>{inv.client?.legal_name || inv.client?.name}</b>
            {inv.client?.gstin && <div className="muted">GSTIN {inv.client.gstin}</div>}
          </div>
          <table className="inv-lines mt-16">
            <tbody>
              <tr>
                <td>
                  <b>{inv.subscription}</b>
                  <div className="small muted">
                    {inv.billingPeriod} ·{' '}
                    {inv.quantity > 1 || inv.pricingBasis === 'per_screen'
                      ? `${inv.quantity} × ${rupees(inv.unitPricePaise)} ${BASIS[inv.pricingBasis]}`
                      : BASIS[inv.pricingBasis]}
                  </div>
                </td>
                <td className="r">{rupees(inv.subtotalPaise, inv.currency)}</td>
              </tr>
              {inv.taxes.map((t) => (
                <tr key={t.name}>
                  <td className="small">
                    {t.name} @ {t.rate}%
                  </td>
                  <td className="r small">{rupees(t.amount_paise, inv.currency)}</td>
                </tr>
              ))}
              <tr className="total">
                <td>Total</td>
                <td className="r">{rupees(inv.totalPaise, inv.currency)}</td>
              </tr>
              {inv.paidPaise > 0 && (
                <>
                  <tr>
                    <td className="small">Paid</td>
                    <td className="r small">− {rupees(inv.paidPaise, inv.currency)}</td>
                  </tr>
                  <tr className="total">
                    <td>Balance due</td>
                    <td className="r">{rupees(inv.balancePaise, inv.currency)}</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
          {inv.payments.length > 0 && (
            <div className="mt-16">
              <div className="small muted" style={{ fontWeight: 650 }}>
                Payments received
              </div>
              {inv.payments.map((p, i) => (
                <div key={i} className="row small mt-4">
                  <CheckCircle2 size={14} color="var(--green)" />
                  <span className="grow">
                    {METHOD[p.method] || p.method} · {fmtDateTime(p.received_at)}
                  </span>
                  <b>{rupees(p.amount_paise)}</b>
                </div>
              ))}
            </div>
          )}
        </div>

        {open && (
          <div className="card pad">
            <h3>Pay by bank transfer or UPI</h3>
            <div className="grid g2 mt-12" style={{ gap: 12 }}>
              <CopyRow icon={Landmark} label="Bank account" value={inv.seller?.bank} />
              <CopyRow icon={Smartphone} label="UPI ID" value={inv.seller?.upi} />
            </div>
            <div className="small muted mt-12">
              Use {inv.number} as the payment note, then tell us the reference so finance can match
              it.
            </div>
          </div>
        )}
        <div className="tiny muted" style={{ textAlign: 'center' }}>
          BrainADZ Live · From Vision to Visibility
        </div>
      </div>

      {stage === 'checkout' && order && (
        <SandboxCheckout
          token={token}
          order={order}
          inv={inv}
          onCancel={() => setStage('idle')}
          onPaid={() => setStage('confirming')}
        />
      )}
    </div>
  );
}

function CopyRow({ icon: Icon, label, value }) {
  const toast = useToast();
  if (!value) return null;
  return (
    <div className="row" style={{ padding: 12, border: '1px solid var(--line)', borderRadius: 12 }}>
      <Icon size={18} color="var(--blue)" />
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="tiny muted">{label}</div>
        <div className="small" style={{ fontWeight: 650, wordBreak: 'break-word' }}>
          {value}
        </div>
      </div>
      <button
        className="btn icon ghost no-print"
        onClick={() => navigator.clipboard.writeText(value).then(() => toast('Copied'))}
        aria-label={`Copy ${label}`}
      >
        <Copy size={15} />
      </button>
    </div>
  );
}

// Plays the payment provider in sandbox mode. Paying here only returns a payment id; the
// invoice changes when the provider's signed webhook arrives, as it would in production.
function SandboxCheckout({ token, order, inv, onCancel, onPaid }) {
  const toast = useToast();
  const [amount, setAmount] = useState((order.amountPaise / 100).toFixed(2));
  const [method, setMethod] = useState('upi');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await post(`/public/invoice/${token}/sandbox-pay`, {
        orderId: order.orderId,
        amount: Number(amount.replace(/,/g, '')),
      });
      onPaid();
    } catch (e) {
      toast(e.message, 'error');
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Sandbox checkout"
      sub="Test payment provider · no real money moves"
      onClose={onCancel}
      foot={
        <>
          <Button onClick={onCancel}>Cancel</Button>
          <Button kind="primary" loading={busy} onClick={go}>
            Pay {rupees(Math.round(Number(amount.replace(/,/g, '')) * 100) || 0)}
          </Button>
        </>
      }
    >
      <div className="col gap-12">
        <div
          className="row"
          style={{ padding: 12, borderRadius: 12, background: 'var(--bg-soft)' }}
        >
          <div className="grow">
            <div className="tiny muted">Paying BrainADZ Live</div>
            <b>Invoice {inv.number}</b>
          </div>
          <span className="tiny muted">Order {order.orderId.slice(-8)}</span>
        </div>
        <Field label="Amount" hint="Change it to test a part payment">
          <MoneyInput value={amount} onChange={setAmount} />
        </Field>
        <div className="seg">
          {[
            ['upi', 'UPI'],
            ['card', 'Card'],
            ['netbanking', 'Net banking'],
          ].map(([v, l]) => (
            <button
              key={v}
              className={method === v ? 'on' : ''}
              onClick={() => setMethod(v)}
              style={{ flex: 1 }}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function ReferenceForm({ token, inv, onDone }) {
  const toast = useToast();
  const [f, setF] = useState({
    amount: (inv.balancePaise / 100).toFixed(2),
    method: 'upi',
    reference: '',
    payer_name: '',
  });
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const r = await post(`/public/invoice/${token}/reference`, f);
      toast(r.message);
      onDone();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card pad no-print">
      <h3>Tell us about your transfer</h3>
      <p className="small muted mt-4">
        The invoice stays open until finance sees the money arrive. You'll get a receipt by email
        then.
      </p>
      <div className="form-grid mt-12">
        <Field label="Amount paid">
          <MoneyInput value={f.amount} onChange={(v) => setF({ ...f, amount: v })} />
        </Field>
        <Field label="Paid by">
          <Select
            value={f.method}
            onChange={(e) => setF({ ...f, method: e.target.value })}
            options={[
              ['upi', 'UPI'],
              ['bank_transfer', 'Bank transfer'],
              ['cheque', 'Cheque'],
            ]}
          />
        </Field>
        <Field label="Reference (UTR / transaction ID)">
          <Input
            value={f.reference}
            onChange={(e) => setF({ ...f, reference: e.target.value })}
            placeholder="e.g. 412398765432"
          />
        </Field>
        <Field label="Your name">
          <Input
            value={f.payer_name}
            onChange={(e) => setF({ ...f, payer_name: e.target.value })}
          />
        </Field>
      </div>
      <Button
        kind="primary"
        className="mt-12"
        loading={busy}
        disabled={!f.reference.trim()}
        onClick={go}
      >
        Send reference
      </Button>
    </div>
  );
}
