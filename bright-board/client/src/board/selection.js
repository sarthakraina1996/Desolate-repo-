// The current selection on the board (one pane, one page), shared with panels such as Astra that
// offer to work on "the selection".
import { useSyncExternalStore } from 'react';

let current = null;
const listeners = new Set();

export function reportSelection(pane, page, ids) {
  const next = ids?.length ? { pane, page, ids: [...ids] } : null;
  if (!next && current && current.pane !== pane) return; // another pane cleared its own, not this one
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  listeners.forEach((f) => f());
}
export const getSelection = () => current;
export function useSelection() {
  return useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, getSelection);
}
