// Shown with the Library scope: how many library boards this person can search, and, for the
// open board, whether it is in the library. Only its owner can add it or take it out, and only
// once it is saved to the organisation.
import { useEffect, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { get as apiGet, put as apiPut } from '../lib/api.js';

const STATUS = { pending: 'Reading this board…', ready: 'In the library', failed: 'Could not be read' };

export function LibraryBar({ board, status, toast }) {
  const [state, setState] = useState(null);
  const [count, setCount] = useState(status?.boards ?? null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      const [s, l] = await Promise.all([apiGet(`/api/astra/library/${encodeURIComponent(board.id)}`), apiGet('/api/astra/library')]);
      setState(s);
      setCount(l.boards.length);
      return s;
    } catch (e) { setState({ error: e.message }); return null; }
  }
  useEffect(() => { if (status?.available) refresh(); }, [board.id, status?.available]); // eslint-disable-line react-hooks/exhaustive-deps
  // While a board is being read, check again shortly.
  useEffect(() => {
    if (state?.status !== 'pending') return undefined;
    const t = setTimeout(refresh, 1500);
    return () => clearTimeout(t);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!status?.available) return <p className="astra-note muted" data-testid="astra-library-bar">{status?.message || 'The library is not available.'}</p>;

  async function toggle(include) {
    setBusy(true);
    try {
      setState(await apiPut(`/api/astra/library/${encodeURIComponent(board.id)}`, { include }));
      await refresh();
      toast(include ? 'Added to the Astra library. People who can open this board can now search it.' : 'Taken out of the Astra library.');
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="astra-library" data-testid="astra-library-bar">
      <p><Icon name="book" size={16} />{count == null ? 'Library' : `${count} board${count === 1 ? '' : 's'} you can open ${count === 1 ? 'is' : 'are'} in the library.`}</p>
      {state?.error ? <p className="astra-note muted">{state.error}</p>
        : !state ? null
          : !state.stored ? <p className="astra-note muted">Save this board to your organisation to add it to the library.</p>
            : (
              <div className="row">
                <span className={`astra-libstate ${state.inLibrary ? state.status : 'out'}`} data-testid="astra-library-state">
                  {state.inLibrary ? `${STATUS[state.status]}${state.status === 'ready' ? ` · ${state.passages} passages` : ''}` : 'This board is not in the library'}
                </span>
                {state.canChange && (state.inLibrary
                  ? <button className="btn ghost small" onClick={() => toggle(false)} disabled={busy} data-testid="astra-library-remove">Take out</button>
                  : <button className="btn small" onClick={() => toggle(true)} disabled={busy} data-testid="astra-library-add">Add this board</button>)}
              </div>
            )}
      {state?.inLibrary && state.message && <p className="astra-note muted">{state.message}</p>}
    </div>
  );
}
