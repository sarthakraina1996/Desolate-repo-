// M4 maths and geometry in the browser: the calculator, equations solved and checked, working
// marked line by line on the board, graphs whose letters bend the curve, the ruler, protractor
// and compass (a perpendicular bisector is constructed and must be exact), what the audience
// sees, export, handwriting as a draft, Astra's Solve, Check and Graph without a model, and
// working offline. Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m4-maths.js
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage, memberPage, out } from './harness.js';

const srv = await startServer('maths');
const step = (t, fn) => srv.step(t, fn);
const browser = await chromium.launch();
const shot = (page, name) => page.screenshot({ path: path.join(out, name) });

try {
  console.log(`Bright Board M4 maths on ${srv.base}`);
  let teacher; let maths; let s;
  const errors = [];
  const typeset = (p = teacher) => p.locator('.surface [data-maths="math"]');
  const labels = () => teacher.locator('.surface [data-maths="math"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  const drag = async (from, to, steps = 12) => { await teacher.mouse.move(from.x, from.y); await teacher.mouse.down(); await teacher.mouse.move(to.x, to.y, { steps }); await teacher.mouse.up(); };
  const centre = async (l) => { const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const undoAll = async () => { const u = teacher.locator('.dock').getByRole('button', { name: 'Undo' }); while (await u.isEnabled()) await u.click(); };
  // Exact numbers from the board itself, not from pixels.
  const shapes = () => teacher.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 400));
    return [...document.querySelectorAll('.surface svg.ink > g > path[stroke], .surface svg.ink > g > ellipse')].map((e) => e.getAttribute('d') || `ellipse ${e.getAttribute('cx')} ${e.getAttribute('cy')} ${e.getAttribute('rx')}`);
  });

  await step('A teacher opens the maths tools on a board', async () => {
    ({ page: teacher } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } }));
    srv.page = teacher;
    teacher.setDefaultTimeout(10_000);
    teacher.on('pageerror', (e) => errors.push(e.message));
    await teacher.getByRole('button', { name: /New board/ }).click();
    await teacher.waitForURL(/\/board\//);
    s = teacher.locator('.surface').first();
    await teacher.getByTestId('open-maths').click();
    maths = teacher.getByRole('complementary', { name: 'Maths' });
    await maths.getByTestId('calc-input').waitFor();
  });

  await step('The calculator keeps fractions exact, uses Ans, and explains what it cannot do', async () => {
    const input = maths.getByTestId('calc-input');
    await input.fill('1/3 + 1/6');
    await input.press('Enter');
    await maths.locator('[title="Use this again"] [aria-label="1/3 + 1/6 = 1/2 = 0.5"]').waitFor();
    for (const k of ['×', '4', 'equals']) await maths.getByTestId(`key-${k}`).click();
    await maths.locator('[aria-label="Ans * 4 = 2"], [aria-label="Ans × 4 = 2"]').first().waitFor();
    for (const k of ['sin(', '3', '0', ')', 'equals']) await maths.getByTestId(`key-${k}`).click();
    await maths.locator('[aria-label="sin(30) = 0.5"]').first().waitFor();
    await input.fill('1/0');
    await input.press('Enter');
    await maths.getByTestId('calc-live').getByText(/zero/i).waitFor();
    await shot(teacher, 'm4-maths-calculator.png');
    await input.fill('');
    await maths.getByRole('button', { name: /Put 1\/3 \+ 1\/6/ }).click();
    await typeset().first().waitFor();
    assert.deepEqual(await labels(), ['1/3 + 1/6 = 1/2 = 0.5']);
    await undoAll();
    assert.equal(await typeset().count(), 0);
  });

  await step('A quadratic is solved with steps, checked, and put on the board', async () => {
    await maths.getByTestId('maths-tab-algebra').click();
    await shot(teacher, 'm4-maths-algebra-empty.png');
    await maths.getByTestId('algebra-input').fill('x^2 - 5x + 6 = 0');
    await maths.getByTestId('algebra-solve').click();
    await maths.locator('.answer[title="x = 2 or x = 3"]').waitFor();
    assert.match(await maths.getByTestId('maths-badge').textContent(), /put back in and checked exactly/i);
    await maths.getByTestId('maths-put').click();
    await teacher.waitForFunction(() => document.querySelectorAll('.surface [data-maths="math"]').length === 5);
    assert.equal((await labels()).at(-1), 'x = 2 or x = 3');
    await shot(teacher, 'm4-maths-solve.png');
    await undoAll();
  });

  await step('Working written on the board is marked line by line, in place, with one Undo', async () => {
    await maths.getByTestId('maths-tab-equation').click();
    await maths.getByTestId('eq-input').fill('2x + 3 = 7\n2x = 10\nx = 5');
    await maths.getByTestId('eq-put').click();
    await teacher.waitForFunction(() => document.querySelectorAll('.surface [data-maths="math"]').length === 3);
    await maths.getByTestId('maths-tab-algebra').click();
    await maths.getByTestId('algebra-use-selection').click();
    await maths.getByTestId('algebra-verify').click();
    const rows = maths.getByTestId('maths-row');
    await rows.nth(2).waitFor();
    assert.deepEqual(await rows.evaluateAll((r) => r.map((x) => x.dataset.mark)), ['ok', 'bad', 'carried']);
    await maths.getByText('Line 2 changes the answer.').waitFor();
    await maths.getByTestId('mark-in-place').click();
    await teacher.waitForFunction(() => document.querySelectorAll('.surface [data-mark="bad"]').length === 1);
    assert.equal(await typeset().count(), 3, 'the same lines are marked, not a copy');
    await shot(teacher, 'm4-maths-marking.png');
    await teacher.locator('.dock').getByRole('button', { name: 'Undo' }).click();
    assert.equal(await teacher.locator('.surface [data-mark="bad"]').count(), 0);
    await undoAll();
  });

  await step('A graph bends as its letter slides: curve, formula and key points, in one Undo', async () => {
    await maths.getByTestId('maths-tab-graph').click();
    await maths.getByTestId('graph-fn-0').fill('a x^2 - 4');
    await maths.getByTestId('graph-put').click();
    const graph = teacher.locator('.surface [data-maths="graph"]');
    await graph.waitFor();
    const text = async () => (await graph.locator('text').allTextContents()).join(' ');
    assert.match(await text(), /\(−2, 0\).*\(2, 0\)/);
    const scrub = teacher.getByTestId('graph-scrub');
    await scrub.waitFor();
    await teacher.waitForTimeout(300);
    await shot(teacher, 'm4-maths-graph.png');
    const slider = scrub.getByTestId('letter-a');
    const box = await slider.boundingBox();
    // Where the slider's handle sits for a value from -10 to 10.
    const knob = (v) => ({ x: box.x + 14 + (box.width - 28) * ((v + 10) / 20), y: box.y + box.height / 2 });
    await drag(knob(1), knob(4));
    assert.equal(await scrub.getByTestId('letter-a-value').textContent(), '4');
    assert.match(await text(), /\(−1, 0\).*\(1, 0\)/, 'the roots moved with the letter');
    await teacher.locator('.dock').getByRole('button', { name: 'Undo' }).click();
    assert.match(await text(), /\(−2, 0\).*\(2, 0\)/, 'one Undo takes back the whole slide');
    // Mistakes in a formula stay in the panel; the graph keeps its last good curve.
    await maths.getByTestId('graph-fn-0').fill('a x^2 - 4 +');
    await maths.locator('.fn-list .error').waitFor();
    assert.match(await text(), /\(2, 0\)/);
    await maths.getByTestId('graph-fn-0').fill('a sin(x)');
    await undoAll();
  });

  let share;
  await step('Ruler and compass construct a perpendicular bisector that is exact', async () => {
    await maths.getByTestId('maths-tab-geometry').click();
    await maths.getByTestId('paper-graph').click();
    await maths.getByTestId('kit-ruler').click();
    // 6.0 cm along the ruler, measured from its zero mark.
    const num = async (n) => centre(teacher.getByTestId('ruler').locator('.inst-num', { hasText: new RegExp(`^${n}$`) }).first());
    const a = await num(1), b = await num(7);
    const edge = a.y - 27;
    await teacher.mouse.move(a.x + 1, edge);
    await teacher.mouse.down();
    await teacher.mouse.move(b.x - 1, edge - 5, { steps: 10 });
    assert.equal((await teacher.getByTestId('guide').getByTestId('inst-tag').textContent()), '6.0 cm');
    await shot(teacher, 'm4-maths-ruler.png');
    await teacher.mouse.up();
    await s.getByText('6.0 cm').first().waitFor();
    await maths.getByTestId('kit-ruler').click();
    const line = /M([\d.-]+)[ ,]([\d.-]+)L([\d.-]+)[ ,]([\d.-]+)/.exec((await shapes())[0]).slice(1).map(Number);
    assert.equal(Math.abs(line[2] - line[0]), 240);
    // The compass point catches on one end, then on the other, with the same radius.
    await maths.getByTestId('kit-compass').click();
    const pin = teacher.getByTestId('compass-pin'), pencil = teacher.getByTestId('compass-pencil');
    const host = await s.boundingBox();
    const at = (x, y) => ({ x: host.x + x, y: host.y + y });
    // Open the compass to more than half of the line.
    const leg = await centre(teacher.getByTestId('compass-pencil'));
    const p0 = await centre(pin);
    const legAt = { x: leg.x - (leg.x - p0.x) * 0.16, y: 0 };
    const legBox = await teacher.getByTestId('compass-leg').boundingBox();
    legAt.y = legBox.y + legBox.height * (1 - 0.32);
    await drag(legAt, { x: legAt.x + 40, y: legAt.y });
    await teacher.getByTestId('compass').getByText('r 4.0 cm').waitFor();
    const swing = async (end, sign) => {
      await drag(await centre(pin), { x: at(line[end * 2], 0).x + 5, y: at(0, line[1]).y - 4 });
      const c = await centre(pin), q = await centre(pencil);
      assert.ok(Math.abs(c.x - at(line[end * 2], 0).x) < 0.6, 'the point catches on the end of the line');
      // Draw most of a circle round the pin.
      const r = Math.hypot(q.x - c.x, q.y - c.y);
      const a0 = Math.atan2(q.y - c.y, q.x - c.x);
      await teacher.mouse.move(q.x, q.y);
      await teacher.mouse.down();
      for (let i = 1; i <= 36; i++) await teacher.mouse.move(c.x + r * Math.cos(a0 + sign * i * 0.18), c.y + r * Math.sin(a0 + sign * i * 0.18));
      await teacher.mouse.up();
    };
    await swing(0, 1);
    await swing(1, 1);
    await shot(teacher, 'm4-maths-compass.png');
    assert.equal((await shapes()).filter((d) => d.startsWith('ellipse')).length, 2, 'going all the way round closes the circle');
    await maths.getByTestId('kit-compass').click();
    // The ruler drawn from crossing to crossing: exact to a hundredth of a unit.
    await maths.getByTestId('kit-ruler').click();
    const turn = teacher.getByTestId('ruler-turn');
    const mid = (line[0] + line[2]) / 2, h = Math.sqrt(160 ** 2 - 120 ** 2);
    const zero = async () => { const t = await teacher.getByTestId('ruler').locator('g.inst').evaluate((e) => e.getAttribute('transform')); return t.match(/-?[\d.]+/g).map(Number); };
    let z = await zero();
    const tb = await centre(turn);
    await drag(tb, { x: at(z[0], 0).x + 3, y: at(0, z[1]).y + 620 > 880 ? 880 : at(0, z[1]).y + 620 }, 30);
    z = await zero();
    assert.equal(Math.round(z[2]), 90, 'it settles at a right angle to the line');
    const top = await teacher.getByTestId('ruler-body').boundingBox();
    const grab = { x: top.x + top.width / 2, y: top.y + 60 };
    // Turned past the bottom of the page, its handle is still within reach.
    assert.ok((await centre(turn)).y < host.y + host.height);
    await drag(grab, { x: grab.x + (mid - z[0]), y: grab.y + (line[1] - h - 30 - z[1]) }, 20);
    await drag({ x: at(mid, 0).x + 6, y: at(0, line[1] - h).y + 3 }, { x: at(mid, 0).x + 4, y: at(0, line[1] + h).y - 4 }, 20);
    const all = (await shapes()).filter((d) => d.startsWith('M')).map((d) => d.match(/-?[\d.]+/g).map(Number));
    const bis = all.at(-1);
    for (const [got, want] of [[bis[0], mid], [bis[1], line[1] - h], [bis[2], mid], [bis[3], line[1] + h]]) assert.ok(Math.abs(got - want) < 0.05, `bisector ${bis} should run from (${mid}, ${line[1] - h})`);
    await shot(teacher, 'm4-maths-bisector.png');
    await maths.getByTestId('kit-ruler').click();
  });

  await step('The protractor draws a 60° angle from the end of the line', async () => {
    const line = /M([\d.-]+)[ ,]([\d.-]+)L([\d.-]+)[ ,]([\d.-]+)/.exec((await shapes())[0]).slice(1).map(Number);
    const host = await s.boundingBox();
    await maths.getByTestId('kit-protractor').click();
    const g = teacher.getByTestId('protractor').locator('g.inst');
    const pos = async () => (await g.getAttribute('transform')).match(/-?[\d.]+/g).map(Number);
    let p = await pos();
    const band = { x: host.x + p[0], y: host.y + p[1] - 165 };
    await drag(band, { x: band.x + line[0] - p[0] + 5, y: band.y + line[1] - p[1] + 4 });
    p = await pos();
    assert.ok(Math.abs(p[0] - line[0]) < 0.01 && Math.abs(p[1] - line[1]) < 0.01, 'its centre catches on the corner');
    const o = { x: host.x + p[0], y: host.y + p[1] };
    await teacher.mouse.move(o.x + 2, o.y - 2);
    await teacher.mouse.down();
    await teacher.mouse.move(o.x + 200 * Math.cos(1.05), o.y - 200 * Math.sin(1.05), { steps: 12 });
    await teacher.getByTestId('guide').getByText('60°').waitFor();
    await shot(teacher, 'm4-maths-protractor.png');
    await teacher.mouse.up();
    await s.locator('text', { hasText: /^60°$/ }).first().waitFor();
    await maths.getByTestId('kit-away').click();
    await undoAll();
  });

  await step('Handwritten maths is read as a draft to correct; the ink stays', async () => {
    await teacher.locator('.dock').getByRole('button', { name: 'Pen', exact: true }).click();
    const b = await s.boundingBox();
    const o = { x: b.x + 140, y: b.y + 160 };
    const pen = async (pts) => { await teacher.mouse.move(o.x + pts[0][0], o.y + pts[0][1]); await teacher.mouse.down(); for (const [x, y] of pts.slice(1)) await teacher.mouse.move(o.x + x, o.y + y, { steps: 5 }); await teacher.mouse.up(); };
    const arc = (cx, cy, rx, ry, a, z, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const t = a + ((z - a) * i) / n; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
    // 2x + 3 = 7
    await pen([...arc(16, 16, 15, 15, Math.PI, 2 * Math.PI + 0.5), [0, 60], [34, 60]]);
    await pen([[48, 26], [76, 60]]); await pen([[76, 26], [48, 60]]);
    await pen([[104, 40], [136, 40]]); await pen([[120, 24], [120, 56]]);
    await pen([...arc(176, 15, 14, 15, -2.6, 1.4), ...arc(176, 45, 16, 15, -1.4, 2.6)]);
    await pen([[216, 34], [246, 34]]); await pen([[216, 48], [246, 48]]);
    await pen([[270, 0], [304, 0], [282, 60]]);
    const ink = await s.locator('svg.ink > g > path[fill-opacity]').count();
    await maths.getByTestId('maths-tab-algebra').click();
    await maths.getByTestId('algebra-input').fill('');
    await maths.getByTestId('read-maths-ink').click();
    await maths.getByText(/A draft, read with \d+% confidence/).waitFor({ timeout: 90_000 });
    const got = await maths.getByTestId('algebra-input').inputValue();
    console.log(`    handwriting read as: ${JSON.stringify(got)}`);
    assert.match(got, /[0-9x]/);
    assert.equal(await s.locator('svg.ink > g > path[fill-opacity]').count(), ink);
    await shot(teacher, 'm4-maths-ink.png');
    await undoAll();
  });

  await step('Astra solves, checks and graphs without a model, from the page, with preview and Undo', async () => {
    await maths.getByTestId('maths-tab-equation').click();
    await maths.getByTestId('eq-input').fill('2x + y = 5\nx - y = 1');
    await maths.getByTestId('eq-put').click();
    await teacher.getByTestId('open-astra').click(); await teacher.getByTestId('astra-change').click();
    const astra = teacher.getByRole('complementary', { name: 'Astra' });
    await astra.getByTestId('astra-cmd-solve').click();
    await astra.getByTestId('astra-send').click();
    const item = astra.getByTestId('astra-maths').last();
    await item.locator('.answer[title="x = 2, y = 1"]').waitFor();
    await item.getByText(/not by a language model/).waitFor();
    const before = await typeset().count();
    await item.getByTestId('astra-apply').click();
    assert.ok(await typeset().count() > before);
    await shot(teacher, 'm4-maths-astra.png');
    await item.getByTestId('astra-undo').click();
    assert.equal(await typeset().count(), before);
    await astra.getByTestId('astra-cmd-verify').click();
    await astra.getByTestId('astra-prompt').fill('(a+b)^2 = a^2 + b^2');
    await astra.getByTestId('astra-send').click();
    await astra.getByTestId('astra-maths').last().getByText(/differ by 2ab/).waitFor();
    await astra.getByTestId('astra-cmd-graph').click();
    await astra.getByTestId('astra-prompt').fill('y = x^2 - 3');
    await astra.getByTestId('astra-send').click();
    await astra.getByTestId('astra-maths').last().locator('[data-maths="graph"]').waitFor();
    await astra.getByTestId('astra-maths').last().getByTestId('astra-apply').click();
    await teacher.locator('.surface [data-maths="graph"]').waitFor();
    await astra.getByRole('button', { name: 'Close Astra' }).click();
  });

  await step('An export holds the typeset maths and the graph as drawn', async () => {
    await teacher.locator('.board-top').getByRole('button', { name: 'Share', exact: true }).click();
    const png = teacher.getByRole('button', { name: /PNG/ }).first();
    await png.waitFor();
    const [dl] = await Promise.all([teacher.waitForEvent('download'), png.click()]);
    const file = path.join(out, 'm4-maths-export.png');
    await dl.saveAs(file);
    assert.ok(fs.statSync(file).size > 15_000);
    await teacher.locator('.save-screen').getByRole('button', { name: 'Back to board' }).click();
    await teacher.locator('.save-screen').waitFor({ state: 'detached' });
  });

  await step('The audience sees the equations and the graph, and a letter moving, but no instruments', async () => {
    const { page: asha } = await memberPage(srv, browser, { email: 'asha@e2e.test', displayName: 'Asha Iyer', memberId: 'S-01', group: '7A' });
    asha.on('pageerror', (e) => errors.push(`asha: ${e.message}`));
    const r = await teacher.request.post(`${srv.base}/api/live/sessions`, { headers: { 'x-bright-board': '1' }, data: { title: 'Graphs', groups: ['7A'] } });
    const id = (await r.json()).session.id;
    await teacher.getByRole('button', { name: 'Live studio' }).click();
    await teacher.getByRole('dialog', { name: 'Live studio' }).locator('.existing .listrow', { hasText: 'Graphs' }).getByRole('button', { name: 'Start' }).click();
    await teacher.getByTestId('live-pill').waitFor();
    await asha.goto(`${srv.base}/live/${id}`);
    await teacher.locator('.live-panel').getByRole('button', { name: 'Admit Asha Iyer' }).click();
    const stage = asha.getByTestId('audience-stage');
    await stage.locator('[data-maths="graph"]').waitFor();
    assert.equal(await stage.locator('[data-maths="math"]').count(), await typeset().count());
    // Give the graph a letter, take out the ruler, and slide.
    await teacher.locator('.dock').getByRole('button', { name: 'Select' }).click();
    await teacher.locator('.surface [data-maths="graph"]').click();
    await teacher.getByTestId('graph-scrub').getByRole('button', { name: /^Edit/ }).click();
    await maths.getByTestId('graph-fn-0').fill('x^2 - k');
    await stage.getByText(/^k = 1$/).waitFor();
    const slider = maths.getByTestId('letter-k');
    await slider.focus();
    for (let i = 0; i < 30; i++) await slider.press('ArrowRight');
    await stage.getByText(/^k = 4$/).waitFor();
    await stage.getByText('(2, 0)').waitFor();
    await maths.getByTestId('maths-tab-geometry').click();
    await maths.getByTestId('kit-ruler').click();
    await teacher.getByTestId('ruler').waitFor();
    await asha.waitForTimeout(300);
    assert.equal(await asha.getByTestId('ruler').count(), 0);
    await shot(asha, 'm4-maths-audience.png');
    await maths.getByTestId('kit-away').click();
    await teacher.locator('.board-top').getByRole('button', { name: 'End' }).click();
    await teacher.getByRole('button', { name: 'End session' }).click();
    await teacher.getByRole('button', { name: 'Live studio' }).waitFor();
  });

  await step('Tools stay clear of each other from a laptop down to a narrow window', async () => {
    const clash = () => teacher.evaluate(() => {
      const box = (el) => el.getBoundingClientRect();
      const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      const dock = box(document.querySelector('.dock')), br = box(document.querySelector('.launcher'));
      const shown = [...document.querySelectorAll('.dock button')].map((b) => ({ n: b.ariaLabel, r: box(b) })).filter((b) => b.r.width && b.r.left < dock.right && b.r.right > dock.left);
      const top = [...document.querySelectorAll('.board-top .btn, .board-top .wordmark')].map((b) => ({ n: b.ariaLabel || b.textContent, r: box(b) })).filter((b) => b.r.width);
      const bad = [];
      for (const b of shown) if (hit({ left: Math.max(b.r.left, dock.left), right: Math.min(b.r.right, dock.right), top: b.r.top, bottom: b.r.bottom }, br)) bad.push(`BR over ${b.n}`);
      for (const list of [shown, top]) list.forEach((a, i) => list.slice(i + 1).forEach((b) => { if (hit(a.r, b.r)) bad.push(`${a.n} over ${b.n}`); }));
      if (document.documentElement.scrollWidth > innerWidth) bad.push('page scrolls sideways');
      return bad;
    });
    if (await maths.count()) await maths.getByRole('button', { name: 'Close Maths' }).click();
    for (const width of [1440, 1280, 1100, 768, 390]) {
      await teacher.setViewportSize({ width, height: 800 });
      await teacher.waitForTimeout(200);
      assert.deepEqual(await clash(), [], `closed at ${width}`);
      await teacher.getByTestId('open-maths').click();
      await maths.waitFor();
      await teacher.waitForTimeout(300);
      if (width > 1024) assert.deepEqual(await clash(), [], `maths open at ${width}`);
      else await shot(teacher, `m4-maths-${width}.png`);
      await maths.getByRole('button', { name: 'Close Maths' }).click();
    }
    await shot(teacher, 'm4-maths-narrow.png');
    await teacher.setViewportSize({ width: 1440, height: 900 });
  });

  await step('Everything still works offline after a reload', async () => {
    await teacher.waitForTimeout(1500);
    await teacher.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await teacher.reload();
    await teacher.context().setOffline(true);
    await teacher.reload();
    await typeset().first().waitFor({ timeout: 20_000 });
    await teacher.getByTestId('open-maths').click();
    await maths.getByTestId('calc-input').fill('sqrt(2)^2');
    await maths.getByTestId('calc-input').press('Enter');
    await maths.getByTestId('calc-row').first().waitFor();
    await teacher.context().setOffline(false);
    assert.deepEqual(errors, []);
  });
} finally {
  await browser.close();
  srv.finish('m4-maths.json');
}
