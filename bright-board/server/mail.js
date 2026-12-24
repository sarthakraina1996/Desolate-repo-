// Outgoing mail. "capture" stores messages in the local outbox (development and tests: nothing
// leaves the machine). "smtp" sends through a configured relay. "none" is a server without mail:
// people get activation secrets by hand instead of links. There is no other path.
import nodemailer from 'nodemailer';
import { randomId } from './security.js';
import { now } from './db.js';

export function createMailer(config, db) {
  const { transport, from, smtp } = config.mail;

  let last = null; // whether the last message went, for the server check; never what or to whom
  async function send(m) {
    try { const r = await post(m); last = { at: now(), ok: true }; return r; }
    catch (e) { if (e.code !== 'no_mail') last = { at: now(), ok: false, code: String(e.code || e.name).slice(0, 40) }; throw e; }
  }
  async function post({ to, subject, text, html }) {
    if (transport === 'none') throw Object.assign(new Error('This server has no mail set up.'), { code: 'no_mail' });
    if (transport === 'capture') {
      const id = randomId();
      db.prepare('INSERT INTO mail_outbox (id, to_address, subject, text_body, html_body, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, to, subject, text, html || null, now());
      return { id, transport };
    }
    if (transport === 'smtp') {
      if (!smtp.host) throw new Error('SMTP is not configured (BB_SMTP_HOST).');
      const t = nodemailer.createTransport({
        host: smtp.host, port: smtp.port, secure: smtp.secure,
        // A password never goes over an open line, even if the other side says it cannot do better.
        requireTLS: !smtp.secure && !!smtp.user && !smtp.plain,
        connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 60_000,
        auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
      });
      const info = await t.sendMail({ from, to, subject, text, html });
      return { id: info.messageId, transport };
    }
    throw new Error(`Unknown mail transport: ${transport}`);
  }

  // For a message that is a courtesy: the thing it tells of also shows in the app.
  const tell = async (m) => { if (transport !== 'none') await send(m); };
  return { send, tell, transport, on: transport !== 'none', last: () => last };
}

// Message templates. Plain, short and with no tracking.
export const templates = {
  code: (code, minutes) => ({
    subject: `${code} is your Bright Board sign-in code`,
    text: `Your Bright Board sign-in code is ${code}.\n\nIt expires in ${minutes} minutes and works once. If you did not ask for it, you can ignore this email.`,
  }),
  invitation: ({ name, org, role, link, days, owner }) => ({
    subject: owner ? `Set up ${org} on Bright Board` : `${org} invited you to Bright Board`,
    text: `Hello ${name},\n\n${owner ? `You have been designated the primary administrator for ${org}.` : `${org} has created a Bright Board ID for you (${role}).`}\n\nActivate it here: ${link}\n\nThis link works once and expires in ${days} days. You will confirm your email address with a one-time code before your account is activated.`,
  }),
  handover: ({ name, org, from }) => ({
    subject: `${from} wants to make you the owner of ${org} on Bright Board`,
    text: `Hello ${name},\n\n${from} has asked to hand over primary ownership of ${org} to you. Sign in to Bright Board, open Admin → Organisation and confirm with your two-step verification code to accept. The request expires in 72 hours. If you were not expecting this, decline it there.`,
  }),
  renewal: ({ name, org, days, until }) => ({
    subject: `Your Bright Board licence for ${org} ends in ${days} day${days === 1 ? '' : 's'}`,
    text: `Hello ${name},\n\nThe Bright Board licence for ${org} ends on ${until}. To renew it, contact BrainADZ and paste the new licence in Admin → Organisation.\n\nIf it ends, everyone keeps their boards and can go on opening, changing and exporting them.`,
  }),
  requestDecision: ({ org, approved }) => ({
    subject: approved ? `Your ${org} access is ready` : `Your ${org} access request`,
    text: approved
      ? `An administrator at ${org} approved your request. Sign in to Bright Board to continue.`
      : `An administrator at ${org} did not approve your access request. Contact your organisation if you think this is a mistake.`,
  }),
};
