// Recurring billing and the reminder engine.
//
// - Each subscription bills one invoice per billing period, generated a few days before the
//   period starts. The invoice copies the subscription's terms (screens, price, taxes,
//   currency) so later plan changes never alter it.
// - Each open invoice has its own reminder schedule: N days before the due date, on the due
//   date, then every `overdueEveryDays` from the day after the due date for as long as a
//   balance remains (no cut-off). Only the next occurrence is stored, as a persisted job.
// - Before sending, the balance is read again. Each message is keyed by invoice, occurrence,
//   recipient and channel, so a restart or a second worker can never send it twice.
// - Payments (manual, reconciled transfers, verified provider callbacks) go through
//   applyPayment, which settles the invoice at zero, cancels pending reminders and queues one
//   receipt.
import crypto from 'node:crypto';
import { json } from '../db.js';
import { fail, now, nowIso, getSettings, audit, setSetting } from '../core.js';
import {
  zonedParts,
  zonedToUtc,
  addDays,
  addMonths,
  prettyDate,
  daysBetween,
} from '../../shared/time.js';
import { computeInvoice, formatAmount } from '../../shared/money.js';
import { send, SendError, template, fill, providerConfig } from './messaging.js';

// ---------- invoices ----------

export function periodEnd(start, billingPeriod) {
  return addDays(billingPeriod === 'annual' ? addMonths(start, 12) : addMonths(start, 1), -1);
}

// "December 2026" for calendar months, otherwise "5 Dec 2026 – 4 Jan 2027".
export function periodLabel(start, end, billingPeriod) {
  const s = new Date(`${start}T00:00:00Z`);
  const e = new Date(`${end}T00:00:00Z`);
  if (billingPeriod === 'monthly' && s.getUTCDate() === 1 && addDays(end, 1).endsWith('-01'))
    return s.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  if (billingPeriod === 'annual' && s.getUTCDate() === 1 && s.getUTCMonth() === 3)
    return `FY ${s.getUTCFullYear()}–${String(e.getUTCFullYear()).slice(2)}`;
  return `${prettyDate(start)} – ${prettyDate(end)}`;
}

// Indian financial year of a date: 2026-12-05 -> "2026-27".
const fy = (ymd) => {
  const [y, m] = ymd.split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String(start + 1).slice(2)}`;
};

function nextInvoiceNumber(db, issueDate) {
  const key = `invoice_seq_${fy(issueDate)}`;
  const n = Number(db.value('SELECT value FROM settings WHERE key = ?', key) || 0) + 1;
  setSetting(db, key, n);
  return `LC/${fy(issueDate)}/${String(n).padStart(4, '0')}`;
}

// Creates the invoice for a subscription's next period and moves the subscription forward.
export function createInvoice(db, sub, { issueDate, user } = {}) {
  const start = sub.next_period_start;
  const end = periodEnd(start, sub.billing_period);
  const calc = computeInvoice({
    unitPricePaise: sub.unit_price_paise,
    pricingBasis: sub.pricing_basis,
    screenQuantity: sub.screen_quantity,
    taxes: json(sub.taxes, []),
  });
  const issued = issueDate || start;
  const id = db.insert('invoices', {
    number: nextInvoiceNumber(db, issued),
    org_id: sub.org_id,
    subscription_id: sub.id,
    subscription_name: sub.name,
    period_start: start,
    period_end: end,
    billing_period: sub.billing_period,
    pricing_basis: sub.pricing_basis,
    screen_quantity: calc.quantity,
    unit_price_paise: sub.unit_price_paise,
    currency: sub.currency,
    subtotal_paise: calc.subtotal_paise,
    taxes: calc.taxes,
    total_paise: calc.total_paise,
    balance_paise: calc.total_paise,
    issue_date: issued,
    due_date: addDays(start, sub.payment_terms_days || 0),
    pay_token: crypto.randomBytes(18).toString('base64url'),
    created_at: nowIso(db),
  });
  db.update('subscriptions', sub.id, { next_period_start: addDays(end, 1) });
  audit(
    db,
    user || null,
    'invoice.created',
    'invoice',
    id,
    { subscription: sub.name, period: `${start}..${end}` },
    sub.org_id,
  );
  return id;
}

// Generates every invoice whose period starts within the lead time.
export function generateDueInvoices(db) {
  const s = getSettings(db);
  let made = 0;
  for (const sub of db.all(
    "SELECT s.*, o.timezone FROM subscriptions s JOIN orgs o ON o.id = s.org_id WHERE s.status = 'active'",
  )) {
    const today = zonedParts(now(db), sub.timezone).ymd;
    let cur = sub;
    // Catch up at most 24 periods in one pass (protects against a far-advanced test clock).
    for (
      let i = 0;
      i < 24 && daysBetween(today, cur.next_period_start) <= s.reminders.invoiceLeadDays;
      i++
    ) {
      db.tx(() =>
        createInvoice(db, cur, {
          issueDate: today < cur.next_period_start ? today : cur.next_period_start,
        }),
      );
      cur = db.get(
        'SELECT s.*, o.timezone FROM subscriptions s JOIN orgs o ON o.id = s.org_id WHERE s.id = ?',
        sub.id,
      );
      made++;
    }
  }
  return made;
}

// ---------- reminder schedule ----------

// Reminder occurrences for an invoice, in order, from the cadence settings.
// Pre-due occurrences are a fixed list; overdue ones are generated lazily without a limit.
function* occurrences(inv, policy, tz) {
  const before = [...new Set(policy.beforeDays.map(Number))]
    .filter((d) => d >= 0)
    .sort((a, b) => b - a);
  for (const d of before) {
    const day = addDays(inv.due_date, -d);
    yield {
      occurrence: d === 0 ? 'due' : `before-${d}`,
      kind: d === 0 ? 'due_today' : 'upcoming',
      day,
      at: zonedToUtc(day, policy.sendTime, tz),
    };
  }
  const every = Math.max(1, Number(policy.overdueEveryDays) || 1);
  for (let k = 0; ; k++) {
    const day = addDays(inv.due_date, 1 + k * every);
    yield {
      occurrence: `overdue-${day}`,
      kind: 'overdue',
      day,
      at: zonedToUtc(day, policy.sendTime, tz),
    };
  }
}

// Makes sure an open invoice has its next reminder job. If several occurrences were missed
// (server down, test clock moved), only the most recent missed one is sent, not a burst.
export function ensureNextReminder(db, inv, policy, tz) {
  if (inv.balance_paise <= 0 || !['open', 'partially_paid'].includes(inv.status)) return null;
  if (
    db.get(
      "SELECT id FROM reminders WHERE invoice_id = ? AND kind != 'receipt' AND status IN ('scheduled','processing')",
      inv.id,
    )
  )
    return null;
  const last = db.get(
    "SELECT scheduled_at FROM reminders WHERE invoice_id = ? AND kind != 'receipt' ORDER BY scheduled_at DESC LIMIT 1",
    inv.id,
  );
  const after = last ? Date.parse(last.scheduled_at) : Date.parse(inv.created_at) - 1;
  const t = now(db);
  let candidate = null;
  for (const o of occurrences(inv, policy, tz)) {
    if (o.at <= after) continue;
    if (
      db.get(
        'SELECT 1 FROM reminders WHERE invoice_id = ? AND occurrence = ?',
        inv.id,
        o.occurrence,
      )
    )
      continue;
    if (o.at <= t) {
      candidate = o; // keep walking to the latest missed one
      continue;
    }
    if (!candidate) candidate = o;
    break;
  }
  if (!candidate) return null;
  db.run(
    'INSERT OR IGNORE INTO reminders (invoice_id, occurrence, kind, scheduled_at, status) VALUES (?,?,?,?,?)',
    inv.id,
    candidate.occurrence,
    candidate.kind,
    new Date(candidate.at).toISOString(),
    'scheduled',
  );
  return candidate;
}

export function scheduleAll(db) {
  const policy = getSettings(db).reminders;
  for (const inv of db.all(
    "SELECT i.*, o.timezone FROM invoices i JOIN orgs o ON o.id = i.org_id WHERE i.status IN ('open','partially_paid') AND i.balance_paise > 0",
  ))
    ensureNextReminder(db, inv, policy, inv.timezone);
}

// Cadence changed: drop unsent future jobs so they are recalculated.
export function rescheduleAll(db) {
  db.run("DELETE FROM reminders WHERE status = 'scheduled' AND kind != 'receipt'");
  scheduleAll(db);
}

// ---------- message building ----------

export function messageVars(db, inv, contact, kind) {
  const org = db.get('SELECT name FROM orgs WHERE id = ?', inv.org_id);
  const t = now(db);
  const tz = db.value('SELECT timezone FROM orgs WHERE id = ?', inv.org_id) || 'Asia/Kolkata';
  const today = zonedParts(t, tz).ymd;
  return {
    contact_name: contact?.name?.split(' ')[0] || 'there',
    client_name: org?.name,
    balance_due: formatAmount(inv.balance_paise),
    total_due: formatAmount(inv.total_paise),
    amount_paid: formatAmount(inv.amount_paid_paise),
    subscription_name: inv.subscription_name,
    billing_period: periodLabel(inv.period_start, inv.period_end, inv.billing_period),
    invoice_number: inv.number,
    due_date: prettyDate(inv.due_date),
    days_overdue: Math.max(0, daysBetween(inv.due_date, today)),
    invoice_payment_link: `${providerConfig().publicUrl}/pay/${inv.pay_token}`,
    language: contact?.language || 'en',
    kind,
  };
}

// Channels a contact can receive on, given finance's channel choice.
function channelsFor(contact, channels) {
  const out = [];
  if (channels.includes('email') && contact.email) out.push(['email', contact.email]);
  if (channels.includes('inapp')) out.push(['inapp', contact.email || `contact-${contact.id}`]);
  if (
    channels.includes('whatsapp') &&
    contact.whatsapp_opt_in &&
    contact.phone &&
    providerConfig().whatsapp.provider !== 'off'
  )
    out.push(['whatsapp', contact.phone]);
  return out;
}

// Turns a due reminder job into one delivery per contact and channel (deduplicated).
function expandReminder(db, rem, inv) {
  const settings = getSettings(db);
  const contacts = db.all(
    'SELECT c.* FROM billing_contacts c JOIN subscription_contacts sc ON sc.contact_id = c.id WHERE sc.subscription_id = ?',
    inv.subscription_id,
  );
  let made = 0;
  for (const c of contacts) {
    for (const [channel, recipient] of channelsFor(c, settings.reminders.channels)) {
      const vars = messageVars(db, inv, c, rem.kind);
      const tpl = template(db, rem.kind, channel, c.language);
      const r = db.run(
        `INSERT OR IGNORE INTO message_deliveries (dedupe_key, reminder_id, invoice_id, org_id, contact_id, recipient, channel, kind, subject, body, balance_quoted_paise, status, next_attempt_at, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        `${inv.id}|${rem.occurrence}|${c.id}|${channel}`,
        rem.id,
        inv.id,
        inv.org_id,
        c.id,
        recipient,
        channel,
        rem.kind,
        tpl?.subject ? fill(tpl.subject, vars) : null,
        fill(tpl?.body || '', vars),
        inv.balance_paise,
        'queued',
        nowIso(db),
        nowIso(db),
      );
      made += Number(r.changes);
    }
  }
  return made;
}

// ---------- the worker ----------

const BACKOFF_MIN = [1, 5, 15, 60];
const MAX_ATTEMPTS = 5;
const STALE_MS = 5 * 60000;

// Sends one queued delivery, rechecking the balance immediately before dispatch.
async function dispatch(db, d) {
  // Claim it; a second worker loses this race and skips.
  const claimed = db.run(
    "UPDATE message_deliveries SET status = 'sending' WHERE id = ? AND status = 'queued'",
    d.id,
  );
  if (!Number(claimed.changes)) return;
  const inv = d.invoice_id ? db.get('SELECT * FROM invoices WHERE id = ?', d.invoice_id) : null;
  if (
    d.kind !== 'receipt' &&
    inv &&
    (inv.balance_paise <= 0 || inv.status === 'paid' || inv.status === 'void')
  ) {
    db.run(
      "UPDATE message_deliveries SET status = 'cancelled', last_error = 'Invoice was paid before sending' WHERE id = ?",
      d.id,
    );
    return;
  }
  // A partial payment between expansion and dispatch: quote the balance as it is now.
  if (d.kind !== 'receipt' && inv && inv.balance_paise !== d.balance_quoted_paise) {
    const contact = db.get('SELECT * FROM billing_contacts WHERE id = ?', d.contact_id);
    const vars = messageVars(db, inv, contact, d.kind);
    const tpl = template(db, d.kind, d.channel, contact?.language || 'en');
    d.body = fill(tpl.body, vars);
    d.subject = tpl.subject ? fill(tpl.subject, vars) : null;
    db.run(
      'UPDATE message_deliveries SET body = ?, subject = ?, balance_quoted_paise = ? WHERE id = ?',
      d.body,
      d.subject,
      inv.balance_paise,
      d.id,
    );
  }
  const contact = d.contact_id
    ? db.get('SELECT * FROM billing_contacts WHERE id = ?', d.contact_id)
    : null;
  try {
    const r = await send(db, d, inv ? messageVars(db, inv, contact, d.kind) : {});
    db.run(
      'UPDATE message_deliveries SET status = ?, attempts = attempts + 1, provider = ?, provider_message_id = ?, sent_at = ?, delivered_at = ?, last_error = NULL WHERE id = ?',
      r.delivered ? 'delivered' : 'sent',
      r.provider,
      r.providerMessageId,
      nowIso(db),
      r.delivered ? nowIso(db) : null,
      d.id,
    );
  } catch (e) {
    const attempts = d.attempts + 1;
    const transient = e instanceof SendError ? e.transient : true;
    if (transient && attempts < MAX_ATTEMPTS) {
      const wait = BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)] * 60000;
      db.run(
        "UPDATE message_deliveries SET status = 'queued', attempts = ?, last_error = ?, next_attempt_at = ? WHERE id = ?",
        attempts,
        e.message,
        new Date(now(db) + wait).toISOString(),
        d.id,
      );
    } else {
      db.run(
        "UPDATE message_deliveries SET status = 'failed', attempts = ?, last_error = ? WHERE id = ?",
        attempts,
        e.message,
        d.id,
      );
    }
  }
}

// Reminder status from its deliveries once none are pending.
function settleReminderStatus(db, remId) {
  const rows = db.all('SELECT status FROM message_deliveries WHERE reminder_id = ?', remId);
  if (rows.some((r) => ['queued', 'sending'].includes(r.status))) return;
  const ok = rows.filter((r) => ['sent', 'delivered'].includes(r.status)).length;
  const bad = rows.filter((r) => r.status === 'failed').length;
  const status = !rows.length
    ? 'skipped'
    : bad && !ok
      ? 'failed'
      : bad
        ? 'partial'
        : ok
          ? 'sent'
          : 'cancelled';
  db.run(
    "UPDATE reminders SET status = ?, processed_at = COALESCE(processed_at, ?) WHERE id = ? AND status = 'processing'",
    status,
    nowIso(db),
    remId,
  );
}

let running = null;

// After a restart, messages caught mid-send go back in the queue (same row, same dedupe key).
export function recoverAfterRestart(db) {
  db.run("UPDATE message_deliveries SET status = 'queued' WHERE status = 'sending'");
}

// One pass of the billing worker. Safe to run at any time and from more than one process.
export function runBillingWorker(ctx) {
  if (running) return running;
  running = (async () => {
    const { db } = ctx;
    const policy = getSettings(db).reminders;
    generateDueInvoices(db);
    scheduleAll(db);
    const t = now(db);
    const iso = new Date(t).toISOString();
    // Claim due jobs (and reclaim ones stuck in "processing" after a crash).
    const due = db.all(
      "SELECT * FROM reminders WHERE (status = 'scheduled' AND scheduled_at <= ?) OR (status = 'processing' AND locked_at < ?) ORDER BY scheduled_at",
      iso,
      new Date(t - STALE_MS).toISOString(),
    );
    for (const rem of due) {
      const claimed = db.run(
        "UPDATE reminders SET status = 'processing', locked_at = ? WHERE id = ? AND (status = 'scheduled' OR (status = 'processing' AND locked_at < ?))",
        iso,
        rem.id,
        new Date(t - STALE_MS).toISOString(),
      );
      if (!Number(claimed.changes)) continue;
      const inv = db.get('SELECT * FROM invoices WHERE id = ?', rem.invoice_id);
      if (rem.kind !== 'receipt' && (!inv || inv.balance_paise <= 0 || inv.status === 'paid')) {
        db.run(
          "UPDATE reminders SET status = 'cancelled', note = 'Paid before send', processed_at = ? WHERE id = ?",
          iso,
          rem.id,
        );
        continue;
      }
      db.run(
        'UPDATE reminders SET balance_quoted_paise = ? WHERE id = ?',
        inv.balance_paise,
        rem.id,
      );
      expandReminder(db, rem, inv);
    }
    // Dispatch everything queued and due (new messages and retries).
    for (const d of db.all(
      "SELECT * FROM message_deliveries WHERE status = 'queued' AND (next_attempt_at IS NULL OR next_attempt_at <= ?) ORDER BY id LIMIT 500",
      new Date(now(db)).toISOString(),
    ))
      await dispatch(db, d);
    // Sandbox WhatsApp reports delivery on the next pass, like a real provider callback.
    db.run(
      "UPDATE message_deliveries SET status = 'delivered', delivered_at = ? WHERE channel = 'whatsapp' AND provider = 'sandbox' AND status = 'sent'",
      nowIso(db),
    );
    for (const r of db.all("SELECT id FROM reminders WHERE status = 'processing'"))
      settleReminderStatus(db, r.id);
    // Each invoice now gets its following occurrence.
    for (const inv of db.all(
      "SELECT i.*, o.timezone FROM invoices i JOIN orgs o ON o.id = i.org_id WHERE i.status IN ('open','partially_paid') AND i.balance_paise > 0",
    ))
      ensureNextReminder(db, inv, policy, inv.timezone);
  })().finally(() => {
    running = null;
  });
  return running;
}

// ---------- payments ----------

// Records money against one invoice. Idempotent for provider payments (same payment id twice
// is a no-op). Settles the invoice at zero balance: cancels pending reminders, queues one receipt.
export function applyPayment(
  db,
  {
    invoiceId,
    amountPaise,
    method,
    reference,
    provider = null,
    providerPaymentId = null,
    user = null,
    receivedAt = null,
    allowOverpay = false,
  },
) {
  return db.tx(() => {
    if (providerPaymentId) {
      const dup = db.get(
        'SELECT id, invoice_id FROM payments WHERE provider_payment_id = ?',
        providerPaymentId,
      );
      if (dup)
        return {
          duplicate: true,
          paymentId: dup.id,
          invoice: db.get('SELECT * FROM invoices WHERE id = ?', dup.invoice_id),
        };
    }
    const inv = db.get('SELECT * FROM invoices WHERE id = ?', invoiceId);
    if (!inv) fail(404, 'Invoice not found');
    if (inv.status === 'void') fail(400, 'This invoice was cancelled');
    if (inv.status === 'paid' && !providerPaymentId) fail(400, 'This invoice is already paid');
    const amount = Math.round(Number(amountPaise));
    if (!Number.isInteger(amount) || amount <= 0) fail(400, 'Enter an amount above zero');
    if (amount > inv.balance_paise && !allowOverpay)
      fail(400, `The amount is more than the balance due (₹${formatAmount(inv.balance_paise)})`);
    const at = nowIso(db);
    const paymentId = db.insert('payments', {
      invoice_id: inv.id,
      org_id: inv.org_id,
      amount_paise: amount,
      method,
      reference: reference || null,
      provider,
      provider_payment_id: providerPaymentId,
      recorded_by: user?.id || null,
      recorded_by_name: user?.name || (provider ? `${provider} (verified callback)` : 'System'),
      received_at: receivedAt || at,
      created_at: at,
    });
    const paid = inv.amount_paid_paise + amount;
    const balance = Math.max(0, inv.total_paise - paid);
    const settled = balance === 0;
    db.update('invoices', inv.id, {
      amount_paid_paise: paid,
      balance_paise: balance,
      status: settled ? 'paid' : 'partially_paid',
      paid_at: settled ? at : null,
    });
    if (settled) {
      db.run(
        "UPDATE reminders SET status = 'cancelled', note = 'Invoice paid' WHERE invoice_id = ? AND kind != 'receipt' AND status = 'scheduled'",
        inv.id,
      );
      db.run(
        "UPDATE message_deliveries SET status = 'cancelled', last_error = 'Invoice paid' WHERE invoice_id = ? AND kind != 'receipt' AND status = 'queued'",
        inv.id,
      );
      // UNIQUE(invoice_id, occurrence) means a replayed settlement can't queue a second receipt.
      db.run(
        "INSERT OR IGNORE INTO reminders (invoice_id, occurrence, kind, scheduled_at, status) VALUES (?, 'receipt', 'receipt', ?, 'scheduled')",
        inv.id,
        at,
      );
    }
    audit(
      db,
      user,
      'payment.recorded',
      'invoice',
      inv.id,
      {
        number: inv.number,
        amount_paise: amount,
        method,
        reference,
        provider,
        balance_paise: balance,
      },
      inv.org_id,
    );
    return {
      paymentId,
      settled,
      balance,
      invoice: db.get('SELECT * FROM invoices WHERE id = ?', inv.id),
    };
  });
}

// Ledger row with last/next reminder and latest delivery result.
export function ledgerRow(db, inv) {
  const last = db.get(
    "SELECT * FROM reminders WHERE invoice_id = ? AND kind != 'receipt' AND status NOT IN ('scheduled','processing') ORDER BY scheduled_at DESC LIMIT 1",
    inv.id,
  );
  const next = db.get(
    "SELECT * FROM reminders WHERE invoice_id = ? AND status = 'scheduled' ORDER BY scheduled_at LIMIT 1",
    inv.id,
  );
  const deliveries = last
    ? db.all(
        'SELECT channel, status, last_error FROM message_deliveries WHERE reminder_id = ?',
        last.id,
      )
    : [];
  return {
    ...inv,
    taxes: json(inv.taxes, []),
    billing_period_label: periodLabel(inv.period_start, inv.period_end, inv.billing_period),
    last_reminder: last
      ? { at: last.processed_at || last.scheduled_at, kind: last.kind, status: last.status }
      : null,
    next_reminder: next ? { at: next.scheduled_at, kind: next.kind } : null,
    delivery_result: deliveries,
  };
}
