// A small PDF writer (A4, Helvetica) for board-ready reports: headings, wrapped text,
// tables that break across pages, KPI tiles and simple bar / line charts.
// No dependencies; text uses WinAnsi encoding, so ₹ is written as "Rs".

const W = 595.28;
const H = 841.89;
const M = 44; // page margin

// Helvetica advance widths (1/1000 em) for ASCII 32-126.
const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];

// Characters outside ASCII that WinAnsi can show, and their byte codes.
const WIN = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '•': 0x95, '–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '£': 0xa3, '¥': 0xa5, '©': 0xa9, '®': 0xae, '°': 0xb0, '·': 0xb7, '±': 0xb1, '×': 0xd7, 'é': 0xe9, 'è': 0xe8, 'ü': 0xfc, 'ö': 0xf6, 'ä': 0xe4, 'á': 0xe1, 'í': 0xed, 'ó': 0xf3, 'ñ': 0xf1, ' ': 0x20 };

const clean = (s) => String(s ?? '').replace(/₹\s?/g, 'Rs ').replace(/→/g, '->').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/[\u200b-\u200d]/g, '');

function charWidth(ch, bold) {
  const c = ch.charCodeAt(0);
  const w = c >= 32 && c <= 126 ? HELV[c - 32] : WIN[ch] != null ? 556 : 556;
  return bold ? w * 1.06 : w;
}

export function textWidth(s, size, bold = false) {
  let w = 0;
  for (const ch of clean(s)) w += charWidth(ch, bold);
  return (w * size) / 1000;
}

// PDF string literal bytes for s.
function pdfString(s) {
  let out = '(';
  for (const ch of clean(s)) {
    const c = ch.charCodeAt(0);
    let b;
    if (c >= 32 && c <= 126) b = c;
    else if (WIN[ch] != null) b = WIN[ch];
    else b = 63; // '?'
    if (b === 40 || b === 41 || b === 92) out += `\\${String.fromCharCode(b)}`;
    else if (b > 126) out += `\\${b.toString(8).padStart(3, '0')}`;
    else out += String.fromCharCode(b);
  }
  return `${out})`;
}

const rgb = (hex) => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
};

const n = (v) => (Math.round(v * 100) / 100).toString();

// Splits text into lines that fit maxWidth.
export function wrap(text, size, maxWidth, bold = false) {
  const lines = [];
  for (const para of clean(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (textWidth(next, size, bold) <= maxWidth || !line) line = next;
      else {
        lines.push(line);
        line = w;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

export const COLORS = {
  ink: '#191919', muted: '#666666', faint: '#9a9a9a', rule: '#e3e3e3', band: '#f5f6f8',
  brand: '#1b64be', series1: '#257de0', series2: '#f47230', good: '#0f7b22', bad: '#c62f30', warn: '#b26b00',
};

export class PdfDoc {
  constructor({ title = 'Report', subtitle = '', footer = '' } = {}) {
    this.title = title;
    this.subtitle = subtitle;
    this.footer = footer;
    this.pages = [];
    this.addPage();
  }

  get contentWidth() {
    return W - 2 * M;
  }

  addPage() {
    this.ops = [];
    this.pages.push(this.ops);
    this.y = M;
    if (this.pages.length > 1) {
      // Running header on continuation pages.
      this.text(M, this.y, this.title, { size: 8, color: COLORS.faint });
      this.text(W - M, this.y, this.subtitle, { size: 8, color: COLORS.faint, align: 'right' });
      this.y += 18;
    }
  }

  // Starts a new page if fewer than h points remain.
  ensure(h) {
    if (this.y + h > H - M - 16) this.addPage();
  }

  text(x, y, s, { size = 10, bold = false, color = COLORS.ink, align = 'left' } = {}) {
    let tx = x;
    if (align !== 'left') {
      const w = textWidth(s, size, bold);
      tx = align === 'right' ? x - w : x - w / 2;
    }
    this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb(color)} rg ${n(tx)} ${n(H - y - size * 0.8)} Td ${pdfString(s)} Tj ET`);
  }

  rect(x, y, w, h, color) {
    this.ops.push(`${rgb(color)} rg ${n(x)} ${n(H - y - h)} ${n(w)} ${n(h)} re f`);
  }

  line(x1, y1, x2, y2, color = COLORS.rule, width = 0.6) {
    this.ops.push(`${rgb(color)} RG ${width} w ${n(x1)} ${n(H - y1)} m ${n(x2)} ${n(H - y2)} l S`);
  }

  polyline(points, color, width = 1.6) {
    if (points.length < 2) return;
    const [first, ...rest] = points;
    this.ops.push(`${rgb(color)} RG ${width} w 1 J 1 j ${n(first[0])} ${n(H - first[1])} m ${rest.map(([x, y]) => `${n(x)} ${n(H - y)} l`).join(' ')} S`);
  }

  // Cover block at the top of page 1.
  cover({ kicker, title, subtitle, meta }) {
    this.rect(0, 0, W, 118, COLORS.brand);
    this.text(M, 30, kicker, { size: 9, color: '#cce3fd', bold: true });
    this.text(M, 48, title, { size: 22, color: '#ffffff', bold: true });
    this.text(M, 78, subtitle, { size: 11, color: '#e8f1fc' });
    if (meta) this.text(W - M, 30, meta, { size: 8, color: '#cce3fd', align: 'right' });
    this.y = 140;
  }

  heading(s, { size = 13 } = {}) {
    this.ensure(size + 90); // keep a heading with at least a few lines of what follows
    this.y += 8;
    this.text(M, this.y, s, { size, bold: true, color: COLORS.ink });
    this.y += size + 6;
    this.line(M, this.y, W - M, this.y, COLORS.rule, 0.8);
    this.y += 10;
  }

  paragraph(s, { size = 10, color = COLORS.ink, bold = false, indent = 0, gap = 6 } = {}) {
    const lines = wrap(s, size, this.contentWidth - indent, bold);
    for (const l of lines) {
      this.ensure(size * 1.45);
      this.text(M + indent, this.y, l, { size, color, bold });
      this.y += size * 1.45;
    }
    this.y += gap;
  }

  bullets(items, { size = 10 } = {}) {
    for (const it of items) {
      const lines = wrap(it, size, this.contentWidth - 14);
      lines.forEach((l, i) => {
        this.ensure(size * 1.45);
        if (i === 0) this.text(M + 2, this.y, '•', { size, color: COLORS.brand });
        this.text(M + 14, this.y, l, { size });
        this.y += size * 1.45;
      });
      this.y += 2;
    }
    this.y += 4;
  }

  // Grid of KPI tiles: [{ label, value, delta, good }] (good: true/false/null colours delta).
  kpiTiles(tiles, perRow = 4) {
    const gap = 8;
    const w = (this.contentWidth - gap * (perRow - 1)) / perRow;
    const h = 54;
    for (let i = 0; i < tiles.length; i += perRow) {
      this.ensure(h + gap);
      tiles.slice(i, i + perRow).forEach((t, j) => {
        const x = M + j * (w + gap);
        this.rect(x, this.y, w, h, COLORS.band);
        this.text(x + 9, this.y + 8, t.label, { size: 7.5, color: COLORS.muted });
        this.text(x + 9, this.y + 20, t.value, { size: 14, bold: true });
        if (t.delta) this.text(x + 9, this.y + 40, t.delta, { size: 7.5, color: t.good === true ? COLORS.good : t.good === false ? COLORS.bad : COLORS.muted });
      });
      this.y += h + gap;
    }
    this.y += 4;
  }

  // Table: columns [{ label, width (fraction), align }], rows of strings.
  table(columns, rows, { size = 8.5, header = true, boldFirstCol = false, emphasis = [] } = {}) {
    const total = columns.reduce((s, c) => s + (c.width || 1), 0);
    const widths = columns.map((c) => ((c.width || 1) / total) * this.contentWidth);
    const rowH = size * 1.9;
    const drawHeader = () => {
      this.rect(M, this.y, this.contentWidth, rowH, COLORS.band);
      let x = M;
      columns.forEach((c, i) => {
        const pad = 6;
        const tx = c.align === 'right' ? x + widths[i] - pad : x + pad;
        this.text(tx, this.y + (rowH - size) / 2, c.label, { size: size - 0.5, bold: true, color: COLORS.muted, align: c.align === 'right' ? 'right' : 'left' });
        x += widths[i];
      });
      this.y += rowH;
    };
    if (header) {
      this.ensure(rowH * 3);
      drawHeader();
    }
    rows.forEach((row, ri) => {
      // Wrap cells; the row is as tall as its tallest cell.
      const cells = row.map((cell, i) => wrap(String(cell ?? ''), size, widths[i] - 12, boldFirstCol && i === 0));
      const lines = Math.max(1, ...cells.map((c) => c.length));
      const h = Math.max(rowH, lines * size * 1.35 + size * 0.7);
      if (this.y + h > H - M - 16) {
        this.addPage();
        if (header) drawHeader();
      }
      const bold = emphasis.includes(ri);
      let x = M;
      cells.forEach((cl, i) => {
        const c = columns[i];
        cl.forEach((l, li) => {
          const tx = c.align === 'right' ? x + widths[i] - 6 : x + 6;
          this.text(tx, this.y + size * 0.45 + li * size * 1.35, l, { size, bold: bold || (boldFirstCol && i === 0), align: c.align === 'right' ? 'right' : 'left', color: c.color?.(row, i) || COLORS.ink });
        });
        x += widths[i];
      });
      this.y += h;
      this.line(M, this.y, W - M, this.y, COLORS.rule, 0.4);
    });
    this.y += 10;
  }

  // Vertical bar chart (one or two series, one y-axis). series: [{ name, color, values }].
  barChart({ labels, series, height = 150, format = (v) => String(v) }) {
    this.ensure(height + 40);
    const top = this.y;
    const left = M + 46;
    const width = this.contentWidth - 46;
    const max = Math.max(1, ...series.flatMap((s) => s.values.map((v) => Math.max(0, v ?? 0))));
    const ticks = niceTicks(0, max);
    const yOf = (v) => top + height - (v / ticks[ticks.length - 1]) * height;
    for (const t of ticks) {
      this.line(left, yOf(t), left + width, yOf(t), COLORS.rule, 0.4);
      this.text(left - 6, yOf(t) - 4, format(t), { size: 7, color: COLORS.muted, align: 'right' });
    }
    const groupW = width / labels.length;
    const barW = Math.min(18, (groupW * 0.7) / series.length);
    labels.forEach((lab, i) => {
      series.forEach((s, j) => {
        const v = Math.max(0, s.values[i] ?? 0);
        const x = left + i * groupW + (groupW - barW * series.length - 2 * (series.length - 1)) / 2 + j * (barW + 2);
        this.rect(x, yOf(v), barW, top + height - yOf(v), s.color);
      });
      if (labels.length <= 14 || i % Math.ceil(labels.length / 12) === 0) this.text(left + i * groupW + groupW / 2, top + height + 5, lab, { size: 6.5, color: COLORS.muted, align: 'center' });
    });
    this.legend(series, top + height + 18);
    this.y = top + height + (series.length > 1 ? 36 : 22);
  }

  // Line chart; a series can be dashed for forecasts. series: [{ name, color, values, dashed }].
  lineChart({ labels, series, height = 150, format = (v) => String(v) }) {
    this.ensure(height + 40);
    const top = this.y;
    const left = M + 46;
    const width = this.contentWidth - 46;
    const vals = series.flatMap((s) => s.values.filter((v) => v != null));
    const lo = Math.min(0, ...vals);
    const ticks = niceTicks(lo, Math.max(...vals, 1));
    const yMin = ticks[0];
    const yMax = ticks[ticks.length - 1];
    const yOf = (v) => top + height - ((v - yMin) / (yMax - yMin || 1)) * height;
    const xOf = (i) => left + (labels.length === 1 ? width / 2 : (i / (labels.length - 1)) * width);
    for (const t of ticks) {
      this.line(left, yOf(t), left + width, yOf(t), COLORS.rule, 0.4);
      this.text(left - 6, yOf(t) - 4, format(t), { size: 7, color: COLORS.muted, align: 'right' });
    }
    for (const s of series) {
      const pts = s.values.map((v, i) => (v == null ? null : [xOf(i), yOf(v)])).filter(Boolean);
      if (s.dashed) this.ops.push('[3 2] 0 d');
      this.polyline(pts, s.color, 1.6);
      if (s.dashed) this.ops.push('[] 0 d');
    }
    const step = Math.ceil(labels.length / 12);
    labels.forEach((lab, i) => {
      if (i % step === 0) this.text(xOf(i), top + height + 5, lab, { size: 6.5, color: COLORS.muted, align: 'center' });
    });
    this.legend(series, top + height + 18);
    this.y = top + height + (series.length > 1 ? 36 : 22);
  }

  legend(series, y) {
    if (series.length < 2) return;
    let x = M + 46;
    for (const s of series) {
      this.rect(x, y + 1, 8, 8, s.color);
      this.text(x + 12, y, s.name, { size: 7.5, color: COLORS.muted });
      x += 24 + textWidth(s.name, 7.5);
    }
  }

  toBytes() {
    const total = this.pages.length;
    // Footer with page numbers on every page.
    this.pages.forEach((ops, i) => {
      this.ops = ops;
      this.line(M, H - M + 2, W - M, H - M + 2, COLORS.rule, 0.5);
      this.text(M, H - M + 8, this.footer, { size: 7, color: COLORS.faint });
      this.text(W - M, H - M + 8, `Page ${i + 1} of ${total}`, { size: 7, color: COLORS.faint, align: 'right' });
    });
    const objects = [];
    const add = (s) => objects.push(s) && objects.length;
    const catalog = add('');
    const pagesObj = add('');
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const info = add(`<< /Title ${pdfString(this.title)} /Producer (Meridian) /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z) >>`);
    const kids = [];
    for (const ops of this.pages) {
      const stream = ops.join('\n');
      const len = Buffer.byteLength(stream, 'latin1');
      const content = add(`<< /Length ${len} >>\nstream\n${stream}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${content} 0 R /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> >>`));
    }
    objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
    objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const offsets = objects.map((o, i) => {
      const at = Buffer.byteLength(out, 'latin1');
      out += `${i + 1} 0 obj\n${o}\nendobj\n`;
      return at;
    });
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
  }
}

// Round axis ticks covering [lo, hi].
export function niceTicks(lo, hi, count = 5) {
  if (hi === lo) hi = lo + 1;
  const raw = (hi - lo) / (count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
  const start = Math.floor(lo / step) * step;
  const out = [];
  for (let v = start; v <= hi + step * 0.999; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}
