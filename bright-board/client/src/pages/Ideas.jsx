// Something to open the lesson with, for the classes this person teaches: experiments, hands-on maths and games.
import { useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { AREAS, simParams } from '@shared/sims.js';
import { READY, GAMES } from '@shared/games.js';
import { LEVELS, suits, forDay } from '@shared/levels.js';

const KEY = 'bb-level';
export const levelNow = () => { try { const v = localStorage.getItem(KEY); return LEVELS[v] ? v : 'middle'; } catch { return 'middle'; } };
export const keepLevel = (v) => { try { localStorage.setItem(KEY, v); } catch { /* for this visit only */ } };
const TINT = { Chemistry: 'mint', Physics: 'sky', Biology: 'mint', Maths: 'lilac' };

export default function Ideas({ onOpen, busy }) {
  const [level, setLevel] = useState(levelNow);
  const d = new Date(), day = Math.floor((d - d.getTimezoneOffset() * 60_000) / 86_400_000);
  const sims = Object.entries(AREAS).flatMap(([area, l]) => l.filter((s) => suits(s.subject, level)).map((s) => ({ ...s, area })));
  const maths = forDay(sims.filter((s) => s.area === 'Maths'), 1, day), science = forDay(sims.filter((s) => s.area !== 'Maths'), 2, day), games = forDay(READY.filter((r) => suits(r.level, level)), 2, day);
  const fill = forDay(sims.filter((s) => s.area === 'Maths' && !maths.includes(s)), Math.max(0, 2 - science.length), day + 1); // the youngest have more maths than science
  return (
    <section className="ideas" aria-label="Ideas for your class">
      <div className="spread"><h2 className="h2">Ideas for your class</h2>
        <div className="seg" role="group" aria-label="Which classes do you teach?">{Object.entries(LEVELS).map(([k, [l]]) => <button key={k} aria-pressed={k === level} onClick={() => { setLevel(k); keepLevel(k); }}>{l}</button>)}</div></div>
      <div className="idea-row">
        {/* A narrow tablet shows the first three: some maths, some science and a game. */}
        {[maths[0], science[0] || fill[0], games[0], science[1] || fill.at(-1), games[1]].filter(Boolean).map((x) => (
          <button key={x.id} className="idea" disabled={busy} onClick={() => (x.game ? onOpen(`game:${x.id}`, x.title) : onOpen(`sim:${x.id}`, x.name))}>
            {x.game ? <span className="idea-pic honey" aria-hidden="true"><Icon name={GAMES[x.game.kind].icon} size={52} /></span>
              : <span className={`idea-pic ${TINT[x.area]}`} aria-hidden="true"><svg viewBox="0 0 1000 600" dangerouslySetInnerHTML={{ __html: x.draw(simParams(x), x.area === 'Chemistry' ? 6 : 0.7) }} /></span>}
            <b>{x.title || x.name}</b><span>{x.game ? `Game: ${GAMES[x.game.kind].name.toLowerCase()}` : x.area}</span>
          </button>))}
      </div>
    </section>
  );
}
