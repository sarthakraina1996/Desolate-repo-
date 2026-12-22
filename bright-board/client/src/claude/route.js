// Pages by plain #names, the only addresses that work inside claude.ai.
export function toHash(path) {
  const p = path.split('?')[0];
  if (p === '/settings/display') return 'display';
  if (p === '/boards' || p === '/templates') return p.slice(1);
  const b = /^\/board\/bb_([a-z0-9]+)$/.exec(p);
  return b ? `board-${b[1]}` : '';
}
// null for a name that is not one of ours (a link within an answer, say).
export function fromHash(hash) {
  const h = String(hash || '').replace(/^#/, '');
  if (!h) return '/';
  if (h === 'display') return '/settings/display';
  if (h === 'boards' || h === 'templates') return `/${h}`;
  const b = /^board-([a-z0-9]+)$/.exec(h);
  return b ? `/board/bb_${b[1]}` : null;
}
