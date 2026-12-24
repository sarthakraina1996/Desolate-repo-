// Packs the whole site into one HTML file that opens with a double click.
// Usage: npx --yes -p esbuild@0.25 node tools/single-file.mjs out.html   (or have esbuild installed)
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = process.env.ESBUILD_FROM || root + '/';
const { build } = createRequire(pathToFileURL(from))('esbuild');
const TYPES = { '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const files = {};
const walk = (d) => readdirSync(d).forEach((f) => {
  const p = join(d, f);
  if (statSync(p).isDirectory()) walk(p);
  else if (TYPES[extname(f)]) files[relative(root, p)] = `data:${TYPES[extname(f)]};base64,${readFileSync(p).toString('base64')}`;
});
walk(join(root, 'img'));
walk(join(root, 'fonts'));
delete files['img/share.jpg'];

const js = await build({ entryPoints: [join(root, 'js/main.js')], bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', charset: 'utf8' });
let code = js.outputFiles[0].text;
// every path the scripts build at run time goes through this map
code = code.replace(/`img\/[^`]*`|"(?:\.\.\/)?img\/[^"]*"/g, (m) => `__f[${m}]`).replaceAll('url(img/lineup.webp)', files['img/lineup.webp'] ? `url(${files['img/lineup.webp']})` : '');
const css = readFileSync(join(root, 'css/site.css'), 'utf8').replace(/url\((['"]?)\.\.\/([^)'"]+)\1\)/g, (m, q, p) => `url(${files[p] || p})`);
let html = readFileSync(join(root, 'index.html'), 'utf8');
html = html
  .replace(/<link rel="preload"[^>]*>\n?/, '')
  .replace('<link rel="stylesheet" href="css/site.css">', () => `<style>${css}</style>`)
  .replace('<script type="module" src="js/main.js"></script>', '')
  .replace(/(src|href)="(img\/[^"]+)"/g, (m, a, p) => `${a}="${files[p]}"`)
  .replace('</body>', () => `<script type="module">const __f=${JSON.stringify(files)};${code.replaceAll('</script', '<\\/script')}</script>\n</body>`);
const out = process.argv[2] || 'brainadz-live.html';
writeFileSync(out, html);
console.log(out, (html.length / 1e6).toFixed(1) + ' MB');
