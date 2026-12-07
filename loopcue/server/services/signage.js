// Publishing ("cues") and delivery. A publish creates one cue with a delivery row per target
// screen. Players pull a manifest of the cues that apply to them, download what is new, and
// report back; each screen's row moves through queued -> downloading -> saved -> playing (or
// failed / expired) independently. Nothing depends on the phone or browser that published.
import crypto from 'node:crypto';
import { json } from '../db.js';
import { fail, now, nowIso, audit, allowedScreenIds, can, getSettings } from '../core.js';
import { prepareItems, prepareItem, screenProfile } from './prepare.js';
import { isExpired } from '../../shared/schedule.js';

// Snapshots loop items so later edits to a design never change what was published.
export function snapshotItems(db, orgId, items) {
  if (!Array.isArray(items) || !items.length) fail(400, 'Add at least one item to publish');
  if (items.length > 100) fail(400, 'A loop can hold up to 100 items');
  return items.map((it) => {
    const durationMs = Math.round(
      Math.min(Math.max(Number(it.durationMs) || 10000, 2000), 3600000),
    );
    if (it.type === 'design') {
      const d = it.designId
        ? db.get('SELECT * FROM designs WHERE id = ? AND org_id = ?', it.designId, orgId)
        : null;
      if (it.designId && !d) fail(400, 'A design in this loop was not found');
      const doc = it.doc || json(d.doc, null);
      if (!doc || !Array.isArray(doc.zones)) fail(400, 'Design is incomplete');
      return {
        type: 'design',
        designId: d?.id || null,
        doc,
        durationMs,
        label: it.label || d?.name || 'Design',
        creative: it.creative || d?.name || 'Design',
      };
    }
    const m = db.get(
      'SELECT id, name, status FROM media WHERE id = ? AND org_id = ?',
      it.mediaId,
      orgId,
    );
    if (!m) fail(400, 'A photo or video in this loop was not found');
    if (m.status !== 'ready')
      fail(400, `"${m.name}" is still being processed. Try again in a moment.`);
    return {
      type: 'media',
      mediaId: m.id,
      fit: it.fit === 'fit' ? 'fit' : 'fill',
      focal: it.focal || null,
      durationMs,
      label: m.name,
      creative: it.creative || m.name,
    };
  });
}

// Screens matched by a target selection: explicit screens, branches, groups, or whole org.
export function resolveTargets(db, orgId, target = {}) {
  const set = new Set();
  const add = (rows) => rows.forEach((r) => set.add(r.id));
  if (target.all) add(db.all('SELECT id FROM screens WHERE org_id = ?', orgId));
  for (const sid of target.screenIds || [])
    add(db.all('SELECT id FROM screens WHERE id = ? AND org_id = ?', sid, orgId));
  for (const code of target.screenCodes || [])
    add(
      db.all(
        'SELECT id FROM screens WHERE code = ? AND org_id = ?',
        String(code).toUpperCase(),
        orgId,
      ),
    );
  for (const bid of target.branchIds || [])
    add(db.all('SELECT id FROM screens WHERE branch_id = ? AND org_id = ?', bid, orgId));
  for (const gid of target.groupIds || [])
    add(
      db.all(
        'SELECT m.screen_id AS id FROM screen_group_members m JOIN screen_groups g ON g.id = m.group_id WHERE g.id = ? AND g.org_id = ?',
        gid,
        orgId,
      ),
    );
  if (target.orientation) {
    for (const sid of [...set]) {
      const s = db.get('SELECT orientation FROM screens WHERE id = ?', sid);
      if (s.orientation !== target.orientation) set.delete(sid);
    }
  }
  if (target.city) {
    for (const sid of [...set]) {
      const s = db.get(
        'SELECT b.city FROM screens s LEFT JOIN branches b ON b.id = s.branch_id WHERE s.id = ?',
        sid,
      );
      if ((s?.city || '').toLowerCase() !== String(target.city).toLowerCase()) set.delete(sid);
    }
  }
  return [...set];
}

// Whether this user's publish to these screens goes live now or waits for head office.
// Branch managers may only publish to their own outlets; head-office editors need approval to
// publish across more than one branch; head-office admins publish anywhere.
export function approvalRule(db, user, screenIds) {
  const allowed = allowedScreenIds(db, user);
  if (allowed && screenIds.some((s) => !allowed.includes(s)))
    fail(403, 'You can only publish to screens in your own outlet');
  const org = db.get(
    'SELECT * FROM orgs WHERE id = (SELECT org_id FROM screens WHERE id = ?)',
    screenIds[0],
  );
  const branches = new Set(
    screenIds.map((s) => db.value('SELECT branch_id FROM screens WHERE id = ?', s)),
  );
  if (user.role === 'client_admin' || user.staff) return false;
  if (user.role === 'hq_editor') return branches.size > 1;
  if (user.role === 'branch_manager') return Boolean(org?.branch_publish_needs_approval);
  return false;
}

// Creates a cue. `spec`: { title, items, mode, startsAt, expiresAt, recurrence, repeat, target, via }.
export function publish(ctx, user, orgId, spec, extra = {}) {
  const { db } = ctx;
  const screenIds = spec.screenIdsResolved || resolveTargets(db, orgId, spec.target || {});
  if (!screenIds.length) fail(400, 'Choose at least one screen');
  const items = spec.itemsSnapshot || snapshotItems(db, orgId, spec.items);
  const mode = ['now', 'schedule', 'override'].includes(spec.mode) ? spec.mode : 'now';
  const t = now(db);
  let startsAt = spec.startsAt
    ? new Date(Date.parse(spec.startsAt)).toISOString()
    : new Date(t).toISOString();
  let expiresAt = spec.expiresAt ? new Date(Date.parse(spec.expiresAt)).toISOString() : null;
  if (Number.isNaN(Date.parse(startsAt)) || (expiresAt && Number.isNaN(Date.parse(expiresAt))))
    fail(400, 'Start or end time is invalid');
  if (mode === 'override' && !expiresAt) fail(400, 'Choose when the temporary override ends');
  if (expiresAt && Date.parse(expiresAt) <= Date.parse(startsAt))
    fail(400, 'The end time must be after the start');
  if (expiresAt && Date.parse(expiresAt) <= t) fail(400, 'The end time has already passed');
  let recurrence = null;
  if (mode === 'schedule') {
    const r = spec.recurrence || {};
    if (!/^\d{2}:\d{2}$/.test(r.start || '') || !/^\d{2}:\d{2}$/.test(r.end || ''))
      fail(400, 'Choose the daily start and end times');
    recurrence = {
      days: (r.days || [0, 1, 2, 3, 4, 5, 6]).map(Number).filter((d) => d >= 0 && d <= 6),
      start: r.start,
      end: r.end,
    };
  }
  const needsApproval = extra.skipApproval ? false : approvalRule(db, user, screenIds);
  const summary =
    spec.targetSummary || `${screenIds.length} screen${screenIds.length === 1 ? '' : 's'}`;
  const cueId = db.tx(() => {
    const cid = db.insert('cues', {
      org_id: orgId,
      title: String(spec.title || 'Untitled publish').slice(0, 120),
      items,
      repeat: spec.repeat === false ? 0 : 1,
      mode,
      starts_at: startsAt,
      expires_at: expiresAt,
      recurrence,
      priority: Number(spec.priority) || 0,
      kind: extra.kind || 'content',
      sponsor_id: extra.sponsorId || null,
      event_id: extra.eventId || null,
      menu_set_id: extra.menuSetId || null,
      status: needsApproval ? 'pending_approval' : 'active',
      needs_approval: needsApproval ? 1 : 0,
      restored_from: spec.restoredFrom || null,
      target_summary: summary,
      created_by: user.id || null,
      created_by_name: user.name,
      created_via: spec.via || 'web',
      created_at: nowIso(db),
    });
    const per = spec.perScreenItems || {};
    for (const sid of screenIds)
      db.insert('cue_targets', {
        cue_id: cid,
        screen_id: sid,
        state: needsApproval ? 'awaiting_approval' : 'queued',
        detail: per[sid]
          ? JSON.stringify({ items: per[sid] })
          : needsApproval
            ? 'Waiting for head office approval'
            : 'Waiting for the screen to collect it',
        updated_at: nowIso(db),
      });
    audit(
      db,
      user,
      needsApproval ? 'publish.submitted' : 'publish',
      'cue',
      cid,
      { title: spec.title, mode, screens: screenIds.length, via: spec.via || 'web' },
      orgId,
    );
    return cid;
  });
  if (!needsApproval && !extra.noWarm) warmCue(ctx, cueId);
  return { cueId, needsApproval, screens: screenIds.length };
}

// Renders a cue for each of its screens in the background so players find files ready.
export function warmCue(ctx, cueId) {
  const { db } = ctx;
  const cue = db.get('SELECT * FROM cues WHERE id = ?', cueId);
  if (!cue) return;
  const targets = db.all(
    'SELECT t.*, s.* FROM cue_targets t JOIN screens s ON s.id = t.screen_id WHERE t.cue_id = ?',
    cueId,
  );
  return (async () => {
    for (const t of targets) {
      try {
        await prepareItems(ctx, cue.org_id, itemsFor(cue, t), t);
      } catch (e) {
        if (!db.raw.isOpen) return;
        console.error('Prepare failed', e.message);
        db.run(
          "UPDATE cue_targets SET state = 'failed', detail = ?, updated_at = ? WHERE cue_id = ? AND screen_id = ?",
          `Could not prepare content: ${e.message}`,
          nowIso(db),
          cueId,
          t.screen_id,
        );
      }
    }
  })();
}

// Items for a cue on a particular screen (menu sets publish a different panel to each screen).
export function itemsFor(cue, target) {
  const d = target.detail && target.detail.startsWith('{') ? json(target.detail, null) : null;
  return d?.items || json(cue.items, []);
}

export function approve(ctx, user, cue, approveIt) {
  const { db } = ctx;
  if (!can(user, 'approve')) fail(403, 'Only head office can approve');
  if (cue.status !== 'pending_approval') fail(400, 'This publish is not waiting for approval');
  db.tx(() => {
    db.update('cues', cue.id, {
      status: approveIt ? 'active' : 'rejected',
      approved_by_name: user.name,
      approved_at: nowIso(db),
    });
    db.run(
      'UPDATE cue_targets SET state = ?, detail = ?, updated_at = ? WHERE cue_id = ?',
      approveIt ? 'queued' : 'cancelled',
      approveIt ? `Approved by ${user.name}` : `Rejected by ${user.name}`,
      nowIso(db),
      cue.id,
    );
    audit(
      db,
      user,
      approveIt ? 'publish.approved' : 'publish.rejected',
      'cue',
      cue.id,
      { title: cue.title },
      cue.org_id,
    );
  });
  if (approveIt) warmCue(ctx, cue.id);
}

// ---------- manifests ----------

// The manifest a player saves: entries it can evaluate offline, every file it needs with its
// size and checksum, and an evergreen fallback. `version` changes whenever anything does.
export async function buildManifest(ctx, screen) {
  const { db } = ctx;
  const t = now(db);
  const settings = getSettings(db);
  // Delivery rows whose cue expired before this player saved it are skipped for good.
  db.run(
    `UPDATE cue_targets SET state = 'expired', detail = 'Skipped: the offer had expired before this screen reconnected', updated_at = ?
     WHERE screen_id = ? AND state IN ('queued','downloading') AND cue_id IN (SELECT id FROM cues WHERE expires_at IS NOT NULL AND expires_at <= ?)`,
    nowIso(db),
    screen.id,
    new Date(t).toISOString(),
  );
  const rows = db.all(
    `SELECT c.*, t.detail AS target_detail, t.state AS target_state FROM cues c JOIN cue_targets t ON t.cue_id = c.id
     WHERE t.screen_id = ? AND c.status = 'active' AND t.state NOT IN ('expired','cancelled','replaced','awaiting_approval')
       AND (c.expires_at IS NULL OR c.expires_at > ?)
     ORDER BY c.created_at`,
    screen.id,
    new Date(t).toISOString(),
  );
  // Only the newest "play now" cue without an expiry can ever show as the base layer, so older
  // ones are retired from the manifest (they stay in history and can be restored).
  const baseNow = rows.filter((c) => c.mode === 'now' && !c.expires_at && c.kind === 'content');
  const newestBase = baseNow[baseNow.length - 1];
  const live = rows.filter(
    (c) =>
      !(
        c.mode === 'now' &&
        !c.expires_at &&
        c.kind === 'content' &&
        c !== newestBase &&
        Date.parse(c.starts_at) <= t &&
        Date.parse(newestBase.starts_at) <= t
      ),
  );
  for (const c of rows) {
    if (!live.includes(c))
      db.run(
        "UPDATE cue_targets SET state = 'replaced', detail = 'Replaced by a newer publish', updated_at = ? WHERE cue_id = ? AND screen_id = ? AND state != 'replaced'",
        nowIso(db),
        c.id,
        screen.id,
      );
  }
  const entries = [];
  const assets = new Map();
  const warnings = [];
  for (const c of live) {
    const items = itemsFor(c, { detail: c.target_detail });
    const prepared = await prepareItems(ctx, c.org_id, items, screen);
    prepared.assets.forEach((a) => assets.set(a.id, a));
    warnings.push(...prepared.warnings.map((w) => ({ ...w, cueId: c.id })));
    const sponsor = c.sponsor_id
      ? db.get('SELECT share_percent FROM sponsors WHERE id = ?', c.sponsor_id)
      : null;
    entries.push({
      cueId: c.id,
      title: c.title,
      mode: c.mode,
      kind: c.kind,
      priority: c.priority,
      startsAt: c.starts_at,
      expiresAt: c.expires_at,
      recurrence: json(c.recurrence, null),
      createdAt: c.created_at,
      repeat: Boolean(c.repeat),
      sponsorId: c.sponsor_id,
      sharePercent: sponsor?.share_percent || 0,
      items: prepared.assets.map((a) => ({
        assetId: a.id,
        type: a.type,
        durationMs: a.durationMs,
        creative: a.creative,
      })),
    });
  }
  // Evergreen fallback: the screen's chosen fallback photo, else a branded card.
  let fallback = null;
  const fbMedia =
    screen.fallback_media_id ||
    db.value(
      "SELECT id FROM media WHERE org_id = ? AND name LIKE 'Evergreen%' AND status = 'ready' ORDER BY id LIMIT 1",
      screen.org_id,
    );
  if (fbMedia) {
    const r = await prepareItem(
      ctx,
      screen.org_id,
      { type: 'media', mediaId: fbMedia, durationMs: 15000, fit: 'fit', background: '#FFFFFF' },
      screen,
    );
    r.assets.forEach((a) => assets.set(a.id, a));
    fallback = {
      cueId: 0,
      title: 'Evergreen',
      mode: 'fallback',
      repeat: true,
      items: r.assets.map((a) => ({
        assetId: a.id,
        type: a.type,
        durationMs: a.durationMs,
        creative: 'Evergreen',
      })),
    };
  }
  const assetList = [...assets.values()].map((a) => ({
    id: a.id,
    type: a.type,
    bytes: a.bytes,
    sha256: a.sha256,
    url: `/api/player/assets/${a.id}`,
  }));
  const body = { entries, fallback, assets: assetList };
  const version = crypto
    .createHash('sha256')
    .update(JSON.stringify(body))
    .digest('hex')
    .slice(0, 16);
  return {
    version,
    screen: {
      id: screen.id,
      name: screen.name,
      code: screen.code,
      orientation: screen.orientation,
      width: screen.width,
      height: screen.height,
      timezone: screen.timezone,
    },
    generatedAt: new Date(t).toISOString(),
    serverTime: new Date(t).toISOString(),
    // Players re-check this often; offline they keep playing what they have.
    pollSeconds: Number(process.env.PLAYER_POLL_SECONDS) || 20,
    ...body,
    totalBytes: assetList.reduce((s, a) => s + a.bytes, 0),
    warnings,
    offlineAfterMinutes: settings.offlineAfterMinutes,
  };
}

// Download estimate for a planned publish: per target screen, the size of the prepared
// version and how much of it the player still needs.
export async function estimate(ctx, orgId, items, screenIds) {
  const { db } = ctx;
  const out = [];
  for (const sid of screenIds) {
    const s = db.get('SELECT * FROM screens WHERE id = ? AND org_id = ?', sid, orgId);
    if (!s) continue;
    const p = db.get(
      'SELECT cached_assets, storage_free_mb, last_seen_at FROM players WHERE screen_id = ?',
      sid,
    );
    const have = new Set(json(p?.cached_assets, []));
    const prepared = await prepareItems(ctx, orgId, items, s);
    const total = prepared.assets.reduce((a, x) => a + x.bytes, 0);
    const download = prepared.assets
      .filter((a) => !have.has(a.id))
      .reduce((a, x) => a + x.bytes, 0);
    out.push({
      screenId: s.id,
      name: s.name,
      orientation: s.orientation,
      width: s.width,
      height: s.height,
      tier: prepared.profile.tier,
      totalBytes: total,
      downloadBytes: download,
      fits: p?.storage_free_mb == null ? null : download / 1048576 < p.storage_free_mb - 50,
      preview: prepared.assets.map((a) => ({ id: a.id, type: a.type, durationMs: a.durationMs })),
      warnings: prepared.warnings,
    });
  }
  return out;
}

// ---------- reports from players ----------

const ORDER = { queued: 0, downloading: 1, saved: 2, playing: 3 };

// Applies a player's status report: storage, cache, per-cue delivery state and playback log.
export function applyReport(ctx, player, screen, r) {
  const { db } = ctx;
  const at = nowIso(db);
  db.tx(() => {
    db.update('players', player.id, {
      last_seen_at: at,
      storage_free_mb: r.storageFreeMb ?? player.storage_free_mb,
      storage_total_mb: r.storageTotalMb ?? player.storage_total_mb,
      app_storage_mb: r.appStorageMb ?? player.app_storage_mb,
      active_version: r.activeVersion ?? player.active_version,
      pending_version: r.pendingVersion ?? null,
      cache_ready: r.cacheReady ? 1 : 0,
      cache_note: r.cacheNote || null,
      cached_assets: Array.isArray(r.cachedAssets)
        ? r.cachedAssets.slice(0, 2000)
        : json(player.cached_assets, []),
      last_playback: r.lastPlayback || player.last_playback,
    });
    for (const c of r.cues || []) {
      const cur = db.get(
        'SELECT state FROM cue_targets WHERE cue_id = ? AND screen_id = ?',
        c.cueId,
        screen.id,
      );
      if (!cur || ['expired', 'cancelled', 'replaced', 'awaiting_approval'].includes(cur.state))
        continue;
      const state = ['downloading', 'saved', 'playing', 'failed'].includes(c.state)
        ? c.state
        : null;
      if (!state) continue;
      // States only move forward, except a failure (or a retry from failed).
      if (state !== 'failed' && cur.state !== 'failed' && ORDER[state] < ORDER[cur.state]) continue;
      db.run(
        'UPDATE cue_targets SET state = ?, detail = ?, bytes_total = ?, bytes_done = ?, updated_at = ? WHERE cue_id = ? AND screen_id = ?',
        state,
        c.detail ||
          {
            downloading: 'Downloading',
            saved: 'Saved on player, ready to play',
            playing: 'Playing',
            failed: 'Failed',
          }[state],
        c.bytesTotal ?? null,
        c.bytesDone ?? null,
        at,
        c.cueId,
        screen.id,
      );
      if (state === 'failed') {
        db.run(
          'INSERT OR IGNORE INTO alerts (org_id, screen_id, cue_id, kind, text, dedupe_key, at) VALUES (?,?,?,?,?,?,?)',
          screen.org_id,
          screen.id,
          c.cueId,
          'publish_failed',
          `${screen.name}: ${c.detail || 'publish failed'}`,
          `fail:${c.cueId}:${screen.id}`,
          at,
        );
      }
    }
    for (const e of (r.playback || []).slice(0, 2000)) {
      if (!e.key || !e.startedAt) continue;
      db.run(
        'INSERT OR IGNORE INTO playback_events (org_id, screen_id, cue_id, sponsor_id, creative, started_at, duration_ms, event_key) VALUES (?,?,?,?,?,?,?,?)',
        screen.org_id,
        screen.id,
        e.cueId || null,
        e.sponsorId || null,
        String(e.creative || 'Untitled').slice(0, 120),
        new Date(Date.parse(e.startedAt)).toISOString(),
        Math.max(0, Math.round(Number(e.durationMs) || 0)),
        `${screen.id}:${String(e.key).slice(0, 80)}`,
      );
    }
  });
}

// Minute sweep: expire finished cues per screen, raise missed-start and low-storage alerts.
export function sweep(ctx) {
  const { db } = ctx;
  const t = now(db);
  const iso = new Date(t).toISOString();
  const s = getSettings(db);
  db.run(
    `UPDATE cue_targets SET state = 'expired',
       detail = CASE WHEN state IN ('saved','playing') THEN 'Finished: the campaign ended' ELSE 'Skipped: the offer expired before this screen collected it' END,
       updated_at = ?
     WHERE state IN ('queued','downloading','saved','playing') AND cue_id IN (SELECT id FROM cues WHERE expires_at IS NOT NULL AND expires_at <= ?)`,
    iso,
    iso,
  );
  // Missed campaign start: started over 5 minutes ago and the screen still hasn't got it.
  for (const r of db.all(
    `SELECT t.cue_id, t.screen_id, s.name AS screen, s.org_id, c.title FROM cue_targets t JOIN cues c ON c.id = t.cue_id JOIN screens s ON s.id = t.screen_id
     WHERE t.state IN ('queued','downloading') AND c.status = 'active' AND c.starts_at <= ?`,
    new Date(t - 5 * 60000).toISOString(),
  ))
    db.run(
      'INSERT OR IGNORE INTO alerts (org_id, screen_id, cue_id, kind, text, dedupe_key, at) VALUES (?,?,?,?,?,?,?)',
      r.org_id,
      r.screen_id,
      r.cue_id,
      'missed_start',
      `"${r.title}" has started but ${r.screen} hasn't received it yet`,
      `missed:${r.cue_id}:${r.screen_id}`,
      iso,
    );
  for (const p of db.all(
    'SELECT p.*, s.name, s.org_id FROM players p JOIN screens s ON s.id = p.screen_id WHERE p.storage_free_mb IS NOT NULL AND p.storage_free_mb < ?',
    s.lowStorageMb,
  ))
    db.run(
      'INSERT OR IGNORE INTO alerts (org_id, screen_id, kind, text, dedupe_key, at) VALUES (?,?,?,?,?,?)',
      p.org_id,
      p.screen_id,
      'low_storage',
      `${p.name} is low on storage (${p.storage_free_mb} MB free)`,
      `storage:${p.screen_id}:${iso.slice(0, 10)}`,
      iso,
    );
}

// Status of a screen for dashboards.
export function screenStatus(db, s, settings, t) {
  const last = s.last_seen_at ? Date.parse(s.last_seen_at) : null;
  const online = last != null && t - last < settings.offlineAfterMinutes * 60000;
  const issues = [];
  if (!s.player_id) issues.push('Not paired');
  else if (!online) issues.push('Offline');
  if (s.player_id && s.cache_ready === 0 && online) issues.push(s.cache_note || 'Cache not ready');
  if (s.storage_free_mb != null && s.storage_free_mb < settings.lowStorageMb)
    issues.push('Low storage');
  return { online, issues, lastSeenAt: s.last_seen_at };
}

export { isExpired, screenProfile };
