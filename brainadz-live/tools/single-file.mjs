// Packs the whole site into one HTML file that opens with a double click.
// Usage: npx --yes -p esbuild@0.25 node tools/single-file.mjs out.html   (or have esbuild installed)
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = process.env.ESBUILD_FROM || root + '/';
const { build } = createRequire(pathToFileURL(from))('esbuild');
const TYPES = { '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp4': 'video/mp4' };
const files = {};
const walk = (d) => readdirSync(d).forEach((f) => {
  const p = join(d, f);
  if (statSync(p).isDirectory()) walk(p);
  else if (TYPES[extname(f)]) files[relative(root, p)] = `data:${TYPES[extname(f)]};base64,${readFileSync(p).toString('base64')}`;
});
walk(join(root, 'img'));
walk(join(root, 'fonts'));
delete files['img/share.jpg'];

// both pages live in one document here; this small router stands in for the links between them
const router = `
import './js/main.js';
import { software } from './js/software.js';
import { enquire } from './js/ui.js';
const home = document.getElementById('home');
const soft = document.getElementById('soft');
const title = document.title;
let ready = false;
function show(name, id, ask) {
  const s = name === 'soft';
  home.hidden = s;
  soft.hidden = !s;
  document.title = s ? 'Software | BrainADZ Live' : title;
  document.documentElement.dataset.page = name;
  if (s && !ready) ready = true, software();
  const go = () => (id && document.getElementById(id) ? document.getElementById(id).scrollIntoView() : scrollTo(0, 0));
  if (ask) enquire(ask);
  requestAnimationFrame(go);
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a) return;
  const h = a.getAttribute('href');
  const [path, id] = h.split('#');
  if (path === 'software.html') e.preventDefault(), show('soft', id);
  else if (path.startsWith('index.html') || (h[0] === '#' && !soft.hidden && !soft.contains(document.getElementById(id)))) {
    e.preventDefault();
    show('home', id === 'top' ? '' : id, new URLSearchParams(path.split('?')[1] || '').get('ask'));
  }
});
`;
const js = await build({ stdin: { contents: router, resolveDir: root, loader: 'js' }, bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', charset: 'utf8' });
let code = js.outputFiles[0].text;
// every path the scripts build at run time goes through this map
code = code.replace(/`img\/[^`]*`|"(?:\.\.\/)?img\/[^"]*"/g, (m) => `__f[${m}]`);
const css = (readFileSync(join(root, 'css/site.css'), 'utf8') + readFileSync(join(root, 'css/software.css'), 'utf8')).replace(/url\((['"]?)\.\.\/([^)'"]+)\1\)/g, (m, q, p) => `url(${files[p] || p})`);
let html = readFileSync(join(root, 'index.html'), 'utf8');
const page2 = readFileSync(join(root, 'software.html'), 'utf8').match(/<main id="soft">[\s\S]*?<\/main>/)[0].replace('<main id="soft">', '<main id="soft" hidden>');
html = html.replace('<main>', '<main id="home">').replace('</main>', () => '</main>\n' + page2);
html = html
  .replace(/<link rel="preload"[^>]*>\n?/, '')
  .replace('<link rel="stylesheet" href="css/site.css">', () => `<style>${css}</style>`)
  .replace('<script type="module" src="js/main.js"></script>', '')
  .replace(/href="(img\/[^"]+)"/g, (m, p) => `href="${files[p]}"`)
  // each picture is stored once; tags in the page pick theirs up from the same map
  .replace(/(src|poster)="(img\/[^"]+)"/g, 'data-$1="$2"')
  .replace('</body>', () => `<script>const __f=${JSON.stringify(Object.fromEntries(Object.entries(files).filter(([p]) => p.startsWith('img/'))))};for(const a of ['src','poster'])document.querySelectorAll('[data-'+a+'^="img/"]').forEach((e)=>e.setAttribute(a,__f[e.getAttribute('data-'+a)]))</script>\n<script type="module">${code.replaceAll('</script', '<\\/script')}</script>\n</body>`);
const out = process.argv[2] || 'brainadz-live.html';
writeFileSync(out, html);
console.log(out, (html.length / 1e6).toFixed(1) + ' MB');
