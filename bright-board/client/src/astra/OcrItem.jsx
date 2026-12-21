// Text recognised on this device from handwriting, a picture or a scanned page. It is shown for
// the person to check and correct, and only after they choose "Use" does Astra read it.
import { useEffect, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { recognise } from './ocr.js';
import { setRecognised, getRecognised } from './extract.js';

const KIND = { handwriting: 'Handwriting', picture: 'Picture', page: 'Scanned page' };

export function OcrItem({ item, board, store }) {
  const [state, setState] = useState({ busy: true, progress: 'Preparing the text reader on this device…' });
  const [text, setText] = useState('');
  const [used, setUsed] = useState(false);

  useEffect(() => {
    let alive = true;
    const pane = board.panes.find((p) => p.id === item.paneId);
    if (!pane) { setState({ error: 'That pane is no longer on this board.' }); return undefined; }
    recognise(store, { ...pane, page: item.page }, { onProgress: (m) => alive && setState((s) => ({ ...s, progress: m })) })
      .then((r) => { if (!alive) return; setText(r.text); setState({ confidence: r.confidence }); })
      .catch((e) => alive && setState({ error: e.message || 'The text could not be read.' }));
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const use = () => { setRecognised(board.id, item.paneId, item.page, text); setUsed(true); };
  const forget = () => { setRecognised(board.id, item.paneId, item.page, ''); setUsed(false); };
  const low = state.confidence != null && state.confidence < 70;

  return (
    <article className="astra-item" data-testid="astra-ocr-item">
      <p className="astra-asked"><b>Read {KIND[item.kind].toLowerCase()}</b> · {item.label} · on this device</p>
      {state.busy && <div className="astra-busy" role="status"><span className="spinner" aria-hidden="true" />{state.progress}</div>}
      {state.error && <div className="notice warn" role="alert"><Icon name="warning" size={20} /><span>{state.error}</span></div>}
      {!state.busy && !state.error && (
        <>
          {!text && <p className="astra-note"><Icon name="warning" size={16} />No text was recognised on this page.</p>}
          {text && (
            <>
              <label className="menu-label" htmlFor={`ocr-${item.id}`}>Recognised text: check and correct it</label>
              <textarea id={`ocr-${item.id}`} className="astra-ocr-text" rows={Math.min(10, Math.max(3, text.split('\n').length + 1))} value={text}
                onChange={(e) => { setText(e.target.value); if (used) setUsed(false); }} data-testid="astra-ocr-text" />
              <p className={`astra-note${low ? '' : ' muted'}`}>{low && <Icon name="warning" size={16} />}Reader confidence {state.confidence}%.{low ? ' Expect mistakes; correct them before using this.' : ' Names, numbers and formulas may still be misread.'}</p>
              <div className="row">
                {used
                  ? <><span className="ok-text" role="status" data-testid="astra-ocr-used"><Icon name="check" size={16} />Astra will read this text for {item.label}</span><button className="btn ghost small" onClick={forget}>Stop using</button></>
                  : <button className="btn primary small" onClick={use} disabled={!text.trim()} data-testid="astra-ocr-use">Use when Astra reads this page</button>}
              </div>
            </>
          )}
        </>
      )}
      {getRecognised(board.id, item.paneId, item.page) && !used && !state.busy && <p className="astra-note muted">An earlier checked text for this page is still in use until you choose Use or Stop using.</p>}
    </article>
  );
}
