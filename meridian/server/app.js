// Express app: security headers, JSON API under /api, and the built React client.
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadUser, csrf } from './auth.js';
import { ValidationError } from './services/records.js';
import core from './routes/core.js';
import work from './routes/work.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', 'client', 'dist');

export function createApp() {
  const app = express();
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'SAMEORIGIN',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
    });
    next();
  });
  app.use(express.json({ limit: '8mb' }));
  app.use('/api', loadUser, csrf, core, work);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
  // Errors: validation problems are the caller's (400); anything else is logged.
  app.use('/api', (err, req, res, _next) => {
    if (err instanceof ValidationError || err.status === 400 || /^Invalid .* period/.test(err.message)) return res.status(400).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That upload is too large.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });
  if (fs.existsSync(DIST)) {
    app.use(express.static(DIST, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(DIST, 'index.html')));
  } else {
    app.get('/', (req, res) => res.type('text').send('Meridian API is running. Build the client with: npm run build'));
  }
  return app;
}
