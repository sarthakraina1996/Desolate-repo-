// Demo-only "virtual players" keep the seeded online screens alive when no hardware or browser
// player is connected. They follow the same steps as a real player (fetch the manifest, hold
// every file, report delivery and playback) and are labelled "virtual" everywhere they appear.
// A real player paired to the same screen replaces its virtual player.
import { json } from '../db.js';
import { now, nowIso, isSandbox } from '../core.js';
import { buildManifest, applyReport } from './signage.js';
import { resolve } from '../../shared/schedule.js';

export async function runVirtualPlayers(ctx) {
  if (!isSandbox() || process.env.LOOPCUE_VIRTUAL_PLAYERS === 'false') return;
  const { db } = ctx;
  for (const p of db.all(
    "SELECT * FROM players WHERE player_kind = 'virtual' AND screen_id IS NOT NULL",
  )) {
    const screen = db.get('SELECT * FROM screens WHERE id = ?', p.screen_id);
    const m = await buildManifest(ctx, screen);
    const t = now(db);
    const r = resolve(m.entries, t, screen.timezone, m.fallback);
    const playing = r.entry?.cueId || 0;
    const item = r.entry?.items?.[0];
    const cues = m.entries.map((e) => ({
      cueId: e.cueId,
      state: e.cueId === playing ? 'playing' : 'saved',
      bytesDone: 0,
      bytesTotal: 0,
    }));
    const minute = new Date(Math.floor(t / 60000) * 60000).toISOString();
    applyReport(ctx, p, screen, {
      storageFreeMb: p.storage_free_mb,
      appStorageMb: Math.round(m.totalBytes / 1048576) + 40,
      activeVersion: m.version,
      cacheReady: true,
      cachedAssets: m.assets.map((a) => a.id),
      cues,
      lastPlayback: item
        ? {
            cueId: playing,
            creative: item.creative || r.entry.title,
            at: nowIso(db),
            layer: r.layer,
          }
        : json(p.last_playback, null),
      playback: item
        ? [
            {
              key: `v:${playing}:${minute}`,
              cueId: playing || null,
              creative: item.creative || r.entry.title,
              startedAt: minute,
              durationMs: item.durationMs,
            },
          ]
        : [],
    });
  }
}
