// The interactive writing surface shared by whiteboard, PDF and image panes. Ink is captured in
// pane (world) coordinates with coalesced pointer samples and drawn live by updating SVG paths
// directly, outside React, for low latency. Every pen or finger that writes or erases has a
// gesture of its own, so several people can write at once and nobody's stroke depends on another
// pointer. Everything else (pan, pinch, select, instruments) is one gesture at a time. Touch is
// navigation once a pen has been seen, and is ignored as a palm while a pen writes or hovers.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from 'react';
import { uid, transformObject } from '@shared/board-model.js';
import { inkOn, onPaper } from '@shared/paper.js';
import { describeObject } from '@shared/describe.js';
import { detectShape, detectNamed, detectArrowHead, shapeLines, linesPath, SNAP_CONFIDENCE } from '@shared/shapes.js';
import { formFrom, formAt, isForm } from '@shared/forms.js';
import { strokePath, strokeOutline, outlineToPath, shapeSvg, hits, inRect, unionBounds, paperArt } from './ink.js';
import { reach } from '../lib/display.js';
import { hasWritten, secondTouch, placeAt, restingTouch } from '@shared/touch.js';
import { useTogether, startTogether, stopTogether, setRoom, roomFor, placesShown } from './together.js';
import { Places } from './Together.jsx';
import { Icon } from '../ui/icons.jsx';
import { reportSelection, requestSelection, useSelectionRequest, openMaths, chooseTool, askPart } from './selection.js';
import { useMaths, mathsSvg } from '../maths/render.js';
import { useKit, setKit, kitOut } from '../maths/kit.js';
import Instruments, { Guide } from '../maths/Instruments.jsx';
import GraphScrub from '../maths/GraphScrub.jsx';
import { CM } from '@shared/units.js';
import { isBlock, blockSvg, carried, follow, settle, fitCard, route, TINTS } from '@shared/cards.js';
import { BlockBar, removeOp } from './Blocks.jsx';
import { TextEditor, TextBar, formatObject, styleOf, compose, openParas, facesFor } from './RichText.jsx';
import PickBar from './PickBar.jsx';
import { richSvg, familyOf } from '@shared/rich.js';
import { primitives, nearRulerEdge, rulerSnap, protractorAngle, polar, cmText, norm360 } from '@shared/geometry.js';

const HOLD_MS = 450;
const HOLD_STILL = 4; // screen px
const PLACE_PEN_MS = 15000; // a place where a pen was used this recently is written in with a pen
const PALM_MS = 300; // a touch this soon after the pen was near is the hand that holds it
const INKS = new Set(['pen', 'highlighter', 'shapes', 'eraser']);
let penSeen = false;
let offered = false; // places of their own are offered once to people who write together

export const ZOOM = { min: 0.2, max: 6 };

export default function Surface({
  paneId, page, objects, view, setView, tool: chosen, apply, paper, underlay, contentSize,
  active, onActivate, toast, mediaUrl, readOnly, onLiveInk, onLaser, setTool = chooseTool, sharable = false, onPage,
}) {
  // On a dark board the pens write in chalk: what is chosen is the pen, what is written its colour here.
  const art = paperArt(paper), dark = art.dark && !contentSize;
  const tool = useMemo(() => ({ ...chosen, color: inkOn(chosen.color, dark) }), [chosen, dark]);
  const host = useRef(null);
  const live = useRef(null);
  const ptrs = useRef(new Map());
  const g = useRef(null); // the one gesture in progress that is not writing: pan, pinch, select…
  const writers = useRef(new Map()); // pointer id → its stroke or its erasing
  const penAt = useRef(0); // when a pen last touched or hovered over this surface
  const penSpot = useRef({ x: 0, y: 0 }); // and where
  const viewRef = useRef(view);
  viewRef.current = view;
  const [ghosts, setGhosts] = useState([]); // shapes offered, one per writer who holds still
  const [erasing, setErasing] = useState(() => new Set());
  const [selection, setSelection] = useState([]);
  const [marquee, setMarquee] = useState(null);
  const [drag, setDrag] = useState(null); // live transform of the selection
  const [editing, showEditing] = useState(null); // text being typed
  const editingRef = useRef(null);
  const setEditing = (ed) => { editingRef.current = typeof ed === 'function' ? ed(editingRef.current) : ed; showEditing(editingRef.current); };
  const written = useRef(null); // gives the text as it stands in the editor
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

  // Writing together: the places, when they are out on this pane.
  const together = useTogether();
  const shared = sharable && !readOnly && together.pane === paneId;
  const places = placesShown(together);
  const penPlaces = useRef(new Map()); // place → when a pen was last used there
  const done = useRef(new Map()); // place → how to take back what was written there, newest last
  const laidOut = useRef('');
  if (laidOut.current !== `${shared} ${places} ${page}`) { laidOut.current = `${shared} ${places} ${page}`; done.current = new Map(); penPlaces.current = new Map(); }
  // A whiteboard that is locked meanwhile has no places left to write in.
  useEffect(() => { if (sharable && readOnly && together.pane === paneId) stopTogether(); }, [sharable, readOnly, together.pane, paneId]);
  useLayoutEffect(() => {
    if (!shared) return undefined;
    const fit = () => {
      const n = roomFor(host.current.clientWidth);
      if (n < 2) { stopTogether(); toast?.('This whiteboard is too narrow for places side by side'); } else setRoom(n);
    };
    fit();
    const seen = new ResizeObserver(fit);
    seen.observe(host.current);
    return () => seen.disconnect();
  }, [shared]); // eslint-disable-line react-hooks/exhaustive-deps
  const placeOf = (e) => { const r = host.current.getBoundingClientRect(); return placeAt(e.clientX - r.left, r.width, places); };
  // An edit made in a place is remembered there, besides the board's own undo.
  const put = (place, op) => {
    const inv = apply(op);
    if (place === null || !inv) return;
    done.current.set(place, [...(done.current.get(place) || []), inv].slice(-100));
  };
  // What is left to take back, now that others may have erased or undone some of it.
  const still = (inv) => {
    const has = (id) => objects.some((o) => o.id === id);
    if (inv.kind === 'remove') { const ids = inv.ids.filter(has); return ids.length ? { ...inv, ids } : null; }
    if (inv.kind === 'replace') return inv.remove.every(has) ? inv : null;
    if (inv.kind === 'restore') { const items = inv.items.filter((x) => !has(x.object.id)); return items.length ? { ...inv, items } : null; }
    if (inv.kind === 'batch') { const ops = inv.ops.map((o) => (o.kind === 'update' ? o : still(o))); return ops.every(Boolean) ? { ...inv, ops } : null; }
    return null;
  };
  const undoPlace = (i) => {
    const list = done.current.get(i) || [];
    while (list.length) { const op = still(list.pop()); if (op) { apply(op); return; } }
  };
  // A touch on the strip of a place is a palm while somebody writes there, or right beside a pen.
  const palmOnStrip = (i, e) => e.pointerType === 'touch' && (takenPlace(i)
    || (Date.now() - penAt.current < PALM_MS && Math.hypot(e.clientX - penSpot.current.x, e.clientY - penSpot.current.y) < reach().palm));
  const takenPlace = (i) => g.current?.place === i || [...writers.current.values()].some((s) => s.place === i);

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

  const clearHold = (s) => clearTimeout(s.holdTimer);
  const setGhost = (s, res) => { s.ghost = res; setGhosts((list) => [...list.filter((x) => x.id !== s.stroke.id), ...(res ? [{ id: s.stroke.id, res }] : [])]); };

  const drawLive = (s) => {
    if (s.form) {
      const lines = shapeLines(s.shape, s.width);
      s.el.setAttribute('d', linesPath(lines));
      report.current.onLiveInk?.({ ...s.stroke, points: lines[0].map(([x, y]) => [x, y, 0.5, 0]) });
      return;
    }
    s.el.setAttribute('d', outlineToPath(strokeOutline(s.stroke, { last: false })));
    report.current.onLiveInk?.(s.stroke);
  };

  const armHold = (s) => {
    clearHold(s);
    if (s.form || s.tool.autoShape !== 'hold' || s.tool.tool === 'highlighter') return;
    s.holdTimer = setTimeout(() => {
      if (writers.current.get(s.pid) !== s) return;
      const res = detectShape(s.stroke.points.map(([x, y]) => ({ x, y })), { scale: viewRef.current.zoom });
      if (res && res.confidence >= SNAP_CONFIDENCE) setGhost(s, res);
    }, HOLD_MS);
  };

  // ---------- writers ----------
  const offerPlaces = () => {
    if (offered || shared || !sharable || !writers.current.size || !toast || roomFor(host.current.clientWidth) < 2) return;
    offered = true;
    toast('Two people are writing', { label: 'Give each a colour', run: () => startTogether(paneId) }, 9000);
  };
  const startInk = (e, w, t, place) => {
    offerPlaces();
    const hl = t.tool === 'highlighter';
    const stroke = {
      id: uid('s'), type: 'stroke', tool: hl ? 'highlighter' : t.penKind || 'pen',
      color: t.color, width: hl ? t.highlightWidth : t.width, opacity: hl ? 0.35 : t.opacity,
      points: [[w.x, w.y, e.pointerType === 'mouse' ? 0.5 : e.pressure || 0.5, 0]],
    };
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    el.setAttribute('class', 'live');
    // A shape that was chosen is drawn as itself from where the pen lands to where it is now.
    const form = t.tool === 'shapes' && isForm(t.form) ? t.form : null, width = Math.max(2, t.width * 0.8);
    if (form) for (const [k, v] of Object.entries({ fill: 'none', stroke: t.color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) el.setAttribute(k, v);
    else { el.setAttribute('fill', stroke.color); el.setAttribute('fill-opacity', stroke.opacity); }
    el.style.mixBlendMode = hl && !dark ? 'multiply' : 'normal';
    live.current.append(el);
    // The tool and the page are those the stroke began with, whatever someone else changes meanwhile.
    const s = { kind: 'ink', pid: e.pointerId, type: e.pointerType, page, place, tool: t, stroke, el, form, width, start: w, shape: form && formFrom(form, w, w), t0: e.timeStamp, at: Date.now(), travelled: 0, anchor: { x: e.clientX, y: e.clientY }, from: { x: e.clientX, y: e.clientY } };
    writers.current.set(s.pid, s);
    drawLive(s);
    armHold(s);
  };
  const startErase = (e, w, place) => {
    const s = { kind: 'erase', pid: e.pointerId, type: e.pointerType, page, place, ids: new Set(), at: Date.now(), travelled: 0, from: { x: e.clientX, y: e.clientY } };
    writers.current.set(s.pid, s);
    eraseAt(s, w);
  };
  const showErasing = () => setErasing(new Set([...writers.current.values()].flatMap((s) => (s.kind === 'erase' ? [...s.ids] : []))));
  // Ends one writer and leaves the others writing.
  const endWriter = (s, cancelled) => {
    writers.current.delete(s.pid);
    if (s.kind === 'ink') { finishInk(s, cancelled); return; }
    const ids = cancelled ? [] : [...s.ids].filter((id) => objects.some((o) => o.id === id));
    if (ids.length) put(s.place, removeOp(paneId, s.page, objects, ids));
    showErasing();
  };
  // The page was turned by someone else: what was being written stays on the page it was written on.
  useEffect(() => {
    for (const s of [...writers.current.values()]) if (s.page !== page) { endWriter(s, s.kind === 'erase'); const p = ptrs.current.get(s.pid); if (p) p.idle = true; }
  }, [page]); // eslint-disable-line react-hooks/exhaustive-deps

  // Drops the pan, pinch, selection move or measurement in progress, as if it had not begun.
  const dropMain = () => {
    if (!g.current) return;
    if (g.current.kind === 'laser') laserHide();
    g.current = null;
    setDrag(null); setMarquee(null); setGuide(null);
  };
  const nearestWriter = (x, y, type) => [...writers.current.values()].filter((s) => !type || s.type === type)
    .map((s) => { const p = ptrs.current.get(s.pid) || s.from; return { s, d: Math.hypot(p.x - x, p.y - y) }; }).sort((a, b) => a.d - b.d)[0];
  // What a finger that lands beside other fingers means. Returns true when it has been dealt with.
  const anotherTouch = (e, me, others, inks) => {
    // A line along the ruler or from the protractor is writing too, though it is not a stroke.
    const exact = ['rule', 'ray'].includes(g.current?.kind) ? g.current : null;
    let partner = others[0];
    if (exact) {
      const at = ptrs.current.get(exact.pid);
      const verdict = secondTouch({ distance: Math.hypot(at.x - me.x, at.y - me.y), written: !!exact.line, writers: writers.current.size + 1, reach: reach() });
      if (verdict === 'write' && inks) return false;
      if (verdict !== 'pinch') { me.idle = true; return true; }
    }
    const near = nearestWriter(e.clientX, e.clientY, 'touch');
    if (near) {
      const s = near.s;
      const verdict = g.current ? 'ignore' : secondTouch({ distance: near.d, written: hasWritten(Date.now() - s.at, s.travelled), writers: writers.current.size, reach: reach() });
      if (verdict === 'write' && inks) return false;
      if (verdict !== 'pinch') { me.idle = true; return true; }
      endWriter(s, true);
      partner = ptrs.current.get(s.pid);
    } else if (writers.current.size) { me.idle = true; return true; }
    const now = g.current;
    if (now?.kind === 'pinch') {
      const still = now.ids.filter((id) => ptrs.current.has(id));
      if (still.length === 2) { me.idle = true; return true; }
      partner = ptrs.current.get(still[0]) || partner;
    }
    dropMain();
    const r = host.current.getBoundingClientRect(), a = partner, b = me;
    g.current = { kind: 'pinch', ids: [a.id, b.id], d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), c0: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top }, v0: { ...viewRef.current } };
    return true;
  };

  // Writing together: whether this touch is a palm or a spare finger. A pen that lands sends the
  // hand that came before it away.
  const notWriting = (e, me, at) => {
    const now = Date.now(), all = [...writers.current.values()], far = (p) => Math.hypot(p.x - me.x, p.y - me.y);
    if (me.type === 'touch') {
      const pens = all.filter((s) => s.type === 'pen').map((s) => far(ptrs.current.get(s.pid) || s.from));
      if (now - penAt.current < PALM_MS) pens.push(far(penSpot.current));
      const near = nearestWriter(me.x, me.y, 'touch');
      return restingTouch({ pen: Math.min(...pens, Infinity), finger: near?.s.place === at ? undefined : near?.d, penPlace: now - (penPlaces.current.get(at) || 0) < PLACE_PEN_MS, taken: takenPlace(at), reach: reach() });
    }
    if (me.type === 'pen') {
      penPlaces.current.set(at, now);
      for (const s of all) if (s.type === 'touch' && (s.place === at || far(ptrs.current.get(s.pid) || s.from) < reach().palm * 0.43)) { endWriter(s, true); const p = ptrs.current.get(s.pid); if (p) p.idle = true; }
    }
    return false;
  };

  const onPointerDown = (e) => {
    onActivate?.();
    const pid = e.pointerId, touch = e.pointerType === 'touch', isPen = e.pointerType === 'pen';
    if (isPen) penSeen = true;
    if (e.button === 2) return;
    host.current.setPointerCapture(pid);
    // The first finger of a new touch: any older one that never said it had lifted is gone.
    if (touch && e.isPrimary) for (const [id, p] of ptrs.current) if (p.type === 'touch') { ptrs.current.delete(id); const s = writers.current.get(id); if (s) endWriter(s); }
    if (writers.current.has(pid)) endWriter(writers.current.get(pid));
    const me = { id: pid, x: e.clientX, y: e.clientY, type: e.pointerType };
    ptrs.current.set(pid, me);
    if (g.current && !(g.current.ids || [g.current.pid]).some((id) => id !== pid && ptrs.current.has(id))) dropMain();

    let t = toolRef.current;
    const rubber = isPen && !readOnly && (e.button === 5 || (e.buttons & 32) === 32);
    const inks = !readOnly && !t.spaceHeld && e.button !== 1 && INKS.has(t.tool);

    // In a place, the place's own colour or eraser is used, and the page keeps still.
    const place = shared && (inks || rubber) ? placeOf(e) : null;
    if (place !== null) {
      if (notWriting(e, me, place)) { me.idle = true; return; }
      if (inks) { const own = together.places[place]; t = { ...t, color: inkOn(own.color, dark), tool: own.erase ? 'eraser' : t.tool }; }
      if (g.current && ['pan', 'pinch'].includes(g.current.kind)) dropMain();
    }
    if (isPen) { penAt.current = Date.now(); penSpot.current = { x: e.clientX, y: e.clientY }; }

    if (place !== null) { /* settled above */ } else if (touch) {
      if (Date.now() - penAt.current < PALM_MS || [...writers.current.values()].some((s) => s.type === 'pen')) { me.idle = true; return; }
      const others = [...ptrs.current.values()].filter((p) => p.type === 'touch' && !p.idle && p !== me);
      if (others.length && anotherTouch(e, me, others, inks && !penSeen)) return;
    } else if (isPen) {
      // The palm often lands first. It stops moving the page, and what it drew goes.
      for (const p of ptrs.current.values()) {
        if (p.type !== 'touch' || p.idle) continue;
        const s = writers.current.get(p.id);
        if (s && Math.hypot(p.x - me.x, p.y - me.y) >= reach().palm) continue;
        if (s) endWriter(s, true);
        else if (g.current && (g.current.ids || [g.current.pid]).includes(p.id)) dropMain();
        p.idle = true;
      }
    }

    if (rubber) { if (editing) commitText(); startErase(e, toWorld(e), place); return; }
    // Anything but writing has the surface to itself.
    const writes = place !== null || (inks && !(touch && penSeen));
    if (!writes && (writers.current.size || g.current)) { me.idle = true; return; }
    if (t.tool === 'laser' && e.button !== 1 && !(touch && penSeen)) { g.current = { kind: 'laser', pid }; laserAt(toWorld(e)); return; }
    const navigate = e.button === 1 || t.tool === 'hand' || t.spaceHeld || (touch && penSeen && place === null) || readOnly;
    if (navigate) { g.current = { kind: 'pan', pid, sx: e.clientX, sy: e.clientY, v0: { ...viewRef.current } }; return; }
    if (editing) { commitText(); return; }

    const w = toWorld(e);
    if (kitHere && !g.current && (t.tool === 'pen' || (t.tool === 'shapes' && !t.form))) {
      const z = viewRef.current.zoom;
      // From the protractor's centre: a ray at a whole number of degrees.
      if (kit.protractor && Math.hypot(w.x - kit.protractor.x, w.y - kit.protractor.y) <= 26 / z) { g.current = { kind: 'ray', pid, place, color: t.color, at: kit.protractor }; return; }
      // Close to the ruler's edge: a straight line along it, measured from where it starts.
      if (kit.ruler && nearRulerEdge(kit.ruler, w, 20 / z)) {
        const from = rulerSnap(kit.ruler, w, prims, 13 / z);
        g.current = { kind: 'rule', pid, place, color: t.color, ruler: kit.ruler, from };
        setGuide({ x1: from.x, y1: from.y, x2: from.x, y2: from.y, label: '0.0 cm', snaps: from.snapped ? [from] : [] });
        return;
      }
    }
    if (t.tool === 'pen' || t.tool === 'highlighter' || t.tool === 'shapes') {
      startInk(e, w, t, place);
    } else if (t.tool === 'eraser') {
      startErase(e, w, place);
    } else if (t.tool === 'select' && linking) {
      const a = objects.find((o) => o.id === linking), z = [...objects].reverse().find((o) => o.type === 'card' && o.id !== linking && hits(o, w.x, w.y, 4 / viewRef.current.zoom));
      setLinking(null);
      if (!a || !z) return;
      if (objects.some((o) => o.type === 'link' && [o.from, o.to].includes(a.id) && [o.from, o.to].includes(z.id))) { toast?.('Those two are already connected'); return; }
      apply({ kind: 'add', pane: paneId, page, objects: [route({ id: uid('l'), type: 'link', from: a.id, to: z.id, side: 'v', x1: 0, y1: 0, x2: 0, y2: 0, color: '#8FA3CC', width: 2.5, arrow: true }, a, z)] });
    } else if (t.tool === 'select') {
      const b = selected.length === 1 && selected[0].type === 'zone' ? null : unionBounds(selected);
      if (b && w.x >= b.x && w.y >= b.y && w.x <= b.x + b.w && w.y <= b.y + b.h) {
        g.current = { kind: 'move', pid, start: w };
        setDrag({ dx: 0, dy: 0, sx: 1, sy: 1, ox: b.x, oy: b.y });
      } else {
        const hit = [...objects].reverse().find((o) => hits(o, w.x, w.y, 6 / viewRef.current.zoom));
        if (hit) { setSelection([hit.id]); g.current = { kind: 'move', pid, start: w }; const hb = unionBounds([hit]); setDrag({ dx: 0, dy: 0, sx: 1, sy: 1, ox: hb.x, oy: hb.y }); }
        else { setSelection([]); g.current = { kind: 'marquee', pid, start: w }; setMarquee({ x: w.x, y: w.y, w: 0, h: 0 }); }
      }
    } else if (t.tool === 'text') {
      // Keep the browser's mousedown from moving focus away from the editor that opens now.
      e.preventDefault();
      const hit = [...objects].reverse().find((o) => ['text', 'card', 'zone'].includes(o.type) && hits(o, w.x, w.y, 4 / viewRef.current.zoom));
      if (hit && hit.type !== 'text') { editBlock(hit); g.current = null; return; }
      setEditing(hit ? { ...hit, existing: hit }
        : { id: uid('t'), x: w.x, y: w.y + t.textSize * 0.8, text: '', size: t.textSize, color: t.color, font: t.font });
      g.current = null;
    }
  };

  // Cards and column titles are edited in place.
  const editBlock = (o) => setEditing(o.type === 'zone' ? { id: o.id, x: o.x + 14, y: o.y + 10 + 18, w: o.w - 28, h: 30, text: o.title, size: 18, color: TINTS[o.tint].ink, font: 'sans', existing: o, block: true, line: true }
    : { id: o.id, x: o.x + 8, y: o.y + 8 + o.size, w: o.w - 16, h: Math.max(o.h - 16, o.size * 2.7), text: o.text, size: o.size, color: o.tint === 'navy' ? '#182742' : TINTS[o.tint].ink, font: 'sans', existing: o, block: true });
  // Two quick taps open a card, words or an equation. The browser's own double-click needs the same element under both
  // presses, and a pressed card is redrawn, so taps are counted here (pen and touch included).
  const lastTap = useRef(null);
  const tapped = () => {
    const id = selection.length === 1 && selected[0] && ['card', 'zone', 'text', 'math'].includes(selected[0].type) ? selected[0].id : null;
    const again = id && lastTap.current?.id === id && Date.now() - lastTap.current.at < 450;
    lastTap.current = id && !again ? { id, at: Date.now() } : null;
    if (again) editOne(selected[0]);
  };

  const eraseAt = (s, w) => {
    const r = 12 / viewRef.current.zoom;
    const taken = [...writers.current.values()].filter((x) => x.kind === 'erase');
    let changed = false;
    for (const o of objects) if (o.type !== 'zone' && !taken.some((x) => x.ids.has(o.id)) && hits(o, w.x, w.y, r)) { s.ids.add(o.id); changed = true; }
    if (changed) showErasing();
  };

  const onPointerMove = (e) => {
    if (e.pointerType === 'pen') { penAt.current = Date.now(); penSpot.current = { x: e.clientX, y: e.clientY }; }
    const me = ptrs.current.get(e.pointerId);
    // A mouse or pen hovering with the laser shows it without pressing.
    if (!me) { if (toolRef.current.tool === 'laser' && e.pointerType !== 'touch') laserAt(toWorld(e)); return; }
    me.x = e.clientX; me.y = e.clientY;
    if (me.idle) return;
    const evs = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e];
    const mine = writers.current.get(e.pointerId);
    if (mine) {
      mine.travelled = Math.max(mine.travelled, Math.hypot(e.clientX - mine.from.x, e.clientY - mine.from.y));
      if (mine.kind === 'erase') { for (const ev of evs) eraseAt(mine, toWorld(ev)); return; }
      if (mine.form) { mine.shape = formFrom(mine.form, mine.start, toWorld(e), e.shiftKey); drawLive(mine); return; }
      for (const ev of evs) {
        const w = toWorld(ev);
        mine.stroke.points.push([w.x, w.y, ev.pointerType === 'mouse' ? 0.5 : ev.pressure || 0.5, Math.round(ev.timeStamp - mine.t0)]);
      }
      drawLive(mine);
      if (Math.hypot(e.clientX - mine.anchor.x, e.clientY - mine.anchor.y) > HOLD_STILL) {
        // Moving on after a hold cancels the offered shape and keeps writing.
        mine.anchor = { x: e.clientX, y: e.clientY };
        if (mine.ghost) setGhost(mine, null);
        armHold(mine);
      }
      return;
    }
    const s = g.current;
    if (!s || !(s.ids || [s.pid]).includes(e.pointerId)) return;
    if (s.kind === 'pinch') {
      const [a, b] = s.ids.map((id) => ptrs.current.get(id));
      if (!a || !b) return;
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
    if (s.kind === 'wide') {
      const o = objects.find((x) => x.id === s.o.id);
      const w = Math.max(o.size * 2, toWorld(e).x - s.off - o.x) / o.size;
      apply({ kind: 'update', pane: paneId, page, before: [o], after: [compose(o, openParas(o), w)] }, { merge: s.key });
      return;
    }
    if (s.kind === 'marquee') {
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
    if (e.pointerType === 'pen') penAt.current = Date.now();
    ptrs.current.delete(e.pointerId);
    const mine = writers.current.get(e.pointerId);
    if (mine) { endWriter(mine, e.type === 'pointercancel'); return; }
    const s = g.current;
    if (!s || !(s.ids || [s.pid]).includes(e.pointerId)) return;
    if (s.kind === 'pinch') { if (!s.ids.some((id) => ptrs.current.has(id))) g.current = null; return; }
    g.current = null;
    if (s.kind === 'laser') { if (e.pointerType === 'touch') laserHide(600); return; }
    if (s.kind === 'rule' || s.kind === 'ray') { setGuide(null); if (e.type !== 'pointercancel') finishGuided(s); return; }
    if (s.kind === 'marquee') {
      setMarquee((m) => {
        if (m && (m.w > 2 || m.h > 2)) setSelection(objects.filter((o) => inRect(o, m)).map((o) => o.id));
        return null;
      });
      // On the page of a file, what is under the finger is the page: its sentence, or the part dragged over.
      if (onPage && marquee && e.type !== 'pointercancel') {
        const z = viewRef.current.zoom, small = marquee.w * z < 8 && marquee.h * z < 8;
        if (small) onPage({ at: s.start }); else if (marquee.w * z > 12 && marquee.h * z > 12 && !objects.some((o) => inRect(o, marquee))) onPage({ rect: marquee });
      }
    } else if ((s.kind === 'move' || s.kind === 'scale') && drag) {
      // A tap that slips a pixel or two is still a tap.
      const slip = selected.every((o) => isBlock(o) || o.type === 'text' || o.type === 'math') && !drag.scale && Math.hypot(drag.dx, drag.dy) * viewRef.current.zoom < 4;
      const moved = !slip && (drag.dx || drag.dy || drag.sx !== 1 || drag.sy !== 1);
      if (slip && !readOnly && !s.held) tapped();
      if (s.held && !moved) toast?.('Hold Move and drag. The arrow keys move it too.');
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
  const shapeOf = (shape, color = toolRef.current.color) => ({ id: uid('sh'), type: 'shape', shape, color, width: Math.max(2, toolRef.current.width * 0.8) });
  const label = (x, y, text, color, size = 20) => ({ id: uid('t'), type: 'text', x: x - text.length * size * 0.28, y: y + size * 0.35, text, size, color, font: 'sans' });
  const finishGuided = (s) => {
    const l = s.line;
    if (!l || Math.hypot(l.x2 - l.x1, l.y2 - l.y1) < 3) return;
    const add = [shapeOf({ kind: 'line', ...l }, s.color)];
    if (kit.labels && s.kind === 'rule') {
      // On the open side of the ruler, clear of the line at any slope and of other writing.
      const text = cmText(Math.hypot(l.x2 - l.x1, l.y2 - l.y1));
      const wide = text.length * 5.6;
      const away = 14 + Math.abs(Math.cos((s.ruler.angle * Math.PI) / 180)) * 8 + Math.abs(Math.sin((s.ruler.angle * Math.PI) / 180)) * wide;
      const spot = (f) => polar(l.x1 + (l.x2 - l.x1) * f, l.y1 + (l.y2 - l.y1) * f, away, s.ruler.angle - 90);
      const taken = objects.filter((o) => o.type === 'text' || o.type === 'math').map((o) => unionBounds([o]));
      const p = [0.5, 0.3, 0.7, 0.2, 0.8].map(spot).find((q) => !taken.some((b) => q.x + wide > b.x && q.x - wide < b.x + b.w && q.y + 12 > b.y && q.y - 12 < b.y + b.h)) || spot(0.5);
      add.push(label(p.x, p.y, text, s.color));
    } else if (kit.labels && s.deg > 0) {
      const p = polar(s.at.x, s.at.y, s.deg < 30 ? 92 : 66, s.at.angle - s.deg / 2);
      add.push({ ...shapeOf({ kind: 'arc', cx: s.at.x, cy: s.at.y, r: 40, start: norm360(s.at.angle), sweep: -s.deg }, s.color), width: 2 }, label(p.x, p.y, `${s.deg}°`, s.color));
    }
    put(s.place, { kind: 'add', pane: paneId, page, objects: add });
  };

  const finishInk = (s, cancelled) => {
    clearHold(s);
    s.el.remove();
    const ghostShape = s.ghost;
    if (ghostShape) setGhost(s, null);
    report.current.onLiveInk?.(null, s.stroke.id);
    if (cancelled || !s.stroke.points.length) return;
    if (s.form) {
      const shape = s.travelled < 8 ? formAt(s.form, s.start, 160 / viewRef.current.zoom) : s.shape;
      put(s.place, { kind: 'add', pane: paneId, page: s.page, objects: [{ id: uid('sh'), type: 'shape', shape, color: s.stroke.color, width: s.width }] });
      return;
    }
    const { stroke, tool: t, page: on } = s;
    put(s.place, { kind: 'add', pane: paneId, page: on, objects: [stroke] });
    // Puts back exactly what this change replaced. Undo would take whatever was written last,
    // which may be someone else's.
    const keep = (made, before) => ({ label: 'Keep original', run: () => { if (objects.some((o) => o.id === made.id)) apply({ kind: 'replace', pane: paneId, page: on, remove: [made.id], add: before }); } });
    let res = ghostShape;
    if (!res && t.tool === 'shapes') {
      res = detectNamed(stroke.points.map(([x, y]) => ({ x, y })), { scale: viewRef.current.zoom });
      if (!res || res.confidence < SNAP_CONFIDENCE * 0.9) { toast?.('Not recognised as a shape, kept as drawn'); return; }
    }
    if (res) {
      // Replacing in a second step means one Undo brings the original stroke back.
      const shape = { id: uid('sh'), type: 'shape', shape: res.shape, color: stroke.color, width: Math.max(2, stroke.width * 0.8), raw: stroke };
      put(s.place, { kind: 'replace', pane: paneId, page: on, remove: [stroke.id], add: [shape] });
      if (res.shape.kind === 'line') recentLines.current = [...recentLines.current.filter((l) => Date.now() - l.at < 4000), { id: shape.id, at: Date.now() }];
      toast?.(`${res.label} ${res.tidy || 'straightened'}`, keep(shape, [stroke]));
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
        put(s.place, { kind: 'replace', pane: paneId, page: on, remove: [line.id, stroke.id], add: [arrow] });
        recentLines.current = [];
        toast?.('Arrow joined', keep(arrow, [line, stroke]));
      }
    }
  };

  // Ends typing and keeps what was typed. Safe to call twice: leaving the editor calls it as well.
  const commitText = () => {
      const ed = editingRef.current;
      if (!ed) return;
      const made = ed.block ? null : written.current?.();
      setEditing(null);
      if (ed.block) {
        const text = ed.text.replace(/\s+$/, '');
        const now = objects.find((o) => o.id === ed.id);
        const next = now && (now.type === 'zone' ? { ...now, title: text.replace(/\s+/g, ' ').slice(0, 120) } : fitCard({ ...now, text: text.slice(0, 2000) }, now.kind === 'node' || !now.text ? now.h : Math.min(now.h, 56)));
        const change = next && settle(objects, [next]);
        if (change?.after.length) apply({ kind: 'update', pane: paneId, page, ...change });
        return;
      }
      const op = keepOp(ed, made);
      if (op) apply(op);
  };
  const keepOp = (ed, made) => {
    if (!ed.existing) return made && { kind: 'add', pane: paneId, page, objects: [made] };
    if (!made) return { kind: 'remove', pane: paneId, page, ids: [ed.id] };
    return made === ed.existing ? null : { kind: 'update', pane: paneId, page, before: [ed.existing], after: [made] };
  };
  // Chosen once the Select tool is in the hand: changing the tool clears what was chosen.
  const chooseNew = (ids) => { setTool?.({ tool: 'select' }); setTimeout(() => requestSelection(paneId, page, ids), 30); };
  const wordsOut = (rest, piece) => {
    const ops = [keepOp(editingRef.current, rest), { kind: 'add', pane: paneId, page, objects: [piece] }].filter(Boolean);
    setEditing(null);
    apply(ops.length > 1 ? { kind: 'batch', pane: paneId, page, ops } : ops[0]);
    chooseNew([piece.id]);
  };
  const copyOf = (list) => {
    const ids = new Map(list.map((o) => [o.id, uid(o.type[0])]));
    const made = list.filter((o) => o.type !== 'link' || (ids.has(o.from) && ids.has(o.to))).map((o) => ({ ...transformObject(o, { dx: 28, dy: 28 }), id: ids.get(o.id), ...(o.type === 'link' ? { from: ids.get(o.from), to: ids.get(o.to) } : {}) }));
    if (!made.length) return;
    apply({ kind: 'add', pane: paneId, page, objects: made });
    setSelection(made.map((o) => o.id));
  };
  const drop = () => { apply(removeOp(paneId, page, objects, selection)); setSelection([]); };
  // The Move button of a bar takes hold of what is selected, as pressing on it does.
  const startMove = (e) => {
    e.stopPropagation(); e.preventDefault();
    if (e.type === 'keydown') { host.current.focus({ preventScroll: true }); setSaid('Use the arrow keys to move it.'); return; }
    if (g.current || writers.current.size) return;
    host.current.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType });
    const b = unionBounds(selected);
    g.current = { kind: 'move', pid: e.pointerId, start: toWorld(e), held: true };
    setDrag({ dx: 0, dy: 0, sx: 1, sy: 1, ox: b.x, oy: b.y });
  };
  // The side of a text: how wide it is before its lines break.
  const startWide = (e) => {
    e.stopPropagation();
    if (g.current || writers.current.size) return;
    host.current.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType });
    g.current = { kind: 'wide', pid: e.pointerId, o: selected[0], key: `wide ${Date.now()}`, off: toWorld(e).x - selBounds.x - selBounds.w };
  };
  const pageRoom = (o) => Math.max(200, ((host.current?.clientWidth || 0) - viewRef.current.x - 24) / viewRef.current.zoom - o.x);
  const press = async (p, merge) => {
    const after = selected.map((o) => formatObject(o, p, pageRoom(o)));
    const save = (list, key) => apply({ kind: 'update', pane: paneId, page, before: list.map((o) => objects.find((x) => x.id === o.id)), after: list }, { merge: key });
    const key = merge ? `text ${selection.join()} ${merge}` : `text ${Date.now()}`;
    save(after, key);
    // A typeface used for the first time is measured again once it has arrived.
    if (after.every((o) => document.fonts.check(`20px "${familyOf(o.font).split("'")[1]}"`))) return;
    await Promise.all(after.map((o) => facesFor(o.rich.paras, o.font)));
    const still = after.filter((o) => objects.find((x) => x.id === o.id)?.rich === o.rich);
    if (still.length) save(still.map((o) => compose(o, o.rich.paras, o.rich.w)), key);
  };

  const startScale = (e) => {
    e.stopPropagation();
    if (g.current || writers.current.size) return;
    host.current.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType });
    const b = unionBounds(selected);
    g.current = { kind: 'scale', pid: e.pointerId, bounds: b };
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
    if (o.type === 'text') setEditing({ ...o, existing: o });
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
        const p = freeSpot(tool.form ? 220 : 140), kind = e.shiftKey ? 'ellipse' : 'rect';
        const shape = { id: uid('sh'), type: 'shape', shape: isForm(tool.form) ? formAt(tool.form, { x: p.x + 130, y: p.y + 110 }, 160) : kind === 'rect' ? { kind, cx: p.x + 110, cy: p.y + 70, w: 220, h: 140, angle: 0 } : { kind, cx: p.x + 110, cy: p.y + 70, rx: 110, ry: 70, angle: 0 }, color: tool.color, width: Math.max(2, tool.width * 0.8) };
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
  const pattern = art.pat;
  const selBounds = unionBounds(drag ? shifted.filter((o) => selection.includes(o.id)) : selected);
  // On a whiteboard that fills the screen, the button back and the tools float over its edges.
  const wholeScreen = !!host.current?.closest('.stage.full');
  const room = { w: host.current?.clientWidth || 0, h: (host.current?.clientHeight || 0) - (wholeScreen ? 148 : 68), top: wholeScreen ? 72 : 8 };
  const barBox = selBounds && { x: v.x + selBounds.x * v.zoom, y: v.y + selBounds.y * v.zoom, w: selBounds.w * v.zoom, h: selBounds.h * v.zoom };
  const idle = selected.length > 0 && !drag && !marquee && !editing && !linking && !readOnly && tool.tool === 'select' && g.current?.kind !== 'wide';
  const texts = idle && selected.every((o) => o.type === 'text');
  // What has no bar of its own: writing, shapes, equations, and several things at once.
  const others = idle && !texts && !selected.every(isBlock) && !(selected.length === 1 && ['image', 'graph'].includes(selected[0].type));
  const cursor = { pen: 'crosshair', highlighter: 'crosshair', shapes: 'crosshair', eraser: 'cell', select: 'default', text: 'text', hand: 'grab', laser: 'none' }[tool.tool] || 'default';

  return (
    <div ref={host} className="surface" tabIndex={0} role="application" aria-roledescription="board" aria-label={`Board surface, ${objects.length} item${objects.length === 1 ? '' : 's'}`} aria-describedby={`keys-${paneId}`} onKeyDown={onBoardKey} style={{ background: contentSize ? undefined : art.bg, cursor: tool.spaceHeld ? 'grab' : cursor }}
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
            <pattern id={`paper-${paneId}`} width={pattern.size} height={pattern.h} patternUnits="userSpaceOnUse"
              patternTransform={`translate(${v.x} ${v.y}) scale(${v.zoom})`} dangerouslySetInnerHTML={{ __html: pattern.svg }} />
          </defs>
        )}
        {pattern && <rect width="100%" height="100%" fill={`url(#paper-${paneId})`} />}
        <g transform={`translate(${v.x} ${v.y}) scale(${v.zoom})`}>
          <Objects objects={objects} dark={dark} hidden={erasing} moving={lifted} mediaUrl={mediaUrl} editingId={editing?.id} />
          {drag && [...shifted, ...lines].map((o) => <ObjectEl key={o.id} o={o} dark={dark} mediaUrl={mediaUrl} />)}
          <g ref={live} />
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
          {guide && <Guide g={guide} z={v.zoom} color={g.current?.color || tool.color} width={Math.max(2, tool.width * 0.8)} />}
          {ghosts.map((x) => <GhostShape key={x.id} res={x.res} width={tool.width} />)}
          {marquee && <rect className="marquee" x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h} strokeWidth={1 / v.zoom} />}
          {selBounds && tool.tool === 'select' && (
            <g className="selection">
              <rect x={selBounds.x - 6 / v.zoom} y={selBounds.y - 6 / v.zoom} width={selBounds.w + 12 / v.zoom} height={selBounds.h + 12 / v.zoom} strokeWidth={1.5 / v.zoom} strokeDasharray={`${6 / v.zoom} ${4 / v.zoom}`} />
              <rect className="handle" x={selBounds.x + selBounds.w + 6 / v.zoom - 9 / v.zoom} y={selBounds.y + selBounds.h + 6 / v.zoom - 9 / v.zoom} width={18 / v.zoom} height={18 / v.zoom} rx={4 / v.zoom}
                strokeWidth={2 / v.zoom} onPointerDown={startScale} />
              {/* A fingertip needs more room than the square it aims at: 48 px, mostly outside the selection. */}
              <rect x={selBounds.x + selBounds.w} y={selBounds.y + selBounds.h} width={48 / v.zoom} height={48 / v.zoom} fill="transparent" stroke="none" className="handle-reach" onPointerDown={startScale} />
              {selected.length === 1 && selected[0].type === 'text' && !readOnly && !drag && (
                <g className="wide" onPointerDown={startWide}>
                  <rect className="handle" x={selBounds.x + selBounds.w + 2 / v.zoom} y={selBounds.y + selBounds.h / 2 - 14 / v.zoom} width={8 / v.zoom} height={28 / v.zoom} rx={4 / v.zoom} strokeWidth={2 / v.zoom} />
                  <rect className="handle-reach" x={selBounds.x + selBounds.w - 6 / v.zoom} y={selBounds.y + selBounds.h / 2 - 24 / v.zoom} width={48 / v.zoom} height={48 / v.zoom} fill="transparent" stroke="none" />
                </g>
              )}
            </g>
          )}
        </g>
      </svg>
      {ghosts.length > 0 && <div className="ghost-label" role="status">{ghosts.map((x) => x.res.label).join(', ')} · lift to snap</div>}
      {selected.length === 1 && selected[0].type === 'graph' && !drag && !readOnly && tool.tool === 'select' && (
        <GraphScrub key={selected[0].id} graph={selected[0]} view={v} height={host.current?.clientHeight || 0} onEdit={() => openMaths('graph')}
          change={(next, merge) => { const now = objects.find((o) => o.id === next.id); if (now) apply({ kind: 'update', pane: paneId, page, before: [now], after: [next] }, { merge }); }} />
      )}
      {shared && <Places dark={dark} tool={tool} setTool={setTool} canUndo={(i) => (done.current.get(i) || []).some(still)} undo={undoPlace} isPalm={palmOnStrip} />}
      {linking && <div className="link-hint" role="status">Choose the card to connect to<button className="btn" onPointerDown={(e) => e.stopPropagation()} onClick={() => setLinking(null)}>Cancel</button></div>}
      {selected.length > 0 && selected.every(isBlock) && !drag && !marquee && !editing && !linking && !readOnly && tool.tool === 'select' && (
        <BlockBar selected={selected} objects={objects} view={v} width={host.current?.clientWidth || 0} height={room.h} head={room.top} pane={paneId} page={page} apply={apply} select={setSelection} edit={editBlock} startLink={setLinking} />
      )}
      {selected.length === 1 && selected[0].type === 'image' && !drag && !marquee && !readOnly && tool.tool === 'select' && (
        <div className="block-bar" role="toolbar" aria-label="Picture tools" onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
          style={{ left: Math.max(8, Math.min((host.current?.clientWidth || 0) - 440, v.x + (selected[0].x + selected[0].w / 2) * v.zoom - 215)), top: Math.max(room.top, Math.min(v.y + (selected[0].y + selected[0].h) * v.zoom + 40, room.h - 64)) }}>
          <div className="row">
            <button className="btn ghost" onClick={() => askPart('look', { picture: { media: selected[0].media } })}><Icon name="search" size={20} />Google</button>
            <button className="btn ghost" onClick={() => askPart('cut', selected[0])}><Icon name="cut" size={20} />Cut out a part</button>
            <button className="btn ghost" onClick={() => askPart('show', selected[0])}><Icon name="maximize" size={20} />Show large</button>
          </div>
        </div>
      )}
      {texts && (
        <TextBar key={selection.join()} box={barBox} room={room} style={selected.length === 1 ? styleOf(selected[0]) : sameStyle(selected)} dark={dark} words={selected.map((o) => o.text).join(' ').replace(/\s+/g, ' ').trim()} onPress={press} onMove={startMove} onLook={(w) => askPart('look', { words: w })}
          onEdit={selected.length === 1 ? () => setEditing({ ...selected[0], existing: selected[0] }) : undefined} onCopy={() => copyOf(selected)} onDelete={drop} />
      )}
      {others && <PickBar box={barBox} room={room} selected={selected} onMove={startMove} onCopy={() => copyOf(carried(objects, selection))} onDelete={drop} onEdit={selected.length === 1 && selected[0].type === 'math' ? () => editOne(selected[0]) : undefined} />}
      {editing && !editing.block && (
        <TextEditor key={editing.id} ed={editing} view={v} dark={dark} room={room} hold={written} toast={toast}
          onDone={(back) => { commitText(); if (back) host.current.focus({ preventScroll: true }); }} onLook={(w) => { commitText(); askPart('look', { words: w }); }}
          onCopy={(o) => { if (!o) return; const op = keepOp(editingRef.current, written.current?.()), made = transformObject(o, { dx: 28, dy: 28 }), add = { kind: 'add', pane: paneId, page, objects: [{ ...made, id: uid('t') }] }; setEditing(null); apply(op ? { kind: 'batch', pane: paneId, page, ops: [op, add] } : add); chooseNew([add.objects[0].id]); }}
          onDelete={() => { const ed = editingRef.current; setEditing(null); if (ed.existing) apply({ kind: 'remove', pane: paneId, page, ids: [ed.id] }); }}
          onOut={wordsOut} onStyle={(s) => setTool?.(s)} />
      )}
      {editing?.block && (
        <textarea className={`text-editor${editing.block ? ' in-card' : ''}`} autoFocus onFocus={(e) => { if (editing.block) e.target.select(); }} value={editing.text} aria-label="Text on board"
          style={{ left: v.x + editing.x * v.zoom, top: v.y + (editing.y - editing.size) * v.zoom, fontSize: editing.size * v.zoom, ...(editing.block ? { width: editing.w * v.zoom, height: editing.h * v.zoom } : {}), color: editing.block ? editing.color : inkOn(editing.color, dark), fontFamily: editing.font === 'sans' ? 'var(--font)' : 'var(--hand)' }}
          onChange={(e) => setEditing({ ...editing, text: e.target.value })}
          onPointerDown={(e) => e.stopPropagation()}
          onBlur={commitText}
          onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey || editing.line))) { e.preventDefault(); commitText(); host.current.focus({ preventScroll: true }); } e.stopPropagation(); }} />
      )}
    </div>
  );
}

// The style several texts share.
function sameStyle(list) {
  const all = list.map(styleOf).map((s) => ({ ...s, k: s.k === undefined ? undefined : Math.round(s.size * (s.k || 1)), f: s.f === undefined ? undefined : s.f || s.font, c: s.c === undefined ? undefined : s.c || s.color, size: 1 }));
  return Object.fromEntries(Object.keys(all[0]).map((k) => [k, all.every((s) => s[k] === all[0][k]) ? all[0][k] : undefined]));
}

function Objects({ objects, dark, hidden, moving, mediaUrl, editingId }) {
  return objects.map((o) => (hidden.has(o.id) || moving?.includes(o.id) || o.id === editingId ? null : <ObjectEl key={o.id} o={o} dark={dark} mediaUrl={mediaUrl} />));
}

export function ObjectEl({ o: stored, dark = false, mediaUrl }) {
  const o = onPaper(stored, dark);
  if (o.type === 'stroke') {
    return <path d={strokePath(o)} fill={o.color} fillOpacity={o.opacity} style={o.tool === 'highlighter' && !dark ? { mixBlendMode: 'multiply' } : undefined} />;
  }
  if (o.type === 'shape') {
    const s = shapeSvg(o);
    const common = { fill: 'none', stroke: o.color, strokeWidth: o.width, strokeLinecap: 'round', strokeLinejoin: 'round' };
    return s.ellipse ? <ellipse {...s.ellipse} {...common} /> : <path d={s.d} {...common} />;
  }
  if (o.rich) return <g data-id={o.id} data-text dangerouslySetInnerHTML={{ __html: richSvg(o) }} />;
  if (o.type === 'text') {
    const lines = String(o.text).split('\n');
    return (
      <text x={o.x} y={o.y} fill={o.color} fontSize={o.size} fontFamily={familyOf(o.font)} fontWeight={o.font === 'sans' ? 600 : 700}>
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
