// The controls of writing together: a strip in every place, and the switch in the dock.
import { Icon } from '../ui/icons.jsx';
import { QUICK_COLOURS } from '@shared/color.js';
import { inkOn } from '@shared/paper.js';
import { useTogether, setPlace, setCount, stopTogether, placesShown } from './together.js';

// While one finger is on the screen the browser makes no click for a second one, so these answer to
// the press itself. A click with no press behind it comes from a keyboard or a screen reader.
const press = (run) => ({ onPointerDown: (e) => { if (e.button === 0) run(e); }, onClick: (e) => { if (e.detail === 0) run(e); } });

export function Places({ dark, tool, setTool, canUndo, undo, isPalm }) {
  const t = useTogether(), n = placesShown(t);
  // A palm can rest on the strip of a place that is being written in.
  const act = (i, run) => press((e) => { if (!isPalm(i, e)) run(); });
  return t.places.slice(0, n).map((p, i) => {
    const erasing = p.erase || tool.tool === 'eraser';
    const at = { left: `${(i * 100) / n}%`, width: `${100 / n}%`, '--c': inkOn(p.color, dark) };
    return (
      <div key={i} className="place" style={at} data-testid={`place-${i + 1}`}>
        <div className="place-bar" role="group" aria-label={`Place ${i + 1} of ${n}`} onPointerDown={(e) => e.stopPropagation()}>
          {QUICK_COLOURS.map((c) => (
            <button key={c.hex} className="place-colour" style={{ '--c': inkOn(c.hex, dark) }} aria-label={`${c.name} ink, place ${i + 1}`} aria-pressed={!erasing && p.color === c.hex}
              {...act(i, () => { setPlace(i, { color: c.hex, erase: false }); if (!['pen', 'highlighter', 'shapes'].includes(tool.tool)) setTool?.({ tool: 'pen' }); })} />
          ))}
          <span className="dock-sep" />
          <button className="place-tool" aria-label={`Eraser, place ${i + 1}`} title="Eraser" aria-pressed={erasing}
            {...act(i, () => { setPlace(i, { erase: !erasing }); if (tool.tool === 'eraser' || !['pen', 'highlighter', 'shapes'].includes(tool.tool)) setTool?.({ tool: 'pen' }); })}><Icon name="eraser" /></button>
          <button className="place-tool" aria-label={`Undo, place ${i + 1}`} title="Undo what was written here" aria-disabled={!canUndo(i)} {...act(i, () => undo(i))}><Icon name="undo" /></button>
        </div>
      </div>
    );
  });
}

export function TogetherDock() {
  const t = useTogether(), n = placesShown(t);
  return (
    <div className="together-dock" role="group" aria-label="Writing together">
      {[2, 3, 4].map((k) => <button key={k} className="btn" aria-pressed={n === k} disabled={k > t.room} title={k > t.room ? 'Not enough room on this whiteboard' : undefined} aria-label={`${k} people`} onClick={() => setCount(k)}>{k}</button>)}
      <button className="btn primary" onClick={stopTogether}>Done</button>
    </div>
  );
}
