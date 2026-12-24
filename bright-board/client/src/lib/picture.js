// A picture for a lesson card, made small enough to be kept inside the plan and sent with it.
import { LIMIT } from '@shared/plans.js';

export async function smallPicture(file) {
  if (!/^image\/(png|jpe?g|webp|gif|svg\+xml)$/.test(file.type)) throw new Error('Choose a picture: PNG, JPEG, WebP, GIF or SVG.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That picture could not be read.')); i.src = url; });
    const w = img.naturalWidth || 800, h = img.naturalHeight || 600;
    const c = document.createElement('canvas'), g = c.getContext('2d');
    for (const side of [960, 760, 600, 460, 320]) {
      const k = Math.min(1, side / Math.max(w, h));
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      for (const q of [0.86, 0.7, 0.55]) {
        g.clearRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        let out = c.toDataURL('image/webp', q);
        // A browser that cannot write WebP answers with a PNG: use JPEG, on the card's own paper.
        if (!out.startsWith('data:image/webp')) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fffdf6'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; out = c.toDataURL('image/jpeg', q); }
        if (out.length <= LIMIT.picture) return out;
      }
    }
    throw new Error('That picture could not be made small enough.');
  } finally { URL.revokeObjectURL(url); }
}

// The same picture as a file, for the board.
export function pictureFile(data, name = 'Lesson picture') {
  const type = data.slice(5, data.indexOf(';')), raw = atob(data.slice(data.indexOf(',') + 1));
  return new File([Uint8Array.from(raw, (ch) => ch.charCodeAt(0))], `${name}.${type.slice(6).replace('jpeg', 'jpg')}`, { type });
}
