// Prepares content for a specific screen: every loop item becomes one or more files sized for
// that screen's orientation, resolution and player tier. Results are cached as renditions by a
// content key, so the same menu on 40 identical screens renders once, and a player only
// downloads files whose key it does not already hold.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { json } from '../db.js';
import { renderDesign, renderMedia } from '../lib/render.js';
import { sha256File } from '../lib/media.js';
import { nowIso } from '../core.js';

const RENDER_VERSION = 3;
const inflight = new Map();

export const DEFAULT_CAPS = {
  video720: true,
  video1080: false,
  video4k: false,
  multiZone: false,
  touch: false,
  capture: false,
  remoteRestart: false,
  maxVideoStreams: 1,
};

// Player tier and capabilities for a screen (an unpaired screen is treated as Lite).
export function screenProfile(db, screen) {
  const p = db.get('SELECT tier, capabilities FROM players WHERE screen_id = ?', screen.id);
  return { tier: p?.tier || 'lite', caps: { ...DEFAULT_CAPS, ...json(p?.capabilities, {}) } };
}

// Media rows with absolute paths, as the renderer wants them.
export function mediaGetter(db, dataDir, orgId) {
  const cache = new Map();
  return (mediaId) => {
    if (cache.has(mediaId)) return cache.get(mediaId);
    const m = db.get(
      "SELECT * FROM media WHERE id = ? AND org_id = ? AND status = 'ready'",
      mediaId,
      orgId,
    );
    const out = m && {
      ...m,
      path: path.join(dataDir, 'media', m.file),
      posterPath: m.kind === 'video' ? path.join(dataDir, 'media', `${m.file}.poster.jpg`) : null,
      durationMs: m.duration_ms,
    };
    cache.set(mediaId, out || null);
    return out || null;
  };
}

export function venueGetter(db, orgId) {
  return (venueId) => {
    const v = db.get('SELECT entries FROM venue_feeds WHERE id = ? AND org_id = ?', venueId, orgId);
    return v ? json(v.entries, []) : null;
  };
}

export function feedGetter(db, orgId) {
  return (feedId, sku) => {
    if (!feedId || !sku) return null;
    return (
      db.get(
        'SELECT fi.* FROM feed_items fi JOIN data_feeds f ON f.id = fi.feed_id WHERE fi.feed_id = ? AND fi.sku = ? AND f.org_id = ?',
        feedId,
        sku,
        orgId,
      ) || null
    );
  };
}

// Everything a design's look depends on beyond its document: media versions and feed values.
function designInputs(doc, getMedia, getFeed, getVenue) {
  const mediaIds = new Set();
  const feedVals = [];
  const venues = [];
  if (doc.theme?.logoMediaId) mediaIds.add(doc.theme.logoMediaId);
  for (const z of doc.zones || []) {
    if (z.mediaId) mediaIds.add(z.mediaId);
    if (z.venueFeedId) venues.push([z.venueFeedId, getVenue(z.venueFeedId)]);
    for (const it of z.items || []) {
      if (it.mediaId) mediaIds.add(it.mediaId);
      if (z.feedId && it.sku) {
        const f = getFeed(z.feedId, it.sku);
        if (f) feedVals.push([z.feedId, it.sku, f.price_paise, f.in_stock]);
      }
    }
  }
  const media = [...mediaIds].map((id) => {
    const m = getMedia(id);
    return m ? [id, m.version, m.focal_x, m.focal_y] : [id, 'missing'];
  });
  return { media, feedVals, venues };
}

// Content key for an item on a screen profile.
export function itemKey(item, screen, profile, getMedia, getFeed, getVenue) {
  const basis = {
    v: RENDER_VERSION,
    W: screen.width,
    H: screen.height,
    tier: profile.tier,
    caps: [profile.caps.video720, profile.caps.maxVideoStreams],
  };
  if (item.type === 'design')
    Object.assign(basis, {
      doc: item.doc,
      inputs: designInputs(item.doc, getMedia, getFeed, getVenue),
    });
  else {
    const m = getMedia(item.mediaId);
    Object.assign(basis, {
      media: item.mediaId,
      ver: m?.version,
      bg: item.background,
      fit: item.fit || 'fill',
      focal: item.focal || (m && [m.focal_x, m.focal_y]),
    });
  }
  return crypto.createHash('sha256').update(JSON.stringify(basis)).digest('hex').slice(0, 32);
}

// Renders (or reuses) the files for one loop item on one screen.
// Returns { key, assets: [{ id, type, bytes, sha256, durationMs }], warnings }.
export async function prepareItem(
  ctx,
  orgId,
  item,
  screen,
  profile = screenProfile(ctx.db, screen),
) {
  const { db, dataDir } = ctx;
  const getMedia = mediaGetter(db, dataDir, orgId);
  const getFeed = feedGetter(db, orgId);
  const getVenue = venueGetter(db, orgId);
  const key = itemKey(item, screen, profile, getMedia, getFeed, getVenue);
  const existing = db.all('SELECT * FROM renditions WHERE source = ? ORDER BY id', key);
  if (existing.length) return fromRows(key, existing, item);
  if (!inflight.has(key)) {
    const job = (async () => {
      const outBase = path.join(dataDir, 'renditions', key.slice(0, 2), key);
      let result;
      if (item.type === 'design') {
        result = await renderDesign({
          doc: item.doc,
          W: screen.width,
          H: screen.height,
          tier: profile.tier,
          caps: profile.caps,
          getMedia,
          getFeedItem: getFeed,
          getVenue,
          outBase,
          defaultDurationMs: item.durationMs,
        });
      } else {
        const m = getMedia(item.mediaId);
        if (!m)
          return {
            warnings: [
              { level: 'error', text: 'This photo or video is missing or still processing.' },
            ],
            frames: [],
          };
        result = await renderMedia({
          m,
          W: screen.width,
          H: screen.height,
          tier: profile.tier,
          fit: item.fit,
          focal: item.focal,
          outBase,
          background: item.background || '#000000',
        });
      }
      let i = 0;
      for (const f of result.frames) {
        const bytes = fs.statSync(f.file).size;
        db.run(
          `INSERT OR IGNORE INTO renditions (key, org_id, source, file, mime, bytes, sha256, width, height, duration_ms, warnings, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
          `${key}-${i}`,
          orgId,
          key,
          path.relative(dataDir, f.file),
          f.kind === 'video' ? 'video/mp4' : 'image/jpeg',
          bytes,
          await sha256File(f.file),
          result.size.w,
          result.size.h,
          f.durationMs,
          i === 0 ? JSON.stringify(result.warnings) : '[]',
          nowIso(db),
        );
        i++;
      }
      return null;
    })().finally(() => inflight.delete(key));
    inflight.set(key, job);
  }
  const early = await inflight.get(key);
  if (early) return { key, assets: [], warnings: early.warnings };
  return fromRows(key, db.all('SELECT * FROM renditions WHERE source = ? ORDER BY id', key), item);
}

function fromRows(key, rows, item) {
  const warnings = json(rows[0]?.warnings, []);
  const assets = rows.map((r) => ({
    id: r.key,
    type: r.mime.startsWith('video') ? 'video' : 'image',
    bytes: r.bytes,
    sha256: r.sha256,
    width: r.width,
    height: r.height,
    // Videos run their length; images take the frame's own duration or the item's.
    durationMs: r.mime.startsWith('video')
      ? r.duration_ms || item.durationMs || 10000
      : r.duration_ms || item.durationMs || 10000,
  }));
  return { key, assets, warnings };
}

// Prepares all items of a loop for a screen; returns the assets in play order.
export async function prepareItems(ctx, orgId, items, screen) {
  const profile = screenProfile(ctx.db, screen);
  const out = { assets: [], warnings: [] };
  for (const item of items) {
    const r = await prepareItem(ctx, orgId, item, screen, profile);
    out.assets.push(
      ...r.assets.map((a) => ({ ...a, creative: item.creative || item.label || null })),
    );
    for (const w of r.warnings)
      if (!out.warnings.some((x) => x.text === w.text)) out.warnings.push(w);
  }
  return { ...out, profile };
}
