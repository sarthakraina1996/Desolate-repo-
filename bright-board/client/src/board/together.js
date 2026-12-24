// Writing together: one whiteboard shared by two to four people side by side. A panel cannot tell
// whose hand a stroke comes from, but it knows where the stroke begins. So the board is divided into
// places, and each place has its own colour, eraser and undo. The page keeps still meanwhile.
// Like the instruments, this belongs to the screen, not to the board.
import { useSyncExternalStore } from 'react';
import { QUICK_COLOURS } from '@shared/color.js';

const BLUE = 0, RED = 1, GREEN = 2, BLACK = 3;
const ORDER = [BLUE, RED, GREEN, BLACK].map((i) => QUICK_COLOURS[i].hex);
export const PLACE_WIDTH = 21; // rem: the least room for a place's own controls

const off = { pane: null, count: 2, room: 4, places: ORDER.map((color) => ({ color, erase: false })) };
let now = off;
const listeners = new Set();
const set = (patch) => { now = { ...now, ...patch }; listeners.forEach((f) => f()); };
const get = () => now;
export function useTogether() {
  return useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, get);
}
export const roomFor = (width) => Math.min(ORDER.length, Math.floor(width / (PLACE_WIDTH * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16))));
export const startTogether = (pane) => set({ pane, places: now.places.map((p) => ({ ...p, erase: false })) });
export const stopTogether = () => { if (now.pane) set({ pane: null }); };
export const setCount = (count) => set({ count });
export const setRoom = (room) => { if (room !== now.room) set({ room }); };
export const setPlace = (i, patch) => set({ places: now.places.map((p, k) => (k === i ? { ...p, ...patch } : p)) });
export const placesShown = (t) => Math.max(2, Math.min(t.count, t.room));
