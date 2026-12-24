// What a cut-out part becomes: shown large on this screen, or cut from a picture in a window of its
// own; and what a paste, a drop or a picture of another window brings in.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ui/icons.jsx';
import { Dialog, useModal } from '../ui/common.jsx';
import { CLAUDE } from '../edition.js';
import { useSize, useFit, ZoomChip, fitView } from './Panes.jsx';
import ClipLayer from './ClipLayer.jsx';
import { imagePart, loadImage, fileOf } from './clip-draw.js';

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
export async function fromClipboard() {
  const items = await navigator.clipboard.read();
  for (const it of items) if (it.types.includes('text/plain')) { const text = (await (await it.getType('text/plain')).text()).trim(); if (text) return { text }; }
  for (const it of items) { const t = it.types.find((x) => x.startsWith('image/')); if (t) return { files: [new File([await it.getType(t)], `Pasted.${t.split('/')[1]}`, { type: t })] }; }
  return null;
}
export const canCapture = !CLAUDE && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
// One still picture of a window the person picks in the browser's own list. Nothing is recorded or sent.
export async function windowPicture() {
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
