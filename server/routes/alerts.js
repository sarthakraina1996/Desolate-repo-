import { audit, email, fail, getSettings, id, num, requireAdmin, str } from '../core.js';
import { deviceLabel } from '../services/devices.js';
import { isPushAddress, pushKeys } from '../services/alerts.js';
import { mailAccount, mailProblem, sendMail, setSecret } from '../services/mail.js';

const MAX_DEVICES = 10; // per person; the oldest makes room

// Alerts on people's phones and by email: each person's own choices, and the company mail account.
export default function alertRoutes(r, { db, alerts }) {
  // The caller's alert choices and the devices that get them.
  r.get('/alerts', (req, res) => {
    const account = mailAccount(db);
    res.json({
      publicKey: pushKeys(db).publicKey,
      devices: db
        .all('SELECT * FROM push_devices WHERE user_id = ? ORDER BY id DESC', req.user.id)
        // The end of the address is enough for a browser to recognise itself
        .map((d) => ({
          id: d.id,
          label: d.label,
          since: d.created_at,
          tail: d.endpoint.slice(-24),
        })),
      email: {
        address: req.user.email,
        on: Boolean(db.value('SELECT email_alerts FROM users WHERE id = ?', req.user.id)),
        // Whether emails go out at all: an account is set up and this isn't the sample company
        ready: Boolean(account?.on) && !getSettings(db).demo,
      },
    });
  });
  // Turns the caller's own email alerts on or off.
  r.put('/alerts', (req, res) => {
    db.run('UPDATE users SET email_alerts = ? WHERE id = ?', req.body.email ? 1 : 0, req.user.id);
    res.json({ ok: true });
  });
  // Sends the caller's alerts to this browser. A browser belongs to whoever is signed in on it.
  r.post('/alerts/devices', (req, res) => {
    const endpoint = str(req.body.endpoint, { required: true, max: 1000, name: 'Device address' });
    if (!isPushAddress(endpoint)) fail(400, "This browser's alert service is not supported");
    const p256dh = str(req.body.keys?.p256dh, { required: true, max: 200, name: 'Device key' });
    const auth = str(req.body.keys?.auth, { required: true, max: 100, name: 'Device key' });
    if (
      Buffer.from(p256dh, 'base64url').length !== 65 ||
      Buffer.from(auth, 'base64url').length < 16
    )
      fail(400, 'The device key is not valid');
    db.run(
      `INSERT INTO push_devices (user_id, endpoint, p256dh, auth, label) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
      req.user.id,
      endpoint,
      p256dh,
      auth,
      deviceLabel(req.get('user-agent')),
    );
    db.run(
      `DELETE FROM push_devices WHERE user_id = ? AND id NOT IN
      (SELECT id FROM push_devices WHERE user_id = ? ORDER BY id DESC LIMIT ${MAX_DEVICES})`,
      req.user.id,
      req.user.id,
    );
    res.json({ ok: true });
  });
  // Stops alerts on this browser, found by its address (turning them off, or signing out).
  r.post('/alerts/devices/forget', (req, res) => {
    db.run(
      'DELETE FROM push_devices WHERE endpoint = ? AND user_id = ?',
      String(req.body.endpoint || ''),
      req.user.id,
    );
    res.json({ ok: true });
  });
  // Stops alerts on another of the caller's devices.
  r.delete('/alerts/devices/:id', (req, res) => {
    db.run('DELETE FROM push_devices WHERE id = ? AND user_id = ?', id(req.params.id), req.user.id);
    res.json({ ok: true });
  });
  // Sends a test alert to the caller's own devices.
  r.post('/alerts/test', async (req, res) => {
    res.json(await alerts.test(req.user.id));
  });

  // ---------- company mail account (administrators only) ----------
  // The account as the form shows it; the password itself never leaves the server.
  r.get('/alerts/mail', (req, res) => {
    requireAdmin(req);
    const { password, ...account } = mailAccount(db) || {};
    res.json({
      account: { ...account, hasPassword: Boolean(password) },
      demo: Boolean(getSettings(db).demo),
      status: alerts.status,
    });
  });

  // Reads the form. A blank password keeps the saved one, but only for the same server and user:
  // otherwise someone could point the saved password at a server of their own.
  function readAccount(body) {
    const saved = mailAccount(db);
    const host = str(body.host, { required: true, max: 200, name: 'Mail server' }).toLowerCase();
    if (!/^[a-z0-9.-]+$/.test(host)) fail(400, 'Mail server should look like smtp.example.com');
    const port = num(body.port, { required: true, min: 1, max: 65535, int: true, name: 'Port' });
    const user = str(body.user, { max: 200, name: 'Username' });
    let password = String(body.password || '');
    if (!password && saved?.password) {
      if (saved.host !== host || saved.user !== user)
        fail(400, 'Enter the password again: the server or username changed');
      password = saved.password;
    }
    if (user && !password) fail(400, 'Password is required');
    const appUrl = str(body.appUrl, { required: true, max: 200, name: 'HRMS address' });
    if (!/^https?:\/\/[^\s/]+$/.test(appUrl.replace(/\/+$/, '')))
      fail(400, 'HRMS address should look like https://hrms.example.com');
    return {
      on: body.on !== false,
      host,
      port,
      user,
      password,
      from: email(body.from, { required: true }),
      appUrl: appUrl.replace(/\/+$/, ''),
    };
  }
  // Saves the account; alerts start from the next notification.
  r.put('/alerts/mail', (req, res) => {
    requireAdmin(req);
    const account = readAccount(req.body);
    setSecret(db, 'mail', account);
    Object.assign(alerts.status, { sentAt: null, failedAt: null, problem: null });
    audit(db, req.user, 'mail.update', 'settings', null, {
      on: account.on,
      host: account.host,
      from: account.from,
    });
    res.json({ ok: true });
  });
  // Tries the account as typed, before or after saving, with a message to one address.
  r.post('/alerts/mail/test', async (req, res) => {
    requireAdmin(req);
    const account = readAccount(req.body);
    const to = email(req.body.to, { required: true });
    try {
      await sendMail(account, {
        to,
        subject: 'Test email from BrainADZ HRMS',
        text: `Email alerts are working.\n\n${account.appUrl}`,
      });
    } catch (e) {
      fail(502, mailProblem(e, account));
    }
    res.json({ ok: true });
  });
}
