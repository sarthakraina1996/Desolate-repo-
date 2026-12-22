// A worked answer in the Astra panel, with a preview of what it would add and one-step Undo.
import { useMemo, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { layerOf } from '@shared/board-model.js';
import { Result } from '../maths/Result.jsx';
import { column, placeGraph } from '../maths/work.js';

export function MathsItem({ item, board, store, activePane, frameFor, toast, asked, Preview }) {
  const [added, setAdded] = useState(null);
  const r = item.maths;
  const pane = activePane?.type === 'board' ? activePane : board.panes.find((p) => p.type === 'board');
  // Planned once: the preview is exactly what will be added.
  const plan = useMemo(() => {
    if (!r || !pane) return null;
    const objects = layerOf(pane, pane.page) || [], frame = frameFor(pane.id);
    try { return { pane: pane.id, objects: r.graph ? [placeGraph(r.graph, frame, objects)] : column(r.board.filter((l) => l.tex), frame, objects) }; } catch { return null; }
  }, [r]); // eslint-disable-line react-hooks/exhaustive-deps
  function add() {
    const p = board.panes.find((x) => x.id === plan.pane);
    if (!p) return toast('That pane is no longer on this board.');
    if (p.locked) return toast(`${p.title} is locked. Unlock it to add to it.`);
    store.apply({ kind: 'add', pane: p.id, page: p.page, objects: plan.objects });
    setAdded({ page: p.page });
  }
  return (
    <article className="astra-item" data-testid="astra-maths">
      {asked}
      {item.error && <div className="notice warn" role="alert"><Icon name="warning" size={20} /><span>{item.error}</span></div>}
      {r && <Result r={r.graph ? { ...r, graph: null } : r} />}
      {r && plan && (
        <div className="astra-proposal" data-testid="astra-proposal">
          <p className="menu-label">{r.graph ? 'Add graph' : 'Add working'} · {board.panes.find((p) => p.id === plan.pane)?.title}</p>
          <Preview objects={plan.objects} />
          <div className="row">
            {added ? <><span className="ok-text" role="status"><Icon name="check" size={16} />Added</span><button className="btn" data-testid="astra-undo" onClick={() => { store.apply({ kind: 'remove', pane: plan.pane, page: added.page, ids: plan.objects.map((o) => o.id) }); setAdded(null); }}><Icon name="undo" size={18} />Undo</button></>
              : <button className="btn primary" onClick={add} data-testid="astra-apply"><Icon name="plus" size={18} />Add to board</button>}
          </div>
        </div>
      )}
      {r && <p className="astra-meta">Worked out on this device by the maths engine, not by a language model. Angles in {r.angle === 'deg' ? 'degrees' : 'radians'}.</p>}
    </article>
  );
}
