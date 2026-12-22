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

// Asks the page to select objects just added by a panel (switch to the Select tool first).
let wanted = null;
const wantListeners = new Set();
export function requestSelection(pane, page, ids) { wanted = { pane, page, ids, n: (wanted?.n || 0) + 1 }; wantListeners.forEach((f) => f()); }
export function useSelectionRequest() {
  return useSyncExternalStore((f) => { wantListeners.add(f); return () => wantListeners.delete(f); }, () => wanted);
}
// Asks the board screen to open the maths panel on a tab.
const openListeners = new Set();
export const onOpenMaths = (f) => { openListeners.add(f); return () => openListeners.delete(f); };
export const openMaths = (tab) => openListeners.forEach((f) => f(tab));
// Asks the board screen for another tool (a keyboard step that works on the selection).
let toolTaker = null;
export const onChooseTool = (f) => { toolTaker = f; return () => { if (toolTaker === f) toolTaker = null; }; };
export const chooseTool = (t) => toolTaker?.(t);
// Asks the board screen to show something large, or to cut a part out of a picture on the page.
let partTaker = null;
export const onPart = (f) => { partTaker = f; return () => { if (partTaker === f) partTaker = null; }; };
export const askPart = (what, object) => partTaker?.(what, object);
export const getSelection = () => current;
export function useSelection() {
  return useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, getSelection);
}
