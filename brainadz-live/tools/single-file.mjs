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

// all pages live in one document here; this small router stands in for the links between them
const router = `
import './js/main.js';
import { software } from './js/software.js';
import { services } from './js/services.js';
import { about } from './js/about.js';
import { guides } from './js/guides.js';
import { policy } from './js/policy.js';
import { enquire } from './js/ui.js';
const NAMES = { 'index.html': ['home', document.title], 'software.html': ['soft', 'Software | BrainADZ Live'], 'about.html': ['p-about', 'About us | BrainADZ Live'], 'guides.html': ['p-guides', 'Blog and buying guides | BrainADZ Live'], 'privacy-policy.html': ['p-privacy', 'Privacy Policy | BrainADZ Live'], 'terms-and-conditions.html': ['p-terms', 'Terms & Conditions | BrainADZ Live'], 'return-policy.html': ['p-returns', 'Return Policy | BrainADZ Live'] };
const START = { soft: () => { software(); list = services(); }, 'p-about': about, 'p-guides': guides };
for (const id of ['p-privacy', 'p-terms', 'p-returns']) START[id] = () => policy(id);
let list = null;
let at = 'index.html';
const box = (file) => document.getElementById(NAMES[file][0]);
function show(file, id, query) {
  const [name, title] = NAMES[file];
  at = file;
  for (const f in NAMES) box(f).hidden = f !== file;
  document.title = title;
  document.documentElement.dataset.page = name;
  document.querySelectorAll('#nav>a').forEach((a) => (a.getAttribute('href') === file ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const start = START[name];
  delete START[name];
  start?.();
  const q = new URLSearchParams(query || '');
  if (q.get('service')) list?.show(+q.get('service'));
  if (q.get('ask')) enquire(q.get('ask'));
  const goal = id && id !== 'top' && document.getElementById(id);
  requestAnimationFrame(() => (goal ? goal.scrollIntoView({ behavior: 'instant' }) : scrollTo({ top: 0, behavior: 'instant' })));
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a) return;
  const [path, id] = a.getAttribute('href').split('#');
  const [file, query] = path.split('?');
  // a bare #link belongs to the home page unless the open page holds its target
  const to = NAMES[file] ? file : !path && at !== 'index.html' && !box(at).contains(document.getElementById(id)) ? 'index.html' : '';
  if (to) e.preventDefault(), show(to, id, query);
});
`;
const js = await build({ stdin: { contents: router, resolveDir: root, loader: 'js' }, bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', charset: 'utf8' });
let code = js.outputFiles[0].text;
// every path the scripts build at run time goes through this map
code = code.replace(/`img\/[^`]*`|"(?:\.\.\/)?img\/[^"]*"/g, (m) => `__f[${m}]`);
const css = ['site', 'software', 'pages'].map((f) => readFileSync(join(root, `css/${f}.css`), 'utf8')).join('\n').replace(/url\((['"]?)\.\.\/([^)'"]+)\1\)/g, (m, q, p) => `url(${files[p] || p})`);
let html = readFileSync(join(root, 'index.html'), 'utf8');
const more = [['software.html', 'soft'], ['about.html', 'p-about'], ['guides.html', 'p-guides'], ['privacy-policy.html', 'p-privacy'], ['terms-and-conditions.html', 'p-terms'], ['return-policy.html', 'p-returns']].map(([f, id]) =>
  readFileSync(join(root, f), 'utf8').match(new RegExp(`<main id="${id}">[\\s\\S]*?</main>`))[0].replace('>', ' hidden>'));
html = html.replace('<main>', '<main id="home">').replace('</main>', () => '</main>\n' + more.join('\n'));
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
