import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// Writes precache.json listing every built file, so the service worker can make the whole
// app available offline after the first visit.
function precacheManifest() {
  return {
    name: 'bright-board-precache',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const version = files.filter((f) => f.startsWith('assets/')).sort().join('|');
      let hash = 0;
      for (let i = 0; i < version.length; i++) hash = (hash * 31 + version.charCodeAt(i)) >>> 0;
      this.emitFile({
        type: 'asset',
        fileName: 'precache.json',
        source: JSON.stringify({ version: hash.toString(36), files: ['/', ...files.map((f) => '/' + f)] }),
      });
    },
  };
}

// Smaller copies beside the scripts and styles, made once here: a school's first morning downloads
// the app hundreds of times over one line.
function compressed() {
  const br = promisify(zlib.brotliCompress), gz = promisify(zlib.gzip), C = zlib.constants;
  return {
    name: 'bright-board-compressed',
    apply: 'build',
    async closeBundle() {
      const dir = path.join(here, 'dist', 'assets');
      await Promise.all(fs.readdirSync(dir).filter((f) => /\.(js|mjs|css|svg|wasm)$/.test(f)).map(async (f) => {
        const file = path.join(dir, f), bytes = fs.readFileSync(file);
        if (bytes.length < 2048) return;
        fs.writeFileSync(`${file}.gz`, await gz(bytes, { level: 9 }));
        fs.writeFileSync(`${file}.br`, await br(bytes, { params: { [C.BROTLI_PARAM_QUALITY]: 10, [C.BROTLI_PARAM_SIZE_HINT]: bytes.length } }));
      }));
    },
  };
}

export default defineConfig({
  root: here,
  plugins: [react(), precacheManifest(), compressed()],
  resolve: { alias: { '@shared': path.join(here, '..', 'shared') } },
  server: {
    port: 5180,
    proxy: { '/api': { target: `http://localhost:${process.env.BB_PORT || 4100}`, ws: true } },
  },
  worker: { format: 'es' },
  build: {
    outDir: path.join(here, 'dist'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2500,
    target: 'es2022',
  },
});
