// Sends what lands in the bell menu to people's phones (web push) and, when a company mail account
// is set up, by email. Each notification row counts its own tries per channel: 0 or more means
// still to send, NULL means done. So nothing is lost if the server restarts in between.
import * as webpush from 'web-push';
import { getSettings } from '../core.js';
import { getSecret, setSecret, mailAccount, mailProblem, sendMail } from './mail.js';

// Minutes after the notification at which each try goes out; after the last one we give up.
// Email waits a little first, so something already read in the app is not mailed as well.
const PUSH_TRIES = [0, 1, 10, 60];
const EMAIL_TRIES = [5, 15, 60, 240];
const AT_ONCE = 10; // push messages in flight together

// Push services of Chrome, Edge, Safari and Firefox. Browsers hand us the address to post to, so
// anything else is refused: the server must not be sent to addresses of someone's choosing.
const PUSH_HOSTS =
  /^(fcm\.googleapis\.com|jmt17\.google\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com)$/;
export function isPushAddress(endpoint) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.test(u.hostname);
  } catch {
    return false;
  }
}

// This server's own push identity, made once. Every phone's subscription is tied to it.
export function pushKeys(db) {
  let keys = getSecret(db, 'push');
  if (!keys) {
    keys = webpush.generateVAPIDKeys();
    setSecret(db, 'push', keys);
  }
  return keys;
}

// POSH matters are confidential: a lock screen or inbox only says that there is something to read.
const isPrivate = (n) => /^\/posh\b/.test(n.link || '');
const wording = (n) =>
  isPrivate(n) ? 'You have a confidential update. Open HRMS to read it.' : n.text;

const escapeHtml = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const clip = (s, max) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

// One email with everything a person has not read yet.
export function alertEmail(items, { name, appUrl }) {
  const url = (n) => `${appUrl}${n.link || '/'}`;
  const lines = items.map((n) => ({ text: wording(n), url: url(n) }));
  const subject =
    lines.length === 1 ? clip(lines[0].text, 110) : `${lines.length} updates in BrainADZ HRMS`;
  const foot =
    'You get these because email alerts are on. To turn them off, open HRMS, click your name, then Alerts.';
  const text = [
    `Hi ${name},`,
    '',
    ...lines.flatMap((l) => [`- ${l.text}`, `  ${l.url}`]),
    '',
    foot,
  ].join('\n');
  const html = `<div style="background:#f3f6fb;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#1b2848">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px">
<div style="font-size:20px;font-weight:bold;margin-bottom:16px"><span style="color:#1b2a7a">BrainADZ</span> <span style="color:#e31b3b">HRMS</span></div>
<p style="margin:0 0 12px;font-size:15px">Hi ${escapeHtml(name)},</p>
${lines
  .map(
    (l) =>
      `<div style="border-top:1px solid #e6ebf2;padding:14px 0;font-size:15px;line-height:1.5">${escapeHtml(l.text)}<br><a href="${escapeHtml(l.url)}" style="color:#1259cc;font-weight:bold;text-decoration:none">Open in HRMS</a></div>`,
  )
  .join('\n')}
<p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#5a687e">${escapeHtml(foot)}</p>
</div></div>`;
  return { subject, text, html };
}

// The sender. `send` and `mail` are replaced in tests; `flush` sends whatever is due now.
export function createAlerts(db, { send = webpush.sendNotification, mail = sendMail } = {}) {
  // How the last email went, shown to the administrator in Settings.
  const status = { sentAt: null, failedAt: null, problem: null };

  // Posts one message to one device. Returns 'ok', 'gone' (alerts were turned off there) or 'retry'.
  async function toDevice(device, message) {
    const { publicKey, privateKey } = pushKeys(db);
    const appUrl = mailAccount(db)?.appUrl || '';
    try {
      await send(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        JSON.stringify(message),
        {
          vapidDetails: {
            // Who runs this server, for the push service; it must be a real https address
            subject: appUrl.startsWith('https://') ? appUrl : 'https://brainadz.com',
            publicKey,
            privateKey,
          },
          TTL: 86400,
          urgency: 'high',
          timeout: 15000,
        },
      );
      return 'ok';
    } catch (e) {
      // 404 and 410: the subscription has ended. 400, 401 and 403: it belongs to other keys.
      return [400, 401, 403, 404, 410].includes(e.statusCode) ? 'gone' : 'retry';
    }
  }
  const forget = (device) => db.run('DELETE FROM push_devices WHERE id = ?', device.id);

  // Rows on a channel that are due, by how often they were tried and their age.
  const due = (col, tries) =>
    db.all(
      `SELECT * FROM notifications WHERE ${col} IS NOT NULL AND (${tries
        .map((m, i) => `(${col} = ${i} AND created_at <= datetime('now', '-${m} minutes'))`)
        .join(' OR ')}) ORDER BY id LIMIT 500`,
    );
  const done = (col, id) => db.run(`UPDATE notifications SET ${col} = NULL WHERE id = ?`, id);
  // Counts a failed try, giving up after the last one.
  const failed = (col, n, tries) =>
    db.run(
      `UPDATE notifications SET ${col} = ? WHERE id = ?`,
      n[col] + 1 < tries.length ? n[col] + 1 : null,
      n.id,
    );

  async function sendPushes() {
    // Nothing to do for people who already read it, left, or have no phone set up
    db.run(`UPDATE notifications SET push_tries = NULL WHERE push_tries IS NOT NULL AND (read = 1
      OR created_at < datetime('now', '-1 day')
      OR user_id NOT IN (SELECT d.user_id FROM push_devices d JOIN users u ON u.id = d.user_id AND u.active = 1))`);
    const rows = due('push_tries', PUSH_TRIES);
    for (let i = 0; i < rows.length; i += AT_ONCE) {
      await Promise.all(
        rows.slice(i, i + AT_ONCE).map(async (n) => {
          const message = {
            id: n.id,
            text: clip(wording(n), 300),
            link: n.link || '/',
            unread: db.value(
              'SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read = 0',
              n.user_id,
            ),
          };
          const devices = db.all('SELECT * FROM push_devices WHERE user_id = ?', n.user_id);
          const results = await Promise.all(devices.map((d) => toDevice(d, message)));
          devices.forEach((d, k) => results[k] === 'gone' && forget(d));
          if (results.includes('retry')) failed('push_tries', n, PUSH_TRIES);
          else done('push_tries', n.id);
        }),
      );
    }
  }

  async function sendEmails() {
    const account = mailAccount(db);
    // The sample company's people have made-up addresses on the real domain: never mail them
    if (!account?.on || getSettings(db).demo) {
      db.run('UPDATE notifications SET email_tries = NULL WHERE email_tries IS NOT NULL');
      return;
    }
    db.run(`UPDATE notifications SET email_tries = NULL WHERE email_tries IS NOT NULL AND (read = 1
      OR created_at < datetime('now', '-1 day')
      OR user_id NOT IN (SELECT id FROM users WHERE active = 1 AND email_alerts = 1))`);
    const people = [...new Set(due('email_tries', EMAIL_TRIES).map((n) => n.user_id))];
    for (const uid of people) {
      const user = db.get(
        `SELECT u.email, e.first_name FROM users u LEFT JOIN employees e ON e.id = u.employee_id
        WHERE u.id = ?`,
        uid,
      );
      // Everything still unread goes in the same email
      const rows = db.all(
        'SELECT * FROM notifications WHERE user_id = ? AND email_tries IS NOT NULL ORDER BY id',
        uid,
      );
      try {
        await mail(account, {
          to: user.email,
          ...alertEmail(rows, { name: user.first_name || 'there', appUrl: account.appUrl }),
        });
        rows.forEach((n) => done('email_tries', n.id));
        Object.assign(status, { sentAt: new Date().toISOString(), failedAt: null, problem: null });
      } catch (e) {
        rows.forEach((n) => failed('email_tries', n, EMAIL_TRIES));
        Object.assign(status, {
          failedAt: new Date().toISOString(),
          problem: mailProblem(e, account),
        });
        // A refused address is one person's problem; anything else would fail for everyone
        if (e.code !== 'EENVELOPE') break;
      }
    }
  }

  // Runs one round at a time; a notification that arrives meanwhile starts another.
  let running = null;
  let again = false;
  function flush() {
    again = true;
    running ??= (async () => {
      try {
        while (again) {
          again = false;
          await sendPushes();
          await sendEmails();
        }
      } finally {
        running = null;
      }
    })();
    return running;
  }
  const quietly = () =>
    flush().catch((e) => {
      if (db.raw.isOpen !== false) console.error('Sending alerts failed', e);
    });

  return {
    status,
    flush,
    // Sends new notifications as they are saved, and retries every minute.
    start() {
      let queued = false;
      db.onNotify = () => {
        if (queued) return;
        queued = true;
        // After the current request has finished its database work
        setImmediate(() => {
          queued = false;
          quietly();
        });
      };
      setInterval(quietly, 60000).unref();
      db.onNotify();
    },
    // A message to the caller's own devices, to check that alerts arrive.
    async test(userId) {
      const devices = db.all('SELECT * FROM push_devices WHERE user_id = ?', userId);
      const message = { text: 'Alerts are working on this device.', link: '/' };
      const results = await Promise.all(devices.map((d) => toDevice(d, message)));
      devices.forEach((d, k) => results[k] === 'gone' && forget(d));
      return { sent: results.filter((x) => x === 'ok').length, devices: devices.length };
    },
  };
}
