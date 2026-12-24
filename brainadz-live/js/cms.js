// The CMS demo: a small café with six screens, a studio form, a clock and an internet cable.
import { clamp } from './stage.js';
import { PhotoScene } from './photo.js';
import { SCENES, MASKS } from './scenes.js';
import { Feed, live, setLive, onLive, TEMPLATE_NAMES, templates, ARTS } from './content.js';
import { $, el, press, dots, arts, photo } from './ui.js';

const PARTS = [['all', 'All day', 0, 24], ['breakfast', 'Breakfast', 6, 11], ['lunch', 'Lunch', 11, 16], ['evening', 'Evening', 16, 24]];

export function cms() {
  /* ---- designs already on the screens ---- */
  const base = (o) => ({ tpl: 'offer', headline: 'Iced latte', offer: '₹180', art: 'latte', colour: '#c82026', image: null, ...o });
  const first = {
    all: base({ tpl: 'menu' }),
    breakfast: base({ headline: 'Masala dosa', offer: '₹140', art: 'dosa', colour: '#b0692a' }),
    lunch: base({ headline: 'Lunch thali', offer: '₹220', art: 'thali', colour: '#1f5f4a' }),
    evening: base({ headline: 'Paneer burger', offer: '₹160', art: 'burger', colour: '#2b2e35' }),
  };

  /* ---- seven screens in a rendered café ---- */
  const screens = [];
  const add = (id, name, slots = first) => {
    const s = { id, name, slots: { ...slots }, phase: 'play', prog: 1, plays: 40 + Math.floor(Math.random() * 50), on: true };
    s.feed = new Feed(405, 720, () => current(s));
    screens.push(s);
  };
  const film = base({ tpl: 'ribbon', colour: '#233e85' });
  add('menu', 'Menu board', { all: first.all });
  add('menub', 'Offer board');
  add('menuc', 'Brand board', { all: film });
  add('table', 'Counter display', { all: first.lunch, breakfast: first.breakfast, evening: first.evening });
  add('order', 'Ordering kiosk', { all: base({}) });
  add('floor', 'Floor standee', { all: base({ tpl: 'welcome' }) });
  add('aframe', 'A-frame standee', { all: base({ headline: 'Mango kulfi', offer: '₹90', art: 'kulfi', colour: '#1f5f4a' }) });

  let hour = 13;
  let online = true;
  let when = 'all';
  const part = () => PARTS.slice(1).find((p) => hour >= p[2] && hour < p[3])?.[0] || 'evening';
  function current(s) {
    return s.slots[part()] || s.slots.all;
  }

  /* ---- labels on the café, list underneath ---- */
  screens.forEach((s) => {
    s.tag = el('button', { type: 'button', textContent: s.name, onclick: () => pick(s) });
    $('clabels').append(s.tag);
    s.li = el('li', {}, el('b', { textContent: s.name }), (s.bar = el('i')), (s.say = el('small')));
    $('net').append(s.li);
  });
  function pick(s) {
    s.on = !s.on;
    count();
  }
  function count() {
    const n = screens.filter((s) => s.on).length;
    screens.forEach((s) => s.tag.setAttribute('aria-pressed', String(s.on)));
    $('publish').textContent = n ? `Publish to ${n} screen${n > 1 ? 's' : ''}` : 'Pick a screen first';
    $('publish').disabled = !n;
  }

  /* ---- studio ---- */
  const D = base({ tpl: 'offer', headline: 'Iced latte', offer: '₹180', art: 'latte', colour: live.colour });
  const thumbs = TEMPLATE_NAMES.map(([k, n]) => {
    const cv = el('canvas', { width: 108, height: 192 });
    const b = el('button', { type: 'button', onclick: () => ((D.tpl = k), (D.image = null), preview()) }, cv, n);
    b.dataset.k = k;
    $('thumbs').append(b);
    return [k, cv];
  });
  function preview() {
    for (const [k, cv] of thumbs) {
      const c = cv.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0);
      const d = { ...live, ...D };
      if (D.image && k === D.tpl0) templates.photo(c, 108, 192, 4, d);
      else templates[k](c, 108, 192, 4, d);
    }
    press($('thumbs'), (b) => b.dataset.k === (D.image ? D.tpl0 : D.tpl));
  }
  $('shead').addEventListener('input', (e) => ((D.headline = e.target.value || ' '), preview()));
  $('soffer').addEventListener('input', (e) => ((D.offer = e.target.value), preview()));
  const sd = dots($('scol'), () => D.colour, (k) => ((D.colour = k), preview()));
  arts($('arts'), () => D.art, (a) => {
    D.art = a;
    D.image = null;
    D.headline = ARTS.find((x) => x[0] === a)[1];
    if (D.tpl !== 'festival') D.tpl = 'offer';
    $('shead').value = D.headline;
    preview();
  });
  photo($('sfile'), (im) => {
    D.image = im;
    D.tpl0 = 'offer';
    D.tpl = 'photo';
    preview();
    $('pubsay').textContent = 'Your photo is in the first template. It stays on this device.';
  });
  PARTS.forEach(([k, n]) => {
    const b = el('button', { type: 'button', textContent: n, onclick: () => ((when = k), press($('when'), (x) => x.dataset.k === when)) });
    b.dataset.k = k;
    b.setAttribute('aria-pressed', String(k === when));
    $('when').append(b);
  });
  $('studio').addEventListener('submit', (e) => {
    e.preventDefault();
    const to = screens.filter((s) => s.on);
    const design = { ...D };
    to.forEach((s, i) => {
      s.next = { design, when };
      s.phase = 'wait';
      s.prog = 0;
      s.at = performance.now() + i * 160;
      s.speed = 0.55 + Math.random() * 0.5;
    });
    const now = when === 'all' || when === part();
    $('pubsay').textContent = !online ? 'Saved in the cloud. The screens will fetch it when the internet is back.' : now ? 'Sent. Watch the café.' : `Sent. It will play at ${PARTS.find((p) => p[0] === when)[1].toLowerCase()} time. Move the clock to see it.`;
  });
  onLive((l, p) => {
    if (p.colour) {
      D.colour = p.colour;
      sd();
    }
    if (p.brand !== undefined || p.colour) preview();
    if (p.soldOut) screens.forEach((s) => (s.dirty = 1));
  });

  /* ---- clock and cable ---- */
  const clock = $('clock');
  const setHour = (m) => {
    hour = m / 60;
    $('clockv').textContent = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
  };
  clock.addEventListener('input', () => setHour(+clock.value));
  $('cable').onclick = () => {
    online = !online;
    $('cable').setAttribute('aria-pressed', String(!online));
    $('cable').textContent = online ? 'Unplug the internet' : 'Plug it back in';
    $('pubsay').textContent = online ? 'Back online. Waiting updates are downloading.' : 'No internet, and nothing went black. Each screen plays from its own memory.';
  };

  /* ---- the room ---- */
  const room = new PhotoScene($('cafe'), {
    scene: SCENES.cafeday,
    images: ['img/rooms/cafeday.webp', 'img/rooms/cafeeve.webp'],
    feeds: Object.fromEntries(screens.map((s) => [s.id, s.feed])),
    masks: MASKS.cafeday,
    focus: (r) => (r < 1 ? [0.36, 0.5] : [0.545, 0.5]),
  });
  const [day, eve] = room.imgs;
  room.layer.addEventListener('click', (e) => {
    const s = screens.find((q) => q.id === e.target.dataset.id);
    if (s) pick(s);
  });
  function advance(dt, now) {
    for (const s of screens) {
      if (s.phase === 'wait' && online && now > s.at + 350) s.phase = 'down';
      if (s.phase === 'down') {
        if (!online) s.phase = 'wait';
        else if ((s.prog += dt * s.speed) >= 1) {
          s.prog = 1;
          s.phase = 'saved';
          s.at = now;
        }
      }
      if (s.phase === 'saved' && now > s.at + 550) {
        const { design, when: w } = s.next;
        s.slots = w === 'all' ? { all: design } : { ...s.slots, [w]: design };
        s.phase = 'play';
        s.feed.start = room.t + 1.9;
        room.dirty = screens.length;
        s.flash = 1;
      }
      if (s.phase === 'play' && Math.random() < dt * 0.25) s.plays++;
      const [k, txt] = {
        wait: ['#f5a623', online ? 'Waiting' : 'Waiting for internet'],
        down: ['#7fb2ff', `Downloading ${Math.round(s.prog * 100)}%`],
        saved: ['#7fb2ff', 'Saved'],
        play: online ? ['#4fd483', `Playing. ${s.plays} plays today`] : ['#f5a623', `Playing offline. ${s.plays} plays`],
      }[s.phase];
      if (s.last !== txt) {
        s.last = txt;
        s.say.textContent = txt;
        s.li.style.setProperty('--s', k);
        s.tag.style.setProperty('--s', k);
      }
      s.bar.style.setProperty('--p', s.phase === 'play' || s.phase === 'saved' ? 1 : s.prog);
    }
  }
  room.frame = (dt) => advance(dt, performance.now());
  room.onplace = () => {
    const used = [];
    const W = $('cafe').clientWidth;
    for (const q of screens) {
      const p = room.tip(q.id);
      const lw = q.tag.offsetWidth;
      const lh = q.tag.offsetHeight + 4;
      const x = clamp(p.x - lw / 2, 6, W - lw - 6);
      let y = Math.max(8, p.y - lh - 6);
      for (let n = 0; n < 6; n++) {
        const o = used.find((u) => Math.abs(u.y - y) < lh && x < u.x + u.w + 5 && x + lw + 5 > u.x);
        if (!o) break;
        y = o.y - lh;
      }
      used.push({ x, y, w: lw });
      q.tag.style.transform = `translate(${x}px,${y}px)`;
      q.tag.style.opacity = p.x > -20 && p.x < W + 20 ? 1 : 0;
    }
  };
  // daylight: the evening picture fades in over the day one
  const light = () => {
    const k = clamp((hour - 17) / 2.2) + clamp((7.4 - hour) / 1.2);
    eve.style.opacity = Math.min(1, k);
    room.dirty = screens.length * 2;
  };
  clock.addEventListener('input', light);
  setHour(780);
  count();
  preview();
  light();
  room.place();
  return { screens, room };
}
