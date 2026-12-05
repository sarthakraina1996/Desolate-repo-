// Release demonstration 3: two overdue subscriptions of one client, repeated reminders for
// each, a partial payment lowers the next quoted balance, settlement by verified webhook,
// a replayed callback and a worker restart: one receipt, no more reminders for that invoice,
// reminders continue for the other.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { boot, as } from './helpers.js';
import { formatAmount } from '../shared/money.js';
import { computeInvoice } from '../shared/money.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('INR maths and Indian formatting', () => {
  assert.equal(formatAmount(12345678), '1,23,456.78');
  const c = computeInvoice({ unitPricePaise: 149900, pricingBasis: 'per_screen', screenQuantity: 3, taxes: [{ name: 'CGST', rate: 9 }, { name: 'SGST', rate: 9 }] });
  assert.equal(c.subtotal_paise, 449700);
  assert.equal(c.total_paise, 449700 + 40473 * 2);
});

test('two overdue subscriptions, partial payment, webhook settlement, replay and restart', async () => {
  let ctx = await boot();
  const fin = await as(ctx.base, 'finance@brainadzlive.com');
  const db = ctx.db;
  await ctx.ctx.tick();
  const invA = db.get("SELECT * FROM invoices WHERE subscription_name LIKE 'Café Screens%' AND status = 'open'");
  const invB = db.get("SELECT * FROM invoices WHERE subscription_name LIKE 'Menu Board Annual%' AND status = 'open'");
  assert.ok(invA && invB, 'both subscriptions have an open invoice');
  assert.equal(invA.org_id, invB.org_id, 'same client');

  const advanceDay = async () => {
    const r = await fin.post('/hub/clock', { days: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
  };
  const overdueFor = (inv) => db.all("SELECT * FROM message_deliveries WHERE invoice_id = ? AND kind = 'overdue' AND channel = 'email' AND status = 'sent' ORDER BY id", inv.id);

  // Nine days on: both invoices are overdue and each keeps getting its own daily reminders.
  for (let d = 0; d < 9; d++) await advanceDay();
  const aMsgs = overdueFor(invA);
  const bMsgs = overdueFor(invB);
  assert.ok(aMsgs.length >= 9, `invoice A reminded daily (${aMsgs.length})`);
  assert.ok(bMsgs.length >= 2, `invoice B now overdue and reminded (${bMsgs.length})`);
  assert.ok(bMsgs.every((m) => m.body.includes('Menu Board Annual · Cyber Hub') && m.body.includes(invB.number)), 'B messages name their own subscription');
  assert.ok(aMsgs.every((m) => m.body.includes('Café Screens · Connaught Place') && m.body.includes(invA.number)));
  assert.ok(aMsgs[0].body.includes('is outstanding') && aMsgs[0].body.includes('was due on'), 'overdue wording');
  // Only the contacts assigned to each subscription receive it.
  assert.deepEqual([...new Set(bMsgs.map((m) => m.recipient))], ['sanjay.gupta@brewbake.in']);
  // The bounced address is a failed delivery visible to finance, and does not block others.
  const home = (await fin.get('/hub/home')).body;
  assert.ok(home.failedReminders.some((f) => f.recipient.includes('bounce')));
  // Dedupe: never two messages for the same invoice, occurrence, recipient and channel.
  assert.equal(db.value('SELECT COUNT(*) - COUNT(DISTINCT dedupe_key) FROM message_deliveries'), 0);

  // Partial payment on A: the next reminder quotes the lower balance.
  const pay = await fin.post(`/billing/invoices/${invA.id}/payments`, { amount: '2,000.00', method: 'bank_transfer', reference: 'NEFT TEST 1' });
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  const afterPartial = db.get('SELECT * FROM invoices WHERE id = ?', invA.id);
  assert.equal(afterPartial.status, 'partially_paid');
  assert.equal(afterPartial.balance_paise, invA.total_paise - 200000);
  const bBefore = overdueFor(invB).length;
  await advanceDay();
  const lastA = overdueFor(invA).at(-1);
  assert.ok(lastA.body.includes(`₹${formatAmount(afterPartial.balance_paise)}`), 'quotes the remaining balance');
  assert.equal(lastA.balance_quoted_paise, afterPartial.balance_paise);
  assert.ok(overdueFor(invB).length > bBefore, 'B keeps its own schedule');

  // Online payment for the rest. Returning from checkout is not settlement…
  const co = await fetch(`${ctx.base}/public/invoice/${invA.pay_token}/checkout`, { method: 'POST', headers: { 'X-Requested-With': 'loopcue' } }).then((r) => r.json());
  assert.equal(co.amountPaise, afterPartial.balance_paise);
  const sp = await fetch(`${ctx.base}/public/invoice/${invA.pay_token}/sandbox-pay`, { method: 'POST', headers: { 'X-Requested-With': 'loopcue', 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId: co.orderId }) }).then((r) => r.json());
  assert.ok(sp.paymentId);
  // …the verified webhook is.
  for (let i = 0; i < 40 && db.value('SELECT status FROM invoices WHERE id = ?', invA.id) !== 'paid'; i++) await sleep(50);
  assert.equal(db.value('SELECT status FROM invoices WHERE id = ?', invA.id), 'paid');
  // An unsigned or wrongly signed callback is refused.
  const forged = await fetch(`${ctx.base}/webhooks/sandbox`, { method: 'POST', headers: { 'X-Sandbox-Signature': 'nope' }, body: '{"event":"payment.captured"}' });
  assert.equal(forged.status, 401);
  // Replays: the same event, and a new event for the same payment.
  const ev = JSON.parse(db.get("SELECT payload FROM provider_events WHERE provider = 'sandbox' ORDER BY id DESC LIMIT 1").payload);
  const { hmac, SANDBOX_SECRET } = await import('../server/services/payments.js');
  for (const body of [JSON.stringify(ev), JSON.stringify({ ...ev, id: 'evt_replay_2' })]) {
    const r = await fetch(`${ctx.base}/webhooks/sandbox`, { method: 'POST', headers: { 'X-Sandbox-Signature': hmac(SANDBOX_SECRET, body) }, body }).then((x) => x.json());
    assert.match(r.result, /duplicate|already recorded/);
  }
  assert.equal(db.value('SELECT COUNT(*) FROM payments WHERE invoice_id = ?', invA.id), 2);
  await ctx.ctx.tick();
  const paidAt = db.value('SELECT paid_at FROM invoices WHERE id = ?', invA.id);

  // Restart the service (same data directory) and keep the clock running.
  const dir = ctx.dir;
  await ctx.close({ keep: true });
  const again = createApp({ dbFile: `${dir}/test.db`, dataDir: dir, serveClient: false, workers: false });
  const server = await new Promise((r) => {
    const s = again.app.listen(0, '127.0.0.1', () => r(s));
  });
  const base2 = `http://127.0.0.1:${server.address().port}/api`;
  const fin2 = await as(base2, 'finance@brainadzlive.com');
  await again.ctx.tick();
  for (let d = 0; d < 3; d++) await fin2.post('/hub/clock', { days: 1 });
  const db2 = again.db;

  const receipts = db2.all("SELECT * FROM message_deliveries WHERE invoice_id = ? AND kind = 'receipt'", invA.id);
  const perRecipient = new Set(receipts.map((r) => `${r.contact_id}|${r.channel}`));
  assert.equal(receipts.length, perRecipient.size, 'exactly one receipt per contact and channel');
  assert.equal(db2.value("SELECT COUNT(*) FROM reminders WHERE invoice_id = ? AND kind = 'receipt'", invA.id), 1, 'one receipt');
  assert.ok(receipts.some((r) => r.channel === 'email' && r.status === 'sent'));
  assert.equal(db2.value("SELECT COUNT(*) FROM message_deliveries WHERE invoice_id = ? AND kind != 'receipt' AND created_at > ?", invA.id, paidAt), 0, 'no further reminders for the paid invoice');
  assert.equal(db2.value("SELECT COUNT(*) FROM reminders WHERE invoice_id = ? AND status = 'scheduled'", invA.id), 0);
  const bLatest = db2.value("SELECT MAX(created_at) FROM message_deliveries WHERE invoice_id = ? AND kind = 'overdue'", invB.id);
  assert.ok(bLatest > paidAt, 'the other invoice is still being reminded');
  // Both dashboards reflect it.
  const ledger = (await fin2.get('/billing/ledger?status=all')).body.rows.find((r) => r.id === invA.id);
  assert.equal(ledger.status, 'paid');
  const kav = await as(base2, 'accounts@brewbake.in');
  const mine = (await kav.get('/my/billing')).body.invoices.find((i) => i.id === invA.id);
  assert.equal(mine.balance_paise, 0);
  await new Promise((r) => server.close(r));
  db2.close();
});

test('reconciling a client-submitted bank reference settles the invoice like an online payment', async () => {
  const ctx = await boot();
  const inv = ctx.db.get("SELECT * FROM invoices WHERE status = 'open' ORDER BY due_date LIMIT 1");
  const kav = await as(ctx.base, 'accounts@brewbake.in');
  const sub = await kav.post(`/my/invoices/${inv.id}/reference`, { amount: inv.balance_paise / 100, method: 'upi', reference: 'UPI 1234 5678' });
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  const fin = await as(ctx.base, 'finance@brainadzlive.com');
  const pending = (await fin.get('/billing/submissions')).body;
  assert.equal(pending.length, 1);
  const ok = await fin.post(`/billing/submissions/${pending[0].id}/confirm`, {});
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.settled, true);
  await ctx.ctx.tick();
  assert.equal(ctx.db.value("SELECT COUNT(*) FROM reminders WHERE invoice_id = ? AND kind = 'receipt' AND status IN ('sent','partial')", inv.id), 1);
  assert.equal(ctx.db.value("SELECT COUNT(*) FROM message_deliveries WHERE invoice_id = ? AND kind = 'receipt' AND channel = 'email' AND status = 'sent'", inv.id), 1, 'receipt emailed to the working address');
  assert.ok(ctx.db.value('SELECT COUNT(*) FROM audit_log WHERE action = ? AND entity_id = ?', 'payment.recorded', inv.id) >= 1, 'payment recorded in history');
  await ctx.close();
});

test('finance downloads the ledger as CSV; client users are refused', async () => {
  const ctx = await boot();
  const inv = ctx.db.get("SELECT i.*, o.name AS org FROM invoices i JOIN orgs o ON o.id = i.org_id WHERE i.subscription_name LIKE 'Café Screens%' AND i.status = 'open'");
  assert.ok(inv, 'demo has an open Café Screens invoice');
  const fin = await as(ctx.base, 'finance@brainadzlive.com');
  const r = await fin.get(`/billing/ledger.csv?status=open&org=${inv.org_id}`);
  assert.equal(r.status, 200);
  const csv = r.body.toString('utf8').replace(/^﻿/, '');
  const [header, ...lines] = csv.split('\n');
  assert.equal(header, 'Client,Subscription,Billing period,Invoice number,Total,Balance due,Due date,Status,Last reminder at,Next reminder at,Last delivery result');
  const line = lines.find((l) => l.includes(inv.number));
  assert.ok(line, `CSV contains invoice ${inv.number}`);
  assert.ok(line.includes(`,${(inv.total_paise / 100).toFixed(2)},`), 'total in rupees to 2 dp');
  assert.ok(line.startsWith(`${inv.org},`), 'client name first');
  // Same filters as the JSON ledger.
  const json = (await fin.get(`/billing/ledger?status=open&org=${inv.org_id}`)).body.rows;
  assert.equal(lines.length, json.length);
  for (const email of ['anita@brewbake.in', 'accounts@brewbake.in']) {
    const client = await as(ctx.base, email);
    assert.equal((await client.get('/billing/ledger.csv')).status, 403, `${email} is refused`);
  }
  await ctx.close();
});
