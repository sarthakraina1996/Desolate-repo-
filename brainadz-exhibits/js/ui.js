// Small shared helpers and the brand controls.
import { live, setLive, onLive, COLOURS } from './live.js';
export const $ = (id) => document.getElementById(id);
export const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
export const calmer = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const go = (id) => $(id).scrollIntoView({ behavior: calmer ? 'auto' : 'smooth' });
export const press = (box, fn) => {
  for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', String(!!fn(b)));
};
// colour dots that follow the shared colour
export function dots(box) {
  COLOURS.forEach(([k, n]) => {
    const b = el('button', { type: 'button', ariaLabel: n, title: n, onclick: () => setLive({ colour: k }) });
    b.style.setProperty('--k', k);
    b.dataset.k = k;
    box.append(b);
  });
  const sync = () => press(box, (b) => b.dataset.k === live.colour);
  sync();
  onLive(sync);
}
// brand name fields that all say the same
export function brandField(input) {
  input.value = live.typed;
  input.addEventListener('input', () => setLive({ typed: input.value }));
  onLive(() => input.value !== live.typed && (input.value = live.typed));
  input.form?.addEventListener('submit', (e) => (e.preventDefault(), input.blur()));
}
