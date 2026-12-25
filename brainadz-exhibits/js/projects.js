// Find real stalls by size, show and city.
import { PROJECTS } from './projects-data.js';
import { $, el } from './ui.js';
import { ask } from './enquiry.js';

const all = PROJECTS.map(([name, show, city, size, year, pic]) => ({ name, show, city, size, year, pic }));
const [LO, HI] = [6, 468];
// the ruler is stretched where most stalls are
const toX = (s) => Math.log(s / LO) / Math.log(HI / LO);
const toS = (x) => LO * Math.pow(HI / LO, x);
const near = (s) => (s < 60 ? Math.round(s) : s < 150 ? Math.round(s / 2) * 2 : Math.round(s / 5) * 5);
const closest = (list, s) => [...list].sort((a, b) => Math.abs(toX(a.size) - toX(s)) - Math.abs(toX(b.size) - toX(s)) || b.year - a.year);
const pics = all.filter((p) => p.pic);

export function card(p, list) {
  const b = el('button', { type: 'button', className: 'card', onclick: () => open(p, list()) },
    el('span', {}, el('img', { src: `img/p/${p.pic}.webp`, alt: `${p.name} stall`, width: 760, height: 428, loading: 'lazy' })),
    el('b', {}, p.name, el('i', { textContent: `${p.size} m²` })), el('small', { textContent: `${p.show}, ${p.city ? p.city + ' ' : ''}${p.year}` }));
  return b;
}
export const alike = (s, n) => closest(pics, s).slice(0, n);

/* ---- the large picture ---- */
let shown = [];
let at = 0;
function fill() {
  const p = shown[at];
  $('bimg').src = `img/p/${p.pic}.webp`;
  $('bimg').alt = `${p.name} stall`;
  $('bt').textContent = p.name;
  $('bm').textContent = `${p.show}, ${p.city ? p.city + ', ' : ''}${p.year}. ${p.size} m²`;
}
function open(p, list) {
  shown = list;
  at = Math.max(0, list.indexOf(p));
  fill();
  $('box').showModal();
}
export function projects() {
  const box = $('box');
  $('bclose').onclick = () => box.close();
  $('bprev').onclick = () => ((at = (at + shown.length - 1) % shown.length), fill());
  $('bnext').onclick = () => ((at = (at + 1) % shown.length), fill());
  box.addEventListener('keydown', (e) => (e.key === 'ArrowLeft' ? $('bprev').click() : e.key === 'ArrowRight' && $('bnext').click()));
  box.addEventListener('click', (e) => e.target === box && box.close());
  $('bask').onclick = () => {
    const p = shown[at];
    box.close();
    ask({ title: `A stall like ${p.name}`, text: `${p.show} ${p.year}, ${p.size} m²`, size: `${p.size} m²` });
  };

  const count = (k) => Object.entries(all.reduce((o, p) => (p[k] && (o[p[k]] = (o[p[k]] || 0) + 1), o), {}));
  $('fshow').append(...count('show').filter((a) => pics.some((p) => p.show === a[0])).sort((a, b) => a[0].localeCompare(b[0])).map(([v, n]) => el('option', { value: v, textContent: `${v} (${n})` })));
  $('fcity').append(...count('city').sort((a, b) => b[1] - a[1]).map(([v, n]) => el('option', { value: v, textContent: `${v} (${n})` })));

  // stack the dots
  const cv = $('c-dots');
  const input = $('size');
  let size = 36;
  let rows = 8;
  input.value = Math.round(toX(36) * 1000);
  const pass = (p) => (!$('fshow').value || p.show === $('fshow').value) && (!$('fcity').value || p.city === $('fcity').value);
  const PAD = 13; // half the slider's thumb
  function dots() {
    const [w, h] = [cv.clientWidth, cv.clientHeight];
    if (!w) return;
    const k = Math.min(2, devicePixelRatio || 1);
    cv.width = w * k;
    cv.height = h * k;
    const c = cv.getContext('2d');
    c.scale(k, k);
    const step = w < 600 ? 5 : 8;
    const stacks = {};
    const col = (p) => Math.round((PAD + toX(p.size) * (w - PAD * 2)) / step);
    all.forEach((p) => (stacks[col(p)] ??= []).push(p));
    const most = Math.max(...Object.values(stacks).map((a) => a.length));
    const dy = Math.min(step, (h - 6) / most);
    const me = PAD + toX(size) * (w - PAD * 2);
    c.fillStyle = '#19317514';
    c.fillRect(me - 1, 0, 2, h);
    for (const [x, list] of Object.entries(stacks)) {
      list.sort((a, b) => pass(b) - pass(a));
      list.forEach((p, i) => {
        const ok = pass(p);
        const close = ok && Math.abs(toX(p.size) - toX(size)) < 0.022;
        c.fillStyle = close ? '#c82026' : ok ? '#193175' : '#cfd5e2';
        c.beginPath();
        c.ellipse(x * step, h - 3 - i * dy, step * 0.36, Math.min(step, dy * 1.7) * 0.36, 0, 0, 7);
        c.fill();
      });
    }
    rows = h;
  }
  $('scale').append(...[6, 12, 18, 36, 60, 100, 200, 468].map((v) => {
    const s = el('span', { textContent: v + (v === 468 || v === 6 ? ' m²' : '') });
    s.style.left = `calc(${PAD}px + ${toX(v)} * (100% - ${PAD * 2}px))`;
    if (v === 468) s.style.transform = 'translateX(-78%)';
    if (v === 6) s.style.transform = 'translateX(-28%)';
    return s;
  }));

  let n = 8;
  let list = [];
  let timer;
  function grid() {
    list = closest(pics.filter(pass), size);
    $('grid').replaceChildren(...list.slice(0, n).map((p) => card(p, () => list)));
    $('more').hidden = n >= list.length;
  }
  function say() {
    const same = all.filter((p) => pass(p) && Math.abs(toX(p.size) - toX(size)) < 0.022).length;
    const sum = all.filter(pass).length;
    const stalls = (k) => `${k} ${k === 1 ? 'stall' : 'stalls'}`;
    const whole = sum === all.length;
    $('found').textContent = same ? `${near(size)} m²: ${stalls(same)} about this size, out of ${sum}` : whole ? `${near(size)} m²: none exactly this size, nearest first` : `${stalls(sum)} found, nearest to ${near(size)} m² first`;
    input.setAttribute('aria-valuetext', `${near(size)} square metres`);
  }
  const refresh = () => (say(), dots(), clearTimeout(timer), (timer = setTimeout(grid, 120)));
  input.addEventListener('input', () => ((size = toS(input.value / 1000)), (n = 8), refresh()));
  for (const i of ['fshow', 'fcity']) $(i).onchange = () => ((n = 8), refresh());
  $('more').onclick = () => ((n += 8), grid());
  new ResizeObserver(dots).observe(cv);
  say();
  grid();
}
