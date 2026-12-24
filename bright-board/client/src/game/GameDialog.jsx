// Choosing a game, and writing one: plain boxes to fill in, nothing to learn.
import { useRef, useState } from 'react';
import { Dialog, ErrorText } from '../ui/common.jsx';
import { Icon } from '../ui/icons.jsx';
import { Pic } from '../ui/pics.jsx';
import { GAMES, MOST, READY, cleanGame, missing } from '@shared/games.js';

const lines = (t) => t.split('\n').map((s) => s.trim()).filter(Boolean);
const blank = { quiz: () => ({ items: Array.from({ length: 3 }, () => ({ q: '', right: '', wrong: ['', '', ''] })) }), sort: () => ({ groups: [{ name: '', items: '' }, { name: '', items: '' }] }), match: () => ({ pairs: Array.from({ length: 5 }, () => ['', '']) }), cards: () => ({ pairs: Array.from({ length: 6 }, () => ['', '']) }), order: () => ({ items: '' }), gaps: () => ({ text: '' }) };
// The boxes hold text while it is written; the game itself holds lists.
const toForm = (g) => (g.kind === 'quiz' ? { items: g.items.map((x) => ({ ...x, wrong: [0, 1, 2].map((i) => x.wrong[i] || '') })) } : g.kind === 'sort' ? { groups: g.groups.map((x) => ({ name: x.name, items: x.items.join('\n') })) } : g.kind === 'order' ? { items: g.items.join('\n') } : g.kind === 'gaps' ? { text: g.text } : { pairs: g.pairs.map((p) => [...p]) });
const toGame = (kind, f) => cleanGame({ kind, ...(kind === 'sort' ? { groups: f.groups.map((x) => ({ name: x.name, items: lines(x.items) })) } : kind === 'order' ? { items: lines(f.items) } : f) });

export default function GameDialog({ start, onPlay, onClose }) {
  const [kind, setKind] = useState(start?.game.kind || null);
  const [title, setTitle] = useState(start?.title || '');
  const [f, setF] = useState(() => (start ? toForm(start.game) : null));
  const [error, setError] = useState('');
  const text = useRef(null);
  const begin = (k) => { setKind(k); setF(blank[k]()); setTitle(''); };
  const open = (r) => { setKind(r.game.kind); setF(toForm(cleanGame(r.game))); setTitle(r.title); };
  if (!kind) return (
    <Dialog title="Games" wide="gallery" onClose={onClose} back="Back to the board">
      <h3 className="h3 g-h">Make your own</h3>
      <div className="g-kinds">{Object.entries(GAMES).map(([k, x]) => <button key={k} className="g-kind" onClick={() => begin(k)}><Pic name={x.icon} size={44} /><span><b>{x.name}</b><span>{x.about}</span></span></button>)}</div>
      <h3 className="h3 g-h">Ready to play</h3>
      <div className="g-ready">{READY.map((r) => (
        <div key={r.id} className="g-row"><Pic name={GAMES[r.game.kind].icon} size={32} /><span><b>{r.title}</b><span>{GAMES[r.game.kind].name} · {r.level}</span></span>
          <button className="btn ghost" aria-label={`Change ${r.title}`} onClick={() => open(r)}>Change</button><button className="btn primary" aria-label={`Play ${r.title}`} onClick={() => onPlay(r.title, cleanGame(r.game))}>Play</button></div>))}</div>
    </Dialog>
  );
  const x = GAMES[kind], edit = (fn) => { const n = structuredClone(f); fn(n); setF(n); setError(''); };
  const play = (e) => { e.preventDefault(); const g = toGame(kind, f), why = missing(g); if (why) setError(why); else onPlay(title.trim().slice(0, 80) || x.name, g); };
  const box = (value, label, set, extra = {}) => <input className="input" aria-label={label} placeholder={extra.hint || label} value={value} maxLength={extra.max || 160} onChange={(e) => set(e.target.value)} onPaste={extra.onPaste} />;
  // A list copied from a spreadsheet or a document fills the rows from here on.
  const paste = (i) => (e) => { const rows = lines(e.clipboardData.getData('text')).map((l) => l.split(/\t|\s[-–:=]\s/)).filter((r) => r.length > 1); if (!rows.length) return; e.preventDefault(); edit((n) => { rows.forEach((r, k) => { n.pairs[i + k] = [r[0].trim(), r.slice(1).join(' ').trim()]; }); n.pairs = n.pairs.slice(0, MOST[kind]); }); };
  const more = (label, many, most, add) => many < most && <button type="button" className="btn" onClick={() => edit(add)}><Icon name="plus" size={20} />{label}</button>;
  const bin = (label, run) => <button type="button" className="btn ghost icon-only" aria-label={label} onClick={() => edit(run)}><Icon name="trash" size={20} /></button>;
  const hide = () => { const t = text.current; let a = t.selectionStart, b = t.selectionEnd; const v = f.text; if (a === b) { while (a > 0 && /[^\s*]/.test(v[a - 1])) a -= 1; while (b < v.length && /[^\s*.,;:!?]/.test(v[b])) b += 1; } while (a < b && /\s/.test(v[a])) a += 1; while (b > a && /[\s.,;:!?]/.test(v[b - 1])) b -= 1; if (a === b) return; const part = v.slice(a, b); if (part.includes('*') || part.includes('\n')) return; edit((n) => { n.text = `${v.slice(0, a)}*${part}*${v.slice(b)}`; }); };
  return (
    <Dialog title={x.name} wide onClose={onClose} footer={<>{!start && <button className="btn" onClick={() => { setKind(null); setError(''); }}><Icon name="back" size={20} />All games</button>}<button className="btn primary" form="game-form" type="submit"><Icon name="play" size={20} />{start ? 'Save and play' : 'Play on the board'}</button></>}>
      <form id="game-form" className="g-form" onSubmit={play}>
        <label className="field"><span>Name of the game</span><input className="input" value={title} maxLength={80} placeholder={x.name} onChange={(e) => setTitle(e.target.value)} /></label>
        {kind === 'quiz' && <>{f.items.map((q, i) => (
          <fieldset key={i} className="g-set"><legend>Question {i + 1}</legend>
            <div className="g-line">{box(q.q, `Question ${i + 1}`, (v) => edit((n) => { n.items[i].q = v; }), { max: 240, hint: 'Write the question' })}{f.items.length > 1 && bin(`Remove question ${i + 1}`, (n) => n.items.splice(i, 1))}</div>
            <div className="g-two"><label className="g-right">{box(q.right, `Right answer to question ${i + 1}`, (v) => edit((n) => { n.items[i].right = v; }), { hint: 'Right answer', max: 120 })}</label>{q.wrong.map((w, k) => <span key={k}>{box(w, `Wrong answer ${k + 1} to question ${i + 1}`, (v) => edit((n) => { n.items[i].wrong[k] = v; }), { hint: `Wrong answer${k ? ' (if you like)' : ''}`, max: 120 })}</span>)}</div>
          </fieldset>))}{more('Another question', f.items.length, MOST.quiz, (n) => n.items.push({ q: '', right: '', wrong: ['', '', ''] }))}</>}
        {kind === 'sort' && <><div className="g-two">{f.groups.map((x2, i) => (
          <fieldset key={i} className="g-set"><legend>Group {i + 1}</legend><div className="g-line">{box(x2.name, `Name of group ${i + 1}`, (v) => edit((n) => { n.groups[i].name = v; }), { max: 40, hint: 'Name of the group' })}{f.groups.length > 2 && bin(`Remove group ${i + 1}`, (n) => n.groups.splice(i, 1))}</div>
            <textarea className="input" rows={5} aria-label={`Cards of group ${i + 1}, one on each line`} placeholder="One card on each line" value={x2.items} onChange={(e) => edit((n) => { n.groups[i].items = e.target.value; })} /></fieldset>))}</div>{more('Another group', f.groups.length, MOST.groups, (n) => n.groups.push({ name: '', items: '' }))}</>}
        {(kind === 'match' || kind === 'cards') && <><div className="g-pairs">{f.pairs.map((p, i) => <div key={i} className="g-line">{box(p[0], `${kind === 'match' ? 'Left' : 'Front'} ${i + 1}`, (v) => edit((n) => { n.pairs[i][0] = v; }), { hint: kind === 'match' ? 'Word' : 'Front: question', onPaste: paste(i) })}{box(p[1], `${kind === 'match' ? 'Right' : 'Back'} ${i + 1}`, (v) => edit((n) => { n.pairs[i][1] = v; }), { hint: kind === 'match' ? 'What goes with it' : 'Back: answer' })}{f.pairs.length > 1 && bin(`Remove row ${i + 1}`, (n) => n.pairs.splice(i, 1))}</div>)}</div>{more('Another row', f.pairs.length, MOST[kind], (n) => n.pairs.push(['', '']))}<p className="small muted">You can paste two columns from a spreadsheet into the first box.</p></>}
        {kind === 'order' && <label className="field"><span>One on each line, in the right order</span><textarea className="input" rows={8} value={f.items} onChange={(e) => edit((n) => { n.items = e.target.value; })} /><span className="hint">Up to {MOST.order}. They are mixed up when the game starts.</span></label>}
        {kind === 'gaps' && <><label className="field"><span>Your text</span><textarea ref={text} className="input" rows={7} maxLength={1500} value={f.text} onChange={(e) => edit((n) => { n.text = e.target.value; })} /></label>
          <div className="row"><button type="button" className="btn" onPointerDown={(e) => e.preventDefault()} onClick={hide}><Icon name="eyeOff" size={20} />Hide this word</button><p className="small muted">Touch a word, then Hide this word. Hidden words have a star on each side.</p></div></>}
        <ErrorText>{error}</ErrorText>
      </form>
    </Dialog>
  );
}
