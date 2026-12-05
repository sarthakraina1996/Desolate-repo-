// Online payments. Settlement happens only on a verified callback from the provider (signed
// webhook), never on a click or a return to a success page. Callbacks are deduplicated by the
// provider's event id and again by payment id, so replays are harmless.
import crypto from 'node:crypto';
import { fail, nowIso } from '../core.js';
import { applyPayment } from './billing.js';
import { providerConfig } from './messaging.js';

// Secret the sandbox provider signs its test webhooks with.
export const SANDBOX_SECRET =
  process.env.SANDBOX_WEBHOOK_SECRET || 'loopcue-sandbox-webhook-secret';

export const hmac = (secret, body) =>
  crypto.createHmac('sha256', secret).update(body).digest('hex');
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Starts a checkout for the invoice's current balance.
export async function createOrder(db, inv) {
  if (inv.balance_paise <= 0) fail(400, 'Nothing is due on this invoice');
  const cfg = providerConfig().payments;
  if (cfg.provider === 'razorpay') {
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: inv.balance_paise,
        currency: inv.currency,
        receipt: inv.number,
        notes: { invoice_id: String(inv.id) },
      }),
    });
    const j = await res.json();
    if (!res.ok) fail(502, `Payment provider error: ${j.error?.description || res.status}`);
    db.insert('payment_orders', {
      invoice_id: inv.id,
      provider: 'razorpay',
      provider_order_id: j.id,
      amount_paise: inv.balance_paise,
      created_at: nowIso(db),
    });
    return {
      provider: 'razorpay',
      orderId: j.id,
      keyId: process.env.RAZORPAY_KEY_ID,
      amountPaise: inv.balance_paise,
      currency: inv.currency,
    };
  }
  const orderId = `order_sbx_${crypto.randomBytes(8).toString('hex')}`;
  db.insert('payment_orders', {
    invoice_id: inv.id,
    provider: 'sandbox',
    provider_order_id: orderId,
    amount_paise: inv.balance_paise,
    created_at: nowIso(db),
  });
  return { provider: 'sandbox', orderId, amountPaise: inv.balance_paise, currency: inv.currency };
}

// Applies a verified "payment captured" event. Returns a short result string.
export function handleCaptured(
  db,
  { provider, eventId, type, paymentId, orderId, amountPaise, payload },
) {
  const ins = db.run(
    'INSERT OR IGNORE INTO provider_events (provider, event_id, type, payload, received_at) VALUES (?,?,?,?,?)',
    provider,
    eventId,
    type,
    JSON.stringify(payload).slice(0, 20000),
    nowIso(db),
  );
  if (!Number(ins.changes)) return 'duplicate event ignored';
  const order = db.get(
    'SELECT * FROM payment_orders WHERE provider_order_id = ? AND provider = ?',
    orderId,
    provider,
  );
  if (!order) {
    db.run(
      'UPDATE provider_events SET result = ? WHERE provider = ? AND event_id = ?',
      'unknown order',
      provider,
      eventId,
    );
    return 'unknown order';
  }
  const r = applyPayment(db, {
    invoiceId: order.invoice_id,
    amountPaise,
    method: 'online',
    reference: paymentId,
    provider,
    providerPaymentId: paymentId,
    allowOverpay: true,
  });
  db.run("UPDATE payment_orders SET status = 'paid' WHERE id = ?", order.id);
  const result = r.duplicate
    ? 'payment already recorded'
    : r.settled
      ? 'invoice settled'
      : 'partial payment recorded';
  db.run(
    'UPDATE provider_events SET result = ? WHERE provider = ? AND event_id = ?',
    result,
    provider,
    eventId,
  );
  return result;
}

// Verifies and handles a Razorpay webhook (raw body + X-Razorpay-Signature).
export function razorpayWebhook(db, raw, headers) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !safeEqual(hmac(secret, raw), headers['x-razorpay-signature']))
    fail(401, 'Invalid signature');
  const body = JSON.parse(raw.toString('utf8'));
  if (!['payment.captured', 'order.paid'].includes(body.event)) return 'ignored';
  const p = body.payload?.payment?.entity;
  if (!p) return 'ignored';
  return handleCaptured(db, {
    provider: 'razorpay',
    eventId: headers['x-razorpay-event-id'] || `${body.event}:${p.id}`,
    type: body.event,
    paymentId: p.id,
    orderId: p.order_id,
    amountPaise: p.amount,
    payload: body,
  });
}

// Verifies and handles a sandbox webhook (same shape, signed with the sandbox secret).
export function sandboxWebhook(db, raw, headers) {
  if (!safeEqual(hmac(SANDBOX_SECRET, raw), headers['x-sandbox-signature']))
    fail(401, 'Invalid signature');
  const body = JSON.parse(raw.toString('utf8'));
  if (body.event !== 'payment.captured') return 'ignored';
  return handleCaptured(db, {
    provider: 'sandbox',
    eventId: body.id,
    type: body.event,
    paymentId: body.payment.id,
    orderId: body.payment.order_id,
    amountPaise: body.payment.amount,
    payload: body,
  });
}

// The sandbox provider's side: builds the signed webhook it would send for a captured payment.
export function sandboxCapture(order) {
  const paymentId = `pay_sbx_${crypto.randomBytes(8).toString('hex')}`;
  const body = JSON.stringify({
    id: `evt_sbx_${crypto.randomBytes(8).toString('hex')}`,
    event: 'payment.captured',
    payment: {
      id: paymentId,
      order_id: order.provider_order_id,
      amount: order.amount_paise,
      currency: 'INR',
    },
  });
  return { body, signature: hmac(SANDBOX_SECRET, body), paymentId };
}
