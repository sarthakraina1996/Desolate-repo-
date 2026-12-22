// What a cut-out part becomes: shown large on this screen, cut from a picture in a window of its
// own, or found on Google and brought back. Google does not let itself be shown inside another app,
// so it opens in its own tab, and what was found comes back by paste or as a picture of the window.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ui/icons.jsx';
import { Dialog, useModal } from '../ui/common.jsx';
import { CLAUDE } from '../edition.js';
import { SideCard } from './BoardPanels.jsx';
import { useSize, useFit, ZoomChip, fitView } from './Panes.jsx';
import ClipLayer from './ClipLayer.jsx';
import { imagePart, loadImage, fileOf } from './clip-draw.js';
import { lookUpUrl, asLink, siteOf, splitSentences } from '@shared/clip.js';

export const sourceText = (s) => {
  const title = String(s?.title || '').replace(/\.(pdf|epub|docx|pptx|txt|md|markdown|png|jpe?g|webp|gif|svg|dxf)$/i, '');
  return [title, s?.where !== title && s?.where].filter(Boolean).join(', ');
};

// ---------- shown large ----------
export function Spotlight({ part, onPut, live, onClose }) {
  const ref = useRef(null);
  useModal(ref, onClose);
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => { const f = () => setWin({ w: window.innerWidth, h: window.innerHeight }); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  const [url, setUrl] = useState(part.url || null);
  useEffect(() => { if (!part.file) return undefined; const u = URL.createObjectURL(part.file); setUrl(u); return () => URL.revokeObjectURL(u); }, [part.file]);
  // As large as the words allow.
  const size = part.kind === 'words' ? Math.max(20, Math.min(win.w / 11, 104, Math.sqrt((win.w * 0.8 * win.h * 0.56) / (Math.max(12, part.text.length) * 0.72)))) : 0;
  const from = sourceText(part.source);
  return createPortal(
    <div className="spotlight" ref={ref} role="dialog" aria-modal="true" aria-label="Shown large" tabIndex={-1}>
      <figure className={part.kind} tabIndex={0}>
        {part.kind === 'words' ? <blockquote style={{ fontSize: size }}>{part.text}</blockquote> : url && <img src={url} alt={part.words || from || 'The part that was cut out'} />}
        {from && <figcaption>{from}</figcaption>}
      </figure>
      <footer>
        <p>{live ? 'Only this screen shows this. Put it on the board for people who joined online.' : ''}</p>
        {onPut && <button className="btn" onClick={() => { onPut(part); onClose(); }}><Icon name="board" size={20} />Put on the board</button>}
        <button className="btn primary" data-close onClick={onClose}><Icon name="close" size={20} />Close</button>
      </footer>
    </div>, document.body);
}

// ---------- part of a picture ----------
export function PictureDialog({ picture, clip, toast, onClose }) {
  const body = useRef(null);
  const box = useSize(body);
  const [img, setImg] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState(null);
  useEffect(() => {
    let alive = true;
    const url = picture.url || URL.createObjectURL(picture.file);
    loadImage(url).then((el) => alive && setImg({ el, url, width: el.naturalWidth || 800, height: el.naturalHeight || 600 }), (e) => alive && setError(e.message));
    return () => { alive = false; if (!picture.url) URL.revokeObjectURL(url); };
  }, [picture]);
  useFit(img, box, view, setView);
  const mine = { ...clip, stop: onClose, put: async (p) => { await clip.put(p); onClose(); } };
  return (
    <Dialog title="Cut out a part" wide="cutting" onClose={onClose}>
      <div ref={body} className="cut-stage">
        {error ? <p className="notice warn">{error}</p> : img && view && <>
          <img src={img.url} alt="" draggable={false} style={{ width: img.width, height: img.height, transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }} />
          <ClipLayer clip={mine} view={view} setView={setView} box={box} size={img} wordsKey="picture" getWords={() => []} toast={toast} source={{ id: 'picture', title: '', ...picture.source }}
            picture={(r) => imagePart(img.el, r, picture.source?.title || 'Picture')} />
          <ZoomChip view={view} setView={setView} onFit={() => setView(fitView(img, box))} />
        </>}
      </div>
    </Dialog>
  );
}

// ---------- bringing something in ----------
// What a paste or a drop holds. Words win over a picture of them, which office apps add on their own.
export function fromTransfer(dt) {
  if (!dt) return null;
  const files = [...(dt.files || [])], text = (dt.getData('text/plain') || '').trim();
  if (files.length && (!text || dt.types.includes('text/uri-list'))) return { files };
  if (text) return { text };
  return null;
}
async function fromClipboard() {
  const items = await navigator.clipboard.read();
  for (const it of items) if (it.types.includes('text/plain')) { const text = (await (await it.getType('text/plain')).text()).trim(); if (text) return { text }; }
  for (const it of items) { const t = it.types.find((x) => x.startsWith('image/')); if (t) return { files: [new File([await it.getType(t)], `Pasted.${t.split('/')[1]}`, { type: t })] }; }
  return null;
}
const canCapture = !CLAUDE && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
// One still picture of a window the person picks in the browser's own list. Nothing is recorded or sent.
async function windowPicture() {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false, selfBrowserSurface: 'exclude', preferCurrentTab: false });
  try {
    const v = document.createElement('video');
    v.muted = true; v.srcObject = stream;
    await v.play();
    await new Promise((r) => setTimeout(r, 350));
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    return await fileOf(c, 'Picture of a window');
  } finally { stream.getTracks().forEach((t) => t.stop()); }
}

const WHERE = [['web', 'Web'], ['pictures', 'Pictures'], ['books', 'Books']];

export function LookUpPanel({ start, onPut, onShow, onPicture, onAstra, toast, onClose }) {
  const [words, setWords] = useState((start.words || '').replace(/\s+/g, ' ').slice(0, 300));
  const [where, setWhere] = useState('web');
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
  const take = (got) => {
    if (!got) { toast('There is nothing to paste yet. Copy something first.'); return; }
    if (got.files) { const f = got.files.find((x) => x.type.startsWith('image/')); if (f) onPicture({ file: f, source }); else toast('Only words, a picture or a link can be pasted here.'); return; }
    const l = asLink(got.text);
    if (l) { setLink(l); if (!from.trim()) setFrom(siteOf(l)); } else setText(got.text);
  };
  const pasted = (e) => {
    const got = fromTransfer(e.clipboardData);
    if (!got || (got.text && !asLink(got.text))) return; // plain words go where the cursor is
    e.preventDefault(); take(got);
  };
  const paste = () => fromClipboard().then(take, () => toast('The browser did not allow that. Press in the box and paste there.'));
  const capture = () => windowPicture().then((file) => onPicture({ file, source }), (e) => { if (e?.name !== 'NotAllowedError') toast('That window could not be pictured.'); });
  const go = words.trim() ? lookUpUrl(words, where) : null;
  return (
    <SideCard title="Look up" onClose={onClose} foot={text.trim() && (
      <div className="row">
        <button className="btn lite" onClick={() => onShow(part)}><Icon name="maximize" size={20} />Show large</button>
        <button className="btn primary" onClick={() => onPut(part)}><Icon name="quote" size={20} />Put on the board</button>
      </div>)}>
      <form className="look-form" onSubmit={(e) => { e.preventDefault(); if (go) window.open(go, '_blank', 'noopener,noreferrer'); }}>
        <label htmlFor="look-words">What are you looking for?</label>
        <input id="look-words" className="input" type="search" enterKeyHint="search" value={words} maxLength={300} onChange={(e) => setWords(e.target.value)} />
        <div className="seg" role="radiogroup" aria-label="Search in">{WHERE.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={where === k} className="btn" onClick={() => setWhere(k)}>{l}</button>)}</div>
        {go ? <a className="btn primary" href={go} target="_blank" rel="noopener noreferrer" data-testid="look-go"><Icon name="search" size={20} />Search on Google</a>
          : <button className="btn primary" type="button" disabled><Icon name="search" size={20} />Search on Google</button>}
        <p className="small muted">Google opens in a tab of its own. Only these words are sent, nothing from your board.</p>
        {onAstra && <button type="button" className="linkbtn" onClick={() => onAstra(words)}>Ask Astra to search instead</button>}
      </form>
      <section className="look-back" aria-label="Bring it back">
        <h3 className="h3">Bring it back</h3>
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
    </SideCard>
  );
}
