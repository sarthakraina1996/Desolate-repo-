// Shared controls: colour dots, picture picker, photo upload, brand fields, the B remote, the quote list.
import { live, setLive, onLive, ARTS, drawArt, RED, NAVY } from './content.js';
import { byId, PRODUCTS } from './data.js';

export const $ = (id) => document.getElementById(id);
export const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
export const press = (box, fn) => {
  for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', String(!!fn(b)));
};
export const COLOURS = [[RED, 'Red'], [NAVY, 'Navy'], ['#1f5f4a', 'Green'], ['#b0692a', 'Copper'], ['#2b2e35', 'Graphite'], ['#57304f', 'Plum']];

export function dots(box, get, set) {
  COLOURS.forEach(([k, n]) => {
    const b = el('button', { type: 'button', ariaLabel: n });
    b.style.setProperty('--k', k);
    b.dataset.k = k;
    b.onclick = () => (set(k), sync());
    box.append(b);
  });
  const sync = () => press(box, (b) => b.dataset.k === get());
  sync();
  return sync;
}
export function arts(box, get, set) {
  ARTS.forEach(([a, n]) => {
    const cv = el('canvas', { width: 96, height: 96 });
    drawArt(cv.getContext('2d'), a, 48, 48, 84, 0);
    const b = el('button', { type: 'button', ariaLabel: n }, cv);
    b.dataset.a = a;
    b.onclick = () => (set(a), sync());
    box.append(b);
  });
  const sync = () => press(box, (b) => b.dataset.a === get());
  sync();
  return sync;
}
export function photo(input, done) {
  input.addEventListener('change', () => {
    const f = input.files[0];
    if (!f) return;
    const im = new Image();
    im.onload = () => {
      // shrink big phone photos before they become textures
      const k = Math.min(1, 1280 / Math.max(im.width, im.height));
      const c = el('canvas', { width: Math.round(im.width * k), height: Math.round(im.height * k) });
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(im.src);
      done(c);
    };
    im.onerror = () => URL.revokeObjectURL(im.src);
    im.src = URL.createObjectURL(f);
    input.value = '';
  });
}

/* ---------- the B remote ---------- */
export function remote() {
  const brands = [$('hbrand'), $('rbrand')];
  const setBrand = (v) => setLive({ brand: v.trim() || 'Orlena' });
  brands.forEach((i) => i.addEventListener('input', () => {
    brands.forEach((o) => o !== i && (o.value = i.value));
    setBrand(i.value);
    try { sessionStorage.setItem('bl-brand', i.value); } catch {}
  }));
  try {
    const v = sessionStorage.getItem('bl-brand');
    if (v) {
      brands.forEach((i) => (i.value = v));
      setBrand(v);
    }
  } catch {}
  $('heroform').addEventListener('submit', (e) => (e.preventDefault(), $('hbrand').blur()));
  const s1 = dots($('hcol'), () => live.colour, (colour) => setLive({ colour }));
  const s2 = dots($('rcol'), () => live.colour, (colour) => setLive({ colour }));
  const s3 = arts($('rart'), () => live.art, (art) => setLive({ art, image: null, tpl: 'offer', headline: ARTS.find((a) => a[0] === art)[1] }));
  onLive(() => (s1(), s2(), s3()));
  photo($('rfile'), (image) => setLive({ image, tpl: 'photo' }));
  const b = $('b');
  const box = $('remote');
  const show = (on) => {
    box.hidden = !on;
    b.setAttribute('aria-expanded', String(on));
    b.setAttribute('aria-label', on ? 'Close the screen remote' : 'Open the screen remote');
  };
  b.onclick = () => show(box.hidden);
  addEventListener('keydown', (e) => e.key === 'Escape' && !box.hidden && (show(false), b.focus()));
  document.addEventListener('pointerdown', (e) => !box.hidden && !box.contains(e.target) && !b.contains(e.target) && show(false));
  // out of the way while the visitor fills in the enquiry
  new IntersectionObserver((es) => b.classList.toggle('away', es[es.length - 1].isIntersecting), { rootMargin: '-45% 0px 0px' }).observe($('quote'));
  box.querySelector('nav').addEventListener('click', () => show(false));
}

/* ---------- quote list ---------- */
const items = [];
export function addQuote(name) {
  const it = items.find((i) => i.name === name);
  if (it) it.qty++;
  else items.push({ name, qty: 1 });
  drawQuote();
}
// puts a product on the list and opens the enquiry form
export function enquire(name) {
  if (!items.some((i) => i.name === name)) addQuote(name);
  go('quote');
}
function drawQuote() {
  const box = $('qlist');
  box.replaceChildren();
  items.forEach((it, i) => {
    const n = el('span', { textContent: it.qty });
    const less = el('button', { type: 'button', textContent: '–', ariaLabel: 'One less ' + it.name, onclick: () => (--it.qty < 1 && items.splice(i, 1), drawQuote()) });
    const more = el('button', { type: 'button', textContent: '+', ariaLabel: 'One more ' + it.name, onclick: () => (it.qty++, drawQuote()) });
    box.append(el('li', {}, el('b', { textContent: it.name }), less, n, more));
  });
  press($('qpick'), (b) => items.some((i) => i.name === b.dataset.full));
  const total = items.reduce((s, i) => s + i.qty, 0);
  $('qcount').textContent = total;
  $('qcount').hidden = !total;
  links();
}
function message() {
  const v = (id) => $(id).value.trim();
  return [
    'Hello BrainADZ Live, I would like a quote.',
    ...items.map((i) => `${i.qty} x ${i.name}`),
    v('qname') && 'Name: ' + v('qname'),
    v('qcomp') && 'Company: ' + v('qcomp'),
    v('qphone') && 'Phone: ' + v('qphone'),
    v('qemail') && 'Email: ' + v('qemail'),
    v('qcity') && 'City: ' + v('qcity'),
    v('qnote') && 'Requirement: ' + v('qnote'),
  ].filter(Boolean).join('\n');
}
function links() {
  const m = encodeURIComponent(message());
  $('qwa').href = 'https://wa.me/919211293332?text=' + m;
  $('qmail').href = `mailto:corpsales@brainadzlive.com?subject=${encodeURIComponent('Enquiry from the website')}&body=${m}`;
}
export function quote() {
  $('qpick').append(...PRODUCTS.map((p) => {
    const b = el('button', { type: 'button', onclick: () => {
      const i = items.findIndex((x) => x.name === p.full);
      if (i < 0) addQuote(p.full);
      else items.splice(i, 1), drawQuote();
    } }, el('img', { src: `img/products/${p.id}.webp`, alt: '', width: 72, height: 72, loading: 'lazy' }), el('span', { textContent: p.name }));
    b.dataset.full = p.full;
    return b;
  }));
  $('qwa').addEventListener('click', () => ($('qsay').textContent = 'WhatsApp opens with your message ready. Press send there.'));
  $('qmail').addEventListener('click', () => ($('qsay').textContent = 'Your email app opens with the message ready. Press send there.'));
  ['qname', 'qcomp', 'qphone', 'qemail', 'qcity', 'qnote'].forEach((i) => $(i).addEventListener('input', links));
  $('qform').addEventListener('submit', (e) => e.preventDefault());
  $('qcopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(message());
      $('qsay').textContent = 'Copied. Paste it into any message to us.';
    } catch {
      $('qsay').textContent = 'Copying is blocked here. Call +91 92112 93332 instead.';
    }
  };
  drawQuote();
}
export const productLine = (id, size, touch) => {
  const p = byId(id);
  return `${p.name} ${size}″${p.touch.length > 1 ? (touch ? ', touch' : ', non-touch') : ''}`;
};
export const go = (id) => document.getElementById(id).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
