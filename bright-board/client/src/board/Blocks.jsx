// The bar under a selected card, column or group of cards: colour, owner, due date, status, votes,
// connect and add. Every press is one ordinary board edit, so Undo works as it does for ink.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { uid } from '@shared/board-model.js';
import { TINTS, STATUSES, fitCard, route, withLinks, zoneOf, settle, ZONE_HEAD } from '@shared/cards.js';
import { unionBounds } from './ink.js';
import { askPart } from './selection.js';
import { asLink, lookUpUrl } from '@shared/clip.js';

const PICK = ['white', 'yellow', 'blue', 'green', 'red', 'violet', 'grey', 'navy'];

export const removeOp = (pane, page, objects, ids) => {
  const all = withLinks(objects, ids);
  const gone = new Set(all);
  const left = objects.filter((o) => !gone.has(o.id));
  // Cards left in a column close the gap.
  const zones = new Set(objects.filter((o) => gone.has(o.id) && o.type === 'card').map((o) => zoneOf(objects, o)?.id).filter((z) => z && !gone.has(z)));
  const s = settle(left, left.filter((o) => zones.has(o.id)));
  const remove = { kind: 'remove', pane, page, ids: all };
  return s.after.length ? { kind: 'batch', pane, page, ops: [remove, { kind: 'update', pane, page, ...s }] } : remove;
};

export function BlockBar({ selected, objects, view, height, width, head = 8, pane, page, apply, select, edit, startLink }) {
  const [open, setOpen] = useState(null);
  const ref = useRef(null);
  const [w, setW] = useState(320);
  useEffect(() => { if (ref.current) setW(ref.current.offsetWidth); });
  const one = selected.length === 1 ? selected[0] : null;
  useEffect(() => { setOpen(null); }, [one?.id]);
  const b = unionBounds(selected);
  const stop = (e) => e.stopPropagation();
  const change = (list, merge) => { const s = settle(objects, list); if (s.after.length) apply({ kind: 'update', pane, page, ...s }, merge ? { merge } : undefined); };
  const patch = (p, merge) => change([one.type === 'card' ? fitCard({ ...one, ...p }, one.h) : { ...one, ...p }], merge);
  const add = (list) => {
    const s = settle([...objects, ...list], list);
    const final = list.map((o) => s.after.find((x) => x.id === o.id) || o);
    const ids = new Set(list.map((o) => o.id));
    const others = s.after.filter((o) => !ids.has(o.id));
    const put = { kind: 'add', pane, page, objects: final };
    apply(others.length ? { kind: 'batch', pane, page, ops: [put, { kind: 'update', pane, page, before: others.map((o) => objects.find((x) => x.id === o.id)), after: others }] } : put);
    select([list[0].id]);
  };
  const newCard = (z, like = {}) => fitCard({ id: uid('c'), type: 'card', kind: like.kind || objects.find((o) => o.type === 'card' && zoneOf(objects, o)?.id === z.id)?.kind || 'note', x: z.x + 14, y: z.flow ? z.y + z.h - 60 : z.y + ZONE_HEAD + 12, w: z.flow ? z.w - 24 : Math.min(240, z.w - 28), h: 0, text: 'New card', tint: 'white', size: 18 }, 56);
  // A connected box goes to the first free place: below its parent, then beside it.
  const addChild = () => {
    const { x, y, w: cw, h } = one;
    const places = [0, 1, 2, 3, 4].flatMap((i) => [[x + i * (cw + 24), y + h + 70], ...(i ? [[x - i * (cw + 24), y + h + 70]] : [])]).concat([[x + cw + 90, y], [x - cw - 90, y], [x, y - h - 70], [x, y + 3 * h + 70]]);
    const free = ([px, py]) => !objects.some((o) => o.type === 'card' && px < o.x + o.w + 10 && px + cw + 10 > o.x && py < o.y + o.h + 10 && py + h + 10 > o.y);
    const at = places.find(free) || places[0];
    const c = { ...one, id: uid('c'), x: at[0], y: at[1], text: one.kind === 'node' ? 'New box' : 'New card', tint: one.tint === 'navy' ? 'blue' : one.tint };
    for (const k of ['owner', 'due', 'status', 'votes']) delete c[k];
    const fit = fitCard({ ...c, h: 0 }, 56);
    add([fit, route({ id: uid('l'), type: 'link', from: one.id, to: fit.id, side: 'v', x1: 0, y1: 0, x2: 0, y2: 0, color: '#8FA3CC', width: 2.5, arrow: false, ...(objects.some((o) => o.type === 'link' && o.tree && [o.from, o.to].includes(one.id)) ? { tree: true } : {}) }, one, fit)]);
  };
  const byColour = () => {
    const cols = PICK.map((t) => selected.filter((o) => o.type === 'card' && o.tint === t)).filter((l) => l.length);
    let x = b.x;
    const out = [];
    for (const col of cols) { let y = b.y; for (const c of col) { out.push({ ...c, x, y }); y += c.h + 14; } x += Math.max(...col.map((c) => c.w)) + 28; }
    change(out);
  };
  const box = () => {
    const z = { id: uid('z'), type: 'zone', x: b.x - 18, y: b.y - ZONE_HEAD - 14, w: b.w + 36, h: b.h + ZONE_HEAD + 32, title: 'Group', tint: 'grey', flow: false };
    apply({ kind: 'add', pane, page, objects: [z], at: 0 });
    select([z.id]);
  };
  const quote = one?.kind === 'quote' ? one : null;
  const cards = selected.filter((o) => o.type === 'card');
  const tall = open ? 190 : 64, under = view.y + (b.y + b.h) * view.zoom + 16, over = view.y + b.y * view.zoom - tall - 8;
  const top = under + tall <= height || over < head ? under : over; // above, where the tools would cover it
  const left = Math.max(8, Math.min(width - w - 8, view.x + (b.x + b.w / 2) * view.zoom - w / 2));
  const tool = (icon, label, run, extra = {}) => <button className="btn ghost icon-only" aria-label={label} title={label} onClick={run} {...extra}><Icon name={icon} size={22} /></button>;
  const toggle = (k) => ({ 'aria-expanded': open === k, onClick: () => setOpen(open === k ? null : k) });
  return (
    <div className="block-bar" ref={ref} role="toolbar" aria-label="Card tools" data-testid="block-bar" onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} onDoubleClick={stop} onKeyDown={stop}
      style={{ left, top: Math.max(head, Math.min(top, height - tall)) }}>
      <div className="row">
        {one?.type === 'link' && <button className="btn ghost" aria-pressed={one.arrow} onClick={() => patch({ arrow: !one.arrow })}><Icon name="next" size={20} />Arrow</button>}
        {one && one.type !== 'link' && tool('text', one.type === 'zone' ? 'Rename' : 'Edit text', () => edit(one))}
        {(cards.length > 0 || one?.type === 'zone') && <button className="btn ghost icon-only" aria-label="Colour" title="Colour" {...toggle('tint')}><span className="tint-dot" style={{ background: TINTS[(one || cards[0]).tint].fill, borderColor: TINTS[(one || cards[0]).tint].line }} /></button>}
        {quote && <button className="btn ghost" onClick={() => askPart('show', quote)}><Icon name="maximize" size={20} />Show large</button>}
        {quote && <button className="btn ghost" {...toggle('from')}><Icon name="book" size={20} />Source</button>}
        {one?.type === 'card' && one.text.trim() && <a className="btn ghost" href={lookUpUrl(one.text)} target="_blank" rel="noopener noreferrer" onClick={() => askPart('look', { words: one.text })}><Icon name="search" size={20} />Google</a>}
        {quote?.url && <a className="btn ghost" href={quote.url} target="_blank" rel="noopener noreferrer"><Icon name="external" size={20} />Open link</a>}
        {one?.type === 'card' && !quote && <button className="btn ghost" {...toggle('details')}><Icon name="user" size={20} />Owner and date</button>}
        {one?.type === 'card' && !quote && tool('vote', 'Add a vote', () => patch({ votes: (one.votes || 0) + 1 }), { 'data-testid': 'card-vote' })}
        {one?.type === 'card' && tool('link', 'Connect to another card', () => startLink(one.id))}
        {one?.type === 'card' && !quote && tool('plus', one.kind === 'node' ? 'Add a connected box' : 'Add a card', () => { const z = zoneOf(objects, one); if (z && one.kind !== 'node') add([{ ...newCard(z, one), y: z.flow ? one.y + one.h : one.y + one.h + 12 }]); else addChild(); })}
        {one?.type === 'zone' && <button className="btn ghost" onClick={() => add([newCard(one)])}><Icon name="plus" size={20} />Add card</button>}
        {one?.type === 'zone' && <button className="btn ghost" aria-pressed={one.flow} onClick={() => patch({ flow: !one.flow })} title="Cards in this column stack themselves"><Icon name="layers" size={20} />Stack</button>}
        {!one && cards.length > 1 && <button className="btn ghost" onClick={byColour}><Icon name="grid" size={20} />Sort by colour</button>}
        {!one && cards.length > 1 && <button className="btn ghost" onClick={box}><Icon name="layers" size={20} />Group in a box</button>}
        {tool('trash', 'Delete', () => { apply(removeOp(pane, page, objects, selected.map((o) => o.id))); select([]); })}
      </div>
      {open === 'tint' && (
        <div className="row tints" role="group" aria-label="Card colour">
          {PICK.map((t) => <button key={t} className="tint" aria-label={t} aria-pressed={(one || cards[0]).tint === t} style={{ background: TINTS[t].fill, borderColor: TINTS[t].line }} onClick={() => (one ? patch({ tint: t }) : change(cards.map((c) => ({ ...c, tint: t }))))} />)}
        </div>
      )}
      {open === 'from' && quote && (
        <div className="card-fields from">
          <label>From<input value={quote.from || ''} maxLength={200} placeholder="Book, author or website" onChange={(e) => patch({ from: e.target.value.trimStart() || undefined }, `from:${quote.id}`)} /></label>
          <label>Link<input key={quote.id} type="url" defaultValue={quote.url || ''} maxLength={1000} placeholder="https://" onBlur={(e) => { const url = asLink(e.target.value) || undefined; if (url !== quote.url) patch({ url }); }} /></label>
        </div>
      )}
      {open === 'details' && one?.type === 'card' && (
        <div className="card-fields">
          <label>Owner<input value={one.owner || ''} maxLength={60} placeholder="Name" onChange={(e) => patch({ owner: e.target.value.trimStart() || undefined }, `owner:${one.id}`)} /></label>
          <label>Due<input type="date" value={one.due || ''} onChange={(e) => patch({ due: e.target.value || undefined })} /></label>
          <label>Status<select value={one.status || 'todo'} onChange={(e) => patch({ status: e.target.value, kind: 'task' })}>{Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
      )}
    </div>
  );
}
