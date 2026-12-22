// The BR launcher: drag to reposition (6 px threshold), tap or Enter to open tools. Position is
// stored as a fraction of the free area per user and device, so it survives rotation and
// resolution changes, and is always clamped inside the board.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BRTile, Icon } from '../ui/icons.jsx';
import { kvGet, kvSet } from '../lib/idb.js';
import { deviceId } from '../lib/device.js';
import { toProportional, fromProportional, clampToBounds, defaultPosition, isDrag, menuPlacement, dock } from '@shared/launcher.js';

const SIZE = 64;

export default function Launcher({ stage, userId, hand, initial, groups, workspace, open, setOpen }) {
  const [pos, setPos] = useState(null);
  const [tab, setTab] = useState(0);
  const [menuPos, setMenuPos] = useState(null);
  const drag = useRef(null);
  const btn = useRef(null);
  const menu = useRef(null);
  const byKey = useRef(false); // opened from the keyboard: the tools take the focus
  const key = `launcher:${userId}:${deviceId().slice(0, 16)}`;
  const bounds = () => { const r = stage.current.getBoundingClientRect(); return { width: r.width, height: r.height }; };

  useEffect(() => {
    let alive = true;
    kvGet(key).catch(() => null).then((saved) => {
      if (!alive || !stage.current) return;
      const b = bounds();
      const prop = saved || initial;
      stage.current.__launcherProp = prop || null;
      setPos(prop ? fromProportional(prop, b, SIZE) : defaultPosition(hand, b, SIZE));
    });
    return () => { alive = false; };
  }, [key]);

  // Keep inside the board when the window or panes resize. Until someone moves it, it stays in its
  // own corner, clear of the tools.
  useEffect(() => {
    if (!stage.current) return;
    const ro = new ResizeObserver(() => {
      setPos((p) => {
        if (!p) return p;
        const b = bounds();
        const prop = stage.current.__launcherProp;
        return prop ? fromProportional(prop, b, SIZE) : defaultPosition(hand, b, SIZE);
      });
    });
    ro.observe(stage.current);
    return () => ro.disconnect();
  }, [stage, hand]);

  const persist = useCallback((p) => {
    const prop = toProportional(p, bounds(), SIZE);
    stage.current.__launcherProp = prop;
    kvSet(key, prop).catch(() => {});
  }, [key]);

  const onDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    btn.current.setPointerCapture(e.pointerId);
    drag.current = { start: { x: e.clientX, y: e.clientY }, from: pos, moved: false };
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && !isDrag(d.start, { x: e.clientX, y: e.clientY })) return;
    if (!d.moved) { d.moved = true; setOpen(false); }
    setPos(clampToBounds({ x: d.from.x + e.clientX - d.start.x, y: d.from.y + e.clientY - d.start.y }, bounds(), SIZE));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) {
      setPos((p) => { const q = dock(p, bounds(), SIZE, 24); persist(q); return q; });
    } else setOpen(!open);
  };
  const onKey = (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); byKey.current = !open; setOpen(!open); return; }
    if (e.key === 'Escape') { setOpen(false); return; }
    // Back to its own corner, forgetting where it was put.
    if (e.key === 'Home') { e.preventDefault(); stage.current.__launcherProp = null; setPos(defaultPosition(hand, bounds(), SIZE)); kvSet(key, null).catch(() => {}); return; }
    const step = e.shiftKey ? 48 : 12;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (d && pos) {
      e.preventDefault();
      const q = clampToBounds({ x: pos.x + d[0], y: pos.y + d[1] }, bounds(), SIZE);
      setPos(q); persist(q);
    }
  };

  useLayoutEffect(() => {
    if (!open || !menu.current || !pos) { setMenuPos(null); return; }
    const m = menu.current.getBoundingClientRect();
    setMenuPos(menuPlacement(pos, SIZE, { width: m.width, height: m.scrollHeight }, bounds()));
  }, [open, pos, tab]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!menu.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', esc); };
  }, [open, setOpen]);

  useEffect(() => { if (open && menuPos && byKey.current) { byKey.current = false; menu.current?.querySelector('[role=tab][aria-selected=true]')?.focus(); } }, [open, menuPos]);

  if (!pos) return null;
  const g = groups[tab] || groups[0];
  return (
    <>
      <BRTile size={SIZE} className="launcher" role="button" tabIndex={0} aria-label="Bright Board tools. Drag, or press the arrow keys, to move. Home puts it back." aria-haspopup="dialog" aria-expanded={open}
        ref={btn} style={{ left: pos.x, top: pos.y }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKey} />
      {open && (
        <div ref={menu} className="launcher-menu" role="dialog" aria-label="Tools"
          style={menuPos ? { left: menuPos.x, top: menuPos.y, maxHeight: menuPos.maxHeight } : { visibility: 'hidden', left: 0, top: 0 }}>
          <div className="spread" style={{ marginBottom: '0.75rem' }}>
            <h2 className="h3">Writing &amp; session tools</h2>
            <span className="chip">{workspace === 'corporate' ? 'Corporate' : 'Education'}</span>
          </div>
          <div className="launcher-tabs" role="tablist" aria-label="Tool groups" onKeyDown={(e) => {
            const d = { ArrowLeft: groups.length - 1, ArrowRight: 1 }[e.key];
            if (!d) return;
            e.preventDefault();
            const n = (tab + d) % groups.length;
            setTab(n); e.currentTarget.children[n].focus();
          }}>
            {groups.map((x, i) => <button key={x.label} role="tab" aria-selected={i === tab} tabIndex={i === tab ? 0 : -1} aria-controls="launcher-tools" className={i === tab ? 'on' : ''} onClick={() => setTab(i)}>{x.label}</button>)}
          </div>
          <div className="tile-grid" id="launcher-tools" role="tabpanel" aria-label={g.label}>
            {g.items.map((it) => (
              <button key={it.label} className="tile" aria-pressed={it.pressed ?? undefined} disabled={it.disabled} title={it.hint}
                onClick={() => { it.run(); if (!it.keepOpen) setOpen(false); }}>
                <Icon name={it.icon} />{it.label}
              </button>
            ))}
          </div>
          {g.note && <p className="small muted" style={{ marginTop: '0.75rem', maxWidth: '30rem' }}>{g.note}</p>}
        </div>
      )}
    </>
  );
}
