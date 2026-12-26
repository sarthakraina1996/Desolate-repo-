// Photographs every thing and every ready-made plan for the planner.
// Serve the site folder, then: node pics.cjs http://127.0.0.1:8000 out [things|plans] [first] [count]
// It writes PNG files; pics.py turns them into the small WebP files in img/kit and img/plans.
const { chromium } = require('playwright');
const [url, out, what = 'things', first = 0, count = 99] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const size = what === 'things' ? { width: 240, height: 168 } : { width: 320, height: 200 };
  const p = await b.newPage({ viewport: size, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto(`${url}/tools/planner/pics.html`);
  await p.waitForFunction('document.title === "ready"');
  for (const k of (await p.evaluate(`window.${what}`)).slice(+first, +first + +count)) {
    if (what === 'plans') require('fs').writeFileSync(`${out}/plans-${k}.txt`, await p.evaluate((id) => window.paper(id), k)); // the ground colour that goes with its light
    const png = await p.evaluate(([w, id]) => (window[w === 'things' ? 'thing' : 'plan'](id), document.getElementById('c').toDataURL('image/png')), [what, k]);
    require('fs').writeFileSync(`${out}/${what}-${k}.png`, Buffer.from(png.split(',')[1], 'base64'));
  }
  await b.close();
})();
