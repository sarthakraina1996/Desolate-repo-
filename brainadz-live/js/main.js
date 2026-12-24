import { APPS, CLIENTS, ACTION, INDUSTRIES } from './data.js';
import { $, el, remote, quote, enquire } from './ui.js';
import { picsReady } from './content.js';
import { rooms } from './rooms.js';
import { story } from './story.js';
import { touch } from './touch.js';
import { range } from './range.js';
import { led } from './led.js';
import { cms } from './cms.js';
import { systems } from './systems.js';

const safe = (fn) => {
  try {
    return fn();
  } catch (e) {
    console.error(e);
    return null;
  }
};

/* static lists first, so the page reads even if WebGL is missing */
$('apps').append(...APPS.map(([n, what, say, id, label]) => {
  const p = el('p', { textContent: say });
  const right = el('div', {}, p);
  if (id) {
    const a = el('a', { href: id === 'cms' ? '#cms' : '#displays', textContent: label });
    a.dataset.pick = id === 'cms' ? '' : id;
    right.append(a);
  }
  return el('div', { className: 'app' }, el('b', {}, n, el('span', { textContent: what })), right);
}));
$('strip').append(...ACTION.map(([f, alt]) => el('figure', {}, el('img', { src: `img/action/${f}.webp`, alt, loading: 'lazy' }))));
$('clients').append(...CLIENTS.map(([f, alt]) => el('li', {}, el('img', { src: `img/clients/${f}.webp`, alt, loading: 'lazy' }))));
$('inds').append(...INDUSTRIES.map(([n, id, say]) => {
  const a = el('a', { href: '#displays' }, el('b', { textContent: n }), el('span', { textContent: say }));
  a.dataset.pick = id;
  return a;
}));
const strip = $('strip');
const move = (d) => strip.scrollBy({ left: d * strip.clientWidth * 0.7, behavior: 'smooth' });
$('aprev').onclick = () => move(-1);
$('anext').onclick = () => move(1);
strip.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    move(e.key === 'ArrowRight' ? 1 : -1);
  }
});
/* menu */
const flip = (btn, box, on) => {
  box.classList.toggle('open', on);
  btn.setAttribute('aria-expanded', String(on));
};
const burger = $('burger');
const nav = $('nav');
const sol = $('sol');
burger.onclick = () => flip(burger, nav, !nav.classList.contains('open'));
sol.onclick = () => flip(sol, sol.parentElement, !sol.parentElement.classList.contains('open'));
nav.addEventListener('click', (e) => e.target.closest('a') && (flip(burger, nav, false), flip(sol, sol.parentElement, false)));
document.addEventListener('pointerdown', (e) => !nav.contains(e.target) && flip(sol, sol.parentElement, false));
addEventListener('keydown', (e) => e.key === 'Escape' && (flip(sol, sol.parentElement, false), flip(burger, nav, false)));
document.querySelectorAll('[data-ask]').forEach((x) => (x.onclick = () => enquire(x.dataset.ask)));
quote();

await Promise.race([Promise.all([document.fonts.load('700 40px "Inter Variable"', 'A₹'), picsReady]), new Promise((r) => setTimeout(r, 2500))]);
remote();
touch();
const sys = systems();
const site = {};
const gl = document.createElement('canvas').getContext('webgl2');
rooms((id) => site.range?.choose(id));
if (!gl) {
  $('lobby').append(el('img', { src: 'img/rooms/hero.webp', alt: '' }));
  $('top').style.height = '100vh';
  $('caps').hidden = $('ticks').hidden = true;
  $('c-story').remove();
  safe(cms);
  document.querySelectorAll('.pin canvas,.stagebox canvas,.led>canvas').forEach((c) => c.replaceWith(el('p', { className: 'nojs', textContent: 'This browser cannot show 3D. Try Chrome, Edge or Safari with graphics acceleration on.' })));
} else {
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  site.range = safe(range);
  const pick = (id) => site.range?.choose(id);
  site.story = safe(() => story(pick));
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-pick]');
    if (a?.dataset.pick) pick(a.dataset.pick);
  });
  if (site.range && sys) {
    site.range.apps.kiosk.on.feedback = (n) => sys.lead(`${n}-star feedback from the kiosk`);
    site.range.apps.kiosk.on.enquiry = () => sys.lead('New enquiry from the kiosk');
  }
  // the lower scenes are built when the page is idle, so the first screen appears sooner
  const later = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 1200 }) : setTimeout(f, 200));
  later(() => {
    site.led = safe(led);
    later(() => {
      site.cms = safe(cms);
      document.documentElement.dataset.ready = '1';
    });
  });
  window.bl = site;
}
// a link like #cms lands in the right place once the tall story has its height
if (location.hash.length > 1) requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
