// Turns a maths request into something to show and, if wanted, to put on the board. Every result
// comes from the maths engine on this device; no model is involved, so the same question always
// gets the same answer and the badge says exactly how it was checked.
import { uid } from '@shared/board-model.js';
import { mathObject, graphObject, mathsEngine, measure } from './render.js';
import { freeSpot } from '../astra/place.js';

export const COMMANDS = { solve: 'Solve', verify: 'Check working', graph: 'Graph', factorise: 'Factorise', expand: 'Expand', differentiate: 'Differentiate' };
const plain = (tex) => tex && !/^\\text\{[^{}]*\}$/.test(tex);
const tryTex = (s) => { try { return mathsEngine().toTex(s); } catch { return null; } };

// Text and typeset maths among objects, in reading order, one entry per line.
export function linesOf(objects) {
  const list = (objects || []).filter((o) => (o.type === 'math' && o.src) || (o.type === 'text' && o.text.trim())).sort((a, b) => (Math.abs(a.y - b.y) > 14 ? a.y - b.y : a.x - b.x));
  return list.flatMap((o) => (o.type === 'math' ? [{ text: o.src, id: o.id }] : o.text.split('\n').filter((l) => l.trim()).map((text) => ({ text: text.trim(), id: null }))));
}

// What can be plotted from what was typed. An equation in x alone becomes the curve whose
// crossings of the x-axis are its solutions.
export function plotSources(text, angle) {
  const M = mathsEngine();
  const out = [];
  for (const part of M.splitList(text)) {
    try { M.graphFunction(part, { angle }); out.push(part); } catch (e) {
      const sides = part.split('=');
      if (sides.length !== 2 || /[<>!]/.test(part) || /y/.test(part)) throw e;
      const src = sides[1].trim() === '0' ? sides[0].trim() : `${sides[0].trim()} - (${sides[1].trim()})`;
      M.graphFunction(src, { angle });
      out.push(src);
    }
  }
  if (!out.length) throw new Error('Type something to plot, for example y = x^2 - 4.');
  return out.slice(0, 6);
}

export function work(command, text, { angle = 'rad' } = {}) {
  const M = mathsEngine();
  const opts = { angle };
  if (command === 'graph') {
    const srcs = plotSources(text, angle);
    return { command, title: srcs.length === 1 ? 'Graph' : `${srcs.length} graphs`, rows: [], notes: [], graph: graphObject({ srcs, angle, w: 560, h: 420 }) };
  }
  if (command === 'verify') {
    const r = M.verify(text, opts);
    const tone = { true: 'ok', false: 'bad', unknown: 'warn' }[r.verdict];
    return {
      command, title: r.summary, notes: r.given ? [`Given ${r.given}.`] : [],
      badge: { tone, text: r.verdict === 'unknown' ? 'Not decided' : r.method === 'exact' ? 'Checked exactly' : 'Tested with numbers, not a proof' },
      rows: r.checks.map((c) => ({ tex: tryTex(c.statement), src: c.statement, note: c.detail, mark: c.verdict === 'true' ? 'ok' : c.verdict === 'false' ? (c.carried ? 'carried' : 'bad') : null })),
      board: r.checks.map((c) => ({ src: c.statement, tex: tryTex(c.statement), mark: c.verdict === 'true' ? 'ok' : c.verdict === 'false' && !c.carried ? 'bad' : undefined })),
      marks: r.checks.map((c) => (c.verdict === 'true' ? 'ok' : c.verdict === 'false' && !c.carried ? 'bad' : undefined)),
    };
  }
  if (command === 'solve') {
    const r = M.solve(text, opts);
    const some = r.solutions.length > 0;
    const numeric = r.method === 'numeric';
    const flat = (t) => String(t || '').replace(/[{}\s]|\\[,;]/g, '');
    const first = r.kind === 'system' ? null : r.equationTex || tryTex(text);
    // Rearranging "= 0" into itself is not a step worth showing.
    const steps = r.steps.filter((s) => !first || flat(s.tex) !== flat(first));
    const why = (s) => (!plain(s.tex) ? s.text : s.text.includes(': ') ? s.text.split(': ')[0] : /^Discriminant/.test(s.text) ? (/ = 0$/.test(s.text) ? 'Discriminant: zero, so one repeated answer' : / = -/.test(s.text.split('4ac').pop()) ? 'Discriminant: below zero, so no real answer' : 'Discriminant: above zero, so two real answers') : /^a = /.test(s.text) ? 'Read off a, b and c' : /±/.test(s.text) ? 'Quadratic formula' : flat(s.tex) === flat(s.text) ? '' : s.text);
    return {
      command, title: r.text, tex: r.tex, notes: r.notes || [],
      badge: r.verified ? { tone: 'ok', text: numeric ? 'Found numerically and put back in' : r.kind === 'rearrange' ? 'Checked with test values' : 'Put back in and checked exactly' } : some ? { tone: 'warn', text: 'Not fully checked' } : { tone: 'warn', text: r.status === 'all' ? 'True for every value' : 'No answer to check' },
      rows: steps.map((s) => ({ note: why(s), tex: plain(s.tex) ? s.tex : null })),
      board: [...(first ? [{ src: r.equation || text, tex: first }] : M.splitList(text).map((l) => ({ src: l, tex: tryTex(l) }))),
        ...steps.filter((s) => plain(s.tex)).map((s) => ({ src: s.text.replace(/^[^:]*: /, ''), tex: s.tex })), { src: r.text, tex: r.tex, mark: r.verified ? 'ok' : undefined }],
    };
  }
  const r = { factorise: M.factorise, expand: M.expand, differentiate: M.differentiate }[command](text, opts);
  return { command, title: r.text, tex: r.tex, rows: [], notes: r.check ? [r.check] : [], badge: { tone: 'ok', text: r.method === 'numeric' ? 'Tested with numbers' : 'Exact' }, board: [{ src: r.text, tex: r.tex }] };
}

// Typeset lines as a column of objects in free space in view, scaled to fit it.
export function column(lines, frame, objects, color = '#223F86') {
  let size = Math.round(Math.max(24, Math.min(40, frame.w / 34)));
  const dims = (s) => lines.map((l) => { const m = measure(l.tex, s); if (m.error) throw new Error(m.error); return m; });
  const widest = Math.max(...dims(size).map((d) => d.w));
  if (widest > frame.w * 0.85) size = Math.max(12, (size * frame.w * 0.85) / widest);
  const d = dims(size), gap = size * 0.62;
  const at = freeSpot(objects, frame, { w: Math.max(...d.map((q) => q.w)), h: d.reduce((s, q) => s + q.h + gap, 0) });
  let y = at.y;
  return lines.map((l, i) => { const o = mathObject({ ...l, size, color, x: at.x, y }); y += d[i].h + gap; return o; });
}
export function placeGraph(graph, frame, objects) {
  const w = Math.min(560, frame.w * 0.6), h = Math.min(w * 0.75, frame.h * 0.72);
  const at = freeSpot(objects, frame, { w, h });
  return { ...graph, id: uid('g'), x: Math.round(at.x), y: Math.round(Math.min(at.y, frame.y + frame.h - h - 90 > frame.y ? Math.max(frame.y + 20, frame.y + frame.h - h - 90) : at.y)), w: Math.round(w), h: Math.round(h) };
}
