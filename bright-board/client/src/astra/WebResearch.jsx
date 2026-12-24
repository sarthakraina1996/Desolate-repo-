// Astra web research. The person types a question; the server turns it into a short public query
// (names, contacts, IDs and money amounts taken out) and shows it here. Only that query, once
// approved, goes to Google. Without live lookup (not set up, not allowed, or today's cap used)
// the person can open a Google search themselves; Astra never pretends it searched.
import { useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { CLAUDE } from '../edition.js';
import { post as apiPost } from '../lib/api.js';
import { layerOf } from '@shared/board-model.js';
import { googleSearchUrl } from '@shared/astra/query.js';
import { referenceCard } from './place.js';

const fmtTime = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const ENGINE = CLAUDE ? 'Claude' : 'Google';

export function WebItem({ item, board, store, activePane, frameFor, toast }) {
  const prep = item.prepared;
  const [query, setQuery] = useState(prep.query);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const openUrl = googleSearchUrl(query.trim());

  async function search() {
    setBusy(true);
    setError(null);
    try {
      setResult(await apiPost('/api/astra/web/search', { query: query.trim(), language: item.language }));
    } catch (e) {
      setError(e.message);
      if (e.data?.suggestion) setQuery(e.data.suggestion);
    } finally { setBusy(false); }
  }

  return (
    <article className="astra-item" data-testid="astra-web">
      <p className="astra-asked"><b>Web</b> · <q>{item.prompt}</q></p>
      {!result && (
        <div className="astra-webq">
          <label className="menu-label" htmlFor={`webq-${item.id}`}>Only this text goes to {ENGINE}</label>
          <input id={`webq-${item.id}`} value={query} maxLength={200} onChange={(e) => setQuery(e.target.value)} data-testid="astra-web-query" />
          {prep.removed?.length > 0 && <p className="astra-note muted" data-testid="astra-web-removed">Taken out before sending: {prep.removed.join(', ')}.</p>}
          <p className="astra-note muted">{prep.message}</p>
          {error && <p className="astra-note" role="alert"><Icon name="warning" size={16} />{error}</p>}
          <div className="row">
            {prep.live && <button className="btn primary" onClick={search} disabled={busy || !query.trim()} data-testid="astra-web-search"><Icon name="search" size={18} />{busy ? 'Searching…' : (CLAUDE ? 'Search the web' : 'Search Google')}</button>}
            <a className={`btn${prep.live ? '' : ' primary'}`} href={openUrl} target="_blank" rel="noopener noreferrer" data-testid="astra-web-open"><Icon name="web" size={18} />Open Google Search</a>
          </div>
        </div>
      )}
      {result && <WebResult r={result} board={board} store={store} activePane={activePane} frameFor={frameFor} toast={toast} />}
    </article>
  );
}

function WebResult({ r, board, store, activePane, frameFor, toast }) {
  const byId = new Map(r.sources.map((s) => [s.id, s]));
  const parts = String(r.answer).split(/(\[w\d{1,2}\])/g);
  return (
    <div data-testid="astra-web-result" data-mode={r.mode}>
      {r.mode === 'live' ? (
        <div className="astra-answer">
          {parts.map((p, i) => {
            const m = /^\[(w\d+)\]$/.exec(p);
            if (!m) return <span key={i}>{p}</span>;
            const s = byId.get(m[1]);
            return s ? <a key={i} className="cite" href={`#web-${r.retrievedAt}-${s.id}`} title={s.title}>{m[1].slice(1)}</a> : null;
          })}
        </div>
      ) : (
        <div className="notice warn"><Icon name="warning" size={20} /><span>{r.answer || `${ENGINE} returned no sources, so no answer is shown.`}</span></div>
      )}
      {r.notes?.map((t) => <p key={t} className="astra-note"><Icon name="warning" size={16} />{t}</p>)}
      {r.sources.length > 0 && (
        <div className="astra-sources" aria-label="Web sources">
          <p className="menu-label">Sources · retrieved {fmtTime(r.retrievedAt)}</p>
          {r.sources.map((s) => <WebSource key={s.id} s={s} anchor={`web-${r.retrievedAt}-${s.id}`} board={board} store={store} activePane={activePane} frameFor={frameFor} toast={toast} />)}
        </div>
      )}
      {r.suggestionsHtml && (
        // Google's search suggestions, shown as provided, in a frame that cannot run scripts
        // or reach this page.
        <iframe className="astra-suggestions" title="Google Search suggestions" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={r.suggestionsHtml} data-testid="astra-web-suggestions" />
      )}
      <div className="row">
        <a className="btn ghost small" href={r.openUrl} target="_blank" rel="noopener noreferrer">Open this search on Google</a>
      </div>
      {r.model && <p className="astra-meta">Answered by {r.model.where}{r.model.ms ? ` · ${(r.model.ms / 1000).toFixed(1)} s` : ''}</p>}
    </div>
  );
}

function WebSource({ s, anchor, board, store, activePane, frameFor, toast }) {
  const [added, setAdded] = useState(null);
  const link = s.url || s.via;
  const target = activePane?.type === 'board' ? activePane : board.panes.find((p) => p.type === 'board');
  function add() {
    if (!target) return toast('Add a whiteboard pane to place a reference.');
    if (target.locked) return toast(`${target.title} is locked.`);
    const ref = { title: s.title, url: s.url, meta: `${s.publisher || 'Publisher not given'} · retrieved ${new Date(s.retrievedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })} · found with ${CLAUDE ? 'Claude' : 'Google Search'}` };
    const objects = referenceCard(ref, frameFor(target.id), layerOf(target, target.page) || []);
    store.apply({ kind: 'add', pane: target.id, page: target.page, objects });
    setAdded({ pane: target.id, page: target.page, ids: objects.map((o) => o.id) });
  }
  function undo() {
    store.apply({ kind: 'remove', pane: added.pane, page: added.page, ids: added.ids });
    setAdded(null);
  }
  return (
    <div className="astra-source web" id={anchor} data-testid="astra-web-source">
      <span className="cite static">{s.id.slice(1)}</span>
      <div>
        <a href={link} target="_blank" rel="noopener noreferrer"><b>{s.title}</b></a>
        <p className="muted">{s.publisher || 'Publisher not given'} · {s.published ? `Published ${s.published}` : 'Publication date not given'}</p>
        <p className="astra-url">{s.url || <>Through Google’s link: {s.via}</>}</p>
      </div>
      {added
        ? <button className="btn ghost small" onClick={undo} data-testid="astra-web-undo">Undo</button>
        : <button className="btn ghost small" onClick={add} disabled={!s.url} title={s.url ? 'Add a reference card to the board' : 'Only confirmed public links can be added'} data-testid="astra-web-add">Add reference</button>}
    </div>
  );
}
