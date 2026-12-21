import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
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

export default defineConfig({
  root: here,
  plugins: [react(), precacheManifest()],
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
