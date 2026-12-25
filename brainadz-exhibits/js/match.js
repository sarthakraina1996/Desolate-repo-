// The same details, ringed in the 3D design and in the photograph.
import { MATCH } from './data.js';
import { $, el, press } from './ui.js';
export function match() {
  const holds = [$('mdraw'), $('mreal')];
  const rings = holds.map((h) => h.appendChild(el('span', { className: 'ringm' })));
  let on = -1;
  const set = (i) => {
    on = on === i ? -1 : i;
    rings.forEach((r, k) => {
      r.classList.toggle('on', on >= 0);
      if (on >= 0) [r.style.left, r.style.top] = MATCH[on][k + 1].map((v) => v * 100 + '%');
    });
    holds.forEach((h) => h.querySelectorAll('button').forEach((b) => (b.style.visibility = on < 0 ? '' : 'hidden')));
    press($('mlist'), (b) => +b.dataset.i === on);
  };
  MATCH.forEach(([name, a, b], i) => {
    [a, b].forEach((p, k) => {
      const d = el('button', { type: 'button', ariaLabel: name, title: name, onclick: () => set(i) });
      d.style.left = p[0] * 100 + '%';
      d.style.top = p[1] * 100 + '%';
      holds[k].append(d);
    });
    const c = el('button', { type: 'button', textContent: name, onclick: () => set(i) });
    c.dataset.i = i;
    c.setAttribute('aria-pressed', 'false');
    $('mlist').append(c);
  });
  holds.forEach((h) => h.addEventListener('click', (e) => e.target.tagName !== 'BUTTON' && on >= 0 && set(on)));
}
