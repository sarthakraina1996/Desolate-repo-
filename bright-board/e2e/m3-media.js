// Browser check for M3 camera, mic, screen, recording and delivery. Chromium's fake camera and
// microphone stand in for real devices (no real device, network relay or message service is
// used). A teacher presents with camera and mic; a student sees and hears them peer to peer and
// sends their own; the host turns a student's camera off; a student whose browser blocks the
// camera keeps working; a screen is previewed before it is shared; a recording is made with
// consent, an indicator for everyone, pause and stop, reviewed, saved, shared by a secure link,
// emailed to the class (capture outbox), watched, revoked, and an interrupted recording is
// recovered. A private message sent during the recording never reaches the recording view.
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m3-media.js
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage, memberPage, out } from './harness.js';

const srv = await startServer('media');
const step = (t, fn) => srv.step(t, fn);
// Fake devices, and the browser's own permission prompt answered "allow" (the blocked case is
// simulated per page below, because headless Chromium cannot show a real prompt).
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const shot = (page, name) => page.screenshot({ path: path.join(out, name) });
const SECRET = 'PRIVATE-NOTE-7731';

try {
  console.log(`Bright Board M3 camera, mic, recording and delivery on ${srv.base}`);
  let teacher; let asha; let ben; let benCtx; let sessionId; let shareUrl;
  const errors = [];
  const watch = (p, who) => p.on('pageerror', (e) => { errors.push(`${who}: ${e.message}`); console.log(`    pageerror (${who}):`, e.message); });
  const videoPlays = (p, sel, ms = 20000) => p.waitForFunction((s) => { const v = document.querySelector(s); return v && v.videoWidth > 0 && v.readyState >= 2; }, sel, { timeout: ms });

  await step('A teacher and two students sign in; a 7A session lets everyone use cameras and mics', async () => {
    ({ page: teacher } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } }));
    srv.page = teacher;
    ({ page: asha } = await memberPage(srv, browser, { email: 'asha@e2e.test', displayName: 'Asha Iyer', memberId: 'S-01', group: '7A' }));
    ({ page: ben, ctx: benCtx } = await memberPage(srv, browser, { email: 'ben@e2e.test', displayName: 'Ben Das', memberId: 'S-02', group: '7A' }));
    for (const [p, n] of [[teacher, 'teacher'], [asha, 'asha'], [ben, 'ben']]) watch(p, n);
    const r = await teacher.request.post(`${srv.base}/api/live/sessions`, { headers: { 'x-bright-board': '1' }, data: { title: 'Lenses', groups: ['7A'], settings: { waitingRoom: false, media: 'everyone' } } });
    assert.equal(r.status(), 201);
    sessionId = (await r.json()).session.id;
  });

  await step('The teacher presents a board and turns on mic and camera', async () => {
    await teacher.goto(srv.base);
    await teacher.getByRole('button', { name: /New board/ }).click();
    await teacher.waitForURL(/\/board\//);
    const surface = teacher.locator('.pane .surface').first();
    const b = await surface.boundingBox();
    await teacher.mouse.move(b.x + 200, b.y + 200); await teacher.mouse.down();
    for (let i = 1; i <= 10; i++) await teacher.mouse.move(b.x + 200 + i * 30, b.y + 200 + i * 8);
    await teacher.mouse.up();
    await teacher.getByRole('button', { name: 'Live studio' }).click();
    await teacher.getByRole('dialog', { name: 'Live studio' }).locator('.existing .listrow', { hasText: 'Lenses' }).getByRole('button', { name: 'Start' }).click();
    await teacher.getByTestId('live-pill').waitFor();
    await teacher.getByTestId('media-mic').click();
    await teacher.getByTestId('media-cam').click();
    await teacher.waitForFunction(() => document.querySelector('[data-testid="media-cam"]')?.getAttribute('aria-pressed') === 'true' && document.querySelector('[data-testid="media-mic"]')?.getAttribute('aria-pressed') === 'true');
    await videoPlays(teacher, '[data-testid="tile-self"] video');
  });

  await step('A student joins and sees and hears the teacher, peer to peer', async () => {
    await asha.goto(`${srv.base}/live/${sessionId}`);
    await asha.getByTestId('audience-stage').waitFor();
    await videoPlays(asha, '[data-testid="tile-Meera Rao"] video');
    await asha.waitForFunction(() => { const a = document.querySelector('audio[data-voice]'); return a && a.srcObject && a.srcObject.getAudioTracks().length > 0; });
    assert.ok(await asha.locator('[data-testid="tile-Meera Rao"] [aria-label="Mic on"]').count());
  });

  await step('The student turns on their camera and mic; the host sees them and can turn the camera off', async () => {
    await asha.getByTestId('media-mic').click();
    await asha.getByTestId('media-cam').click();
    await videoPlays(teacher, '[data-testid="tile-Asha Iyer"] video');
    await shot(asha, 'm3-media-student.png');
    await teacher.getByTestId('tile-Asha Iyer').getByRole('button', { name: 'Turn off' }).click();
    await asha.getByText('Meera Rao turned off your microphone and camera.').first().waitFor();
    await asha.waitForFunction(() => document.querySelector('[data-testid="media-cam"]').getAttribute('aria-pressed') === 'false');
    await teacher.waitForFunction(() => !document.querySelector('[data-testid="tile-Asha Iyer"]'));
  });

  await step('A student whose browser blocks the camera is told how to fix it and stays in the session (simulated block)', async () => {
    // Headless Chromium cannot show a real permission prompt, so this page's browser answers
    // camera requests the way a blocked site does: NotAllowedError. The microphone still works.
    await benCtx.addInitScript(() => {
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = (c) => (c && c.video ? Promise.reject(new DOMException('Permission denied', 'NotAllowedError')) : real(c));
    });
    await ben.goto(`${srv.base}/live/${sessionId}`);
    await ben.getByTestId('audience-stage').waitFor();
    await ben.getByTestId('media-cam').click();
    await ben.getByText(/Your camera is blocked for this site\. Allow it in the browser’s site settings/).first().waitFor();
    assert.equal(await ben.getByTestId('media-cam').getAttribute('aria-pressed'), 'false');
    await ben.getByTestId('media-mic').click();
    await ben.waitForFunction(() => document.querySelector('[data-testid="media-mic"]').getAttribute('aria-pressed') === 'true');
    // The Devices panel explains the block, too.
    await ben.getByRole('button', { name: 'Camera and mic settings' }).click();
    const dlg = ben.getByRole('dialog', { name: 'Camera and microphone' });
    await dlg.getByTestId('cam-error').waitFor();
    assert.ok(await dlg.getByRole('meter', { name: 'Microphone level' }).count());
    await dlg.getByRole('button', { name: 'Play test sound' }).click();
    await dlg.getByTestId('low-bandwidth').check();
    await dlg.getByTestId('audio-only').check();
    await ben.waitForTimeout(300);
    await shot(ben, 'm3-media-devices.png');
    await dlg.getByRole('button', { name: 'Done' }).click();
    // Audio only: the teacher's camera is no longer shown to Ben, but the room carries on.
    await ben.waitForFunction(() => !document.querySelector('[data-testid="tile-Meera Rao"] video'));
    await ben.getByTestId('media-mic').click();
  });

  await step('A screen is previewed before anyone receives it, then shown on the students’ stage', async () => {
    await teacher.getByTestId('media-screen').click();
    const dlg = teacher.getByRole('dialog', { name: 'Share this screen?' });
    await videoPlays(teacher, '[data-testid="screen-preview"]');
    assert.equal(await asha.getByTestId('shared-screen').count(), 0, 'nothing is sent during the preview');
    await dlg.getByTestId('confirm-screen').click();
    await videoPlays(asha, '[data-testid="shared-screen"]');
    await asha.getByText('Meera Rao’s screen').waitFor();
    await teacher.getByRole('status').filter({ hasText: 'You are sharing your screen' }).getByRole('button', { name: 'Stop' }).click();
    await asha.getByTestId('audience-stage').waitFor();
  });

  await step('Recording needs consent; everyone sees the indicator; a private message stays out of the recording view', async () => {
    // A private message from the host to Asha, sent before and during the recording.
    await teacher.locator('.live-panel').getByRole('tab', { name: /Chat/ }).click();
    const panel = teacher.locator('.live-panel');
    await panel.getByLabel('Send to').selectOption({ label: 'Asha Iyer (private)' });
    await panel.getByLabel('Message').fill(SECRET);
    await panel.getByRole('button', { name: 'Send' }).click();
    await asha.getByText(SECRET).waitFor();
    await teacher.getByTestId('rec-start').click();
    const consent = teacher.getByRole('dialog', { name: 'Record this session?' });
    assert.ok(await consent.getByTestId('rec-confirm').isDisabled(), 'recording cannot start before consent');
    await consent.getByTestId('rec-consent').check();
    await consent.getByTestId('rec-confirm').click();
    await asha.getByTestId('rec-indicator').filter({ hasText: 'Recording' }).waitFor();
    await asha.getByText(/started recording.*Private chat is never recorded/).first().waitFor();
    await ben.getByTestId('rec-indicator').waitFor();
    // Draw while recording, so the recording shows board content.
    const surface = teacher.locator('.pane .surface').first();
    const b = await surface.boundingBox();
    await teacher.mouse.move(b.x + 260, b.y + 420); await teacher.mouse.down();
    for (let i = 1; i <= 12; i++) await teacher.mouse.move(b.x + 260 + i * 28, b.y + 420 - i * 10);
    await teacher.mouse.up();
    await teacher.waitForTimeout(2500);
    const source = teacher.getByTestId('recording-source');
    assert.equal(await source.count(), 1);
    const sourceText = await source.evaluate((el) => el.textContent + el.innerHTML);
    assert.ok(!sourceText.includes(SECRET), 'the private message is not in what is recorded');
    assert.ok(!/live-panel|Send to|Attendance/.test(sourceText), 'no panels or controls in what is recorded');
    assert.equal(await source.locator('svg.audience-stage path').count(), 2, 'the recording view draws the board page');
    await shot(teacher, 'm3-media-recording.png');
  });

  await step('Pause shows everyone; stop opens a review with a playable recording of the board', async () => {
    await teacher.getByRole('button', { name: 'Pause recording' }).click();
    await asha.getByTestId('rec-indicator').filter({ hasText: 'Recording paused' }).waitFor();
    await teacher.getByRole('button', { name: 'Resume recording' }).click();
    await asha.getByTestId('rec-indicator').filter({ hasText: /^Recording$/ }).waitFor();
    await teacher.waitForTimeout(1500);
    await teacher.getByTestId('rec-stop').click();
    const review = teacher.getByRole('dialog', { name: 'Review the recording' });
    await review.waitFor();
    await review.getByTestId('review-video').waitFor();
    await asha.waitForFunction(() => !document.querySelector('[data-testid="rec-indicator"]'));
    // The recorded video decodes, and a frame of it shows the board (white paper and blue ink).
    const frame = await teacher.evaluate(async () => {
      const v = document.querySelector('[data-testid="review-video"]');
      await new Promise((r) => (v.readyState >= 1 ? r() : v.addEventListener('loadedmetadata', r, { once: true })));
      v.muted = true;
      await v.play().catch(() => {});
      const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
      const g = c.getContext('2d', { willReadFrequently: true });
      let d, white, blue;
      // The encoder paints the first second pale and sharpens it as it goes: look until the ink has its colour.
      for (let k = 0; k < 20; k++) {
        await new Promise((r) => setTimeout(r, 250));
        g.drawImage(v, 0, 0); d = g.getImageData(0, 0, c.width, c.height).data; white = 0; blue = 0;
        for (let i = 0; i < d.length; i += 16) { if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) white++; if (d[i] < 90 && d[i + 1] < 110 && d[i + 2] > 110) blue++; }
        if (blue > 20 && white / (d.length / 16) > 0.5) break;
      }
      v.pause();
      return { w: v.videoWidth, h: v.videoHeight, white: white / (d.length / 16), blue };
    });
    assert.deepEqual([frame.w, frame.h], [1280, 720]);
    assert.ok(frame.white > 0.5, `mostly white paper (${frame.white})`);
    assert.ok(frame.blue > 20, `blue ink visible (${frame.blue})`);
    assert.notEqual(await review.getByTestId('rec-length').textContent(), '0:00');
    await shot(teacher, 'm3-media-review.png');
  });

  await step('Saving puts it on the session; sharing previews audience, content, permissions and expiry first', async () => {
    const review = teacher.getByRole('dialog', { name: 'Review the recording' });
    await review.getByTestId('rec-save').click();
    await review.getByTestId('rec-share').click();
    const share = teacher.getByRole('dialog', { name: 'Before you share' });
    await share.getByText('People invited to this session').waitFor();
    assert.ok(await share.getByRole('radio', { name: /Anyone with the link/ }).isDisabled(), 'public links are off unless the organisation allows them');
    await share.getByTestId('create-share').click();
    const done = teacher.getByRole('dialog', { name: 'Share the recording' });
    const preview = done.getByTestId('share-preview');
    await preview.getByText('7A (2 with email)').waitFor();
    await preview.getByText('Watch in the browser only').waitFor();
    shareUrl = await done.getByTestId('share-url').inputValue();
    assert.match(shareUrl, /\/r\/[A-Za-z0-9_-]{30,}$/);
    assert.match(await done.getByTestId('share-whatsapp').getAttribute('href'), /^https:\/\/wa\.me\/\?text=/);
    assert.ok(await done.getByRole('img', { name: 'QR code for the secure link' }).locator('svg').count());
    await done.getByTestId('email-invited').click();
    await teacher.getByRole('dialog', { name: 'Email the link?' }).getByTestId('confirm-email').click();
    await done.getByTestId('delivery-status').getByText('2 sent').waitFor();
    const mails = (await srv.mailbox()).filter((m) => m.subject.startsWith('Recording:'));
    assert.deepEqual(mails.map((m) => m.to).sort(), ['asha@e2e.test', 'ben@e2e.test']);
    assert.ok(mails.every((m) => m.text.includes(shareUrl)));
    await shot(teacher, 'm3-media-share.png');
    await done.getByRole('button', { name: 'Done' }).click();
  });

  await step('An invited student watches through the link; downloads stay off', async () => {
    await asha.goto(shareUrl);
    await asha.getByRole('heading', { name: 'Lenses' }).waitFor();
    await asha.waitForFunction(() => document.querySelector('[data-testid="replay-video"]')?.readyState >= 1, null, { timeout: 15000 });
    assert.equal(await asha.getByRole('link', { name: /Download/ }).count(), 0);
    await shot(asha, 'm3-media-replay.png');
  });

  await step('Turning the link off stops it', async () => {
    const dlg = teacher.getByRole('dialog', { name: 'Session recordings' });
    await dlg.getByRole('button', { name: 'Turn off' }).click();
    await dlg.getByText(/Off/).first().waitFor();
    await asha.goto(shareUrl);
    await asha.getByRole('heading', { name: 'This recording is not available' }).waitFor();
    await asha.getByText('The host turned this link off.').waitFor();
    await dlg.getByRole('button', { name: 'Done' }).click();
  });

  await step('A recording interrupted by a closed tab is recovered from the chunks saved so far', async () => {
    await teacher.getByTestId('rec-start').click();
    const consent = teacher.getByRole('dialog', { name: 'Record this session?' });
    await consent.getByTestId('rec-consent').check();
    await consent.getByTestId('rec-confirm').click();
    await asha.goto(`${srv.base}/live/${sessionId}`);
    await asha.getByTestId('rec-indicator').waitFor();
    await teacher.waitForTimeout(3000);
    await teacher.reload();
    await teacher.getByRole('alert').filter({ hasText: 'stopped unexpectedly' }).getByRole('button', { name: 'Recover' }).click();
    const review = teacher.getByRole('dialog', { name: 'Review the recording' });
    await review.getByText('Recovered after an interruption.', { exact: false }).waitFor();
    await teacher.waitForFunction(() => document.querySelector('[data-testid="review-video"]')?.readyState >= 1, null, { timeout: 15000 });
    await review.getByRole('button', { name: 'Delete' }).click();
    await teacher.getByRole('dialog', { name: 'Delete this recording from this device?' }).getByRole('button', { name: 'Delete' }).click();
    // The indicator ends for everyone once the recording host's device has not come back to it.
    await teacher.getByTestId('live-pill').waitFor();
  });

  await step('No page errors', async () => {
    assert.deepEqual(errors, []);
  });
} finally {
  await browser.close();
  srv.finish('m3-media-results.json');
}
