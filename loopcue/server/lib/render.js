// Server-side renderer: turns a design (split-screen layout) into what a particular player can
// play. Lite players get one precomposed image per frame, or one compatible video when a zone
// holds a video. Text, prices, QR codes and schedules are drawn as SVG and rasterised by sharp.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import QRCode from 'qrcode';
import {
  geometry,
  placeImage,
  cropCutsProtected,
  wrap,
  measure,
  tr,
} from '../../shared/layouts.js';
import { formatMoney } from '../../shared/money.js';
import { composeVideo, transcodeVideo } from './media.js';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const fontStack = (f) => `${f || 'Inter'}, FreeSans, 'DejaVu Sans', sans-serif`;

// Output size a tier can show. Lite: up to 1080p images and 720p video.
export function outputSize(W, H, tier, kind) {
  const maxLong =
    kind === 'video'
      ? tier === 'pro'
        ? 3840
        : tier === 'standard'
          ? 1920
          : 1280
      : tier === 'pro'
        ? 3840
        : 1920;
  const s = Math.min(1, maxLong / Math.max(W, H));
  // Even numbers keep H.264 encoders happy.
  const even = (n) => Math.max(2, Math.round((n * s) / 2) * 2);
  return { w: even(W), h: even(H), scaled: s < 1 };
}

// Lines of text in a box, shrinking from `size` to `min` until it fits. Reports overflow.
function fitText(text, size, min, maxWidth, maxLines) {
  let s = size;
  let lines = wrap(text, s, maxWidth);
  while (s > min && (lines.length > maxLines || lines.some((l) => measure(l, s) > maxWidth))) {
    s = Math.max(min, Math.floor(s * 0.92));
    lines = wrap(text, s, maxWidth);
  }
  const overflow = lines.length > maxLines || lines.some((l) => measure(l, s) > maxWidth * 1.02);
  return { size: s, lines: lines.slice(0, maxLines), overflow };
}

function textLines(lines, x, y, size, { fill, weight = 400, anchor = 'start', font, lh = 1.2 }) {
  return lines
    .map(
      (l, i) =>
        `<text x="${x}" y="${Math.round(y + size * 0.9 + i * size * lh)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" font-family="${esc(fontStack(font))}">${esc(l)}</text>`,
    )
    .join('');
}

// ---------- zone painters (return SVG and push warnings) ----------

function paintText(z, r, doc, warn) {
  const t = doc.theme || {};
  const inverse = Boolean(z.inverse);
  const bg = inverse ? t.fg : t.panel;
  const fg = inverse ? '#FFFFFF' : t.fg;
  const pad = Math.round(Math.min(r.w, r.h) * 0.08);
  const innerW = r.w - pad * 2;
  const center = z.align === 'center';
  const ax = center ? r.x + r.w / 2 : r.x + pad;
  const anchor = center ? 'middle' : 'start';
  const base = Math.min(r.h, r.w * 1.1);
  let svg = `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${Math.round(pad / 2)}" fill="${bg}"/>`;
  let y = r.y + pad;
  const blocks = [];
  const kicker = tr(z, 'kicker', doc.lang);
  if (kicker)
    blocks.push({
      kind: 'kicker',
      ...fitText(kicker.toUpperCase(), Math.round(base * 0.06), 12, innerW, 1),
    });
  const title = tr(z, 'title', doc.lang);
  if (title)
    blocks.push({
      kind: 'title',
      ...fitText(title, Math.round(base * 0.14), Math.round(base * 0.05), innerW, 3),
    });
  if (z.price_paise != null)
    blocks.push({
      kind: 'price',
      size: Math.round(base * 0.2),
      lines: [formatMoney(z.price_paise, 'INR', { decimals: 0 })],
      overflow:
        measure(formatMoney(z.price_paise, 'INR', { decimals: 0 }), Math.round(base * 0.2)) >
        innerW,
    });
  const body = tr(z, 'body', doc.lang);
  if (body)
    blocks.push({
      kind: 'body',
      ...fitText(body, Math.round(base * 0.055), Math.max(12, Math.round(base * 0.03)), innerW, 6),
    });
  // Total height, then centre vertically.
  const heights = blocks.map((b) => b.lines.length * b.size * 1.2 + b.size * 0.35);
  const total = heights.reduce((a, b) => a + b, 0);
  if (total > r.h - pad * 2)
    warn(
      'error',
      `Text overflows the ${zoneName(z)} zone. Shorten it or pick a larger zone.`,
      z.id,
    );
  y = r.y + Math.max(pad, (r.h - total) / 2);
  blocks.forEach((b, i) => {
    if (b.overflow)
      warn('warning', `Text is too long for the ${zoneName(z)} zone and was cut off.`, z.id);
    const style = {
      kicker: { fill: t.accent, weight: 700 },
      title: { fill: fg, weight: 800 },
      price: { fill: t.accent, weight: 800 },
      body: { fill: inverse ? 'rgba(255,255,255,0.85)' : fg, weight: 400 },
    }[b.kind];
    svg += textLines(b.lines, ax, y, b.size, { ...style, anchor, font: t.font });
    y += heights[i];
  });
  return svg;
}

function paintPrices(z, r, doc, warn, feed) {
  const t = doc.theme || {};
  const pad = Math.round(Math.min(r.w, r.h) * 0.07);
  const items = (z.items || []).map((it) => {
    const f = feed(z.feedId, it.sku);
    return f
      ? {
          ...it,
          price_paise: f.price_paise ?? it.price_paise,
          sold_out: f.in_stock === 0 ? true : it.sold_out,
        }
      : it;
  });
  let svg = `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${Math.round(pad / 2)}" fill="${t.panel}"/>`;
  const heading = tr(z, 'heading', doc.lang);
  let y = r.y + pad;
  const hs = Math.round(Math.min(r.h * 0.09, r.w * 0.11));
  if (heading) {
    svg += textLines([heading], r.x + pad, y, hs, { fill: t.accent, weight: 800, font: t.font });
    y += hs * 1.6;
  }
  const n = Math.max(1, items.length);
  const rowH = (r.y + r.h - pad - y) / n;
  const size = Math.round(Math.min(rowH * 0.42, r.w * 0.075));
  if (size < 14)
    warn(
      'error',
      `Too many prices for the ${zoneName(z)} zone on this screen. Split the list or use a larger zone.`,
      z.id,
    );
  for (const it of items) {
    const name = tr(it, 'name', doc.lang);
    const price = formatMoney(it.price_paise, 'INR', { decimals: 0 });
    const priceW = measure(price, size);
    const nameMax = r.w - pad * 2 - priceW - size;
    const fitted = fitText(name, size, Math.max(10, Math.round(size * 0.7)), nameMax, 1);
    if (fitted.overflow)
      warn('warning', `"${name}" is too long for the price list on this screen.`, z.id);
    const cy = y + rowH / 2 - fitted.size * 0.55;
    const color = it.sold_out ? '#9AA3B5' : t.fg;
    svg += textLines(fitted.lines, r.x + pad, cy, fitted.size, {
      fill: color,
      weight: 600,
      font: t.font,
    });
    if (it.sold_out) {
      const lw = measure(fitted.lines[0], fitted.size);
      svg += `<line x1="${r.x + pad}" y1="${Math.round(cy + fitted.size * 0.55)}" x2="${Math.round(r.x + pad + lw)}" y2="${Math.round(cy + fitted.size * 0.55)}" stroke="#9AA3B5" stroke-width="${Math.max(2, Math.round(size / 12))}"/>`;
      const label = doc.lang === 'hi' ? 'खत्म' : 'Sold out';
      const bw = measure(label, size * 0.6) + size;
      svg += `<rect x="${Math.round(r.x + r.w - pad - bw)}" y="${Math.round(cy)}" width="${Math.round(bw)}" height="${Math.round(size * 1.05)}" rx="${Math.round(size / 2)}" fill="${t.accent}"/>`;
      svg += textLines(
        [label],
        Math.round(r.x + r.w - pad - bw / 2),
        cy + size * 0.12,
        Math.round(size * 0.6),
        { fill: '#FFFFFF', weight: 700, anchor: 'middle', font: t.font },
      );
    } else {
      svg += textLines([price], r.x + r.w - pad, cy, size, {
        fill: t.accent,
        weight: 800,
        anchor: 'end',
        font: t.font,
      });
    }
    y += rowH;
  }
  return svg;
}

function paintSchedule(z, r, doc, warn) {
  const t = doc.theme || {};
  const pad = Math.round(Math.min(r.w, r.h) * 0.06);
  let svg = `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${Math.round(pad / 2)}" fill="${t.panel}"/>`;
  let y = r.y + pad;
  const heading = tr(z, 'heading', doc.lang);
  if (heading) {
    const hs = Math.round(Math.min(r.h * 0.08, r.w * 0.06));
    svg += textLines([heading], r.x + pad, y, hs, { fill: t.accent, weight: 800, font: t.font });
    y += hs * 1.7;
  }
  const rows = z.rows || [];
  const rowH = (r.y + r.h - pad - y) / Math.max(1, rows.length);
  const size = Math.round(Math.min(rowH * 0.3, r.w * 0.045));
  if (rows.length && size < 14)
    warn('error', `Too many rows for the ${zoneName(z)} zone on this screen.`, z.id);
  for (const row of rows) {
    const pillW = Math.max(measure(row.time || '', size) + size, size * 3.2);
    svg += `<rect x="${r.x + pad}" y="${Math.round(y + rowH * 0.18)}" width="${Math.round(pillW)}" height="${Math.round(size * 1.6)}" rx="${Math.round(size * 0.8)}" fill="${t.accent}"/>`;
    svg += textLines(
      [row.time || ''],
      Math.round(r.x + pad + pillW / 2),
      y + rowH * 0.18 + size * 0.25,
      size,
      { fill: '#FFFFFF', weight: 700, anchor: 'middle', font: t.font },
    );
    const tx = r.x + pad + pillW + size;
    const arrowW = row.direction ? size * 2.4 : 0;
    const maxW = r.x + r.w - pad - tx - arrowW;
    const title = fitText(tr(row, 'title', doc.lang), Math.round(size * 1.1), 12, maxW, 1);
    if (title.overflow) warn('warning', `"${row.title}" is too long for this screen.`, z.id);
    svg += textLines(title.lines, tx, y + rowH * 0.12, title.size, {
      fill: t.fg,
      weight: 700,
      font: t.font,
    });
    svg += textLines(
      wrap(tr(row, 'place', doc.lang), Math.round(size * 0.85), maxW).slice(0, 1),
      tx,
      y + rowH * 0.12 + title.size * 1.3,
      Math.round(size * 0.85),
      { fill: '#5B6785', font: t.font },
    );
    if (row.direction)
      svg += textLines([row.direction], r.x + r.w - pad, y + rowH * 0.1, Math.round(size * 2), {
        fill: t.accent,
        weight: 700,
        anchor: 'end',
        font: 'DejaVu Sans',
      });
    y += rowH;
  }
  return svg;
}

const zoneName = (z) => ({ a: 'main', b: 'second', c: 'third' })[z.id] || z.id;

// Placeholder pattern for a media zone with nothing chosen yet.
function paintEmpty(r, t) {
  return `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${t.panel}"/><text x="${r.x + r.w / 2}" y="${r.y + r.h / 2}" font-size="${Math.round(Math.min(r.w, r.h) * 0.06)}" fill="#9AA3B5" text-anchor="middle" font-family="Inter">Add a photo or video</text>`;
}

// ---------- main entry ----------

// Renders a design for a screen. Returns { frames, warnings } where each frame is
// { kind: 'image'|'video', file, durationMs } written under outBase.
export async function renderDesign({
  doc,
  W,
  H,
  tier = 'lite',
  caps = {},
  getMedia,
  getFeedItem = () => null,
  getVenue = () => null,
  outBase,
  defaultDurationMs = 10000,
}) {
  const warnings = [];
  const seen = new Set();
  const warn = (level, text, zone) => {
    if (seen.has(text)) return;
    seen.add(text);
    warnings.push({ level, text, zone: zone || null });
  };
  const t = doc.theme || {};
  const g = geometry(doc, W, H);
  if (Math.max(W, H) > 1920 && tier === 'lite')
    warn('warning', `This screen is ${W}×${H}; Lite players get a 1080p version scaled to fit.`);

  // Media zones: images are composited, videos counted, playlists expanded into frames.
  const zones = (doc.zones || []).filter((z) => g.rects[z.id]);
  const videoZones = [];
  const playlistZone = zones.find((z) => z.type === 'playlist' && (z.items || []).length);
  for (const z of zones) {
    if (z.type !== 'media' || !z.mediaId) continue;
    const m = getMedia(z.mediaId);
    if (m?.kind === 'video') videoZones.push({ z, m });
  }
  const maxVideos = caps.maxVideoStreams || (tier === 'lite' ? 1 : 2);
  if (videoZones.length > maxVideos)
    warn(
      'error',
      `This layout has ${videoZones.length} videos but the player can play ${maxVideos}. Extra videos show their first frame.`,
    );
  if (videoZones.length && tier === 'lite' && caps.video720 === false)
    warn('error', 'This player has not passed the 720p video test. Videos show their first frame.');
  const playableVideo =
    videoZones.length && !(tier === 'lite' && caps.video720 === false) ? videoZones[0] : null;

  // Static SVG layer (everything except photos).
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="${t.bg}"/>`;
  if (g.header) {
    const hr = g.header;
    const logoW = t.logoMediaId ? Math.round(hr.h * 1.8) : 0;
    const title = tr(doc.header, 'title', doc.lang) || t.brandName || '';
    const f = fitText(title, Math.round(hr.h * 0.5), 12, hr.w - logoW - hr.h * 0.4, 1);
    svg += textLines(
      f.lines,
      hr.x + logoW + (logoW ? hr.h * 0.3 : 0),
      hr.y + (hr.h - f.size * 1.1) / 2,
      f.size,
      { fill: t.fg, weight: 800, font: t.font },
    );
    svg += `<rect x="${hr.x}" y="${hr.y + hr.h - 3}" width="${Math.round(hr.w * 0.12)}" height="4" rx="2" fill="${t.accent}"/>`;
  }
  for (const z of zones) {
    const r = g.rects[z.id];
    if (z.type === 'text') svg += paintText(z, r, doc, warn);
    else if (z.type === 'prices') svg += paintPrices(z, r, doc, warn, getFeedItem);
    else if (z.type === 'schedule')
      svg += paintSchedule(
        z.venueFeedId && getVenue(z.venueFeedId) ? { ...z, rows: getVenue(z.venueFeedId) } : z,
        r,
        doc,
        warn,
      );
    else if (z.type === 'qr') {
      svg += `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${Math.round(Math.min(r.w, r.h) * 0.04)}" fill="${t.panel}"/>`;
      if (z.caption) {
        const cs = Math.round(Math.min(r.w, r.h) * 0.07);
        svg += textLines(
          wrap(z.caption, cs, r.w * 0.9).slice(0, 2),
          r.x + r.w / 2,
          r.y + r.h - cs * 2.4,
          cs,
          { fill: t.fg, weight: 600, anchor: 'middle', font: t.font },
        );
      }
    } else if (
      (z.type === 'media' && !z.mediaId) ||
      (z.type === 'playlist' && !(z.items || []).length)
    )
      svg += paintEmpty(r, t);
  }
  if (g.ticker) {
    const tk = g.ticker;
    const text = tr(doc.ticker, 'text', doc.lang);
    let size = Math.round(tk.h * 0.42);
    // Shrink a long ticker to fit before giving up and warning.
    while (size > tk.h * 0.3 && measure(text, size) > tk.w * 0.94) size = Math.floor(size * 0.94);
    const lines = [text];
    if (measure(text, size) > tk.w * 0.94) {
      warn(
        tier === 'lite' ? 'warning' : 'info',
        tier === 'lite'
          ? 'The ticker is longer than the screen. Lite players show it as a static strip, so the end is cut off.'
          : 'The ticker is longer than the screen and will scroll.',
      );
    }
    svg += `<rect x="${tk.x}" y="${tk.y}" width="${tk.w}" height="${tk.h}" fill="${doc.ticker.bg || t.accent}"/>`;
    svg += textLines(lines, tk.x + tk.h * 0.5, tk.y + (tk.h - size * 1.05) / 2, size, {
      fill: doc.ticker.fg || '#FFFFFF',
      weight: 700,
      font: t.font,
    });
  }
  svg += '</svg>';

  // Raster composites: logo, photos, QR codes.
  const composites = [];
  const imageLayer = async (m, r, z) => {
    if (!m || !fs.existsSync(m.path)) return;
    let src = m.path;
    let iw = m.width;
    let ih = m.height;
    if (m.kind === 'video') {
      src = m.posterPath;
      if (!src || !fs.existsSync(src)) return;
    }
    const focal = z.focal || { x: m.focal_x ?? 0.5, y: m.focal_y ?? 0.5 };
    const p = placeImage(iw, ih, r.w, r.h, z.fit || 'fill', focal);
    if ((z.fit || 'fill') === 'fill' && cropCutsProtected(p.crop, iw, ih, z.protect))
      warn(
        'warning',
        `The crop in the ${zoneName(z)} zone cuts into the protected area of the photo. Move the focal point or use "Fit".`,
        z.id,
      );
    const buf = await sharp(src)
      .rotate()
      .extract({
        left: p.crop.x,
        top: p.crop.y,
        width: Math.min(p.crop.w, iw - p.crop.x),
        height: Math.min(p.crop.h, ih - p.crop.y),
      })
      .resize(Math.max(1, p.dest.w), Math.max(1, p.dest.h), { fit: 'fill' })
      .toBuffer();
    composites.push({ input: buf, left: r.x + p.dest.x, top: r.y + p.dest.y });
  };
  if (g.header && t.logoMediaId) {
    const m = getMedia(t.logoMediaId);
    if (m && fs.existsSync(m.path)) {
      const box = {
        x: g.header.x,
        y: g.header.y + Math.round(g.header.h * 0.1),
        w: Math.round(g.header.h * 1.8),
        h: Math.round(g.header.h * 0.8),
      };
      const buf = await sharp(m.path)
        .resize(box.w, box.h, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
      composites.push({ input: buf, left: box.x, top: box.y });
    }
  }
  for (const z of zones) {
    const r = g.rects[z.id];
    if (z.type === 'media' && z.mediaId) {
      const m = getMedia(z.mediaId);
      if (!m)
        warn('error', `A photo in the ${zoneName(z)} zone is missing from the library.`, z.id);
      // The playable video zone is left empty here; the video goes in at the next step.
      if (m && !(playableVideo && playableVideo.z === z)) await imageLayer(m, r, z);
    }
    if (z.type === 'qr' && z.url) {
      const size = Math.round(Math.min(r.w * 0.8, r.h * (z.caption ? 0.62 : 0.84)));
      const buf = await QRCode.toBuffer(z.url, {
        width: size,
        margin: 1,
        color: { dark: '#0B1430', light: '#FFFFFF' },
      });
      composites.push({
        input: buf,
        left: Math.round(r.x + (r.w - size) / 2),
        top: Math.round(r.y + (z.caption ? r.h * 0.08 : (r.h - size) / 2)),
      });
    }
  }

  // Frames: one per playlist item, or a single frame.
  const frames = [];
  const out = outputSize(W, H, tier, playableVideo ? 'video' : 'image');
  const base = sharp(Buffer.from(svg)).composite(composites);
  const baseBuf = await base.png().toBuffer();
  fs.mkdirSync(path.dirname(outBase), { recursive: true });

  if (playableVideo) {
    const { z, m } = playableVideo;
    const r = g.rects[z.id];
    const bgFile = `${outBase}-bg.png`;
    await sharp(baseBuf).toFile(bgFile);
    const file = `${outBase}.mp4`;
    const s = out.w / W;
    const zoneScaled = {
      x: Math.round(r.x * s),
      y: Math.round(r.y * s),
      w: Math.round((r.w * s) / 2) * 2,
      h: Math.round((r.h * s) / 2) * 2,
    };
    const fullScreen = zones.length === 1 && !g.ticker && !g.header && doc.safeMargin === 0;
    if (fullScreen)
      await transcodeVideo(m.path, file, {
        w: out.w,
        h: out.h,
        focal: z.focal,
        audio: doc.audio !== 'mute',
      });
    else
      await composeVideo({
        background: bgFile,
        video: m.path,
        zone: zoneScaled,
        output: file,
        W: out.w,
        H: out.h,
        focal: z.focal,
        audio: doc.audio === z.id || doc.audio === 'zone',
      });
    fs.rmSync(bgFile, { force: true });
    frames.push({ kind: 'video', file, durationMs: m.durationMs || defaultDurationMs });
    return { frames, warnings, size: out };
  }

  const items = playlistZone ? playlistZone.items : [null];
  for (let i = 0; i < items.length; i++) {
    let img = sharp(baseBuf);
    if (items[i]) {
      const m = getMedia(items[i].mediaId);
      const r = g.rects[playlistZone.id];
      const before = composites.length;
      await imageLayer(m, r, {
        ...playlistZone,
        fit: items[i].fit || 'fill',
        focal: items[i].focal,
      });
      const layer = composites.splice(before);
      img = sharp(baseBuf).composite(layer);
    }
    const file = `${outBase}${items.length > 1 ? `-${i + 1}` : ''}.jpg`;
    await sharp(await img.png().toBuffer())
      .resize(out.w, out.h)
      .jpeg({ quality: 86, mozjpeg: true })
      .toFile(file);
    frames.push({ kind: 'image', file, durationMs: items[i]?.durationMs || null });
  }
  return { frames, warnings, size: out };
}

// Prepares a single photo or video (not a design) for a screen.
export async function renderMedia({
  m,
  W,
  H,
  tier,
  fit = 'fill',
  focal,
  outBase,
  audio = true,
  background = '#000000',
}) {
  const kind = m.kind === 'video' ? 'video' : 'image';
  const out = outputSize(W, H, tier, kind);
  const f = focal || { x: m.focal_x ?? 0.5, y: m.focal_y ?? 0.5 };
  fs.mkdirSync(path.dirname(outBase), { recursive: true });
  if (kind === 'video') {
    const file = `${outBase}.mp4`;
    await transcodeVideo(m.path, file, { w: out.w, h: out.h, focal: f, audio });
    return { frames: [{ kind: 'video', file, durationMs: m.durationMs }], warnings: [], size: out };
  }
  const p = placeImage(m.width, m.height, out.w, out.h, fit, f);
  const file = `${outBase}.jpg`;
  const crop = await sharp(m.path)
    .rotate()
    .extract({
      left: p.crop.x,
      top: p.crop.y,
      width: Math.min(p.crop.w, m.width - p.crop.x),
      height: Math.min(p.crop.h, m.height - p.crop.y),
    })
    .resize(p.dest.w, p.dest.h, { fit: 'fill' })
    .toBuffer();
  await sharp({ create: { width: out.w, height: out.h, channels: 3, background } })
    .composite([{ input: crop, left: p.dest.x, top: p.dest.y }])
    .jpeg({ quality: 86, mozjpeg: true })
    .toFile(file);
  return { frames: [{ kind: 'image', file, durationMs: null }], warnings: [], size: out };
}
