// Client web studio and mobile controller API: screens, media, designs, loops, publishing,
// approvals, preview and verification, proof of play. Every handler resolves the caller's
// organisation and screen scope on the server.
import fs from 'node:fs';
import path from 'node:path';
import { json } from '../db.js';
import {
  fail,
  str,
  num,
  oneOf,
  id,
  ids,
  orgFor,
  assertOrg,
  can,
  requirePerm,
  audit,
  now,
  nowIso,
  allowedScreenIds,
  isStaff,
  isSandbox,
  sendCsv,
  getSettings,
} from '../core.js';
import { sha256, randomToken } from '../auth.js';
import { screenRows } from './hub.js';
import {
  publish,
  resolveTargets,
  estimate,
  approve,
  warmCue,
  itemsFor,
  snapshotItems,
} from '../services/signage.js';
import { prepareItems, prepareItem } from '../services/prepare.js';
import { enqueueMedia, thumbPath } from '../services/library.js';
import { resolve } from '../../shared/schedule.js';
import { TEMPLATES, FONTS, templateByKey } from '../../shared/templates.js';
import { LAYOUTS } from '../../shared/layouts.js';
import { tierFor } from './player.js';

const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.gif'];
const VIDEO_EXT = ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.3gp'];
const PDF_EXT = ['.pdf'];

// Branch managers and event organisers may only change what head office left unlocked.
export function enforceLocks(user, design, doc) {
  if (!['branch_manager', 'event_guest', 'hq_editor'].includes(user.role) || !design) return;
  const old = json(design.doc, {});
  const locked = json(design.locked, []);
  if (user.role === 'hq_editor' && !design.branch_id) return;
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  if (locked.includes('theme') && (!same(old.theme, doc.theme) || old.layout !== doc.layout))
    fail(403, 'Head office has locked the logo, fonts and layout of this design');
  if (locked.includes('header') && !same(old.header, doc.header))
    fail(403, 'Head office has locked the header of this design');
  for (const l of locked.filter((x) => x.startsWith('zone:'))) {
    const zid = l.slice(5);
    if (
      !same(
        (old.zones || []).find((z) => z.id === zid),
        (doc.zones || []).find((z) => z.id === zid),
      )
    )
      fail(403, 'Head office has locked part of this design');
  }
}

export default function studioRoutes(r, ctx) {
  const { db, dataDir } = ctx;
  const org = (req) => {
    if (!isStaff(req.user)) requirePerm(req, 'studio');
    return orgFor(req, req.query.org || req.body?.orgId, 'publish.all');
  };
  const scope = (req) => allowedScreenIds(db, req.user);
  const screenFor = (req, sid) => {
    const s = db.get('SELECT * FROM screens WHERE id = ?', id(sid));
    if (!s) fail(404, 'Screen not found');
    assertOrg(req, s.org_id, 'screens.all');
    const allowed = scope(req);
    if (allowed && !allowed.includes(s.id)) fail(404, 'Screen not found');
    return s;
  };
  const canPublish = (req) => {
    if (isStaff(req.user)) requirePerm(req, 'publish.all');
    else requirePerm(req, 'publish');
  };
  const nowPlaying = (s) => {
    const t = now(db);
    const entries = db
      .all(
        `SELECT c.* FROM cues c JOIN cue_targets t ON t.cue_id = c.id WHERE t.screen_id = ? AND c.status = 'active' AND t.state IN ('saved','playing','queued','downloading')`,
        s.id,
      )
      .map((c) => ({
        cueId: c.id,
        title: c.title,
        mode: c.mode,
        kind: c.kind,
        startsAt: c.starts_at,
        expiresAt: c.expires_at,
        recurrence: json(c.recurrence, null),
        createdAt: c.created_at,
        priority: c.priority,
        items: [],
      }));
    const r0 = resolve(entries, t, s.timezone, {
      cueId: 0,
      title: 'Evergreen fallback',
      items: [],
    });
    return { layer: r0.layer, title: r0.entry?.title, cueId: r0.entry?.cueId || null };
  };

  // ---------- overview ----------
  r.get('/studio/overview', (req, res) => {
    const orgId = org(req);
    const allowed = scope(req);
    const screens = screenRows(db, 'WHERE s.org_id = ?', orgId).filter(
      (s) => !allowed || allowed.includes(s.id),
    );
    res.json({
      org: db.get('SELECT id, name, preferred_language, timezone FROM orgs WHERE id = ?', orgId),
      screens: screens.map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code,
        branch: s.branch_name,
        orientation: s.orientation,
        status: s.status,
        nowPlaying: nowPlaying(s),
        lastPlayback: s.last_playback,
        storageFreeMb: s.storage_free_mb,
        tier: s.tier,
      })),
      recent: db
        .all(
          `SELECT c.id, c.title, c.mode, c.status, c.created_at, c.created_by_name, c.created_via, c.expires_at, c.target_summary FROM cues c WHERE c.org_id = ? ORDER BY c.created_at DESC LIMIT 6`,
          orgId,
        )
        .map((c) => ({ ...c, counts: targetCounts(c.id, allowed) })),
      approvals: can(req.user, 'approve')
        ? db.value(
            "SELECT COUNT(*) FROM cues WHERE org_id = ? AND status = 'pending_approval'",
            orgId,
          )
        : 0,
      alerts: db
        .all(
          'SELECT * FROM alerts WHERE org_id = ? AND resolved_at IS NULL ORDER BY at DESC LIMIT 8',
          orgId,
        )
        .filter((a) => !allowed || !a.screen_id || allowed.includes(a.screen_id)),
      billing: can(req.user, 'billing.own')
        ? db.get(
            "SELECT COALESCE(SUM(balance_paise),0) AS outstanding, COUNT(*) AS open FROM invoices i WHERE i.org_id = ? AND i.status IN ('open','partially_paid')" +
              (req.user.role === 'billing_contact'
                ? ' AND i.subscription_id IN (SELECT subscription_id FROM subscription_contacts WHERE contact_id = ?)'
                : ''),
            orgId,
            ...(req.user.role === 'billing_contact' ? [req.user.contactId] : []),
          )
        : null,
    });
  });
  const targetCounts = (cueId, allowed) => {
    const out = {};
    for (const t of db.all('SELECT screen_id, state FROM cue_targets WHERE cue_id = ?', cueId))
      if (!allowed || allowed.includes(t.screen_id)) out[t.state] = (out[t.state] || 0) + 1;
    return out;
  };

  // ---------- branches, groups ----------
  r.get('/studio/branches', (req, res) => {
    const orgId = org(req);
    const mine = req.user.role === 'branch_manager' ? req.user.branchIds : null;
    res.json(
      db
        .all('SELECT * FROM branches WHERE org_id = ? ORDER BY name', orgId)
        .filter((b) => !mine || mine.includes(b.id)),
    );
  });
  r.get('/studio/groups', (req, res) => {
    const orgId = org(req);
    res.json(
      db.all(
        'SELECT g.*, (SELECT COUNT(*) FROM screen_group_members m WHERE m.group_id = g.id) AS screens FROM screen_groups g WHERE g.org_id = ? ORDER BY name',
        orgId,
      ),
    );
  });
  r.post('/studio/groups', (req, res) => {
    const orgId = org(req);
    requirePerm(req, 'screens.manage', 'screens.all');
    const gid = db.insert('screen_groups', {
      org_id: orgId,
      name: str(req.body.name, { required: true, max: 60, name: 'Group name' }),
    });
    for (const s of ids(req.body.screenIds))
      if (db.get('SELECT 1 FROM screens WHERE id = ? AND org_id = ?', s, orgId))
        db.run('INSERT OR IGNORE INTO screen_group_members VALUES (?, ?)', gid, s);
    res.json({ id: gid });
  });

  // ---------- screens ----------
  r.get('/studio/screens', (req, res) => {
    const orgId = org(req);
    const allowed = scope(req);
    res.json(
      screenRows(db, 'WHERE s.org_id = ?', orgId)
        .filter((s) => !allowed || allowed.includes(s.id))
        .map((s) => ({ ...s, nowPlaying: nowPlaying(s) })),
    );
  });

  r.get('/studio/screens/:id', (req, res) => {
    const s = screenFor(req, req.params.id);
    const row = screenRows(db, 'WHERE s.id = ?', s.id)[0];
    res.json({
      screen: { ...row, nowPlaying: nowPlaying(s) },
      deliveries: db.all(
        'SELECT t.*, c.title, c.mode, c.expires_at, c.created_at AS published_at, c.created_by_name FROM cue_targets t JOIN cues c ON c.id = t.cue_id WHERE t.screen_id = ? ORDER BY c.created_at DESC LIMIT 30',
        s.id,
      ),
      captures: db.all(
        'SELECT * FROM captures WHERE screen_id = ? ORDER BY captured_at DESC LIMIT 6',
        s.id,
      ),
      branches: db.all('SELECT id, name FROM branches WHERE org_id = ?', s.org_id),
    });
  });

  r.post('/studio/screens/pair', (req, res) => {
    const orgId = org(req);
    if (
      !can(req.user, 'screens.manage') &&
      !can(req.user, 'screens.all') &&
      req.user.role !== 'branch_manager'
    )
      fail(403, "You can't pair screens");
    const code = str(req.body.code, { required: true, max: 12, name: 'Pairing code' })
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const pc = db.get('SELECT * FROM pairing_codes WHERE code = ?', code);
    if (!pc || pc.claimed_at) fail(400, 'That code was not found. Check the code on the screen.');
    if (pc.expires_at < nowIso(db))
      fail(400, 'That code has expired. The screen shows a new one; enter that instead.');
    const branchId = req.body.branchId ? id(req.body.branchId) : null;
    if (branchId && !db.get('SELECT 1 FROM branches WHERE id = ? AND org_id = ?', branchId, orgId))
      fail(400, 'Choose one of your branches');
    if (req.user.role === 'branch_manager' && !req.user.branchIds.includes(branchId))
      fail(403, 'Branch managers can pair screens only in their own outlet');
    const player = db.get('SELECT * FROM players WHERE id = ?', pc.player_id);
    const orientation = oneOf(req.body.orientation || 'landscape', [
      'landscape',
      'portrait',
      'custom',
    ]);
    let W = num(req.body.width, { min: 64, max: 16384, int: true }) || player.resolution_w || 1920;
    let H = num(req.body.height, { min: 64, max: 16384, int: true }) || player.resolution_h || 1080;
    if (orientation === 'portrait' && W > H) [W, H] = [H, W];
    if (orientation === 'landscape' && H > W) [W, H] = [H, W];
    const out = db.tx(() => {
      let screenId = req.body.screenId ? id(req.body.screenId) : null;
      if (screenId) {
        const s = screenFor(req, screenId);
        db.run('UPDATE players SET screen_id = NULL WHERE screen_id = ?', s.id);
        db.update('screens', s.id, { orientation, width: W, height: H });
      } else {
        screenId = db.insert('screens', {
          org_id: orgId,
          branch_id: branchId,
          name: str(req.body.name, { required: true, max: 80, name: 'Screen name' }),
          code: code.slice(0, 3) + String(Math.floor(Math.random() * 900 + 100)),
          orientation,
          width: W,
          height: H,
          timezone:
            str(req.body.timezone, { max: 60 }) ||
            db.value('SELECT timezone FROM orgs WHERE id = ?', orgId),
        });
        for (const g of ids(req.body.groupIds))
          if (db.get('SELECT 1 FROM screen_groups WHERE id = ? AND org_id = ?', g, orgId))
            db.run('INSERT INTO screen_group_members VALUES (?, ?)', g, screenId);
      }
      db.run(
        'UPDATE players SET screen_id = ?, tier = ? WHERE id = ?',
        screenId,
        tierFor(player),
        player.id,
      );
      db.run('UPDATE pairing_codes SET claimed_at = ? WHERE code = ?', nowIso(db), code);
      audit(
        db,
        req.user,
        'screen.paired',
        'screen',
        screenId,
        {
          model: player.model,
          os: player.os,
          resolution: `${player.resolution_w}x${player.resolution_h}`,
          ram_mb: player.ram_mb,
          storage_free_mb: player.storage_free_mb,
          capabilities: json(player.capabilities, {}),
        },
        orgId,
      );
      return screenId;
    });
    res.json({
      id: out,
      tier: tierFor(player),
      player: {
        model: player.model,
        os: player.os,
        ramMb: player.ram_mb,
        storageFreeMb: player.storage_free_mb,
        appStorageMb: player.app_storage_mb,
        capabilities: json(player.capabilities, {}),
      },
    });
  });

  r.put('/studio/screens/:id', (req, res) => {
    const s = screenFor(req, req.params.id);
    requirePerm(req, 'screens.manage', 'screens.all');
    const b = req.body;
    const row = {};
    if ('name' in b) row.name = str(b.name, { required: true, max: 80, name: 'Name' });
    if ('branchId' in b) row.branch_id = b.branchId ? id(b.branchId) : null;
    if ('orientation' in b)
      row.orientation = oneOf(b.orientation, ['landscape', 'portrait', 'custom'], {
        required: true,
      });
    if ('width' in b)
      row.width = num(b.width, { min: 64, max: 16384, int: true, required: true, name: 'Width' });
    if ('height' in b)
      row.height = num(b.height, {
        min: 64,
        max: 16384,
        int: true,
        required: true,
        name: 'Height',
      });
    if ('timezone' in b) row.timezone = str(b.timezone, { max: 60, required: true });
    if ('fallbackMediaId' in b)
      row.fallback_media_id = b.fallbackMediaId ? id(b.fallbackMediaId) : null;
    db.update('screens', s.id, row);
    if (Array.isArray(b.groupIds)) {
      db.run('DELETE FROM screen_group_members WHERE screen_id = ?', s.id);
      for (const g of ids(b.groupIds))
        if (db.get('SELECT 1 FROM screen_groups WHERE id = ? AND org_id = ?', g, s.org_id))
          db.run('INSERT INTO screen_group_members VALUES (?, ?)', g, s.id);
    }
    audit(db, req.user, 'screen.updated', 'screen', s.id, row, s.org_id);
    res.json({ ok: true });
  });

  // Remote controls appear only on players that support them, and are checked here too.
  r.post('/studio/screens/:id/command', (req, res) => {
    const s = screenFor(req, req.params.id);
    const p = db.get('SELECT * FROM players WHERE screen_id = ?', s.id);
    if (!p) fail(400, 'This screen has no player paired');
    const caps = json(p.capabilities, {});
    const command = oneOf(req.body.command, ['capture', 'restart', 'identify', 'resync'], {
      required: true,
      name: 'Command',
    });
    if (command === 'restart' && !caps.remoteRestart)
      fail(400, "This player doesn't support remote restart");
    if (command === 'capture' && !caps.capture)
      fail(400, "This player doesn't support screen captures");
    db.run('UPDATE players SET pending_command = ? WHERE id = ?', command, p.id);
    audit(db, req.user, `screen.${command}`, 'screen', s.id, null, s.org_id);
    res.json({
      ok: true,
      message: {
        capture: 'Capture requested. It appears here when the player next checks in.',
        restart: 'Restart requested.',
        identify: 'The screen will show its name and code for 30 seconds.',
        resync: 'The player will re-check all its files.',
      }[command],
    });
  });

  // Sandbox: open this screen's player in a browser tab (replaces the virtual demo player).
  r.post('/studio/screens/:id/web-player', (req, res) => {
    if (!isSandbox()) fail(400, 'Only available in sandbox mode');
    const s = screenFor(req, req.params.id);
    requirePerm(req, 'screens.manage', 'screens.all', 'publish');
    const token = randomToken(32);
    db.tx(() => {
      db.run('UPDATE players SET screen_id = NULL WHERE screen_id = ?', s.id);
      db.insert('players', {
        token_hash: sha256(token),
        screen_id: s.id,
        player_kind: 'web',
        model: 'Web player (browser)',
        os: String(req.get('User-Agent') || '').slice(0, 100),
        tier: 'lite',
        capabilities: { video720: true, capture: true, maxVideoStreams: 1 },
        created_at: nowIso(db),
        last_seen_at: nowIso(db),
      });
    });
    res.json({ token });
  });

  // What will play on this screen at a chosen time: a design preview prepared for its size.
  r.get('/studio/screens/:id/preview', async (req, res) => {
    const s = screenFor(req, req.params.id);
    const at = req.query.at ? Date.parse(req.query.at) : now(db);
    if (Number.isNaN(at)) fail(400, 'Invalid time');
    const cues = db.all(
      `SELECT c.*, t.detail AS target_detail FROM cues c JOIN cue_targets t ON t.cue_id = c.id WHERE t.screen_id = ? AND c.status = 'active' AND t.state NOT IN ('cancelled','awaiting_approval')`,
      s.id,
    );
    // Older open-ended "play now" publishes were replaced by newer ones.
    const base = cues
      .filter(
        (c) =>
          c.mode === 'now' &&
          !c.expires_at &&
          c.kind === 'content' &&
          Date.parse(c.starts_at) <= at,
      )
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
    const entries = cues
      .filter((c) => !(c.mode === 'now' && !c.expires_at && c.kind === 'content' && c !== base))
      .map((c) => ({
        cueId: c.id,
        title: c.title,
        mode: c.mode,
        kind: c.kind,
        startsAt: c.starts_at,
        expiresAt: c.expires_at,
        recurrence: json(c.recurrence, null),
        createdAt: c.created_at,
        priority: c.priority,
        cue: c,
      }));
    const r0 = resolve(entries, at, s.timezone, null);
    let frames = [];
    let warnings = [];
    if (r0.entry) {
      const p = await prepareItems(
        ctx,
        s.org_id,
        itemsFor(r0.entry.cue, { detail: r0.entry.cue.target_detail }),
        s,
      );
      frames = p.assets.map((a) => ({
        url: `/api/studio/files/rendition/${a.id}`,
        type: a.type,
        durationMs: a.durationMs,
        bytes: a.bytes,
      }));
      warnings = p.warnings;
    }
    const p = db.get('SELECT last_playback FROM players WHERE screen_id = ?', s.id);
    const cap = db.get(
      'SELECT * FROM captures WHERE screen_id = ? ORDER BY captured_at DESC LIMIT 1',
      s.id,
    );
    res.json({
      at: new Date(at).toISOString(),
      layer: r0.layer,
      title: r0.entry?.title || 'Evergreen fallback',
      cueId: r0.entry?.cueId || null,
      expiresAt: r0.entry?.expiresAt || null,
      sponsors: r0.sponsors.map((x) => x.title),
      frames,
      warnings,
      lastPlayback: json(p?.last_playback, null),
      lastCapture: cap
        ? { url: `/api/studio/files/capture/${cap.id}`, capturedAt: cap.captured_at }
        : null,
    });
  });

  // ---------- files ----------
  r.get('/studio/files/rendition/:key', (req, res) => {
    const a = db.get('SELECT * FROM renditions WHERE key = ?', req.params.key);
    if (!a) fail(404, 'Not found');
    assertOrg(req, a.org_id, 'screens.all');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(path.join(dataDir, a.file), { headers: { 'Content-Type': a.mime } });
  });
  r.get('/studio/files/thumb/:id', (req, res) => {
    const m = db.get('SELECT * FROM media WHERE id = ?', id(req.params.id));
    if (!m) fail(404, 'Not found');
    assertOrg(req, m.org_id, 'screens.all');
    const f = thumbPath(ctx, m.id);
    if (!fs.existsSync(f)) fail(404, 'Thumbnail not ready');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(f);
  });
  r.get('/studio/files/media/:id', (req, res) => {
    const m = db.get('SELECT * FROM media WHERE id = ?', id(req.params.id));
    if (!m || !m.file) fail(404, 'Not found');
    assertOrg(req, m.org_id, 'screens.all');
    res.sendFile(path.join(dataDir, 'media', m.file));
  });
  r.get('/studio/files/capture/:id', (req, res) => {
    const c = db.get(
      'SELECT c.*, s.org_id FROM captures c JOIN screens s ON s.id = c.screen_id WHERE c.id = ?',
      id(req.params.id),
    );
    if (!c) fail(404, 'Not found');
    screenFor(req, c.screen_id);
    res.sendFile(path.join(dataDir, 'captures', c.file));
  });

  // ---------- media ----------
  r.get('/studio/media', (req, res) => {
    const orgId = org(req);
    res.json(
      db.all(
        'SELECT * FROM media WHERE org_id = ? ORDER BY parent_id IS NOT NULL, created_at DESC',
        orgId,
      ),
    );
  });
  r.post(
    '/studio/media',
    ctx
      .upload('media', { maxMb: 500, exts: [...IMAGE_EXT, ...VIDEO_EXT, ...PDF_EXT] })
      .array('files', 20),
    (req, res) => {
      const orgId = org(req);
      requirePerm(req, 'content', 'publish.all');
      if (!req.files?.length) fail(400, 'Choose at least one file');
      const out = req.files.map((f) => {
        const ext = path.extname(f.originalname).toLowerCase();
        const kind = PDF_EXT.includes(ext) ? 'pdf' : VIDEO_EXT.includes(ext) ? 'video' : 'image';
        const mid = db.insert('media', {
          org_id: orgId,
          kind,
          name: str(f.originalname, { max: 120 }) || 'Untitled',
          file: f.filename,
          mime: f.mimetype,
          bytes: f.size,
          status: 'processing',
          branch_id: req.user.branchIds?.[0] || null,
          created_by_name: req.user.name,
          created_at: nowIso(db),
        });
        enqueueMedia(ctx, mid);
        return { id: mid, kind, name: f.originalname };
      });
      audit(db, req.user, 'media.uploaded', 'media', out[0].id, { files: out.length }, orgId);
      res.json(out);
    },
  );
  r.put('/studio/media/:id', (req, res) => {
    const m = db.get('SELECT * FROM media WHERE id = ?', id(req.params.id));
    if (!m) fail(404, 'Not found');
    assertOrg(req, m.org_id, 'publish.all');
    requirePerm(req, 'content', 'publish.all');
    const row = {};
    if ('name' in req.body)
      row.name = str(req.body.name, { required: true, max: 120, name: 'Name' });
    if ('focal_x' in req.body)
      row.focal_x = num(req.body.focal_x, { min: 0, max: 1, required: true });
    if ('focal_y' in req.body)
      row.focal_y = num(req.body.focal_y, { min: 0, max: 1, required: true });
    if ('focal_x' in row) row.version = m.version + 1;
    db.update('media', m.id, row);
    res.json({ ok: true });
  });
  // Replace a shared asset everywhere it is used: same library item, new version. Screens
  // pick up the change on their next manifest check.
  r.post(
    '/studio/media/:id/replace',
    ctx.upload('media', { maxMb: 500, exts: [...IMAGE_EXT, ...VIDEO_EXT] }).single('file'),
    (req, res) => {
      const m = db.get('SELECT * FROM media WHERE id = ?', id(req.params.id));
      if (!m) fail(404, 'Not found');
      assertOrg(req, m.org_id, 'publish.all');
      requirePerm(req, 'content', 'publish.all');
      if (!req.file) fail(400, 'Choose a file');
      const ext = path.extname(req.file.originalname).toLowerCase();
      const kind = VIDEO_EXT.includes(ext) ? 'video' : 'image';
      if (m.kind === 'pdf') fail(400, 'Replace individual PDF pages instead');
      db.update('media', m.id, {
        file: req.file.filename,
        mime: req.file.mimetype,
        bytes: req.file.size,
        kind,
        status: 'processing',
        version: m.version + 1,
        error: null,
      });
      enqueueMedia(ctx, m.id);
      const uses = db.value(
        "SELECT COUNT(*) FROM cues WHERE org_id = ? AND status = 'active' AND (items LIKE ? OR items LIKE ?)",
        m.org_id,
        `%"mediaId":${m.id},%`,
        `%"mediaId":${m.id}}%`,
      );
      audit(
        db,
        req.user,
        'media.replaced',
        'media',
        m.id,
        { name: m.name, version: m.version + 1 },
        m.org_id,
      );
      res.json({ ok: true, activePublishes: uses });
    },
  );
  r.delete('/studio/media/:id', (req, res) => {
    const m = db.get('SELECT * FROM media WHERE id = ?', id(req.params.id));
    if (!m) fail(404, 'Not found');
    assertOrg(req, m.org_id, 'publish.all');
    requirePerm(req, 'content', 'publish.all');
    const used = db.value(
      "SELECT COUNT(*) FROM cues WHERE org_id = ? AND status = 'active' AND items LIKE ?",
      m.org_id,
      `%"mediaId":${m.id}%`,
    );
    if (used)
      fail(
        400,
        'This is used in an active publish. Replace it instead, or stop the publish first.',
      );
    db.run('DELETE FROM media WHERE id = ?', m.id);
    res.json({ ok: true });
  });

  // ---------- templates & designs ----------
  r.get('/studio/templates', (req, res) => {
    org(req);
    res.json({
      templates: TEMPLATES.map((t) => ({
        key: t.key,
        name: t.name,
        category: t.category,
        description: t.description,
        locked: t.locked,
        doc: t.doc(),
      })),
      fonts: FONTS,
      layouts: LAYOUTS,
    });
  });
  r.get('/studio/designs', (req, res) => {
    const orgId = org(req);
    const mine = req.user.role === 'branch_manager' ? req.user.branchIds : null;
    res.json(
      db
        .all(
          'SELECT d.*, b.name AS branch_name FROM designs d LEFT JOIN branches b ON b.id = d.branch_id WHERE d.org_id = ? AND d.status = ? ORDER BY d.updated_at DESC',
          orgId,
          'active',
        )
        .filter((d) => !mine || !d.branch_id || mine.includes(d.branch_id))
        .map((d) => ({ ...d, doc: json(d.doc, {}), locked: json(d.locked, []) })),
    );
  });
  r.get('/studio/designs/:id', (req, res) => {
    const d = db.get('SELECT * FROM designs WHERE id = ?', id(req.params.id));
    if (!d) fail(404, 'Design not found');
    assertOrg(req, d.org_id, 'publish.all');
    res.json({ ...d, doc: json(d.doc, {}), locked: json(d.locked, []) });
  });
  r.post('/studio/designs', (req, res) => {
    const orgId = org(req);
    requirePerm(req, 'content', 'publish.all');
    let doc = req.body.doc;
    let locked = Array.isArray(req.body.locked) ? req.body.locked : [];
    if (req.body.templateKey) {
      const t = templateByKey(req.body.templateKey);
      if (!t) fail(400, 'Unknown template');
      doc = doc || t.doc();
      locked = req.body.locked || t.locked;
    }
    if (!doc || !Array.isArray(doc.zones)) fail(400, 'Design is incomplete');
    const branch = req.user.role === 'branch_manager' ? req.user.branchIds[0] || null : null;
    const did = db.insert('designs', {
      org_id: orgId,
      branch_id: branch,
      name: str(req.body.name, { required: true, max: 100, name: 'Name' }),
      template_key: req.body.templateKey || null,
      doc,
      locked: ['branch_manager', 'event_guest'].includes(req.user.role) ? [] : locked,
      updated_by_name: req.user.name,
      updated_at: nowIso(db),
      created_at: nowIso(db),
    });
    audit(db, req.user, 'design.created', 'design', did, { name: req.body.name }, orgId);
    res.json({ id: did });
  });
  r.put('/studio/designs/:id', (req, res) => {
    const d = db.get('SELECT * FROM designs WHERE id = ?', id(req.params.id));
    if (!d) fail(404, 'Design not found');
    assertOrg(req, d.org_id, 'publish.all');
    requirePerm(req, 'content', 'publish.all');
    const doc = req.body.doc;
    if (!doc || !Array.isArray(doc.zones)) fail(400, 'Design is incomplete');
    enforceLocks(req.user, d, doc);
    // A branch editing a head-office design saves its own copy for its outlet.
    if (req.user.role === 'branch_manager' && !d.branch_id) {
      const copy = db.insert('designs', {
        org_id: d.org_id,
        branch_id: req.user.branchIds[0] || null,
        parent_id: d.id,
        name: `${d.name} · ${db.value('SELECT name FROM branches WHERE id = ?', req.user.branchIds[0]) || 'branch'}`,
        template_key: d.template_key,
        doc,
        locked: d.locked,
        updated_by_name: req.user.name,
        updated_at: nowIso(db),
        created_at: nowIso(db),
      });
      audit(db, req.user, 'design.branch_copy', 'design', copy, { from: d.id }, d.org_id);
      return res.json({ id: copy, copied: true });
    }
    const row = { doc, updated_by_name: req.user.name, updated_at: nowIso(db) };
    if (req.body.name) row.name = str(req.body.name, { max: 100 });
    if (
      Array.isArray(req.body.locked) &&
      ['client_admin', 'admin', 'operations'].includes(req.user.role)
    )
      row.locked = req.body.locked.filter((x) => typeof x === 'string').slice(0, 10);
    db.update('designs', d.id, row);
    audit(db, req.user, 'design.updated', 'design', d.id, { name: d.name }, d.org_id);
    res.json({ id: d.id });
  });
  r.delete('/studio/designs/:id', (req, res) => {
    const d = db.get('SELECT * FROM designs WHERE id = ?', id(req.params.id));
    if (!d) fail(404, 'Design not found');
    assertOrg(req, d.org_id, 'publish.all');
    if (req.user.role === 'branch_manager' && !d.branch_id)
      fail(403, 'Head office designs can only be removed by head office');
    db.run("UPDATE designs SET status = 'archived' WHERE id = ?", d.id);
    res.json({ ok: true });
  });

  // Renders a design for a target size or a specific screen; returns frames and warnings
  // (overflowing text, crops into protected areas, layouts beyond the player's capability).
  r.post('/studio/designs/preview', async (req, res) => {
    const orgId = org(req);
    const doc = req.body.doc;
    if (!doc || !Array.isArray(doc.zones)) fail(400, 'Design is incomplete');
    let screen;
    let profile;
    if (req.body.screenId) {
      screen = screenFor(req, req.body.screenId);
      profile = undefined;
    } else {
      const W = num(req.body.width, {
        min: 64,
        max: 7680,
        int: true,
        required: true,
        name: 'Width',
      });
      const H = num(req.body.height, {
        min: 64,
        max: 7680,
        int: true,
        required: true,
        name: 'Height',
      });
      screen = { id: 0, width: W, height: H };
      profile = {
        tier: oneOf(req.body.tier || 'lite', ['lite', 'standard', 'pro']),
        caps: {
          video720: true,
          maxVideoStreams: req.body.tier === 'lite' || !req.body.tier ? 1 : 2,
        },
      };
    }
    const r2 = await prepareItem(
      ctx,
      orgId,
      { type: 'design', doc, durationMs: 10000 },
      screen,
      profile,
    );
    res.json({
      frames: r2.assets.map((a) => ({
        url: `/api/studio/files/rendition/${a.id}`,
        type: a.type,
        bytes: a.bytes,
        width: a.width,
        height: a.height,
      })),
      warnings: r2.warnings,
      bytes: r2.assets.reduce((s, a) => s + a.bytes, 0),
    });
  });

  // ---------- loops (playlists) ----------
  r.get('/studio/playlists', (req, res) => {
    const orgId = org(req);
    res.json(
      db
        .all('SELECT * FROM playlists WHERE org_id = ? ORDER BY updated_at DESC', orgId)
        .map((p) => ({ ...p, items: json(p.items, []), repeat: Boolean(p.repeat) })),
    );
  });
  const playlistRow = (b) => ({
    name: str(b.name, { required: true, max: 100, name: 'Name' }),
    repeat: b.repeat === false ? 0 : 1,
    items: (Array.isArray(b.items) ? b.items : [])
      .slice(0, 100)
      .map((it) => ({
        type: it.type === 'design' ? 'design' : 'media',
        mediaId: it.mediaId ? Number(it.mediaId) : undefined,
        designId: it.designId ? Number(it.designId) : undefined,
        durationMs: Math.round(Math.min(Math.max(Number(it.durationMs) || 10000, 2000), 3600000)),
        fit: it.fit === 'fit' ? 'fit' : 'fill',
      })),
  });
  r.post('/studio/playlists', (req, res) => {
    const orgId = org(req);
    requirePerm(req, 'content', 'publish.all');
    res.json({
      id: db.insert('playlists', {
        org_id: orgId,
        ...playlistRow(req.body),
        updated_at: nowIso(db),
      }),
    });
  });
  r.put('/studio/playlists/:id', (req, res) => {
    const p = db.get('SELECT * FROM playlists WHERE id = ?', id(req.params.id));
    if (!p) fail(404, 'Loop not found');
    assertOrg(req, p.org_id, 'publish.all');
    requirePerm(req, 'content', 'publish.all');
    db.update('playlists', p.id, { ...playlistRow(req.body), updated_at: nowIso(db) });
    res.json({ ok: true });
  });
  r.delete('/studio/playlists/:id', (req, res) => {
    const p = db.get('SELECT * FROM playlists WHERE id = ?', id(req.params.id));
    if (!p) fail(404, 'Loop not found');
    assertOrg(req, p.org_id, 'publish.all');
    db.run('DELETE FROM playlists WHERE id = ?', p.id);
    res.json({ ok: true });
  });

  // ---------- publishing ----------
  const checkItemLocks = (req, orgId, items) => {
    for (const it of items || []) {
      if (it.type === 'design' && it.doc && it.designId) {
        const d = db.get('SELECT * FROM designs WHERE id = ? AND org_id = ?', it.designId, orgId);
        enforceLocks(req.user, d, it.doc);
      }
    }
  };
  r.post('/studio/publish/targets', (req, res) => {
    const orgId = org(req);
    const allowed = scope(req);
    const sids = resolveTargets(db, orgId, req.body.target || {});
    const rows = screenRows(db, 'WHERE s.org_id = ?', orgId).filter((s) => sids.includes(s.id));
    res.json({
      count: sids.length,
      outsideScope: allowed ? sids.filter((s) => !allowed.includes(s)).length : 0,
      screens: rows.map((s) => ({
        id: s.id,
        name: s.name,
        orientation: s.orientation,
        online: s.status.online,
        lastSeenAt: s.last_seen_at,
        branch: s.branch_name,
      })),
    });
  });
  r.post('/studio/publish/estimate', async (req, res) => {
    const orgId = org(req);
    canPublish(req);
    checkItemLocks(req, orgId, req.body.items);
    const items = snapshotItems(db, orgId, req.body.items);
    const allowed = scope(req);
    const sids = resolveTargets(db, orgId, req.body.target || {}).filter(
      (s) => !allowed || allowed.includes(s),
    );
    const rows = await estimate(ctx, orgId, items, sids.slice(0, 50));
    res.json({
      screens: rows.map((r0) => ({
        ...r0,
        preview: r0.preview.map((p) => ({ ...p, url: `/api/studio/files/rendition/${p.id}` })),
      })),
      targetCount: sids.length,
      totalDownloadBytes: rows.reduce((s, x) => s + x.downloadBytes, 0),
    });
  });
  r.post('/studio/publish', (req, res) => {
    const orgId = org(req);
    canPublish(req);
    checkItemLocks(req, orgId, req.body.items);
    const b = req.body;
    const out = publish(ctx, req.user, orgId, {
      title: str(b.title, { required: true, max: 120, name: 'Title' }),
      items: b.items,
      mode: b.mode,
      startsAt: b.startsAt,
      expiresAt: b.expiresAt,
      recurrence: b.recurrence,
      repeat: b.repeat,
      target: b.target,
      targetSummary: str(b.targetSummary, { max: 120 }),
      via: oneOf(b.via || 'web', ['web', 'mobile', 'hub']),
    });
    if (b.draftId)
      db.run('DELETE FROM drafts WHERE id = ? AND user_id = ?', Number(b.draftId), req.user.id);
    res.json(out);
  });

  r.get('/studio/cues', (req, res) => {
    const orgId = org(req);
    const allowed = scope(req);
    const rows = db.all(
      'SELECT * FROM cues WHERE org_id = ? ORDER BY created_at DESC LIMIT ?',
      orgId,
      Math.min(Number(req.query.limit) || 60, 200),
    );
    res.json(
      rows
        .map((c) => ({
          ...c,
          items: json(c.items, []).map((i) => ({
            type: i.type,
            label: i.label,
            durationMs: i.durationMs,
            mediaId: i.mediaId,
          })),
          recurrence: json(c.recurrence, null),
          counts: targetCounts(c.id, allowed),
        }))
        .filter((c) => !allowed || Object.keys(c.counts).length),
    );
  });
  r.get('/studio/cues/:id', (req, res) => {
    const c = db.get('SELECT * FROM cues WHERE id = ?', id(req.params.id));
    if (!c) fail(404, 'Publish not found');
    assertOrg(req, c.org_id, 'publish.all');
    const allowed = scope(req);
    const settings = getSettings(db);
    const t = now(db);
    const targets = db
      .all(
        `SELECT t.*, s.name, s.orientation, s.code, b.name AS branch, p.last_seen_at, p.storage_free_mb, p.player_kind FROM cue_targets t JOIN screens s ON s.id = t.screen_id LEFT JOIN branches b ON b.id = s.branch_id LEFT JOIN players p ON p.screen_id = s.id WHERE t.cue_id = ? ORDER BY s.name`,
        c.id,
      )
      .filter((x) => !allowed || allowed.includes(x.screen_id))
      .map((x) => ({
        ...x,
        online: x.last_seen_at
          ? t - Date.parse(x.last_seen_at) < settings.offlineAfterMinutes * 60000
          : false,
        detail: x.detail && x.detail.startsWith('{') ? 'Menu panel' : x.detail,
      }));
    if (allowed && !targets.length) fail(404, 'Publish not found');
    res.json({
      cue: {
        ...c,
        items: json(c.items, []).map((i) => ({
          type: i.type,
          label: i.label,
          durationMs: i.durationMs,
        })),
        recurrence: json(c.recurrence, null),
      },
      targets,
      serverTime: new Date(t).toISOString(),
    });
  });
  r.post('/studio/cues/:id/retry', (req, res) => {
    const c = db.get('SELECT * FROM cues WHERE id = ?', id(req.params.id));
    if (!c) fail(404, 'Publish not found');
    assertOrg(req, c.org_id, 'publish.all');
    canPublish(req);
    const allowed = scope(req);
    const where = req.body.screenId
      ? [id(req.body.screenId)]
      : db
          .all("SELECT screen_id FROM cue_targets WHERE cue_id = ? AND state = 'failed'", c.id)
          .map((x) => x.screen_id);
    let n = 0;
    for (const sid of where) {
      if (allowed && !allowed.includes(sid)) continue;
      n += Number(
        db.run(
          "UPDATE cue_targets SET state = 'queued', detail = 'Retry requested', updated_at = ? WHERE cue_id = ? AND screen_id = ? AND state = 'failed'",
          nowIso(db),
          c.id,
          sid,
        ).changes,
      );
    }
    audit(db, req.user, 'publish.retry', 'cue', c.id, { screens: n }, c.org_id);
    warmCue(ctx, c.id);
    res.json({ retried: n });
  });
  // One-action restore: publishes an earlier version again, to the same screens, right now.
  r.post('/studio/cues/:id/restore', (req, res) => {
    const c = db.get('SELECT * FROM cues WHERE id = ?', id(req.params.id));
    if (!c) fail(404, 'Publish not found');
    assertOrg(req, c.org_id, 'publish.all');
    canPublish(req);
    const sids = db
      .all('SELECT screen_id FROM cue_targets WHERE cue_id = ?', c.id)
      .map((x) => x.screen_id);
    const per = {};
    for (const t of db.all('SELECT screen_id, detail FROM cue_targets WHERE cue_id = ?', c.id))
      if (t.detail && t.detail.startsWith('{')) per[t.screen_id] = json(t.detail, {}).items;
    const out = publish(ctx, req.user, c.org_id, {
      title: `Restored: ${c.title.replace(/^Restored: /, '')}`,
      itemsSnapshot: json(c.items, []),
      mode: c.mode === 'schedule' ? 'schedule' : 'now',
      recurrence: json(c.recurrence, null),
      repeat: Boolean(c.repeat),
      screenIdsResolved: sids,
      perScreenItems: per,
      targetSummary: c.target_summary,
      restoredFrom: c.id,
      via: req.body.via || 'web',
    });
    res.json(out);
  });
  r.post('/studio/cues/:id/approve', (req, res) => {
    const c = db.get('SELECT * FROM cues WHERE id = ?', id(req.params.id));
    if (!c) fail(404, 'Publish not found');
    assertOrg(req, c.org_id, 'publish.all');
    approve(ctx, req.user, c, true);
    res.json({ ok: true });
  });
  r.post('/studio/cues/:id/reject', (req, res) => {
    const c = db.get('SELECT * FROM cues WHERE id = ?', id(req.params.id));
    if (!c) fail(404, 'Publish not found');
    assertOrg(req, c.org_id, 'publish.all');
    approve(ctx, req.user, c, false);
    res.json({ ok: true });
  });
  r.post('/studio/cues/:id/stop', (req, res) => {
    const c = db.get('SELECT * FROM cues WHERE id = ?', id(req.params.id));
    if (!c) fail(404, 'Publish not found');
    assertOrg(req, c.org_id, 'publish.all');
    canPublish(req);
    const allowed = scope(req);
    const sids = db
      .all('SELECT screen_id FROM cue_targets WHERE cue_id = ?', c.id)
      .map((x) => x.screen_id);
    if (allowed && sids.some((s) => !allowed.includes(s)))
      fail(403, 'This publish includes screens outside your outlet');
    db.tx(() => {
      db.update('cues', c.id, { status: 'cancelled' });
      db.run(
        "UPDATE cue_targets SET state = 'cancelled', detail = ?, updated_at = ? WHERE cue_id = ? AND state NOT IN ('expired')",
        `Stopped by ${req.user.name}`,
        nowIso(db),
        c.id,
      );
      audit(db, req.user, 'publish.stopped', 'cue', c.id, { title: c.title }, c.org_id);
    });
    res.json({ ok: true });
  });
  r.get('/studio/approvals', (req, res) => {
    const orgId = org(req);
    res.json(
      db
        .all(
          "SELECT * FROM cues WHERE org_id = ? AND status = 'pending_approval' ORDER BY created_at",
          orgId,
        )
        .map((c) => ({
          ...c,
          items: json(c.items, []).map((i) => ({
            type: i.type,
            label: i.label,
            durationMs: i.durationMs,
          })),
          screens: db.all(
            'SELECT s.name, b.name AS branch FROM cue_targets t JOIN screens s ON s.id = t.screen_id LEFT JOIN branches b ON b.id = s.branch_id WHERE t.cue_id = ?',
            c.id,
          ),
        })),
    );
  });
  r.get('/studio/alerts', (req, res) => {
    const orgId = org(req);
    const allowed = scope(req);
    res.json(
      db
        .all('SELECT * FROM alerts WHERE org_id = ? ORDER BY at DESC LIMIT 50', orgId)
        .filter((a) => !allowed || !a.screen_id || allowed.includes(a.screen_id)),
    );
  });

  // ---------- drafts (saved from a phone that was offline) ----------
  r.get('/studio/drafts', (req, res) => {
    const orgId = org(req);
    res.json(
      db
        .all(
          'SELECT * FROM drafts WHERE org_id = ? AND user_id = ? ORDER BY updated_at DESC',
          orgId,
          req.user.id,
        )
        .map((d) => ({ ...d, data: json(d.data, {}) })),
    );
  });
  r.post('/studio/drafts', (req, res) => {
    const orgId = org(req);
    const row = {
      org_id: orgId,
      user_id: req.user.id,
      title: str(req.body.title, { max: 120 }),
      data: req.body.data || {},
      updated_at: nowIso(db),
    };
    if (req.body.id) {
      db.run(
        'UPDATE drafts SET title = ?, data = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        row.title,
        JSON.stringify(row.data),
        row.updated_at,
        Number(req.body.id),
        req.user.id,
      );
      return res.json({ id: Number(req.body.id) });
    }
    res.json({ id: db.insert('drafts', row) });
  });
  r.delete('/studio/drafts/:id', (req, res) => {
    db.run('DELETE FROM drafts WHERE id = ? AND user_id = ?', id(req.params.id), req.user.id);
    res.json({ ok: true });
  });

  // ---------- proof of play ----------
  const popRows = (req) => {
    const orgId = org(req);
    const allowed = scope(req);
    const from = req.query.from || '1970-01-01';
    const to = req.query.to || '2999-12-31';
    return db
      .all(
        `SELECT o.name AS client, s.name AS screen, s.id AS screen_id, e.creative, substr(e.started_at, 1, 10) AS day, COUNT(*) AS plays, SUM(e.duration_ms) AS ms, MIN(e.started_at) AS first, MAX(e.started_at) AS last
         FROM playback_events e JOIN screens s ON s.id = e.screen_id JOIN orgs o ON o.id = e.org_id
         WHERE e.org_id = ? AND e.started_at >= ? AND e.started_at < ? AND (? IS NULL OR e.screen_id = ?) AND (? IS NULL OR e.creative = ?)
         GROUP BY s.id, e.creative, day ORDER BY day DESC, s.name, e.creative`,
        orgId,
        `${from}T00:00:00`,
        `${to}T23:59:59.999Z`,
        req.query.screenId || null,
        req.query.screenId || null,
        req.query.creative || null,
        req.query.creative || null,
      )
      .filter((r0) => !allowed || allowed.includes(r0.screen_id));
  };
  r.get('/studio/pop', (req, res) =>
    res.json({ rows: popRows(req), source: 'Player-reported playback events' }),
  );
  r.get('/studio/pop.csv', (req, res) => {
    sendCsv(res, 'loopcue-proof-of-play.csv', popRows(req), [
      { label: 'Client', key: 'client' },
      { label: 'Screen', key: 'screen' },
      { label: 'Creative', key: 'creative' },
      { label: 'Date (UTC)', key: 'day' },
      { label: 'Plays', key: 'plays' },
      { label: 'Seconds on screen', value: (r0) => Math.round(r0.ms / 1000) },
      { label: 'First play', key: 'first' },
      { label: 'Last play', key: 'last' },
      { label: 'Source', value: () => 'Player-reported' },
    ]);
  });
}
