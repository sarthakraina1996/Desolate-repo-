// Turns an Astra proposal (already checked by the server) into ordinary, editable board objects:
// text, boxes and arrows the person can move, change or erase like anything else. Placement is
// decided here, not by the model: a text card goes into free space in the part of the page the
// person is looking at; quizzes and diagrams get a new page of their own.
import { uid, newPage } from '@shared/board-model.js';
import { shapeOutline } from '@shared/shapes.js';

const INK = '#223F86';
const RED = '#C8102E';

// Wraps text to lines of about `max` characters, keeping words whole.
export function wrap(text, max = 46) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (line && (line + ' ' + word).length > max) { out.push(line); line = word; }
      else line = line ? `${line} ${word}` : word;
      while (line.length > max) { out.push(line.slice(0, max)); line = line.slice(max); }
    }
    out.push(line);
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

const textObj = (x, y, text, size, color = INK, font = 'sans') => ({ id: uid('t'), type: 'text', x: Math.round(x), y: Math.round(y), text, size, color, font });
const textWidth = (lines, size) => Math.max(...lines.map((l) => l.length), 1) * size * 0.56;

export function boundsOf(o) {
  if (o.type === 'text') {
    const lines = String(o.text).split('\n');
    return { x: o.x, y: o.y - o.size, w: textWidth(lines, o.size), h: lines.length * o.size * 1.2 };
  }
  if (o.type === 'image' || o.type === 'math' || o.type === 'graph' || o.type === 'card' || o.type === 'zone') return { x: o.x, y: o.y, w: o.w, h: o.h };
  const pts = o.type === 'stroke' ? o.points.map(([x, y]) => ({ x, y })) : o.type === 'shape' ? shapeOutline(o.shape, 8) : [];
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

// The lowest point of existing content inside the visible frame, so new text goes below it.
export function freeSpot(objects, frame, need) {
  const left = frame.x + Math.min(60, frame.w * 0.05);
  const inView = (objects || []).map(boundsOf).filter((b) => b && b.x < frame.x + frame.w && b.x + b.w > frame.x && b.y < frame.y + frame.h && b.y + b.h > frame.y);
  const bottom = inView.reduce((m, b) => Math.max(m, b.y + b.h), frame.y + 20);
  if (bottom + need.h + 40 <= frame.y + frame.h) return { x: left, y: bottom + 40 };
  // No room below: the right half of the view, else the top-left (it overlaps, and can be moved).
  const right = frame.x + frame.w * 0.52;
  const rightBottom = inView.filter((b) => b.x + b.w > right).reduce((m, b) => Math.max(m, b.y + b.h), frame.y + 20);
  if (rightBottom + need.h + 40 <= frame.y + frame.h) return { x: right, y: rightBottom + 40 };
  return { x: left, y: frame.y + 40 };
}

export function textCard(text, frame, objects) {
  const size = Math.round(Math.max(20, Math.min(30, frame.w / 40)));
  const lines = wrap(text, Math.max(24, Math.round((frame.w * 0.8) / (size * 0.56))));
  const need = { w: textWidth(lines, size), h: lines.length * size * 1.2 };
  const at = freeSpot(objects, frame, need);
  return [textObj(at.x, at.y + size, lines.join('\n'), size)];
}

export function sourceCard(source, includeTitle, frame, objects) {
  const size = Math.round(Math.max(18, Math.min(26, frame.w / 46)));
  const max = Math.max(24, Math.round((frame.w * 0.7) / (size * 0.56)));
  const quote = source.quote.length > 400 ? `${source.quote.slice(0, 400).replace(/\s+\S*$/, '')}…` : source.quote;
  const lines = wrap(`“${quote}”`, max);
  const label = includeTitle ? wrap(`— ${source.label}`, max) : [];
  const pad = size * 0.8;
  const h = (lines.length + label.length) * size * 1.2 + pad * 2;
  const w = textWidth([...lines, ...label], size) + pad * 2;
  const at = freeSpot(objects, frame, { w, h });
  const out = [
    { id: uid('s'), type: 'shape', shape: { kind: 'rect', cx: Math.round(at.x + w / 2), cy: Math.round(at.y + h / 2), w: Math.round(w), h: Math.round(h) }, color: '#8BA3D6', width: 2 },
    textObj(at.x + pad, at.y + pad + size, lines.join('\n'), size),
  ];
  if (label.length) out.push(textObj(at.x + pad, at.y + pad + size + lines.length * size * 1.2, label.join('\n'), Math.round(size * 0.85), RED));
  return out;
}

// A web reference: title, the exact link, then publisher and retrieval date. No quotation of the
// result's text.
export function referenceCard(ref, frame, objects) {
  const size = Math.round(Math.max(18, Math.min(26, frame.w / 46)));
  const max = Math.max(24, Math.round((frame.w * 0.7) / (size * 0.56)));
  const title = wrap(ref.title, max);
  const url = wrap(ref.url, Math.round(max * 1.1));
  const meta = wrap(ref.meta, Math.round(max * 1.15));
  const pad = size * 0.8;
  const small = Math.round(size * 0.8);
  const h = title.length * size * 1.2 + (url.length + meta.length) * small * 1.2 + pad * 2.4;
  const w = Math.max(textWidth(title, size), textWidth([...url, ...meta], small)) + pad * 2;
  const at = freeSpot(objects, frame, { w, h });
  let y = at.y + pad + size;
  const out = [{ id: uid('s'), type: 'shape', shape: { kind: 'rect', cx: Math.round(at.x + w / 2), cy: Math.round(at.y + h / 2), w: Math.round(w), h: Math.round(h) }, color: '#8BA3D6', width: 2 }];
  out.push(textObj(at.x + pad, y, title.join('\n'), size, INK));
  y += title.length * size * 1.2 + small * 0.3;
  out.push(textObj(at.x + pad, y, url.join('\n'), small, INK));
  y += url.length * small * 1.2;
  out.push(textObj(at.x + pad, y, meta.join('\n'), small, RED));
  return out;
}

// A new page with a heading and text: a prepared section (objectives, plan, revision…).
export function textPage(action, background = 'plain') {
  const page = newPage(background);
  const body = wrap(action.text, 64);
  page.objects = [textObj(80, 110, action.title, 44, INK), textObj(80, 200, body.join('\n'), 28)];
  return page;
}

// A new page with the questions and their options. The answer key is not written on it.
export function quizPage(action, background = 'plain') {
  const page = newPage(background);
  const objs = [textObj(80, 110, action.title, 44, INK)];
  let y = 200;
  action.questions.forEach((q, i) => {
    const ql = wrap(`${i + 1}. ${q.question}`, 60);
    objs.push(textObj(80, y, ql.join('\n'), 28));
    y += ql.length * 34 + 12;
    const opts = q.options.map((o, j) => `${'ABCD'[j]}. ${o}`);
    objs.push(textObj(120, y, opts.join('\n'), 24, '#33415C'));
    y += opts.length * 29 + 38;
  });
  page.objects = objs;
  return page;
}

// A lesson card as a page of its own: its words on the left, its picture (already an object) on the right. The
// first object's id says which card it is, so the same card opened again is the page it was put on, ink and all.
export const cardMark = (card) => { let h = 5381; for (const ch of JSON.stringify([card.step, card.words, card.options, card.picture?.length || 0])) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0; return `lc-${h.toString(36)}`; };
export function cardPage(card, image, background = 'plain') {
  const page = newPage(background), wide = image ? 34 : 56;
  const say = wrap(card.words, wide), long = say.length > 5, size = long ? 36 : 48;
  const objs = [{ ...textObj(90, 130, card.kicker, 22, RED), id: cardMark(card) }, textObj(90, 205, say.join('\n'), size, INK)];
  let y = 205 + say.length * size * 1.2 + 30;
  for (const [i, o] of card.options.entries()) { const l = wrap(`${'ABCD'[i]}. ${o}`, image ? 44 : 70); objs.push(textObj(100, y, l.join('\n'), 32, '#33415C')); y += l.length * 39 + 26; }
  if (image) { const k = Math.min(620 / image.w, 620 / image.h); objs.push({ ...image, w: image.w * k, h: image.h * k, x: 1000, y: 130 }); }
  page.objects = objs;
  return page;
}

// Boxes in order of the arrows (a flow) or around the first idea (a mind map), with arrows.
export function diagramPage(action, background = 'plain') {
  const page = newPage(background);
  const nodes = action.nodes;
  const BW = 270, BH = 110;
  const pos = new Map();
  if (action.layout === 'mindmap') {
    const degree = new Map(nodes.map((n) => [n.id, 0]));
    for (const e of action.edges) { degree.set(e.from, degree.get(e.from) + 1); degree.set(e.to, degree.get(e.to) + 1); }
    const centre = [...nodes].sort((a, b) => degree.get(b.id) - degree.get(a.id))[0];
    pos.set(centre.id, { x: 800, y: 560 });
    const rest = nodes.filter((n) => n !== centre);
    rest.forEach((n, i) => {
      const a = (i / rest.length) * Math.PI * 2 - Math.PI / 2;
      pos.set(n.id, { x: 800 + Math.cos(a) * 470, y: 560 + Math.sin(a) * 300 });
    });
  } else {
    // Topological order where the arrows allow it, then any remaining boxes.
    const incoming = new Map(nodes.map((n) => [n.id, 0]));
    for (const e of action.edges) incoming.set(e.to, incoming.get(e.to) + 1);
    const order = [];
    const queue = nodes.filter((n) => !incoming.get(n.id)).map((n) => n.id);
    const left = new Map(incoming);
    while (queue.length) {
      const id = queue.shift();
      if (order.includes(id)) continue;
      order.push(id);
      for (const e of action.edges.filter((x) => x.from === id)) { left.set(e.to, left.get(e.to) - 1); if (left.get(e.to) <= 0) queue.push(e.to); }
    }
    for (const n of nodes) if (!order.includes(n.id)) order.push(n.id);
    const perRow = 4;
    order.forEach((id, i) => {
      const row = Math.floor(i / perRow);
      const col = row % 2 ? perRow - 1 - (i % perRow) : i % perRow; // snake, so arrows stay short
      pos.set(id, { x: 220 + col * (BW + 110), y: 260 + row * (BH + 120) });
    });
  }
  const objs = [textObj(80, 110, action.title, 44)];
  for (const n of nodes) {
    const p = pos.get(n.id);
    objs.push({ id: uid('s'), type: 'shape', shape: { kind: 'rect', cx: Math.round(p.x), cy: Math.round(p.y), w: BW, h: BH }, color: INK, width: 3 });
    const lines = wrap(n.label, 18).slice(0, 3);
    const size = 24;
    objs.push(textObj(p.x - textWidth(lines, size) / 2, p.y - ((lines.length - 1) * size * 1.2) / 2 + size * 0.35, lines.join('\n'), size));
  }
  for (const e of action.edges) {
    const a = pos.get(e.from), b = pos.get(e.to);
    const dx = b.x - a.x, dy = b.y - a.y;
    // Leave each box at its edge, along the line between the centres.
    const edge = (sx, sy) => { const t = Math.min(Math.abs((BW / 2 + 8) / (sx || 1e-9)), Math.abs((BH / 2 + 8) / (sy || 1e-9))); return { x: sx * t, y: sy * t }; };
    const s = edge(dx, dy), t = edge(-dx, -dy);
    objs.push({ id: uid('s'), type: 'shape', shape: { kind: 'arrow', x1: Math.round(a.x + s.x), y1: Math.round(a.y + s.y), x2: Math.round(b.x + t.x), y2: Math.round(b.y + t.y), head: 'end' }, color: RED, width: 3 });
  }
  page.objects = objs;
  return page;
}
