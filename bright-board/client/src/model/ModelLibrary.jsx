// Choosing a built-in 3D model or a simulation, or opening a model file.
import { useEffect, useState } from 'react';
import { Dialog } from '../ui/common.jsx';
import { Icon } from '../ui/icons.jsx';
import { MODELS } from './library.js';
import { createViewer } from './engine.js';
import { AREAS, simParams } from '@shared/sims.js';
import { LEVELS, suits } from '@shared/levels.js';

const pics = new Map();
export default function ModelLibrary({ onPick, onFile, onClose, lab, onSim }) {
  const [area, setArea] = useState(lab in AREAS ? lab : Object.keys(AREAS)[0]);
  const [level, setLevel] = useState('');
  const [, tick] = useState(0);
  // Previews are the models themselves, drawn once each on one small hidden view.
  useEffect(() => {
    if (lab) return undefined;
    let alive = true, view = null;
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-9999px;visibility:hidden;width:240px;height:160px';
    document.body.append(host);
    (async () => {
      try {
        for (const m of MODELS) {
          if (!alive) break;
          if (pics.has(m.id)) continue;
          view ||= createViewer(host);
          view.set({ root: m.build() });
          pics.set(m.id, (await view.picture('#f3f6fc')).toDataURL('image/png'));
          tick((n) => n + 1);
          await new Promise((r) => setTimeout(r, 10));
        }
      } catch { /* no 3D here: the cards show their icon, and opening one explains why */ }
      view?.dispose(); host.remove();
    })();
    return () => { alive = false; };
  }, [lab]);
  if (lab) return (
    <Dialog title={area === 'Maths' ? 'Hands-on maths' : 'Science experiments'} wide="gallery" onClose={onClose} back="Back to the board">
      <div className="lab-tabs" role="group" aria-label="Subject">
        {Object.entries({ Chemistry: 'flask', Physics: 'magnet', Biology: 'leaf', Maths: 'maths' }).map(([a, icon]) => <button key={a} className="btn" aria-pressed={a === area} onClick={() => setArea(a)}><Icon name={icon} />{a}</button>)}
        <select className="input lab-level" aria-label="Classes" value={level} onChange={(e) => setLevel(e.target.value)}><option value="">All classes</option>{Object.entries(LEVELS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      <div className="tpl-grid">
        {!AREAS[area].some((s) => suits(s.subject, level)) && <p className="muted">Nothing in {area} for these classes yet. Try another subject.</p>}
        {AREAS[area].filter((s) => suits(s.subject, level)).map((s) => (
          <button key={s.id} className="tpl" onClick={() => onSim(s)} data-testid={`sim-${s.id}`}>
            <span className="mpic"><svg viewBox="0 0 1000 600" width="100%" aria-hidden="true" dangerouslySetInnerHTML={{ __html: s.draw(simParams(s), area === 'Chemistry' ? 6 : 0.7) }} /></span>
            <b>{s.name}</b><span>{s.subject}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
  return (
    <Dialog title="3D models" wide="gallery" onClose={onClose} back="Back to the board" footer={<button className="btn" onClick={onFile}><Icon name="files" />Open a model file</button>}>
      <p className="muted small" style={{ marginBottom: '1rem' }}>Made by Bright Board and simplified for teaching. Turn them, cut through them, pull them apart, or start a quiz. Files: GLB, STL, OBJ and IFC.</p>
      <div className="tpl-grid">
        {MODELS.map((m) => (
          <button key={m.id} className="tpl" onClick={() => onPick(m)} data-testid={`model-${m.id}`}>
            <span className="mpic">{pics.has(m.id) ? <img src={pics.get(m.id)} alt="" /> : <Icon name="model" size={36} />}</span>
            <b>{m.name}</b><span>{m.subject}. {m.note}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
