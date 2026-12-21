// The Astra panel: choose what Astra reads (the scope is always shown before asking), pick a
// command, ask, and get an answer with citations that lead back to the page they came from.
// Anything Astra proposes for the board is shown as a preview first, added only when the person
// chooses, and can be taken off again with one Undo.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { get as apiGet, post as apiPost } from '../lib/api.js';
import { useSelection } from '../board/selection.js';
import { ObjectEl } from '../board/Surface.jsx';
import { layerOf } from '@shared/board-model.js';
import { collect, scopeLabel, SCOPES } from './extract.js';
import { textCard, sourceCard, quizPage, diagramPage, boundsOf } from './place.js';

const COMMANDS = [
  ['ask', 'Ask', 'Ask about this scope…'],
  ['explain', 'Explain', 'Anything to focus on? (optional)'],
  ['summarise', 'Summarise', 'Anything to focus on? (optional)'],
  ['simplify', 'Simplify', 'For whom? For example “Class 6” (optional)'],
  ['translate', 'Translate', 'Anything to note? (optional)'],
  ['quiz', 'Quiz', 'How many questions, what level? (optional)'],
  ['diagram', 'Diagram', 'Flow of steps, or a mind map? (optional)'],
  ['search', 'Find', 'Words to find…'],
];
const NEEDS_PROMPT = new Set(['ask', 'search']);
const LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['hinglish', 'Hinglish']];
const TOOL_LABEL = { insert_text: 'Add text to the board', insert_source_card: 'Add a source card', show_file_page: 'Show a file page', create_quiz: 'New quiz page', draw_diagram: 'New diagram page' };

export function useAstraStatus(open) {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    apiGet('/api/astra/status').then((s) => alive && setStatus(s), (e) => alive && setStatus({ error: e }));
    return () => { alive = false; };
  }, [open]);
  return status;
}

export default function AstraPanel({ board, store, activePane, frameFor, fitPage, visibleIds, onClose, toast, initial }) {
  const status = useAstraStatus(true);
  const selection = useSelection();
  const [scope, setScope] = useState(initial?.scope || 'page');
  const [command, setCommand] = useState(initial?.command || 'ask');
  const [language, setLanguage] = useState('en');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState([]);
  const list = useRef(null);
  const n = useRef(0);

  // Prefer the selection when there is one; fall back when it goes away.
  useEffect(() => { if (selection) setScope('selection'); else setScope((s) => (s === 'selection' ? 'page' : s)); }, [!!selection]);
  useEffect(() => { if (initial?.command) setCommand(initial.command); if (initial?.scope) setScope(initial.scope); }, [initial?.n]);
  // Show the start of each new answer (and the reading indicator while waiting).
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const last = busy ? el.querySelector('.astra-busy') : el.querySelector('.astra-item:last-of-type');
    if (last) el.scrollTop = Math.max(0, last.offsetTop - el.offsetTop - 12);
  }, [items.length, busy]);

  const label = scopeLabel(scope, activePane, selection);
  const denied = status?.error;
  const model = status?.model;
  const cmd = COMMANDS.find((c) => c[0] === command);
  const canSend = !busy && !denied && (!NEEDS_PROMPT.has(command) || prompt.trim()) && (scope !== 'selection' || selection) && (scope === 'help' || scope === 'board' || activePane || scope === 'selection');

  async function send() {
    if (!canSend) return;
    const id = ++n.current;
    const asked = { id, command, label: cmd[1], scope, scopeText: label, prompt: prompt.trim(), language };
    setBusy(true);
    try {
      const { panes, sources, skipped } = await collect(store, board, activePane, scope, selection);
      const r = await apiPost('/api/astra/ask', { command, prompt: prompt.trim(), language, scope: { kind: scope, label }, panes, sources, requestId: `r${Date.now()}-${id}` });
      setItems((x) => [...x, { ...asked, result: r, skipped }]);
      if (NEEDS_PROMPT.has(command)) setPrompt('');
    } catch (e) {
      setItems((x) => [...x, { ...asked, error: e.message || 'Astra could not answer.' }]);
    } finally { setBusy(false); }
  }

  // Leads to the page a source came from.
  function goTo(src) {
    if (src.pane === 'help') return;
    const pane = board.panes.find((p) => p.id === src.pane);
    if (!pane) { toast('That pane is no longer on this board.'); return; }
    store.change((b) => {
      const p = b.panes.find((x) => x.id === src.pane);
      if (p.type !== 'workbook' && src.page != null) p.page = Math.min(src.page, (p.type === 'board' ? p.pages.length : p.pageCount || 1) - 1);
      b.layout.active = p.id;
    });
    if (!visibleIds.includes(pane.id)) toast(`${pane.title} is not on screen. Use Split, or Show here instead from a pane menu.`);
  }

  return (
    <aside className="live-panel astra-panel" aria-label="Astra">
      <div className="astra-head">
        <span className="astra-mark" aria-hidden="true"><Icon name="astra" size={20} /></span>
        <h2>Astra</h2>
        <ModelChip status={status} />
        <button className="btn ghost icon-only" onClick={onClose} aria-label="Close Astra" title="Close"><Icon name="close" /></button>
      </div>
      <div className="astra-body" ref={list} aria-live="polite">
        {denied ? (
          <div className="notice warn"><Icon name="warning" size={20} /><span>{denied.message}</span></div>
        ) : !items.length && (
          <div className="astra-empty">
            <p><b>Ask about what is on your board.</b> Astra reads only the scope you choose below, cites where each part of an answer comes from, and shows anything it would add before you add it.</p>
            {model && model.state !== 'ready' && <p className="muted" data-testid="astra-no-model">{model.message} An administrator can connect a self-hosted model (see docs/ASTRA.md).</p>}
            <p className="muted">Handwriting and pictures are not read yet. Web research is not connected in this version.</p>
          </div>
        )}
        {items.map((it) => <Answer key={it.id} item={it} board={board} store={store} frameFor={frameFor} fitPage={fitPage} goTo={goTo} toast={toast} />)}
        {busy && <div className="astra-busy" role="status"><span className="spinner" aria-hidden="true" />{command === 'search' ? 'Finding passages…' : 'Astra is reading…'}</div>}
      </div>
      {!denied && (
        <div className="astra-compose">
          <div className="astra-scope" role="radiogroup" aria-label="What Astra reads">
            {Object.entries(SCOPES).map(([k, l]) => (
              <button key={k} role="radio" aria-checked={scope === k} className="astra-chip" data-testid={`astra-scope-${k}`}
                disabled={(k === 'selection' && !selection) || ((k === 'page' || k === 'pane') && !activePane)}
                title={k === 'selection' && !selection ? 'Select something on the board first (Select tool)' : undefined}
                onClick={() => setScope(k)}>{l}</button>
            ))}
          </div>
          <p className="astra-reads" data-testid="astra-scope-label"><Icon name="search" size={16} />Astra reads: <b>{label}</b></p>
          <div className="astra-commands" role="radiogroup" aria-label="Command">
            {COMMANDS.map(([k, l]) => (
              <button key={k} role="radio" aria-checked={command === k} className="astra-chip" data-testid={`astra-cmd-${k}`} onClick={() => setCommand(k)}
                title={status?.commands?.[k]?.needsModel && model?.state !== 'ready' ? 'Needs Astra’s model. Without it, Astra shows the matching passages.' : undefined}>{l}</button>
            ))}
          </div>
          <div className="astra-input">
            <textarea rows={2} value={prompt} maxLength={2000} placeholder={cmd[2]} aria-label={cmd[2]} data-testid="astra-prompt"
              onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <div className="astra-send-row">
              <select value={language} onChange={(e) => setLanguage(e.target.value)} aria-label={command === 'translate' ? 'Translate into' : 'Answer in'} data-testid="astra-language">
                {LANGS.map(([k, l]) => <option key={k} value={k}>{command === 'translate' ? `Into ${l}` : l}</option>)}
              </select>
              <button className="btn primary" onClick={send} disabled={!canSend} data-testid="astra-send"><Icon name="astra" size={18} />{cmd[1]}</button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}

function ModelChip({ status }) {
  const m = status?.model;
  if (!m) return <span className="astra-model muted" data-testid="astra-model">Checking…</span>;
  const ready = m.state === 'ready';
  return (
    <span className={`astra-model ${ready ? 'ok' : 'off'}`} data-testid="astra-model" title={ready ? `${m.where}. Board content stays there.` : m.message}>
      <span className="dot" aria-hidden="true" />{ready ? m.where : m.state === 'off' ? 'No model connected' : m.state === 'blocked' ? 'Model blocked' : 'Model unavailable'}
    </span>
  );
}

// An answer with citation chips; [c1] markers become buttons that lead to the source.
function Answer({ item, board, store, frameFor, fitPage, goTo, toast }) {
  const r = item.result;
  const byId = useMemo(() => new Map((r?.sources || []).map((s) => [s.id, s])), [r]);
  const [open, setOpen] = useState(false);
  if (item.error) {
    return (
      <article className="astra-item">
        <AskedLine item={item} />
        <div className="notice warn" role="alert"><Icon name="warning" size={20} /><span>{item.error}</span></div>
      </article>
    );
  }
  const cited = r.cited.map((id) => byId.get(id)).filter(Boolean);
  const others = r.sources.filter((s) => !r.cited.includes(s.id));
  const parts = String(r.answer).split(/(\[c\d{1,3}\])/g);
  return (
    <article className="astra-item" data-testid="astra-answer" data-mode={r.mode}>
      <AskedLine item={item} />
      <div className="astra-answer">
        {parts.map((p, i) => {
          const m = /^\[(c\d+)\]$/.exec(p);
          if (!m) return <span key={i}>{p}</span>;
          const s = byId.get(m[1]);
          return s ? <button key={i} className="cite" data-testid={`cite-${m[1]}`} onClick={() => goTo(s)} title={s.label}>{m[1].slice(1)}</button> : null;
        })}
      </div>
      {r.unsupported && <p className="astra-flag" data-testid="astra-unsupported"><Icon name="warning" size={16} />Not supported by a cited source. Check it before using it.</p>}
      {r.notes?.map((t) => <p key={t} className="astra-note"><Icon name="warning" size={16} />{t}</p>)}
      {item.skipped && (item.skipped.ink > 0 || item.skipped.images > 0) && r.mode !== 'model' && (
        <p className="astra-note muted">Not read: {[item.skipped.ink && `${item.skipped.ink} handwritten mark${item.skipped.ink === 1 ? '' : 's'}`, item.skipped.images && `${item.skipped.images} picture${item.skipped.images === 1 ? '' : 's'}`].filter(Boolean).join(' and ')}.</p>
      )}
      {r.actions.map((a, i) => <Proposal key={i} action={a} sources={byId} board={board} store={store} frameFor={frameFor} fitPage={fitPage} toast={toast} />)}
      {cited.length > 0 && (
        <div className="astra-sources" aria-label="Sources">
          <p className="menu-label">Sources</p>
          {cited.map((s) => <Source key={s.id} s={s} goTo={goTo} />)}
        </div>
      )}
      {others.length > 0 && (
        <div className="astra-sources">
          <button className="linkbtn" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide' : 'Show'} {others.length} other passage{others.length === 1 ? '' : 's'} Astra read</button>
          {open && others.map((s) => <Source key={s.id} s={s} goTo={goTo} />)}
        </div>
      )}
      {r.model?.state === 'ready' && <p className="astra-meta">{r.model.where}{r.model.ms ? ` · ${(r.model.ms / 1000).toFixed(1)} s` : ''}</p>}
    </article>
  );
}

function AskedLine({ item }) {
  return (
    <p className="astra-asked">
      <b>{item.label}</b> · {item.scopeText}{item.prompt ? <>: <q>{item.prompt}</q></> : null}
    </p>
  );
}

function Source({ s, goTo }) {
  return (
    <div className="astra-source" data-testid="astra-source">
      <span className="cite static">{s.id.slice(1)}</span>
      <div>
        <b>{s.label}</b>
        <p className="muted">{s.quote.length > 220 ? `${s.quote.slice(0, 220)}…` : s.quote}</p>
      </div>
      {s.pane !== 'help' && <button className="btn ghost small" onClick={() => goTo(s)} aria-label={`Show ${s.label}`}>Show</button>}
    </div>
  );
}

// What a proposal would add, drawn small, then added on request and removable with Undo.
function Proposal({ action, sources, board, store, frameFor, fitPage, toast }) {
  const [added, setAdded] = useState(null);
  const pane = board.panes.find((p) => p.id === action.pane);
  const plan = useMemo(() => {
    if (!pane) return null;
    if (action.tool === 'show_file_page') return { kind: 'page', page: action.page - 1 };
    if (pane.type !== 'board') return null;
    const objects = layerOf(pane, pane.page) || [];
    const frame = frameFor(pane.id);
    if (action.tool === 'insert_text') {
      const cites = (action.citations || []).map((c) => sources.get(c)?.label).filter(Boolean);
      return { kind: 'add', objects: textCard(cites.length ? `${action.text}\n— Sources: ${cites.join('; ')}` : action.text, frame, objects) };
    }
    if (action.tool === 'insert_source_card') {
      const s = sources.get(action.source_id);
      return s ? { kind: 'add', objects: sourceCard(s, action.include_title, frame, objects) } : null;
    }
    const bg = pane.pages[pane.page]?.background || 'plain';
    if (action.tool === 'create_quiz') return { kind: 'page', newPage: quizPage(action, bg) };
    if (action.tool === 'draw_diagram') return { kind: 'page', newPage: diagramPage(action, bg) };
    return null;
    // Planned once per answer: the preview is exactly what will be added.
  }, [action]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!pane || !plan) return <p className="astra-note"><Icon name="warning" size={16} />This proposal no longer fits the board.</p>;
  const preview = plan.objects || plan.newPage?.objects;

  function add() {
    const p = board.panes.find((x) => x.id === action.pane);
    if (!p) return toast('That pane is no longer on this board.');
    if (p.locked) return toast(`${p.title} is locked. Unlock it to add to it.`);
    if (plan.kind === 'add') {
      store.apply({ kind: 'add', pane: p.id, page: p.page, objects: plan.objects });
      setAdded({ page: p.page, ids: plan.objects.map((o) => o.id) });
    } else if (plan.newPage) {
      const index = p.page + 1;
      store.apply({ kind: 'page.add', pane: p.id, index, page: plan.newPage });
      store.change(() => { p.page = index; });
      fitPage?.(p.id, plan.newPage.id, plan.newPage.objects);
      setAdded({ pageId: plan.newPage.id });
    }
  }
  function undo() {
    const p = board.panes.find((x) => x.id === action.pane);
    if (!p || !added) return;
    if (added.ids) store.apply({ kind: 'remove', pane: p.id, page: added.page, ids: added.ids });
    else {
      const index = p.pages.findIndex((pg) => pg.id === added.pageId);
      if (index >= 0) store.apply({ kind: 'page.remove', pane: p.id, index, page: p.pages[index] });
    }
    setAdded(null);
  }

  if (plan.kind === 'page' && plan.page != null) {
    return (
      <div className="astra-proposal" data-testid="astra-proposal">
        <p className="menu-label">{TOOL_LABEL[action.tool]}</p>
        <button className="btn" onClick={() => { store.change((b) => { const x = b.panes.find((q) => q.id === pane.id); x.page = plan.page; b.layout.active = x.id; }); }} data-testid="astra-apply">Go to page {plan.page + 1} of {pane.title}</button>
      </div>
    );
  }
  return (
    <div className="astra-proposal" data-testid="astra-proposal">
      <p className="menu-label">{TOOL_LABEL[action.tool]} · {pane.title}{plan.newPage ? ' · new page' : ''}</p>
      <Preview objects={preview} />
      {action.tool === 'create_quiz' && (
        <details className="astra-key">
          <summary>Answer key (only you see this; it is not written on the page)</summary>
          <ol>{action.questions.map((q, i) => <li key={i}>{'ABCD'[q.answer]}. {q.options[q.answer]}</li>)}</ol>
        </details>
      )}
      <div className="row">
        {added
          ? <><span className="ok-text" role="status"><Icon name="check" size={16} />Added</span><button className="btn" onClick={undo} data-testid="astra-undo"><Icon name="undo" size={18} />Undo</button></>
          : <button className="btn primary" onClick={add} data-testid="astra-apply"><Icon name="plus" size={18} />Add to board</button>}
      </div>
    </div>
  );
}

function Preview({ objects }) {
  const b = objects.map(boundsOf).filter(Boolean).reduce((a, x) => ({ x1: Math.min(a.x1, x.x), y1: Math.min(a.y1, x.y), x2: Math.max(a.x2, x.x + x.w), y2: Math.max(a.y2, x.y + x.h) }), { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity });
  if (!Number.isFinite(b.x1)) return null;
  const pad = 20;
  return (
    <svg className="astra-preview" viewBox={`${b.x1 - pad} ${b.y1 - pad} ${b.x2 - b.x1 + pad * 2} ${b.y2 - b.y1 + pad * 2}`} role="img" aria-label="Preview of what will be added" data-testid="astra-preview">
      {objects.map((o) => <ObjectEl key={o.id} o={o} />)}
    </svg>
  );
}
