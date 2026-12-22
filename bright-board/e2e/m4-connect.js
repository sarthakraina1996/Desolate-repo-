// Connections to other systems in the browser, against fakes: class lists previewed and applied,
// a signed notice, a report key, and a person's calendar address. No real system is used.
import path from 'node:path';
import { chromium, startServer, out } from './harness.js';
import { fakeSchool } from '../tests/fake-school.js';
import { totp } from '../server/security.js';

const S = fakeSchool();
const srv = await startServer('connect', {}, { fetchImpl: S.fetch });
const step = (t, f) => srv.step(t, f);
const { accounts, db } = srv.app.locals;
const must = (c, m) => { if (!c) throw new Error(m); };
const browser = await chromium.launch();
const email = 'owner@connect.test'; S.users.s3[2] = email;
await accounts.bootstrapOwner({ orgCode: 'connect', orgName: 'Riverside School', kind: 'both', ownerName: 'Asha Verma', ownerEmail: email });
const page = await (await browser.newContext({ viewport: { width: 1366, height: 860 } })).newPage();
srv.page = page; page.setDefaultTimeout(8000);
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const shot = (n) => page.waitForTimeout(250).then(() => page.screenshot({ path: path.join(out, n) }));

await step('an administrator opens Connections', async () => {
  await page.goto(await srv.linkFor(email));
  await page.getByLabel('Confirm the invited email address').fill(email);
  await page.getByRole('button', { name: 'Send a one-time code' }).click();
  await page.getByLabel('Six-digit code').fill(await srv.codeFor(email));
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Six-digit code').fill(totp((await page.getByTestId('mfa-secret').textContent()).replace(/\s/g, '')));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await page.getByRole('button', { name: /saved them/ }).click();
  await page.getByRole('button', { name: 'Set up display' }).click();
  await page.getByLabel('Diagonal').selectOption('laptop');
  await page.getByRole('button', { name: 'Open Bright Board' }).click();
  await page.getByRole('button', { name: 'Admin' }).click();
  await page.getByRole('tab', { name: 'Connections' }).click();
  await page.getByRole('heading', { name: 'Keys for reports' }).waitFor();
  must(S.log.length === 0, 'something was contacted');
});
await step('a private address is refused in plain words', async () => {
  await page.getByRole('button', { name: /Class lists from Moodle/ }).click();
  await page.getByLabel('Name').fill('Inside');
  await page.getByLabel('Moodle address').fill('https://10.0.0.4');
  await page.getByLabel('Web service token').fill('x');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText(/inside a private network/).waitFor();
  await page.getByRole('button', { name: 'Cancel' }).click();
});
await step('OneRoster classes are read and a preview shows who is added, moved or left alone', async () => {
  await page.getByRole('button', { name: /Class lists by OneRoster/ }).click();
  await page.getByLabel('Name').fill('School LMS');
  await page.getByLabel('OneRoster address').fill('https://lms.example.com/ims/oneroster/v1p1');
  await page.getByLabel('Sign-in address').fill('https://lms.example.com/token');
  await page.getByLabel('Client ID').fill('cid');
  await page.getByLabel('Client secret').fill('csecret');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('heading', { name: 'School LMS: class lists' }).waitFor();
  await page.getByLabel('Search classes').fill('science');
  await page.getByLabel(/^Science 7A/).check();
  await page.getByLabel(/^Science 7B/).check();
  await page.getByLabel('Name for Science 7A in Bright Board').fill('7 Red');
  await page.getByRole('button', { name: 'See what would change' }).click();
  const t = page.getByTestId('roster-preview');
  await t.getByText('An administrator is never changed by a class list').waitFor();
  must(await t.locator('tbody tr').count() === 5, 'rows');
  must(db.prepare('SELECT COUNT(*) n FROM users').get().n === 1, 'the preview changed something');
  await shot('m4-connect-01-preview.png');
});
await step('only the people left ticked are added, and one without an email gets a secret to hand over', async () => {
  await page.getByLabel('Include Tara Nair').uncheck();
  await page.getByRole('button', { name: 'Apply to 3 people' }).click();
  await page.getByText('3 done').waitFor();
  must(await page.locator('table code').count() === 2, 'two people have no email');
  await page.getByRole('button', { name: 'Done' }).click();
  const rows = db.prepare('SELECT member_id m, group_name g, role r FROM users WHERE is_owner = 0 ORDER BY member_id').all();
  must(rows.length === 3 && rows.every((r) => r.g === '7 Red' && r.r === 'student'), JSON.stringify(rows));
  await page.getByTestId('connection').getByText('Working').waitFor();
});
await step('a webhook shows its secret once and a test notice arrives signed', async () => {
  await page.getByRole('button', { name: /Tell another system/ }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Payroll');
  await page.getByLabel('Send notices to').fill('https://erp.example.com/in');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  must((await page.getByTestId('once').inputValue()).startsWith('whsec_'), 'no secret');
  await page.getByRole('button', { name: 'I have saved it' }).click();
  await page.getByRole('button', { name: 'Send a test' }).click();
  await page.getByText(/Delivered ·/).waitFor();
  must(S.hooks.length === 1 && S.hooks[0].headers['webhook-signature'].startsWith('v1,'), 'not signed');
});
await step('a report key is shown once, works, and stops when revoked', async () => {
  await page.getByRole('button', { name: 'New key' }).click();
  const key = await page.getByTestId('once').inputValue();
  const ask = async () => (await fetch(`${srv.base}/api/data/v1/attendance`, { headers: { authorization: `Bearer ${key}` } })).status;
  must(await ask() === 200, 'key refused');
  await page.getByRole('button', { name: 'I have saved it' }).click();
  await shot('m4-connect-02-connections.png');
  await page.getByRole('button', { name: 'Revoke' }).click();
  await page.getByText('Key revoked. It stopped working now.').last().waitFor();
  must(await ask() === 401, 'revoked key still works');
});
await step('anyone can put their sessions in their own calendar', async () => {
  await page.getByRole('button', { name: 'Bright Board home' }).click();
  await page.getByRole('button', { name: 'Live', exact: true }).click();
  await page.getByRole('button', { name: 'Add to your calendar' }).click();
  await page.getByRole('button', { name: 'Make my address' }).click();
  const url = await page.getByTestId('once').inputValue();
  must((await (await fetch(url)).text()).startsWith('BEGIN:VCALENDAR'), 'no calendar');
  await shot('m4-connect-03-calendar.png');
  await page.getByRole('button', { name: 'Turn off' }).click();
  await page.getByText('You have no calendar address yet.').waitFor();
  must((await fetch(url)).status === 404, 'still served');
  must(errors.length === 0, errors.join('; '));
});
await browser.close();
srv.finish('m4-connect-results.json');
