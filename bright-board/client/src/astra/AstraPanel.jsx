// The Astra panel: choose what Astra reads (the scope is always shown before asking), pick a
// command, ask, and get an answer with citations that lead back to the page they came from.
// Anything Astra proposes for the board is shown as a preview first, added only when the person
// chooses, and can be taken off again with one Undo.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { useRouter } from '../ui/common.jsx';
import { pull } from '../lib/sync.js';
import { get as apiGet, post as apiPost } from '../lib/api.js';
import { useSelection } from '../board/selection.js';
import { ObjectEl } from '../board/Surface.jsx';
import { layerOf } from '@shared/board-model.js';
import { collect, scopeLabel, SCOPES } from './extract.js';
import { textCard, sourceCard, quizPage, diagramPage, textPage, boundsOf } from './place.js';
import { WebItem } from './WebResearch.jsx';
import { LibraryBar } from './LibraryBar.jsx';
import { OcrItem } from './OcrItem.jsx';
import { ocrTarget } from './ocr.js';
import { MathsItem } from './MathsItem.jsx';
import { mathsAsk } from './mathsAsk.js';
import { loadBrain, workOut, meaning, TALK } from './brain.js';
import { ALONE, CLAUDE, DEVICE } from '../edition.js';
import { DictateButton, ReadAloud } from '../voice/Voice.jsx';

const COMMANDS = [
  ['ask', 'Ask', 'Ask, or say what you need…'],
  ['explain', 'Explain', 'Anything to focus on? (optional)'],
  ['summarise', 'Summarise', 'Anything to focus on? (optional)'],
  ['simplify', 'Simplify', 'For whom? For example “Class 6” (optional)'],
  ['translate', 'Translate', 'Anything to note? (optional)'],
  ['quiz', 'Quiz', 'How many questions, what level? (optional)'],
  ['diagram', 'Diagram', 'Flow of steps, or a mind map? (optional)'],
  ['search', 'Find', 'Words to find…'],
  ['solve', 'Solve', 'An equation, or leave empty to use the scope'],
  ['verify', 'Check', 'A statement or working, or leave empty to use the scope'],
  ['graph', 'Graph', 'For example y = x^2 - 4, or leave empty to use the scope'],
];
// Worked out by the maths engine on this device, so these never need the model.
const MATHS = new Set(['solve', 'verify', 'graph']);
const NEEDS_PROMPT = new Set(['ask', 'search']);
const LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['hinglish', 'Hinglish']];
const TOOL_LABEL = { insert_text: 'Add text to the board', insert_source_card: 'Add a source card', show_file_page: 'Show a file page', create_quiz: 'New quiz page', draw_diagram: 'New diagram page', insert_page: 'Prepared section' };

export function useAstraStatus(open, refresh = 0) {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    apiGet('/api/astra/status').then((s) => alive && setStatus(s), (e) => alive && setStatus({ error: e }));
    return () => { alive = false; };
  }, [open, refresh]);
  return status;
}

const SHORT = matchMedia('(max-height: 700px)');

export default function AstraPanel({ owner, board, store, activePane, frameFor, fitPage, visibleIds, onClose, toast, initial, act }) {
  const { go } = useRouter();
  const selection = useSelection();
  const [scope, setScope] = useState(initial?.scope || 'page');
  // Library and web availability can change while the panel is open (an admin switch, today's
  // cap), so they are checked again when those scopes are chosen.
  const status = useAstraStatus(true, scope === 'web' || scope === 'library' ? scope : 'board');
  const [command, setCommand] = useState(initial?.command || 'ask');
  const [language, setLanguage] = useState('en');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState([]);
  const list = useRef(null);
  const n = useRef(0);
  // Words are enough, so what Astra reads and the list of commands stay folded until they are asked for.
  // On a short screen they fold again after each question, so that answers have room.
  const [short, setShort] = useState(SHORT.matches);
  const [choosing, setChoosing] = useState(false);
  useEffect(() => { const on = () => setShort(SHORT.matches); SHORT.addEventListener('change', on); return () => SHORT.removeEventListener('change', on); }, []);
  useEffect(() => { if (short) setChoosing(false); }, [items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const folded = !choosing;
  // Once there is an answer, the choices keep to one line each and scroll sideways; what is chosen stays in view.
  const choices = useRef(null);
  useEffect(() => {
    choices.current?.querySelectorAll('.astra-chip[aria-checked="true"]').forEach((el) => {
      const row = el.parentElement;
      row.scrollLeft = el.offsetLeft - row.offsetLeft - (row.clientWidth - el.offsetWidth) / 2;
    });
  }, [items.length, scope, command, folded]);

  // Prefer the selection when there is one; fall back when it goes away.
  useEffect(() => { if (selection) setScope('selection'); else setScope((s) => (s === 'selection' ? 'page' : s)); }, [!!selection]);
  useEffect(() => {
    if (initial?.command) setCommand(initial.command);
    if (initial?.scope) setScope(initial.scope);
    if (initial?.prompt) setPrompt(initial.prompt);
    if (initial?.prep) setItems((x) => (x.some((it) => it.kind === 'prep' && it.prepId === initial.prep) ? x : [...x, { id: ++n.current, kind: 'prep', prepId: initial.prep }]));
  }, [initial?.n]);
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
  const web = scope === 'web';
  const ocr = !web && !['library', 'help'].includes(scope) ? ocrTarget(activePane) : null;
  function readText() {
    const id = ++n.current;
    setItems((x) => [...x, { id, kind: 'ocr', paneId: activePane.id, page: activePane.page || 0, label: ocr.label, ocrKind: ocr.kind }]);
  }
  const needsPrompt = NEEDS_PROMPT.has(command) || web || scope === 'library';
  const canSend = !busy && !denied && (!needsPrompt || prompt.trim()) && (scope !== 'selection' || selection)
    && (['help', 'board', 'library', 'web', 'selection'].includes(scope) || activePane) && (scope !== 'library' || status?.library?.available);

  // Web: the server proposes the public query; nothing is searched until it is approved.
  async function prepareWeb() {
    const id = ++n.current;
    setBusy(true);
    try {
      const prepared = await apiPost('/api/astra/web/prepare', { prompt: prompt.trim() });
      setItems((x) => [...x, { id, kind: 'web', prompt: prompt.trim(), prepared, language }]);
      setPrompt('');
    } catch (e) {
      setItems((x) => [...x, { id, command: 'web', label: 'Web', scopeText: 'The web', prompt: prompt.trim(), error: e.message }]);
    } finally { setBusy(false); }
  }

  async function send() {
    if (!canSend) return;
    if (web) return prepareWeb();
    if (command === 'ask' && !['library', 'help'].includes(scope)) return tell(prompt.trim());
    if (folded && command !== 'ask') setTimeout(() => setCommand('ask')); // its button cannot be seen, so it is for one time
    return run(command, prompt.trim());
  }

  // Said in plain words: the built-in AI finds out what is wanted, and it is done, answered or offered.
  const modelReady = model?.state === 'ready';
  const put = (it) => setItems((x) => [...x, it]);
  async function tell(words) {
    let plan = null;
    setBusy(true);
    try { plan = await loadBrain().then((understand) => understand(words)); } catch { /* the question is asked as it always was */ } finally { setBusy(false); }
    if (!plan) return run('ask', words);
    const { kind, d } = plan;
    if (plan.sure) return follow(kind, d, words, plan);
    // Not sure: with a model connected the words go to it as a question; without one, say so and offer.
    if (modelReady && !(plan.maybe && plan.choices.length)) return run('ask', words);
    if (plan.maybe && plan.choices.length) { put({ id: ++n.current, kind: 'told', prompt: words, say: 'I am not sure what you mean. Is it one of these?', choices: plan.choices, question: true }); setPrompt(''); return undefined; }
    return run('ask', words, { choices: plan.choices });
  }
  async function follow(kind, d, words, plan = null) {
    const id = ++n.current, asked = { id, command: 'ask', label: 'Ask', scope, scopeText: label, prompt: words, language };
    const own = async (make) => { setBusy(true); try { const r = await make(); if (r) { put({ ...asked, scopeText: 'Built-in AI', result: r, choices: plan?.p > 0.7 ? null : plan?.choices }); setPrompt(''); } return r; } catch { return null; } finally { setBusy(false); } };
    if (kind in TALK && !(kind === 'none' && modelReady)) { put({ id, kind: 'told', prompt: words, say: TALK[kind], examples: kind !== 'none' }); setPrompt(''); return undefined; }
    if (kind === 'calc') return (await own(() => workOut(d, { board, activePane }))) || run('ask', words);
    if (kind === 'define') {
      // A model reads the page for it; on a page that says nothing about it, the word list answers.
      if (modelReady) return run('ask', words, { instead: () => meaning(d, { board, activePane }) });
      return (await own(() => meaning(d, { board, activePane }))) || run('ask', words);
    }
    if (kind === 'solve' || kind === 'check' || kind === 'graph') {
      if (kind === 'graph' && !d.maths) return done(kind, d, words, plan);
      return run(kind === 'check' ? 'verify' : kind, d.maths || '', { said: words });
    }
    if (kind === 'help') return run('ask', words, { scope: 'help' });
    // Beside an experiment, a model or a game, "this page" means the writing on the board too.
    const wide = scope === 'page' && ['sim', 'model', 'game'].includes(activePane?.type) ? 'board' : scope;
    if (kind === 'question' || kind === 'none') return run('ask', words, { scope: wide });
    if (kind === 'find') return run('search', d.words, { scope: wide });
    if (kind === 'read') { if (ocr) { readText(); setPrompt(''); } else put({ id, kind: 'told', prompt: words, say: 'There is no handwriting, picture or scan on this page to read.' }); return undefined; }
    if (['summarise', 'explain', 'simplify', 'diagram', 'quiz', 'translate'].includes(kind)) return run(kind, words, { language: kind === 'translate' ? d.language : undefined, clear: true, scope: wide });
    return done(kind, d, words, plan);
  }
  // A tool on the board. What was opened is said here, with what else it could have been.
  async function done(kind, d, words, plan) {
    const id = ++n.current, { KINDS } = await import('@shared/brain/plan.js'), name = KINDS[kind].label(d);
    let r;
    try { r = await act?.(kind, d); } catch (e) { r = { why: e.message }; }
    put({ id, kind: 'told', prompt: words, say: r?.ok ? r.say || name : r?.why || 'That cannot be done on this board.', ok: !!r?.ok, choices: (plan?.p > 0.7 ? [] : plan?.choices || []).filter((c) => c.kind !== kind).slice(0, 2), other: true });
    setPrompt('');
  }

  async function run(command, words, { said = null, scope: at = scope, language: lang = language, instead = null, choices = null, clear = false } = {}) {
    const id = ++n.current, c = COMMANDS.find((x) => x[0] === command), help = at === 'help';
    const label = help ? 'Bright Board help' : scopeLabel(at, activePane, selection);
    const asked = { id, command, label: c[1], scope: at, scopeText: label, prompt: said || words, language: lang, choices };
    if (MATHS.has(command)) {
      setBusy(true);
      try {
        setItems((x) => [...x, { ...asked, kind: 'maths', scopeText: words ? 'What you typed' : label }]);
        if (said) setPrompt('');
        const maths = await mathsAsk(command, words, { board, activePane, scope, selection });
        setItems((x) => x.map((it) => (it.id === id ? { ...it, maths } : it)));
      } catch (e) {
        setItems((x) => x.map((it) => (it.id === id ? { ...it, error: e.message } : it)));
      } finally { setBusy(false); }
      return;
    }
    setBusy(true);
    try {
      const { panes, sources, skipped } = await collect(store, board, activePane, at, selection);
      let r = await apiPost('/api/astra/ask', { command, prompt: words, language: lang, scope: { kind: at, label }, panes, sources, requestId: `r${Date.now()}-${id}` });
      if (r.mode === 'empty' && instead) r = (await instead().catch(() => null)) || r;
      setItems((x) => [...x, { ...asked, result: r, skipped }]);
      if (clear || NEEDS_PROMPT.has(command)) setPrompt('');
    } catch (e) {
      setItems((x) => [...x, { ...asked, error: e.message || 'Astra could not answer.' }]);
    } finally { setBusy(false); }
  }

  // Leads to the page a source came from; a library source on another board opens that board.
  async function goTo(src) {
    if (src.pane === 'help') return;
    if (src.board && src.board !== board.id) {
      try { await pull(owner); } catch { /* opened from this device's copy if there is one */ }
      sessionStorage.setItem('bb-astra-jump', JSON.stringify({ board: src.board, pane: src.pane, page: src.page }));
      await store.save?.();
      go(`/board/${encodeURIComponent(src.board)}`);
      return;
    }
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
      <div className="astra-body" ref={list} role="log" aria-live="polite" aria-label="Astra answers" tabIndex={0}>
        {denied ? (
          <div className="notice warn"><Icon name="warning" size={20} /><span>{denied.message}</span></div>
        ) : !items.length && (
          <div className="astra-empty">
            <p><b>Say what you need, in your own words.</b> English, Hindi or Hinglish.</p>
            <Examples onTry={(t) => tell(t)} />
            <p>Astra reads only this page, unless you choose something else below. It says where each part of an answer comes from, and shows anything it would add before you add it.</p>
            {model && model.state !== 'ready' && <p className="muted" data-testid="astra-no-model">{model.message}{!ALONE && ' An administrator can connect a self-hosted model (see docs/ASTRA.md).'}</p>}
            <p className="muted">Handwriting, pictures and scans are read only when you choose Read and check the result. {CLAUDE ? 'Answers come from Claude and use your own Claude plan; only the scope you choose is sent. Web sends only a query you approve.' : DEVICE ? 'Nothing you ask here leaves this device.' : 'Library searches saved boards on your organisation’s server; Web sends only a public query you approve to Google.'}</p>
          </div>
        )}
        {items.map((it) => (it.kind === 'prep' ? <PrepItem key={it.id} prepId={it.prepId} board={board} store={store} activePane={activePane} frameFor={frameFor} fitPage={fitPage} toast={toast} />
          : it.kind === 'ocr' ? <OcrItem key={it.id} item={{ ...it, kind: it.ocrKind }} board={board} store={store} />
          : it.kind === 'maths' ? <MathsItem key={it.id} item={it} board={board} store={store} activePane={activePane} frameFor={frameFor} toast={toast} asked={<AskedLine item={it} />} Preview={Preview} />
          : it.kind === 'told' ? <Told key={it.id} item={it} onPick={(c) => follow(c.kind, c.d, it.prompt)} onTry={(t) => tell(t)} onQuestion={() => run('ask', it.prompt)} />
          : it.kind === 'web'
          ? <WebItem key={it.id} item={it} board={board} store={store} activePane={activePane} frameFor={frameFor} toast={toast} />
          : <Answer key={it.id} item={it} board={board} store={store} frameFor={frameFor} fitPage={fitPage} goTo={goTo} toast={toast} onPick={(c) => follow(c.kind, c.d, it.prompt)} />))}
        {busy && <div className="astra-busy" role="status"><span className="spinner" aria-hidden="true" />{web ? 'Preparing a public query…' : MATHS.has(command) ? 'Working it out…' : command === 'search' ? 'Finding passages…' : 'Astra is reading…'}</div>}
      </div>
      {!denied && (
        <div className={`astra-compose${items.length ? ' one-line' : ''}`} ref={choices}>
          {!folded && <div className="astra-scope" role="radiogroup" aria-label="What Astra reads">
            {Object.entries(SCOPES).filter(([k]) => (!ALONE || k !== 'library') && (k !== 'web' || status?.web?.reason !== 'person_off')).map(([k, l]) => (
              <button key={k} role="radio" aria-checked={scope === k} className="astra-chip" data-testid={`astra-scope-${k}`}
                disabled={(k === 'selection' && !selection) || ((k === 'page' || k === 'pane') && !activePane) || (k === 'library' && status && !status.library?.available)}
                title={k === 'selection' && !selection ? 'Select something on the board first (Select tool)' : k === 'library' && status && !status.library?.available ? status.library?.message : undefined}
                onClick={() => setScope(k)}>{l}</button>
            ))}
          </div>}
          <p className="astra-reads" data-testid="astra-scope-label"><Icon name={web ? 'web' : 'search'} size={16} />Astra reads: <b>{label}</b><button className="linkbtn" aria-expanded={choosing} onClick={() => setChoosing(!choosing)} data-testid="astra-change" title="What Astra reads, and its commands">{choosing ? 'Fewer choices' : 'More choices'}</button></p>
          {ocr && (
            <button className="linkbtn astra-ocr" onClick={readText} data-testid="astra-ocr" title="Recognise text on this device. You check it before Astra uses it.">
              <Icon name="text" size={16} />Read {ocr.kind === 'handwriting' ? 'handwriting on' : ocr.kind === 'picture' ? 'text in' : 'scanned text on'} {ocr.label}
            </button>
          )}
          {scope === 'library' && <LibraryBar board={board} status={status?.library} toast={toast} />}
          {web && <p className="astra-note muted" data-testid="astra-web-note">{status?.web?.message}</p>}
          {!web && !folded && <div className="astra-commands" role="radiogroup" aria-label="Command">
            {COMMANDS.map(([k, l]) => (
              <button key={k} role="radio" aria-checked={command === k} className="astra-chip" data-testid={`astra-cmd-${k}`} onClick={() => setCommand(k)}
                title={MATHS.has(k) ? 'Worked out and checked on this device, without a model.' : status?.commands?.[k]?.needsModel && model?.state !== 'ready' ? 'Needs Astra’s model. Without it, Astra shows the matching passages.' : undefined}>{l}</button>
            ))}
          </div>}
          <div className="astra-input">
            <textarea className={choosing && items.length ? 'slim' : undefined} rows={short || (choosing && items.length) ? 1 : 2} value={prompt} maxLength={2000} placeholder={web ? 'What do you want to look up?' : scope === 'library' && !NEEDS_PROMPT.has(command) ? 'What to look for in the library…' : cmd[2]} aria-label={web ? 'What do you want to look up?' : cmd[2]} data-testid="astra-prompt"
              onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <div className="astra-send-row">
              <select value={language} onChange={(e) => setLanguage(e.target.value)} aria-label={command === 'translate' ? 'Translate into' : 'Answer in'} data-testid="astra-language">
                {LANGS.map(([k, l]) => <option key={k} value={k}>{command === 'translate' ? `Into ${l}` : l}</option>)}
              </select>
              <DictateButton value={prompt} onChange={(t) => setPrompt(t.slice(0, 2000))} testid="astra-mic" />
              <button className="btn primary" onClick={send} disabled={!canSend} data-testid="astra-send"><Icon name={web ? 'web' : 'astra'} size={18} />{web ? 'Prepare query' : cmd[1]}</button>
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
    <span className={`astra-model ${ready || m.state === 'off' ? 'ok' : 'off'}`} data-testid="astra-model" title={ready ? (CLAUDE ? 'Answers come from Claude. Only the scope you choose is sent.' : `${m.where}. Board content stays there.`) : m.message}>
      <span className="dot" aria-hidden="true" />{ready ? m.where : m.state === 'off' ? 'Built-in AI' : m.state === 'blocked' ? 'Model blocked' : 'Model unavailable'}
    </span>
  );
}

// An answer with citation chips; [c1] markers become buttons that lead to the source.
function Answer({ item, board, store, frameFor, fitPage, goTo, toast, onPick }) {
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
  const also = [...(r.more || []), ...(item.choices || [])].filter((c, i, a) => a.findIndex((x) => x.label === c.label) === i);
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
      <ReadAloud text={String(r.answer).replace(/\[c\d{1,3}\]/g, '')} lang={item.language === 'hi' ? 'hi-IN' : 'en-IN'} />
      {r.unsupported && <p className="astra-flag" data-testid="astra-unsupported"><Icon name="warning" size={16} />Not supported by a cited source. Check it before using it.</p>}
      {r.notes?.map((t) => <p key={t} className="astra-note"><Icon name="warning" size={16} />{t}</p>)}
      {item.skipped && (item.skipped.ink > 0 || item.skipped.images > 0) && r.mode !== 'model' && (
        <p className="astra-note muted">Not read: {[item.skipped.ink && `${item.skipped.ink} handwritten mark${item.skipped.ink === 1 ? '' : 's'}`, item.skipped.images && `${item.skipped.images} picture${item.skipped.images === 1 ? '' : 's'}`].filter(Boolean).join(' and ')}. To include them, use Read on that page and check the text.</p>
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
      {r.from && <p className="astra-meta">{r.from}</p>}
      {also.length > 0 && <Choices list={also} onPick={onPick} />}
      {(r.mode === 'basic' || r.mode === 'own') && <p className="astra-meta">Built-in AI, on {ALONE || r.mode === 'own' ? 'this device' : 'your Bright Board server'}.</p>}
      {r.model?.state === 'ready' && <p className="astra-meta">{r.model.where}{r.model.ms ? ` · ${(r.model.ms / 1000).toFixed(1)} s` : ''}</p>}
    </article>
  );
}

// What the built-in AI did or says, with what else it could be.
const EXAMPLES = ['Start a 5 minute timer', 'Show the pendulum experiment', 'What is osmosis?', 'Make 5 questions from this page', '15% of 240', 'Page ka summary do'];
const Choices = ({ list, onPick, name = 'You can also' }) => <div className="astra-choices" role="group" aria-label={name}>{list.map((c) => <button key={c.label} className="btn" onClick={() => onPick(c)}>{c.label}</button>)}</div>;
const Examples = ({ onTry }) => <div className="astra-choices" role="group" aria-label="Try one of these">{EXAMPLES.map((t) => <button key={t} className="btn" onClick={() => onTry(t)}>{t}</button>)}</div>;
function Told({ item, onPick, onTry, onQuestion }) {
  return (
    <article className="astra-item" data-testid="astra-told" data-ok={item.ok ? 'yes' : undefined}>
      <p className="astra-asked"><q>{item.prompt}</q></p>
      <p className="astra-say">{item.ok && <Icon name="check" size={20} />}{item.say}</p>
      {item.choices?.length > 0 && <>{item.other && <p className="astra-meta">Not that?</p>}<Choices list={item.choices} onPick={onPick} name="Which one" /></>}
      {item.question && <button className="linkbtn" onClick={onQuestion}>None of these: look on my page</button>}
      {item.examples && <Examples onTry={onTry} />}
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
      {s.pane !== 'help' && <button className="btn ghost small" onClick={() => goTo(s)} aria-label={`${s.board ? 'Open' : 'Show'} ${s.label}`}>{s.board ? 'Open' : 'Show'}</button>}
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
    if (action.tool === 'insert_page') return { kind: 'page', newPage: textPage(action, bg) };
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

// Approved sections of a prepared lesson or agenda, each offered as a page to add (with Undo).
function sectionText(s, openItems) {
  const c = s.content;
  if (s.key === 'objectives') return c.items.map((x) => `• ${x}`).join('\n');
  if (s.key === 'plan' || s.key === 'agenda') {
    let at = 0;
    return c.items.map((x) => {
      const from = at; at += x.minutes;
      const refs = (x.refs || []).map((r) => openItems.find((o) => o.id === r)).filter(Boolean).map((r) => `${r.text}${r.owner ? ` (${r.owner.name})` : ''}`);
      return `${from}–${at} min   ${x.activity || x.title}${refs.length ? `\n            follows up: ${refs.join('; ')}` : ''}`;
    }).join('\n');
  }
  if (s.key === 'examples') return c.items.map((x, i) => `${i + 1}. ${x.problem}\n${x.solution}`).join('\n\n');
  return c.text || '';
}
function PrepItem({ prepId, board, store, activePane, frameFor, fitPage, toast }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { apiGet(`/api/prep/drafts/${prepId}`).then(setD, (e) => setError(e.message)); }, [prepId]);
  const pane = activePane?.type === 'board' ? activePane : board.panes.find((p) => p.type === 'board');
  if (error) return <div className="astra-item"><p className="astra-note"><Icon name="warning" size={16} />{error}</p></div>;
  if (!d) return <div className="astra-busy" role="status"><span className="spinner" aria-hidden="true" />Loading the prepared sections…</div>;
  const p = d.prep;
  const approved = p.sections.filter((s) => s.status === 'approved' && s.content);
  const actions = pane ? approved.map((s) => (s.key === 'quiz' ? { tool: 'create_quiz', pane: pane.id, ...s.content }
    : s.key === 'diagram' ? { tool: 'draw_diagram', pane: pane.id, ...s.content }
    : { tool: 'insert_page', pane: pane.id, title: s.label, text: sectionText(s, p.openItems || []) })) : [];
  return (
    <div className="astra-item" data-testid="astra-prep">
      <p className="astra-asked"><b>{p.kind === 'agenda' ? 'Prepared agenda' : 'Prepared lesson'}</b> · {p.target?.title || p.source.title}</p>
      <p className="small muted">{approved.length} approved section{approved.length === 1 ? '' : 's'}. Each is added as a new page after the current one, as ordinary text you can change. Undo removes it.</p>
      {!pane && <p className="astra-note"><Icon name="warning" size={16} />Add a whiteboard pane to put these pages on.</p>}
      {actions.map((a, i) => <Proposal key={i} action={a} sources={new Map()} board={board} store={store} frameFor={frameFor} fitPage={fitPage} toast={toast} />)}
    </div>
  );
}
