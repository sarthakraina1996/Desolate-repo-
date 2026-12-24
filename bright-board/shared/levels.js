// Which classes something is for, read from what it says of itself ("Class 7 to 10", "Class 9 and 11 motion").
export const LEVELS = { primary: ['Classes 1 to 5', 1, 5], middle: ['Classes 6 to 8', 6, 8], senior: ['Classes 9 to 12', 9, 12] };
export function classesIn(text) {
  const m = /(?:Class|कक्षा)\s+(\d+)(?:\s+(to|से|and)\s+(\d+))?/.exec(text || ''); if (!m) return Array.from({ length: 12 }, (_, i) => i + 1);
  const a = Number(m[1]), b = Number(m[3] || a); return m[2] === 'and' ? [a, b] : Array.from({ length: b - a + 1 }, (_, i) => a + i);
}
export const suits = (text, level) => !LEVELS[level] || classesIn(text).some((c) => c >= LEVELS[level][1] && c <= LEVELS[level][2]);
// A few of a list for one day: others tomorrow, all of them in time.
export const forDay = (list, many, day) => (list.length <= many ? list : Array.from({ length: many }, (_, i) => list[(day * many + i) % list.length]));
