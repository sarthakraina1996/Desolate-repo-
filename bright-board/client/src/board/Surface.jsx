// The interactive writing surface shared by whiteboard, PDF and image panes. Ink is captured in
// pane (world) coordinates with coalesced pointer samples and drawn live by updating one SVG
// path directly, outside React, for low latency. Touch is treated as navigation once a pen has
// been seen (palm rejection); two fingers always pan and zoom.
import { useEffect, useRef, useState, useCallback } from 'react';
import { uid, transformObject } from '@shared/board-model.js';
import { describeObject } from '@shared/describe.js';
import { detectShape, detectArrowHead, SNAP_CONFIDENCE } from '@shared/shapes.js';
import { strokePath, strokeOutline, outlineToPath, shapeSvg, hits, inRect, unionBounds, PAPER } from './ink.js';
import { reportSelection, useSelectionRequest, openMaths, chooseTool } from './selection.js';
import { useMaths, mathsSvg } from '../maths/render.js';
import { useKit, setKit, kitOut } from '../maths/kit.js';
import Instruments, { Guide } from '../maths/Instruments.jsx';
import GraphScrub from '../maths/GraphScrub.jsx';
import { CM } from '@shared/units.js';
import { isBlock, blockSvg, carried, follow, settle, fitCard, route, TINTS } from '@shared/cards.js';
import { BlockBar, removeOp } from './Blocks.jsx';
import { primitives, nearRulerEdge, rulerSnap, protractorAngle, polar, cmText, norm360 } from '@shared/geometry.js';

const HOLD_MS = 450;
const HOLD_STILL = 4; // screen px
let penSeen = false;

export const ZOOM = { min: 0.2, max: 6 };

export default function Surface({
  paneId, page, objects, view, setView, tool, apply, undo, paper, underlay, contentSize,
  active, onActivate, toast, mediaUrl, readOnly, onLiveInk, onLaser, setTool = chooseTool,
}) {
  const host = useRef(null);
  const live = useRef(null);
  const ptrs = useRef(new Map());
  const g = useRef(null); // gesture in progress
  const viewRef = useRef(view);
  viewRef.current = view;
  const [ghost, setGhost] = useState(null);
  const [erasing, setErasing] = useState(() => new Set());
  const [selection, setSelection] = useState([]);
  const [marquee, setMarquee] = useState(null);
  const [drag, setDrag] = useState(null); // live transform of the selection
  const [editing, setEditing] = useState(null); // text being typed
  const [linking, setLinking] = useState(null); // the card a new line starts from
  const [said, setSaid] = useState(''); // read out after a keyboard step
  // Share the selection with panels that can work on it (Astra); clear it when the page changes.
  useEffect(() => { setSelection([]); }, [page]);
  useEffect(() => { reportSelection(paneId, page, selection); }, [paneId, page, selection]);
  useEffect(() => () => reportSelection(paneId, page, []), [paneId, page]);
  const recentLines = useRef([]);
  const toolRef = useRef(tool);
  toolRef.current = tool;
  // Presenting: ink in progress and the laser pointer are reported as they happen.
  const report = useRef({ onLiveInk, onLaser });
  report.current = { onLiveInk, onLaser };
  const laserEl = useRef(null);
  const laserOff = useRef(0);
  const laserAt = (w) => {
    clearTimeout(laserOff.current);
    const el = laserEl.current;
    if (el) { el.setAttribute('transform', `translate(${w.x} ${w.y})`); el.style.display = ''; }
    report.current.onLaser?.(w);
  };
  const laserHide = (delay = 0) => {
    clearTimeout(laserOff.current);
    laserOff.current = setTimeout(() => { if (laserEl.current) laserEl.current.style.display = 'none'; report.current.onLaser?.(null); }, delay);
  };
  useEffect(() => { if (tool.tool !== 'laser') laserHide(); }, [tool.tool]);
  useEffect(() => () => clearTimeout(laserOff.current), []);

  useEffect(() => { setSelection([]); setEditing(null); setLinking(null); }, [page, paneId, tool.tool]);

  const wanted = useSelectionRequest();
  useEffect(() => { if (wanted && wanted.pane === paneId && wanted.page === page && tool.tool === 'select') setSelection(wanted.ids); }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps

  // The ruler, protractor and compass, when they are out on this pane.
  const kit = useKit();
  const kitHere = kit.pane === paneId && kitOut(kit) && !readOnly;
  const prims = kitHere ? primitives(objects) : null; // objects are edited in place, so this is not memoised
  const [guide, setGuide] = useState(null);

  const toWorld = useCallback((e) => {
    const r = host.current.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (e.clientX - r.left - v.x) / v.zoom, y: (e.clientY - r.top - v.y) / v.zoom };
  }, []);

  const zoomAt = useCallback((sx, sy, factor) => {
    const v = viewRef.current;
    const z = Math.min(ZOOM.max, Math.max(ZOOM.min, v.zoom * factor));
    const k = z / v.zoom;
    setView({ zoom: z, x: sx - (sx - v.x) * k, y: sy - (sy - v.y) * k });
  }, [setView]);

  // Wheel: scroll pans, Ctrl/⌘ + wheel or trackpad pinch zooms.
  useEffect(() => {
    const el = host.current;
    const onWheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0025));
      else { const v = viewRef.current; setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }); }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt, setView]);

  const selected = objects.filter((o) => selection.includes(o.id));

  // Delete / Escape for the selection.
  useEffect(() => {
    if (!active) return;
    const onKey = (e) => {
      if (editing || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selection.length) {
        e.preventDefault();
        apply(removeOp(paneId, page, objects, selection));
        setSelection([]);
      } else if (e.key === 'Escape') { setLinking(null); if (selection.length) setSelection([]); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, selection, editing, apply, paneId, page, objects]);

  const clearHold = () => { if (g.current?.holdTimer) clearTimeout(g.current.holdTimer); };

  const drawLive = () => {
    const s = g.current;
    if (!live.current || !s?.stroke) return;
    live.current.setAttribute('d', outlineToPath(strokeOutline(s.stroke, { last: false })));
    report.current.onLiveInk?.(s.stroke);
  };

  const armHold = () => {
    const s = g.current;
    clearHold();
    const t = toolRef.current;
    if (t.autoShape !== 'hold' || t.tool === 'highlighter') return;
    s.holdTimer = setTimeout(() => {
      if (g.current !== s) return;
      const res = detectShape(s.stroke.points.map(([x, y]) => ({ x, y })), { scale: viewRef.current.zoom });
      if (res && res.confidence >= SNAP_CONFIDENCE) { s.ghost = res; setGhost(res); }
    }, HOLD_MS);
  };

  const onPointerDown = (e) => {
    onActivate?.();
    if (e.pointerType === 'pen') penSeen = true;
    if (e.button === 2) return;
    host.current.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    const r = host.current.getBoundingClientRect();
    const touches = [...ptrs.current.values()].filter((p) => p.type === 'touch');

    // Two fingers: pinch and pan. Cancels any stroke the first finger started.
    if (touches.length >= 2) {
      if (g.current?.stroke) { clearHold(); live.current?.setAttribute('d', ''); setGhost(null); }
      const [a, b] = touches;
      g.current = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), c0: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top }, v0: { ...viewRef.current } };
      return;
    }
    const t = toolRef.current;
    if (t.tool === 'laser' && e.button !== 1 && !(e.pointerType === 'touch' && penSeen)) { g.current = { kind: 'laser' }; laserAt(toWorld(e)); return; }
    const navigate = e.button === 1 || t.tool === 'hand' || t.spaceHeld || (e.pointerType === 'touch' && penSeen) || readOnly;
    if (navigate) { g.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, v0: { ...viewRef.current } }; return; }
    if (editing) { commitText(); return; }

    const w = toWorld(e);
    if (kitHere && (t.tool === 'pen' || t.tool === 'shapes')) {
      const z = viewRef.current.zoom;
      // From the protractor's centre: a ray at a whole number of degrees.
      if (kit.protractor && Math.hypot(w.x - kit.protractor.x, w.y - kit.protractor.y) <= 26 / z) { g.current = { kind: 'ray', at: kit.protractor }; return; }
      // Close to the ruler's edge: a straight line along it, measured from where it starts.
      if (kit.ruler && nearRulerEdge(kit.ruler, w, 20 / z)) {
        const from = rulerSnap(kit.ruler, w, prims, 13 / z);
        g.current = { kind: 'rule', ruler: kit.ruler, from };
        setGuide({ x1: from.x, y1: from.y, x2: from.x, y2: from.y, label: '0.0 cm', snaps: from.snapped ? [from] : [] });
        return;
      }
    }
    if (t.tool === 'pen' || t.tool === 'highlighter' || t.tool === 'shapes') {
      const hl = t.tool === 'highlighter';
      const stroke = {
        id: uid('s'), type: 'stroke', tool: hl ? 'highlighter' : t.penKind || 'pen',
        color: t.color, width: hl ? t.highlightWidth : t.width, opacity: hl ? 0.35 : t.opacity,
        points: [[w.x, w.y, e.pointerType === 'mouse' ? 0.5 : e.pressure || 0.5, 0]],
      };
      g.current = { kind: 'ink', stroke, t0: e.timeStamp, anchor: { x: e.clientX, y: e.clientY } };
      live.current.setAttribute('fill', stroke.color);
      live.current.setAttribute('fill-opacity', stroke.opacity);
      live.current.style.mixBlendMode = hl ? 'multiply' : 'normal';
      drawLive();
      armHold();
    } else if (t.tool === 'eraser') {
      g.current = { kind: 'erase', ids: new Set() };
      eraseAt(w);
    } else if (t.tool === 'select' && linking) {
      const a = objects.find((o) => o.id === linking), z = [...objects].reverse().find((o) => o.type === 'card' && o.id !== linking && hits(o, w.x, w.y, 4 / viewRef.current.zoom));
      setLinking(null);
      if (!a || !z) return;
      if (objects.some((o) => o.type === 'link' && [o.from, o.to].includes(a.id) && [o.from, o.to].includes(z.id))) { toast?.('Those two are already connected'); return; }
      apply({ kind: 'add', pane: paneId, page, objects: [route({ id: uid('l'), type: 'link', from: a.id, to: z.id, side: 'v', x1: 0, y1: 0, x2: 0, y2: 0, color: '#8FA3CC', width: 2.5, arrow: true }, a, z)] });
    } else if (t.tool === 'select') {
      const b = selected.length === 1 && selected[0].type === 'zone' ? null : unionBounds(selected);
      if (b && w.x >= b.x && w.y >= b.y && w.x <= b.x + b.w && w.y <= b.y + b.h) {
        g.current = { kind: 'move', start: w };
        setDrag({ dx: 0, dy: 0, sx: 1, sy: 1, ox: b.x, oy: b.y });
      } else {
        const hit = [...objects].reverse().find((o) => hits(o, w.x, w.y, 6 / viewRef.current.zoom));
        if (hit) { setSelection([hit.id]); g.current = { kind: 'move', start: w }; const hb = unionBounds([hit]); setDrag({ dx: 0, dy: 0, sx: 1, sy: 1, ox: hb.x, oy: hb.y }); }
        else { setSelection([]); g.current = { kind: 'marquee', start: w }; setMarquee({ x: w.x, y: w.y, w: 0, h: 0 }); }
      }
    } else if (t.tool === 'text') {
      // Keep the browser's mousedown from moving focus away from the editor that opens now.
      e.preventDefault();
      const hit = [...objects].reverse().find((o) => ['text', 'card', 'zone'].includes(o.type) && hits(o, w.x, w.y, 4 / viewRef.current.zoom));
      if (hit && hit.type !== 'text') { editBlock(hit); g.current = null; return; }
      setEditing(hit ? { id: hit.id, x: hit.x, y: hit.y, text: hit.text, size: hit.size, color: hit.color, font: hit.font, existing: hit }
        : { id: uid('t'), x: w.x, y: w.y + t.textSize * 0.8, text: '', size: t.textSize, color: t.color, font: t.font });
      g.current = null;
    }
  };

  // Cards and column titles are edited in place.
  const editBlock = (o) => setEditing(o.type === 'zone' ? { id: o.id, x: o.x + 14, y: o.y + 10 + 18, w: o.w - 28, h: 30, text: o.title, size: 18, color: TINTS[o.tint].ink, font: 'sans', existing: o, block: true, line: true }
    : { id: o.id, x: o.x + 8, y: o.y + 8 + o.size, w: o.w - 16, h: Math.max(o.h - 16, o.size * 2.7), text: o.text, size: o.size, color: o.tint === 'navy' ? '#182742' : TINTS[o.tint].ink, font: 'sans', existing: o, block: true });
  // Two quick taps open a card. The browser's own double-click needs the same element under both
  // presses, and a pressed card is redrawn, so taps are counted here (pen and touch included).
  const lastTap = useRef(null);
  const tapped = () => {
    const id = selection.length === 1 && selected[0] && (selected[0].type === 'card' || selected[0].type === 'zone') ? selected[0].id : null;
    const again = id && lastTap.current?.id === id && Date.now() - lastTap.current.at < 450;
    lastTap.current = id && !again ? { id, at: Date.now() } : null;
    if (again) editBlock(selected[0]);
  };

  const eraseAt = (w) => {
    const r = 12 / viewRef.current.zoom;
    const s = g.current;
    let changed = false;
    for (const o of objects) if (o.type !== 'zone' && !s.ids.has(o.id) && hits(o, w.x, w.y, r)) { s.ids.add(o.id); changed = true; }
    if (changed) setErasing(new Set(s.ids));
  };

  const onPointerMove = (e) => {
    // A mouse or pen hovering with the laser shows it without pressing.
    if (!ptrs.current.has(e.pointerId)) { if (toolRef.current.tool === 'laser' && e.pointerType !== 'touch') laserAt(toWorld(e)); return; }
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    const s = g.current;
    if (!s) return;
    if (s.kind === 'pinch') {
      const touches = [...ptrs.current.values()].filter((p) => p.type === 'touch');
      if (touches.length < 2) return;
      const [a, b] = touches;
      const r = host.current.getBoundingClientRect();
      const c = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      const z = Math.min(ZOOM.max, Math.max(ZOOM.min, s.v0.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / s.d0)));
      const k = z / s.v0.zoom;
      setView({ zoom: z, x: c.x - (s.c0.x - s.v0.x) * k, y: c.y - (s.c0.y - s.v0.y) * k });
      return;
    }
    if (s.kind === 'pan') { setView({ ...s.v0, x: s.v0.x + e.clientX - s.sx, y: s.v0.y + e.clientY - s.sy }); return; }
    if (s.kind === 'laser') { laserAt(toWorld(e)); return; }
    if (s.kind === 'rule') {
      const to = rulerSnap(s.ruler, toWorld(e), prims, 13 / viewRef.current.zoom, s.from.t);
      s.line = { x1: s.from.x, y1: s.from.y, x2: to.x, y2: to.y };
      setGuide({ ...s.line, label: cmText(Math.abs(to.t - s.from.t)), snaps: [s.from, to].filter((p) => p.snapped) });
      return;
    }
    if (s.kind === 'ray') {
      const w = toWorld(e);
      const mm = CM / 10;
      const r = Math.round(Math.hypot(w.x - s.at.x, w.y - s.at.y) / mm) * mm;
      const deg = Math.round(protractorAngle(s.at, w)) % 360;
      const end = polar(s.at.x, s.at.y, r, s.at.angle - deg);
      s.deg = deg;
      s.line = { x1: s.at.x, y1: s.at.y, x2: end.x, y2: end.y };
      setGuide({ ...s.line, label: `${deg}°`, snaps: [] });
      return;
    }
    const evs = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e];
    if (s.kind === 'ink') {
      for (const ev of evs) {
        const w = toWorld(ev);
        s.stroke.points.push([w.x, w.y, ev.pointerType === 'mouse' ? 0.5 : ev.pressure || 0.5, Math.round(ev.timeStamp - s.t0)]);
      }
      drawLive();
      if (Math.hypot(e.clientX - s.anchor.x, e.clientY - s.anchor.y) > HOLD_STILL) {
        // Moving on after a hold cancels the offered shape and keeps writing.
        s.anchor = { x: e.clientX, y: e.clientY };
        if (s.ghost) { s.ghost = null; setGhost(null); }
        armHold();
      }
    } else if (s.kind === 'erase') {
      for (const ev of evs) eraseAt(toWorld(ev));
    } else if (s.kind === 'marquee') {
      const w = toWorld(e);
      setMarquee({ x: Math.min(s.start.x, w.x), y: Math.min(s.start.y, w.y), w: Math.abs(w.x - s.start.x), h: Math.abs(w.y - s.start.y) });
    } else if (s.kind === 'move') {
      const w = toWorld(e);
      setDrag((d) => ({ ...d, dx: w.x - s.start.x, dy: w.y - s.start.y }));
    } else if (s.kind === 'scale') {
      const w = toWorld(e);
      const b = s.bounds;
      const sx = Math.max(0.05, (w.x - b.x) / b.w), sy = Math.max(0.05, (w.y - b.y) / b.h);
      const k = e.shiftKey ? null : Math.max(sx, sy);
      setDrag({ scale: true, dx: 0, dy: 0, sx: k ?? sx, sy: k ?? sy, ox: b.x, oy: b.y });
    }
  };

  const onPointerUp = (e) => {
    ptrs.current.delete(e.pointerId);
    const s = g.current;
    if (!s) return;
    if (s.kind === 'pinch') { if (ptrs.current.size === 0) g.current = null; return; }
    g.current = null;
    if (s.kind === 'laser') { if (e.pointerType === 'touch') laserHide(600); return; }
    if (s.kind === 'rule' || s.kind === 'ray') { setGuide(null); if (e.type !== 'pointercancel') finishGuided(s); return; }
    if (s.kind === 'ink') finishInk(s, e.type === 'pointercancel');
    else if (s.kind === 'erase') {
      if (s.ids.size) apply(removeOp(paneId, page, objects, [...s.ids]));
      setErasing(new Set());
    } else if (s.kind === 'marquee') {
      setMarquee((m) => {
        if (m && (m.w > 2 || m.h > 2)) setSelection(objects.filter((o) => inRect(o, m)).map((o) => o.id));
        return null;
      });
    } else if ((s.kind === 'move' || s.kind === 'scale') && drag) {
      // A tap that slips a pixel or two is still a tap.
      const slip = selected.every(isBlock) && !drag.scale && Math.hypot(drag.dx, drag.dy) * viewRef.current.zoom < 4;
      const moved = !slip && (drag.dx || drag.dy || drag.sx !== 1 || drag.sy !== 1);
      if (slip && !readOnly) tapped();
      if (moved) {
        // Columns restack and lines follow in the same step.
        const change = settle(objects, moving.map((o) => transformObject(o, drag)));
        if (change.after.length) apply({ kind: 'update', pane: paneId, page, ...change });
      }
      setDrag(null);
    }
  };

  // A line drawn with an instrument is exact. With Write measurements on, its length or angle is
  // written beside it as ordinary text, in the same undo step.
  const shapeOf = (shape) => ({ id: uid('sh'), type: 'shape', shape, color: toolRef.current.color, width: Math.max(2, toolRef.current.width * 0.8) });
  const label = (x, y, text, size = 20) => ({ id: uid('t'), type: 'text', x: x - text.length * size * 0.28, y: y + size * 0.35, text, size, color: toolRef.current.color, font: 'sans' });
  const finishGuided = (s) => {
    const l = s.line;
    if (!l || Math.hypot(l.x2 - l.x1, l.y2 - l.y1) < 3) return;
    const add = [shapeOf({ kind: 'line', ...l })];
    if (kit.labels && s.kind === 'rule') {
      // On the open side of the ruler, clear of the line at any slope and of other writing.
      const text = cmText(Math.hypot(l.x2 - l.x1, l.y2 - l.y1));
      const wide = text.length * 5.6;
      const away = 14 + Math.abs(Math.cos((s.ruler.angle * Math.PI) / 180)) * 8 + Math.abs(Math.sin((s.ruler.angle * Math.PI) / 180)) * wide;
      const spot = (f) => polar(l.x1 + (l.x2 - l.x1) * f, l.y1 + (l.y2 - l.y1) * f, away, s.ruler.angle - 90);
      const taken = objects.filter((o) => o.type === 'text' || o.type === 'math').map((o) => unionBounds([o]));
      const p = [0.5, 0.3, 0.7, 0.2, 0.8].map(spot).find((q) => !taken.some((b) => q.x + wide > b.x && q.x - wide < b.x + b.w && q.y + 12 > b.y && q.y - 12 < b.y + b.h)) || spot(0.5);
      add.push(label(p.x, p.y, text));
    } else if (kit.labels && s.deg > 0) {
      const p = polar(s.at.x, s.at.y, s.deg < 30 ? 92 : 66, s.at.angle - s.deg / 2);
      add.push({ ...shapeOf({ kind: 'arc', cx: s.at.x, cy: s.at.y, r: 40, start: norm360(s.at.angle), sweep: -s.deg }), width: 2 }, label(p.x, p.y, `${s.deg}°`));
    }
    apply({ kind: 'add', pane: paneId, page, objects: add });
  };

  const finishInk = (s, cancelled) => {
    clearHold();
    live.current.setAttribute('d', '');
    const ghostShape = s.ghost;
    setGhost(null);
    report.current.onLiveInk?.(null, s.stroke.id);
    if (cancelled || !s.stroke.points.length) return;
    const stroke = s.stroke;
    const t = toolRef.current;
    apply({ kind: 'add', pane: paneId, page, objects: [stroke] });
    let res = ghostShape;
    if (!res && t.tool === 'shapes') {
      res = detectShape(stroke.points.map(([x, y]) => ({ x, y })), { scale: viewRef.current.zoom });
      if (!res || res.confidence < SNAP_CONFIDENCE * 0.9) { toast?.('Not recognised as a shape, kept as drawn'); return; }
    }
    if (res) {
      // Replacing in a second step means one Undo brings the original stroke back.
      const shape = { id: uid('sh'), type: 'shape', shape: res.shape, color: stroke.color, width: Math.max(2, stroke.width * 0.8), raw: stroke };
      apply({ kind: 'replace', pane: paneId, page, remove: [stroke.id], add: [shape] });
      if (res.shape.kind === 'line') recentLines.current = [...recentLines.current.filter((l) => Date.now() - l.at < 4000), { id: shape.id, at: Date.now() }];
      toast?.(`${res.label} straightened`, { label: 'Keep original', run: () => undo(paneId) });
      return;
    }
    // Two-stroke arrow: a small V drawn at the end of a recent straight line.
    if (t.autoShape !== 'off' && stroke.tool !== 'highlighter') {
      const fresh = recentLines.current.filter((l) => Date.now() - l.at < 4000);
      const lines = objects.filter((o) => o.type === 'shape' && o.shape.kind === 'line' && fresh.some((l) => l.id === o.id)).map((o) => ({ id: o.id, ...o.shape }));
      const head = lines.length && detectArrowHead(stroke.points.map(([x, y]) => ({ x, y })), lines, { scale: viewRef.current.zoom });
      if (head) {
        const line = objects.find((o) => o.id === head.lineId);
        const arrow = { ...line, id: uid('sh'), shape: { ...line.shape, kind: 'arrow', head: head.end } };
        apply({ kind: 'replace', pane: paneId, page, remove: [line.id, stroke.id], add: [arrow] });
        recentLines.current = [];
        toast?.('Arrow joined', { label: 'Keep original', run: () => undo(paneId) });
      }
    }
  };

  const commitText = useCallback(() => {
    setEditing((ed) => {
      if (!ed) return null;
      const text = ed.text.replace(/\s+$/, '');
      if (ed.block) {
        const now = objects.find((o) => o.id === ed.id);
        const next = now && (now.type === 'zone' ? { ...now, title: text.replace(/\s+/g, ' ').slice(0, 120) } : fitCard({ ...now, text: text.slice(0, 2000) }, now.kind === 'node' || !now.text ? now.h : Math.min(now.h, 56)));
        const change = next && settle(objects, [next]);
        if (change?.after.length) apply({ kind: 'update', pane: paneId, page, ...change });
        return null;
      }
      const obj = { id: ed.id, type: 'text', x: ed.x, y: ed.y, text, size: ed.size, color: ed.color, font: ed.font };
      if (ed.existing) {
        if (!text) apply({ kind: 'remove', pane: paneId, page, ids: [ed.id] });
        else if (text !== ed.existing.text) apply({ kind: 'update', pane: paneId, page, before: [ed.existing], after: [obj] });
      } else if (text) apply({ kind: 'add', pane: paneId, page, objects: [obj] });
      return null;
    });
  }, [apply, paneId, page, objects]);

  const startScale = (e) => {
    e.stopPropagation();
    host.current.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    const b = unionBounds(selected);
    g.current = { kind: 'scale', bounds: b };
    setDrag({ scale: true, dx: 0, dy: 0, sx: 1, sy: 1, ox: b.x, oy: b.y });
  };

  // ---------- keyboard ----------
  // With the board itself focused: N steps through what is on it, the arrow keys move what is
  // selected (or the page), + and - resize it (or zoom), Enter writes, edits or places a shape.
  const bringIntoView = (o) => {
    const b = unionBounds([o]), at = viewRef.current, w = host.current.clientWidth, h = host.current.clientHeight;
    const x = at.x + b.x * at.zoom, y = at.y + b.y * at.zoom;
    if (x >= 0 && y >= 0 && x + b.w * at.zoom <= w && y + b.h * at.zoom <= h) return;
    setView({ ...at, x: w / 2 - (b.x + b.w / 2) * at.zoom, y: h / 2 - (b.y + b.h / 2) * at.zoom });
  };
  const change = (list, merge) => { const c = settle(objects, list); if (c.after.length) apply({ kind: 'update', pane: paneId, page, ...c }, { merge }); };
  const editOne = (o) => {
    if (o.type === 'text') setEditing({ id: o.id, x: o.x, y: o.y, text: o.text, size: o.size, color: o.color, font: o.font, existing: o });
    else if (o.type === 'card' || o.type === 'zone') editBlock(o);
    else if (o.type === 'math') openMaths('equation');
    else if (o.type === 'graph') openMaths('graph');
  };
  // The first line of the view that nothing stands on.
  const freeSpot = (h) => {
    const at = viewRef.current, x = (48 - at.x) / at.zoom;
    let y = (72 - at.y) / at.zoom;
    const taken = objects.map((o) => unionBounds([o])).filter((b) => b.x < x + 400 && b.x + b.w > x).sort((a, b) => a.y - b.y);
    for (const b of taken) if (b.y < y + h && b.y + b.h > y) y = b.y + b.h + 12;
    return { x, y };
  };
  const onBoardKey = (e) => {
    if (e.target !== host.current || e.altKey) return;
    const t = tool.tool, step = e.shiftKey ? 1 : 10;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'a' && !readOnly) {
      e.preventDefault();
      setTool?.({ tool: 'select' }); setSelection(objects.map((o) => o.id)); setSaid(`${objects.length} selected`);
      return;
    }
    if (mod) return;
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.key.toLowerCase() === 'n') {
      e.preventDefault();
      if (!objects.length) { setSaid('Nothing on this page yet'); return; }
      const i = objects.findIndex((o) => o.id === selection[0]), n = objects.length;
      const to = e.shiftKey ? (i <= 0 ? n - 1 : i - 1) : (i + 1) % n;
      if (!readOnly) setTool?.({ tool: 'select' });
      setSelection([objects[to].id]);
      bringIntoView(objects[to]);
      setSaid(`${describeObject(objects[to])}. ${to + 1} of ${n}`);
    } else if (arrow) {
      e.preventDefault();
      if (selected.length && t === 'select' && !readOnly) change(carried(objects, selection).map((o) => transformObject(o, { dx: arrow[0] * step, dy: arrow[1] * step })), `move ${selection.join()}`);
      else setView({ ...viewRef.current, x: viewRef.current.x - arrow[0] * 60, y: viewRef.current.y - arrow[1] * 60 });
    } else if (['+', '=', '-', '_'].includes(e.key)) {
      e.preventDefault();
      const k = e.key === '+' || e.key === '=' ? 1.1 : 1 / 1.1;
      if (selected.length && t === 'select' && !readOnly) { const b = unionBounds(selected); change(selected.filter((o) => o.type !== 'link').map((o) => transformObject(o, { sx: k, sy: k, ox: b.x, oy: b.y })), `size ${selection.join()}`); }
      else zoomAt(host.current.clientWidth / 2, host.current.clientHeight / 2, k * k);
    } else if (e.key === 'Enter' && !readOnly) {
      e.preventDefault();
      if (t === 'select' && selected.length === 1) editOne(selected[0]);
      else if (t === 'text') { const p = freeSpot(tool.textSize * 1.4); setEditing({ id: uid('t'), x: p.x, y: p.y + tool.textSize * 0.8, text: '', size: tool.textSize, color: tool.color, font: tool.font }); }
      else if (t === 'shapes') {
        const p = freeSpot(140), kind = e.shiftKey ? 'ellipse' : 'rect';
        const shape = { id: uid('sh'), type: 'shape', shape: kind === 'rect' ? { kind, cx: p.x + 110, cy: p.y + 70, w: 220, h: 140, angle: 0 } : { kind, cx: p.x + 110, cy: p.y + 70, rx: 110, ry: 70, angle: 0 }, color: tool.color, width: Math.max(2, tool.width * 0.8) };
        apply({ kind: 'add', pane: paneId, page, objects: [shape] });
        setTool?.({ tool: 'select' }); setSelection([shape.id]);
        setSaid(`${describeObject(shape)} added. The arrow keys move it, plus and minus resize it.`);
      }
    }
  };

  const v = view;
  // What moves: the selection, and whatever stands in a selected column.
  const moving = !drag ? [] : drag.scale ? selected.filter((o) => o.type !== 'link') : carried(objects, selection);
  const shifted = moving.map((o) => transformObject(o, drag));
  const lines = drag ? follow(objects, shifted) : [];
  const lifted = drag ? [...moving, ...lines].map((o) => o.id) : null;
  const pattern = PAPER[paper];
  const selBounds = unionBounds(drag ? shifted.filter((o) => selection.includes(o.id)) : selected);
  const cursor = { pen: 'crosshair', highlighter: 'crosshair', shapes: 'crosshair', eraser: 'cell', select: 'default', text: 'text', hand: 'grab', laser: 'none' }[tool.tool] || 'default';

  return (
    <div ref={host} className="surface" tabIndex={0} role="application" aria-roledescription="board" aria-label={`Board surface, ${objects.length} item${objects.length === 1 ? '' : 's'}`} aria-describedby={`keys-${paneId}`} onKeyDown={onBoardKey} style={{ cursor: tool.spaceHeld ? 'grab' : cursor }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onPointerLeave={(e) => { if (toolRef.current.tool === 'laser' && !ptrs.current.has(e.pointerId)) laserHide(300); }}
      onContextMenu={(e) => e.preventDefault()} data-pane={paneId}>
      <span id={`keys-${paneId}`} className="sr-only">N goes to the next item, Enter edits it or writes, the arrow keys move it. Press the question mark for every key.</span>
      <span className="sr-only" role="status">{said}</span>
      {underlay && (
        <div className="underlay" style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.zoom})`, width: contentSize?.width, height: contentSize?.height }}>
          {underlay}
        </div>
      )}
      <svg className="ink" width="100%" height="100%">
        {pattern && (
          <defs>
            <pattern id={`paper-${paneId}`} width={pattern.size} height={pattern.h || pattern.size} patternUnits="userSpaceOnUse"
              patternTransform={`translate(${v.x} ${v.y}) scale(${v.zoom})`} dangerouslySetInnerHTML={{ __html: pattern.el(paper === 'ruled' ? '#cfdaf0' : '#c3cde0') }} />
          </defs>
        )}
        {pattern && <rect width="100%" height="100%" fill={`url(#paper-${paneId})`} />}
        <g transform={`translate(${v.x} ${v.y}) scale(${v.zoom})`}>
          <Objects objects={objects} hidden={erasing} moving={lifted} mediaUrl={mediaUrl} editingId={editing?.id} />
          {drag && [...shifted, ...lines].map((o) => <ObjectEl key={o.id} o={o} mediaUrl={mediaUrl} />)}
          <path ref={live} className="live" />
          <g ref={laserEl} className="laser" style={{ display: 'none' }} pointerEvents="none" data-testid="local-laser">
            <circle r={13 / v.zoom} fill="#e5162b" fillOpacity="0.28" />
            <circle r={5.5 / v.zoom} fill="#e5162b" />
            <circle r={2 / v.zoom} fill="#fff" fillOpacity="0.85" />
          </g>
          {kitHere && (
            <Instruments kit={kit} setKit={(k, val) => setKit({ [k]: val })} zoom={v.zoom} prims={prims}
              frame={host.current && { x: -v.x / v.zoom, y: -v.y / v.zoom, w: host.current.clientWidth / v.zoom, h: host.current.clientHeight / v.zoom }} toWorld={toWorld} color={tool.color} width={Math.max(2, tool.width * 0.8)}
              onArc={(shape) => apply({ kind: 'add', pane: paneId, page, objects: [shapeOf(shape)] })} />
          )}
          {guide && <Guide g={guide} z={v.zoom} color={tool.color} width={Math.max(2, tool.width * 0.8)} />}
          {ghost && <GhostShape res={ghost} width={tool.width} />}
          {marquee && <rect className="marquee" x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h} strokeWidth={1 / v.zoom} />}
          {selBounds && tool.tool === 'select' && (
            <g className="selection">
              <rect x={selBounds.x - 6 / v.zoom} y={selBounds.y - 6 / v.zoom} width={selBounds.w + 12 / v.zoom} height={selBounds.h + 12 / v.zoom} strokeWidth={1.5 / v.zoom} strokeDasharray={`${6 / v.zoom} ${4 / v.zoom}`} />
              <rect className="handle" x={selBounds.x + selBounds.w + 6 / v.zoom - 9 / v.zoom} y={selBounds.y + selBounds.h + 6 / v.zoom - 9 / v.zoom} width={18 / v.zoom} height={18 / v.zoom} rx={4 / v.zoom}
                strokeWidth={2 / v.zoom} onPointerDown={startScale} />
              {/* A fingertip needs more room than the square it aims at: 48 px, mostly outside the selection. */}
              <rect x={selBounds.x + selBounds.w} y={selBounds.y + selBounds.h} width={48 / v.zoom} height={48 / v.zoom} fill="transparent" stroke="none" className="handle-reach" onPointerDown={startScale} />
            </g>
          )}
        </g>
      </svg>
      {ghost && <div className="ghost-label" role="status">{ghost.label} · lift to snap</div>}
      {selected.length === 1 && selected[0].type === 'graph' && !drag && !readOnly && tool.tool === 'select' && (
        <GraphScrub key={selected[0].id} graph={selected[0]} view={v} height={host.current?.clientHeight || 0} onEdit={() => openMaths('graph')}
          change={(next, merge) => { const now = objects.find((o) => o.id === next.id); if (now) apply({ kind: 'update', pane: paneId, page, before: [now], after: [next] }, { merge }); }} />
      )}
      {linking && <div className="link-hint" role="status">Choose the card to connect to<button className="btn" onPointerDown={(e) => e.stopPropagation()} onClick={() => setLinking(null)}>Cancel</button></div>}
      {selected.length > 0 && selected.every(isBlock) && !drag && !marquee && !editing && !linking && !readOnly && tool.tool === 'select' && (
        <BlockBar selected={selected} objects={objects} view={v} width={host.current?.clientWidth || 0} height={host.current?.clientHeight || 0} pane={paneId} page={page} apply={apply} select={setSelection} edit={editBlock} startLink={setLinking} />
      )}
      {editing && (
        <textarea className={`text-editor${editing.block ? ' in-card' : ''}`} autoFocus onFocus={(e) => { if (editing.block) e.target.select(); }} value={editing.text} aria-label="Text on board"
          style={{ left: v.x + editing.x * v.zoom, top: v.y + (editing.y - editing.size) * v.zoom, fontSize: editing.size * v.zoom, ...(editing.block ? { width: editing.w * v.zoom, height: editing.h * v.zoom } : {}), color: editing.color, fontFamily: editing.font === 'sans' ? 'var(--font)' : 'var(--hand)' }}
          onChange={(e) => setEditing({ ...editing, text: e.target.value })}
          onPointerDown={(e) => e.stopPropagation()}
          onBlur={commitText}
          onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey || editing.line))) { e.preventDefault(); commitText(); host.current.focus({ preventScroll: true }); } e.stopPropagation(); }} />
      )}
    </div>
  );
}

function Objects({ objects, hidden, moving, mediaUrl, editingId }) {
  return objects.map((o) => (hidden.has(o.id) || moving?.includes(o.id) || o.id === editingId ? null : <ObjectEl key={o.id} o={o} mediaUrl={mediaUrl} />));
}

export function ObjectEl({ o, mediaUrl }) {
  if (o.type === 'stroke') {
    return <path d={strokePath(o)} fill={o.color} fillOpacity={o.opacity} style={o.tool === 'highlighter' ? { mixBlendMode: 'multiply' } : undefined} />;
  }
  if (o.type === 'shape') {
    const s = shapeSvg(o);
    const common = { fill: 'none', stroke: o.color, strokeWidth: o.width, strokeLinecap: 'round', strokeLinejoin: 'round' };
    return s.ellipse ? <ellipse {...s.ellipse} {...common} /> : <path d={s.d} {...common} />;
  }
  if (o.type === 'text') {
    const lines = String(o.text).split('\n');
    return (
      <text x={o.x} y={o.y} fill={o.color} fontSize={o.size} fontFamily={o.font === 'sans' ? 'Manrope, sans-serif' : 'Caveat, cursive'} fontWeight={o.font === 'sans' ? 600 : 700}>
        {lines.map((l, i) => <tspan key={i} x={o.x} dy={i ? o.size * 1.2 : 0}>{l || ' '}</tspan>)}
      </text>
    );
  }
  if (isBlock(o)) return <g data-block={o.type} data-id={o.id} dangerouslySetInnerHTML={{ __html: blockSvg(o) }} />;
  if (o.type === 'image') return <MediaImage o={o} mediaUrl={mediaUrl} />;
  if (o.type === 'math' || o.type === 'graph') return <MathsEl o={o} />;
  return null;
}

// Typeset maths and graphs; until the engine has loaded, their text stands in.
function MathsEl({ o }) {
  const ready = useMaths();
  if (!ready) return o.type === 'graph' ? <rect x={o.x} y={o.y} width={o.w} height={o.h} rx={14} fill="#fff" stroke="#ced7e7" /> : <text x={o.x} y={o.y + o.h * 0.75} fill={o.color} fontSize={o.size * 0.8} fontFamily="Manrope, sans-serif">{o.src}</text>;
  return <g data-maths={o.type} data-mark={o.mark} aria-label={o.type === 'math' ? o.src : o.fns.map((f) => f.src).join(', ')} role="img" dangerouslySetInnerHTML={{ __html: mathsSvg(o) }} />;
}

function MediaImage({ o, mediaUrl }) {
  const [url, setUrl] = useState(null);
  useEffect(() => { let alive = true; mediaUrl?.(o.media).then((u) => alive && setUrl(u)); return () => { alive = false; }; }, [o.media, mediaUrl]);
  return url ? <image href={url} x={o.x} y={o.y} width={o.w} height={o.h} preserveAspectRatio="none" /> : <rect x={o.x} y={o.y} width={o.w} height={o.h} fill="#eef2fa" />;
}

function GhostShape({ res, width }) {
  const s = shapeSvg({ shape: res.shape, width });
  const common = { className: 'ghost', strokeWidth: Math.max(2, width) };
  return s.ellipse ? <ellipse {...s.ellipse} {...common} /> : <path d={s.d} {...common} />;
}
