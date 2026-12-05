// LoopCue server: one backend for the Control Hub, the client studio, the mobile controller
// and the display players.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { openDb } from './db.js';
import { sessionMiddleware } from './auth.js';
import { HttpError } from './core.js';
import { seedDemo, seedEmpty } from './seed.js';
import { seedTemplates } from './services/messaging.js';
import { runBillingWorker, recoverAfterRestart } from './services/billing.js';
import { sweep } from './services/signage.js';
import { resumeMediaJobs } from './services/library.js';
import { runVirtualPlayers } from './services/virtual.js';
import authRoutes from './routes/auth.js';
import hubRoutes from './routes/hub.js';
import billingRoutes from './routes/billing.js';
import publicRoutes from './routes/public.js';
import studioRoutes from './routes/studio.js';
import playerRoutes from './routes/player.js';
import moduleRoutes from './routes/modules.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp({
  dbFile,
  dataDir,
  seed = 'demo',
  serveClient = true,
  workers = true,
} = {}) {
  const db = openDb(dbFile);
  fs.mkdirSync(dataDir, { recursive: true });
  const ctx = { db, dataDir, here };
  seedTemplates(db);
  if (!db.value('SELECT COUNT(*) FROM users')) {
    if (seed === 'demo') ctx.seeding = seedDemo(ctx);
    else seedEmpty(ctx);
  }

  // Uploads land in data/media with random names; size and type are checked here.
  ctx.upload = (dir, { maxMb = 200, exts } = {}) => {
    const target = path.join(dataDir, dir);
    fs.mkdirSync(target, { recursive: true });
    return multer({
      storage: multer.diskStorage({
        destination: target,
        filename: (_r, f, cb) =>
          cb(
            null,
            `${crypto.randomBytes(12).toString('hex')}${path.extname(f.originalname).toLowerCase().slice(0, 6)}`,
          ),
      }),
      limits: { fileSize: maxMb * 1048576, files: 20 },
      fileFilter: (_r, f, cb) => {
        const ext = path.extname(f.originalname).toLowerCase();
        if (exts && !exts.includes(ext))
          cb(new HttpError(400, `Unsupported file type ${ext}. Allowed: ${exts.join(', ')}`));
        else cb(null, true);
      },
    });
  };

  // Background work: billing worker and delivery sweep every 30 s; media jobs resume.
  const tick = async () => {
    try {
      sweep(ctx);
      await runBillingWorker(ctx);
      await runVirtualPlayers(ctx);
    } catch (e) {
      console.error('Worker pass failed', e);
    }
  };
  ctx.tick = tick;
  if (workers) {
    recoverAfterRestart(db);
    // Media jobs resume once the demo seed (if any) has written its files.
    Promise.resolve(ctx.seeding).then(() => {
      resumeMediaJobs(ctx);
      return tick();
    });
    ctx.timer = setInterval(tick, 30000);
    ctx.timer.unref();
  }

  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY) app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    if (!req.path.startsWith('/player')) res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; script-src 'self' https://checkout.razorpay.com; frame-src https://api.razorpay.com https://checkout.razorpay.com; connect-src 'self' https://api.razorpay.com; object-src 'none'; base-uri 'self'",
    );
    next();
  });

  // Webhooks need the raw body for signature checks, so they are mounted before JSON parsing
  // and outside the session/CSRF guard.
  const hooks = express.Router();
  publicRoutes.webhooks(hooks, ctx);
  app.use('/api/webhooks', express.raw({ type: '*/*', limit: '1mb' }), hooks);

  app.use(express.json({ limit: '4mb' }));

  // Player API: bearer-token devices, no cookies.
  const player = express.Router();
  playerRoutes(player, ctx);
  app.use('/api/player', player);

  app.use(sessionMiddleware(db));
  // CSRF guard: state-changing calls must carry a custom header a cross-site form cannot add.
  app.use('/api', (req, res, next) => {
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      req.get('X-Requested-With') !== 'loopcue'
    )
      return res.status(403).json({ error: 'Request blocked (missing X-Requested-With header)' });
    if (req.method === 'GET') res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const pub = express.Router();
  authRoutes(pub, ctx);
  publicRoutes.pay(pub, ctx);
  app.use('/api', pub);

  const api = express.Router();
  api.use((req, _res, next) => (req.user ? next() : next(new HttpError(401, 'Please sign in'))));
  for (const register of [hubRoutes, billingRoutes, studioRoutes, moduleRoutes]) register(api, ctx);
  api.use((_req, _res, next) => next(new HttpError(404, 'API route not found')));
  app.use('/api', api);

  if (serveClient) {
    const dist = path.join(here, '..', 'client', 'dist');
    app.use(
      express.static(dist, {
        index: false,
        setHeaders: (res, file) => {
          const name = path.basename(file);
          if (['sw.js', 'player-sw.js', 'manifest.webmanifest', 'player.html'].includes(name))
            res.setHeader('Cache-Control', 'no-cache');
          else if (file.includes(`${path.sep}assets${path.sep}`))
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      }),
    );
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      const page = req.path.startsWith('/player') ? 'player.html' : 'index.html';
      const file = path.join(dist, page);
      if (!fs.existsSync(file))
        return res.status(503).send('Client not built. Run "npm run loopcue:build" first.');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(file);
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    let status = err.status || err.statusCode || 500;
    let message = err.message || 'Something went wrong';
    if (err instanceof multer.MulterError) {
      status = 400;
      message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : message;
    } else if (err.type === 'entity.parse.failed') {
      status = 400;
      message = 'Invalid JSON body';
    } else if (/UNIQUE constraint failed/.test(message)) {
      status = 409;
      message = 'A record with these details already exists';
    } else if (!(err instanceof HttpError) && status === 500) {
      console.error(err);
      message = 'Something went wrong on the server';
    }
    res.status(status).json({ error: message, ...(err.code ? { code: err.code } : {}) });
  });

  return { app, db, ctx };
}
