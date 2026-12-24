// Exports: the portable .brightboard package, and SVG/PNG of a whiteboard page. Everything is
// built in the browser from local data; nothing is uploaded.
import { writePackage } from '@shared/package.js';
import { layerOf } from '@shared/board-model.js';
import { onPaper } from '@shared/paper.js';
import { isBlock, blockSvg } from '@shared/cards.js';
import { richSvg, familyOf } from '@shared/rich.js';
import { getMedia } from '../lib/idb.js';
import { saveBlob } from '../lib/download.js';
import { boardFonts } from '../lib/svg-fonts.js';
import { strokePath, shapeSvg, unionBounds, paperArt } from './ink.js';
import { ensureMaths, mathsEngine, mathsSvg } from '../maths/render.js';

export const download = (blob, name) => saveBlob(name, blob);

export const safeName = (s) => (String(s || 'Board').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Board');

function mediaHashes(board) {
  const set = new Set();
  for (const p of board.panes) {
    if (p.source?.hash) set.add(p.source.hash);
    const layers = p.type === 'board' ? p.pages.map((x) => x.objects) : Object.values(p.annotations || {});
    for (const l of layers) for (const o of l) if (o.type === 'image') set.add(o.media);
  }
  return set;
}

export async function buildPackage(board, owner, { author, audience = 'owner', thumbnail, leaveOut } = {}) {
  const media = new Map();
  for (const h of mediaHashes(board)) {
    const m = await getMedia(owner, h);
    if (!m) throw new Error('An original file used on this board is missing from this device, so the package would be incomplete.');
    media.set(h, { bytes: new Uint8Array(await m.blob.arrayBuffer()), mime: m.mime, name: m.name });
  }
  const thumbnails = {};
  if (thumbnail instanceof Uint8Array) thumbnails.board = thumbnail; // PNG bytes only
  const panes = board.panes.filter((p) => p.type !== 'empty');
  const bytes = await writePackage({ ...board, panes }, { media, thumbnails, audience, author, leaveOut });
  return new Blob([bytes], { type: 'application/vnd.brainadz.brightboard+zip' });
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export async function dataUrl(blob) {
  return new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsDataURL(blob); });
}

// A standalone SVG of one whiteboard page, cropped to its content with a margin.
// at: another page than the one last shown. media: where its pictures come from, when not this device's store.
// fonts: draw writing in the board's own typefaces, for a picture shown or saved as one.
export async function pageSvg(pane, owner, { pad = 48, at = pane.page, media, fonts = false } = {}) {
  const objects = pane.type === 'board' ? pane.pages[at].objects : layerOf(pane, at);
  const b = unionBounds(objects) || { x: 0, y: 0, w: 800, h: 600 };
  const box = { x: b.x - pad, y: b.y - pad, w: Math.max(320, b.w + 2 * pad), h: Math.max(240, b.h + 2 * pad) };
  const bg = pane.type === 'board' ? pane.pages[at].background : 'plain';
  const { pat, dark, bg: colour } = paperArt(bg);
  const parts = await drawn(objects, { dark, find: media || ((h) => getMedia(owner, h)) });
  const style = fonts ? `<style>${await boardFonts(parts.join(''))}</style>` : '';
  const defs = pat ? `<defs><pattern id="p" width="${pat.size}" height="${pat.h}" patternUnits="userSpaceOnUse">${pat.svg}</pattern></defs>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" width="${Math.round(box.w)}" height="${Math.round(box.h)}">${style}${defs}<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="${colour}"/>${pat ? `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="url(#p)"/>` : ''}${parts.join('')}</svg>`;
  return { svg, width: box.w, height: box.h };
}

// A page of a file with what is written on it: picture is the page itself, as a data URL.
export async function fileSvg({ picture, width, height }, objects, find) {
  const parts = await drawn(objects, { dark: false, find });
  const b = unionBounds(objects), x = Math.min(0, b?.x ?? 0), y = Math.min(0, b?.y ?? 0); // notes may run over the edge of the page
  const w = Math.max(width, b ? b.x + b.w : 0) - x, h = Math.max(height, b ? b.y + b.h : 0) - y;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${Math.round(w)}" height="${Math.round(h)}"><style>${await boardFonts(parts.join(''))}</style><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/><image href="${picture}" width="${width}" height="${height}"/>${parts.join('')}</svg>`, width: w, height: h };
}

async function drawn(objects, { dark, find }) {
  const parts = [];
  if (objects.some((o) => o.type === 'math' || o.type === 'graph')) await ensureMaths();
  for (const stored of objects) {
    const o = onPaper(stored, dark);
    if (isBlock(o)) { parts.push(blockSvg(o)); continue; }
    if (o.rich) { parts.push(richSvg(o)); continue; }
    if (o.type === 'math' || o.type === 'graph') { parts.push(mathsSvg(o)); continue; }
    if (o.type === 'stroke') parts.push(`<path d="${strokePath(o)}" fill="${o.color}" fill-opacity="${o.opacity}"${o.tool === 'highlighter' && !dark ? ' style="mix-blend-mode:multiply"' : ''}/>`);
    else if (o.type === 'shape') {
      const s = shapeSvg(o);
      const st = `fill="none" stroke="${o.color}" stroke-width="${o.width}" stroke-linecap="round" stroke-linejoin="round"`;
      parts.push(s.ellipse ? `<ellipse cx="${s.ellipse.cx}" cy="${s.ellipse.cy}" rx="${s.ellipse.rx}" ry="${s.ellipse.ry}"${s.ellipse.transform ? ` transform="${s.ellipse.transform}"` : ''} ${st}/>` : `<path d="${s.d}" ${st}/>`);
    } else if (o.type === 'text') {
      const fam = familyOf(o.font);
      parts.push(`<text x="${o.x}" y="${o.y}" fill="${o.color}" font-size="${o.size}" font-family="${fam}" font-weight="${o.font === 'sans' ? 600 : 700}">${String(o.text).split('\n').map((l, i) => `<tspan x="${o.x}" dy="${i ? o.size * 1.2 : 0}">${esc(l) || ' '}</tspan>`).join('')}</text>`);
    } else if (o.type === 'image') {
      const m = await find(o.media);
      if (m) parts.push(`<image href="${await dataUrl(m.blob)}" x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" preserveAspectRatio="none"/>`);
    }
  }
  return parts;
}

export async function svgToPng(svg, width, height, scale = 2) {
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('Could not render this page.')); img.src = url; });
  const k = Math.min(scale, Math.sqrt(32e6 / (width * height)));
  const c = document.createElement('canvas');
  c.width = Math.round(width * k); c.height = Math.round(height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}

// Small preview for the home screen (SVG data URL of the first whiteboard page, capped in size).
export function thumbnailOf(board) {
  const pane = board.panes.find((p) => p.type === 'board');
  return pane?.pages[pane.page]?.objects.some((o) => o.type !== 'image') ? pageThumb(pane.pages[pane.page]) : null;
}
// One page drawn small: its paper and what is written on it. Pictures are left out, or kept as a grey place.
export function pageThumb(page, { places = false } = {}) {
  const art = paperArt(page.background);
  const vec = page.objects.filter((o) => (places || o.type !== 'image') && ((o.type !== 'math' && o.type !== 'graph') || mathsEngine())).slice(-400);
  // A short note keeps its real size in the middle of the page rather than filling the picture.
  const b = unionBounds(vec) || { x: 0, y: 0, w: 0, h: 0 }, pad = 24;
  const w = Math.max(b.w + 2 * pad, (b.h + 2 * pad) * 1.6, 720), h = w / 1.6, x = b.x + b.w / 2 - w / 2, y = b.y + b.h / 2 - h / 2;
  const parts = vec.map((stored) => {
    const o = onPaper(stored, art.dark);
    if (isBlock(o)) return blockSvg(o);
    if (o.rich) return richSvg(o);
    if (o.type === 'image') return `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="8" fill="#8a9bbd" fill-opacity="0.25"/>`;
    if (o.type === 'math' || o.type === 'graph') return mathsSvg(o);
    if (o.type === 'stroke') return `<path d="${strokePath(o)}" fill="${o.color}" fill-opacity="${o.opacity}"/>`;
    if (o.type === 'shape') { const s = shapeSvg(o); return s.ellipse ? `<ellipse cx="${s.ellipse.cx}" cy="${s.ellipse.cy}" rx="${s.ellipse.rx}" ry="${s.ellipse.ry}" fill="none" stroke="${o.color}" stroke-width="${o.width}"/>` : `<path d="${s.d}" fill="none" stroke="${o.color}" stroke-width="${o.width}"/>`; }
    if (o.type === 'text') return `<text x="${o.x}" y="${o.y}" fill="${o.color}" font-size="${o.size}" font-family="${o.font === 'hand' ? 'Segoe Print, Comic Sans MS, cursive' : 'Segoe UI, Roboto, Arial, sans-serif'}" font-weight="700">${String(o.text).split('\n').map((l, i) => `<tspan x="${o.x}" dy="${i ? o.size * 1.2 : 0}">${esc(l) || ' '}</tspan>`).join('')}</text>`;
    return '';
  }).join('');
  const paper = art.surface === 'white' ? '' : `<rect x="${x - w}" y="${y - h}" width="${3 * w}" height="${3 * h}" fill="${art.bg}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}">${paper}${parts}</svg>`;
  return svg.length > 150_000 ? null : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
