// The pages of a piece of work as pictures, one at a time: whiteboard pages, and the pages of a PDF
// or a picture with what was written on them. Nothing can be written here, and nothing is stored: the
// pictures are drawn from the package and go when the page is left.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Dialog, ErrorText, Spinner } from '../ui/common.jsx';
import { fetchPackage } from '../lib/assignments.js';

const SCALE = 1.5; // the size a PDF page has on the board, which its notes are measured in
const KIND = { workbook: 'Spreadsheet', document: 'Document', slides: 'Slides', drawing: 'Drawing', model: '3D model', sim: 'Simulation', game: 'Game' };

async function pagesOf({ board, media }) {
  const find = (h) => { const m = media.get(h); return m ? { ...m, blob: new Blob([m.bytes], { type: m.mime }) } : null; };
  const X = await import('../board/exports.js');
  const list = [];
  for (const pane of board.panes) {
    if (pane.type === 'board') pane.pages.forEach((_, i) => list.push({ name: pane.title, empty: !pane.pages[i].objects.length, draw: () => X.pageSvg(pane, null, { at: i, media: find, fonts: true }) }));
    else if (pane.type === 'image') {
      list.push({ name: pane.title, draw: async () => {
        const picture = await X.dataUrl(find(pane.source.hash).blob);
        const img = new Image(); img.src = picture; await img.decode();
        return X.fileSvg({ picture, width: img.naturalWidth || 800, height: img.naturalHeight || 600 }, pane.annotations?.[0] || [], find);
      } });
    } else if (pane.type === 'pdf') {
      let doc;
      const { pdfjs } = await import('../board/importers.js');
      for (let i = 0; i < (pane.pageCount || 1); i += 1) {
        list.push({ name: pane.title, draw: async () => {
          doc ||= (await pdfjs()).getDocument({ data: media.get(pane.source.hash).bytes.slice(), isEvalSupported: false, enableXfa: false }).promise;
          const page = await (await doc).getPage(i + 1), size = page.getViewport({ scale: SCALE }), vp = page.getViewport({ scale: SCALE * 1.5 });
          const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
          await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
          return X.fileSvg({ picture: c.toDataURL('image/jpeg', 0.9), width: size.width, height: size.height }, pane.annotations?.[i] || [], find);
        } });
      }
    } else list.push({ name: pane.title, only: `${KIND[pane.type] || 'File'}: open the work to see it.` });
  }
  const full = list.filter((x) => !x.empty); // whiteboard pages nobody wrote on are passed over
  return full.length ? full : list.slice(0, 1);
}

// path: where the package is. label: whose work it is, for people who cannot see the picture.
export default function Papers({ path, label }) {
  const [pages, setPages] = useState(null);
  const [i, setI] = useState(0);
  const [pic, setPic] = useState(null); // { of, url } of the page last drawn
  const [error, setError] = useState('');
  const [large, setLarge] = useState(false);
  useEffect(() => {
    let on = true;
    setPages(null); setPic(null); setError(''); setI(0);
    fetchPackage(path).then(pagesOf).then((p) => { if (on) { setPages(p); } }, (e) => on && setError(e.message));
    return () => { on = false; };
  }, [path]);
  const page = pages?.[i], url = useRef(null);
  useEffect(() => {
    if (!page?.draw) return undefined;
    let on = true;
    page.draw().then(({ svg }) => { if (!on) return; const next = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), old = url.current; url.current = next; setPic({ of: page, url: next }); if (old) setTimeout(() => URL.revokeObjectURL(old), 1000); },
      () => on && setError('This page could not be drawn. Open the work to see it.'));
    return () => { on = false; };
  }, [page]);
  useEffect(() => () => { if (url.current) URL.revokeObjectURL(url.current); }, []);
  if (error) return <ErrorText>{error}</ErrorText>;
  const many = pages?.length > 1, words = `${label}, page ${i + 1}${many ? ` of ${pages.length}` : ''}`;
  const face = !page ? <Spinner label="Opening the work" /> : page.only ? <p className="muted">{page.only}</p> : pic?.of === page ? <img src={pic.url} alt={words} /> : <Spinner label="Drawing the page" />;
  const turn = many && (
    <>
      <button className="btn ghost icon-only" aria-label="Page before" disabled={!i} onClick={() => { setError(''); setI(i - 1); }}><Icon name="prev" size={20} /></button>
      <span className="small" role="status">{i + 1} of {pages.length}</span>
      <button className="btn ghost icon-only" aria-label="Next page" disabled={i === pages.length - 1} onClick={() => { setError(''); setI(i + 1); }}><Icon name="next" size={20} /></button>
    </>
  );
  return (
    <div className="papers" data-testid="papers">
      <div className="paper-face">{face}</div>
      <div className="paper-turn">{turn}{!page?.only && <button className="btn ghost small paper-large" disabled={pic?.of !== page} onClick={() => setLarge(true)}><Icon name="expand" size={20} />See it larger</button>}</div>
      {large && <Dialog title={label} wide="gallery" onClose={() => setLarge(false)}><div className="paper-face big">{face}</div>{many && <div className="paper-turn">{turn}</div>}</Dialog>}
    </div>
  );
}
