// Real installations: filter the photos, open one, ask for the same.
import { ACTION, byId } from './data.js';
import { $, el, enquire } from './ui.js';

export function work(pick) {
  const strip = $('strip');
  const box = $('shotbox');
  const groups = ['All', ...new Set(ACTION.map((a) => a[2]))];
  let shown = ACTION;
  let at = 0;

  const src = (f) => (f.startsWith('../') ? `img/${f.slice(3)}.webp` : `img/action/${f}.webp`);
  function open(i) {
    at = (i + shown.length) % shown.length;
    const [f, alt, , id, where, what] = shown[at];
    const p = byId(id);
    const see = el('a', { className: 'link', href: '#displays', textContent: 'Turn it in 3D' });
    see.onclick = () => (box.close(), pick(id));
    box.querySelector('.sbody').replaceChildren(
      el('div', { className: 'spic2' }, el('img', { src: src(f), alt })),
      el('div', { className: 'stxt' }, el('h3', { textContent: where }), el('p', { textContent: what }),
        el('dl', {}, el('div', {}, el('dt', { textContent: 'Product' }), el('dd', { textContent: p.name })), el('div', {}, el('dt', { textContent: 'Sizes' }), el('dd', { textContent: p.sizes.join(', ') + '″' }))),
        el('div', { className: 'acts' }, el('button', { type: 'button', className: 'btn', textContent: 'Ask for one like this', onclick: () => (box.close(), enquire(p.full)) }), see)),
    );
    box.querySelector('.count').textContent = `${at + 1} of ${shown.length}`;
    if (!box.open) box.showModal();
  }
  function fill(g) {
    shown = g === 'All' ? ACTION : ACTION.filter((a) => a[2] === g);
    [...$('wkind').children].forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === g)));
    strip.replaceChildren(...shown.map(([f, alt, , , where], i) => {
      const b = el('button', { type: 'button', onclick: () => open(i) }, el('img', { src: src(f), alt, loading: 'lazy' }));
      return el('figure', {}, b, el('figcaption', {}, el('b', { textContent: where }), el('span', { textContent: byId(shown[i][3]).name })));
    }));
    strip.scrollLeft = 0;
  }
  groups.forEach((g) => $('wkind').append(el('button', { type: 'button', textContent: g, onclick: () => fill(g) })));
  fill('All');

  $('sprev').onclick = () => open(at - 1);
  $('snext').onclick = () => open(at + 1);
  $('sclose').onclick = () => box.close();
  box.addEventListener('click', (e) => e.target === box && box.close());
  box.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') open(at + 1);
    if (e.key === 'ArrowLeft') open(at - 1);
  });

  const move = (d) => strip.scrollBy({ left: d * strip.clientWidth * 0.7, behavior: 'smooth' });
  $('aprev').onclick = () => move(-1);
  $('anext').onclick = () => move(1);
  return { see: (f) => (fill('All'), open(ACTION.findIndex((a) => a[0] === f))) };
}
