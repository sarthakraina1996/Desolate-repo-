// The template gallery. Previews are the real objects drawn small, so what you see is what is added.
import { useMemo, useState } from 'react';
import { Dialog, useToast } from '../ui/common.jsx';
import { TEMPLATES } from '@shared/templates.js';
import { blockSvg, isBlock, actionsOf, actionsCsv, STATUSES, dueText } from '@shared/cards.js';
import { shapeSvg, unionBounds } from './ink.js';
import { download, safeName } from './exports.js';
import { Icon } from '../ui/icons.jsx';

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
function preview(objects) {
  const b = unionBounds(objects);
  const inner = objects.map((o) => {
    if (isBlock(o)) return blockSvg(o);
    if (o.type === 'text') return `<text x="${o.x}" y="${o.y}" font-family="Manrope, sans-serif" font-weight="800" font-size="${o.size}" fill="${o.color}">${esc(o.text)}</text>`;
    const s = shapeSvg(o), st = `fill="none" stroke="${o.color}" stroke-width="${o.width}" stroke-linecap="round" stroke-linejoin="round"`;
    return s.ellipse ? `<ellipse cx="${s.ellipse.cx}" cy="${s.ellipse.cy}" rx="${s.ellipse.rx}" ry="${s.ellipse.ry}" ${st}/>` : `<path d="${s.d}" ${st}/>`;
  }).join('');
  return { box: `${b.x - 20} ${b.y - 20} ${b.w + 40} ${b.h + 40}`, inner };
}

// The ones most used in this workspace, on the start page.
const FAVOURITES = { education: ['lesson', 'mindmap', 'venn', 'optics', 'lab'], corporate: ['kanban', 'agenda', 'swot', 'timeline', 'mindmap'] };
export function TemplateStrip({ workspace, onPick, disabled }) {
  const list = useMemo(() => (FAVOURITES[workspace] || FAVOURITES.education).map((id) => TEMPLATES.find((t) => t.id === id)).map((t) => ({ ...t, view: preview(t.build()) })), [workspace]);
  return (
    <div className="tpl-strip">
      {list.map((t) => (
        <button key={t.id} className="tpl" onClick={() => onPick(t)} disabled={disabled} data-testid={`start-${t.id}`}>
          <svg viewBox={t.view.box} aria-hidden="true" preserveAspectRatio="xMidYMid meet" dangerouslySetInnerHTML={{ __html: t.view.inner }} />
          <b>{t.name}</b>
        </button>
      ))}
    </div>
  );
}

export function TemplateGallery({ workspace, onPick, everything }) {
  const [group, setGroup] = useState(everything ? 'all' : workspace === 'corporate' ? 'corporate' : 'education');
  const [q, setQ] = useState('');
  const all = useMemo(() => TEMPLATES.map((t) => ({ ...t, view: preview(t.build()) })), []);
  const needle = q.trim().toLowerCase();
  const shown = all.filter((t) => (needle ? `${t.name} ${t.about}`.toLowerCase().includes(needle) : group === 'all' || t.group === group || t.group === 'both')).sort((a, b) => (a.group === 'both') - (b.group === 'both'));
  return (
    <>
      <div className="tpl-top">
        <div className="seg" role="group" aria-label="Kind of template">
          {[...(everything ? [['all', 'All']] : []), ['education', 'Lessons'], ['corporate', 'Meetings']].map(([k, l]) => <button key={k} aria-pressed={!needle && group === k} onClick={() => { setGroup(k); setQ(''); }}>{l}</button>)}
        </div>
        <input className="input" type="search" placeholder="Search templates" aria-label="Search templates" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="tpl-grid">
        {shown.map((t) => (
          <button key={t.id} className="tpl" onClick={() => onPick(t)} data-testid={`template-${t.id}`}>
            <svg viewBox={t.view.box} aria-hidden="true" preserveAspectRatio="xMidYMid meet" dangerouslySetInnerHTML={{ __html: t.view.inner }} />
            <b>{t.name}</b><span>{t.about}</span>
          </button>
        ))}
        {!shown.length && <p className="muted">No template matches that. Try another word.</p>}
      </div>
    </>
  );
}

export function TemplatesDialog({ workspace, onPick, onClose }) {
  return <Dialog title="Templates" wide="gallery" onClose={onClose}><TemplateGallery workspace={workspace} onPick={onPick} /></Dialog>;
}

export function ActionsDialog({ board, onGo, onClose }) {
  const toast = useToast();
  const rows = actionsOf(board);
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const late = rows.filter((r) => r.due && r.due < today && r.status !== 'done').length;
  return (
    <Dialog title="Actions on this board" wide onClose={onClose} footer={rows.length ? <button className="btn" onClick={async () => { try { await download(new Blob([actionsCsv(rows)], { type: 'text/csv' }), `${safeName(board.title)} actions.csv`); } catch (e) { toast(e.message); } }}><Icon name="download" />Download as CSV</button> : null}>
      {!rows.length ? <p className="muted">No actions yet. Add a task card, or give any card an owner or a due date, and it appears here.</p> : (
        <>
          <p className="muted small">{rows.filter((r) => r.status !== 'done').length} open{late ? `, ${late} past the due date` : ''}. Choose one to go to its card.</p>
          <ul className="action-list">
            {rows.map((r) => (
              <li key={r.id}><button onClick={() => onGo(r)} data-testid="action-row">
                <span className={`st ${r.status}`}>{STATUSES[r.status]}</span>
                <b>{r.text}</b>
                <span className="muted">{r.owner || 'No owner'}</span>
                <span className={r.due && r.due < today && r.status !== 'done' ? 'late' : 'muted'}>{r.due ? dueText(r.due) : 'No date'}</span>
              </button></li>
            ))}
          </ul>
        </>
      )}
    </Dialog>
  );
}
