import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// Two pages: the web app (hub, studio, mobile controller, pay page) and the display player.
// /api goes to the LoopCue server in development; builds go to loopcue/client/dist.
export default defineConfig({
  root: here,
  plugins: [react()],
  resolve: { alias: { '@shared': path.join(here, '..', 'shared') } },
  server: {
    port: 5174,
    proxy: { '/api': `http://localhost:${process.env.PORT || 3100}` },
  },
  build: {
    outDir: path.join(here, 'dist'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: { main: path.join(here, 'index.html'), player: path.join(here, 'player.html') },
    },
  },
});
