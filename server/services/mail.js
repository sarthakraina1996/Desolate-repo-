// Company mail account: its settings, and sending through it. An administrator enters the account
// in Settings > Email Alerts. The password stays on the server and is never sent back to a browser.
import nodemailer from 'nodemailer';
import { json } from '../db.js';

// Values the server keeps to itself. The settings table can't hold them: HR's browser reads it.
export const getSecret = (db, key) =>
  json(db.value('SELECT value FROM secrets WHERE key = ?', key), null);
export function setSecret(db, key, value) {
  db.run(
    'INSERT INTO secrets (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    JSON.stringify(value),
  );
}

// { on, host, port, user, password, from, appUrl }, or null before it is set up.
export const mailAccount = (db) => getSecret(db, 'mail');

// Plain-English reason a mail server refused, for the person setting it up.
export function mailProblem(err, account) {
  if (err.code === 'EAUTH')
    return 'The mail server did not accept this username or password. Google and Microsoft accounts often need an app password instead of the usual one.';
  if (
    ['EDNS', 'ENOTFOUND', 'ECONNECTION', 'ESOCKET', 'ETIMEDOUT', 'ECONNREFUSED'].includes(err.code)
  )
    return `Could not reach ${account.host} on port ${account.port}. Check the server name and port, and that this server may connect out to it.`;
  if (err.code === 'ETLS')
    return `${account.host} does not offer a secure connection on port ${account.port}.`;
  if (err.code === 'EENVELOPE')
    return 'The mail server refused the sender or the recipient address.';
  return `The mail server answered: ${String(err.response || err.message).slice(0, 200)}`;
}

// Sends one message. The connection is always encrypted when a password is used.
export async function sendMail(account, { to, subject, text, html }) {
  const transport = nodemailer.createTransport({
    host: account.host,
    port: account.port,
    secure: account.port === 465,
    requireTLS: account.port !== 465 && Boolean(account.password),
    auth: account.password ? { user: account.user, pass: account.password } : undefined,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
  try {
    await transport.sendMail({
      from: { name: 'BrainADZ HRMS', address: account.from },
      to,
      subject,
      text,
      html,
      headers: { 'Auto-Submitted': 'auto-generated' }, // keeps out-of-office replies away
    });
  } finally {
    transport.close();
  }
}
