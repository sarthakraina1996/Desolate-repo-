// Media library processing: reads sizes, makes thumbnails and video posters, and turns each
// PDF page into its own image. Jobs survive restarts: anything still "processing" at start-up
// is picked up again.
import fs from 'node:fs';
import path from 'node:path';
import { imageSize, thumbnail, probeVideo, videoPoster, pdfPages, hasTool } from '../lib/media.js';
import { nowIso } from '../core.js';

const queue = [];
let busy = false;

export function enqueueMedia(ctx, mediaId) {
  queue.push(mediaId);
  if (!busy) drain(ctx);
}

export function resumeMediaJobs(ctx) {
  for (const m of ctx.db.all(
    "SELECT id FROM media WHERE status = 'processing' AND file IS NOT NULL",
  ))
    enqueueMedia(ctx, m.id);
}

async function drain(ctx) {
  busy = true;
  while (queue.length) {
    const id = queue.shift();
    try {
      await processMedia(ctx, id);
    } catch (e) {
      ctx.db.run(
        "UPDATE media SET status = 'failed', error = ? WHERE id = ?",
        String(e.message).slice(0, 300),
        id,
      );
    }
  }
  busy = false;
}

export const mediaPath = (ctx, file) => path.join(ctx.dataDir, 'media', file);
export const thumbPath = (ctx, id) => path.join(ctx.dataDir, 'thumbs', `${id}.webp`);

export async function processMedia(ctx, id) {
  const { db } = ctx;
  const m = db.get('SELECT * FROM media WHERE id = ?', id);
  if (!m || m.status !== 'processing') return;
  const file = mediaPath(ctx, m.file);
  fs.mkdirSync(path.join(ctx.dataDir, 'thumbs'), { recursive: true });
  if (m.kind === 'image') {
    const s = await imageSize(file);
    await thumbnail(file, thumbPath(ctx, id));
    db.update('media', id, { width: s.width, height: s.height, status: 'ready', error: null });
  } else if (m.kind === 'video') {
    if (!(await hasTool(process.env.FFMPEG_PATH || 'ffmpeg')))
      throw new Error('Video needs ffmpeg on the server (see README: media tools)');
    const info = await probeVideo(file);
    const poster = `${file}.poster.jpg`;
    await videoPoster(file, poster, Math.min(1, (info.durationMs || 0) / 2000));
    await thumbnail(poster, thumbPath(ctx, id));
    db.update('media', id, {
      width: info.width,
      height: info.height,
      duration_ms: info.durationMs,
      status: 'ready',
      error: null,
    });
  } else if (m.kind === 'pdf') {
    if (!(await hasTool(process.env.PDFTOPPM_PATH || 'pdftoppm', '-v')))
      throw new Error('PDF conversion needs poppler-utils (pdftoppm) on the server');
    const dir = path.join(ctx.dataDir, 'media', `pdf-${id}`);
    const pages = await pdfPages(file, dir);
    if (!pages.length) throw new Error('The PDF has no pages');
    let first = null;
    pages.forEach((p, i) => {
      const rel = path.relative(path.join(ctx.dataDir, 'media'), p);
      const childId = db.insert('media', {
        org_id: m.org_id,
        kind: 'image',
        name: `${m.name.replace(/\.pdf$/i, '')} · page ${i + 1}`,
        file: rel,
        mime: 'image/png',
        bytes: fs.statSync(p).size,
        parent_id: id,
        page: i + 1,
        status: 'processing',
        branch_id: m.branch_id,
        created_by_name: m.created_by_name,
        created_at: nowIso(db),
      });
      first = first || childId;
      queue.push(childId);
    });
    await thumbnail(pages[0], thumbPath(ctx, id));
    db.update('media', id, { status: 'ready', error: null, width: null, height: null });
  }
}
