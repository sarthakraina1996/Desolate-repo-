// Fair choosing for a class: names, turns, groups and dice. No name leaves the device through any of it.
export const MOST_NAMES = 200;
export function random(n) { // each of 0…n−1 as likely as the next
  const most = Math.floor(2 ** 32 / n) * n, a = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(a); while (a[0] >= most);
  return a[0] % n;
}
export function shuffled(list, rnd = random) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// One name on each line, or with commas between, as pasted from a register: numbers in front go. Two
// children with one name are told apart, never made into one.
export function cleanNames(text) {
  const seen = new Map();
  return String(text).split(/[\n,;\t]+/).map((s) => s.replace(/^\s*(\d{1,3}\s*[.):-]?\s+|\d{1,3}\s*[.):-]\s*)/, '').replace(/\s+/g, ' ').trim().slice(0, 60)).filter((s) => s && !/^\d+$/.test(s)).slice(0, MOST_NAMES).map((s) => {
    const n = (seen.get(s) || 0) + 1; seen.set(s, n); return n > 1 ? `${s} (${n})` : s;
  });
}
// The next name: nobody a second time until everybody had a turn.
export function nextName(names, had, rnd = random) {
  let left = names.filter((n) => !had.includes(n)), before = had.filter((n) => names.includes(n));
  if (!names.length) return { name: null, had: [] };
  if (!left.length) { const last = before.at(-1); left = names.length > 1 ? names.filter((n) => n !== last) : names; before = []; }
  const name = left[rnd(left.length)];
  return { name, had: [...before, name] };
}
// Groups that differ by one at most. By size, the rest join a group, so nobody is left on their own.
export function makeGroups(names, { by = 'groups', n = 4 }, rnd = random) {
  if (!names.length) return [];
  const count = Math.max(1, Math.min(names.length, by === 'groups' ? n : Math.floor(names.length / n)));
  const out = Array.from({ length: count }, () => []);
  shuffled(names, rnd).forEach((name, i) => out[i % count].push(name));
  return out;
}
// How loud, from 0 to 100, for a block of sound samples between −1 and 1. A comparison, not decibels.
export function loudness(samples) { let s = 0; for (const v of samples) s += v * v; const rms = Math.sqrt(s / (samples.length || 1)); return rms ? Math.min(100, Math.max(0, ((20 * Math.log10(rms) + 60) / 50) * 100)) : 0; }
