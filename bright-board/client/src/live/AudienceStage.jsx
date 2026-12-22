// The audience render tree: a read-only drawing of the presented page. It is the only thing the
// room, the share window and the Studio preview show of a board, and it takes nothing but the
// scene, the framing, images by hash, ink in progress and the laser pointer.
import { useCallback, useId, useMemo } from 'react';
import { ObjectEl } from '../board/Surface.jsx';
import { strokePath, paperArt } from '../board/ink.js';
import { cleanObject } from './scene.js';
import { inkOn } from '@shared/paper.js';

export default function AudienceStage({ scene, frame, media, mediaUrl, ink, pointer, label }) {
  // Images: from the room (data URLs sent by the host) or, in the host's own preview, from this device.
  const urlOf = useCallback((hash) => (mediaUrl ? mediaUrl(hash) : Promise.resolve(media?.[hash] || null)), [media, mediaUrl]);
  const f = frame || { x: 0, y: 0, w: 1280, h: 720 };
  const { pat, bg, dark } = paperArt(scene?.page?.background);
  const live = useMemo(() => Object.values(ink || {}).map(cleanObject).filter((o) => o && o.points.length), [ink]);
  const r = Math.max(f.w, f.h) / 160;
  const uid = useId().replace(/:/g, '');
  const title = label || (scene ? `${scene.pane.title}, page ${scene.page.index + 1} of ${scene.page.count}` : 'Board');
  return (
    <svg className="audience-stage" viewBox={`${f.x} ${f.y} ${f.w} ${f.h}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={title} data-testid="audience-stage">
      <defs>
        {pat && <pattern id={`${uid}p`} width={pat.size} height={pat.h} patternUnits="userSpaceOnUse" dangerouslySetInnerHTML={{ __html: pat.svg }} />}
        <radialGradient id={`${uid}l`}><stop offset="0" stopColor="#ff3b3b" /><stop offset="0.45" stopColor="#e5162b" stopOpacity="0.9" /><stop offset="1" stopColor="#e5162b" stopOpacity="0" /></radialGradient>
      </defs>
      {/* Paper runs past the framing so a wider or taller screen shows paper, not bars. */}
      <rect x={f.x - f.w} y={f.y - f.h} width={f.w * 3} height={f.h * 3} fill={bg} />
      {pat && <rect x={f.x - f.w} y={f.y - f.h} width={f.w * 3} height={f.h * 3} fill={`url(#${uid}p)`} />}
      {(scene?.objects || []).map((o) => <ObjectEl key={o.id} o={o} dark={dark} mediaUrl={urlOf} />)}
      {live.map((o) => <path key={`live-${o.id}`} d={strokePath(o)} fill={inkOn(o.color, dark)} fillOpacity={o.opacity} style={o.tool === 'highlighter' && !dark ? { mixBlendMode: 'multiply' } : undefined} />)}
      {pointer && (
        <g className="laser" data-testid="laser" pointerEvents="none">
          <circle cx={pointer.x} cy={pointer.y} r={r * 2.4} fill={`url(#${uid}l)`} />
          <circle cx={pointer.x} cy={pointer.y} r={r * 0.55} fill="#fff" fillOpacity="0.85" />
        </g>
      )}
    </svg>
  );
}
