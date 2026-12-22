// Browser check for breakout groups, live captions and voice typing. A teacher splits a class,
// a group draws and chats together, the teacher visits and brings the work to the board, and
// captions run through a stand-in speech recogniser (no real microphone or speech service).
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m3-groups.js
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage, memberPage, out } from './harness.js';

const srv = await startServer('groups');
const step = (t, fn) => srv.step(t, fn);
const browser = await chromium.launch();
const shot = (page, name) => page.screenshot({ path: path.join(out, name) });

// Stands in for the browser's on-device recogniser. The test says what was "heard".
const FAKE = () => {
  window.SpeechRecognition = class {
    static async available(o) { window.__asked = o; return 'available'; }
    static async install() { return true; }
    start() { window.__rec = this; this.r = []; setTimeout(() => this.onstart?.(), 0); }
    stop() { setTimeout(() => this.onend?.(), 0); }
    hear(text, isFinal) { const i = this.i ?? 0; this.r[i] = Object.assign([{ transcript: text }], { isFinal }); this.onresult?.({ resultIndex: i, results: this.r }); if (isFinal) this.i = i + 1; }
  };
  delete window.webkitSpeechRecognition;
};
const hear = (p, text, final = true) => p.evaluate(([t, f]) => window.__rec.hear(t, f), [text, final]);
// A dialog must be wholly on screen, wherever it was opened from.
const whole = async (page, dlg) => { const b = await dlg.boundingBox(), v = page.viewportSize(); assert.ok(b.y >= 0 && b.x >= 0 && b.y + b.height <= v.height && b.x + b.width <= v.width && b.height > 250, `dialog box ${JSON.stringify(b)}`); };
const draw = async (page, loc, dx = 0) => {
  const b = await loc.boundingBox();
  await page.mouse.move(b.x + 120 + dx, b.y + 120); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(b.x + 120 + dx + i * 14, b.y + 120 + Math.sin(i) * 24);
  await page.mouse.up();
};

try {
  console.log(`Bright Board groups, captions and voice on ${srv.base}`);
  let teacher; let asha; let ben; let id;
  const errors = [];
  const ink = (p) => p.getByTestId('group-board').locator('svg.ink > g > path[fill]:not(.live)');

  await step('A teacher goes live from a board and two students join', async () => {
    ({ page: teacher } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } }));
    srv.page = teacher;
    ({ page: asha } = await memberPage(srv, browser, { email: 'asha@e2e.test', displayName: 'Asha Iyer', memberId: 'S-01', group: '7A' }));
    ({ page: ben } = await memberPage(srv, browser, { email: 'ben@e2e.test', displayName: 'Ben Das', memberId: 'S-02', group: '7A' }));
    for (const [p, n] of [[teacher, 'teacher'], [asha, 'asha'], [ben, 'ben']]) { await p.addInitScript(FAKE); p.on('pageerror', (e) => { errors.push(`${n}: ${e.message}`); console.log(`    pageerror (${n}):`, e.message); }); }
    const r = await teacher.request.post(`${srv.base}/api/live/sessions`, { headers: { 'x-bright-board': '1' }, data: { title: 'Lens lab', groups: ['7A'], settings: { waitingRoom: false } } });
    id = (await r.json()).session.id;
    await teacher.goto(srv.base);
    await teacher.getByRole('button', { name: /New board/ }).click();
    await teacher.waitForURL(/\/board\//);
    await teacher.getByRole('button', { name: 'Live studio' }).click();
    await teacher.getByRole('dialog', { name: 'Live studio' }).locator('.existing .listrow', { hasText: 'Lens lab' }).getByRole('button', { name: 'Start' }).click();
    await teacher.getByTestId('live-pill').waitFor();
    await Promise.all([asha, ben].map(async (p) => { await p.goto(`${srv.base}/live/${id}`); await p.getByTestId('live-pill').waitFor(); }));
  });

  await step('Groups are made evenly, one is renamed, and they open with a task and a timer', async () => {
    const panel = teacher.locator('.live-panel');
    await panel.getByRole('tab', { name: /Groups/ }).click();
    await panel.getByText('2 here now').waitFor();
    await teacher.getByTestId('bo-create').click();
    await panel.getByRole('region', { name: 'Group 1' }).getByLabel(/Group for/).waitFor();
    // Put both students together, so they share one board.
    const other = panel.getByRole('region', { name: 'Group 2' }).getByLabel(/Group for/);
    await other.selectOption({ label: 'Group 1' });
    const name = panel.getByRole('region', { name: 'Group 1' }).getByLabel('Group name');
    await name.fill('Convex'); await name.blur();
    await panel.getByLabel('Task for the groups').fill('Draw the ray through the centre.');
    await teacher.getByTestId('bo-open').click();
    for (const p of [asha, ben]) {
      await p.getByTestId('group-board').waitFor();
      await p.getByText('You are in Convex.').first().waitFor();
      await p.getByTestId('group-board').getByText('Draw the ray through the centre.').waitFor();
      assert.match(await p.getByTestId('group-board').getByRole('timer').innerText(), /^(9:\d\d|10:00)$/);
    }
  });

  await step('Ink on the group board reaches the other member; undo takes back only your own', async () => {
    await draw(asha, asha.getByTestId('group-board').locator('.surface'));
    await ben.waitForFunction(() => document.querySelectorAll('[data-testid="group-board"] svg.ink > g > path[fill]:not(.live)').length === 1);
    await draw(ben, ben.getByTestId('group-board').locator('.surface'), 200);
    await asha.waitForFunction(() => document.querySelectorAll('[data-testid="group-board"] svg.ink > g > path[fill]:not(.live)').length === 2);
    await asha.getByRole('button', { name: 'Undo my last change' }).click();
    await ben.waitForFunction(() => document.querySelectorAll('[data-testid="group-board"] svg.ink > g > path[fill]:not(.live)').length === 1);
    await draw(asha, asha.getByTestId('group-board').locator('.surface'));
    await ben.waitForFunction(() => document.querySelectorAll('[data-testid="group-board"] svg.ink > g > path[fill]:not(.live)').length === 2);
  });

  await step('Group chat stays in the group; a call for help reaches the teacher', async () => {
    const chat = asha.locator('.live-panel');
    await chat.getByRole('tab', { name: 'Chat' }).click();
    assert.equal(await chat.getByLabel('Send to').inputValue(), 'group');
    await chat.getByLabel('Message').fill('Is 15 cm right?');
    await chat.getByRole('button', { name: 'Send', exact: true }).click();
    await ben.locator('.live-panel').getByText('Is 15 cm right?').waitFor();
    await asha.getByTestId('bo-help').click();
    await teacher.getByText('Convex asks for help.').first().waitFor();
    await shot(asha, 'g1-student-group.png');
  });

  await step('The teacher visits, adds ink, and brings the work to their own board', async () => {
    const panel = teacher.locator('.live-panel');
    await panel.getByText('Needs help').waitFor();
    await panel.getByRole('button', { name: 'Visit Convex' }).click();
    await teacher.getByTestId('group-board').waitFor();
    assert.equal(await ink(teacher).count(), 2);
    await draw(teacher, teacher.getByTestId('group-board').locator('.surface'), 380);
    await asha.waitForFunction(() => document.querySelectorAll('[data-testid="group-board"] svg.ink > g > path[fill]:not(.live)').length === 3);
    await shot(teacher, 'g2-teacher-visit.png');
    await teacher.getByTestId('group-board').getByRole('button', { name: 'Bring to my board' }).click();
    await teacher.getByText('Page added.').last().waitFor();
    await teacher.getByRole('button', { name: 'Leave group' }).first().click();
    await teacher.getByTestId('group-board').waitFor({ state: 'detached' });
    await teacher.waitForFunction(() => document.querySelectorAll('.pane svg.ink > g > path[fill]:not(.live)').length === 3);
    await teacher.getByText('Convex', { exact: true }).first().waitFor();
  });

  await step('Ending the groups brings everyone back; the work can still be collected', async () => {
    await teacher.getByTestId('bo-close').click();
    await asha.getByTestId('group-board').waitFor({ state: 'detached' });
    await asha.getByText(/You are back in the main room/).first().waitFor();
    assert.ok(await teacher.locator('.live-panel').getByRole('button', { name: 'Bring Convex work to my board' }).isEnabled());
  });

  await step('Captions: the teacher speaks, students read; the personal word list fixes a name', async () => {
    await teacher.getByTestId('caps-switch').click();
    const bar = teacher.getByTestId('caption-bar');
    await bar.getByRole('button', { name: 'Voice settings' }).click();
    const dlg = teacher.getByRole('dialog', { name: 'Voice settings' });
    await dlg.getByLabel('When it hears').fill('snail'); await dlg.getByLabel('Write', { exact: true }).fill('Snell');
    await dlg.getByRole('button', { name: 'Add word' }).click();
    await dlg.getByText('snail → Snell').waitFor();
    await whole(teacher, dlg);
    await shot(teacher, 'g3-voice-settings.png');
    await dlg.getByTestId('voice-go').click();
    await teacher.getByTestId('cap-me').click();
    await bar.getByText('Captioning you').waitFor();
    assert.equal(await teacher.evaluate(() => window.__rec.processLocally), true, 'on-device recognition is asked for');
    await hear(teacher, 'this is snail', false);
    await asha.getByTestId('captions').getByText('this is Snell').waitFor();
    await hear(teacher, 'this is snail law of refraction');
    await asha.getByTestId('captions').getByText('this is Snell law of refraction').waitFor();
    await shot(asha, 'g4-student-captions.png');
    assert.equal(await asha.getByTestId('cap-me').count(), 0, 'a student whose mic is not allowed cannot caption');
  });

  await step('A line is corrected for everyone, and the captions go to the board', async () => {
    await teacher.getByTestId('cap-all').click();
    const dlg = teacher.getByRole('dialog', { name: 'Captions so far' });
    await dlg.getByRole('button', { name: /^Correct/ }).click();
    await dlg.getByLabel('Corrected line').fill('This is Snell’s law of refraction.');
    await dlg.getByRole('button', { name: 'Save', exact: true }).click();
    await dlg.getByText('This is Snell’s law of refraction.').waitFor();
    await asha.getByTestId('cap-all').click();
    await asha.getByRole('dialog', { name: 'Captions so far' }).getByText('This is Snell’s law of refraction.').waitFor();
    await whole(teacher, dlg);
    await shot(teacher, 'g5-transcript.png');
    const [file] = await Promise.all([teacher.waitForEvent('download'), dlg.getByRole('button', { name: 'Save as text' }).click()]);
    assert.equal(file.suggestedFilename(), 'Lens lab captions.txt');
    await dlg.getByRole('button', { name: 'Add to board' }).click();
    await teacher.locator('.pane').getByText('Lens lab: captions').waitFor();
    await teacher.getByTestId('cap-me').click();
  });

  await step('Dictation: Hinglish is reviewed, then placed on the board as text', async () => {
    await teacher.locator('.launcher').click();
    await teacher.getByRole('tab', { name: 'Insert' }).click();
    await teacher.locator('.launcher-menu').getByRole('menuitem', { name: 'Dictate' }).click();
    const dlg = teacher.getByRole('dialog', { name: 'Dictate to the board' });
    await dlg.getByTestId('dictate-mic').click();
    await dlg.locator('.dictate.on').waitFor();
    await hear(teacher, 'प्रकाश मुड़ता');
    await hear(teacher, 'है');
    assert.equal(await dlg.getByTestId('dictate-text').inputValue(), 'प्रकाश मुड़ता है');
    await dlg.getByRole('button', { name: 'Latin letters' }).click();
    assert.equal(await dlg.getByTestId('dictate-text').inputValue(), 'prakash mudta hai');
    await dlg.getByTestId('dictate-add').click();
    await teacher.locator('.pane').getByText('prakash mudta hai').waitFor();
  });

  await step('Without any allowed recogniser the app says so and typing still works', async () => {
    await ben.evaluate(() => { window.SpeechRecognition.available = async () => 'unavailable'; });
    await ben.locator('.live-panel').getByRole('tab', { name: 'Chat' }).click();
    await ben.locator('.live-panel').getByTestId('dictate').click();
    await ben.getByTestId('voice-none').waitFor();
    assert.match(await ben.getByTestId('voice-none').innerText(), /your organisation has not allowed that/);
    await whole(ben, ben.getByRole('dialog', { name: 'Set up voice typing' }));
    await shot(ben, 'g6-voice-none.png');
    assert.deepEqual(errors, []);
  });
} catch { process.exitCode = 1; }
finally { await browser.close(); srv.finish('m3-groups.json'); }
