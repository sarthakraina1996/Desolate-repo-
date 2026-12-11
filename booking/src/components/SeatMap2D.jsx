// The flat seat map: the whole stadium from above, then one block's rows.

import { useEffect, useRef } from 'react';
import { CATEGORIES, COLORS, inr, priceFor, sectionLeft } from '../lib/venue.js';

// Blender (x, y) to the map: stage (west, -x) at the top, no mirroring.
const pts = (list) => list.map(([x, y]) => `${y},${x}`).join(' ');

// Suites sit under the middle tier's overhang: on the flat map they are
// drawn a little further in, as a band of their own.
function inward(list, A, d) {
  return list.map(([x, y]) => {
    const cx = Math.max(-A, Math.min(A, x));
    const r = Math.hypot(x - cx, y) || 1;
    return [x - ((x - cx) / r) * d, y - (y / r) * d];
  });
}

export default function SeatMap2D(props) {
  return props.section ? <SectionGrid {...props} /> : <Overview {...props} />;
}

const ORDER = { lower: 0, middle: 1, club: 2, upper: 3, suite: 4, floor: 5 };

function Overview({ venue, avail, focusCat, selected, ga, setSection, onGa }) {
  const d = venue.decor;
  const mode = venue.mode;
  const chosenSections = new Set(selected.map((id) => venue.byId.get(id)?.sec.id));
  const sections = [...venue.sections].sort((a, b) => ORDER[a.tier] - ORDER[b.tier]);
  return (
    <div className="map2d-wrap">
      <svg className="map2d" viewBox="-134 -144 268 288" role="img" aria-label="Arena seat map">
        <polygon points={pts(d.bowlOuter)} className="m-bowl" />
        <polygon points={pts(d.lowerFront)} className="m-apron" />
        <polygon points={pts(d.field)} className="m-grass" />
        {mode === 'cricket' && (
          <>
            <polygon points={pts(d.boundary)} className="m-line" />
            <polygon points={pts(d.pitch)} className="m-pitch" />
          </>
        )}
        {mode === 'football' && <polygon points={pts(d.football)} className="m-line" />}
        {mode === 'concert' && (
          <>
            <polygon points={pts(d.stage)} className="m-stage" />
            <polygon points={pts(d.catwalk)} className="m-stage" />
            <polygon points={pts(d.foh)} className="m-foh" />
            <text x="0" y="-69" className="m-stage-label">
              STAGE
            </text>
          </>
        )}
        {sections.map((sec) => {
          if (!sec.outline) return null;
          const left = sectionLeft(sec, avail);
          const ratio = sec.seatCount ? left / sec.seatCount : 0;
          const dim = focusCat && sec.cat !== focusCat;
          const color = sec.closed ? COLORS.closed : CATEGORIES[sec.cat].color;
          const chosen = chosenSections.has(sec.id) || (sec.kind === 'ga' && ga > 0);
          const [cx, cy] = sec.centre;
          const outline = sec.tier === 'suite' ? inward(sec.outline, venue.straightHalf, 2.8) : sec.outline;
          const label =
            sec.kind === 'ga' ? 'PIT' : sec.kind === 'floor' ? sec.id.replace('F-', '') : sec.id;
          const showLabel = sec.tier !== 'suite' && sec.tier !== 'club' && !sec.closed;
          return (
            <g
              key={sec.id}
              className={`m-sec ${sec.closed ? 'closed' : ''}`}
              onClick={() => (sec.closed ? null : sec.kind === 'ga' ? onGa() : setSection(sec))}
            >
              <title>
                {sec.closed
                  ? `${sec.name}: not on sale (behind the stage)`
                  : `${sec.name} · ${CATEGORIES[sec.cat].name} · ${left.toLocaleString('en-IN')} left`}
              </title>
              <polygon
                points={pts(outline)}
                fill={color}
                fillOpacity={sec.closed ? 0.5 : dim ? 0.12 : 0.35 + 0.6 * ratio}
                stroke={chosen ? COLORS.selected : '#ffffff'}
                strokeWidth={chosen ? 1.6 : 0.4}
              />
              {showLabel && (
                <text x={cy} y={cx} className={`m-label ${sec.kind !== 'bowl' ? 'floor' : ''}`}>
                  {label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <p className="map-hint">Tap a block to see its seats. Paler blocks have fewer seats left.</p>
    </div>
  );
}

function SectionGrid({ section: sec, avail, event, selected, onSeat, setSection, onSeeView }) {
  const cat = CATEGORIES[sec.cat];
  const chosen = new Set(selected);
  // Wide blocks scroll sideways: start in the middle of the block.
  const scroller = useRef(null);
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, [sec.id]);
  return (
    <div className="grid2d">
      <div className="grid-head">
        <button className="btn ghost small" onClick={() => setSection(null)}>
          ← All blocks
        </button>
        <div className="grid-title">
          <b>{sec.name}</b>
          <span className="cat-tag" style={{ '--c': cat.color }}>
            {cat.name} · {inr(priceFor(sec.cat, event))}
          </span>
          <span className="muted small">
            {sectionLeft(sec, avail).toLocaleString('en-IN')} seats left
          </span>
        </div>
        {onSeeView && (
          <button className="btn small" onClick={onSeeView}>
            View from seat in 3D
          </button>
        )}
      </div>
      <div className="stage-hint">
        {sec.kind === 'floor' ? 'Stage' : 'Field'} this way
      </div>
      <div className="rows-scroll" ref={scroller}>
        <div className="rows">
          {sec.rows.map((row) => (
            <div className="seat-row" key={row.label}>
              <span className="row-label">{row.label}</span>
              <div className="row-seats">
                {row.seats.map((seat) => {
                  const sold = avail.sold.has(seat.id) && !chosen.has(seat.id);
                  const on = chosen.has(seat.id);
                  return (
                    <button
                      key={seat.id}
                      className={`seat ${on ? 'on' : sold ? 'sold' : ''}`}
                      style={{ '--c': cat.color }}
                      disabled={sold}
                      title={`Row ${row.label}, seat ${seat.num}${sold ? ' (sold)' : ''}`}
                      onClick={() => onSeat(seat)}
                    >
                      {seat.num}
                    </button>
                  );
                })}
              </div>
              <span className="row-label">{row.label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="legend">
        <span>
          <i className="seat-dot" style={{ '--c': cat.color }} /> Available
        </span>
        <span>
          <i className="seat-dot on" /> Your pick
        </span>
        <span>
          <i className="seat-dot sold" /> Sold
        </span>
      </div>
    </div>
  );
}
