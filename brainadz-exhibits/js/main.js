import { $, el, press, dots, brandField, calmer } from './ui.js';
import { NUMS, SERVICES, BARS, CASES, SAID, LOGOS, FAQ } from './data.js';
import { match } from './match.js';
import { projects } from './projects.js';
import { enquiry } from './enquiry.js';
import { planControls } from './planner.js';

const safe = (fn, ...a) => {
  try { return fn(...a); } catch (e) { console.error(e); }
};

/* ---- plain content first: it never waits for 3D ---- */
function lists() {
  $('nums').append(...NUMS.map(([a, b]) => el('div', {}, el('dt', { textContent: b }), el('dd', { textContent: a }))));
  $('bars').append(...BARS.map(([t, v, s]) => {
    const i = el('i');
    i.style.setProperty('--v', v / 100);
    return el('li', {}, el('b', {}, t, el('i', { textContent: s })), el('span', {}, i));
  }));
  if (!calmer) {
    $('bars').classList.add('wait');
    new IntersectionObserver((es, o) => es.some((e) => e.isIntersecting) && ($('bars').classList.remove('wait'), o.disconnect()), { threshold: 0.4 }).observe($('bars'));
  }
  $('logos').append(...LOGOS.map((n, i) => i).filter((i) => i !== 17).map((i) => el('li', {}, el('img', { src: `img/logos/${i + 1}.webp`, alt: LOGOS[i], width: 240, height: 120, loading: 'lazy' }))));
  $('said').append(...SAID.map(([q, n, c]) => el('figure', {}, el('blockquote', { textContent: `“${q}”` }), el('figcaption', {}, el('b', { textContent: n }), c))));
  $('flist').append(...FAQ.map(([q, a], i) => el('details', { open: !i }, el('summary', { textContent: q }), el('p', { textContent: a }))));
}
function services() {
  const items = SERVICES.map(([name, text, list, pic, cap], i) => {
    const b = el('button', { type: 'button', onclick: () => set(i) }, el('h3', { textContent: name }));
    const li = el('li', {}, b, el('div', { className: 'in' }, el('div', {}, el('p', { textContent: text }), el('ul', {}, ...list.map((t) => el('li', { textContent: t }))))));
    li.set = (on) => {
      li.classList.toggle('on', on);
      b.setAttribute('aria-expanded', String(on));
      if (on) ($('simg').src = pic), ($('simg').alt = cap), ($('scap').textContent = cap);
    };
    return li;
  });
  const set = (k) => items.forEach((li, i) => li.set(i === k));
  $('slist').append(...items);
  set(0);
}
function cases() {
  const set = (k) => {
    const c = CASES[k];
    press($('ctabs'), () => false);
    $('ctabs').querySelectorAll('button').forEach((b, i) => (b.removeAttribute('aria-pressed'), b.setAttribute('aria-selected', String(i === k))));
    $('cbody').replaceChildren(el('img', { src: `img/s/${c.id}.webp`, alt: `${c.name} stall`, width: 1100, height: 619, loading: 'lazy' }), el('div', {}, el('h3', { textContent: c.title }), el('p', { className: 'fine', textContent: c.meta }), el('dl', {}, ...[['They wanted', c.want], ['We built', c.did], ['Result', c.end]].map(([a, b]) => el('div', {}, el('dt', { textContent: a }), el('dd', { textContent: b }))))));
  };
  CASES.forEach((c, i) => $('ctabs').append(el('button', { type: 'button', role: 'tab', textContent: c.name, onclick: () => set(i) })));
  $('cbody').setAttribute('role', 'tabpanel');
  set(0);
}
function menu() {
  const [btn, nav] = [$('burger'), $('nav')];
  const flip = (on) => (nav.classList.toggle('open', on), btn.setAttribute('aria-expanded', String(on)));
  btn.onclick = () => flip(!nav.classList.contains('open'));
  nav.addEventListener('click', (e) => e.target.closest('a') && flip(false));
  document.addEventListener('pointerdown', (e) => !nav.contains(e.target) && !btn.contains(e.target) && flip(false));
  addEventListener('keydown', (e) => e.key === 'Escape' && flip(false));
  $('toprocess').onclick = (e) => (e.preventDefault(), $('start').click());
}
function remote() {
  const [b, box] = [$('b'), $('remote')];
  const show = (on) => ((box.hidden = !on), b.setAttribute('aria-expanded', String(on)));
  b.onclick = () => show(box.hidden);
  addEventListener('keydown', (e) => e.key === 'Escape' && !box.hidden && (show(false), b.focus()));
  document.addEventListener('pointerdown', (e) => !box.hidden && !box.contains(e.target) && !b.contains(e.target) && show(false));
  box.querySelector('nav').addEventListener('click', () => show(false));
  // out of the way at the enquiry form and the planner's buttons
  const near = new Set();
  const o = new IntersectionObserver((es) => (es.forEach((e) => near[e.isIntersecting ? 'add' : 'delete'](e.target)), b.classList.toggle('away', near.size > 0)), { rootMargin: '-45% 0px 0px' });
  o.observe($('enquire')), o.observe($('pform'));
}

[lists, services, cases, menu, remote, enquiry, projects, planControls, match].forEach((f) => safe(f));
['hbrand', 'sbrand', 'rbrand', 'pbrand'].forEach((i) => safe(brandField, $(i)));
['hdots', 'sdots', 'rdots', 'pdots'].forEach((i) => safe(dots, $(i)));

/* ---- 3D ---- */
const can = (() => {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch { return false; }
})();
const plain = () => {
  document.documentElement.classList.add('no3d');
  $('start').onclick = null;
};
// letters are traced from the font, so it has to be there first
const font = Promise.race([Promise.all([document.fonts.load('700 40px "Inter Variable"'), document.fonts.load('600 40px "Inter Variable"')]), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
await font;
try {
  const { hero } = await import('./hero.js');
  const { NAMES } = await import('./names.js');
  const H = hero(NAMES);
  if (!can) plain();
  else {
    const { story } = await import('./story.js');
    window.__story = story(H);
    const later = window.requestIdleCallback || ((f) => setTimeout(f, 400));
    later(async () => (await (await import('./pieces.js')).ready(), safe((await import('./planner.js')).planner)));
  }
} catch (e) {
  console.error(e);
  plain();
}
