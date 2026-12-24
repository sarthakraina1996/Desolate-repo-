// The Claude edition in a browser, inside a sandboxed frame like the one claude.ai uses, with
// stand-ins for Claude's services (tests/fake-claude.js). Nothing here reaches claude.ai.
// Run with: npm run build:claude && node --disable-warning=ExperimentalWarning e2e/m5-claude.js
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import { openTools } from './toolbar.js';
import { chromium, root, out } from './harness.js';
import { freePort } from './port.js';
import { createStore, dbOver } from '../tests/fake-claude.js';

const dist = path.join(root, 'client', 'dist-claude');
if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('Run npm run build:claude first.');
fs.mkdirSync(out, { recursive: true });
const port = await freePort();
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', wasm: 'application/wasm', woff2: 'font/woff2', txt: 'text/plain' };
const asked404 = [];
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/view') { res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><html lang="en"><title>Viewer</title><style>body{margin:0}iframe{border:0;width:100vw;height:100vh;display:block}</style><main aria-label="Viewer"><h1 style="position:absolute;opacity:0">Viewer</h1><iframe id="f" title="Bright Board" src="/art/" sandbox="allow-scripts allow-same-origin allow-forms" allow="fullscreen"></iframe></main>'); }
  const file = path.join(dist, p.replace(/^\/art\//, '') || 'index.html');
  if (!p.startsWith('/art/') || !file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { asked404.push(p); res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', TYPES[file.split('.').pop()] || 'application/octet-stream');
  return fs.createReadStream(file).pipe(res);
});
await new Promise((r) => { server.listen(port, r); });

// Runs in the page before its own scripts, as claude.ai's runtime does.
function installClaude({ uid, has }) {
  if (window === window.top) return;
  const call = async (...a) => { const r = await window.__store(...a); if (r.error) throw r.error; return r.value; };
  const dbOver = new Function(`return ${window.__dbOver}`)();
  const calls = (window.__calls = { sample: [], saved: [], spoken: [], started: [] });
  const events = () => { const l = new Set(); return { on: (f) => { l.add(f); return () => l.delete(f); }, emit: (e) => l.forEach((f) => f(e)) }; };
  const partial = events(), final = events(), state = events();
  const sample = async (input, opts = {}) => {
    calls.sample.push({ input, opts: { webSearch: opts.webSearch, cache: opts.cache } });
    if (window.__sample?.error) throw { code: window.__sample.error, message: 'x' };
    await new Promise((r) => { setTimeout(r, 30); });
    if (opts.webSearch) return { text: 'Light travels at about 2 × 10^8 m/s in glass (https://physics.example/glass). See also https://made-up.example/x.', truncated: false, sources: [{ url: 'https://physics.example/glass', title: 'Light in glass' }, { url: 'javascript:alert(1)', title: 'bad' }] };
    return { text: '```json\n{"answer":"The board says light bends towards the normal [c1].","citations":["c1"],"actions":[{"tool":"add_text","citations":["c1"],"args":{"pane":"PANE","title":"Key point","text":"Light bends towards the normal in glass."}}]}\n```', truncated: false };
  };
  sample.limits = async () => ({ maxPromptBytes: 262144, webSearch: true });
  const caps = {
    db: dbOver(call), user: { id: async () => uid, can: async () => true }, sample,
    downloads: { save: async ({ filename, data }) => { if (window.__decline) throw { code: 'declined' }; calls.saved.push({ filename, bytes: Array.from(new Uint8Array(await new Blob([data]).arrayBuffer())) }); return { status: 'completed' }; } },
    dictation: {
      onPartial: partial.on, onFinal: final.on, onState: state.on, active: () => false,
      start: (o) => { if (!navigator.userActivation?.isActive) return Promise.reject({ code: 'no_gesture' }); calls.started.push(o || null); state.emit({ state: 'listening' }); setTimeout(() => partial.emit({ text: 'what bends' }), 80); setTimeout(() => final.emit({ text: 'What bends light?' }), 200); return Promise.resolve(); },
      stop: async () => { state.emit({ state: 'idle', reason: 'stopped' }); },
    },
    tts: { speak: async (l) => { calls.spoken.push(l); await new Promise((r) => { setTimeout(r, 300); }); return { reason: 'ended' }; }, stop: () => {}, onState: () => () => {} },
  };
  window.claude = Object.freeze({ use: (n) => Promise.resolve(has.includes(n) ? caps[n] : null) });
}

const store = createStore();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], results = [];
const ALL = ['db', 'user', 'sample', 'downloads', 'dictation', 'tts'];
async function device({ uid = 'u_meera', has = ALL, viewport = { width: 1280, height: 800 }, from = store } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  await ctx.exposeFunction('__store', (kind, p, data) => { try { return { value: from.op(kind, p, data) }; } catch (e) { return { error: { code: e.code, message: e.message } }; } });
  await ctx.addInitScript(({ src, freeze }) => { window.__dbOver = `(() => { const freeze = ${freeze}; return ${src}; })()`; }, { src: dbOver.toString(), freeze: '(o) => { if (o && typeof o === "object") { Object.values(o).forEach(freeze); Object.freeze(o); } return o; }' });
  await ctx.addInitScript(installClaude, { uid, has });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  page.on('pageerror', (e) => errors.push(e.message));
  const open = async () => { await page.goto(`http://localhost:${port}/view`); await page.frameLocator('#f').getByRole('button', { name: /New board/ }).waitFor(); return page.frames().find((f) => f.url().includes('/art/')); };
  return { ctx, page, open, f: await open() };
}
let shown;
async function step(title, fn) {
  const t = Date.now();
  try { await fn(); results.push({ name: title, ok: true, ms: Date.now() - t }); console.log(`  ✓ ${title} (${Date.now() - t} ms)`); }
  catch (e) { await shown?.screenshot({ path: path.join(out, 'failure-claude.png') }).catch(() => {}); results.push({ name: title, ok: false, error: e.message }); console.log(`  ✗ ${title}\n    ${e.stack?.split('\n').slice(0, 5).join('\n    ')}`); throw e; }
}
const shot = (page, name) => page.screenshot({ path: path.join(out, name) });
const synced = (f, v) => f.getByTestId('sync-status').filter({ hasText: v ? `Saved in the cloud · v${v}` : 'Saved in the cloud' }).waitFor({ timeout: 20_000 });

try {
  let a, id;
  await step('Home opens without signing in, and shows only what works here', async () => {
    a = await device(); shown = a.page;
    const home = await a.f.locator('body').innerText();
    for (const gone of ['Sign out', 'Live studio', 'Admin']) assert.ok(!home.includes(gone), gone);
    await a.f.getByRole('button', { name: /^Your account/ }).click(); assert.equal(await a.f.getByRole('button', { name: 'Sign out' }).count(), 0); await a.f.locator('.side-me').click();
    await a.f.getByText('need the full Bright Board server').waitFor();
    await a.f.getByText('kept on this device and privately on Claude').waitFor();
    await shot(a.page, 'm5-home.png');
  });

  await step('A board starts from a template', async () => {
    await a.f.getByRole('button', { name: 'Templates' }).click();
    await a.f.getByText('Cornell notes').click();
    await a.f.locator('.surface').getByText('Topic and date').first().waitFor();
    id = `bb_${/#board-(.+)$/.exec(a.f.url())[1]}`;
  });

  await step('The board is saved to the person’s private space on Claude', async () => {
    await synced(a.f, 1);
    assert.ok([...store.docs.keys()].every((k) => k.startsWith('data/users/u_meera/main/')));
    assert.ok(store.docs.has(`data/users/u_meera/main/boards/${id}`));
  });

  await step('A picture and a 3D building open beside the board and are saved too', async () => {
    await a.f.locator('input[type=file][multiple]').setInputFiles(path.join(root, 'samples', 'Prism.png'));
    await a.f.locator('.pane', { hasText: 'Prism.png' }).first().waitFor();
    await a.f.locator('input[type=file][multiple]').setInputFiles(path.join(root, 'tests', 'fixtures', 'files', 'pavilion.ifc'));
    await a.f.locator('.pane', { hasText: 'pavilion.ifc' }).locator('canvas').waitFor({ timeout: 20_000 });
    await synced(a.f);
    await assert.doesNotReject(async () => { for (let i = 0; i < 60; i++) { if ([...store.docs.keys()].filter((k) => k.includes('/files/')).length === 2) return; await a.page.waitForTimeout(250); } throw new Error('originals not saved'); });
    await shot(a.page, 'm5-board.png');
  });

  await step('Astra asks Claude with the chosen scope, and its citation and proposal are checked', async () => {
    await a.f.getByTestId('open-astra').click(); await a.f.getByTestId('astra-change').click();
    await a.f.getByTestId('astra-model').filter({ hasText: 'Claude' }).waitFor();
    assert.equal(await a.f.getByTestId('astra-scope-library').count(), 0);
    await a.f.getByTestId('astra-scope-board').click();
    await a.f.getByTestId('astra-prompt').fill('What is this for?');
    await a.f.getByTestId('astra-send').click();
    const ans = a.f.getByTestId('astra-answer').last();
    await ans.getByText('light bends towards the normal').first().waitFor();
    await ans.getByTestId('cite-c1').first().waitFor();
    const { input, opts } = (await a.f.evaluate(() => window.__calls.sample)).at(-1);
    assert.equal(opts.cache, false);
    assert.match(input[1].content, /Questions and key words/);
    assert.match(input[0].content, /JSON Schema/);
    assert.ok(!JSON.stringify(input).includes('u_meera'), 'no account id is sent');
    // It named a pane that is not on the board, so nothing is offered for the board.
    await ans.getByText(/It was left out/).waitFor();
    assert.equal(await ans.getByTestId('astra-apply').count(), 0);
  });

  await step('Voice typing starts from the click and fills the question; answers can be read aloud', async () => {
    await a.f.getByTestId('astra-mic').click();
    await assert.doesNotReject(async () => { for (let i = 0; i < 40; i++) { if (/What bends light\?/.test(await a.f.getByTestId('astra-prompt').inputValue())) return; await a.page.waitForTimeout(100); } throw new Error('no words'); });
    assert.deepEqual(await a.f.evaluate(() => window.__calls.started), [{ language: 'en' }]);
    await a.f.getByTestId('astra-mic').click();
    await a.f.getByRole('button', { name: /Read aloud/ }).last().click();
    await a.page.waitForTimeout(150);
    assert.match(JSON.stringify(await a.f.evaluate(() => window.__calls.spoken)), /light bends/);
  });

  await step('Web lookup sends only the approved words, and keeps only links the search returned', async () => {
    await a.f.getByTestId('astra-scope-web').click();
    await a.f.getByTestId('astra-prompt').fill('speed of light in glass, email meera@school.test');
    await a.f.getByTestId('astra-send').click();
    const card = a.f.getByTestId('astra-web').last();
    const q = await card.getByTestId('astra-web-query').inputValue();
    assert.ok(!q.includes('@'), q);
    const before = (await a.f.evaluate(() => window.__calls.sample.length));
    await card.getByTestId('astra-web-search').click();
    const r = card.getByTestId('astra-web-result');
    await r.getByText('2 × 10^8').waitFor();
    assert.equal(await r.getByTestId('astra-web-source').count(), 1);
    assert.ok(!(await r.innerText()).includes('made-up.example'));
    const calls = await a.f.evaluate(() => window.__calls.sample);
    assert.equal(calls.length, before + 1);
    assert.equal(calls.at(-1).opts.webSearch, true);
    assert.ok(!JSON.stringify(calls.at(-1)).includes('Questions and key words'), 'nothing from the board');
    await shot(a.page, 'm5-astra.png');
  });

  await step('When the person does not allow Claude, Astra says so and still finds passages', async () => {
    await a.f.evaluate(() => { window.__sample = { error: 'not_granted' }; });
    await a.f.getByTestId('astra-scope-board').click();
    await a.f.getByTestId('astra-cmd-explain').click();
    await a.f.getByTestId('astra-prompt').fill('');
    await a.f.getByTestId('astra-send').click();
    await a.f.getByTestId('astra-answer').last().getByText(/could not answer|not allowed/).first().waitFor();
    await a.f.getByRole('button', { name: 'Close Astra' }).click();
  });

  await step('A copy is offered as a file, and declining is respected', async () => {
    await a.f.getByRole('button', { name: 'Save', exact: true }).first().click();
    await a.f.getByRole('heading', { name: 'Save session' }).waitFor();
    await shot(a.page, 'm5-save.png');
    await a.f.locator('.save-screen').getByRole('button', { name: 'Save to device' }).first().click();
    await assert.doesNotReject(async () => { for (let i = 0; i < 60; i++) { if (await a.f.evaluate(() => window.__calls.saved.length)) return; await a.page.waitForTimeout(100); } throw new Error('nothing saved'); });
    const file = await a.f.evaluate(() => window.__calls.saved[0]);
    assert.match(file.filename, /\.brightboard\.zip$/);
    fs.writeFileSync(path.join(out, 'm5-copy.brightboard.zip'), Buffer.from(file.bytes));
    await a.f.evaluate(() => { window.__decline = true; });
    await a.f.getByRole('button', { name: 'SVG' }).click();
    await a.f.getByText('Nothing was saved.').waitFor();
  });

  let b;
  await step('A second device of the same person gets the board, with its picture and building', async () => {
    b = await device(); shown = b.page;
    await b.f.locator('.board-open').first().click();
    await b.f.locator('.pane', { hasText: 'Prism.png' }).locator('image, img').first().waitFor();
    await b.f.locator('.pane', { hasText: 'pavilion.ifc' }).locator('canvas').waitFor({ timeout: 20_000 });
    assert.ok(b.f.url().endsWith(id.replace('bb_', '#board-')));
  });

  await step('A lesson plan is written on one device, kept on Claude, and started on the other', async () => {
    await a.page.keyboard.press('Escape'); await a.f.locator('.save-screen').waitFor({ state: 'detached' });
    await a.f.getByRole('button', { name: 'Bright Board home' }).click(); await a.f.getByRole('button', { name: 'Lessons', exact: true }).click(); await a.f.getByRole('button', { name: 'New lesson', exact: true }).click();
    await a.f.getByRole('dialog').getByLabel('Title').fill('Pavilion walk'); await a.f.getByRole('button', { name: 'Add and write it' }).click(); await a.f.getByTestId('plan-total').waitFor();
    assert.match(a.f.url(), /#lesson-/);
    for (let i = 0; i < 60 && ![...store.docs].some(([k, v]) => k.includes('/plans/') && v.includes('Pavilion walk')); i++) await a.page.waitForTimeout(100);
    const c = await device(); shown = c.page;
    await c.f.getByRole('button', { name: 'Lessons', exact: true }).click(); await c.f.getByTestId('week-plan').filter({ hasText: 'Pavilion walk' }).click(); await c.f.getByRole('button', { name: 'Start lesson' }).click();
    await c.f.getByTestId('lesson-bar').getByText('1 of 5').waitFor(); await c.ctx.close(); shown = b.page;
  });

  await step('Reloading the page returns to the same board', async () => {
    await b.f.evaluate(() => location.reload());
    await b.page.frameLocator('#f').locator('.pane', { hasText: 'pavilion.ifc' }).locator('canvas').waitFor({ timeout: 20_000 });
  });

  await step('Another person on the same page sees none of it', async () => {
    const c = await device({ uid: 'u_ravi' }); shown = c.page;
    await c.page.waitForTimeout(1500);
    assert.equal(await c.f.locator('.board-open').count(), 0);
    await c.ctx.close();
  });

  await step('With none of Claude’s services, the board still works and says where it is kept', async () => {
    const c = await device({ has: [], viewport: { width: 1024, height: 640 } }); shown = c.page;
    await c.f.getByText('stored privately on this device').waitFor();
    await c.f.locator('input[type=file][multiple]').first().setInputFiles(path.join(out, 'm5-copy.brightboard.zip'));
    await c.f.locator('.pane', { hasText: 'Prism.png' }).first().waitFor();
    await c.f.getByTestId('open-astra').click(); await c.f.getByTestId('astra-change').click();
    await c.f.getByTestId('astra-scope-board').click();
    assert.equal(await c.f.getByTestId('astra-mic').count(), 0);
    await c.f.getByTestId('astra-cmd-search').click();
    await c.f.getByTestId('astra-prompt').fill('summary');
    await c.f.getByTestId('astra-send').click();
    await c.f.getByTestId('astra-answer').last().getByText(/Found \d+ matching/).waitFor({ timeout: 20_000 });
    // On a short screen the choices fold, so the answer has room.
    assert.ok((await c.f.locator('.astra-body').boundingBox()).height > 220);
    await c.f.getByTestId('astra-change').click();
    await c.f.getByTestId('astra-cmd-quiz').waitFor();
    await shot(c.page, 'm5-short.png');
    await c.ctx.close();
  });

  await step('Text in a picture is read on the device', async () => {
    const f = b.page.frames().find((x) => x.url().includes('/art/')); shown = b.page;
    const maker = await browser.newPage({ viewport: { width: 900, height: 260 } });
    await maker.setContent('<body style="margin:0;background:#fff"><p style="font:600 40px Arial,sans-serif;margin:40px;color:#111">The refractive index of crown glass is 1.52</p></body>');
    await maker.screenshot({ path: path.join(out, 'm5-ocr-source.png') });
    await maker.close();
    await f.locator('input[type=file][multiple]').setInputFiles(path.join(out, 'm5-ocr-source.png'));
    await f.locator('.pane', { hasText: 'm5-ocr-source.png' }).first().waitFor();
    await f.getByTestId('open-astra').click();
    await f.getByTestId('astra-ocr').filter({ hasText: 'm5-ocr-source.png' }).click();
    const box = f.getByTestId('astra-ocr-text');
    await box.waitFor({ timeout: 40_000 });
    assert.match(await box.inputValue(), /refractive index of crown glass is 1\.52/i);
  });

  await step('A board is recorded and saved as a file; Go live offers only what works without a server', async () => {
    const c = await device({ uid: 'u_rec' }); shown = c.page;
    await c.f.getByRole('button', { name: /New board/ }).first().click(); await c.f.locator('.surface').waitFor();
    const tools = await openTools(c.f, 'Class'); await tools.getByRole('button', { name: 'Record', exact: true }).click();
    const d = c.f.getByRole('dialog', { name: 'Record this board' });
    await d.getByTestId('solo-record').click(); await d.getByText(/microphone did not start/).waitFor(); // this browser has none
    await d.getByLabel('My voice').uncheck(); await d.getByTestId('solo-record').click(); await c.f.getByTestId('rec-indicator').waitFor();
    const box = await c.f.locator('.surface').boundingBox(); await c.page.mouse.move(box.x + 200, box.y + 200); await c.page.mouse.down(); await c.page.mouse.move(box.x + 500, box.y + 300, { steps: 12 }); await c.page.mouse.up();
    await c.page.waitForTimeout(1500); await c.f.getByRole('button', { name: 'Stop recording' }).click();
    const r = c.f.getByRole('dialog', { name: 'Review the recording' }); assert.equal(await r.getByTestId('rec-save').count(), 0);
    await c.f.waitForFunction(() => document.querySelector('[data-testid="review-video"]')?.readyState >= 2); await shot(c.page, 'm5-claude-record.png'); // without a voice there is still a picture
    await r.getByRole('button', { name: 'Save the file' }).click(); await c.f.waitForFunction(() => window.__calls.saved.some((x) => /\.(webm|mp4)$/.test(x.filename) && x.bytes.length > 5000));
    await r.getByRole('button', { name: 'Close' }).first().click();
    const again = await openTools(c.f, 'Class'); await again.getByRole('button', { name: 'Go live' }).click();
    const g = c.f.getByRole('dialog', { name: 'Go live' }); await shot(c.page, 'm5-claude-golive.png');
    assert.deepEqual(await g.locator('.go-place').evaluateAll((l) => l.map((b) => b.disabled)), [true, true, false, true]);
    await c.ctx.close();
  });

  await step('Nothing failed quietly: no page errors and no missing files', async () => {
    assert.deepEqual(errors, []);
    assert.deepEqual(asked404.filter((p) => p !== '/favicon.ico'), []);
  });
} catch { /* reported above */ } finally {
  await browser.close();
  server.close();
  fs.writeFileSync(path.join(out, 'm5-claude.json'), JSON.stringify(results, null, 2));
  console.log(`\n${results.filter((r) => r.ok).length}/${results.length} steps passed.`);
  process.exit(results.every((r) => r.ok) ? 0 : 1);
}
