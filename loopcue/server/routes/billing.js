// Finance ledger, payments, reconciliation, templates and deliveries; plus the client's own
// billing view and in-app billing inbox.
import { json } from '../db.js';
import { fail, str, oneOf, id, can, isStaff, audit, now, nowIso, requirePerm, isoTime, sendCsv } from '../core.js';
import { ledgerRow, applyPayment, messageVars } from '../services/billing.js';
import { createOrder } from '../services/payments.js';
import { fill, template, TEMPLATE_VARS } from '../services/messaging.js';
import { toPaise } from '../../shared/money.js';
import { zonedParts } from '../../shared/time.js';

const METHODS = ['bank_transfer', 'upi', 'cheque', 'cash', 'online'];

export function invoiceDetail(db, inv) {
  return {
    invoice: ledgerRow(db, inv),
    org: db.get('SELECT id, name, legal_name, gstin, state FROM orgs WHERE id = ?', inv.org_id),
    payments: db.all('SELECT * FROM payments WHERE invoice_id = ? ORDER BY received_at', inv.id),
    submissions: db.all('SELECT * FROM payment_submissions WHERE invoice_id = ? ORDER BY created_at DESC', inv.id),
    reminders: db.all('SELECT * FROM reminders WHERE invoice_id = ? ORDER BY scheduled_at DESC', inv.id),
    messages: db.all('SELECT d.*, c.name AS contact FROM message_deliveries d LEFT JOIN billing_contacts c ON c.id = d.contact_id WHERE d.invoice_id = ? ORDER BY d.created_at DESC, d.id DESC', inv.id),
    contacts: db.all('SELECT c.* FROM billing_contacts c JOIN subscription_contacts sc ON sc.contact_id = c.id WHERE sc.subscription_id = ?', inv.subscription_id),
  };
}

// Invoices a client user may see: head-office admins see all; billing contacts see only the
// subscriptions they are assigned to; others see none.
function clientInvoiceFilter(db, user) {
  if (user.role === 'client_admin') return { sql: 'i.org_id = ?', params: [user.orgId] };
  if (user.role === 'billing_contact' && user.contactId)
    return { sql: 'i.org_id = ? AND i.subscription_id IN (SELECT subscription_id FROM subscription_contacts WHERE contact_id = ?)', params: [user.orgId, user.contactId] };
  fail(403, 'Billing is visible to billing contacts and head office only');
}

export default function billingRoutes(r, ctx) {
  const { db } = ctx;
  const finance = (req) => {
    if (!isStaff(req.user)) fail(403, 'Finance only');
    requirePerm(req, 'billing.all');
  };
  // Finance, or a client allowed to see this invoice.
  const loadInvoice = (req) => {
    const inv = db.get('SELECT * FROM invoices WHERE id = ?', id(req.params.id));
    if (!inv) fail(404, 'Invoice not found');
    if (isStaff(req.user)) {
      requirePerm(req, 'billing.all');
      return inv;
    }
    const f = clientInvoiceFilter(db, req.user);
    if (!db.get(`SELECT 1 FROM invoices i WHERE i.id = ? AND ${f.sql}`, inv.id, ...f.params)) fail(404, 'Invoice not found');
    return inv;
  };

  // The finance ledger, filtered by ?status= (open, overdue, paid, all) and ?org=. :today is
  // only used by the overdue filter, but node:sqlite rejects unused named params, so the
  // always-true `:today IS NOT NULL` keeps it referenced.
  const ledger = (req) => {
    const today = zonedParts(now(db), 'Asia/Kolkata').ymd;
    const status = req.query.status || 'open';
    const where = { open: "i.status IN ('open','partially_paid')", overdue: "i.status IN ('open','partially_paid') AND i.due_date < :today", paid: "i.status = 'paid'", all: '1=1' }[status] || '1=1';
    const rows = db.all(`SELECT i.*, o.name AS org FROM invoices i JOIN orgs o ON o.id = i.org_id WHERE ${where} AND (:org IS NULL OR i.org_id = :org) AND :today IS NOT NULL ORDER BY i.due_date ASC, i.id`, { today, org: req.query.org || null });
    return { today, rows: rows.map((i) => ({ ...ledgerRow(db, i), org: i.org })) };
  };
  r.get('/billing/ledger', (req, res) => {
    finance(req);
    res.json(ledger(req));
  });
  r.get('/billing/ledger.csv', (req, res) => {
    finance(req);
    const rupees = (paise) => (paise / 100).toFixed(2);
    sendCsv(res, 'loopcue-ledger.csv', ledger(req).rows, [
      { label: 'Client', key: 'org' },
      { label: 'Subscription', key: 'subscription_name' },
      { label: 'Billing period', key: 'billing_period_label' },
      { label: 'Invoice number', key: 'number' },
      { label: 'Total', value: (i) => rupees(i.total_paise) },
      { label: 'Balance due', value: (i) => rupees(i.balance_paise) },
      { label: 'Due date', key: 'due_date' },
      { label: 'Status', key: 'status' },
      { label: 'Last reminder at', value: (i) => i.last_reminder?.at },
      { label: 'Next reminder at', value: (i) => i.next_reminder?.at },
      { label: 'Last delivery result', value: (i) => i.delivery_result.map((d) => `${d.channel}: ${d.status}${d.last_error ? ` (${d.last_error})` : ''}`).join('; ') },
    ]);
  });

  r.get('/billing/invoices/:id', (req, res) => {
    const inv = loadInvoice(req);
    const d = invoiceDetail(db, inv);
    if (!isStaff(req.user)) {
      // Clients see their own messages to their contacts, not the internal reminder queue.
      d.reminders = [];
      d.messages = d.messages.filter((m) => m.channel === 'inapp' || m.contact_id === req.user.contactId).map((m) => ({ ...m, last_error: null }));
    }
    res.json(d);
  });

  r.post('/billing/invoices/:id/payments', (req, res) => {
    finance(req);
    const inv = loadInvoice(req);
    const amount = toPaise(req.body.amount);
    const r2 = applyPayment(db, {
      invoiceId: inv.id,
      amountPaise: amount,
      method: oneOf(req.body.method, METHODS, { required: true, name: 'Method' }),
      reference: str(req.body.reference, { max: 120, required: req.body.method !== 'cash', name: 'Reference' }),
      user: req.user,
      receivedAt: isoTime(req.body.received_at) || nowIso(db),
    });
    ctx.tick?.();
    res.json(r2);
  });

  // Client-submitted transfer references awaiting reconciliation.
  r.get('/billing/submissions', (req, res) => {
    finance(req);
    res.json(
      db.all(
        `SELECT s.*, i.number, i.balance_paise, i.subscription_name, o.name AS org FROM payment_submissions s JOIN invoices i ON i.id = s.invoice_id JOIN orgs o ON o.id = s.org_id
         WHERE (? = 'all' OR s.status = ?) ORDER BY s.created_at DESC`,
        req.query.status || 'pending',
        req.query.status || 'pending',
      ),
    );
  });
  r.post('/billing/submissions/:id/confirm', (req, res) => {
    finance(req);
    const s = db.get('SELECT * FROM payment_submissions WHERE id = ?', id(req.params.id));
    if (!s || s.status !== 'pending') fail(404, 'Submission not found or already reviewed');
    const amount = req.body.amount != null ? toPaise(req.body.amount) : s.amount_paise;
    const out = db.tx(() => {
      const p = applyPayment(db, { invoiceId: s.invoice_id, amountPaise: amount, method: s.method, reference: str(req.body.reference, { max: 120 }) || s.reference, user: req.user });
      db.update('payment_submissions', s.id, { status: 'confirmed', reviewed_by_name: req.user.name, reviewed_at: nowIso(db), payment_id: p.paymentId });
      return p;
    });
    ctx.tick?.();
    res.json(out);
  });
  r.post('/billing/submissions/:id/reject', (req, res) => {
    finance(req);
    const s = db.get('SELECT * FROM payment_submissions WHERE id = ?', id(req.params.id));
    if (!s || s.status !== 'pending') fail(404, 'Submission not found or already reviewed');
    db.update('payment_submissions', s.id, { status: 'rejected', reviewed_by_name: req.user.name, reviewed_at: nowIso(db), note: str(req.body.note, { max: 300 }) || s.note });
    audit(db, req.user, 'payment.reference_rejected', 'invoice', s.invoice_id, { reference: s.reference }, s.org_id);
    res.json({ ok: true });
  });

  // ---------- templates ----------
  r.get('/billing/templates', (req, res) => {
    finance(req);
    res.json({ templates: db.all('SELECT * FROM message_templates ORDER BY kind, channel, language'), vars: TEMPLATE_VARS });
  });
  r.put('/billing/templates/:id', (req, res) => {
    finance(req);
    const t = db.get('SELECT * FROM message_templates WHERE id = ?', id(req.params.id));
    if (!t) fail(404, 'Template not found');
    const body = str(req.body.body, { required: true, max: 2000, name: 'Message' });
    if (t.kind !== 'receipt' && !body.includes('{{balance_due}}')) fail(400, 'Reminder messages must include {{balance_due}} so the client sees the current balance');
    if (!body.includes('{{invoice_number}}') || !body.includes('{{subscription_name}}')) fail(400, 'Include {{invoice_number}} and {{subscription_name}} so the client knows which subscription the message is about');
    db.update('message_templates', t.id, { subject: t.channel === 'whatsapp' ? null : str(req.body.subject, { max: 200 }), body, updated_by_name: req.user.name, updated_at: nowIso(db) });
    audit(db, req.user, 'template.changed', 'template', t.id, { kind: t.kind, channel: t.channel, language: t.language }, null);
    res.json({ ok: true });
  });
  r.post('/billing/templates/preview', (req, res) => {
    finance(req);
    const inv = db.get("SELECT * FROM invoices WHERE status IN ('open','partially_paid') ORDER BY due_date LIMIT 1") || db.get('SELECT * FROM invoices ORDER BY id DESC LIMIT 1');
    const contact = inv && db.get('SELECT c.* FROM billing_contacts c JOIN subscription_contacts sc ON sc.contact_id = c.id WHERE sc.subscription_id = ? LIMIT 1', inv.subscription_id);
    const vars = inv ? messageVars(db, inv, contact, req.body.kind) : {};
    res.json({ subject: fill(req.body.subject, vars), body: fill(req.body.body, vars) });
  });

  // ---------- deliveries ----------
  r.get('/billing/deliveries', (req, res) => {
    finance(req);
    res.json(
      db.all(
        `SELECT d.*, i.number, i.subscription_name, o.name AS org, c.name AS contact FROM message_deliveries d LEFT JOIN invoices i ON i.id = d.invoice_id JOIN orgs o ON o.id = d.org_id LEFT JOIN billing_contacts c ON c.id = d.contact_id
         WHERE (? = 'all' OR d.status = ?) ORDER BY d.created_at DESC, d.id DESC LIMIT 300`,
        req.query.status || 'all',
        req.query.status || 'all',
      ),
    );
  });
  r.post('/billing/deliveries/:id/retry', (req, res) => {
    finance(req);
    const d = db.get('SELECT * FROM message_deliveries WHERE id = ?', id(req.params.id));
    if (!d || d.status !== 'failed') fail(400, 'Only failed messages can be retried');
    db.run("UPDATE message_deliveries SET status = 'queued', next_attempt_at = ?, attempts = 0 WHERE id = ?", nowIso(db), d.id);
    db.run("UPDATE reminders SET status = 'processing', locked_at = ? WHERE id = ? AND status IN ('failed','partial')", nowIso(db), d.reminder_id);
    audit(db, req.user, 'message.retry', 'delivery', d.id, { channel: d.channel, recipient: d.recipient }, d.org_id);
    ctx.tick?.();
    res.json({ ok: true });
  });

  // ---------- client side ----------
  r.get('/my/billing', (req, res) => {
    if (isStaff(req.user)) fail(400, 'Use the finance ledger');
    const f = clientInvoiceFilter(db, req.user);
    const invoices = db.all(`SELECT i.* FROM invoices i WHERE ${f.sql} ORDER BY i.due_date DESC`, ...f.params).map((i) => ledgerRow(db, i));
    const subs = db
      .all(`SELECT s.id, s.name, s.billing_period, s.pricing_basis, s.unit_price_paise, s.screen_quantity, s.next_period_start, s.taxes, s.currency FROM subscriptions s WHERE s.org_id = ? ${req.user.role === 'billing_contact' ? 'AND s.id IN (SELECT subscription_id FROM subscription_contacts WHERE contact_id = ?)' : ''}`, req.user.orgId, ...(req.user.role === 'billing_contact' ? [req.user.contactId] : []))
      .map((s) => ({ ...s, taxes: json(s.taxes, []) }));
    res.json({ invoices, subscriptions: subs, today: zonedParts(now(db), req.user.timezone).ymd });
  });
  r.get('/my/inbox', (req, res) => {
    if (!req.user.contactId) return res.json([]);
    res.json(db.all('SELECT * FROM inbox_messages WHERE contact_id = ? ORDER BY created_at DESC LIMIT 100', req.user.contactId));
  });
  r.post('/my/inbox/:id/read', (req, res) => {
    db.run('UPDATE inbox_messages SET read_at = COALESCE(read_at, ?) WHERE id = ? AND contact_id = ?', nowIso(db), id(req.params.id), req.user.contactId || 0);
    res.json({ ok: true });
  });
  r.post('/my/invoices/:id/reference', (req, res) => {
    if (!can(req.user, 'billing.own')) fail(403, 'Only billing contacts can submit payments');
    const inv = loadInvoice(req);
    const sid = submitReference(db, inv, req.body, req.user.name);
    res.json({ id: sid });
  });
  r.post('/my/invoices/:id/checkout', async (req, res) => {
    if (!can(req.user, 'billing.own')) fail(403, 'Only billing contacts can pay');
    const inv = loadInvoice(req);
    res.json({ ...(await createOrder(db, inv)), payUrl: `/pay/${inv.pay_token}` });
  });
}

// A client's "I've paid by transfer, here is the reference" note, for finance to reconcile.
export function submitReference(db, inv, b, byName) {
  if (inv.balance_paise <= 0) fail(400, 'This invoice is already paid');
  const amount = toPaise(b.amount);
  if (!amount || amount <= 0) fail(400, 'Enter the amount you paid');
  const sid = db.insert('payment_submissions', {
    invoice_id: inv.id,
    org_id: inv.org_id,
    amount_paise: amount,
    method: oneOf(b.method || 'bank_transfer', ['bank_transfer', 'upi', 'cheque'], { name: 'Method' }),
    reference: str(b.reference, { required: true, max: 120, name: 'Reference' }),
    note: str(b.note, { max: 300 }),
    submitted_by_name: str(byName, { max: 80 }) || 'Client',
    created_at: nowIso(db),
  });
  audit(db, null, 'payment.reference_submitted', 'invoice', inv.id, { reference: b.reference, amount_paise: amount, by: byName }, inv.org_id);
  return sid;
}
