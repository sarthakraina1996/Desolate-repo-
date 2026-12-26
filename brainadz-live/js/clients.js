// Our clients: a wall of logos that rearranges like a video wall. Pick a kind of business or tap a logo.
import { ACTION, CLIENTS, INDUSTRIES, KINDS, byId } from './data.js';
import { calm } from './stage.js';
import { $, el, enquire, go } from './ui.js';

const GROUP = { food: 'Restaurants and hotels', hotels: 'Restaurants and hotels', health: 'Healthcare', schools: 'Education', brands: 'Corporate offices' };
const WHO = { food: 'restaurants', hotels: 'hotels', health: 'hospitals', schools: 'schools', 'Corporate offices': 'offices', Retail: 'shops', 'Banking and finance': 'banks and finance' };
const YOURS = { food: 'Your restaurant here', hotels: 'Your hotel here', health: 'Your hospital here', schools: 'Your school here' };
const GAP = 8;

/* see(photo) opens a photo large, room(i) shows an industry with its screens, choose(id) opens a product in 3D */
export function clients({ see, room, choose }) {
  const wall = $('clients');
  const list = wall.querySelector('ul');
  const panel = $('cpanel');
  const all = CLIENTS.map(([file, name, kind, line, photo, ind, colour], i) => {
    const industry = INDUSTRIES.findIndex((d) => d.n === (ind || GROUP[kind]));
    const btn = el('button', { type: 'button', ariaLabel: name + (photo ? ', with a photo' : ''), onclick: () => (stop(), pick(i, true)) }, el('img', { src: `img/clients/${file}.webp`, alt: '', loading: 'lazy' }));
    if (photo) btn.append(el('i'));
    if (colour) btn.style.background = colour;
    const li = el('li', {}, btn);
    list.append(li);
    return { i, file, name, kind, line, photo, colour, industry, who: WHO[ind || kind] || WHO[GROUP[kind]], li, btn };
  });
  const you = { li: el('li', { className: 'you' }, el('button', { type: 'button', onclick: () => go('quote') }, el('b', { textContent: 'Your brand here' }), el('span', { textContent: 'Send an enquiry' }))) };
  list.append(you.li);
  const tour = all.filter((c) => c.photo);

  let kind = '';
  let at = tour[0].i;
  let narrow = false; // the details open between the rows, under the logo
  let timer = 0;

  /* every logo has a place; a new choice only changes the places, and the logos move there */
  const shown = () => all.filter((c) => !kind || c.kind === kind);
  function columns(n, W, H) {
    if (narrow) return W > 560 ? (n > 14 ? 6 : n > 6 ? 4 : 3) : n > 14 ? 4 : n > 6 ? 3 : 2;
    let best = 1;
    let least = 1e9;
    for (let c = 2; c < 9; c++) {
      const rows = Math.ceil((n + 1) / c);
      const off = Math.abs(Math.log(W / c / (H / rows) / 1.3)) + Math.max(0, c * rows - n - 2) * 0.12;
      if (off < least) (least = off), (best = c);
    }
    return best;
  }
  function place() {
    narrow = getComputedStyle(wall).getPropertyValue('--narrow').trim() === '1';
    const W = list.clientWidth;
    if (!W) return;
    const here = shown();
    const n = here.length;
    const H = narrow ? 0 : wall.clientHeight;
    const cols = columns(n, W, H);
    const rows = Math.ceil((n + 1) / cols);
    const w = (W - GAP * (cols - 1)) / cols;
    const h = narrow ? Math.max(62, w * (cols > 3 ? 0.76 : 0.64)) : (H - GAP * (rows - 1)) / rows;
    const seat = here.findIndex((c) => c.i === at);
    panel.hidden = seat < 0;
    const open = narrow && seat >= 0 ? Math.floor(seat / cols) : 1e9;
    const space = narrow && seat >= 0 ? panel.offsetHeight + GAP : 0;
    const put = (li, k, span = 1) => {
      const r = Math.floor(k / cols);
      li.style.cssText = `--x:${((k % cols) * (w + GAP)).toFixed(1)}px;--y:${(r * (h + GAP) + (r > open ? space : 0)).toFixed(1)}px;width:${(w * span + GAP * (span - 1)).toFixed(1)}px;height:${h.toFixed(1)}px;--d:${((k % cols) + r) * 45}ms`;
    };
    all.forEach((c) => c.li.classList.toggle('out', !here.includes(c)));
    here.forEach((c, k) => put(c.li, k));
    const span = cols - (n % cols);
    put(you.li, n, span);
    you.li.classList.toggle('wide', w * span > 290);
    you.li.querySelector('b').textContent = YOURS[kind] || 'Your brand here';
    list.style.height = narrow ? rows * (h + GAP) - GAP + space + 'px' : '';
    panel.style.top = narrow ? (open + 1) * (h + GAP) + 'px' : '';
    panel.style.setProperty('--tip', ((seat % cols) + 0.5) * (w + GAP) + 'px');
  }

  function details(c) {
    const d = INDUSTRIES[c.industry];
    const shot = c.photo && ACTION.find((a) => a[0] === c.photo);
    const name = [el('h3', { textContent: c.name })];
    if (c.line) name.push(el('p', { className: 'cline', textContent: c.line }));
    if (shot) {
      const p = byId(shot[3]);
      const big = el('button', { type: 'button', className: 'cshot', ariaLabel: `Open the photo: ${shot[1]}`, onclick: () => (stop(), see(c.photo)) }, el('img', { src: `img/action/${c.photo}.webp`, alt: shot[1] }));
      return [big, el('div', { className: 'ctext' }, ...name, el('p', { textContent: shot[5] }), el('p', { className: 'cwhat' }, 'In the photo: ', el('a', { className: 'link', href: '#displays', textContent: p.name, onclick: () => choose(p.id) })), el('button', { type: 'button', className: 'btn', textContent: 'Ask for one like this', onclick: () => enquire(p.full) }))];
    }
    const logo = el('div', { className: 'clogo' }, el('img', { src: `img/clients/${c.file}.webp`, alt: '' }));
    if (c.colour) logo.style.background = c.colour;
    // hotels start in the lobby, restaurants at the counter
    const uses = c.kind === 'hotels' ? [...d.uses].reverse() : d.uses;
    return [logo, el('div', { className: 'ctext' }, ...name, el('p', { className: 'cfor', textContent: `For ${c.who} we usually start with` }),
      el('ul', {}, ...uses.map(([id, where]) => el('li', {}, el('a', { href: '#displays', onclick: () => choose(id) }, el('img', { src: `img/products/${id}.webp`, alt: '', width: 48, height: 48 }), el('span', {}, el('b', { textContent: byId(id).name }), where))))),
      el('div', { className: 'acts' }, el('button', { type: 'button', className: 'btn', textContent: 'Enquire now', onclick: () => enquire(`Screens for ${c.who}`) }), el('a', { className: 'link', href: '#industries', textContent: 'See them in a room', onclick: () => room(c.industry) })))];
  }
  function pick(i, tapped) {
    const before = tapped && narrow ? all[i].btn.getBoundingClientRect().top : null;
    at = tapped && narrow && i === at ? -1 : i;
    all.forEach((c) => c.btn.setAttribute('aria-pressed', String(c.i === at)));
    if (at >= 0) panel.replaceChildren(...details(all[at]));
    panel.classList.remove('in');
    void panel.offsetWidth;
    panel.classList.add('in');
    if (before === null) return place();
    // on a phone the rows part at once and the tapped logo stays under the finger
    list.classList.add('still');
    place();
    scrollBy({ top: all[i].btn.getBoundingClientRect().top - before, behavior: 'instant' });
    void list.offsetWidth;
    list.classList.remove('still');
  }

  const kinds = $('ckind');
  const choice = (k, label) => {
    const n = all.filter((c) => !k || c.kind === k).length;
    kinds.append(el('button', { type: 'button', ariaPressed: String(!k), onclick: (e) => {
      stop();
      kind = k;
      [...kinds.children].forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      const here = shown();
      pick((here.find((c) => c.photo) || here[0]).i);
    } }, label, el('span', { textContent: n })));
  };
  choice('', 'All');
  Object.entries(KINDS).forEach(([k, label]) => choice(k, label));

  /* until someone touches it, the wall goes once through the clients we have photos of */
  const stop = () => {
    clearInterval(timer);
    timer = -1;
    panel.setAttribute('aria-live', 'polite');
  };
  const step = () => {
    if (wall.matches(':hover,:focus-within')) return;
    const k = tour.findIndex((c) => c.i === at) + 1;
    pick(tour[k % tour.length].i);
    if (k === tour.length) stop();
  };
  if (!calm) {
    list.classList.add('wait');
    new IntersectionObserver((es, o) => es.some((e) => e.isIntersecting) && (o.disconnect(), list.classList.replace('wait', 'first'), setTimeout(() => list.classList.remove('first'), 1200)), { threshold: 0.15 }).observe(wall);
    new IntersectionObserver((es) => {
      if (timer === -1) return;
      clearInterval(timer);
      timer = es[es.length - 1].isIntersecting && !narrow ? setInterval(step, 3800) : 0;
    }, { threshold: 0.6 }).observe(wall);
  }
  pick(at);
  let width = 0;
  new ResizeObserver(() => {
    if (Math.abs(list.clientWidth - width) < 1) return;
    width = list.clientWidth;
    list.classList.add('still');
    place();
    void list.offsetWidth;
    list.classList.remove('still');
  }).observe(list);
  document.fonts?.ready.then(place);
}
