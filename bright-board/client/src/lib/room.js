// Room updates carry only the people and connections that changed; the order is worked out here,
// the same way the server does it: raised hands first, then by name.
const byName = (a, b) => (a.hand && b.hand ? a.hand.localeCompare(b.hand) : a.hand ? -1 : b.hand ? 1 : a.name.localeCompare(b.name));
export function merge(list, key, change) {
  if (!change) return list;
  const m = new Map(list.map((x) => [x[key], x]));
  for (const k of change.gone) m.delete(k);
  for (const x of change.set) m.set(x[key], x);
  return [...m.values()];
}
export const changed = (s, m) => ({
  people: m.people || (m.peopleChanged ? merge(s.people, 'subject', m.peopleChanged).sort(byName) : s.people),
  peers: m.peers || merge(s.peers, 'cid', m.peersChanged).filter((p) => p.cid !== m.you.cid),
});
