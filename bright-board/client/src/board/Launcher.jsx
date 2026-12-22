// The BR launcher: drag to reposition (6 px threshold), tap or Enter to open tools. Position is
// stored as a fraction of the free area per user and device, so it survives rotation and
// resolution changes, and is always clamped inside the board.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BRTile, Icon } from '../ui/icons.jsx';
import { kvGet, kvSet } from '../lib/idb.js';
import { deviceId } from '../lib/device.js';
import { toProportional, fromProportional, clampToBounds, defaultPosition, isDrag, menuPlacement, dock } from '@shared/launcher.js';

// As large as the cards beside it, so it grows with the display's own scale.
const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
const sizeNow = () => Math.round(4.25 * rem());

export default function Launcher({ stage, userId, hand, initial, groups, favourites = [], workspace, open, setOpen }) {
  const [SIZE, setSize] = useState(sizeNow);
  const home = (b) => defaultPosition(hand, b, SIZE, { left: 0.75 * rem(), right: 0.75 * rem(), bottom: 0.375 * rem() });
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
      setPos(prop ? fromProportional(prop, b, SIZE) : home(b));
    });
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep inside the board when the window or panes resize. Until someone moves it, it stays in its
  // own corner, clear of the tools.
  useEffect(() => {
    if (!stage.current) return;
    const ro = new ResizeObserver(() => {
      setSize(sizeNow());
      setPos((p) => {
        if (!p) return p;
        const b = bounds();
        const prop = stage.current.__launcherProp;
        return prop ? fromProportional(prop, b, SIZE) : home(b);
      });
    });
    ro.observe(stage.current);
    return () => ro.disconnect();
  }, [stage, hand, SIZE]); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (e.key === 'Home') { e.preventDefault(); stage.current.__launcherProp = null; setPos(home(bounds())); kvSet(key, null).catch(() => {}); return; }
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
    const m = { width: menu.current.offsetWidth, scrollHeight: menu.current.scrollHeight + 2 };
    // Opened from the toolbar it stands over the button that was pressed; otherwise beside BR.
    const s = stage.current.getBoundingClientRect();
    const from = open.tab ? { x: open.x - s.left, y: open.y - s.top } : pos;
    const low = !open.tab && pos.y + SIZE > s.height - 1.5 * SIZE; // down among the tools: open above them
    if (low) setMenuPos({ x: Math.max(12, Math.min(s.width - m.width - 12, pos.x)), y: Math.max(12, pos.y - 20 - m.scrollHeight), maxHeight: pos.y - 32 });
    else if (!open.tab) setMenuPos(menuPlacement(from, SIZE, { width: m.width, height: m.scrollHeight }, bounds()));
    else setMenuPos({ x: Math.max(12, Math.min(s.width - m.width - 12, from.x + open.size / 2 - m.width / 2)), y: Math.max(12, from.y - 20 - m.scrollHeight), maxHeight: from.y - 32 });
  }, [open, pos, tab, SIZE]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { const i = open?.tab ? groups.findIndex((x) => x.label === open.tab) : -1; if (i >= 0) setTab(i); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!menu.current?.contains(e.target) && !btn.current?.contains(e.target) && !e.target.closest?.('[data-launcher-toggle]')) setOpen(false); };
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
      <BRTile size={SIZE} className="launcher" role="button" tabIndex={0} aria-label="Bright Board tools. Drag, or press the arrow keys, to move. Home puts it back." aria-haspopup="dialog" aria-expanded={!!open}
        ref={btn} style={{ left: pos.x, top: pos.y }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKey} />
      {open && (
        <div ref={menu} className="launcher-menu" role="dialog" aria-label="Tools"
          style={menuPos ? { left: menuPos.x, top: menuPos.y, maxHeight: menuPos.maxHeight } : { visibility: 'hidden', left: 0, top: 0 }}>
          <div className="spread">
            <h2 className="h2">All tools</h2>
            <button className="btn icon-only round" aria-label="Close tools" onClick={() => { setOpen(false); btn.current?.focus({ preventScroll: true }); }}><Icon name="close" size={20} /></button>
          </div>
          <div className="fav-row" role="group" aria-label="Favourites">
            {favourites.map((it) => <button key={it.label} className="tile" aria-pressed={it.pressed ?? undefined} disabled={it.disabled} onClick={() => { it.run(); setOpen(false); }}><Icon name={it.icon} />{it.label}</button>)}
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
