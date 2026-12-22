// Builds the editions that have no Bright Board server behind them: the same app as plain files
// with relative addresses and no service worker. In the Claude edition two modules are swapped
// for ones that use what claude.ai offers; everything else is shared.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.join(here, '..');
const src = path.join(app, 'client', 'src');
const CLAUDE_SWAP = {
  [path.join(src, 'voice', 'engine.js')]: path.join(src, 'claude', 'voice.js'),
  [path.join(src, 'lib', 'download.js')]: path.join(src, 'claude', 'download.js'),
};
export function alone(edition) {
  const out = path.join(app, 'client', `dist-${edition}`);
  const SWAP = edition === 'claude' ? CLAUDE_SWAP : {};

  const swap = {
    name: 'no-server-edition', enforce: 'pre',
    async resolveId(id, from, opts) {
      if (!from || !/\/(engine|download)\.js$/.test(id)) return null;
      const r = await this.resolve(id, from, { ...opts, skipSelf: true });
      return r && SWAP[r.id] ? SWAP[r.id] : null;
    },
    // Every browser that runs this page reads woff2, so the older copies of each font are left out.
    generateBundle(_, bundle) {
      for (const [name, f] of Object.entries(bundle)) {
        if (name.endsWith('.woff')) delete bundle[name];
        else if (name.endsWith('.css')) f.source = String(f.source).replace(/,\s*url\([^)]*\.woff\)\s*format\(["']?woff["']?\)/g, '');
      }
    },
    // The text reader is loaded by address, so its files are copied as they are.
    closeBundle() {
      const nm = path.join(app, 'node_modules');
      const put = (from, to) => { fs.mkdirSync(path.dirname(path.join(out, to)), { recursive: true }); fs.copyFileSync(path.join(nm, from), path.join(out, to)); };
      put('tesseract.js/dist/worker.min.js', 'ocr/worker.min.js');
      // Language data travels as text, since a page may hold only common kinds of file; the
      // worker turns it back into the file the text reader asks for.
      for (const l of ['eng', 'hin']) fs.writeFileSync(path.join(out, 'ocr', `${l}.txt`), fs.readFileSync(path.join(nm, '@tesseract.js-data', l, '4.0.0_best_int', `${l}.traineddata.gz`)).toString('base64'));
      fs.writeFileSync(path.join(out, 'ocr', 'worker.js'), `const real = self.fetch.bind(self);
self.fetch = async (url, init) => {
    const m = /\\/lang\\/(\\w+)\\.traineddata\\.gz$/.exec(String(url));
    if (!m) return real(url, init);
    const r = await real(new URL(m[1] + '.txt', self.location.href));
    if (!r.ok) return r;
    return new Response(Uint8Array.from(atob(await r.text()), (c) => c.charCodeAt(0)));
  };
  importScripts('worker.min.js');
  `);
      for (const k of ['', '-simd', '-relaxedsimd']) put(`tesseract.js-core/tesseract-core${k}-lstm.wasm.js`, `ocr/core/tesseract-core${k}-lstm.wasm.js`);
    },
  };

  return defineConfig({
    root: path.join(here, edition), base: './', publicDir: false,
    define: { __CLAUDE__: String(edition === 'claude'), __DEVICE__: String(edition === 'device') },
    plugins: [swap, react()],
    resolve: { alias: { '@shared': path.join(app, 'shared') } },
    worker: { format: 'es' },
    build: { outDir: out, emptyOutDir: true, chunkSizeWarningLimit: 4000, target: 'es2022', assetsInlineLimit: 0,
      rollupOptions: { output: { entryFileNames: 'assets/[name].js', chunkFileNames: 'assets/[name].js', assetFileNames: 'assets/[name][extname]' } } },
  });
}
