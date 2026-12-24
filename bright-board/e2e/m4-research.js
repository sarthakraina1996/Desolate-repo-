// M4 Astra research in the browser: the library and the web. A teacher saves a board with a PDF
// to the organisation, adds it to the Astra library, and finds a passage in it from another
// board; the citation opens the right page. A colleague without access finds nothing. Web: the
// public query is shown with a name taken out; with web lookup off only "Open Google Search" is
// offered; once the organisation turns it on, a fake Google endpoint (no real request is made)
// answers with grounded citations and a source becomes a reference card that Undo removes.
// Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m4-research.js
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage, memberPage, out, root } from './harness.js';

const ANSWER = 'Glass slows light to about two thirds of its speed in a vacuum.';
const googleCalls = [];
async function fakeFetch(url, init) {
  const u = new URL(url);
  if (u.hostname === 'vertexaisearch.cloud.google.com') return new Response(null, { status: 302, headers: { location: 'https://en.wikipedia.org/wiki/Refractive_index' } });
  if (u.hostname === 'generativelanguage.googleapis.com') {
    googleCalls.push(JSON.parse(init.body));
    return Response.json({ candidates: [{ content: { parts: [{ text: ANSWER }] }, groundingMetadata: {
      webSearchQueries: ['speed of light in glass'],
      searchEntryPoint: { renderedContent: '<style>a{font:14px sans-serif;color:#1a0dab}</style><a href="https://www.google.com/search?q=speed+of+light+in+glass" target="_blank">speed of light in glass</a>' },
      groundingChunks: [{ web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc', title: 'wikipedia.org' } }],
      groundingSupports: [{ segment: { startIndex: 0, endIndex: Buffer.byteLength(ANSWER), text: ANSWER }, groundingChunkIndices: [0] }],
    } }] });
  }
  return globalThis.fetch(url, init);
}

const srv = await startServer('research', { BB_GEMINI_API_KEY: 'e2e-key-not-a-real-key', BB_ASTRA_WEB_MODEL: 'fake-grounded-model' }, { fetchImpl: fakeFetch });
const step = (t, fn) => srv.step(t, fn);
const browser = await chromium.launch();
const shot = (page, name) => page.screenshot({ path: path.join(out, name) });

try {
  console.log(`Bright Board M4 research on ${srv.base}`);
  let teacher; let opticsPath;
  const errors = [];
  const astra = () => teacher.locator('.astra-panel');
  const openAstra = async () => { if (!(await astra().isVisible())) { await teacher.getByTestId('open-astra').click(); await teacher.getByTestId('astra-change').click(); } await astra().waitFor(); };

  await step('A teacher saves a board with a textbook PDF to the organisation', async () => {
    ({ page: teacher } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 }, saveTo: 'organisation' }));
    srv.page = teacher;
    teacher.on('pageerror', (e) => errors.push(e.message));
    await teacher.getByRole('button', { name: /New board/ }).click();
    await teacher.waitForURL(/\/board\//);
    opticsPath = new URL(teacher.url()).pathname;
    await teacher.getByRole('button', { name: 'More', exact: true }).click(); await teacher.getByRole('button', { name: 'Import' }).click();
    await teacher.locator('input[type=file][accept*=".pdf"]').setInputFiles(path.join(root, 'samples', 'Physics textbook.pdf'));
    await teacher.locator('.pane', { hasText: 'Physics textbook.pdf' }).first().waitFor();
    await teacher.getByTestId('sync-status').filter({ hasText: 'Saved in the cloud' }).waitFor({ timeout: 30_000 });
  });

  await step('Its owner adds it to the Astra library and sees it being read', async () => {
    await openAstra();
    await teacher.getByTestId('astra-scope-library').click();
    await assert.doesNotReject(teacher.getByTestId('astra-scope-label').filter({ hasText: 'Library: saved boards you can open' }).waitFor());
    await teacher.getByTestId('astra-library-state').filter({ hasText: 'This board is not in the library' }).waitFor();
    await teacher.getByTestId('astra-library-add').click();
    await teacher.getByTestId('astra-library-state').filter({ hasText: /In the library · \d+ passages/ }).waitFor({ timeout: 20_000 });
    await teacher.getByTestId('astra-library-bar').filter({ hasText: '1 board you can open is in the library.' }).waitFor();
  });

  await step('From another board, Find in the library cites the PDF page and Open goes there', async () => {
    await teacher.locator('.board-top .wordmark, .board-top [aria-label*="home" i]').first().click().catch(() => teacher.goto(srv.base));
    await teacher.getByRole('button', { name: /New board/ }).click();
    await teacher.waitForURL((u) => u.pathname !== opticsPath && /\/board\//.test(u.pathname));
    await openAstra();
    await teacher.getByTestId('astra-scope-library').click();
    await teacher.getByTestId('astra-cmd-search').click();
    await teacher.getByTestId('astra-prompt').fill('why does violet bend most');
    await teacher.getByTestId('astra-send').click();
    const answer = teacher.getByTestId('astra-answer').last();
    await answer.filter({ hasText: /Found \d+ matching passage/ }).waitFor();
    const src = answer.getByTestId('astra-source').filter({ hasText: 'Physics textbook.pdf · page 2' }).first();
    await src.waitFor();
    await shot(teacher, 'm4-library.png');
    await src.getByRole('button', { name: /^Open / }).click();
    await teacher.waitForURL((u) => u.pathname === opticsPath);
    await teacher.locator('.pane', { hasText: 'Physics textbook.pdf' }).first().getByText('2 of 3').waitFor();
  });

  await step('A colleague who cannot open that board finds nothing in the library', async () => {
    const { page: ravi, ctx } = await memberPage(srv, browser, { email: 'ravi@e2e.test', displayName: 'Ravi Kumar', memberId: 'T-0002', role: 'teacher', saveTo: 'organisation' });
    await ravi.getByRole('button', { name: /New board/ }).click();
    await ravi.waitForURL(/\/board\//);
    await ravi.getByTestId('open-astra').click(); await ravi.getByTestId('astra-change').click();
    await ravi.getByTestId('astra-scope-library').click();
    await ravi.getByTestId('astra-library-bar').filter({ hasText: '0 boards you can open are in the library.' }).waitFor();
    await ravi.getByTestId('astra-cmd-search').click();
    await ravi.getByTestId('astra-prompt').fill('violet');
    await ravi.getByTestId('astra-send').click();
    await ravi.getByTestId('astra-answer').filter({ hasText: 'Nothing in the library boards you can open matches those words.' }).waitFor();
    await ctx.close();
  });

  await step('Web: the public query leaves out a name; with lookup off only a Google link is offered', async () => {
    await openAstra();
    await teacher.getByTestId('astra-scope-web').click();
    await teacher.getByTestId('astra-web-note').filter({ hasText: 'Live web lookup is off for your organisation' }).waitFor();
    await teacher.getByTestId('astra-prompt').fill('Meera Rao wants the speed of light in glass');
    await teacher.getByTestId('astra-send').click();
    const card = teacher.getByTestId('astra-web').last();
    assert.equal(await card.getByTestId('astra-web-query').inputValue(), 'wants the speed of light in glass');
    await card.getByTestId('astra-web-removed').filter({ hasText: 'name' }).waitFor();
    assert.equal(await card.getByTestId('astra-web-search').count(), 0);
    assert.equal(await card.getByTestId('astra-web-open').getAttribute('href'), 'https://www.google.com/search?q=wants%20the%20speed%20of%20light%20in%20glass&safe=active');
    assert.equal(googleCalls.length, 0);
  });

  await step('With lookup on, an approved query returns a cited answer; a source becomes a reference card and Undo removes it', async () => {
    // The organisation's owner turns on web lookup (through the same service the Admin page uses).
    const ownerRow = srv.app.locals.db.prepare("SELECT * FROM users WHERE email = 'owner@e2e-school.test'").get();
    srv.app.locals.admin.updateSettings(ownerRow, { astraWeb: true });
    await teacher.getByTestId('astra-scope-board').click();
    await teacher.getByTestId('astra-scope-web').click();
    await teacher.getByTestId('astra-prompt').fill('speed of light in glass');
    await teacher.getByTestId('astra-send').click();
    const card = teacher.getByTestId('astra-web').last();
    await card.getByTestId('astra-web-search').click();
    const result = card.getByTestId('astra-web-result');
    await result.filter({ hasText: ANSWER }).waitFor();
    assert.equal(googleCalls.length, 1);
    assert.deepEqual(googleCalls[0].contents, [{ role: 'user', parts: [{ text: 'speed of light in glass' }] }]);
    const src = result.getByTestId('astra-web-source').first();
    assert.equal(await src.getByRole('link').first().getAttribute('href'), 'https://en.wikipedia.org/wiki/Refractive_index');
    await src.filter({ hasText: 'en.wikipedia.org · Publication date not given' }).waitFor();
    await result.getByTestId('astra-web-suggestions').waitFor();
    await src.getByTestId('astra-web-add').click();
    const ink = teacher.locator('.pane', { hasText: 'Whiteboard' }).first().locator('svg.ink');
    await teacher.waitForFunction(() => [...document.querySelectorAll('.pane svg.ink')].some((s) => s.textContent.replace(/\s+/g, '').includes('https://en.wikipedia.org/wiki/Refractive_index')));
    await shot(teacher, 'm4-web.png');
    await src.getByTestId('astra-web-undo').click();
    await teacher.waitForFunction(() => ![...document.querySelectorAll('.pane svg.ink')].some((s) => s.textContent.includes('Refractive_index')));
    void ink;
  });

  await step('Read: text in a picture is recognised on this device, checked, then used by Astra', async () => {
    // A "scanned" picture of printed text, made here.
    const maker = await browser.newPage({ viewport: { width: 900, height: 260 } });
    await maker.setContent('<body style="margin:0;background:#fff"><p style="font:600 40px Arial,sans-serif;margin:40px;color:#111">The refractive index of crown glass is 1.52</p></body>');
    const png = path.join(out, 'm4-ocr-source.png');
    await maker.screenshot({ path: png });
    await maker.close();
    await teacher.getByRole('button', { name: 'More', exact: true }).click(); await teacher.getByRole('button', { name: 'Import' }).click();
    await teacher.locator('input[type=file][accept*=".pdf"]').setInputFiles(png);
    await teacher.locator('.pane', { hasText: 'm4-ocr-source.png' }).first().waitFor();
    await teacher.locator('.pane', { hasText: 'm4-ocr-source.png' }).first().getByText('m4-ocr-source.png').first().click();
    await teacher.getByTestId('astra-scope-page').click();
    await teacher.getByTestId('astra-ocr').filter({ hasText: 'Read text in m4-ocr-source.png' }).click();
    const item = teacher.getByTestId('astra-ocr-item').last();
    const box = item.getByTestId('astra-ocr-text');
    await box.waitFor({ timeout: 90_000 });
    const got = await box.inputValue();
    assert.match(got, /refractive index of crown glass is 1\.52/i, got);
    await item.getByTestId('astra-ocr-use').click();
    await teacher.getByTestId('astra-cmd-search').click();
    await teacher.getByTestId('astra-prompt').fill('crown glass');
    await teacher.getByTestId('astra-send').click();
    await teacher.getByTestId('astra-answer').last().getByTestId('astra-source').filter({ hasText: 'm4-ocr-source.png (recognised text, checked)' }).waitFor();
  });

  await step('Read: block letters written with the pen are recognised as a draft to check', async () => {
    await teacher.goto(srv.base);
    await teacher.getByRole('button', { name: /New board/ }).click();
    await teacher.waitForURL(/\/board\//);
    await openAstra();
    const pane = teacher.locator('.pane').first();
    await teacher.locator('.dock').getByRole('button', { name: 'Pen', exact: true }).click();
    const b = await pane.locator('.surface').boundingBox();
    const ox = b.x + 60; const oy = b.y + 120; const H = 90; const W = 55; const gap = 30;
    // F I L M as straight pen strokes.
    const letters = [
      [[[0, 0], [0, H]], [[0, 0], [W, 0]], [[0, H / 2], [W * 0.8, H / 2]]],
      [[[W / 2, 0], [W / 2, H]], [[W * 0.15, 0], [W * 0.85, 0]], [[W * 0.15, H], [W * 0.85, H]]],
      [[[0, 0], [0, H]], [[0, H], [W, H]]],
      [[[0, H], [0, 0], [W / 2, H * 0.6], [W, 0], [W, H]]],
    ];
    for (let i = 0; i < letters.length; i++) {
      for (const stroke of letters[i]) {
        const pts = stroke.map(([x, y]) => [ox + i * (W + gap) + x, oy + y]);
        await teacher.mouse.move(pts[0][0], pts[0][1]);
        await teacher.mouse.down();
        for (let k = 1; k < pts.length; k++) {
          const [x0, y0] = pts[k - 1]; const [x1, y1] = pts[k];
          for (let t = 1; t <= 8; t++) await teacher.mouse.move(x0 + ((x1 - x0) * t) / 8, y0 + ((y1 - y0) * t) / 8);
        }
        await teacher.mouse.up();
      }
    }
    await teacher.getByTestId('astra-ocr').filter({ hasText: 'Read handwriting on Whiteboard · page 1' }).click();
    const item = teacher.getByTestId('astra-ocr-item').last();
    const box = item.getByTestId('astra-ocr-text');
    await item.locator('.astra-busy').waitFor({ state: 'detached', timeout: 90_000 });
    const got = (await box.count()) ? await box.inputValue() : '';
    console.log(`    handwriting read as: ${JSON.stringify(got)}`);
    await shot(teacher, 'm4-ocr.png');
    assert.match(got.replace(/\s+/g, ''), /FILM/i, `recognised ${JSON.stringify(got)}`);
    assert.deepEqual(errors, []);
  });
} finally {
  await browser.close();
  srv.finish('m4-research.json');
}
