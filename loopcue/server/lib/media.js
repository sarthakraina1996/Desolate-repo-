// Cloud media processing: probe and convert video (ffmpeg), split PDFs into page images
// (poppler's pdftoppm), and read image sizes (sharp). Heavy work stays on the server so
// low-memory players only ever receive files they can play directly.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';

const run = promisify(execFile);
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const FFPROBE = process.env.FFPROBE_PATH || 'ffprobe';
const PDFTOPPM = process.env.PDFTOPPM_PATH || 'pdftoppm';

export const sha256File = (file) =>
  new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file)
      .on('data', (d) => h.update(d))
      .on('end', () => resolve(h.digest('hex')))
      .on('error', reject);
  });

// Whether a command-line tool is installed (checked once per process).
const toolCache = new Map();
export async function hasTool(cmd, arg = '-version') {
  if (!toolCache.has(cmd))
    toolCache.set(
      cmd,
      run(cmd, [arg]).then(
        () => true,
        (e) => e.code !== 'ENOENT',
      ),
    );
  return toolCache.get(cmd);
}
export const tools = async () => ({
  ffmpeg: await hasTool(FFMPEG),
  pdftoppm: await hasTool(PDFTOPPM, '-v'),
});

// Width, height, duration and audio presence of a video.
export async function probeVideo(file) {
  const { stdout } = await run(FFPROBE, [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_type,width,height:format=duration',
    '-of',
    'json',
    file,
  ]);
  const j = JSON.parse(stdout);
  const v = (j.streams || []).find((s) => s.codec_type === 'video') || {};
  return {
    width: v.width || null,
    height: v.height || null,
    durationMs: Math.round(Number(j.format?.duration || 0) * 1000),
    hasAudio: (j.streams || []).some((s) => s.codec_type === 'audio'),
  };
}

// Converts a video to one H.264 file a target player can decode, cropping to (w x h) around
// a focal point. Baseline-compatible settings and faststart for progressive playback.
export async function transcodeVideo(
  input,
  output,
  { w, h, focal = { x: 0.5, y: 0.5 }, audio = true, maxSeconds = 600 },
) {
  const fx = focal.x ?? 0.5;
  const fy = focal.y ?? 0.5;
  const vf = [
    `scale=w=${w}:h=${h}:force_original_aspect_ratio=increase`,
    `crop=${w}:${h}:(in_w-${w})*${fx}:(in_h-${h})*${fy}`,
    'setsar=1',
    'fps=30',
    'format=yuv420p',
  ].join(',');
  const args = [
    '-y',
    '-i',
    input,
    '-t',
    String(maxSeconds),
    '-vf',
    vf,
    '-c:v',
    'libx264',
    '-profile:v',
    'main',
    '-level',
    '4.0',
    '-preset',
    'veryfast',
    '-crf',
    '24',
    '-movflags',
    '+faststart',
  ];
  if (audio) args.push('-c:a', 'aac', '-b:a', '128k', '-ac', '2');
  else args.push('-an');
  args.push(output);
  await run(FFMPEG, args, { maxBuffer: 1 << 24 });
}

// Places a video inside one zone of a precomposed background, giving Lite players a single
// compatible video for a whole split-screen layout.
export async function composeVideo({ background, video, zone, output, W, H, focal, audio }) {
  const fx = focal?.x ?? 0.5;
  const fy = focal?.y ?? 0.5;
  const filter = [
    `[1:v]scale=w=${zone.w}:h=${zone.h}:force_original_aspect_ratio=increase,crop=${zone.w}:${zone.h}:(in_w-${zone.w})*${fx}:(in_h-${zone.h})*${fy},setsar=1[v]`,
    `[0:v]scale=${W}:${H},setsar=1[bg]`,
    `[bg][v]overlay=${zone.x}:${zone.y}:shortest=1,fps=30,format=yuv420p[out]`,
  ].join(';');
  const args = [
    '-y',
    '-loop',
    '1',
    '-i',
    background,
    '-i',
    video,
    '-filter_complex',
    filter,
    '-map',
    '[out]',
  ];
  if (audio) args.push('-map', '1:a?', '-c:a', 'aac', '-b:a', '128k');
  else args.push('-an');
  args.push(
    '-c:v',
    'libx264',
    '-profile:v',
    'main',
    '-preset',
    'veryfast',
    '-crf',
    '24',
    '-movflags',
    '+faststart',
    output,
  );
  await run(FFMPEG, args, { maxBuffer: 1 << 24 });
}

// A still frame from a video, used as its thumbnail and as the poster when a layout asks
// more of a player than it can do.
export async function videoPoster(input, output, atSeconds = 1) {
  await run(FFMPEG, [
    '-y',
    '-ss',
    String(atSeconds),
    '-i',
    input,
    '-frames:v',
    '1',
    '-q:v',
    '3',
    output,
  ]);
  if (!fs.existsSync(output))
    await run(FFMPEG, ['-y', '-i', input, '-frames:v', '1', '-q:v', '3', output]);
}

// Renders each PDF page to a PNG. Returns the page files in order.
export async function pdfPages(input, outDir, { dpi = 110, maxPages = 50 } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const prefix = path.join(outDir, 'page');
  await run(PDFTOPPM, ['-r', String(dpi), '-png', '-l', String(maxPages), input, prefix], {
    maxBuffer: 1 << 24,
  });
  return fs
    .readdirSync(outDir)
    .filter((f) => f.startsWith('page') && f.endsWith('.png'))
    .sort((a, b) => Number(a.match(/(\d+)/)[1]) - Number(b.match(/(\d+)/)[1]))
    .map((f) => path.join(outDir, f));
}

export async function imageSize(file) {
  const m = await sharp(file).metadata();
  // EXIF orientations 5-8 swap width and height once rotated upright.
  const swap = m.orientation >= 5;
  return { width: swap ? m.height : m.width, height: swap ? m.width : m.height };
}

// Thumbnail for the media library (small WebP).
export async function thumbnail(input, output) {
  await sharp(input)
    .rotate()
    .resize(480, 480, { fit: 'inside' })
    .webp({ quality: 78 })
    .toFile(output);
}
