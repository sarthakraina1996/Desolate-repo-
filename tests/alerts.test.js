import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import net from 'node:net';
import { boot, client, as } from './helpers.js';
import { notifyUsers, setSetting } from '../server/core.js';
import { isPushAddress } from '../server/services/alerts.js';

// Stand-ins for the push service and the mail server; each test sets how they answer.
const pushes = [];
const mails = [];
let pushFails = null;
let mailFails = null;
let ctx;
before(async () => {
  ctx = await boot({
    alertOptions: {
      send: async (sub, body, opts) => {
        if (pushFails) throw Object.assign(new Error('push'), { statusCode: pushFails });
        pushes.push({ endpoint: sub.endpoint, ...JSON.parse(body), vapid: opts.vapidDetails });
      },
      mail: async (_account, m) => {
        if (mailFails) throw Object.assign(new Error('mail'), { code: mailFails });
        mails.push(m);
      },
    },
  });
});
after(async () => {
  await ctx.close();
});

const EMP = 'aarav.mehta@brainadz.com';
const OTHER = 'vikram.patel@brainadz.com';
const HR = 'priya.sharma@brainadz.com';
const CEO = 'rajiv.malhotra@brainadz.com';
const uid = (email) => ctx.db.value('SELECT id FROM users WHERE email = ?', email);
// A browser's subscription, with real key sizes
const phone = (n) => {
  const ecdh = crypto.createECDH('prime256v1');
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${n}-${'x'.repeat(30)}`,
    keys: {
      p256dh: ecdh.generateKeys('base64url'),
      auth: crypto.randomBytes(16).toString('base64url'),
    },
  };
};
const reset = () => {
  pushes.length = 0;
  mails.length = 0;
  pushFails = null;
  mailFails = null;
  ctx.db.run('UPDATE notifications SET push_tries = NULL, email_tries = NULL');
};
// Makes every waiting notification look older, so its next try is due
const age = (minutes) =>
  ctx.db.run(
    `UPDATE notifications SET created_at = datetime('now', '-${minutes} minutes')
    WHERE push_tries IS NOT NULL OR email_tries IS NOT NULL`,
  );
const MAIL = {
  host: 'smtp.example.com',
  port: 465,
  user: 'hr@example.com',
  password: 'secret-app-pass',
  from: 'hr@example.com',
  appUrl: 'https://hrms.example.com/',
};

test('only real push services are accepted as a device address', async () => {
  for (const ok of [
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://web.push.apple.com/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-pn1p.notify.windows.com/w/?token=abc',
  ])
    assert.ok(isPushAddress(ok), ok);
  for (const bad of [
    'http://fcm.googleapis.com/x',
    'https://fcm.googleapis.com.evil.com/x',
    'https://evilpush.apple.com/x',
    'https://fcm.googleapis.com:8443/x',
    'https://127.0.0.1/x',
    'nonsense',
  ])
    assert.ok(!isPushAddress(bad), bad);
  const emp = await as(ctx.base, EMP);
  const bad = { ...phone(1), endpoint: 'https://127.0.0.1/admin' };
  assert.equal((await emp.post('/alerts/devices', bad)).status, 400);
  assert.equal((await client(ctx.base).get('/alerts')).status, 401);
});

test('a notification reaches the phone, with its link', async () => {
  reset();
  const emp = await as(ctx.base, EMP);
  const mine = phone('aarav');
  assert.equal((await emp.post('/alerts/devices', mine)).status, 200);
  const { body } = await emp.get('/alerts');
  assert.equal(body.devices.length, 1);
  assert.ok(mine.endpoint.endsWith(body.devices[0].tail));
  assert.ok(body.publicKey);
  assert.ok(!JSON.stringify(body).includes('privateKey'));

  // Rejecting a claim notifies the employee; nobody else has a phone set up
  const { id } = (await emp.post('/payroll/adjustments', { amount: 900, note: 'Cab' })).body;
  const hr = await as(ctx.base, HR);
  await hr.put(`/payroll/adjustments/${id}`, { status: 'Rejected', note: 'No bill' });
  await ctx.alerts.flush();
  const got = pushes.filter((p) => /rejected: No bill/.test(p.text));
  assert.equal(got.length, 1);
  assert.equal(got[0].endpoint, mine.endpoint);
  assert.equal(got[0].link, '/my?tab=payslips');
  assert.ok(got[0].unread >= 1);
  await ctx.alerts.flush();
  assert.equal(pushes.filter((p) => /No bill/.test(p.text)).length, 1, 'sent once');
  assert.deepEqual((await emp.post('/alerts/test')).body, { sent: 1, devices: 1 });
});

test('POSH matters never show their details on a phone or in an email', async () => {
  reset();
  notifyUsers(ctx.db, [uid(EMP)], 'Your POSH complaint PC-1 is now: Under inquiry', '/posh');
  await ctx.alerts.flush();
  assert.equal(pushes.length, 1);
  assert.ok(!/POSH|complaint|PC-1/i.test(pushes[0].text));
});

test('a busy push service is tried again; a phone that turned alerts off is forgotten', async () => {
  reset();
  pushFails = 503;
  notifyUsers(ctx.db, [uid(EMP)], 'Try me again', '/my');
  await ctx.alerts.flush();
  pushFails = null;
  await ctx.alerts.flush();
  assert.equal(pushes.length, 0, 'waits a minute first');
  age(2);
  await ctx.alerts.flush();
  assert.equal(pushes.length, 1);

  pushFails = 410;
  notifyUsers(ctx.db, [uid(EMP)], 'Gone', '/my');
  await ctx.alerts.flush();
  assert.equal(ctx.db.value('SELECT COUNT(*) FROM push_devices WHERE user_id = ?', uid(EMP)), 0);
});

test('a phone follows whoever signs in on it, and stops at sign-out or a password change', async () => {
  reset();
  const shared = phone('shared');
  const a = await as(ctx.base, EMP);
  const b = await as(ctx.base, OTHER);
  await a.post('/alerts/devices', shared);
  await b.post('/alerts/devices', shared);
  const owner = () =>
    ctx.db.value('SELECT user_id FROM push_devices WHERE endpoint = ?', shared.endpoint);
  assert.equal(owner(), uid(OTHER));
  // Someone else can't remove it, by address or by number
  await a.post('/alerts/devices/forget', { endpoint: shared.endpoint });
  const { devices } = (await b.get('/alerts')).body;
  await a.del(`/alerts/devices/${devices[0].id}`);
  assert.equal(owner(), uid(OTHER));
  await b.post('/alerts/devices/forget', { endpoint: shared.endpoint });
  assert.equal(owner(), undefined);

  await b.post('/alerts/devices', shared);
  const hr = await as(ctx.base, HR);
  await hr.post(`/users/${uid(OTHER)}/reset`);
  assert.equal(owner(), undefined);
});

test('only an administrator sets up the mail account, and its password is never shown', async () => {
  const hr = await as(ctx.base, HR);
  assert.equal((await hr.get('/alerts/mail')).status, 403);
  assert.equal((await hr.put('/alerts/mail', MAIL)).status, 403);
  assert.equal((await hr.post('/alerts/mail/test', { ...MAIL, to: HR })).status, 403);
  const ceo = await as(ctx.base, CEO);
  assert.equal((await ceo.put('/alerts/mail', MAIL)).status, 200);
  const shown = await ceo.get('/alerts/mail');
  assert.equal(shown.body.account.hasPassword, true);
  assert.equal(shown.body.account.appUrl, 'https://hrms.example.com');
  for (const p of ['/alerts/mail', '/alerts', '/settings', '/audit'])
    assert.ok(!JSON.stringify((await ceo.get(p)).body).includes(MAIL.password), p);
  // A blank password keeps the saved one, but not for another server
  assert.equal((await ceo.put('/alerts/mail', { ...MAIL, password: '' })).status, 200);
  const moved = { ...MAIL, password: '', host: 'smtp.evil.com' };
  assert.equal((await ceo.put('/alerts/mail', moved)).status, 400);
  assert.equal((await ceo.post('/alerts/mail/test', { ...moved, to: CEO })).status, 400);
});

test('emails: never for the sample company, then bundled, only what is unread, and by choice', async () => {
  reset();
  const id = uid(EMP);
  notifyUsers(ctx.db, [id], 'Sample company', '/my');
  age(10);
  await ctx.alerts.flush();
  assert.equal(mails.length, 0, 'the sample company is never mailed');

  setSetting(ctx.db, 'demo', false);
  notifyUsers(ctx.db, [id], 'Leave <approved> & done', '/leave');
  await ctx.alerts.flush();
  assert.equal(mails.length, 0, 'waits a few minutes');
  notifyUsers(ctx.db, [id], 'Payslip ready', '/my?tab=payslips');
  notifyUsers(ctx.db, [id], 'Already seen', '/my');
  ctx.db.run("UPDATE notifications SET read = 1 WHERE text = 'Already seen'");
  age(6);
  await ctx.alerts.flush();
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, EMP);
  assert.equal(mails[0].subject, '2 updates in BrainADZ HRMS');
  assert.ok(mails[0].html.includes('Leave &lt;approved&gt; &amp; done'));
  assert.ok(mails[0].text.includes('https://hrms.example.com/my?tab=payslips'));
  assert.ok(!mails[0].text.includes('Already seen'));

  // A failed email is kept for later, and the administrator is told why
  reset();
  mailFails = 'EAUTH';
  notifyUsers(ctx.db, [id], 'Later', '/my');
  age(6);
  await ctx.alerts.flush();
  const ceo = await as(ctx.base, CEO);
  assert.match((await ceo.get('/alerts/mail')).body.status.problem, /username or password/);
  mailFails = null;
  age(16);
  await ctx.alerts.flush();
  assert.deepEqual(
    mails.filter((m) => m.to === EMP).map((m) => m.subject),
    ['Later'],
  );

  // Switched off by the person
  reset();
  const emp = await as(ctx.base, EMP);
  await emp.put('/alerts', { email: false });
  notifyUsers(ctx.db, [id], 'Not wanted', '/my');
  age(6);
  await ctx.alerts.flush();
  assert.equal(mails.length, 0);
});

test('the test email really talks to the mail server, and explains a wrong password', async () => {
  // A tiny mail server that accepts mail without a password
  let received = '';
  const server = net.createServer((s) => {
    let body = false;
    s.write('220 test\r\n');
    s.on('error', () => {});
    s.on('data', (d) => {
      const t = d.toString();
      received += t;
      if (body) {
        if (t.includes('\r\n.\r\n')) {
          body = false;
          s.write('250 ok\r\n');
        }
      } else if (/^EHLO/i.test(t)) s.write('250 test\r\n');
      else if (/^DATA/i.test(t)) {
        body = true;
        s.write('354 go\r\n');
      } else s.write('250 ok\r\n');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const ceo = await as(ctx.base, CEO);
  const local = { ...MAIL, host: '127.0.0.1', port, user: '', password: '' };
  ctx.db.run("DELETE FROM secrets WHERE key = 'mail'");
  assert.equal(
    (await ceo.post('/alerts/mail/test', { ...local, to: 'me@example.com' })).status,
    200,
  );
  assert.match(received, /RCPT TO:<me@example.com>/);
  assert.match(received, /Email alerts are working/);
  // With a password but no encryption on offer, nothing secret is sent
  received = '';
  const r = await ceo.post('/alerts/mail/test', {
    ...local,
    user: 'hr',
    password: 'plain-secret',
    to: 'me@example.com',
  });
  assert.equal(r.status, 502);
  assert.ok(!received.includes(Buffer.from('plain-secret').toString('base64')));
  assert.ok(!received.includes('AUTH'));
  await new Promise((resolve) => server.close(resolve));
});
