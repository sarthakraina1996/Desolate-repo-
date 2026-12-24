// The bar for a selection with no tools of its own: handwriting, shapes, equations, or a mixture.
import { useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { lookUpUrl } from '@shared/clip.js';
import { askPart } from './selection.js';

export default function PickBar({ box, room, selected, onMove, onCopy, onDelete, onEdit }) {
  const ref = useRef(null);
  const [w, setW] = useState(420);
  useLayoutEffect(() => { if (ref.current && ref.current.offsetWidth !== w) setW(ref.current.offsetWidth); });
  const stop = (e) => e.stopPropagation();
  const words = selected.map((o) => (o.type === 'text' || o.type === 'card' ? o.text : o.type === 'zone' ? o.title : o.type === 'math' ? o.src : '')).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const ink = selected.filter((o) => o.type === 'stroke' && o.tool !== 'highlighter');
  const above = box.y - 72, top = above >= room.top ? above : Math.min(room.h - 64, box.y + box.h + 52);
  return (
    <div className="block-bar" ref={ref} role="toolbar" aria-label="Selection tools" data-testid="pick-bar" onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} onDoubleClick={stop} onKeyDown={stop}
      style={{ left: Math.max(8, Math.min(room.w - w - 8, box.x + box.w / 2 - w / 2)), top }}>
      <div className="row">
        <button className="btn ghost" onPointerDown={onMove} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onMove(e); }} style={{ touchAction: 'none', cursor: 'grab' }}><Icon name="move" size={20} />Move</button>
        {words ? <a className="btn ghost" href={lookUpUrl(words)} target="_blank" rel="noopener noreferrer" onClick={() => askPart('look', { words })}><Icon name="search" size={20} />Google</a>
          : ink.length > 0 && <button className="btn ghost" onClick={() => askPart('read', { ink })}><Icon name="search" size={20} />Google</button>}
        {onEdit && <button className="btn ghost" onClick={onEdit}><Icon name="text" size={20} />Edit</button>}
        <button className="btn ghost" onClick={onCopy}><Icon name="copy" size={20} />Copy</button>
        <button className="btn ghost icon-only" aria-label="Delete" title="Delete" onClick={onDelete}><Icon name="trash" size={22} /></button>
      </div>
    </div>
  );
}
