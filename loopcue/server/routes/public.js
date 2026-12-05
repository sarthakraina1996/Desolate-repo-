// Public invoice page (reached through the private link in a reminder) and provider webhooks.
import crypto from 'node:crypto';
import { json } from '../db.js';
import { fail, str, getSettings, isSandbox, nowIso } from '../core.js';
import {
  createOrder,
  razorpayWebhook,
  sandboxWebhook,
  sandboxCapture,
} from '../services/payments.js';
import { periodLabel } from '../services/billing.js';
import { submitReference } from './billing.js';
import { providerConfig } from '../services/messaging.js';
import { upsertFeedItems } from './modules.js';

function byToken(db, token) {
  const inv = db.get('SELECT * FROM invoices WHERE pay_token = ?', String(token || ''));
  if (!inv) fail(404, 'This payment link is not valid');
  return inv;
}

// What the client sees on the pay page: the invoice and how to pay, nothing else of the account.
function publicView(db, inv) {
  const org = db.get('SELECT name, legal_name, gstin, state FROM orgs WHERE id = ?', inv.org_id);
  const s = getSettings(db);
  return {
    number: inv.number,
    status: inv.status,
    client: org,
    subscription: inv.subscription_name,
    billingPeriod: periodLabel(inv.period_start, inv.period_end, inv.billing_period),
    periodStart: inv.period_start,
    periodEnd: inv.period_end,
    pricingBasis: inv.pricing_basis,
    quantity: inv.screen_quantity,
    unitPricePaise: inv.unit_price_paise,
    subtotalPaise: inv.subtotal_paise,
    taxes: json(inv.taxes, []),
    totalPaise: inv.total_paise,
    paidPaise: inv.amount_paid_paise,
    balancePaise: inv.balance_paise,
    currency: inv.currency,
    issueDate: inv.issue_date,
    dueDate: inv.due_date,
    paidAt: inv.paid_at,
    payments: db.all(
      'SELECT amount_paise, method, received_at FROM payments WHERE invoice_id = ? ORDER BY received_at',
      inv.id,
    ),
    pendingReferences: db.all(
      "SELECT amount_paise, method, reference, created_at FROM payment_submissions WHERE invoice_id = ? AND status = 'pending'",
      inv.id,
    ),
    seller: s.seller,
    provider: providerConfig().payments.provider,
  };
}

function pay(r, { db }) {
  r.get('/public/invoice/:token', (req, res) =>
    res.json(publicView(db, byToken(db, req.params.token))),
  );

  r.post('/public/invoice/:token/checkout', async (req, res) => {
    const inv = byToken(db, req.params.token);
    res.json(await createOrder(db, inv));
  });

  r.post('/public/invoice/:token/reference', (req, res) => {
    const inv = byToken(db, req.params.token);
    submitReference(
      db,
      inv,
      req.body,
      str(req.body.payer_name, { max: 80 }) || 'Client (pay page)',
    );
    res.json({
      ok: true,
      message: 'Thanks. BrainADZ finance will match this reference and confirm by email.',
    });
  });

  // Sandbox only: plays the payment provider. It returns at once like a checkout success page;
  // the invoice is settled only when the signed webhook arrives a moment later.
  r.post('/public/invoice/:token/sandbox-pay', (req, res) => {
    if (!isSandbox() || providerConfig().payments.provider !== 'sandbox')
      fail(400, 'Sandbox payments are turned off');
    const inv = byToken(db, req.params.token);
    const order = db.get(
      "SELECT * FROM payment_orders WHERE provider_order_id = ? AND invoice_id = ? AND provider = 'sandbox'",
      String(req.body.orderId || ''),
      inv.id,
    );
    if (!order) fail(404, 'Checkout not found. Start again.');
    if (req.body.amount != null) {
      const amt = Math.round(Number(req.body.amount) * 100);
      if (!(amt > 0 && amt <= order.amount_paise)) fail(400, 'Enter an amount up to the balance');
      db.run('UPDATE payment_orders SET amount_paise = ? WHERE id = ?', amt, order.id);
      order.amount_paise = amt;
    }
    const { body, signature, paymentId } = sandboxCapture(order);
    const port = req.socket.localPort;
    // Deliver the webhook over HTTP, exactly like the provider would.
    setTimeout(
      () => {
        fetch(`http://127.0.0.1:${port}/api/webhooks/sandbox`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Sandbox-Signature': signature },
          body,
        }).catch((e) => console.error('Sandbox webhook failed', e.message));
      },
      Number(process.env.SANDBOX_WEBHOOK_DELAY_MS ?? 1200),
    );
    res.json({
      ok: true,
      paymentId,
      message: 'Payment submitted. Waiting for confirmation from the payment provider…',
    });
  });
}

function webhooks(r, ctx) {
  const { db } = ctx;
  // POS (e.g. Scran) or any system pushes price and stock changes here with its feed token.
  r.post('/feeds/:token', (req, res) => {
    const f = db.get('SELECT * FROM data_feeds WHERE token = ?', String(req.params.token));
    if (!f) fail(404, 'Unknown feed');
    let body;
    try {
      body = JSON.parse(req.body.toString('utf8'));
    } catch {
      fail(400, 'Send JSON: { "items": [{ "sku", "name", "price", "in_stock" }] }');
    }
    res.json(upsertFeedItems(ctx, f, Array.isArray(body.items) ? body.items : []));
  });
  r.post('/razorpay', (req, res) => {
    const result = razorpayWebhook(db, req.body, req.headers);
    res.json({ ok: true, result });
  });
  r.post('/sandbox', (req, res) => {
    const result = sandboxWebhook(db, req.body, req.headers);
    res.json({ ok: true, result });
  });
  // WhatsApp Cloud API: verification handshake, then delivery status callbacks.
  r.get('/whatsapp', (req, res) => {
    if (
      req.query['hub.mode'] === 'subscribe' &&
      process.env.WHATSAPP_VERIFY_TOKEN &&
      req.query['hub.verify_token'] === process.env.WHATSAPP_VERIFY_TOKEN
    )
      return res.send(String(req.query['hub.challenge']));
    res.status(403).send('Forbidden');
  });
  r.post('/whatsapp', (req, res) => {
    const secret = process.env.WHATSAPP_APP_SECRET;
    if (secret) {
      const expected = `sha256=${crypto.createHmac('sha256', secret).update(req.body).digest('hex')}`;
      const got = String(req.get('X-Hub-Signature-256') || '');
      if (
        expected.length !== got.length ||
        !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(got))
      )
        return res.status(401).json({ error: 'Invalid signature' });
    }
    const body = JSON.parse(req.body.toString('utf8') || '{}');
    for (const entry of body.entry || [])
      for (const ch of entry.changes || [])
        for (const st of ch.value?.statuses || []) {
          if (st.status === 'delivered' || st.status === 'read')
            db.run(
              "UPDATE message_deliveries SET status = 'delivered', delivered_at = COALESCE(delivered_at, ?) WHERE provider_message_id = ? AND status IN ('sent','delivered')",
              nowIso(db),
              st.id,
            );
          if (st.status === 'failed')
            db.run(
              "UPDATE message_deliveries SET status = 'failed', last_error = ? WHERE provider_message_id = ?",
              st.errors?.[0]?.title || 'WhatsApp reported a failure',
              st.id,
            );
        }
    res.json({ ok: true });
  });
}

export default { pay, webhooks };
