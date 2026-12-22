// Cards, zones and links: the living parts of templates (Kanban, SWOT, mind maps, org charts…).
//   card { id, type:'card', kind:'note'|'task'|'node', x, y, w, h, text, tint, size, owner?, due?, status?, votes? }
//        kind:'quote' is words taken from somewhere: from? (where), url? (its address)
//   zone { id, type:'zone', x, y, w, h, title, tint, flow }   flow: its cards stack themselves
//   link { id, type:'link', from, to, x1, y1, x2, y2, side, color, width, arrow, tree? }
// One SVG renderer serves the board, the audience view, exports and thumbnails, and it wraps text
// by arithmetic, so all four look the same without a browser measuring anything.

export const TINTS = {
  white: { fill: '#FFFFFF', line: '#CED7E7', ink: '#182742' },
  blue: { fill: '#E6EEFF', line: '#B5C8EE', ink: '#1B3473' },
  red: { fill: '#FFE8E6', line: '#F2BDB9', ink: '#8E1A1F' },
  yellow: { fill: '#FFF2BF', line: '#EBD78A', ink: '#4B3B05' },
  green: { fill: '#DDF3EA', line: '#A6D9C5', ink: '#0C544D' },
  violet: { fill: '#ECE6FF', line: '#CABDF1', ink: '#3F2C80' },
  grey: { fill: '#EEF1F7', line: '#D3DAE7', ink: '#33415E' },
  navy: { fill: '#223F86', line: '#223F86', ink: '#FFFFFF' },
};
export const TINT_NAMES = Object.keys(TINTS);
export const STATUSES = { todo: 'To do', doing: 'Doing', blocked: 'Blocked', done: 'Done' };
const STATUS_COLOR = { todo: '#66748E', doing: '#223F86', blocked: '#C92026', done: '#11786F' };
export const isBlock = (o) => o.type === 'card' || o.type === 'zone' || o.type === 'link';
export const ZONE_HEAD = 44;
const PAD = 14, GAP = 12;

// ---------- text ----------
const NARROW = /[iljtfr.,:;|!'()[\]I ]/, WIDE = /[mwMW@%—]/, UPPER = /[A-Z&]/;
const CJK = /[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]|\p{Extended_Pictographic}/u;
export function textWidth(s, size) {
  let w = 0;
  for (const c of s) w += CJK.test(c) ? 1.05 : NARROW.test(c) ? 0.33 : WIDE.test(c) ? 0.92 : UPPER.test(c) ? 0.7 : 0.585;
  return w * size;
}
export function wrapText(text, size, width) {
  const out = [];
  for (const para of String(text ?? '').split('\n')) {
    let line = '';
    for (let word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, size) <= width) { line = next; continue; }
      if (line) out.push(line);
      // A word longer than the card is cut rather than allowed to run out of it.
      while (textWidth(word, size) > width && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && textWidth(word.slice(0, n), size) > width) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    out.push(line);
  }
  return out;
}

const metaRow = (o) => !!(o.owner || o.due || o.votes || (o.kind === 'task' && o.status && o.status !== 'todo'));
// A quotation has a bar at its left and says below where the words are from.
const inset = (o) => (o.kind === 'quote' ? 16 : 0);
const fromSize = (o) => Math.max(11, o.size * 0.62);
const fromLines = (o) => (o.kind === 'quote' && o.from ? wrapText(o.from, fromSize(o), o.w - 2 * PAD - inset(o)).slice(0, 2) : []);
const fromHeight = (o) => { const n = fromLines(o).length; return n ? n * fromSize(o) * 1.35 + 10 : 0; };
export const cardMinHeight = (o) => Math.ceil(PAD * 2 + Math.max(1, wrapText(o.text, o.size, o.w - 2 * PAD - inset(o)).length) * o.size * 1.32 + fromHeight(o) + (metaRow(o) ? 32 : 0));
// Grows a card to hold its words; never shrinks below what the template or the person chose.
export const fitCard = (o, floor = 0) => ({ ...o, h: Math.max(cardMinHeight(o), floor) });

// ---------- checks on untrusted data ----------
const num = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const REF = /^[A-Za-z0-9_-]{1,64}$/;
export const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;

export function cleanBlock(o, id) {
  const big = 1e7;
  if (o.type === 'link') {
    const c = ['x1', 'y1', 'x2', 'y2'].map((k) => num(o[k], -big, big));
    if (c.some((v) => v === null) || !REF.test(o.from || '') || !REF.test(o.to || '')) return null;
    return { id, type: 'link', from: o.from, to: o.to, x1: c[0], y1: c[1], x2: c[2], y2: c[3], side: o.side === 'h' ? 'h' : 'v', color: /^#[0-9a-f]{6}$/i.test(o.color) ? o.color.toUpperCase() : '#8FA3CC', width: num(o.width, 0.5, 40) ?? 2.5, arrow: !!o.arrow, ...(o.tree ? { tree: true } : {}) };
  }
  const x = num(o.x, -big, big), y = num(o.y, -big, big), w = num(o.w, 24, 20000), h = num(o.h, 24, 20000);
  if ([x, y, w, h].some((v) => v === null)) return null;
  const tint = TINTS[o.tint] ? o.tint : 'white';
  if (o.type === 'zone') return { id, type: 'zone', x, y, w, h, title: str(o.title, 120), tint, flow: !!o.flow };
  const out = { id, type: 'card', kind: ['note', 'task', 'node', 'quote'].includes(o.kind) ? o.kind : 'note', x, y, w, h, text: str(o.text, 2000), tint, size: num(o.size, 8, 120) ?? 18 };
  if (str(o.owner, 60).trim()) out.owner = str(o.owner, 60).trim();
  if (out.kind === 'quote') {
    if (str(o.from, 200).trim()) out.from = str(o.from, 200).trim();
    if (/^https?:\/\/[^\s"<>]+$/i.test(str(o.url, 1000)) && o.url.length <= 1000) out.url = o.url;
  }
  if (isDate(o.due)) out.due = o.due;
  if (STATUSES[o.status]) out.status = o.status;
  if (Number.isInteger(o.votes) && o.votes > 0) out.votes = Math.min(999, o.votes);
  return out;
}

// ---------- drawing ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const r1 = (n) => Math.round(n * 10) / 10;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dueText = (d) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
export const initials = (n) => String(n).trim().split(/\s+/).map((w) => [...w][0]).slice(0, 2).join('').toUpperCase();
const FONT = 'Manrope, Arial, sans-serif';

export function linkPath(o) {
  const k = o.side === 'h' ? [(o.x2 - o.x1) / 2, 0] : [0, (o.y2 - o.y1) / 2];
  return `M${r1(o.x1)} ${r1(o.y1)}C${r1(o.x1 + k[0])} ${r1(o.y1 + k[1])} ${r1(o.x2 - k[0])} ${r1(o.y2 - k[1])} ${r1(o.x2)} ${r1(o.y2)}`;
}

export function blockSvg(o) {
  if (o.type === 'link') {
    let head = '';
    if (o.arrow) {
      const [dx, dy] = o.side === 'h' ? [Math.sign(o.x2 - o.x1) || 1, 0] : [0, Math.sign(o.y2 - o.y1) || 1];
      const s = 6 + o.width * 1.6;
      head = `<path d="M${r1(o.x2 - dx * s - dy * s * 0.6)} ${r1(o.y2 - dy * s - dx * s * 0.6)}L${r1(o.x2)} ${r1(o.y2)}L${r1(o.x2 - dx * s + dy * s * 0.6)} ${r1(o.y2 - dy * s + dx * s * 0.6)}" fill="none" stroke="${o.color}" stroke-width="${o.width}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    return `<path d="${linkPath(o)}" fill="none" stroke="${o.color}" stroke-width="${o.width}" stroke-linecap="round"/>${head}`;
  }
  const t = TINTS[o.tint];
  if (o.type === 'zone') {
    return `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="18" fill="${t.fill}" fill-opacity="${o.tint === 'navy' || o.solid ? 1 : 0.45}" stroke="${t.line}" stroke-width="1.5"/>`
      + `<text x="${o.x + 18}" y="${o.y + 29}" font-family="${FONT}" font-size="18" font-weight="800" fill="${t.ink}">${esc(wrapText(o.title, 18, o.w - 36)[0] || '')}</text>`;
  }
  const node = o.kind === 'node';
  const quote = o.kind === 'quote', left = o.x + PAD + inset(o);
  const lines = wrapText(o.text, o.size, o.w - 2 * PAD - inset(o));
  const lh = o.size * 1.32;
  const meta = metaRow(o);
  const free = o.h - 2 * PAD - (meta ? 32 : 0);
  const top = o.y + PAD + (node ? Math.max(0, (free - lines.length * lh) / 2) : 0) + o.size * 0.98;
  const cx = o.x + o.w / 2;
  let s = `<rect x="${o.x}" y="${o.y + 2}" width="${o.w}" height="${o.h}" rx="${node ? Math.min(22, o.h / 2) : 12}" fill="#182742" fill-opacity="0.07"/>`
    + `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="${node ? Math.min(22, o.h / 2) : 12}" fill="${t.fill}" stroke="${t.line}" stroke-width="1.5"/>`
    + `<text font-family="${FONT}" font-size="${o.size}" font-weight="${node ? 700 : 600}" fill="${t.ink}"${node ? ' text-anchor="middle"' : ''}>${lines.map((l, i) => `<tspan x="${node ? cx : left}" y="${r1(top + i * lh)}">${esc(l) || ' '}</tspan>`).join('')}</text>`;
  if (quote) {
    s += `<rect x="${o.x + PAD - 2}" y="${o.y + PAD}" width="5" height="${r1(Math.max(8, o.h - 2 * PAD))}" rx="2.5" fill="${o.tint === 'navy' ? '#FFFFFF' : '#C92026'}"/>`;
    const small = fromSize(o), from = fromLines(o), y = top + lines.length * lh - o.size * 0.98 + 10 + small * 0.95;
    if (from.length) s += `<text font-family="${FONT}" font-size="${r1(small)}" font-weight="700" fill="${t.ink}" fill-opacity="0.78">${from.map((l, i) => `<tspan x="${left}" y="${r1(y + i * small * 1.35)}">${esc(l)}</tspan>`).join('')}</text>`;
  }
  if (meta) {
    const y = o.y + o.h - PAD - 11;
    let x = o.x + PAD;
    const chip = (text, color, bg) => {
      const w = textWidth(text, 12.5) + 18;
      if (x + w > o.x + o.w - PAD + 4) return;
      s += `<rect x="${r1(x)}" y="${y - 11}" width="${r1(w)}" height="22" rx="11" fill="${bg}"/><text x="${r1(x + w / 2)}" y="${y + 4.5}" text-anchor="middle" font-family="${FONT}" font-size="12.5" font-weight="700" fill="${color}">${esc(text)}</text>`;
      x += w + 6;
    };
    if (o.owner) { s += `<circle cx="${x + 11}" cy="${y}" r="11" fill="#223F86" stroke="#fff"/><text x="${x + 11}" y="${y + 4}" text-anchor="middle" font-family="${FONT}" font-size="10.5" font-weight="800" fill="#fff"><title>${esc(o.owner)}</title>${esc(initials(o.owner))}</text>`; x += 28; }
    if (o.votes) chip(`▲ ${o.votes}`, '#fff', '#C92026');
    if (o.kind === 'task' && o.status && o.status !== 'todo') chip(STATUSES[o.status], '#fff', STATUS_COLOR[o.status]);
    if (o.due) chip(dueText(o.due), '#33415E', '#FFFFFFD9');
  }
  return s;
}

// ---------- behaviour ----------
const mid = (o) => ({ x: o.x + o.w / 2, y: o.y + o.h / 2 });
const inside = (z, o) => { const c = mid(o); return c.x > z.x && c.x < z.x + z.w && c.y > z.y && c.y < z.y + z.h; };
export const zoneOf = (objects, card) => [...objects].reverse().find((z) => z.type === 'zone' && z.id !== card.id && inside(z, card)) || null;

// Where a link meets its two boxes: across for boxes side by side, down for boxes one above another.
export function route(link, a, b) {
  const p = mid(a), q = mid(b);
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w)), gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  const side = link.tree && gapY > 0 ? 'v' : gapX >= gapY ? 'h' : 'v'; // a tree hangs down
  const s = side === 'h' ? Math.sign(q.x - p.x) || 1 : Math.sign(q.y - p.y) || 1;
  return side === 'h' ? { ...link, side, x1: p.x + (s * a.w) / 2, y1: p.y, x2: q.x - (s * b.w) / 2, y2: q.y }
    : { ...link, side, x1: p.x, y1: p.y + (s * a.h) / 2, x2: q.x, y2: q.y - (s * b.h) / 2 };
}

// Moving a zone takes what is in it along.
export function carried(objects, ids) {
  const set = new Set(ids);
  for (const z of objects) if (z.type === 'zone' && ids.includes(z.id)) for (const o of objects) if (o.type === 'card' && inside(z, o)) set.add(o.id);
  return objects.filter((o) => set.has(o.id) && o.type !== 'link');
}

// Links redrawn to boxes that are being moved, for the preview while dragging.
export function follow(objects, moved) {
  const at = new Map([...objects, ...moved].map((o) => [o.id, o]));
  const ids = new Set(moved.map((o) => o.id));
  return objects.filter((l) => l.type === 'link' && (ids.has(l.from) || ids.has(l.to)) && at.get(l.from) && at.get(l.to)).map((l) => route(l, at.get(l.from), at.get(l.to)));
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The page after some objects changed: columns restack, links follow. Returns only what differs
// from `objects`, as { before, after } for one update operation (one Undo).
export function settle(objects, changed) {
  const now = new Map(objects.map((o) => [o.id, o]));
  const next = new Map(now);
  for (const o of changed) next.set(o.id, o);
  const touched = new Set();
  for (const o of changed) {
    if (o.type === 'zone') touched.add(o.id);
    if (o.type !== 'card') continue;
    const from = now.get(o.id) && zoneOf(objects, now.get(o.id));
    const to = zoneOf([...next.values()], o);
    if (from) touched.add(from.id);
    if (to) touched.add(to.id);
  }
  for (const id of touched) {
    const z = next.get(id);
    if (!z?.flow) continue;
    let y = z.y + ZONE_HEAD + GAP;
    for (const c of [...next.values()].filter((o) => o.type === 'card' && zoneOf([...next.values()], o)?.id === id).sort((a, b) => mid(a).y - mid(b).y)) {
      const w = z.w - 2 * GAP;
      next.set(c.id, fitCard({ ...c, x: z.x + GAP, y, w }, 56));
      y += next.get(c.id).h + GAP;
    }
    if (y > z.y + z.h) next.set(id, { ...z, h: y - z.y });
  }
  for (const l of [...next.values()]) {
    if (l.type !== 'link') continue;
    const a = next.get(l.from), b = next.get(l.to);
    if (a && b) next.set(l.id, route(l, a, b));
  }
  const after = [...next.values()].filter((o) => now.has(o.id) && !same(o, now.get(o.id)));
  return { before: after.map((o) => now.get(o.id)), after };
}

// Links hang on their cards: taking a card away takes its links too.
export const withLinks = (objects, ids) => [...new Set([...ids, ...objects.filter((o) => o.type === 'link' && (ids.includes(o.from) || ids.includes(o.to))).map((o) => o.id)])];

export function moveBlock(o, X, Y, sx, sy) {
  if (o.type === 'link') return { ...o, x1: X(o.x1), y1: Y(o.y1), x2: X(o.x2), y2: Y(o.y2) };
  const w = Math.max(60, o.w * Math.abs(sx)), h = Math.max(40, o.h * Math.abs(sy));
  const n = { ...o, x: X(o.x), y: Y(o.y), w, h };
  return o.type === 'card' && (sx !== 1 || sy !== 1) ? fitCard(n, h) : n;
}

export function blockBounds(o) {
  if (o.type !== 'link') return { x: o.x, y: o.y, w: o.w, h: o.h };
  return { x: Math.min(o.x1, o.x2), y: Math.min(o.y1, o.y2), w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) };
}
// Is a point on it? Zones answer on their title strip and frame only, so their inside stays writable.
export function blockHit(o, x, y, r) {
  if (o.type === 'link') {
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, u = 1 - t, k = o.side === 'h' ? [(o.x2 - o.x1) / 2, 0] : [0, (o.y2 - o.y1) / 2];
      const px = u ** 3 * o.x1 + 3 * u * u * t * (o.x1 + k[0]) + 3 * u * t * t * (o.x2 - k[0]) + t ** 3 * o.x2;
      const py = u ** 3 * o.y1 + 3 * u * u * t * (o.y1 + k[1]) + 3 * u * t * t * (o.y2 - k[1]) + t ** 3 * o.y2;
      if (Math.hypot(px - x, py - y) < r + 6) return true;
    }
    return false;
  }
  if (x < o.x - r || y < o.y - r || x > o.x + o.w + r || y > o.y + o.h + r) return false;
  if (o.type === 'card') return true;
  return y < o.y + ZONE_HEAD || Math.min(Math.abs(x - o.x), Math.abs(x - o.x - o.w), Math.abs(y - o.y - o.h)) < r + 4;
}

export const blockText = (o) => (o.type === 'zone' ? `[${o.title}]` : o.type === 'card' ? [o.text, o.from && `from: ${o.from}`, o.owner && `owner: ${o.owner}`, o.due && `due: ${o.due}`, o.kind === 'task' && o.status && STATUSES[o.status].toLowerCase()].filter(Boolean).join(' · ').replace(/\n/g, ' ') : '');

// Every task card on the board, with the column it is in, for the Actions list.
export function actionsOf(board) {
  const out = [];
  for (const p of board.panes) {
    if (p.type !== 'board') continue;
    p.pages.forEach((pg, page) => pg.objects.forEach((o) => {
      if (o.type === 'card' && (o.kind === 'task' || o.owner || o.due)) out.push({ pane: p.id, page, id: o.id, text: o.text, owner: o.owner || '', due: o.due || '', status: o.status || 'todo', column: zoneOf(pg.objects, o)?.title || '' });
    }));
  }
  return out.sort((a, b) => (a.status === 'done') - (b.status === 'done') || (a.due || '9999').localeCompare(b.due || '9999'));
}
// Cells that a spreadsheet would run as a formula are written as text.
const cell = (v) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
export const actionsCsv = (rows) => '\ufeff' + [['Action', 'Owner', 'Due', 'Status', 'Column'], ...rows.map((r) => [r.text, r.owner, r.due, STATUSES[r.status], r.column])].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
