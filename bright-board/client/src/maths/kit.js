// Which instruments are out, and on which pane. They are part of this screen, not of the board.
import { useSyncExternalStore } from 'react';

let kit = { pane: null, ruler: null, protractor: null, compass: null, labels: true };
const listeners = new Set();
const emit = () => listeners.forEach((f) => f());
export const getKit = () => kit;
export function setKit(patch) { kit = { ...kit, ...patch }; emit(); }
export const kitOut = (k = kit) => !!(k.ruler || k.protractor || k.compass);
export const putAway = () => setKit({ ruler: null, protractor: null, compass: null });
export function useKit() {
  return useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, getKit);
}
