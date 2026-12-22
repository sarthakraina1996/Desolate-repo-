// Reads DXF drawings (ASCII, any release) into SVG paths by layer, in drawing units. The file is
// only data here: nothing is evaluated, block nesting is capped, and unknown entities are counted
// and reported rather than guessed.
export class DrawingError extends Error {}
export const DXF_LIMITS = { maxBytes: 80 * 1024 * 1024, maxEntities: 400_000, maxDepth: 8 };
const UNITS = { 1: ['in', 25.4], 2: ['ft', 304.8], 4: ['mm', 1], 5: ['cm', 10], 6: ['m', 1000], 7: ['km', 1e6], 10: ['yd', 914.4], 14: ['dm', 100] };
const DEG = Math.PI / 180;
const f = (v) => (Math.abs(v) < 1e-9 ? 0 : +v.toPrecision(9));

// AutoCAD colour numbers. 7 (black on white paper) and "by layer" are handled by the caller.
export function aci(i) {
  const base = { 1: '#E02020', 2: '#C9A400', 3: '#1C9A3C', 4: '#1497A8', 5: '#2447D8', 6: '#B527B5', 7: '#182742', 8: '#7C8698', 9: '#A7AFBE' };
  if (base[i]) return base[i];
  if (i >= 250) { const g = Math.round(40 + (i - 250) * 32); return `#${g.toString(16).padStart(2, '0').repeat(3)}`; }
  if (i < 10) return '#182742';
  const h = Math.floor((i - 10) / 10) * 15, s = i % 2 ? 0.5 : 1, v = [1, 0.8, 0.6, 0.5, 0.3][Math.floor((i % 10) / 2)] * 0.86;
  const k = (n) => { const q = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(q, 4 - q, 1)))); };
  return `#${[k(5), k(3), k(1)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

// Group code / value pairs → sections → entities as { type, layer, … raw groups }.
function* pairs(text) {
  let at = 0;
  const line = () => { if (at >= text.length) return null; let e = text.indexOf('\n', at); if (e < 0) e = text.length; const s = text.slice(at, text[e - 1] === '\r' ? e - 1 : e); at = e + 1; return s; };
  for (;;) {
    const c = line(), v = line();
    if (c === null || v === null) return;
    const code = Number(c.trim());
    if (!Number.isInteger(code)) throw new DrawingError('This DXF file is damaged.');
    yield [code, v];
  }
}

export function readDxf(bytes) {
  if (bytes.byteLength > DXF_LIMITS.maxBytes) throw new DrawingError('This drawing is larger than 80 MB.');
  const start = String.fromCharCode(...bytes.slice(0, 22));
  if (start.startsWith('AutoCAD Binary DXF')) throw new DrawingError('This is a binary DXF. Save it as ASCII DXF and open that.');
  if (/^AC10\d\d/.test(start)) throw new DrawingError('This is a DWG file with a .dxf name. Export it as DXF.');
  let text = new TextDecoder('utf-8').decode(bytes);
  if (text.includes('\ufffd')) text = new TextDecoder('windows-1252').decode(bytes);
  if (!/^\s*(0|999)\s*\r?\n/.test(text) || !text.includes('SECTION')) throw new DrawingError('This is not a DXF drawing, or it is damaged.');

  const layers = new Map([['0', { name: '0', color: 7, on: true }]]);
  const blocks = new Map(), model = [], header = {}, skipped = {};
  let section = null, table = null, cur = null, block = null, poly = null, count = 0, expectName = false, varName = null;
  const target = () => (block ? block.entities : model);
  const put = () => {
    if (!cur) return;
    const e = cur; cur = null;
    if (section === 'TABLES') { if (e.type === 'LAYER' && e[2]) { const c = Number(e[62] ?? 7); layers.set(e[2], { name: e[2], color: Math.abs(c) || 7, on: c >= 0 && !(Number(e[70] || 0) & 1), rgb: e[420] }); } return; }
    if (section !== 'BLOCKS' && section !== 'ENTITIES') return;
    if (e.type === 'BLOCK') { block = { name: e[2] || '', x: Number(e[10]) || 0, y: Number(e[20]) || 0, entities: [] }; blocks.set(block.name, block); return; }
    if (e.type === 'ENDBLK') { block = null; return; }
    if (e.type === 'POLYLINE') { poly = e; poly.v = []; return; }
    if (e.type === 'VERTEX') { if (poly && !(Number(e[70] || 0) & 16)) poly.v.push([Number(e[10]) || 0, Number(e[20]) || 0, Number(e[42]) || 0]); return; }
    if (e.type === 'SEQEND') { if (poly) { target().push(poly); poly = null; } return; }
    if (Number(e[67]) === 1) { skipped.PAPER = (skipped.PAPER || 0) + 1; return; } // paper space
    if (++count > DXF_LIMITS.maxEntities) throw new DrawingError('This drawing has too many parts to open.');
    target().push(e);
  };
  for (const [code, raw] of pairs(text)) {
    const v = raw.trim();
    if (code === 0) {
      put();
      if (v === 'SECTION') { expectName = true; continue; }
      if (v === 'ENDSEC') { section = null; block = null; continue; }
      if (v === 'EOF') break;
      if (v === 'TABLE' || v === 'ENDTAB') { table = v; continue; }
      cur = { type: v, seq: [] };
      continue;
    }
    if (expectName && code === 2) { section = v; expectName = false; continue; }
    if (section === 'HEADER') { if (code === 9) varName = v; else if (varName && header[varName] === undefined) header[varName] = v; continue; }
    if (!cur) continue;
    if (cur.type === 'LWPOLYLINE' || cur.type === 'SPLINE' || cur.type === 'HATCH' || cur.type === 'LEADER') cur.seq.push([code, Number(v)]);
    if (code === 3 && cur.type === 'MTEXT') cur[3] = (cur[3] || '') + raw;
    else if (code === 1) cur[1] = raw;
    else if (cur[code] === undefined || code === 62) cur[code] = v;
  }
  put();

  // ---------- geometry ----------
  const out = new Map(); // layer → { paths: Map(color → d[]), texts: [] }
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const snaps = [];
  const see = (x, y) => { if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y; };
  const slot = (layer) => { if (!out.has(layer)) out.set(layer, { paths: new Map(), texts: [] }); return out.get(layer); };
  const mul = (m, n2) => [m[0] * n2[0] + m[2] * n2[1], m[1] * n2[0] + m[3] * n2[1], m[0] * n2[2] + m[2] * n2[3], m[1] * n2[2] + m[3] * n2[3], m[0] * n2[4] + m[2] * n2[5] + m[4], m[1] * n2[4] + m[3] * n2[5] + m[5]];
  let total = 0;
  const draw = (list, M, inherit, depth) => {
    for (const e of list) {
      if (++total > DXF_LIMITS.maxEntities * 2) throw new DrawingError('This drawing repeats its blocks too many times to open.');
      const N = (c, d = 0) => { const v = Number(e[c]); return Number.isFinite(v) ? v : d; };
      const layer = !e[8] || e[8] === '0' ? inherit?.layer || '0' : e[8];
      const L = layers.get(layer) || { color: 7 };
      const own = Number(e[62]);
      const hex = (v) => `#${(Number(v) & 0xffffff).toString(16).padStart(6, '0')}`;
      const color = e[420] ? hex(e[420]) : own === 0 && inherit ? inherit.color : own > 0 && own < 256 ? aci(own) : L.rgb ? hex(L.rgb) : aci(L.color);
      const P = (x, y) => { const X = M[0] * x + M[2] * y + M[4], Y = -(M[1] * x + M[3] * y + M[5]); see(X, Y); return [X, Y]; };
      const flip = N(230, 1) < 0 ? -1 : 1; // drawn from below: x is mirrored
      const add = (pts, closed, corners = true) => {
        if (pts.length < 2 || pts.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return;
        const q = pts.map(([x, y]) => P(flip * x, y));
        if (corners && snaps.length < 60000) snaps.push(...q);
        const s = slot(layer).paths;
        if (!s.has(color)) s.set(color, []);
        s.get(color).push(`M${q.map((p) => `${f(p[0])} ${f(p[1])}`).join('L')}${closed ? 'Z' : ''}`);
      };
      const arc = (cx, cy, rx, ry, a0, a1, rot = 0) => { const n = Math.max(6, Math.min(180, Math.ceil(Math.abs(a1 - a0) / (4 * DEG)))); return Array.from({ length: n + 1 }, (_, i) => { const t = a0 + ((a1 - a0) * i) / n, u = rx * Math.cos(t), w = ry * Math.sin(t); return [cx + u * Math.cos(rot) - w * Math.sin(rot), cy + u * Math.sin(rot) + w * Math.cos(rot)]; }); };
      const bulged = (v, closed) => {
        const pts = [];
        v.forEach((p, i) => {
          pts.push([p[0], p[1]]);
          const q = v[i + 1] || (closed ? v[0] : null);
          if (!q || !p[2]) return;
          const d = Math.hypot(q[0] - p[0], q[1] - p[1]), th = 4 * Math.atan(p[2]);
          if (!d) return;
          const R = d / 2 / Math.sin(th / 2), m = Math.atan2(q[1] - p[1], q[0] - p[0]) + Math.PI / 2 - th / 2;
          const cx = p[0] + R * Math.cos(m), cy = p[1] + R * Math.sin(m), s0 = Math.atan2(p[1] - cy, p[0] - cx);
          pts.push(...arc(cx, cy, Math.abs(R), Math.abs(R), s0, s0 + th).slice(1, -1));
        });
        return pts;
      };
      const words = (t, x, y, h, rot, anchor) => {
        const [X, Y] = P(flip * x, y), k = Math.hypot(M[2], M[3]);
        if (!t.trim() || !(h > 0)) return;
        see(X + t.length * h * k * 0.6 * (anchor === 'end' ? -1 : 1), Y - h * k);
        slot(layer).texts.push({ x: f(X), y: f(Y), h: f(h * k), rot: f(-(rot + Math.atan2(M[1], M[0]) / DEG)), t: t.slice(0, 500), anchor, color });
      };
      const tidy = (s) => String(s || '').replace(/\\U\+([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/%%c/gi, 'Ø').replace(/%%d/gi, '°').replace(/%%p/gi, '±').replace(/%%[uo]/gi, '');
      switch (e.type) {
        case 'LINE': add([[N(10), N(20)], [N(11), N(21)]]); break;
        case 'CIRCLE': add(arc(N(10), N(20), N(40), N(40), 0, 2 * Math.PI), true, false); snaps.push(P(flip * N(10), N(20))); break;
        case 'ARC': { const a = N(50) * DEG; let b = N(51) * DEG; if (b <= a) b += 2 * Math.PI; const pts = arc(N(10), N(20), N(40), N(40), a, b); add(pts, false, false); break; }
        case 'ELLIPSE': { const R = Math.hypot(N(11), N(21)); let b = N(42, 2 * Math.PI); if (b <= N(41)) b += 2 * Math.PI; add(arc(N(10), N(20), R, R * N(40, 1), N(41), b, Math.atan2(N(21), N(11))), false, false); break; }
        case 'LWPOLYLINE': { const v = []; for (const [c, x] of e.seq) { if (c === 10) v.push([x, 0, 0]); else if (c === 20 && v.length) v[v.length - 1][1] = x; else if (c === 42 && v.length) v[v.length - 1][2] = x; } const closed = !!(N(70) & 1); add(bulged(v, closed), closed); break; }
        case 'POLYLINE': { if (N(70) & 80) { skipped['3D MESH'] = (skipped['3D MESH'] || 0) + 1; break; } const closed = !!(N(70) & 1); add(bulged(e.v, closed), closed); break; }
        case 'SPLINE': {
          const deg = N(71, 3), knots = [], ctrl = [], fit = [];
          for (const [c, x] of e.seq) { if (c === 40) knots.push(x); else if (c === 10) ctrl.push([x, 0, 1]); else if (c === 20 && ctrl.length) ctrl[ctrl.length - 1][1] = x; else if (c === 41 && ctrl.length) ctrl[ctrl.length - 1][2] = x; else if (c === 11) fit.push([x, 0]); else if (c === 21 && fit.length) fit[fit.length - 1][1] = x; }
          if (ctrl.length > deg && knots.length >= ctrl.length + deg + 1) add(bspline(deg, knots, ctrl), false, false);
          else if (fit.length > 1) add(through(fit), false, false);
          break;
        }
        case 'TEXT': case 'ATTRIB': { const j = N(72), a = j === 1 || j === 4 ? 'middle' : j === 2 ? 'end' : 'start', alt = j && e[11] !== undefined; words(tidy(e[1]), alt ? N(11) : N(10), alt ? N(21) : N(20), N(40), N(50), a); break; }
        case 'MTEXT': {
          const raw = tidy((e[3] || '') + (e[1] || '')).replace(/\\P/g, '\n').replace(/\\~/g, ' ').replace(/\\[ACcFfHQTWpS][^;]*;/g, (m) => (m[1] === 'S' ? m.slice(2, -1).replace(/[#^]/g, '/') : '')).replace(/\\[LlOoKk]/g, '').replace(/[{}]/g, '');
          const h = N(40), at71 = N(71, 1), rot = e[50] !== undefined ? N(50) : Math.atan2(N(21), N(11, 1)) / DEG, lines = raw.split('\n');
          const top = at71 <= 3 ? -1 : at71 <= 6 ? (lines.length * 1.6) / 2 - 1.2 : lines.length * 1.6 - 1.6;
          lines.forEach((t, i) => { const dy = (top - i * 1.6) * h; words(t, N(10) - dy * Math.sin(rot * DEG), N(20) + dy * Math.cos(rot * DEG), h, rot, ['start', 'middle', 'end'][(at71 - 1) % 3]); });
          break;
        }
        case 'POINT': { const [x, y] = P(flip * N(10), N(20)); snaps.push([x, y]); break; }
        case 'SOLID': case 'TRACE': add([[N(10), N(20)], [N(11), N(21)], [N(13, N(12)), N(23, N(22))], [N(12), N(22)]], true); break;
        case '3DFACE': add([[N(10), N(20)], [N(11), N(21)], [N(12), N(22)], [N(13), N(23)]], true); break;
        case 'LEADER': { const v = []; for (const [c, x] of e.seq) { if (c === 10) v.push([x, 0]); else if (c === 20 && v.length) v[v.length - 1][1] = x; } add(v, false); break; }
        case 'INSERT': case 'DIMENSION': {
          const b = blocks.get(e[2]);
          if (!b) { if (e.type === 'DIMENSION') skipped.DIMENSION = (skipped.DIMENSION || 0) + 1; break; }
          if (depth >= DXF_LIMITS.maxDepth) break;
          if (e.type === 'DIMENSION') { draw(b.entities, M, { layer, color }, depth + 1); break; }
          const cols = Math.max(1, Math.min(500, N(70, 1))), rows = Math.max(1, Math.min(500, N(71, 1))), a = N(50) * DEG, sx = N(41, 1), sy = N(42, 1);
          for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
            const ox = i * N(44), oy = j * N(45), c = Math.cos(a), s = Math.sin(a);
            const m = [c * sx * flip, s * sx, -s * sy * flip, c * sy, flip * (N(10) + ox * c - oy * s), N(20) + ox * s + oy * c];
            draw(b.entities, mul(mul(M, m), [1, 0, 0, 1, -b.x, -b.y]), { layer, color }, depth + 1);
          }
          break;
        }
        case 'HATCH': case 'VIEWPORT': case 'ATTDEF': skipped[e.type] = (skipped[e.type] || 0) + 1; break;
        default: skipped[e.type] = (skipped[e.type] || 0) + 1;
      }
    }
  };
  draw(model, [1, 0, 0, 1, 0, 0], null, 0);
  if (!Number.isFinite(box[0])) throw new DrawingError(skipped.PAPER ? 'This drawing keeps everything on a layout sheet, not in model space. Export it from model space, or as a PDF.' : 'Nothing in this drawing could be shown.');
  const unit = UNITS[Number(header.$INSUNITS)] || (header.$MEASUREMENT === undefined ? null : null);
  const w = Math.max(box[2] - box[0], 1e-6), h = Math.max(box[3] - box[1], 1e-6), pad = Math.max(w, h) * 0.03;
  const names = Object.entries(skipped).filter(([k]) => !['PAPER', 'VIEWPORT', 'ATTDEF', 'ACAD_PROXY_ENTITY'].includes(k));
  return {
    box: { x: box[0] - pad, y: box[1] - pad, w: w + 2 * pad, h: h + 2 * pad },
    unit: unit ? { name: unit[0], mm: unit[1] } : null,
    layers: [...out.keys()].sort((a, b) => a.localeCompare(b)).map((name) => ({ name, on: layers.get(name)?.on ?? true, color: layers.get(name)?.rgb ? `#${Number(layers.get(name).rgb).toString(16).padStart(6, '0')}` : aci(layers.get(name)?.color || 7), paths: [...out.get(name).paths].map(([color, d]) => ({ color, d: d.join('') })), texts: out.get(name).texts })),
    snaps, entities: count,
    warnings: [unit ? null : 'The drawing does not say its units, so lengths are shown as plain drawing units.', skipped.PAPER ? 'Only model space is shown; layout sheets are left out.' : null, names.length ? `Not shown: ${names.map(([k, c]) => `${c} ${k.toLowerCase()}`).join(', ')}.` : null].filter(Boolean),
  };
}

// A smooth curve through its fit points.
function through(p) {
  const out = [p[0]];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [p[i - 1] || p[i], p[i], p[i + 1], p[i + 2] || p[i + 1]];
    for (let k = 1; k <= 12; k++) { const t = k / 12; out.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3))); }
  }
  return out;
}

// Weighted B-spline by de Boor's algorithm.
function bspline(p, U, C) {
  const lo = U[p], hi = U[C.length], n = Math.min(400, Math.max(24, C.length * 8)), pts = [];
  for (let i = 0; i <= n; i++) {
    const u = Math.min(hi - (hi - lo) * 1e-9, lo + ((hi - lo) * i) / n);
    let k = p; while (k < C.length - 1 && U[k + 1] <= u) k++;
    const d = Array.from({ length: p + 1 }, (_, j) => { const [x, y, w] = C[j + k - p]; return [x * w, y * w, w]; });
    for (let s = 1; s <= p; s++) for (let j = p; j >= s; j--) { const a = (u - U[j + k - p]) / ((U[j + 1 + k - s] - U[j + k - p]) || 1); d[j] = d[j].map((v, q) => (1 - a) * d[j - 1][q] + a * v); }
    pts.push([d[p][0] / d[p][2], d[p][1] / d[p][2]]);
  }
  return pts;
}

export const drawingText = (d) => d.layers.flatMap((l) => l.texts.map((t) => t.t)).join('\n');
