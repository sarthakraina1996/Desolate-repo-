// Message channels for billing notices: email, the in-app billing inbox, and WhatsApp through a
// configured business messaging provider. Provider choice is explicit (environment variables);
// sandbox providers record messages in an outbox so demonstrations never reach real people.
import crypto from 'node:crypto';
import { nowIso } from '../core.js';

// Which providers are active, as shown in Hub -> Settings -> Providers.
export function providerConfig() {
  const email = process.env.EMAIL_PROVIDER || 'sandbox';
  const whatsapp = process.env.WHATSAPP_PROVIDER || 'sandbox';
  const payments = process.env.PAYMENT_PROVIDER || 'sandbox';
  return {
    email: {
      provider: email,
      ready: email === 'sandbox' || Boolean(process.env.SMTP_HOST),
      from: process.env.EMAIL_FROM || 'BrainADZ Live Billing <billing@brainadzlive.com>',
      detail:
        email === 'smtp'
          ? `SMTP ${process.env.SMTP_HOST || '(SMTP_HOST not set)'}:${process.env.SMTP_PORT || 587}`
          : 'Sandbox outbox (no real email is sent)',
    },
    whatsapp: {
      provider: whatsapp,
      ready:
        whatsapp === 'sandbox' ||
        (whatsapp === 'meta' &&
          Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID)),
      detail:
        whatsapp === 'meta'
          ? `WhatsApp Cloud API · phone number ID ${process.env.WHATSAPP_PHONE_NUMBER_ID || '(not set)'} · template ${process.env.WHATSAPP_TEMPLATE || 'loopcue_payment_reminder'}`
          : whatsapp === 'off'
            ? 'Turned off'
            : 'Sandbox outbox (no real WhatsApp message is sent)',
    },
    payments: {
      provider: payments,
      ready:
        payments === 'sandbox' ||
        Boolean(
          process.env.RAZORPAY_KEY_ID &&
          process.env.RAZORPAY_KEY_SECRET &&
          process.env.RAZORPAY_WEBHOOK_SECRET,
        ),
      detail:
        payments === 'razorpay'
          ? `Razorpay · key ${process.env.RAZORPAY_KEY_ID || '(not set)'}`
          : 'Sandbox checkout with signed test webhooks',
    },
    publicUrl: process.env.PUBLIC_URL || 'http://localhost:3100',
  };
}

// Transient errors are retried; permanent ones are shown to finance at once.
export class SendError extends Error {
  constructor(message, { transient = false } = {}) {
    super(message);
    this.transient = transient;
  }
}

let transport = null;
async function smtp() {
  if (!transport) {
    const nodemailer = (await import('nodemailer')).default;
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
        : undefined,
    });
  }
  return transport;
}

// Sandbox behaviour lets demos show failures: an address containing "bounce" fails for good;
// "flaky" fails the first attempt and then succeeds.
function sandboxSend(db, channel, d) {
  const r = d.recipient || '';
  if (r.includes('bounce'))
    throw new SendError('Mailbox does not exist (550 5.1.1)', { transient: false });
  if (r.includes('flaky') && d.attempts === 0)
    throw new SendError('Provider timed out', { transient: true });
  const pid = `sbx_${channel}_${crypto.randomBytes(6).toString('hex')}`;
  db.insert('sandbox_outbox', {
    channel,
    recipient: r,
    subject: d.subject,
    body: d.body,
    provider_message_id: pid,
    at: nowIso(db),
  });
  return { providerMessageId: pid, provider: 'sandbox' };
}

// Sends one delivery row. Returns { providerMessageId, provider, delivered? }.
export async function send(db, d, vars) {
  const cfg = providerConfig();
  if (d.channel === 'inapp') {
    if (!d.contact_id) throw new SendError('No billing contact for the inbox');
    db.insert('inbox_messages', {
      org_id: d.org_id,
      contact_id: d.contact_id,
      invoice_id: d.invoice_id,
      subject: d.subject || 'Billing',
      body: d.body,
      created_at: nowIso(db),
    });
    return { provider: 'inapp', providerMessageId: null, delivered: true };
  }
  if (d.channel === 'email') {
    if (!d.recipient) throw new SendError('Contact has no email address');
    if (cfg.email.provider === 'sandbox') return sandboxSend(db, 'email', d);
    try {
      const info = await (
        await smtp()
      ).sendMail({ from: cfg.email.from, to: d.recipient, subject: d.subject, text: d.body });
      return { provider: 'smtp', providerMessageId: info.messageId };
    } catch (e) {
      // 5xx SMTP replies are permanent; connection problems and 4xx are worth retrying.
      throw new SendError(e.message, { transient: !(e.responseCode >= 500) });
    }
  }
  if (d.channel === 'whatsapp') {
    if (cfg.whatsapp.provider === 'off') throw new SendError('WhatsApp is turned off');
    if (!d.recipient) throw new SendError('Contact has no WhatsApp number');
    if (cfg.whatsapp.provider === 'sandbox') return sandboxSend(db, 'whatsapp', d);
    // WhatsApp Cloud API: business-initiated messages use an approved template whose body
    // parameters are the reminder fields in order.
    const url = `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || 'v21.0'}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    const params = [
      'contact_name',
      'balance_due',
      'subscription_name',
      'billing_period',
      'invoice_number',
      'due_date',
      'invoice_payment_link',
    ].map((k) => ({ type: 'text', text: String(vars[k] ?? '') }));
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: d.recipient.replace(/[^\d]/g, ''),
          type: 'template',
          template: {
            name:
              d.kind === 'receipt'
                ? process.env.WHATSAPP_RECEIPT_TEMPLATE || 'loopcue_receipt'
                : process.env.WHATSAPP_TEMPLATE || 'loopcue_payment_reminder',
            language: { code: vars.language === 'hi' ? 'hi' : 'en' },
            components: [{ type: 'body', parameters: params }],
          },
        }),
      });
    } catch (e) {
      throw new SendError(`WhatsApp provider unreachable: ${e.message}`, { transient: true });
    }
    const j = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new SendError(j.error?.message || `WhatsApp error ${res.status}`, {
        transient: res.status >= 500 || res.status === 429,
      });
    return { provider: 'meta', providerMessageId: j.messages?.[0]?.id || null };
  }
  throw new SendError(`Unknown channel ${d.channel}`);
}

// ---------- templates ----------

export const TEMPLATE_VARS = [
  'contact_name',
  'balance_due',
  'total_due',
  'amount_paid',
  'subscription_name',
  'billing_period',
  'invoice_number',
  'due_date',
  'days_overdue',
  'invoice_payment_link',
  'client_name',
];

const EN = {
  upcoming: {
    subject: 'Upcoming: invoice {{invoice_number}} for {{subscription_name}}',
    body: "Hi {{contact_name}}, ₹{{balance_due}} will be due on your LoopCue {{subscription_name}} subscription for {{billing_period}}. Invoice {{invoice_number}} is due on {{due_date}}. You can view the invoice and pay here: {{invoice_payment_link}}. If you've paid by bank transfer, you can submit your reference on the same page. — BrainADZ Live",
  },
  due_today: {
    subject: 'Due today: invoice {{invoice_number}} for {{subscription_name}}',
    body: "Hi {{contact_name}}, ₹{{balance_due}} is due today on your LoopCue {{subscription_name}} subscription for {{billing_period}}. Invoice {{invoice_number}} is due today, {{due_date}}. You can view the invoice and pay here: {{invoice_payment_link}}. If you've paid by bank transfer, you can submit your reference on the same page. — BrainADZ Live",
  },
  overdue: {
    subject: 'Overdue: ₹{{balance_due}} on invoice {{invoice_number}} ({{subscription_name}})',
    body: "Hi {{contact_name}}, ₹{{balance_due}} is outstanding on your LoopCue {{subscription_name}} subscription for {{billing_period}}. Invoice {{invoice_number}} was due on {{due_date}}. You can view the invoice and pay here: {{invoice_payment_link}}. If you've paid by bank transfer, you can submit your reference on the same page. — BrainADZ Live",
  },
  receipt: {
    subject: 'Receipt: invoice {{invoice_number}} is paid',
    body: 'Thank you, {{contact_name}}. We have received full payment of ₹{{total_due}} for invoice {{invoice_number}} on your LoopCue {{subscription_name}} subscription for {{billing_period}}. Your receipt is here: {{invoice_payment_link}}. — BrainADZ Live',
  },
};
const HI = {
  upcoming: {
    subject: 'आगामी: {{subscription_name}} का इनवॉइस {{invoice_number}}',
    body: 'नमस्ते {{contact_name}}, आपकी LoopCue {{subscription_name}} सदस्यता ({{billing_period}}) के लिए ₹{{balance_due}} देय होगा। इनवॉइस {{invoice_number}} की देय तिथि {{due_date}} है। इनवॉइस देखें और भुगतान करें: {{invoice_payment_link}}। बैंक ट्रांसफ़र किया है तो उसी पेज पर रेफ़रेंस भेजें। — BrainADZ Live',
  },
  due_today: {
    subject: 'आज देय: {{subscription_name}} का इनवॉइस {{invoice_number}}',
    body: 'नमस्ते {{contact_name}}, आपकी LoopCue {{subscription_name}} सदस्यता ({{billing_period}}) के लिए ₹{{balance_due}} आज देय है। इनवॉइस {{invoice_number}} की देय तिथि आज, {{due_date}} है। भुगतान करें: {{invoice_payment_link}}। बैंक ट्रांसफ़र किया है तो उसी पेज पर रेफ़रेंस भेजें। — BrainADZ Live',
  },
  overdue: {
    subject: 'बकाया: इनवॉइस {{invoice_number}} पर ₹{{balance_due}} ({{subscription_name}})',
    body: 'नमस्ते {{contact_name}}, आपकी LoopCue {{subscription_name}} सदस्यता ({{billing_period}}) पर ₹{{balance_due}} बकाया है। इनवॉइस {{invoice_number}} की देय तिथि {{due_date}} थी। इनवॉइस देखें और भुगतान करें: {{invoice_payment_link}}। बैंक ट्रांसफ़र किया है तो उसी पेज पर रेफ़रेंस भेजें। — BrainADZ Live',
  },
  receipt: {
    subject: 'रसीद: इनवॉइस {{invoice_number}} का भुगतान हो गया',
    body: 'धन्यवाद {{contact_name}}। इनवॉइस {{invoice_number}} ({{subscription_name}}, {{billing_period}}) के लिए ₹{{total_due}} का पूरा भुगतान मिल गया है। रसीद: {{invoice_payment_link}} — BrainADZ Live',
  },
};

// Inserts any missing default templates (finance's edits are never overwritten).
export function seedTemplates(db) {
  for (const [lang, set] of [
    ['en', EN],
    ['hi', HI],
  ])
    for (const [kind, t] of Object.entries(set))
      for (const channel of ['email', 'whatsapp', 'inapp'])
        db.run(
          'INSERT OR IGNORE INTO message_templates (kind, channel, language, subject, body) VALUES (?,?,?,?,?)',
          kind,
          channel,
          lang,
          channel === 'whatsapp' ? null : t.subject,
          t.body,
        );
}

export function fill(text, vars) {
  return String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) =>
    vars[k] == null ? '' : String(vars[k]),
  );
}

export function template(db, kind, channel, language) {
  return (
    db.get(
      'SELECT * FROM message_templates WHERE kind = ? AND channel = ? AND language = ?',
      kind,
      channel,
      language,
    ) ||
    db.get(
      "SELECT * FROM message_templates WHERE kind = ? AND channel = ? AND language = 'en'",
      kind,
      channel,
    )
  );
}
