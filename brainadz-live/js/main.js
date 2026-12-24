import { APPS, CLIENTS, ACTION, INDUSTRIES } from './data.js';
import { $, el, go, remote, quote } from './ui.js';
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
const bar = $('bar');
const paint = () => bar.classList.toggle('solid', scrollY > innerHeight * 0.75);
addEventListener('scroll', paint, { passive: true });
paint();
quote();

await Promise.race([document.fonts.load('700 40px "Jost Variable"', 'A₹'), new Promise((r) => setTimeout(r, 2500))]);
remote();
touch();
const sys = systems();
const gl = document.createElement('canvas').getContext('webgl2');
if (!gl) {
  $('c-story').parentElement.style.background = 'linear-gradient(90deg, #a3141a 35%, #a3141a40 70%), url(img/lineup.webp) 100% 50% / cover';
  $('top').style.height = '100vh';
  $('caps').hidden = $('ticks').hidden = true;
  $('c-story').remove();
  document.querySelectorAll('.pin canvas,.stagebox canvas,.led>canvas,.cafe>canvas').forEach((c) => c.replaceWith(el('p', { className: 'nojs', textContent: 'This browser cannot show 3D. Try Chrome, Edge or Safari with graphics acceleration on.' })));
} else {
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  const site = {};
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
