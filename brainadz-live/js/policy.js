// Privacy, terms and returns: the list beside the text shows which part is being read.
import { $ } from './ui.js';

export function policy(id) {
  const main = $(id);
  const toc = main.querySelector('.ptoc');
  const links = [...toc.querySelectorAll('a')];
  const parts = links.map((a) => $(a.getAttribute('href').slice(1)));
  // folded on small screens, always open beside the text on wide ones
  const wide = matchMedia('(min-width: 901px)');
  const fold = () => (toc.open = wide.matches);
  wide.addEventListener('change', fold);
  fold();
  toc.addEventListener('click', (e) => (e.target.closest('summary') && wide.matches ? e.preventDefault() : e.target.closest('a') && fold()));

  let tick = 0;
  const mark = () => {
    tick = 0;
    if (main.hidden) return;
    const at = Math.max(0, parts.findLastIndex((p) => p.getBoundingClientRect().top < 160));
    links.forEach((a, i) => (i === at ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  };
  addEventListener('scroll', () => (tick ||= requestAnimationFrame(mark)), { passive: true });
  addEventListener('resize', mark);
  mark();
}
