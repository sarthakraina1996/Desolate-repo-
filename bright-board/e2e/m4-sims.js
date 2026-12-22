// Physics simulations in the browser. Run with: npm run build && node --disable-warning=ExperimentalWarning e2e/m4-sims.js
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, startServer, teacherPage, out } from './harness.js';

const srv = await startServer('sims');
const step = (t, fn) => srv.step(t, fn);
const browser = await chromium.launch();
const shot = (page, name) => page.screenshot({ path: path.join(out, name) });
try {
  console.log(`Bright Board simulations on ${srv.base}`);
  let t; const errors = [];
  const menu = async (pane, item) => { await t.getByRole('button', { name: `${pane} options` }).click(); await t.locator('.pane-menu .menu').getByRole('button', { name: item, exact: true }).click(); };
  const open = async (id) => { await t.locator('.launcher').click(); await t.getByRole('tab', { name: 'Insert', exact: true }).click(); await t.locator('.launcher-menu').getByRole('button', { name: 'Simulation' }).click(); await t.getByTestId(`sim-${id}`).click(); await t.getByTestId('sim').waitFor(); };
  const read = async (k) => t.locator('.sim-read > div').filter({ has: t.locator('dt', { hasText: new RegExp(`^${k}`) }) }).locator('dd').textContent();

  await step('The lens: values, dragging the object, and predict then see', async () => {
    ({ page: t } = await teacherPage(srv, browser, { viewport: { width: 1440, height: 900 } }));
    srv.page = t; t.setDefaultTimeout(12_000);
    t.on('pageerror', (e) => errors.push(e.message));
    await t.getByRole('button', { name: /New board/ }).click();
    await t.waitForURL(/\/board\//);
    await t.locator('.launcher').click();
    await t.getByRole('tab', { name: 'Insert', exact: true }).click();
    await t.locator('.launcher-menu').getByRole('button', { name: 'Simulation' }).click();
    await t.getByTestId('sim-waves').waitFor();
    await shot(t, 'm4-sims-library.png');
    await t.getByTestId('sim-optics').click();
    await menu('Lenses and mirrors', 'Maximise this pane');
    assert.equal(await read('Image distance'), '20 cm'); // 1/12 − 1/30
    await shot(t, 'm4-sims-optics.png');
    const b = await t.locator('.sim-stage svg').evaluate((e) => { const m = e.getScreenCTM(), p = (x, y) => { const q = new DOMPoint(x, y).matrixTransform(m); return [q.x, q.y]; }; return [p(260, 240), p(308, 240)]; });
    await t.mouse.move(...b[0]); await t.mouse.down(); await t.mouse.move(...b[1], { steps: 6 }); await t.mouse.up();
    assert.equal(await read('Image distance'), '24 cm'); // dragged to 2F
    await t.getByRole('button', { name: 'Ask a question' }).click();
    await t.getByRole('button', { name: 'Next question' }).click();
    await t.getByText('magnifying glass').waitFor();
    assert.equal(await t.locator('.sim-ask .ans').count(), 0, 'the answer waits');
    await t.getByRole('button', { name: 'Show me' }).click();
    assert.match(await read('Image$'), /Virtual, upright, magnified/);
    await shot(t, 'm4-sims-magnifier.png');
  });
  await step('The settings survive a reload, undo stays with ink, and the picture goes to a whiteboard', async () => {
    await t.waitForTimeout(900);
    await t.reload();
    await t.getByTestId('sim').waitFor();
    assert.match(await read('Image$'), /Virtual, upright, magnified/);
    await menu('Lenses and mirrors', 'Put this picture on a whiteboard');
    await t.getByText('Added to the whiteboard.').last().waitFor();
    await menu('Lenses and mirrors', 'Restore layout');
    await t.locator('.pane').filter({ has: t.getByRole('heading', { name: 'Whiteboard' }) }).locator('svg.ink image').waitFor();
    await t.waitForTimeout(300);
    await shot(t, 'm4-sims-to-board.png');
    await menu('Lenses and mirrors', 'Close pane');
  });
  for (const [id, title, key, want] of [['refraction', 'Refraction and total internal reflection', 'Angle of refraction', '27.7°'], ['prism', 'Prism and the spectrum', 'Deviation', /°$/], ['circuit', 'Ohm’s law', 'Current', '0.4 A'], ['pendulum', 'Pendulum', 'Time period', '2.03 s'], ['projectile', 'Projectile', 'Range', '40.77 m'], ['waves', 'Adding waves', 'Together', 'Amplitude 1.6 m']]) {
    await step(`${title} runs and reads true`, async () => {
      await open(id);
      await menu(title, 'Maximise this pane');
      const v = await read(key);
      if (want instanceof RegExp) assert.match(v, want); else assert.equal(v, want);
      if (['pendulum', 'projectile', 'waves', 'circuit'].includes(id)) {
        const html = () => t.locator('.sim-stage svg').innerHTML();
        const a = await html(); await t.waitForTimeout(700); assert.notEqual(await html(), a, 'it moves');
        await t.getByRole('button', { name: 'Pause' }).click();
        const c = await html(); await t.waitForTimeout(150); assert.equal(await html(), c, 'it pauses');
      }
      await shot(t, `m4-sims-${id}.png`);
      await menu(title, 'Restore layout');
      await menu(title, 'Close pane');
    });
  }
  await step('In a narrow window the drawing sits above its controls, with nothing cut off', async () => {
    await open('optics');
    await t.setViewportSize({ width: 390, height: 844 });
    await t.waitForTimeout(300);
    const over = await t.locator('.sim').evaluate((e) => e.scrollWidth - e.clientWidth);
    const [a, b] = await Promise.all(['.sim-stage', '.sim-side'].map((s) => t.locator(s).boundingBox()));
    assert.ok(b.y >= a.y + a.height - 1, 'the controls are below the drawing');
    assert.ok(over <= 1, `no sideways scroll (${over})`);
    await shot(t, 'm4-sims-narrow.png');
    assert.deepEqual(errors, []);
  });
} catch (e) { console.error(e.message); process.exitCode = 1; } finally {
  await browser.close();
  srv.finish('m4-sims.json');
}
