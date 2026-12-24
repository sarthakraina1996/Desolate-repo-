// Browser check for 0.25: who a session is for and who is told; recording the board without a
// class and sending it by WhatsApp and email; going live to YouTube’s kind of address and into a
// window for a call. Nothing leaves this computer: mail is captured, WhatsApp pages are answered
// here, a small FFmpeg stand-in plays the place streamed to, and the camera is Chromium’s fake one.
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m9-live-more.js
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chromium, startServer, teacherPage, memberPage, out } from './harness.js';
import { toolbar, openTools } from './toolbar.js';
import { freePort } from './port.js';

toolbar.mode = 'simple';
const srv = await startServer('livemore', { BB_STREAM_PRIVATE: 'true' });
const step = (t, fn) => srv.step(t, fn);
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const HAS = /libx264/.test(spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout || '');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-e2e-live-')), db = srv.app.locals.db;
const errors = [], KEY = 'e2e-SECRET-key';
const until = async (f, ms = 20_000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`waited too long for ${f}`); await new Promise((r) => { setTimeout(r, 100); }); } };

try {
  let t, asha, ben, cara, ctx;
  const btn = (name, o = {}) => t.getByRole('button', { name, ...o });
  const dlg = (name) => t.getByRole('dialog', { name });
  const shot = (p, name) => p.screenshot({ path: path.join(out, `m9-live-${name}.png`) });
  const told = (p) => p.getByTestId('told-card');
  const draw = async (y) => { const b = await t.locator('.surface').first().boundingBox(); await t.mouse.move(b.x + 260, b.y + y); await t.mouse.down(); for (let i = 1; i <= 10; i++) await t.mouse.move(b.x + 260 + i * 40, b.y + y + i * 6); await t.mouse.up(); };
  const waited = []; // the WhatsApp pages asked for, answered here

  await step('A teacher and three students', async () => {
    ({ page: t, ctx } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } })); srv.page = t;
    await ctx.route('https://wa.me/**', (r) => { waited.push(r.request().url()); return r.fulfill({ body: 'WhatsApp stand-in' }); });
    ({ page: asha } = await memberPage(srv, browser, { email: 'asha@e2e.test', displayName: 'Asha Iyer', memberId: 'S-01', group: '7A' }));
    ({ page: ben } = await memberPage(srv, browser, { email: 'ben@e2e.test', displayName: 'Ben Das', memberId: 'S-02', group: '7A' }));
    ({ page: cara } = await memberPage(srv, browser, { email: 'cara@e2e.test', displayName: 'Cara Roy', memberId: 'S-03', group: '8B' }));
    db.prepare("UPDATE users SET phone = '+919876543210' WHERE email = 'asha@e2e.test'").run();
    for (const [p, n] of [[t, 'teacher'], [asha, 'asha'], [ben, 'ben'], [cara, 'cara']]) p.setDefaultTimeout(9000), p.on('pageerror', (e) => { errors.push(`${n}: ${e.message}`); });
  });

  await step('A new session asks one question, who it is for, and tells them', async () => {
    await t.goto(`${srv.base}/live`); await btn('New session').click();
    const d = dlg('New live session');
    await d.getByRole('textbox', { name: 'Title' }).fill('Fractions');
    await d.getByRole('button', { name: /^7A\s*1?/ }).waitFor();
    assert.equal(await d.getByRole('button', { name: 'Whole class' }).getAttribute('aria-pressed'), 'true');
    assert.equal(await d.getByLabel(/Waiting room/).isVisible(), false, 'room rules are out of the way');
    await btn('Create session').click(); await d.getByText('Choose a class or team.').waitFor();
    await d.locator('.as-chip', { hasText: '7A' }).click();
    await d.getByText('2 people see it').waitFor(); await d.getByTestId('tell-email').check(); await shot(t, '01-who');
    await btn('Create session').click();
    const r = dlg('Fractions'); await r.getByText('2 people see it on their start page').waitFor(); await r.getByText('2 emails on the way').waitFor();
    await srv.app.locals.notices.settled();
    assert.deepEqual((await srv.mailbox()).filter((m) => /Fractions/.test(m.subject)).map((m) => m.to).sort(), ['asha@e2e.test', 'ben@e2e.test']);
  });

  await step('WhatsApp: one message to the group, or each in turn; a missing number can be typed', async () => {
    await btn('Send on WhatsApp').click(); const w = t.getByTestId('whatsapp-list');
    await w.getByText(/Join: http/).waitFor(); await w.getByText('+91 98765 43210').waitFor();
    assert.match(await w.getByTestId('wa-group').getAttribute('href'), /^https:\/\/wa\.me\/\?text=Fractions/);
    assert.match(await w.getByTestId('wa-next').getAttribute('href'), /^https:\/\/wa\.me\/919876543210\?text=/);
    await w.getByLabel('Mobile number of Ben Das').fill('12'); await w.getByRole('button', { name: 'Save' }).click(); await w.getByRole('alert').waitFor();
    await w.getByLabel('Mobile number of Ben Das').fill('98765 43211'); await w.getByRole('button', { name: 'Save' }).click(); await w.getByText('+91 98765 43211').waitFor();
    const pop = ctx.waitForEvent('page'); await w.getByTestId('wa-next').click(); await (await pop).close();
    await w.getByText('Opened').first().waitFor(); assert.match(await w.getByTestId('wa-next').innerText(), /Next: Ben Das/);
    assert.equal(waited.length, 1); await shot(t, '02-whatsapp'); await btn('Done', { exact: true }).click();
  });

  await step('The students find it on their start page, others do not; OK puts it away', async () => {
    for (const p of [asha, cara]) { await p.goto(srv.base); await p.locator('.start').first().waitFor(); }
    await told(asha).getByText('Fractions').waitFor(); await asha.getByText(/Meera Rao invited you/).waitFor(); await shot(asha, '03-told');
    assert.equal(await told(cara).count(), 0);
    await told(asha).getByRole('button', { name: 'OK' }).click(); assert.equal(await told(asha).count(), 0);
    await asha.reload(); await asha.locator('.start').first().waitFor(); await asha.waitForTimeout(400); assert.equal(await told(asha).count(), 0);
  });

  await step('The next session starts with the same class; some students can be picked instead', async () => {
    await btn('New session').click(); const d = dlg('New live session');
    await d.getByRole('textbox', { name: 'Title' }).fill('Extra help');
    await until(async () => await d.locator('.as-chip', { hasText: '7A' }).getAttribute('aria-pressed') === 'true');
    await d.getByRole('button', { name: 'Some people' }).click(); await d.getByRole('checkbox', { name: /Asha Iyer/ }).check();
    assert.equal(await d.getByRole('checkbox', { name: /Cara Roy/ }).count(), 0, 'the class first');
    await d.getByLabel('Find a name').fill('car'); await d.getByRole('checkbox', { name: /Cara Roy/ }).check(); await d.getByText('2 chosen').waitFor(); await shot(t, '04-some');
    await d.getByLabel('Starts').fill('2031-02-03T09:30'); await btn('Create session').click(); await dlg('Extra help').getByText('2 people see it').waitFor(); await btn('Done', { exact: true }).click();
    await cara.reload(); await told(cara).getByText('Extra help').waitFor(); assert.match(await told(cara).innerText(), /February 3/);
    await ben.goto(srv.base); await told(ben).getByText('Fractions').waitFor(); assert.equal(await told(ben).count(), 1);
  });

  await step('A new time is told, a reminder is one press, and a cancelled session says so', async () => {
    const row = t.locator('.live-list .listrow', { hasText: 'Extra help' }); await row.getByRole('button', { name: /Manage|Links/ }).first().click();
    const m = dlg('Extra help'); await m.getByText('2 told').waitFor();
    await told(cara).getByRole('button', { name: 'OK' }).click();
    await m.getByRole('button', { name: 'Remind' }).click(); await until(async () => { await cara.reload(); await cara.locator('.start').first().waitFor(); await cara.waitForTimeout(250); return /reminds you/.test(await cara.locator('body').innerText()); });
    await m.getByRole('button', { name: /Change time/ }).click(); const c = dlg('Change the session');
    await until(async () => await c.getByRole('checkbox', { name: /Asha Iyer/ }).count()); await c.getByLabel('Starts').fill('2031-02-04T10:00'); await c.getByTestId('tell-change').waitFor(); await c.getByRole('button', { name: /Save/ }).click();
    await dlg('Extra help').waitFor(); await cara.reload(); await cara.getByText(/changed the time/).waitFor(); assert.match(await told(cara).innerText(), /February 4/);
    await dlg('Extra help').getByRole('button', { name: 'Cancel this session' }).click(); await t.getByRole('button', { name: 'Cancel the session' }).click(); await t.getByText(/Cancelled\. 2 told/).first().waitFor();
    await cara.reload(); await cara.getByText(/cancelled this/).waitFor(); await shot(cara, '05-cancelled');
    assert.equal(await t.locator('.live-list .listrow', { hasText: 'Extra help' }).count(), 0);
  });

  await step('On a board, B has Record and Go live; recording needs no class', async () => {
    await t.goto(srv.base); await btn('New board').click(); await t.locator('.surface').waitFor(); await draw(200);
    const tray = await openTools(t, 'Class'); await tray.getByRole('button', { name: 'Go live' }).waitFor(); await tray.getByRole('button', { name: 'Record' }).click();
    const d = dlg('Record this board'); assert.equal(await d.getByLabel('My voice').isChecked(), true); await d.getByLabel(/My camera/).check(); await shot(t, '06-record');
    await d.getByTestId('solo-record').click(); await t.getByTestId('rec-indicator').waitFor(); await draw(360);
    assert.equal(await t.getByRole('button', { name: 'My voice' }).getAttribute('aria-pressed'), 'true');
    await t.waitForTimeout(1500); await btn('Pause recording').click(); await t.getByText(/^Paused/).waitFor(); await btn('Resume recording').click(); await t.waitForTimeout(1500); await shot(t, '07-recording');
    await btn('Stop recording').click(); const r = dlg('Review the recording');
    await t.waitForFunction(() => document.querySelector('[data-testid="review-video"]')?.readyState >= 2);
    const seen = await r.getByTestId('review-video').evaluate(async (v) => {
      v.muted = true; await v.play(); await new Promise((x) => { setTimeout(x, 1200); }); v.pause();
      const c = Object.assign(document.createElement('canvas'), { width: v.videoWidth, height: v.videoHeight }), g = c.getContext('2d'); g.drawImage(v, 0, 0);
      const d_ = g.getImageData(0, 0, 1040, 720).data; let ink = 0, white = 0; for (let i = 0; i < d_.length; i += 4) { if (d_[i] + d_[i + 1] + d_[i + 2] < 420) ink += 1; if (d_[i] > 245 && d_[i + 1] > 245) white += 1; }
      const cam = g.getImageData(1060, 590, 200, 90).data; let colour = 0; for (let i = 0; i < cam.length; i += 4) if (Math.abs(cam[i] - cam[i + 1]) > 40) colour += 1;
      return { w: c.width, ink, white: white / (1040 * 720), colour, sound: v.webkitAudioDecodedByteCount };
    });
    assert.ok(seen.w === 1280 && seen.ink > 300 && seen.white > 0.8 && seen.colour > 500 && seen.sound > 0, JSON.stringify(seen));
    assert.equal(await t.getByTestId('rec-indicator').count(), 0);
  });

  await step('Save and send: choose who, then WhatsApp each or email; only they can open it', async () => {
    await dlg('Review the recording').getByLabel('Title').fill('Halves and quarters'); await t.getByTestId('rec-save').click();
    const d = dlg('Send the recording'); await until(async () => await d.locator('.as-chip', { hasText: '7A' }).getAttribute('aria-pressed') === 'true');
    await d.getByRole('button', { name: 'Some people' }).click(); assert.equal(await d.getByRole('checkbox', { checked: true }).count(), 0); await d.getByRole('checkbox', { name: /Asha Iyer/ }).check(); await shot(t, '08-send'); await d.getByTestId('create-share').click();
    await d.getByTestId('share-preview').getByText(/The people you chose \(1 with email\)/).waitFor(); const url = await d.getByTestId('share-url').inputValue(); await shot(t, '09-ways');
    await d.getByTestId('share-wa-people').click(); const w = t.getByTestId('whatsapp-list'); assert.ok(decodeURIComponent(await w.getByTestId('wa-next').getAttribute('href')).includes(url));
    assert.equal(await w.locator('li').count(), 1); await btn('Back', { exact: true }).click();
    await d.getByTestId('email-invited').click(); await t.getByTestId('confirm-email').click(); await d.getByTestId('delivery-status').getByText('1 sent').waitFor();
    assert.deepEqual((await srv.mailbox()).filter((m) => m.subject.includes('Halves')).map((m) => m.to), ['asha@e2e.test']);
    await asha.goto(url); await asha.getByRole('heading', { name: 'Halves and quarters' }).waitFor();
    await ben.goto(url); await ben.getByText(/for people invited/).waitFor();
    await d.getByRole('button', { name: 'Done' }).click(); await dlg('My recordings').getByText('Halves and quarters').waitFor(); await btn('Done', { exact: true }).click();
  });

  await step('Go live has four places; a stream needs an administrator’s yes', async () => {
    await (await openTools(t, 'Class')).getByRole('button', { name: 'Go live' }).click(); const d = dlg('Go live');
    assert.deepEqual(await d.locator('.go-place b').allInnerTexts(), ['Your class', 'YouTube', 'Discord, Zoom, Meet or Teams', 'Another place']); await shot(t, '10-places');
    await d.locator('.go-place', { hasText: 'YouTube' }).click(); await t.getByText('Streaming is off for your organisation').waitFor(); assert.equal(await btn('Allow teachers to stream').count(), 0);
    await btn('Back', { exact: true }).click(); await t.keyboard.press('Escape');
    const o = db.prepare("SELECT tenant_id FROM users WHERE email = 'teacher@e2e.test'").get().tenant_id, s = JSON.parse(db.prepare('SELECT data FROM tenant_settings WHERE tenant_id = ?').get(o)?.data || '{}');
    db.prepare('INSERT INTO tenant_settings (tenant_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(tenant_id) DO UPDATE SET data = excluded.data').run(o, JSON.stringify({ ...s, streaming: true }), new Date().toISOString());
  });

  await step('YouTube: the key is saved once and never shown; how to find it is there', async () => {
    await (await openTools(t, 'Class')).getByRole('button', { name: 'Go live' }).click(); await dlg('Go live').locator('.go-place', { hasText: 'YouTube' }).click();
    const d = dlg('Go live on YouTube'); await d.getByText('Where is my key?').click(); await d.getByText(/up to 24 hours/).waitFor(); await shot(t, '11-youtube');
    await d.getByLabel('Stream key').fill(KEY); await btn('Save the key').click(); await d.getByRole('radio', { name: 'YouTube' }).waitFor();
    assert.ok(!(await t.content()).includes(KEY)); assert.equal(await d.getByTestId('stream-start').isDisabled(), true, 'who can watch is checked first');
    await shot(t, '12-ready'); await btn('Back', { exact: true }).click(); await t.keyboard.press('Escape');
  });

  if (HAS) await step('A stream reaches the place with picture and sound, and Stop ends it', async () => {
    const port = await freePort(), file = path.join(tmp, 'got.flv');
    const there = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-listen', '1', '-i', `rtmp://127.0.0.1:${port}/live/${KEY}`, '-c', 'copy', file], { stdio: 'ignore' }), gone = new Promise((r) => { there.on('exit', r); });
    await (await openTools(t, 'Class')).getByRole('button', { name: 'Go live' }).click(); await dlg('Go live').locator('.go-place', { hasText: 'Another place' }).click();
    const d = dlg('Stream to another place'); await d.getByLabel('Server address').fill(`rtmp://127.0.0.1:${port}/live`); await d.getByLabel('Stream key').fill(KEY); await d.getByLabel('Name').fill('School page'); await btn('Save the key').click();
    await d.getByText(/not encrypted/).waitFor(); await d.getByTestId('stream-consent').check(); await btn('Go live on School page').click();
    await t.getByTestId('air-pill').getByText(/School page 0:0/).waitFor({ timeout: 25_000 }); await draw(500); await t.waitForTimeout(4500); await shot(t, '13-streaming');
    await t.getByTestId('air-stop').click(); await t.getByText('The stream to School page has ended.').first().waitFor(); assert.equal(await t.getByTestId('air-pill').count(), 0);
    const kill = setTimeout(() => there.kill('SIGINT'), 3000); await gone; clearTimeout(kill);
    const info = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' }).stdout);
    assert.deepEqual(info.streams.map((s) => s.codec_name).sort(), ['aac', 'h264']); assert.ok(Number(info.format.duration) > 2.5, info.format.duration);
    const px = spawnSync('ffmpeg', ['-loglevel', 'error', '-sseof', '-0.6', '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1e8 }).stdout; let ink = 0; for (const v of px) if (v < 130) ink += 1;
    assert.ok(px.length === 1280 * 720 && ink > 300 && ink < px.length / 5, `the board itself arrived: ${ink} dark of ${px.length}`);
    await until(() => srv.app.locals.streams.running() === 0);
  });

  await step('For a call, the board opens in a window of its own, with no sound and nothing else in it', async () => {
    await (await openTools(t, 'Class')).getByRole('button', { name: 'Go live' }).click(); await dlg('Go live').locator('.go-place', { hasText: 'Discord' }).click();
    const d = dlg('Show the board in a call'); await d.getByText(/join a voice channel/).waitFor(); await d.getByRole('button', { name: 'Zoom' }).click(); await d.getByText(/Share Screen/).waitFor(); await shot(t, '14-call');
    const pop = ctx.waitForEvent('page'); await btn('Open the window').click(); const w = await pop;
    await w.waitForFunction(() => { const v = document.querySelector('video'); return v?.videoWidth === 1280 && v.readyState >= 2; }); assert.match(await w.title(), /Bright Board audience view$/);
    assert.deepEqual(await w.evaluate(() => [document.body.children.length, document.querySelector('video').muted]), [1, true]);
    const ink = await until(() => w.evaluate(() => { const v = document.querySelector('video'), c = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 }), g = c.getContext('2d'); g.drawImage(v, 0, 0); const p = g.getImageData(0, 0, 1280, 720).data; let n = 0; for (let i = 0; i < p.length; i += 4) if (p[i] + p[i + 1] + p[i + 2] < 420) n += 1; return n > 300 && n; }));
    assert.ok(ink < 200_000); await shot(w, '15-window'); await w.close(); await until(async () => await t.getByTestId('air-pill').count() === 0);
  });

  await step('No page errors', async () => { assert.deepEqual(errors, []); });
} finally {
  await browser.close(); fs.rmSync(tmp, { recursive: true, force: true });
  srv.finish('m9-live-more-results.json');
}
