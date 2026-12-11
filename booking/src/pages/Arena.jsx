// The arena guide: the three layouts and the view from every area, all
// rendered in Blender from the same model the 3D seat picker uses.

import { useEffect, useState } from 'react';
import { EVENTS, MODE_INFO } from '../data/events.js';
import { CATEGORIES, categoriesFor, loadRaw } from '../lib/venue.js';
import { Icon, Shell, areaRender, render } from '../components/common.jsx';

const FEATURES = [
  ['🏟️', '3 tiers', 'Lower L1–L44, Middle M1–M48, Upper U1–U40'],
  ['🥂', '48 glass suites', 'Leather lounge chairs, bars, a private balcony'],
  ['💺', 'Club seats', 'Padded seats with armrests and cupholders'],
  ['💡', '66 floodlight clusters', 'On a steel roof ring with an open oculus'],
  ['📺', '4 giant screens', 'Plus LED ribbons between the tiers'],
  ['🚪', '11 gates', 'Signposted to every block, step-free at 1, 6 and 9'],
];

export default function Arena() {
  const [mode, setMode] = useState('concert');
  const [raw, setRaw] = useState(null);
  const [big, setBig] = useState(null);
  useEffect(() => {
    loadRaw().then(setRaw, () => {});
  }, []);
  const next = EVENTS.find((e) => e.mode === mode);
  const cap = raw?.modes[mode]?.capacity;
  return (
    <Shell tab="arena">
      <div className="arena-page">
        <div className="arena-hero" style={{ backgroundImage: `url(${render(MODE_INFO[mode].render, true)})` }}>
          <div className="arena-hero-copy">
            <span className="chip-tag light">New Delhi · Built in Blender</span>
            <h1>BrainADZ Arena</h1>
            <p>{cap ? `${cap.toLocaleString('en-IN')} seats` : '…'} in {MODE_INFO[mode].label.toLowerCase()} mode</p>
          </div>
        </div>
        <div className="mode-switch" role="tablist" aria-label="Arena layout">
          {Object.entries(MODE_INFO).map(([m, info]) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              className={mode === m ? 'on' : ''}
              onClick={() => setMode(m)}
              style={{ backgroundImage: `url(${render(info.render)})` }}
            >
              <span>
                {info.emoji} {info.label}
              </span>
            </button>
          ))}
        </div>

        <section>
          <div className="sec-head">
            <h2>The view from every area</h2>
          </div>
          <p className="muted small">Rendered in Cycles from the seats themselves. Tap to enlarge.</p>
          <div className="gallery">
            {categoriesFor(mode).map((c) => {
              const cat = CATEGORIES[c];
              const src = areaRender(c, mode);
              const full = areaRender(c, mode, true);
              return (
                <button key={c} className="gal-item" style={{ '--c': cat.color }} onClick={() => setBig({ src: full, cat })}>
                  <span className="gal-pic" style={{ backgroundImage: `url(${src})` }} />
                  <span className="gal-cap">
                    <i style={{ background: cat.color }} />
                    <b>{cat.name}</b>
                    <span className="muted small">{cat.note}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <h2>What's inside</h2>
          <div className="features">
            {FEATURES.map(([e, t, d]) => (
              <div key={t} className="feature">
                <span>{e}</span>
                <b>{t}</b>
                <span className="muted small">{d}</span>
              </div>
            ))}
          </div>
        </section>

        {next && (
          <a className="arena-promo slim" href={`#/event/${next.id}`}>
            <div className="promo-copy">
              <span className="chip-tag light">Next {MODE_INFO[mode].label.toLowerCase()} event</span>
              <h2>{next.title}</h2>
              <span className="btn small white">
                See seats <Icon name="next" size={14} stroke={2.6} />
              </span>
            </div>
          </a>
        )}
      </div>
      {big && (
        <div className="lightbox" onClick={() => setBig(null)} role="dialog" aria-label={big.cat.name}>
          <img src={big.src} alt={`The view from the ${big.cat.name}`} />
          <span>
            {big.cat.emoji} {big.cat.name} · tap to close
          </span>
        </div>
      )}
    </Shell>
  );
}
