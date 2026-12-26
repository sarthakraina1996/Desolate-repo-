// Photographs every thing and every ready-made plan for the planner.
// Serve the site folder, then: node pics.cjs http://127.0.0.1:8000 out [things|plans] [first] [count]
// It writes PNG files; pics.py turns them into the small WebP files in img/kit and img/plans.
const { chromium } = require('playwright');
const fs = require('fs');
const [url, out, what = 'things', first = 0, count = 99, only] = process.argv.slice(2);
const save = (name, data) => fs.writeFileSync(`${out}/${what}-${name}.png`, Buffer.from(data.split(',')[1], 'base64'));
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  if (what === 'things') {
    const p = await b.newPage({ viewport: { width: 240, height: 168 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    p.on('pageerror', (e) => console.log('ERR', e.message));
    await p.goto(`${url}/tools/planner/pics.html`);
    await p.waitForFunction('document.title === "ready"');
    const list = only ? only.split(',') : (await p.evaluate('window.things')).slice(+first, +first + +count);
    for (const k of list) save(k, await p.evaluate((k) => window.thing(k), k));
  } else {
    // the plans: the planner itself, seen from outside
    const p = await b.newPage({ viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce' });
    p.on('pageerror', (e) => console.log('ERR', e.message));
    await p.route('**/js/main.js*', async (r) => {
      const q = await r.fetch();
      r.fulfill({ response: q, body: (await q.text()).replace("safe((await import('./planner.js')).planner)", "(window.__plan = (await import('./planner.js')).planner())") });
    });
    await p.goto(url);
    const list = (await p.evaluate(async () => (await import('/js/plans.js')).PLANS.map((q) => q.id))).slice(+first, +first + +count);
    for (const id of list) {
      await p.evaluate(async (id) => sessionStorage.setItem('bx-plan', JSON.stringify({ plan: (await import('/js/plans.js')).PLANS.find((q) => q.id === id).plan, view: { look: 2 } })), id);
      await p.reload();
      await p.waitForFunction('window.__plan', null, { timeout: 40000 });
      await p.click('#ptidy').catch(() => {});
      await p.waitForTimeout(900);
      save(id, await p.evaluate(async (id) => {
        const st = window.__plan;
        const { plan } = (await import('/js/plans.js')).PLANS.find((q) => q.id === id);
        st.onslow = () => true;
        st.studio.level = 2;
        const [W, H] = [1280, 800];
        (st.w = W), (st.h = H), st.renderer.setPixelRatio(1.6), st.renderer.setSize(W, H, false);
        const top = plan.high + (plan.kind === 'double' ? 2.6 : 0.8) + (plan.hang === 'none' ? 0 : 2);
        const f = Math.tan((12 * Math.PI) / 180) * 2;
        const r = Math.max((Math.hypot(plan.w, plan.d) + 0.4) / (f * (W / H)), (top + plan.d * 0.35 + 0.4) / f) + plan.d * 0.3;
        const c = st.camera;
        const side = plan.open === 2 && plan.side === 'left' ? -1 : 1;
        Object.assign(c, { aspect: W / H, fov: 24, near: 2 });
        c.position.set(Math.sin(0.5 * side) * Math.cos(0.2) * r, top * 0.42 + Math.sin(0.2) * r, Math.cos(0.5) * Math.cos(0.2) * r);
        c.up.set(0, 1, 0), c.lookAt(0, top * 0.42, 0), c.updateProjectionMatrix();
        st.moved = true, st.render();
        st.studio.sky.n = 0;
        while (!st.studio.sky.step(st.scene, 14));
        st.render();
        return st.canvas.toDataURL('image/png');
      }, id));
    }
  }
  await b.close();
})();
