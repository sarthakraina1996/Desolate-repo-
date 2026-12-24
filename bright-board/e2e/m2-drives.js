// Google Drive and OneDrive in the browser, against a fake drive (no real account is used): the
// consent screen is answered by the test, everything after it is the app's own code.
import path from 'node:path';
import { chromium, out, startServer, teacherPage } from './harness.js';
import { fakeDrives } from '../tests/fake-drives.js';

const S = fakeDrives();
const srv = await startServer('drives', { BB_DRIVE_GOOGLE_CLIENT_ID: 'gid', BB_DRIVE_GOOGLE_CLIENT_SECRET: 'gs', BB_DRIVE_MICROSOFT_CLIENT_ID: 'mid', BB_DRIVE_MICROSOFT_CLIENT_SECRET: 'ms' }, { fetchImpl: (u, o) => S.fetch(u, o) });
const browser = await chromium.launch();
const { ctx, page } = await teacherPage(srv, browser);
srv.page = page; page.setDefaultTimeout(8000);
const step = (t, f) => srv.step(t, f);
const must = (c, m) => { if (!c) throw new Error(m); };
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
let consent = 'allow'; const asked = [];
for (const host of ['https://accounts.google.com/**', 'https://login.microsoftonline.com/**']) await ctx.route(host, (route) => {
  const u = new URL(route.request().url()); asked.push(u);
  const back = new URL(u.searchParams.get('redirect_uri')); back.search = new URLSearchParams({ state: u.searchParams.get('state'), ...(consent === 'allow' ? { code: 'c1' } : { error: 'access_denied' }) });
  return route.fulfill({ status: 302, headers: { location: back.toString() } });
});
const shot = (n) => page.screenshot({ path: path.join(out, n) });
const files = () => [...S.files.values()];
const draw = async (x) => { const b = await page.locator('.pane-body, svg.ink').first().boundingBox(); await page.mouse.move(b.x + x, b.y + 120); await page.mouse.down(); await page.mouse.move(b.x + x + 90, b.y + 190, { steps: 6 }); await page.mouse.up(); };
const row = (d) => page.getByTestId(`drive-${d}`);
const openSave = () => page.getByRole('button', { name: 'Save session' }).first().click();
const until = async (f, what) => { for (let i = 0; i < 80; i++) { if (await f()) return; await page.waitForTimeout(100); } throw new Error(`Never happened: ${what}`); };

await step('nothing goes to a drive until a person connects one and chooses the board', async () => {
  await page.getByRole('button', { name: /New board/ }).click();
  await page.locator('svg.ink').first().waitFor();
  await draw(150);
  await openSave();
  await row('google').getByText('Optional · only the boards you choose').waitFor();
  must(S.log.length === 0, 'a drive was contacted');
});
await step('declining on the consent screen comes back to the board with a plain message', async () => {
  consent = 'deny';
  await row('google').getByRole('button', { name: 'Connect' }).click();
  await page.getByText('The drive was not connected.').last().waitFor();
  await page.getByRole('heading', { name: 'Save session' }).waitFor();
  must(/^\/board\/[^?]+$/.test(new URL(page.url()).pathname + new URL(page.url()).search), page.url());
});
await step('connecting asks only for files this app makes, then the board is saved there', async () => {
  consent = 'allow';
  await row('google').getByRole('button', { name: 'Connect' }).click();
  await row('google').getByText('asha@gmail.test').waitFor();
  must(asked.at(-1).searchParams.get('scope') === 'https://www.googleapis.com/auth/drive.file', 'scope too wide');
  must(files().length === 0, 'connecting alone must not upload');
  await row('google').getByRole('button', { name: 'Save here' }).click();
  await row('google').getByText(/saved/).waitFor();
  must(files().length === 1 && files()[0].data.subarray(0, 2).toString() === 'PK', 'no package in the drive');
  await shot('m2-drives-01-saved.png');
});
await step('a copy changed elsewhere is never replaced without asking', async () => {
  const f = files()[0]; f.rev++; const theirs = f.data;
  await row('google').getByRole('button', { name: 'Save again' }).click();
  await page.getByText(/was changed elsewhere/).waitFor();
  must(f.data === theirs, 'it was replaced');
  await shot('m2-drives-02-changed.png');
  await page.getByRole('button', { name: 'Save as a new file' }).click();
  await until(() => files().length === 2, 'second file');
  await page.getByText(/was changed elsewhere/).waitFor({ state: 'detached' });
});
await step('a board set to stay up to date is saved when it is closed, through a dropped connection', async () => {
  await row('google').getByLabel(/Keep this board/).check();
  await page.getByRole('button', { name: 'Back to board' }).click();
  await draw(320);
  const before = files()[1].rev; let drops = 2;
  S.fail = (m, u) => (u.pathname.startsWith('/up/') && drops-- > 0 ? 'network' : null);
  await page.getByRole('button', { name: 'Bright Board home' }).first().click();
  await until(() => files()[1].rev > before, 'backup on close');
  S.fail = null;
  await page.locator('.sync-chip.sync-synced', { hasText: 'Google Drive' }).waitFor();
});
await step('opening it from the drive on the home screen brings the board back, ink and all', async () => {
  await page.getByRole('button', { name: 'My boards' }).click(); await page.getByRole('button', { name: 'Your drives' }).click();
  const list = page.getByTestId('drive-files');
  await list.getByRole('button').first().waitFor();
  must(await list.getByRole('button').count() === 2, 'expected two files');
  await shot('m2-drives-03-open.png');
  await list.getByRole('button').first().click();
  await page.locator('svg.ink > g > path[fill]:not(.live)').nth(1).waitFor();
});
await step('OneDrive, chosen for new boards, gets the next board and only that one', async () => {
  await page.getByRole('button', { name: 'Bright Board home' }).first().click();
  await page.getByRole('button', { name: 'My boards' }).click(); await page.getByRole('button', { name: 'Your drives' }).click();
  await page.getByRole('button', { name: 'OneDrive', exact: true }).click();
  await page.getByRole('button', { name: 'Connect OneDrive' }).click();
  await page.getByText('Connected as asha@gmail.test').waitFor();
  must(asked.at(-1).searchParams.get('scope').endsWith('Files.ReadWrite.AppFolder'), 'scope');
  await page.getByLabel(/Keep a copy of every new board in OneDrive/).check();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  must(!files().some((f) => f.svc === 'microsoft'), 'existing boards were uploaded');
  await page.getByRole('button', { name: /New board/ }).click();
  await page.locator('svg.ink').first().waitFor();
  await draw(200);
  await page.getByRole('button', { name: 'Bright Board home' }).first().click();
  await until(() => files().filter((f) => f.svc === 'microsoft').length === 1, 'OneDrive copy');
});
await step('disconnecting forgets the account and leaves the files', async () => {
  await page.getByRole('button', { name: 'My boards' }).click(); await page.getByRole('button', { name: 'Your drives' }).click();
  await page.getByRole('button', { name: 'Google Drive', exact: true }).click();
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await page.getByRole('button', { name: 'Connect Google Drive' }).waitFor();
  must(S.revoked.length === 1 && files().filter((f) => f.svc === 'google').length === 2, 'revoked or files');
  await page.setViewportSize({ width: 390, height: 844 });
  await shot('m2-drives-04-narrow.png');
  must(errors.length === 0, errors.join('; '));
});
await browser.close();
srv.finish('m2-drives-results.json');
