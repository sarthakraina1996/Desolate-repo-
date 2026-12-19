// Build of Meridian that runs entirely in the browser, for publishing as a Claude artifact:
//   npm run build:claude   ->  dist-claude/
// The server's route handlers, services and SQLite database run in the page (see
// src/claude/), Node modules are replaced by small stand-ins, and the AI service and
// agent loop are swapped for versions that ask Claude through the artifact.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const server = path.resolve(root, '..', 'server');
const claude = path.join(root, 'src', 'claude');
const shim = (name) => path.join(claude, 'shims', name);

const SEARCH =
  'Meridian is a CEO command centre: a dashboard of revenue, margin, cash and runway, forecasts and scenarios, daily to yearly reports, OKRs, pipeline, risks and a strategy workspace. ' +
  'An AI chief of staff answers questions from the live numbers and does the work, such as adding tasks, drafting board memos and preparing reports. ' +
  'It looks like a clean business dashboard with a dark sidebar, charts and tables, in light and dark themes.';

function browserServer() {
  const swaps = {
    [path.join(server, 'services', 'ai.js')]: path.join(claude, 'ai.js'),
    [path.join(server, 'assistant', 'agent.js')]: path.join(claude, 'agent.js'),
  };
  return {
    name: 'meridian-browser-server',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || !source.startsWith('.')) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      const to = resolved && swaps[resolved.id];
      return to && importer !== to ? to : null;
    },
    transformIndexHtml(html) {
      return html
        .replace(/(<title>[^<]*<\/title>)/, `$1\n    <meta name="claude:search" content="${SEARCH}" />`)
        .replace('<div id="root"></div>', '<div id="root"><p id="boot-status" class="boot-status">Starting Meridian…</p></div>');
    },
  };
}

export default defineConfig({
  root,
  base: './',
  plugins: [browserServer(), react()],
  resolve: {
    alias: {
      '@meridian/platform': path.join(claude, 'platform.js'),
      'node:sqlite': shim('node-sqlite.js'),
      'node:fs': shim('node-fs.js'),
      'node:path': shim('node-path.js'),
      'node:crypto': shim('node-crypto.js'),
      'node:url': shim('node-url.js'),
      express: shim('express.js'),
    },
  },
  build: {
    outDir: path.join(root, '..', 'dist-claude'),
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
});
