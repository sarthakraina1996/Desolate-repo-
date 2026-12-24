// Top bar: the menu button on phones and the Solutions list.
import { $ } from './ui.js';

const flip = (btn, box, on) => {
  box.classList.toggle('open', on);
  btn.setAttribute('aria-expanded', String(on));
};
export function menu() {
  const burger = $('burger');
  const nav = $('nav');
  const sol = $('sol');
  const drop = sol.parentElement;
  burger.onclick = () => flip(burger, nav, !nav.classList.contains('open'));
  sol.onclick = () => flip(sol, drop, !drop.classList.contains('open'));
  nav.addEventListener('click', (e) => e.target.closest('a') && (flip(burger, nav, false), flip(sol, drop, false)));
  document.addEventListener('pointerdown', (e) => {
    if (!drop.contains(e.target)) flip(sol, drop, false);
    if (!nav.contains(e.target) && !burger.contains(e.target)) flip(burger, nav, false);
  });
  addEventListener('keydown', (e) => e.key === 'Escape' && (flip(sol, drop, false), flip(burger, nav, false)));
}
