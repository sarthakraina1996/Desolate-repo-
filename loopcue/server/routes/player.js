// Display player API. Players authenticate with a device token issued at registration; they
// pair to a screen with an expiring code (typed or scanned as a QR code), then poll for their
// manifest, download files with HTTP range requests, and report status and playback.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { sha256, randomToken } from '../auth.js';
import { fail, now, nowIso, str } from '../core.js';
import { json } from '../db.js';
import { buildManifest, applyReport } from '../services/signage.js';
import { providerConfig } from '../services/messaging.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PAIR_MINUTES = 10;

export function newPairingCode(db, playerId) {
  db.run('DELETE FROM pairing_codes WHERE player_id = ? OR expires_at < ?', playerId, nowIso(db));
  for (;;) {
    const code = Array.from(
      crypto.randomBytes(6),
      (b) => CODE_ALPHABET[b % CODE_ALPHABET.length],
    ).join('');
    const expires = new Date(now(db) + PAIR_MINUTES * 60000).toISOString();
    const r = db.run(
      'INSERT OR IGNORE INTO pairing_codes (code, player_id, expires_at) VALUES (?,?,?)',
      code,
      playerId,
      expires,
    );
    if (Number(r.changes)) return { code, expiresAt: expires };
  }
}

// Tier from what the player measured at pairing: decoding tests, memory and storage.
export function tierFor(p) {
  const caps = json(p.capabilities, {});
  if (caps.video4k && (p.ram_mb || 0) >= 3000) return 'pro';
  if (caps.video1080 && (p.ram_mb || 0) >= 1500) return 'standard';
  return 'lite';
}

const regLimit = new Map();

export default function playerRoutes(r, ctx) {
  const { db, dataDir } = ctx;

  // Bearer token -> player (and its screen if paired).
  const auth = (req, _res, next) => {
    const token = String(req.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const p = token && db.get('SELECT * FROM players WHERE token_hash = ?', sha256(token));
    if (!p) return next(Object.assign(new Error('Unknown player'), { status: 401 }));
    req.player = p;
    req.screen = p.screen_id ? db.get('SELECT * FROM screens WHERE id = ?', p.screen_id) : null;
    next();
  };

  const describe = (body) => {
    const caps =
      body.capabilities && typeof body.capabilities === 'object' ? body.capabilities : {};
    const clean = {};
    for (const k of [
      'video720',
      'video1080',
      'video4k',
      'multiZone',
      'touch',
      'capture',
      'remoteRestart',
      'liveTicker',
    ])
      if (k in caps) clean[k] = Boolean(caps[k]);
    if (caps.maxVideoStreams != null)
      clean.maxVideoStreams = Math.max(0, Math.min(8, Number(caps.maxVideoStreams) || 0));
    const n = (v) => (v == null || v === '' ? null : Math.round(Number(v)) || null);
    return {
      hardware_id: str(body.hardwareId, { max: 120 }),
      model: str(body.model, { max: 120 }),
      os: str(body.os, { max: 120 }),
      app_version: str(body.appVersion, { max: 40 }),
      player_kind: str(body.playerKind, { max: 40 }) || 'web',
      resolution_w: n(body.resolution?.w),
      resolution_h: n(body.resolution?.h),
      ram_mb: n(body.ramMb),
      storage_total_mb: n(body.storageTotalMb),
      storage_free_mb: n(body.storageFreeMb),
      app_storage_mb: n(body.appStorageMb),
      capabilities: clean,
    };
  };

  // A new player introduces itself with what it measured about itself.
  r.post('/register', (req, res) => {
    const key = req.ip;
    const rec = regLimit.get(key) || { n: 0, t: Date.now() };
    if (Date.now() - rec.t > 3600000) Object.assign(rec, { n: 0, t: Date.now() });
    if (++rec.n > 60) fail(429, 'Too many registrations from this network');
    regLimit.set(key, rec);
    const token = randomToken(32);
    const d = describe(req.body || {});
    const id = db.insert('players', {
      ...d,
      token_hash: sha256(token),
      last_seen_at: nowIso(db),
      created_at: nowIso(db),
    });
    db.run(
      'UPDATE players SET tier = ? WHERE id = ?',
      tierFor(db.get('SELECT * FROM players WHERE id = ?', id)),
      id,
    );
    const code = newPairingCode(db, id);
    res.json({
      token,
      playerId: id,
      pairing: { ...code, url: `${providerConfig().publicUrl}/pair?code=${code.code}` },
    });
  });

  // Pairing status: a fresh code while unpaired; the screen once paired.
  r.get('/pairing', auth, (req, res) => {
    db.run('UPDATE players SET last_seen_at = ? WHERE id = ?', nowIso(db), req.player.id);
    if (req.screen)
      return res.json({
        paired: true,
        screen: { id: req.screen.id, name: req.screen.name, code: req.screen.code },
      });
    let c = db.get(
      'SELECT * FROM pairing_codes WHERE player_id = ? AND claimed_at IS NULL AND expires_at > ?',
      req.player.id,
      nowIso(db),
    );
    if (!c) c = { ...newPairingCode(db, req.player.id) };
    const code = c.code;
    res.json({
      paired: false,
      code,
      expiresAt: c.expires_at || c.expiresAt,
      url: `${providerConfig().publicUrl}/pair?code=${code}`,
    });
  });
  r.get('/pairing/qr.svg', auth, async (req, res) => {
    const c = db.get(
      'SELECT code FROM pairing_codes WHERE player_id = ? AND claimed_at IS NULL ORDER BY expires_at DESC LIMIT 1',
      req.player.id,
    );
    const text = req.screen
      ? `${providerConfig().publicUrl}/s/${req.screen.code}`
      : `${providerConfig().publicUrl}/pair?code=${c?.code || ''}`;
    res.type('image/svg+xml').send(await QRCode.toString(text, { type: 'svg', margin: 1 }));
  });

  // Updated self-description (e.g. after a hardware test on the device).
  r.post('/describe', auth, (req, res) => {
    const d = describe(req.body || {});
    for (const k of Object.keys(d)) if (d[k] == null) delete d[k];
    db.update('players', req.player.id, d);
    db.run(
      'UPDATE players SET tier = ? WHERE id = ?',
      tierFor(db.get('SELECT * FROM players WHERE id = ?', req.player.id)),
      req.player.id,
    );
    res.json({ ok: true });
  });

  // The manifest: what to save and when to play it. Pending remote commands ride along.
  r.get('/manifest', auth, async (req, res) => {
    if (!req.screen) return res.status(409).json({ error: 'Not paired yet', code: 'unpaired' });
    db.run('UPDATE players SET last_seen_at = ? WHERE id = ?', nowIso(db), req.player.id);
    const m = await buildManifest(ctx, req.screen);
    const command = req.player.pending_command;
    if (command) db.run('UPDATE players SET pending_command = NULL WHERE id = ?', req.player.id);
    if (req.query.have && req.query.have === m.version && !command)
      return res.json({
        unchanged: true,
        version: m.version,
        serverTime: m.serverTime,
        pollSeconds: m.pollSeconds,
      });
    res.json({ ...m, command: command || null });
  });

  // Files, with range support so interrupted downloads resume where they stopped.
  r.get('/assets/:id', auth, (req, res) => {
    if (!req.screen) fail(409, 'Not paired');
    const a = db.get(
      'SELECT * FROM renditions WHERE key = ? AND org_id = ?',
      req.params.id,
      req.screen.org_id,
    );
    if (!a) fail(404, 'File not found');
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.setHeader('X-Content-SHA256', a.sha256);
    res.sendFile(path.join(dataDir, a.file), {
      acceptRanges: true,
      headers: { 'Content-Type': a.mime },
    });
  });

  r.post('/report', auth, (req, res) => {
    if (!req.screen) {
      db.run('UPDATE players SET last_seen_at = ? WHERE id = ?', nowIso(db), req.player.id);
      return res.json({ ok: true, paired: false });
    }
    applyReport(ctx, req.player, req.screen, req.body || {});
    res.json({ ok: true, serverTime: new Date(now(db)).toISOString() });
  });

  // A timestamped capture of what is on screen, for players that support it.
  r.post(
    '/capture',
    auth,
    express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '6mb' }),
    (req, res) => {
      if (!req.screen) fail(409, 'Not paired');
      if (!Buffer.isBuffer(req.body) || req.body.length < 100) fail(400, 'No image');
      const dir = path.join(dataDir, 'captures');
      fs.mkdirSync(dir, { recursive: true });
      const file = `${req.screen.id}-${Date.now()}.jpg`;
      fs.writeFileSync(path.join(dir, file), req.body);
      db.insert('captures', {
        screen_id: req.screen.id,
        file,
        captured_at: req.get('X-Captured-At')
          ? new Date(Date.parse(req.get('X-Captured-At'))).toISOString()
          : nowIso(db),
      });
      res.json({ ok: true });
    },
  );
}
