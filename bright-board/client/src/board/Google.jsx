// The Google section: what is selected, and where to look for it. It stays beside the board and follows
// what is selected there. Nothing goes to Google until one of its buttons is pressed, and then only the
// words in the box. Google does not let itself be shown inside another program, so it opens in a tab of
// its own; what was found comes back by paste, or as a picture of its window.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Pic } from '../ui/pics.jsx';
import { SideCard } from './BoardPanels.jsx';
import { useSelection } from './selection.js';
import { fromClipboard, fromTransfer, windowPicture, canCapture } from './Clips.jsx';
import { download } from './exports.js';
import { searchWords } from '@shared/describe.js';
import { lookUpUrl, wordsToPick, isLatin, asLink, siteOf, splitSentences } from '@shared/clip.js';

const PLACES = [['web', 'Web', 'web'], ['pictures', 'Pictures', 'image'], ['videos', 'Videos', 'studio'], ['books', 'Books', 'lesson'], ['meaning', 'Meaning', 'ask'], ['translate', 'In Hindi', 'chat']];
const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();

// Words marked with a finger or the mouse anywhere on this screen, such as in one of Astra's answers.
export function markedWords() {
  const s = window.getSelection?.();
  if (!s || s.isCollapsed) return '';
  const n = s.anchorNode, e = n?.nodeType === 1 ? n : n?.parentElement;
  return e?.closest('.board-screen') && !e.closest('.side-card') ? tidy(s) : '';
}
function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const f = () => setOn(navigator.onLine);
    window.addEventListener('online', f); window.addEventListener('offline', f);
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, []);
  return on;
}

// start: { n, words, ink, picture: { media } or { file }, text }: what was chosen when the section opened,
// or was chosen since in a book or a document. objectsOf(selection) finds what is selected on a board.
export default function GooglePanel({ start, objectsOf, mediaUrl, onPut, onShow, onPicture, onAstra, toast, onClose }) {
  const online = useOnline(), selection = useSelection();
  const [whole, setWhole] = useState('');   // the words as they were selected
  const [words, setWords] = useState('');   // the words to look for
  const [ink, setInk] = useState(null);     // handwriting that has not been read yet
  const [picture, setPicture] = useState(null);
  const [picking, setPicking] = useState(false);
  const [kept, setKept] = useState(() => new Set());
  const [busy, setBusy] = useState('');
  const [back, setBack] = useState(!!start.text);
  const turn = useRef(0);

  const take = (o) => {
    turn.current++; setBusy(''); setPicking(false); setKept(new Set());
    const w = tidy(o.words).slice(0, 1000);
    setWhole(w); setWords(w.slice(0, 300)); setInk(w || !o.ink?.length ? null : o.ink); setPicture(o.picture || null);
    if (o.read && !w && o.ink?.length) read(o.ink);
  };
  const reading = async (fn, none) => {
    const mine = ++turn.current;
    setBusy('Reading it on this device…');
    try {
      const { text } = await fn(await import('../astra/ocr.js'));
      if (mine !== turn.current) return;
      const w = tidy(text);
      if (w) { setWhole(w); setWords(w.slice(0, 300)); setInk(null); setPicking(false); setKept(new Set()); toast('Check the words, then search.'); } else toast(none);
    } catch (e) { if (mine === turn.current) toast(e.message || none); } finally { if (mine === turn.current) setBusy(''); }
  };
  const read = (list) => reading((o) => o.recogniseInk(list), 'That could not be read. Type the words here instead.');
  const fromBoard = (sel) => {
    const list = sel ? objectsOf(sel) : [];
    const image = list.find((o) => o.type === 'image');
    return { words: searchWords(list), ink: list.filter((o) => o.type === 'stroke' && o.tool !== 'highlighter'), picture: image ? { media: image.media, name: image.name } : null };
  };

  // What was asked for, or what is selected now.
  const given = !!(start.words || start.ink || start.picture || start.text);
  useEffect(() => {
    if (start.text) { setText(start.text); setBack(true); }
    take(given ? start : { words: start.marked || '', ...(start.marked ? {} : fromBoard(selection)) });
  }, [start.n]); // eslint-disable-line react-hooks/exhaustive-deps
  // Something else was selected on the board since.
  const key = selection ? `${selection.pane} ${selection.page} ${selection.ids.join()}` : '', last = useRef(key);
  useEffect(() => {
    if (key === last.current) return;
    last.current = key;
    if (!selection) return; // letting go of it keeps the words that were being looked for
    const got = fromBoard(selection);
    if (got.words || got.ink.length || got.picture) take(got);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let t;
    const f = () => { clearTimeout(t); t = setTimeout(() => { const w = markedWords(); if (w) take({ words: w }); }, 250); };
    document.addEventListener('selectionchange', f);
    return () => { clearTimeout(t); document.removeEventListener('selectionchange', f); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pieces = useMemo(() => wordsToPick(whole), [whole]);
  const keep = (i) => {
    const n = new Set(kept);
    if (n.has(i)) n.delete(i); else n.add(i);
    setKept(n); setWords((n.size ? pieces.filter((_, j) => n.has(j)).join(' ') : whole).slice(0, 300));
  };

  // ---------- the picture itself ----------
  const [thumb, setThumb] = useState(null);
  useEffect(() => {
    let alive = true, made = null;
    setThumb(null);
    if (picture?.file) { made = URL.createObjectURL(picture.file); setThumb(made); } else if (picture?.media) mediaUrl(picture.media).then((u) => alive && setThumb(u));
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [picture]); // eslint-disable-line react-hooks/exhaustive-deps
  const blobOf = async () => picture.file || (await fetch(thumb)).blob();
  const savePicture = async () => {
    try {
      const b = await blobOf(), ext = { 'image/jpeg': 'jpg', 'image/svg+xml': 'svg' }[b.type] || b.type.split('/')[1] || 'png';
      const r = await download(b, `Picture to search.${ext}`);
      if (r !== false) toast('The picture is saved. Choose it on Google with Upload a file.');
    } catch (e) { toast(e.message || 'That picture could not be saved.'); }
  };

  // ---------- bringing something back ----------
  const [text, setText] = useState(start.text || '');
  const [on, setOn] = useState(new Set());
  const [from, setFrom] = useState('');
  const [link, setLink] = useState('');
  const sentences = useMemo(() => splitSentences(text), [text]);
  useEffect(() => { setOn(new Set()); }, [text]);
  const url = asLink(link);
  const chosen = on.size ? sentences.filter((_, i) => on.has(i)).join(' ') : text.trim();
  const source = from.trim() || url ? { title: from.trim() || siteOf(url), ...(url ? { url } : {}) } : null;
  const part = { kind: 'words', text: chosen, source };
  const bring = (got) => {
    if (!got) { toast('There is nothing to paste yet. Copy something first.'); return; }
    if (got.files) { const f = got.files.find((x) => x.type.startsWith('image/')); if (f) onPicture({ file: f, source }); else toast('Only words, a picture or a link can be pasted here.'); return; }
    const l = asLink(got.text);
    if (l) { setLink(l); if (!from.trim()) setFrom(siteOf(l)); } else setText(got.text);
  };
  const pasted = (e) => {
    const got = fromTransfer(e.clipboardData);
    if (!got || (got.text && !asLink(got.text))) return; // plain words go where the cursor is
    e.preventDefault(); bring(got);
  };
  const paste = () => fromClipboard().then(bring, () => toast('The browser did not allow that. Press in the box and paste there.'));
  const capture = () => windowPicture().then((file) => onPicture({ file, source }), (e) => { if (e?.name !== 'NotAllowedError') toast('That window could not be pictured.'); });

  const ready = !!words.trim() && online;
  const go = () => { if (ready) { window.open(lookUpUrl(words), '_blank', 'noopener,noreferrer'); setBack(true); } };
  // A picture without words: what can be done with it comes first.
  const first = !!picture && !whole;
  const thePicture = picture && (
    <section className="look-back look-picture" aria-label="The picture">
      <div className="look-thumb">{thumb && <img src={thumb} alt="The selected picture" />}<h3 className="h3">Search with the picture</h3></div>
      <button className="btn" disabled={!thumb || !!busy} onClick={() => reading(async (o) => o.recogniseImage(await blobOf()), 'No words could be read there.')}><Icon name="text" size={20} />Read the words in it</button>
      <ol>
        <li><button className="btn" disabled={!thumb} onClick={savePicture}><Icon name="download" size={20} />Save the picture</button></li>
        <li>{online ? <a className="btn" href="https://www.google.com/" target="_blank" rel="noopener noreferrer" onClick={() => setBack(true)}><Icon name="external" size={20} />Open Google</a> : <button className="btn" disabled><Icon name="external" size={20} />Open Google</button>}
          <span className="small muted">Press the camera in its search box, then Upload a file.</span></li>
      </ol>
      <p className="small muted">Google gets the picture only if you upload it. Do not upload photos of students.</p>
    </section>
  );
  return (
    <SideCard title="Search on Google" onClose={onClose} foot={back && text.trim() && (
      <div className="row">
        <button className="btn lite" onClick={() => onShow(part)}><Icon name="maximize" size={20} />Show large</button>
        <button className="btn primary" onClick={() => onPut(part)}><Icon name="quote" size={20} />Put on the board</button>
      </div>)}>
      {first && thePicture}
      <form className="look-form" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <label htmlFor="look-words">What to look for</label>
        <textarea id="look-words" className="input" rows={words.length > 90 ? 5 : words.length > 40 ? 3 : 2} enterKeyHint="search" value={words} maxLength={300} placeholder="Select something on the board, or type here"
          onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); } }} />
        {busy && <p className="look-busy" role="status"><span className="spinner sm" />{busy}</p>}
        {ink && !busy && <button type="button" className="btn" onClick={() => read(ink)}><Icon name="text" size={20} />Read the handwriting</button>}
        {pieces.length > 3 && <button type="button" className="btn ghost look-some" aria-expanded={picking} onClick={() => setPicking(!picking)}><Icon name="pick" size={20} />Only some of the words</button>}
        {picking && <div className="look-words" role="group" aria-label="Words to keep">{pieces.map((w, i) => <button key={i} type="button" aria-pressed={kept.has(i)} onClick={() => keep(i)}>{w}</button>)}</div>}
        <div className="look-places" role="group" aria-label="Search on Google">{PLACES.map(([k, l, p]) => {
          const inside = <><Pic name={p} size={30} />{k === 'translate' && words.trim() && !isLatin(words) ? 'In English' : l}</>;
          return ready ? <a key={k} href={lookUpUrl(words, k)} target="_blank" rel="noopener noreferrer" data-testid={`look-${k}`} onClick={() => setBack(true)}>{inside}</a>
            : <button key={k} type="button" disabled data-testid={`look-${k}`}>{inside}</button>;
        })}</div>
        <p className="small muted">{online ? 'Google opens in a tab of its own, with safe search asked for. Only the words above are sent.' : 'There is no internet now. You can search as soon as it is back.'}</p>
        {onAstra && <button type="button" className="linkbtn" onClick={() => onAstra(words)}>Ask Astra to search instead</button>}
      </form>
      {!first && thePicture}
      <button type="button" className="btn ghost look-more" aria-expanded={back} onClick={() => setBack(!back)}><Icon name="paste" size={20} />Bring something back<Icon name={back ? 'up' : 'down'} size={18} /></button>
      {back && (
        <section className="look-back" aria-label="Bring it back">
          <p className="small muted">Copy what you found, then paste it here{canCapture ? ', or take a picture of the window' : ''}.</p>
          <textarea className="input" aria-label="Paste words, a picture or a link" placeholder="Paste words, a picture or a link" rows={text ? 4 : 2} value={text} onPaste={pasted} onChange={(e) => setText(e.target.value)} />
          <div className="row">
            {!!navigator.clipboard?.read && <button className="btn" onClick={paste}><Icon name="paste" size={20} />Paste</button>}
            {canCapture && <button className="btn" onClick={capture}><Icon name="window" size={20} />Picture of a window</button>}
          </div>
          {sentences.length > 1 && <>
            <p className="menu-label" id="look-pick">Choose what to show{on.size ? `: ${on.size} of ${sentences.length}` : ', or leave it whole'}</p>
            <div className="look-sentences" role="group" aria-labelledby="look-pick">{sentences.map((s, i) => (
              <button key={i} aria-pressed={on.has(i)} onClick={() => setOn((was) => { const n = new Set(was); if (n.has(i)) n.delete(i); else n.add(i); return n; })}>{s}</button>
            ))}</div>
          </>}
          <div className="look-from">
            <label>Where it is from<input className="input" value={from} maxLength={160} placeholder="Book, author or website" onChange={(e) => setFrom(e.target.value)} /></label>
            <label>Link<input className="input" type="url" value={link} maxLength={1000} placeholder="https://" onChange={(e) => setLink(e.target.value)} aria-invalid={!!link.trim() && !url} /></label>
          </div>
          {!!link.trim() && !url && <p className="small error">That is not a web address, so it will not be kept.</p>}
        </section>
      )}
    </SideCard>
  );
}
