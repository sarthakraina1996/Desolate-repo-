// Slides, drawings and 3D models in the browser. Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m4-files.js
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage, out, root } from './harness.js';

const srv = await startServer('files');
const step = (t, fn) => srv.step(t, fn);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const shot = (page, name) => page.screenshot({ path: path.join(out, name) });
const S = (f) => path.join(root, 'samples', f), F = (f) => path.join(root, 'tests', 'fixtures', 'files', f);

try {
  console.log(`Bright Board files on ${srv.base}`);
  let t; const errors = [];
  const open = async (f) => { await t.locator('input[type=file][multiple]').setInputFiles(f); };
  const menu = async (pane, item) => { await t.getByRole('button', { name: `${pane} options` }).click(); await t.locator('.pane-menu .menu').getByRole('button', { name: item, exact: true }).click(); };
  const max = (title) => menu(title, 'Maximise this pane');
  const close = (title) => menu(title, 'Close pane');

  await step('A PowerPoint deck opens with its text, picture, table and chart, and turns page by page', async () => {
    ({ page: t } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } }));
    srv.page = t; t.setDefaultTimeout(15_000);
    t.on('pageerror', (e) => errors.push(e.message));
    t.on('console', (m) => { if (/Content Security|Refused to/.test(m.text())) errors.push(m.text()); });
    await t.getByRole('button', { name: /New board/ }).click();
    await t.waitForURL(/\/board\//);
    await open(S('Refraction slides.pptx'));
    const s = t.getByTestId('slide');
    await s.getByText('Refraction of light').waitFor();
    await max('Refraction slides.pptx');
    const next = t.getByRole('button', { name: 'Next page' });
    await next.click(); await next.click();
    await s.getByText('Shapes and a picture').waitFor();
    await t.waitForFunction(() => document.querySelector('[data-testid=slide] img')?.naturalWidth > 0);
    await shot(t, 'm4-files-slide.png');
    await next.click();
    await s.getByText('197 000 km/s').waitFor();
    await menu('Refraction slides.pptx', 'All slides');
    await shot(t, 'm4-files-sorter.png');
    await t.getByRole('button', { name: /Slide 1:/ }).click();
    await menu('Refraction slides.pptx', 'Speaker notes');
    await t.getByText('Ask who has seen a bent straw in water.').waitFor();
  });

  await step('Ink on a slide stays with that slide, and the slide goes to a whiteboard with it', async () => {
    const b = await t.getByTestId('slide').boundingBox();
    await t.locator('.dock').getByRole('button', { name: 'Pen' }).click();
    await t.mouse.move(b.x + 200, b.y + 200); await t.mouse.down(); await t.mouse.move(b.x + 420, b.y + 260, { steps: 14 }); await t.mouse.up();
    const ink = () => t.locator('.pane.maximised svg.ink > g > path[fill]:not(.live)').count();
    assert.equal(await ink(), 1);
    await t.getByRole('button', { name: 'Next page' }).click();
    assert.equal(await ink(), 0);
    await t.getByRole('button', { name: 'Previous page' }).click();
    await menu('Refraction slides.pptx', 'Put this slide on a whiteboard');
    await t.getByText('Added to the whiteboard.').last().waitFor();
    await menu('Refraction slides.pptx', 'Restore layout');
    const board = t.locator('.pane').filter({ has: t.getByRole('heading', { name: 'Whiteboard' }) });
    await board.locator('image, img').first().waitFor();
    assert.equal(await board.locator('svg.ink > g > path[fill]:not(.live)').count(), 1, 'the ink came along');
    await shot(t, 'm4-files-to-board.png');
    await close('Refraction slides.pptx');
  });

  await step('A DXF plan opens to scale: layers switch, and a wall measures exactly 8 m', async () => {
    await open(S('Shop floor.dxf'));
    const d = t.getByTestId('drawing');
    await d.waitFor();
    await max('Shop floor.dxf');
    await d.getByText('Showroom').waitFor();
    await t.getByRole('button', { name: 'Layers', exact: true }).click();
    const side = t.getByRole('complementary', { name: 'Layers' });
    assert.equal(await side.getByLabel('Show HIDDEN').isChecked(), false);
    await side.getByLabel('Show TEXT').uncheck();
    await d.getByText('Showroom').waitFor({ state: 'detached' });
    await side.getByLabel('Show TEXT').check();
    await t.getByRole('button', { name: 'Layers', exact: true }).click();
    await t.getByRole('button', { name: 'Measure', exact: true }).click();
    // The two bottom corners of the outer wall, pressed a few pixels off: they snap.
    const c = await d.evaluate((svg) => [[0, 0], [8000, 0]].map(([x, y]) => { const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()); return [p.x, p.y]; }));
    await t.mouse.click(c[0][0] + 5, c[0][1] - 4);
    await t.mouse.click(c[1][0] - 4, c[1][1] + 5);
    assert.equal(await t.getByTestId('measured').textContent(), '8 m');
    await shot(t, 'm4-files-drawing.png');
    await t.getByRole('button', { name: 'Keep on page' }).click();
    await t.locator('.pane.maximised svg.ink text', { hasText: '8 m' }).waitFor();
    await t.locator('.measure-bar').getByRole('button', { name: 'Done' }).click();
    await menu('Shop floor.dxf', 'Restore layout');
    await close('Shop floor.dxf');
  });

  await step('A picture is measured only after its scale is set from a known length', async () => {
    await open(S('Prism.png'));
    await t.getByRole('heading', { name: 'Prism.png' }).waitFor();
    await menu('Prism.png', 'Measure on this picture');
    const b = await t.getByTestId('measure-layer').boundingBox();
    await t.getByText('Mark a length you know').waitFor();
    await t.mouse.click(b.x + 100, b.y + 200); await t.mouse.click(b.x + 200, b.y + 200);
    await t.getByLabel('Known length').fill('5'); await t.getByRole('combobox', { name: 'Unit' }).selectOption('cm');
    await t.getByRole('button', { name: 'Set scale' }).click();
    await t.mouse.click(b.x + 100, b.y + 260); await t.mouse.click(b.x + 300, b.y + 260);
    assert.equal(await t.getByTestId('measured').textContent(), '10 cm');
    await t.locator('.measure-bar').getByRole('button', { name: 'Done' }).click();
    await close('Prism.png');
  });

  const model = async (f, name) => { await open(F(f)); const p = t.locator('.pane').filter({ has: t.getByRole('heading', { name }) }).getByTestId('model-pane'); await p.and(t.locator('[data-size]')).waitFor(); return p; };
  await step('STL, OBJ and GLB open at their true size with their parts', async () => {
    let p = await model('box.stl', 'box.stl');
    assert.equal(await p.getAttribute('data-size'), '4 1 2'); // 4 × 2 × 1, stood upright
    await close('box.stl');
    p = await model('cylinder.obj', 'cylinder.obj');
    assert.deepEqual((await p.getAttribute('data-size')).split(' ').map((x) => Math.round(Number(x))), [2, 3, 2]);
    await close('cylinder.obj');
    p = await model('table.glb', 'table.glb');
    assert.equal(await p.getAttribute('data-parts'), '5');
    await p.getByRole('button', { name: 'Parts', exact: true }).click();
    await p.getByText('Table top').first().waitFor();
    await shot(t, 'm4-files-glb.png');
    await p.getByLabel('Show Table top').uncheck();
    await close('table.glb');
  });

  await step('An IFC building shows storeys, properties and a cut, and measures its wall', async () => {
    const p = await model('pavilion.ifc', 'pavilion.ifc');
    await max('pavilion.ifc');
    assert.equal(await p.getAttribute('data-parts'), '5');
    await p.getByRole('button', { name: 'Parts', exact: true }).click();
    await p.getByRole('button', { name: /South wall/ }).click();
    await p.getByText(/FireRating: REI 60/).waitFor();
    await shot(t, 'm4-files-ifc.png');
    await p.getByRole('button', { name: 'Parts', exact: true }).click();
    await p.getByRole('button', { name: 'Front', exact: true }).click();
    await p.getByRole('button', { name: 'Measure', exact: true }).click();
    // The South wall seen from the front: its outline is found in a picture of the pane, then its two
    // lower corners are pressed a few pixels off. They are 6 m apart.
    const png = (await p.screenshot()).toString('base64');
    const [x0, x1, y1] = await t.evaluate(async (d) => {
      const i = new Image(); i.src = `data:image/png;base64,${d}`; await i.decode();
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
      const h = Math.floor(i.height * 0.86), q = g.getImageData(0, 60, i.width, h - 60).data; let best = null;
      // The lowest row that is mostly line: the foot of the wall.
      for (let y = 0; y < h - 60; y++) { const xs = []; for (let x = 0; x < i.width; x++) { const k = (y * i.width + x) * 4; if (q[k] + q[k + 1] + q[k + 2] < 640) xs.push(x); } if (xs.length > i.width * 0.5) best = [xs[0], xs.at(-1), y + 60]; }
      return best;
    }, png);
    const at = await p.boundingBox();
    await t.mouse.click(at.x + x0 + 5, at.y + y1 - 5); await t.mouse.click(at.x + x1 - 5, at.y + y1 - 5);
    assert.equal(await p.getByTestId('model-distance').textContent(), '6 m');
    await shot(t, 'm4-files-ifc-measure.png');
    await t.locator('.link-hint').getByRole('button', { name: 'Done' }).click();
    await p.getByRole('button', { name: 'Corner', exact: true }).click();
    await p.getByRole('button', { name: 'Cut through' }).click();
    await p.getByRole('button', { name: 'Top', exact: true }).first().click();
    await shot(t, 'm4-files-ifc-cut.png');
    await menu('pavilion.ifc', 'Restore layout');
    await close('pavilion.ifc');
  });

  await step('A comment is pinned to a model and survives a reload', async () => {
    const p = await model('box.stl', 'box.stl');
    await p.getByRole('button', { name: 'Pin a comment' }).click();
    const b = await p.boundingBox();
    await t.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await p.getByLabel('Comment 1', { exact: true }).fill('Check this face');
    await t.waitForTimeout(900);
    await t.reload();
    await t.getByRole('button', { name: 'Comment 1: Check this face' }).waitFor();
    await close('box.stl');
  });

  await step('The library: the eye with labels, its lens found in the quiz, and the view put on the board', async () => {
    await t.locator('.launcher').click();
    await t.getByRole('tab', { name: 'Insert', exact: true }).click();
    await t.locator('.launcher-menu').getByRole('button', { name: '3D model' }).click();
    await t.waitForFunction(() => document.querySelectorAll('.mpic img').length === 8);
    await shot(t, 'm4-files-library.png');
    await t.getByTestId('model-eye').click();
    const p = t.getByTestId('model-pane');
    await p.and(t.locator('[data-size]')).waitFor();
    await max('Human eye');
    await p.getByRole('button', { name: 'Retina', exact: true }).click();
    await p.getByText(/real, inverted image forms|real, inverted image here/).waitFor();
    await shot(t, 'm4-files-eye.png');
    await p.getByRole('button', { name: 'Put this view on a whiteboard' }).click();
    await t.getByText('Added to the whiteboard.').last().waitFor();
    await p.getByRole('button', { name: 'Quiz', exact: true }).click();
    await p.getByText(/^Tap the /).waitFor();
    await p.getByRole('button', { name: 'Quiz', exact: true }).click();
    await p.getByLabel('Pull apart').fill('0.8');
    await t.waitForTimeout(300);
    await shot(t, 'm4-files-eye-apart.png');
    await menu('Human eye', 'Restore layout');
    await close('Human eye');
  });

  await step('Files that cannot be read honestly are refused with the way round', async () => {
    const say = async (name, re, buffer = Buffer.from('x')) => { await t.locator('input[type=file][multiple]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer }); await t.getByText(re).first().waitFor(); };
    await say('house.rvt', /does not send your model there/);
    await say('plan.dwg', /save it as DXF/);
    await say('old.ppt', /save it as \.pptx/);
    await say('fake.dxf', /not a DXF drawing/);
    await say('fake.glb', /could not be read/);
    await say('locked.pptx', /password-protected/, Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2]));
    assert.deepEqual(errors, []);
  });
} catch (e) { console.error(e.message); process.exitCode = 1; } finally {
  await browser.close();
  srv.finish('m4-files.json');
}
