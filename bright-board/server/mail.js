// Outgoing mail. "capture" stores messages in the local outbox (development and tests: nothing
// leaves the machine). "smtp" sends through a configured relay. "none" is a server without mail:
// people get activation secrets by hand instead of links. There is no other path.
import nodemailer from 'nodemailer';
import { randomId } from './security.js';
import { now } from './db.js';

export function createMailer(config, db) {
  const { transport, from, smtp } = config.mail;

  async function send({ to, subject, text, html }) {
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
        auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
      });
      const info = await t.sendMail({ from, to, subject, text, html });
      return { id: info.messageId, transport };
    }
    throw new Error(`Unknown mail transport: ${transport}`);
  }

  // For a message that is a courtesy: the thing it tells of also shows in the app.
  const tell = async (m) => { if (transport !== 'none') await send(m); };
  return { send, tell, transport, on: transport !== 'none' };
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
  requestDecision: ({ org, approved }) => ({
    subject: approved ? `Your ${org} access is ready` : `Your ${org} access request`,
    text: approved
      ? `An administrator at ${org} approved your request. Sign in to Bright Board to continue.`
      : `An administrator at ${org} did not approve your access request. Contact your organisation if you think this is a mistake.`,
  }),
};
