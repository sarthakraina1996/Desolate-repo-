// Reads PowerPoint .pptx decks into plain, positioned HTML slides, on the device or the server.
// Every string is escaped and every style value is a number, a checked colour or a checked font
// name, so nothing in a deck can run. Placeholders, themes and masters are followed so text lands
// where the deck puts it; what cannot be reproduced is counted and reported as a warning.
import { strFromU8 } from 'fflate';
import { parseXml } from './xlsx.js';
import { safeUnzip, DocumentError } from './documents.js';

const PX = 9525; // EMU per CSS pixel
const kids = (e, n) => (e ? e.children.filter((c) => c.name === n) : []);
const kid = (e, n) => (e ? e.children.find((c) => c.name === n) || null : null);
const at = (e, ...path) => path.reduce((x, n) => kid(x, n), e);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const n = (v, d = 0) => (Number.isFinite(Number(v)) && v !== undefined && v !== null && v !== '' ? Number(v) : d);
const r = (v) => Math.round(v * 100) / 100;
const IMG = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' };
const PRST = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080', orange: 'FFA500', purple: '800080' };

// ---------- colour ----------
function toHsl(hex) {
  const [R, G, B] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const h = max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h / 6, d / (1 - Math.abs(2 * l - 1)), l];
}
function fromHsl([h, s, l]) {
  const f = (k) => { const q = (k + h * 12) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(q - 3, 9 - q, 1)))); };
  return [f(0), f(8), f(4)].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
}
// PowerPoint mixes tints and shades in linear light.
const linear = (hex, f) => [0, 2, 4].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; const v = f(c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))).toString(16).padStart(2, '0'); }).join('');
function colour(holder, ctx) {
  const c = holder?.children.find((x) => /Clr$/.test(x.name));
  if (!c) return null;
  let hex = c.name === 'srgbClr' ? c.attrs.val : c.name === 'sysClr' ? c.attrs.lastClr : c.name === 'prstClr' ? PRST[c.attrs.val] : null;
  if (c.name === 'schemeClr') hex = c.attrs.val === 'phClr' ? ctx.ph : ctx.theme[ctx.map[c.attrs.val] || c.attrs.val];
  if (!/^[0-9a-f]{6}$/i.test(hex || '')) return null;
  let a = 1;
  for (const m of c.children) {
    const v = n(m.attrs.val) / 100000;
    if (m.name === 'alpha') a = v;
    if (m.name === 'tint') hex = linear(hex, (x) => x * v + 1 - v);
    if (m.name === 'shade') hex = linear(hex, (x) => x * v);
    if (['lumMod', 'lumOff', 'satMod'].includes(m.name)) {
      const hsl = toHsl(hex);
      if (m.name === 'lumMod') hsl[2] *= v;
      if (m.name === 'lumOff') hsl[2] += v;
      if (m.name === 'satMod') hsl[1] *= v;
      hex = fromHsl([hsl[0], Math.min(1, hsl[1]), Math.max(0, Math.min(1, hsl[2]))]);
    }
  }
  return a < 1 ? `rgba(${[0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},${r(a)})` : `#${hex}`;
}
// Solid, gradient or no fill of a property element, as { css, svg, def }.
function fillOf(pr, ctx) {
  if (!pr) return undefined;
  if (kid(pr, 'noFill')) return null;
  const solid = kid(pr, 'solidFill');
  if (solid) return { solid: colour(solid, ctx) };
  const g = kid(pr, 'gradFill');
  if (g) {
    const stops = kids(kid(g, 'gsLst'), 'gs').map((s) => [n(s.attrs.pos) / 1000, colour(s, ctx)]).filter((s) => s[1]).sort((a, b) => a[0] - b[0]);
    if (!stops.length) return undefined;
    return { stops, angle: n(kid(g, 'lin')?.attrs.ang) / 60000, radial: !!kid(g, 'path') };
  }
  return undefined;
}
const cssFill = (f) => (!f ? '' : f.solid ? `background:${f.solid};` : f.stops ? `background:${f.radial ? 'radial-gradient(circle,' : `linear-gradient(${r(f.angle + 90)}deg,`}${f.stops.map(([p, c]) => `${c} ${r(p)}%`).join(',')});` : '');

// ---------- shapes ----------
const poly = (pts, w, h) => `M${pts.map(([x, y]) => `${r(x * w)} ${r(y * h)}`).join('L')}Z`;
const SHAPES = {
  rect: (w, h) => `M0 0H${r(w)}V${r(h)}H0Z`,
  ellipse: (w, h) => `M0 ${r(h / 2)}A${r(w / 2)} ${r(h / 2)} 0 1 1 ${r(w)} ${r(h / 2)}A${r(w / 2)} ${r(h / 2)} 0 1 1 0 ${r(h / 2)}Z`,
  triangle: (w, h, a) => poly([[n(a.adj, 50000) / 100000, 0], [1, 1], [0, 1]], w, h),
  rtTriangle: (w, h) => poly([[0, 0], [1, 1], [0, 1]], w, h),
  diamond: (w, h) => poly([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]], w, h),
  parallelogram: (w, h) => poly([[0.2, 0], [1, 0], [0.8, 1], [0, 1]], w, h),
  trapezoid: (w, h) => poly([[0.2, 0], [0.8, 0], [1, 1], [0, 1]], w, h),
  pentagon: (w, h) => poly([[0.5, 0], [1, 0.38], [0.81, 1], [0.19, 1], [0, 0.38]], w, h),
  hexagon: (w, h) => poly([[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]], w, h),
  star5: (w, h) => poly(Array.from({ length: 10 }, (_, i) => { const k = i % 2 ? 0.19 : 0.5, t = (i * Math.PI) / 5 - Math.PI / 2; return [0.5 + k * Math.cos(t), 0.5 + k * Math.sin(t)]; }), w, h),
  chevron: (w, h) => { const k = Math.min(0.5, (h / w) * 0.5); return poly([[0, 0], [1 - k, 0], [1, 0.5], [1 - k, 1], [0, 1], [k, 0.5]], w, h); },
  homePlate: (w, h) => { const k = Math.min(0.5, (h / w) * 0.5); return poly([[0, 0], [1 - k, 0], [1, 0.5], [1 - k, 1], [0, 1]], w, h); },
  rightArrow: (w, h) => { const k = Math.min(1, (h / w) * 0.5); return poly([[0, 0.25], [1 - k, 0.25], [1 - k, 0], [1, 0.5], [1 - k, 1], [1 - k, 0.75], [0, 0.75]], w, h); },
  leftArrow: (w, h) => { const k = Math.min(1, (h / w) * 0.5); return poly([[1, 0.25], [k, 0.25], [k, 0], [0, 0.5], [k, 1], [k, 0.75], [1, 0.75]], w, h); },
  downArrow: (w, h) => { const k = Math.min(1, (w / h) * 0.5); return poly([[0.25, 0], [0.75, 0], [0.75, 1 - k], [1, 1 - k], [0.5, 1], [0, 1 - k], [0.25, 1 - k]], w, h); },
  upArrow: (w, h) => { const k = Math.min(1, (w / h) * 0.5); return poly([[0.25, 1], [0.75, 1], [0.75, k], [1, k], [0.5, 0], [0, k], [0.25, k]], w, h); },
  plus: (w, h) => poly([[0.33, 0], [0.67, 0], [0.67, 0.33], [1, 0.33], [1, 0.67], [0.67, 0.67], [0.67, 1], [0.33, 1], [0.33, 0.67], [0, 0.67], [0, 0.33], [0.33, 0.33]], w, h),
  line: (w, h) => `M0 0L${r(w)} ${r(h)}`,
  roundRect: (w, h, a) => { const k = Math.min(w, h) * Math.min(0.5, n(a.adj, 16667) / 100000); return `M${r(k)} 0H${r(w - k)}Q${r(w)} 0 ${r(w)} ${r(k)}V${r(h - k)}Q${r(w)} ${r(h)} ${r(w - k)} ${r(h)}H${r(k)}Q0 ${r(h)} 0 ${r(h - k)}V${r(k)}Q0 0 ${r(k)} 0Z`; },
};
Object.assign(SHAPES, { straightConnector1: SHAPES.line, flowChartProcess: SHAPES.rect, flowChartDecision: SHAPES.diamond, flowChartTerminator: (w, h) => SHAPES.roundRect(w, h, { adj: 50000 }), flowChartAlternateProcess: SHAPES.roundRect, flowChartConnector: SHAPES.ellipse, wedgeRectCallout: SHAPES.rect, wedgeRoundRectCallout: SHAPES.roundRect, textBox: SHAPES.rect, bentConnector3: (w, h) => `M0 0H${r(w / 2)}V${r(h)}H${r(w)}`, curvedConnector3: (w, h) => `M0 0C${r(w / 2)} 0 ${r(w / 2)} ${r(h)} ${r(w)} ${r(h)}`, isosTriangle: SHAPES.triangle, mathPlus: SHAPES.plus, cube: SHAPES.rect, snip1Rect: SHAPES.rect, round2SameRect: SHAPES.roundRect, round1Rect: SHAPES.roundRect });
const OPEN = /onnector|^line$/;

function customPath(geom, w, h) {
  return kids(kid(geom, 'pathLst'), 'path').map((p) => {
    const kx = w / (n(p.attrs.w) || w * PX) , ky = h / (n(p.attrs.h) || h * PX);
    let cur = [0, 0];
    const pt = (e) => { cur = [n(e.attrs.x) * kx, n(e.attrs.y) * ky]; return `${r(cur[0])} ${r(cur[1])}`; };
    return p.children.map((c) => {
      const pts = kids(c, 'pt');
      if (c.name === 'moveTo') return `M${pt(pts[0])}`;
      if (c.name === 'lnTo') return `L${pt(pts[0])}`;
      if (c.name === 'cubicBezTo' && pts.length === 3) return `C${pts.map(pt).join(' ')}`;
      if (c.name === 'quadBezTo' && pts.length === 2) return `Q${pts.map(pt).join(' ')}`;
      if (c.name === 'arcTo') {
        const rx = n(c.attrs.wR) * kx, ry = n(c.attrs.hR) * ky, a0 = (n(c.attrs.stAng) / 60000) * (Math.PI / 180), sw = (n(c.attrs.swAng) / 60000) * (Math.PI / 180);
        const cx = cur[0] - rx * Math.cos(a0), cy = cur[1] - ry * Math.sin(a0);
        // Two halves, so a full turn is drawn too.
        return [0.5, 1].map((k) => { cur = [cx + rx * Math.cos(a0 + sw * k), cy + ry * Math.sin(a0 + sw * k)]; return `A${r(rx)} ${r(ry)} 0 0 ${sw > 0 ? 1 : 0} ${r(cur[0])} ${r(cur[1])}`; }).join('');
      }
      return c.name === 'close' ? 'Z' : '';
    }).join('');
  }).join('');
}

// ---------- the deck ----------
export const PPTX_LIMITS = { maxSlides: 500, maxShapes: 4000 };

// imageUrl(bytes, mime) → a URL to show a packaged picture with. Without it pictures are left out.
export function readPptx(bytes, { imageUrl, onSlide } = {}) {
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new DocumentError('This deck is password-protected or in the old .ppt format. Open it in PowerPoint and save it as .pptx without a password.');
  const files = safeUnzip(bytes);
  const xmls = new Map();
  const xml = (p) => { if (!xmls.has(p)) { let v = null; try { v = files[p] ? parseXml(strFromU8(files[p])) : null; } catch { v = null; } xmls.set(p, v); } return xmls.get(p); };
  const resolve = (from, target) => {
    if (target.startsWith('/')) return target.slice(1);
    const parts = from.split('/').slice(0, -1);
    for (const s of target.split('/')) { if (s === '..') parts.pop(); else if (s !== '.') parts.push(s); }
    return parts.join('/');
  };
  const rels = (p) => {
    const x = xml(p.replace(/([^/]+)$/, '_rels/$1.rels'));
    return Object.fromEntries(kids(x, 'Relationship').filter((e) => e.attrs.TargetMode !== 'External').map((e) => [e.attrs.Id, { path: resolve(p, e.attrs.Target || ''), type: String(e.attrs.Type).split('/').pop() }]));
  };
  const relOf = (p, type) => Object.values(rels(p)).find((x) => x.type === type)?.path;
  const main = relOf('', 'officeDocument') || Object.values(Object.fromEntries(kids(xml('_rels/.rels'), 'Relationship').map((e) => [e.attrs.Id, { path: e.attrs.Target?.replace(/^\//, ''), type: String(e.attrs.Type).split('/').pop() }]))).find((x) => x.type === 'officeDocument')?.path || 'ppt/presentation.xml';
  const pres = xml(main);
  if (pres?.name !== 'presentation') throw new DocumentError('This file is not a PowerPoint deck, or it is damaged.');
  const size = kid(pres, 'sldSz')?.attrs || {};
  const W = n(size.cx, 12192000) / PX, H = n(size.cy, 6858000) / PX;
  const presRels = rels(main);
  const seen = {};
  const warn = (k) => { seen[k] = (seen[k] || 0) + 1; };
  const urls = new Map();
  const image = (path) => {
    const mime = IMG[(/\.([a-z0-9]+)$/i.exec(path || '')?.[1] || '').toLowerCase()];
    if (!mime || !files[path]) { warn('picture'); return null; }
    if (!imageUrl) return null;
    if (!urls.has(path)) urls.set(path, imageUrl(files[path], mime));
    return urls.get(path);
  };

  const themes = new Map();
  const themeOf = (master) => {
    if (!themes.has(master)) {
      const t = xml(relOf(master, 'theme') || '');
      const scheme = at(t, 'themeElements', 'clrScheme');
      const theme = {};
      for (const c of scheme?.children || []) theme[c.name] = c.children[0]?.attrs.val && c.children[0].name === 'srgbClr' ? c.children[0].attrs.val : c.children[0]?.attrs.lastClr;
      const f = at(t, 'themeElements', 'fontScheme');
      themes.set(master, { theme, major: at(f, 'majorFont', 'latin')?.attrs.typeface, minor: at(f, 'minorFont', 'latin')?.attrs.typeface });
    }
    return themes.get(master);
  };
  const phOf = (sp) => at(sp, 'nvSpPr', 'nvPr', 'ph') || at(sp, 'nvPicPr', 'nvPr', 'ph');
  const findPh = (tree, ph) => {
    if (!tree || !ph) return null;
    const type = ph.attrs.type || 'body', idx = ph.attrs.idx;
    const all = kids(at(tree, 'cSld', 'spTree'), 'sp').filter(phOf);
    const same = (a, b) => a === b || (/^(ctrT|t)itle$/.test(a) && /^(ctrT|t)itle$/.test(b)) || (/^(body|subTitle|obj)$/.test(a) && b === 'body');
    return all.find((s) => idx && phOf(s).attrs.idx === idx) || all.find((s) => same(type, phOf(s).attrs.type || 'body')) || null;
  };

  const slides = [];
  let shapes = 0;
  const ids = kids(kid(pres, 'sldIdLst'), 'sldId');
  if (ids.length > PPTX_LIMITS.maxSlides) throw new DocumentError(`This deck has ${ids.length} slides; up to ${PPTX_LIMITS.maxSlides} can be opened.`);
  for (const idEl of ids) {
    const path = presRels[idEl.attrs['r:id']]?.path;
    const slide = xml(path || '');
    if (!slide) { warn('slide'); continue; }
    const layoutPath = relOf(path, 'slideLayout'), layout = xml(layoutPath || '');
    const masterPath = layoutPath && relOf(layoutPath, 'slideMaster'), master = xml(masterPath || '');
    const { theme, major, minor } = themeOf(masterPath || '');
    const map = { ...(kid(master, 'clrMap')?.attrs || { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' }), ...(at(slide, 'clrMapOvr', 'overrideClrMapping')?.attrs || {}) };
    const ctx = { theme, map };
    if (kid(slide, 'timing') && JSON.stringify(kid(slide, 'timing')).includes('"cTn"') && at(slide, 'timing', 'bldLst')) warn('animation');
    const words = [];

    const font = (t) => { const f = t === '+mj-lt' ? major : t === '+mn-lt' ? minor : t; return f && /^[\w .-]{1,60}$/.test(f) && !f.startsWith('+') ? `'${f}',` : ''; };
    const lvl = (style, i) => kid(style, `lvl${i + 1}pPr`);

    // Paragraphs as HTML. chain: list styles from the farthest (deck defaults) to the shape itself.
    const textHtml = (tx, chain, { scale = 1, base = null, weak = 0 } = {}) => {
      const counters = {};
      return kids(tx, 'p').map((p) => {
        const pPr = kid(p, 'pPr');
        const level = Math.min(8, n(pPr?.attrs.lvl));
        const props = [...chain.map((s) => lvl(s, level)), pPr].filter(Boolean);
        const strong = new Set([...chain.slice(weak).map((s) => lvl(s, level)), pPr].filter(Boolean).map((x) => kid(x, 'defRPr')));
        const pick = (f) => { for (let i = props.length - 1; i >= 0; i--) { const v = f(props[i]); if (v !== undefined && v !== null) return v; } return undefined; };
        const runProps = props.map((x) => kid(x, 'defRPr')).filter(Boolean);
        const style = (rPr) => {
          const list = [...runProps, rPr].filter(Boolean);
          const get = (f) => { for (let i = list.length - 1; i >= 0; i--) { const v = f(list[i]); if (v !== undefined && v !== null) return v; } return undefined; };
          const sz = n(get((x) => x.attrs.sz), 1800);
          const c = get((x) => { if (base && x !== rPr && !strong.has(x)) return undefined; const s = kid(x, 'solidFill'); return s ? colour(s, ctx) : undefined; }) || get((x) => { const g = kid(x, 'gradFill'); return g ? fillOf(x, ctx)?.stops?.[0]?.[1] : undefined; }) || base || (theme[map.tx1] ? `#${theme[map.tx1]}` : '#182742');
          const on = (v) => v === '1' || v === 'true';
          const u = get((x) => x.attrs.u);
          const base2 = n(get((x) => x.attrs.baseline));
          return { size: r(((sz / 100) * scale * 96) / 72), css: `font-size:${r(((sz / 100) * scale * 96) / 72 * (base2 ? 0.66 : 1))}px;color:${c};font-family:${font(get((x) => kid(x, 'latin')?.attrs.typeface))}Manrope,Arial,sans-serif;font-weight:${on(get((x) => x.attrs.b)) ? 700 : 400};${on(get((x) => x.attrs.i)) ? 'font-style:italic;' : ''}${u && u !== 'none' ? 'text-decoration:underline;' : ''}${base2 ? `vertical-align:${base2 > 0 ? 'super' : 'sub'};` : ''}${get((x) => x.attrs.cap) === 'all' ? 'text-transform:uppercase;' : ''}` };
        };
        let plain = '';
        const runs = p.children.map((c) => {
          if (c.name === 'br') { plain += '\n'; return '<br>'; }
          if (c.name !== 'r' && c.name !== 'fld') return '';
          const t = kid(c, 't')?.text || '';
          plain += t;
          return `<span style="${style(kid(c, 'rPr')).css}">${esc(t)}</span>`;
        }).join('');
        if (kid(p, 'm') || JSON.stringify(p).includes('"oMath"')) warn('equation');
        if (plain.trim()) words.push(plain.trim());
        const first = style(kid(kid(p, 'r'), 'rPr') || kid(p, 'endParaRPr'));
        const marL = n(pick((x) => x.attrs.marL)) / PX, indent = n(pick((x) => x.attrs.indent)) / PX;
        const algn = { ctr: 'center', r: 'right', just: 'justify' }[pick((x) => x.attrs.algn)] || 'left';
        const pct = pick((x) => at(x, 'lnSpc', 'spcPct')?.attrs.val);
        const gap = (k) => { const v = pick((x) => kid(x, k)); const pts = kid(v, 'spcPts'), pc = kid(v, 'spcPct'); return r(pts ? (n(pts.attrs.val) / 100) * (96 / 72) * scale : pc ? (n(pc.attrs.val) / 100000) * first.size : 0); };
        const bu = pick((x) => x.children.find((c) => /^bu(None|Char|AutoNum|Blip)$/.test(c.name)));
        let mark = '';
        if (bu && bu.name !== 'buNone' && plain.trim()) {
          counters[level] = (counters[level] ?? n(bu.attrs.startAt, 1) - 1) + 1;
          const k = counters[level];
          const num = /^alpha/.test(bu.attrs.type || '') ? String.fromCharCode(96 + ((k - 1) % 26) + 1) : /^roman/.test(bu.attrs.type || '') ? ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'][k - 1] || k : k;
          let ch = bu.name === 'buAutoNum' ? `${/Uc/.test(bu.attrs.type) ? String(num).toUpperCase() : num}${/ParenR|ParenBoth/.test(bu.attrs.type) ? ')' : '.'}` : bu.attrs.char || '•';
          if (/[\uf000-\uf0ff§]/.test(ch)) ch = '•'; // a symbol-font glyph
          mark = `<span style="${first.css}display:inline-block;min-width:${r(Math.max(12, -indent))}px;text-indent:0">${esc(ch)}</span>`;
        } else if (plain.trim()) delete counters[level];
        return `<p dir="auto" style="margin:${gap('spcBef')}px 0 ${gap('spcAft')}px;padding-left:${r(marL)}px;text-indent:${mark ? r(indent) : 0}px;text-align:${algn};line-height:${r((n(pct, 100000) / 100000) * 1.2)}">${mark}${runs || `<span style="font-size:${first.size}px">&#8203;</span>`}</p>`;
      }).join('');
    };

    const styleFor = (type) => { const s = kid(master, 'txStyles'); return kid(s, /title/i.test(type || '') && type !== 'subTitle' ? 'titleStyle' : type === undefined || type === 'none' ? 'otherStyle' : /^(dt|ftr|sldNum)$/.test(type) ? 'otherStyle' : 'bodyStyle'); };
    const boxOf = (x, T) => { const o = kid(x, 'off')?.attrs, e = kid(x, 'ext')?.attrs; if (!o || !e) return null; return { x: T.x + n(o.x) * T.k, y: T.y + n(o.y) * T.l, w: n(e.cx) * T.k, h: n(e.cy) * T.l, rot: n(x.attrs.rot) / 60000, fh: x.attrs.flipH === '1', fv: x.attrs.flipV === '1' }; };
    const place = (b, inner, extra = '') => `<div style="position:absolute;left:${r(b.x)}px;top:${r(b.y)}px;width:${r(b.w)}px;height:${r(b.h)}px;${b.rot ? `transform:rotate(${r(b.rot)}deg);` : ''}${extra}">${inner}</div>`;

    let gid = 0;
    const drawShape = (sp, T, from, own) => {
      if (++shapes > PPTX_LIMITS.maxShapes * 10) throw new DocumentError('This deck has too many shapes to open.');
      const ph = phOf(sp);
      const lay = own === 'slide' ? findPh(layout, ph) : null;
      const mas = own !== 'master' ? findPh(master, lay ? phOf(lay) : ph) : null;
      const spPr = kid(sp, 'spPr');
      const x = [sp, lay, mas].map((s) => at(s, 'spPr', 'xfrm')).find((v) => v && kid(v, 'ext'));
      const b = x && boxOf(x, T);
      if (!b) return '';
      const styleRef = (name) => { const s = at(sp, 'style', name); return s && n(s.attrs.idx) > 0 ? colour(s, ctx) : null; };
      let f; for (const s of [sp, lay, mas]) { f = fillOf(kid(s, 'spPr'), ctx); if (f !== undefined) break; }
      if (f === undefined) { const c = styleRef('fillRef'); f = c ? { solid: c } : null; }
      if (at(sp, 'spPr', 'blipFill')) warn('texture');
      const ln = [sp, lay, mas].map((s) => at(s, 'spPr', 'ln')).find(Boolean);
      const lf = ln && fillOf(ln, ctx);
      const stroke = lf === null ? null : lf?.solid || lf?.stops?.[0]?.[1] || styleRef('lnRef');
      const width = stroke ? Math.max(0.75, n(ln?.attrs.w, 9525) / PX) : 0;
      const geom = kid(spPr, 'prstGeom'), cust = kid(spPr, 'custGeom');
      const name = geom?.attrs.prst || 'rect';
      if (geom && !SHAPES[name] && (f || stroke)) warn('shape');
      const adj = Object.fromEntries(kids(kid(geom, 'avLst'), 'gd').map((g) => [g.attrs.name === 'adj1' ? 'adj' : g.attrs.name, /val (-?\d+)/.exec(g.attrs.fmla || '')?.[1]]));
      let svg = '';
      if (f || stroke) {
        const d = cust ? customPath(cust, b.w, b.h) : (SHAPES[name] || SHAPES.rect)(b.w, b.h, adj);
        const id = `g${slides.length}_${from}_${gid++}`;
        const open = OPEN.test(name);
        const paint = open || !f ? 'none' : f.stops ? `url(#${id})` : f.solid || 'none';
        const def = !open && f?.stops ? `<defs><linearGradient id="${id}" gradientTransform="rotate(${r(f.angle)} .5 .5)">${f.stops.map(([p, c]) => `<stop offset="${r(p)}%" stop-color="${c}"/>`).join('')}</linearGradient></defs>` : '';
        const dash = kid(ln, 'prstDash')?.attrs.val;
        const tip = (e, end) => {
          const h = kid(ln, e); if (!stroke || !h || !h.attrs.type || h.attrs.type === 'none' || !open) return '';
          const [px, py, a] = end ? [b.w, b.h, Math.atan2(b.h, b.w)] : [0, 0, Math.atan2(b.h, b.w) + Math.PI];
          const s = 4 + width * 3, q = (t) => `${r(px - s * Math.cos(a + t))} ${r(py - s * Math.sin(a + t))}`;
          return `<path d="M${r(px)} ${r(py)}L${q(0.42)}L${q(-0.42)}Z" fill="${stroke}"/>`;
        };
        svg = `<svg style="position:absolute;inset:0;overflow:visible;${b.fh || b.fv ? `transform:scale(${b.fh ? -1 : 1},${b.fv ? -1 : 1});` : ''}" width="${r(Math.max(1, b.w))}" height="${r(Math.max(1, b.h))}">${def}<path d="${d}" fill="${paint}" stroke="${stroke || 'none'}" stroke-width="${r(width)}"${dash && dash !== 'solid' ? ` stroke-dasharray="${r(width * 4)} ${r(width * 3)}"` : ''}/>${tip('headEnd', false)}${tip('tailEnd', true)}</svg>`;
      }
      const tx = kid(sp, 'txBody');
      let text = '';
      if (tx && own === 'slide' || (tx && !ph)) {
        const bodies = [mas, lay, sp].map((s) => at(s, 'txBody', 'bodyPr')).filter(Boolean);
        const bp = (k, d) => { for (let i = bodies.length - 1; i >= 0; i--) if (bodies[i].attrs[k] !== undefined) return bodies[i].attrs[k]; return d; };
        const auto = kid(kid(tx, 'bodyPr'), 'normAutofit');
        const scale = auto?.attrs.fontScale ? n(auto.attrs.fontScale, 100000) / 100000 : 1;
        const chain = [kid(pres, 'defaultTextStyle'), ph ? styleFor(ph.attrs.type || 'body') : kid(kid(master, 'txStyles'), 'otherStyle'), ...[mas, lay, sp].map((s) => at(s, 'txBody', 'lstStyle'))].filter(Boolean);
        const anchor = { ctr: 'center', b: 'flex-end' }[bp('anchor', 't')] || 'flex-start';
        const ins = ['tIns', 'rIns', 'bIns', 'lIns'].map((k, i) => `${r(n(bp(k), i % 2 ? 91440 : 45720) / PX)}px`).join(' ');
        const vert = bp('vert', 'horz');
        text = `<div style="position:absolute;inset:0;box-sizing:border-box;display:flex;flex-direction:column;justify-content:${anchor};padding:${ins};${bp('wrap') === 'none' ? 'white-space:pre;align-items:center;' : 'white-space:pre-wrap;overflow-wrap:break-word;'}${vert === 'vert' ? 'writing-mode:vertical-rl;' : vert === 'vert270' ? 'writing-mode:vertical-rl;transform:rotate(180deg);' : ''}"><div>${textHtml(tx, chain, { scale, weak: ph ? 0 : 2, base: styleRef('fontRef') || (at(sp, 'style', 'fontRef') ? colour(at(sp, 'style', 'fontRef'), ctx) : null) })}</div></div>`;
      }
      return place(b, svg + text);
    };
    const drawPic = (pic, T, relmap, own) => {
      const ph = phOf(pic), lay = own === 'slide' ? findPh(layout, ph) : null;
      const x = [pic, lay].map((s) => at(s, 'spPr', 'xfrm')).find((v) => v && kid(v, 'ext'));
      const b = x && boxOf(x, T);
      if (!b) return '';
      const nv = at(pic, 'nvPicPr', 'nvPr');
      if (kid(nv, 'videoFile') || kid(nv, 'audioFile')) warn('media');
      const blip = at(pic, 'blipFill', 'blip');
      const url = image(relmap[blip?.attrs['r:embed']]?.path);
      const alt = at(pic, 'nvPicPr', 'cNvPr')?.attrs.descr || '';
      if (alt) words.push(`[Picture: ${alt}]`);
      if (!url) return imageUrl ? place(b, `<div style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;background:#eef1f7;color:#66748e;font:600 14px Manrope,sans-serif;text-align:center">Picture not shown</div>`) : '';
      const c = at(pic, 'blipFill', 'srcRect')?.attrs || {};
      const [l, t, R2, B2] = ['l', 't', 'r', 'b'].map((k) => n(c[k]) / 100000);
      const kw = 1 / Math.max(0.01, 1 - l - R2), kh = 1 / Math.max(0.01, 1 - t - B2);
      const flip = b.fh || b.fv ? `transform:scale(${b.fh ? -1 : 1},${b.fv ? -1 : 1});` : '';
      return place(b, `<img alt="${esc(alt)}" src="${esc(url)}" draggable="false" style="position:absolute;max-width:none;left:${r(-l * kw * 100)}%;top:${r(-t * kh * 100)}%;width:${r(kw * 100)}%;height:${r(kh * 100)}%;${flip}">`, `overflow:hidden;${at(pic, 'spPr', 'prstGeom')?.attrs.prst === 'ellipse' ? 'border-radius:50%;' : ''}`);
    };
    const drawTable = (tbl, b) => {
      const cols = kids(kid(tbl, 'tblGrid'), 'gridCol').map((c) => n(c.attrs.w) / PX);
      const pr = kid(tbl, 'tblPr')?.attrs || {};
      const accent = theme.accent1 ? `#${theme.accent1}` : '#223F86';
      const rows = kids(tbl, 'tr').map((tr, i) => `<tr style="height:${r(n(tr.attrs.h) / PX)}px">${kids(tr, 'tc').map((tc) => {
        if (tc.attrs.hMerge === '1' || tc.attrs.vMerge === '1') return '';
        const p = kid(tc, 'tcPr'), f = fillOf(p, ctx);
        const head = i === 0 && pr.firstRow === '1';
        const bg = f ? cssFill(f) : f === null ? '' : head ? `background:${accent};` : pr.bandRow === '1' && i % 2 ? 'background:rgba(34,63,134,.08);' : '';
        const m = ['marT', 'marR', 'marB', 'marL'].map((k, j) => `${r(n(p?.attrs[k], j % 2 ? 91440 : 45720) / PX)}px`).join(' ');
        return `<td${n(tc.attrs.gridSpan) > 1 ? ` colspan="${n(tc.attrs.gridSpan)}"` : ''}${n(tc.attrs.rowSpan) > 1 ? ` rowspan="${n(tc.attrs.rowSpan)}"` : ''} style="${bg}padding:${m};border:1px solid #c9d2e3;vertical-align:${{ ctr: 'middle', b: 'bottom' }[p?.attrs.anchor] || 'top'}">${textHtml(kid(tc, 'txBody'), [kid(pres, 'defaultTextStyle')].filter(Boolean), { weak: 1, base: head && !f ? '#FFFFFF' : null })}</td>`;
      }).join('')}</tr>`).join('');
      return place(b, `<table style="border-collapse:collapse;table-layout:fixed;width:${r(cols.reduce((a, c) => a + c, 0))}px"><colgroup>${cols.map((c) => `<col style="width:${r(c)}px">`).join('')}</colgroup>${rows}</table>`);
    };
    const drawTree = (tree, T, p, own) => {
      const relmap = rels(p);
      const walk = (list, t) => list.map((e) => {
        if (e.name === 'AlternateContent') return walk((kid(e, 'Fallback') || kid(e, 'Choice'))?.children || [], t);
        if (e.name === 'sp' || e.name === 'cxnSp') {
          if (own !== 'slide' && phOf(e)) return '';
          return drawShape(e, t, own[0], own);
        }
        if (e.name === 'pic') return drawPic(e, t, relmap, own);
        if (e.name === 'grpSp') {
          const g = at(e, 'grpSpPr', 'xfrm'), b = g && boxOf(g, t), co = kid(g, 'chOff')?.attrs, ce = kid(g, 'chExt')?.attrs;
          if (!b || !co || !ce) return walk(e.children, t);
          const k = b.w / (n(ce.cx) || 1), l = b.h / (n(ce.cy) || 1);
          const inner = walk(e.children, { x: -n(co.x) * k, y: -n(co.y) * l, k, l });
          return place(b, inner, b.fh || b.fv ? `transform:rotate(${r(b.rot)}deg) scale(${b.fh ? -1 : 1},${b.fv ? -1 : 1});` : '');
        }
        if (e.name === 'graphicFrame') {
          const b = boxOf(kid(e, 'xfrm') || { attrs: {}, children: [] }, t);
          const data = at(e, 'graphic', 'graphicData');
          if (!b || !data) return '';
          const tbl = kid(data, 'tbl');
          if (tbl) return drawTable(tbl, b);
          const chart = kid(data, 'chart');
          if (chart) {
            const c = drawChart(xml(relmap[chart.attrs['r:id']]?.path || ''), b, theme, words);
            if (c) { warn('chart'); return place(b, c); }
          }
          const dm = kid(data, 'relIds');
          if (dm) {
            const drawing = Object.values(relmap).find((x) => x.type === 'diagramDrawing');
            const st = drawing && at(xml(drawing.path), 'spTree');
            if (st) return place(b, walk(st.children, { x: 0, y: 0, k: 1 / PX, l: 1 / PX }));
          }
          warn('object');
          return place(b, `<div style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;border:2px dashed #b8c4dc;border-radius:12px;color:#66748e;font:600 15px Manrope,sans-serif">This object cannot be shown here</div>`);
        }
        return '';
      }).join('');
      return walk(at(tree, 'cSld', 'spTree')?.children || [], T);
    };

    // Background: the slide's own, else its layout's, else the master's.
    let bg = 'background:#fff;', bgImg = '';
    for (const [t, p] of [[slide, path], [layout, layoutPath], [master, masterPath]]) {
      const el = at(t, 'cSld', 'bg');
      if (!el) continue;
      const pr = kid(el, 'bgPr'), ref = kid(el, 'bgRef');
      const blip = at(pr, 'blipFill', 'blip');
      if (blip) { const u = image(rels(p)[blip.attrs['r:embed']]?.path); if (u) bgImg = `<img alt="" src="${esc(u)}" draggable="false" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`; }
      const css = pr ? cssFill(fillOf(pr, ctx)) : ref ? `background:${colour(ref, ctx) || '#fff'};` : '';
      if (css) bg = css;
      break;
    }
    const T = { x: 0, y: 0, k: 1 / PX, l: 1 / PX };
    const showMaster = slide.attrs.showMasterSp !== '0' && layout?.attrs.showMasterSp !== '0';
    const back = (showMaster && master ? drawTree(master, T, masterPath, 'master') : '') + (slide.attrs.showMasterSp !== '0' && layout ? drawTree(layout, T, layoutPath, 'layout') : '');
    words.length = 0; // words printed on every slide by the master are not this slide's text
    const titleSp = kids(at(slide, 'cSld', 'spTree'), 'sp').find((s) => /^(ctrT|t)itle$/.test(phOf(s)?.attrs.type || ''));
    const body = drawTree(slide, T, path, 'slide');
    const allText = (e) => (e ? kids(kid(e, 'txBody'), 'p').map((p) => p.children.filter((c) => c.name === 'r' || c.name === 'fld').map((c) => kid(c, 't')?.text || '').join('')).join(' ').trim() : '');
    const notesPath = relOf(path, 'notesSlide');
    const notes = notesPath ? kids(at(xml(notesPath), 'cSld', 'spTree'), 'sp').filter((s) => phOf(s)?.attrs.type === 'body').map(allText).join('\n').trim() : '';
    slides.push({ title: allText(titleSp).slice(0, 160) || `Slide ${slides.length + 1}`, html: `<div style="position:relative;width:${r(W)}px;height:${r(H)}px;overflow:hidden;${bg}">${bgImg}${back}${body}</div>`, text: words.join('\n'), notes, hidden: slide.attrs.show === '0' });
    onSlide?.(slides.length, ids.length);
  }
  if (!slides.length) throw new DocumentError('This deck has no slides.');
  const c = (k, one, many) => (seen[k] ? `${seen[k]} ${seen[k] === 1 ? one : many}.` : null);
  const warnings = ['Drawn on this device from the deck. Fonts that are not installed here are replaced, so line breaks can differ from PowerPoint.',
    c('animation', 'slide has animations, which are not played', 'slides have animations, which are not played'), c('picture', 'picture is in a format browsers cannot show', 'pictures are in formats browsers cannot show'),
    c('chart', 'chart is redrawn from its saved values', 'charts are redrawn from their saved values'), c('object', 'embedded object is not shown', 'embedded objects are not shown'), c('shape', 'shape is drawn as a rectangle', 'shapes are drawn as rectangles'),
    c('equation', 'equation is not shown', 'equations are not shown'), c('media', 'video or sound does not play', 'videos or sounds do not play'), c('texture', 'picture fill is left out', 'picture fills are left out'), c('slide', 'slide was damaged and is missing', 'slides were damaged and are missing')].filter(Boolean);
  return { width: r(W), height: r(H), slides, warnings };
}

// Bar, line and pie charts from the values stored in the deck.
function drawChart(cs, b, theme, words) {
  const plot = at(cs, 'chart', 'plotArea');
  const kind = plot?.children.find((c) => /^(bar|line|pie|doughnut|area)Chart$/.test(c.name));
  if (!kind) return null;
  const vals = (e) => { const cache = e && (at(e, 'numRef', 'numCache') || at(e, 'strRef', 'strCache') || kid(e, 'numLit') || kid(e, 'strLit')); return kids(cache, 'pt').reduce((o, p) => { o[n(p.attrs.idx)] = kid(p, 'v')?.text ?? ''; return o; }, []); };
  const ser = kids(kind, 'ser').map((s, i) => ({ name: vals(kid(s, 'tx'))[0] || `Series ${i + 1}`, cats: vals(kid(s, 'cat')), v: Array.from(vals(kid(s, 'val')), (x) => n(x)) }));
  if (!ser.length || !ser[0].v.length) return null;
  const col = (i) => `#${theme[`accent${(i % 6) + 1}`] || ['223F86', 'C92026', '11786F', 'E0A800', '6B4FB8', '66748E'][i % 6]}`;
  const cats = Array.from({ length: Math.max(...ser.map((s) => s.v.length)) }, (_, i) => ser[0].cats[i] ?? String(i + 1));
  words.push(...ser.map((s) => `Chart ${s.name}: ${cats.map((c, i) => `${c} ${s.v[i] ?? ''}`).join(', ')}`));
  const W = b.w, H = b.h, T = (x, y, t, a = 'middle', o = '') => `<text x="${r(x)}" y="${r(y)}" text-anchor="${a}" font-size="13" fill="#33415e" ${o}>${esc(t)}</text>`;
  let s = '';
  if (/pie|doughnut/.test(kind.name)) {
    const v = ser[0].v.map((x) => Math.max(0, x)), sum = v.reduce((a, x) => a + x, 0) || 1, R = Math.min(W * 0.34, H * 0.42), cx = W * 0.38, cy = H / 2;
    let a0 = -Math.PI / 2;
    v.forEach((x, i) => {
      const a1 = a0 + Math.min(0.99999, x / sum) * 2 * Math.PI, p = (a) => `${r(cx + R * Math.cos(a))} ${r(cy + R * Math.sin(a))}`;
      s += `<path d="M${r(cx)} ${r(cy)}L${p(a0)}A${r(R)} ${r(R)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)}Z" fill="${col(i)}" stroke="#fff" stroke-width="2"/><rect x="${r(W * 0.76)}" y="${20 + i * 22}" width="12" height="12" rx="3" fill="${col(i)}"/>${T(W * 0.76 + 18, 31 + i * 22, `${cats[i]} (${Math.round((x / sum) * 100)}%)`, 'start')}`;
      a0 = a1;
    });
    if (kind.name === 'doughnutChart') s += `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(R * 0.55)}" fill="#fff"/>`;
  } else {
    const all = ser.flatMap((x) => x.v), max0 = Math.max(0, ...all), min0 = Math.min(0, ...all), span = max0 - min0 || 1;
    const step = [1, 2, 2.5, 5, 10].map((k) => k * 10 ** Math.floor(Math.log10(span / 4))).find((k) => span / k <= 6) || span / 5;
    const hi = Math.ceil(max0 / step) * step || step, lo = Math.floor(min0 / step) * step;
    const horizontal = kind.name === 'barChart' && kid(kind, 'barDir')?.attrs.val === 'bar';
    const L = horizontal ? Math.min(160, W * 0.28) : 56, Rr = 14, Tp = 30, Bt = 32, pw = W - L - Rr, phh = H - Tp - Bt;
    const X = (v) => L + ((v - lo) / (hi - lo)) * pw, Y = (v) => Tp + (1 - (v - lo) / (hi - lo)) * phh;
    for (let v = lo; v <= hi + step / 2; v += step) s += horizontal ? `<path d="M${r(X(v))} ${Tp}V${r(H - Bt)}" stroke="#dfe5f0"/>${T(X(v), H - Bt + 18, String(+v.toPrecision(6)))}` : `<path d="M${L} ${r(Y(v))}H${r(W - Rr)}" stroke="#dfe5f0"/>${T(L - 8, Y(v) + 4, String(+v.toPrecision(6)), 'end')}`;
    const slot = (horizontal ? phh : pw) / cats.length;
    cats.forEach((c, i) => { s += horizontal ? T(L - 8, Tp + slot * (i + 0.5) + 4, String(c).slice(0, 22), 'end') : T(L + slot * (i + 0.5), H - Bt + 18, String(c).slice(0, Math.max(4, Math.floor(slot / 7)))); });
    ser.forEach((x, k) => {
      if (kind.name === 'barChart') {
        const w = (slot * 0.72) / ser.length;
        x.v.forEach((v, i) => { const p = slot * i + slot * 0.14 + w * k; s += horizontal ? `<rect x="${r(Math.min(X(0), X(v)))}" y="${r(Tp + p)}" width="${r(Math.abs(X(v) - X(0)))}" height="${r(w * 0.94)}" fill="${col(k)}"/>` : `<rect x="${r(L + p)}" y="${r(Math.min(Y(0), Y(v)))}" width="${r(w * 0.94)}" height="${r(Math.abs(Y(v) - Y(0)))}" fill="${col(k)}"/>`; });
      } else {
        const pts = x.v.map((v, i) => `${r(L + slot * (i + 0.5))} ${r(Y(v))}`);
        if (kind.name === 'areaChart') s += `<path d="M${r(L + slot / 2)} ${r(Y(0))}L${pts.join('L')}L${r(L + slot * (x.v.length - 0.5))} ${r(Y(0))}Z" fill="${col(k)}" fill-opacity="0.35"/>`;
        s += `<path d="M${pts.join('L')}" fill="none" stroke="${col(k)}" stroke-width="3" stroke-linejoin="round"/>`;
      }
      if (ser.length > 1) s += `<rect x="${r(L + k * 120)}" y="8" width="12" height="12" rx="3" fill="${col(k)}"/>${T(L + k * 120 + 18, 19, String(x.name).slice(0, 14), 'start')}`;
    });
  }
  return `<svg width="${r(W)}" height="${r(H)}" font-family="Manrope,Arial,sans-serif" font-weight="600">${s}</svg>`;
}
