// Builds LoopCue as a claude.ai artifact: the whole product, server included, running in
// the viewer's browser. Three pages: index.html (the host: in-page server, saving, device
// frames), app.html (Hub, Studio, phone controller and pay page) and player.html (the
// display player). Node built-ins, Express, multer, sharp and the ffmpeg/poppler media
// module are swapped for the browser versions in ./shims. Run `npm run loopcue:artifact`.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const here = path.dirname(fileURLToPath(import.meta.url));
const shim = (f) => path.join(here, 'shims', f);
// Server modules replaced wholesale, matched on their resolved file path.
const swaps = { [path.join(here, '..', 'server', 'lib', 'media.js')]: shim('media.js') };

export default defineConfig({
  root: here,
  base: './',
  plugins: [
    react(),
    {
      name: 'loopcue-swap',
      enforce: 'pre',
      async resolveId(source, importer, options) {
        if (!importer || !source.startsWith('.')) return null;
        const r = await this.resolve(source, importer, { ...options, skipSelf: true });
        return r && swaps[r.id] ? swaps[r.id] : null;
      },
    },
  ],
  define: {
    'process.env': 'globalThis.process.env',
    'import.meta.env.VITE_ARTIFACT': JSON.stringify('1'),
  },
  resolve: {
    alias: [
      { find: /^node:sqlite$/, replacement: shim('sqlite.js') },
      { find: /^(node:)?fs$/, replacement: shim('fs.js') },
      { find: /^(node:)?path$/, replacement: shim('path.js') },
      { find: /^(node:)?crypto$/, replacement: shim('crypto.js') },
      { find: /^(node:)?url$/, replacement: shim('url.js') },
      { find: /^(node:)?util$/, replacement: shim('util.js') },
      { find: /^(node:)?child_process$/, replacement: shim('child_process.js') },
      { find: /^express$/, replacement: shim('express.js') },
      { find: /^multer$/, replacement: shim('multer.js') },
      { find: /^sharp$/, replacement: shim('sharp.js') },
      { find: /^qrcode$/, replacement: shim('qrcode.js') },
      { find: /^nodemailer$/, replacement: shim('nodemailer.js') },
      { find: '@shared', replacement: path.join(here, '..', 'shared') },
    ],
  },
  build: {
    outDir: path.join(here, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: {
        index: path.join(here, 'index.html'),
        app: path.join(here, 'app.html'),
        player: path.join(here, 'player.html'),
        ...(process.env.LOOPCUE_TEST ? { test: path.join(here, 'test.html') } : {}),
      },
    },
  },
});
