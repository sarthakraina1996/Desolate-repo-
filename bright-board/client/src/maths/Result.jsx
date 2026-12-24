// A maths result: the answer typeset, how it was checked, and each step or line with its mark.
import { useMemo } from 'react';
import { Icon } from '../ui/icons.jsx';
import { ObjectEl } from '../board/Surface.jsx';
import { mathObject, useMaths } from './render.js';

export function Tex({ tex, size = 21, color = '#152445', label }) {
  const ready = useMaths();
  const o = useMemo(() => { if (!ready || !tex) return null; try { return mathObject({ src: label || tex, tex, size, color }); } catch { return null; } }, [ready, tex, size, color]);
  if (!o) return <span className="tex-plain">{label || tex}</span>;
  return <span className="tex"><svg width={o.w} height={o.h} viewBox={`0 0 ${o.w} ${o.h}`} style={{ maxWidth: '100%', height: 'auto' }}><ObjectEl o={o} /></svg></span>;
}
export function GraphView({ graph }) {
  return <svg className="graph-view" viewBox={`0 0 ${graph.w} ${graph.h}`} data-testid="graph-preview"><ObjectEl o={{ ...graph, x: 0, y: 0 }} /></svg>;
}

export function Result({ r }) {
  return (
    <div className="maths-result" data-testid="maths-result" data-tone={r.badge?.tone}>
      {r.tex ? <div className="answer" title={r.title}><Tex tex={r.tex} size={25} color="#223F86" label={r.title} /></div> : <p className="answer-text">{r.title}</p>}
      {r.badge && <p className={`check-badge ${r.badge.tone}`} data-testid="maths-badge"><Icon name={r.badge.tone === 'ok' ? 'check' : r.badge.tone === 'bad' ? 'close' : 'warning'} size={16} />{r.badge.text}</p>}
      {r.graph && <GraphView graph={r.graph} />}
      {r.rows.length > 0 && (
        <ol className="maths-rows">
          {r.rows.map((row, i) => (
            <li key={i} className={row.mark || ''} data-testid="maths-row" data-mark={row.mark || ''}>
              {row.mark && <span className="mark" role="img" aria-label={{ ok: 'Right', bad: 'Goes wrong here', carried: 'Carries the slip forward' }[row.mark]}><Icon name={row.mark === 'ok' ? 'check' : row.mark === 'bad' ? 'close' : 'down'} size={18} /></span>}
              <div>{row.tex ? <Tex tex={row.tex} label={row.src} /> : row.src && <code>{row.src}</code>}{row.note && <p className="muted">{row.note}</p>}</div>
            </li>
          ))}
        </ol>
      )}
      {r.notes.map((n) => <p key={n} className="muted small">{n}</p>)}
    </div>
  );
}
