// Software page: screens that change as you scroll, and three small working demos.
import { $, el } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, a = {}, ...kids) => {
  const e = document.createElementNS(NS, tag);
  for (const k in a) e.setAttribute(k, a[k]);
  e.append(...kids);
  return e;
};
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const inView = (box, on) => new IntersectionObserver((es) => on(es[es.length - 1].isIntersecting)).observe(box);

/* ---------- scroll: the step in the middle of the window shows its screen ---------- */
function scrolly(box) {
  const steps = [...box.querySelectorAll('.walkthru>li')];
  const stick = box.querySelector('.stick');
  const shots = steps.map((s) => {
    const d = s.querySelector('.dev').cloneNode(true);
    d.querySelector('img')?.removeAttribute('loading');
    stick.append(d);
    return d;
  });
  const play = () => {
    for (const v of box.querySelectorAll('video')) {
      const show = !still && v.offsetParent && (v.closest('.stick') ? v.parentElement.classList.contains('on') : true) && near;
      if (show) v.play().catch(() => {});
      else v.pause();
    }
  };
  let near = false;
  const show = (i) => {
    steps.forEach((s, j) => s.classList.toggle('on', i === j));
    shots.forEach((d, j) => d.classList.toggle('on', i === j));
    play();
  };
  show(0);
  const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && show(steps.indexOf(e.target))), { rootMargin: '-50% 0px -50% 0px' });
  steps.forEach((s) => io.observe(s));
  inView(box, (v) => ((near = v), play()));
}

/* ---------- Bluetooth beacons ---------- */
const SHOPS = [
  ['Cinema', 3, 2, 17, 8, 12, 12], ['Fashion', 21, 2, 12, 8, 27, 12], ['Books', 34, 2, 11, 8, 39, 12], ['Mobiles', 46, 2, 10, 8, 51, 12], ['Food court', 57, 2, 12, 8, 62, 12],
  ['Pharmacy', 3, 15, 13, 10, 10, 12], ['Shoes', 24, 15, 9, 10, 28, 28], ['Toys', 35, 15, 9, 10, 40, 28], ['Café', 52, 15, 17, 10, 58, 28],
  ['Salon', 3, 31, 13, 8, 10, 28], ['Bank', 17, 31, 13, 8, 24, 28], ['Grocery', 38, 31, 16, 8, 46, 28], ['Lift', 55, 31, 6, 8, 58, 28], ['Gym', 62, 31, 7, 8, 65, 28],
];
// one point for every metre of walkway
const PTS = [];
for (let x = 6; x <= 66; x++) PTS.push([x, 12], [x, 28]);
for (let y = 13; y < 28; y++) PTS.push([20, y], [48, y]);
for (let y = 29; y <= 39; y++) PTS.push([34, y]);
const LINKS = PTS.map(([x, y]) => PTS.flatMap(([a, b], j) => (Math.abs(a - x) + Math.abs(b - y) === 1 ? [j] : [])));
const BEACONS = [[8, 10.6], [20, 10.6], [34, 10.6], [48, 10.6], [64, 10.6], [21.4, 20], [46.6, 20], [8, 29.4], [22, 29.4], [35.4, 31], [48, 29.4], [64, 29.4], [32.6, 37]].map(([x, y], i) => ({ x, y, id: i + 1, on: true }));
const near = (x, y) => PTS.reduce((b, p, i) => ((p[0] - x) ** 2 + (p[1] - y) ** 2 < (PTS[b][0] - x) ** 2 + (PTS[b][1] - y) ** 2 ? i : b), 0);
const START = near(34, 39);
const path = (from, to) => {
  const prev = new Map([[from, -1]]);
  const q = [from];
  while (q.length) {
    const i = q.shift();
    if (i === to) break;
    for (const j of LINKS[i]) if (!prev.has(j)) prev.set(j, i), q.push(j);
  }
  const out = [];
  for (let i = to; i >= 0; i = prev.get(i)) out.unshift(i);
  return out;
};
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random());
// what a phone reads: weaker with distance (the chip hangs 2 m above the hand), with some noise
const level = (d) => -58 - 20 * Math.log10(Math.hypot(d, 2));

function beacons() {
  const map = $('ble');
  const me = { x: 34, y: 39 };
  let route = [];
  let along = 0;
  let goal = null;
  let drag = false;
  let belief = PTS.map((_, i) => (i === START ? 1 : 0));
  const guess = { x: 34, y: 39, sx: 34, sy: 39 };
  let heard = [];

  map.append(svg('rect', { x: 0.5, y: 0.5, width: 71, height: 41, rx: 1.2, class: 'floor' }));
  const shops = SHOPS.map(([n, x, y, w, h, dx, dy]) => {
    const t = svg('text', { x: x + w / 2, y: y + h / 2 + 0.6 }, n);
    const g = svg('g', { class: 'shop', tabindex: 0, role: 'button', 'aria-label': 'Walk to ' + n }, svg('rect', { x, y, width: w, height: h, rx: 0.7 }), t);
    const run = () => walk(n, near(dx, dy), g);
    g.addEventListener('click', run);
    g.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), run()));
    map.append(g);
    return g;
  });
  map.append(svg('text', { x: 34, y: 41.2, class: 'door' }, 'Entrance'));
  const line = svg('polyline', { class: 'route' });
  const rings = svg('g', { class: 'rings' });
  map.append(line, rings);
  const chips = BEACONS.map((b) => {
    const g = svg('g', { class: 'chip', tabindex: 0, role: 'button', transform: `translate(${b.x} ${b.y})` }, svg('circle', { r: 1.3, class: 'hit' }), svg('circle', { r: 0.85, class: 'body' }), svg('path', { d: 'M-.32 -.36 L.34 .3 L0 .58 L0 -.58 L.34 -.3 L-.32 .36' }));
    const flip = () => {
      b.on = !b.on;
      name();
      tick();
    };
    const name = () => {
      g.classList.toggle('off', !b.on);
      g.setAttribute('aria-label', `Chip ${b.id}, ${b.on ? 'on' : 'off'}`);
      const off = BEACONS.filter((q) => !q.on).length;
      $('bleoff').textContent = off || 'None';
    };
    b.name = name;
    g.addEventListener('click', flip);
    g.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), flip()));
    map.append(g);
    name();
    return g;
  });
  const dot = svg('g', { class: 'dot' }, svg('circle', { r: 2.6, class: 'halo' }), svg('circle', { r: 1.05 }));
  const man = svg('g', { class: 'man', tabindex: 0, role: 'button', 'aria-label': 'The person. Use the arrow keys to move' }, svg('circle', { r: 2.6, class: 'hit' }), svg('circle', { r: 1.75, class: 'ring' }));
  map.append(dot, man, ...chips);

  function walk(n, to, g) {
    route = path(near(me.x, me.y), to);
    along = 0;
    goal = n;
    shops.forEach((s) => s.classList.toggle('goal', s === g));
    line.setAttribute('points', route.map((i) => PTS[i].join(',')).join(' '));
    $('blesay').textContent = `Walking to ${n}, ${route.length - 1} m`;
    if (still) along = route.length - 1;
  }
  function stop(text) {
    route = [];
    goal = null;
    line.setAttribute('points', '');
    shops.forEach((s) => s.classList.remove('goal'));
    if (text) $('blesay').textContent = text;
  }
  // one reading: listen, then weigh every metre of walkway
  function tick() {
    heard = BEACONS.filter((b) => b.on).map((b) => ({ b, db: level(Math.hypot(b.x - me.x, b.y - me.y)) + gauss() * 2.2 })).filter((h) => h.db > -87).sort((a, b) => b.db - a.db);
    for (let r = 0; r < 3; r++) belief = belief.map((p, i) => p * 0.4 + LINKS[i].reduce((s, j) => s + (belief[j] * 0.6) / LINKS[j].length, 0));
    belief = belief.map((p, i) => heard.reduce((s, { b, db }) => s * (Math.exp(-((db - level(Math.hypot(b.x - PTS[i][0], b.y - PTS[i][1]))) ** 2) / 24) + 0.01), p + 1e-5));
    const sum = belief.reduce((s, p) => s + p, 0);
    belief = belief.map((p) => p / sum);
    const top = belief.indexOf(Math.max(...belief));
    let w = 0;
    let x = 0;
    let y = 0;
    PTS.forEach((p, i) => {
      if (Math.hypot(p[0] - PTS[top][0], p[1] - PTS[top][1]) > 4) return;
      w += belief[i];
      x += p[0] * belief[i];
      y += p[1] * belief[i];
    });
    if (heard.length) [guess.x, guess.y] = PTS[near(x / w, y / w)];
    list();
  }
  function list() {
    $('blelist').replaceChildren(...heard.slice(0, 5).map(({ b, db }) => {
      const bar = el('i');
      bar.style.width = clamp((db + 92) / 30, 0.04, 1) * 100 + '%';
      return el('li', {}, el('span', { textContent: 'Chip ' + b.id }), el('div', {}, bar), el('span', { textContent: Math.round(db) + ' dBm' }));
    }));
    if (!heard.length) $('blelist').append(el('li', { textContent: 'No chip in range' }));
    const off = Math.hypot(guess.x - me.x, guess.y - me.y);
    $('bleerr').textContent = heard.length ? (off < 1 ? 'Within 1 m' : `Within ${Math.ceil(off)} m`) : 'Not known';
    rings.replaceChildren(...heard.slice(0, 4).map(({ b, db }, i) => svg('line', { x1: b.x, y1: b.y, x2: me.x, y2: me.y, 'stroke-opacity': clamp((db + 92) / 30, 0.15, 1) - i * 0.08 })));
    chips.forEach((g, i) => g.classList.toggle('near', heard.slice(0, 4).some((h) => h.b === BEACONS[i])));
  }
  const frame = map.parentElement;
  function draw() {
    // on a phone the map is wider than the window: keep the person in sight
    if (route.length && frame.scrollWidth > frame.clientWidth) frame.scrollLeft = (me.x / 72) * frame.scrollWidth - frame.clientWidth / 2;
    man.setAttribute('transform', `translate(${me.x} ${me.y})`);
    dot.setAttribute('transform', `translate(${guess.sx} ${guess.sy})`);
  }
  const place = (e) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(map.getScreenCTM().inverse());
    [me.x, me.y] = PTS[near(p.x, p.y)];
  };
  man.addEventListener('pointerdown', (e) => {
    drag = true;
    man.setPointerCapture(e.pointerId);
    stop('Move the person anywhere on the walkways.');
  });
  man.addEventListener('pointermove', (e) => drag && place(e));
  for (const n of ['pointerup', 'pointercancel']) man.addEventListener(n, () => (drag = false));
  man.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    stop('Move the person anywhere on the walkways.');
    const j = LINKS[near(me.x, me.y)].find((i) => PTS[i][0] === me.x + d[0] && PTS[i][1] === me.y + d[1]);
    if (j !== undefined) [me.x, me.y] = PTS[j];
  });
  $('blereset').onclick = () => {
    BEACONS.forEach((b) => ((b.on = true), b.name()));
    stop('Choose a shop, or drag the person.');
    [me.x, me.y] = PTS[START];
    belief = belief.map((_, i) => (i === START ? 1 : 0));
    tick();
  };
  let raf = 0;
  let live = false;
  let last = 0;
  let clock = 0;
  const loop = (now) => {
    raf = live ? requestAnimationFrame(loop) : 0;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (route.length) {
      along = Math.min(route.length - 1, along + dt * 3.4);
      const i = Math.floor(along);
      const a = PTS[route[i]];
      const b = PTS[route[Math.min(i + 1, route.length - 1)]];
      me.x = a[0] + (b[0] - a[0]) * (along - i);
      me.y = a[1] + (b[1] - a[1]) * (along - i);
      if (along >= route.length - 1) {
        const n = goal;
        route = [];
        $('blesay').textContent = `Arrived at ${n}. Choose another shop, or switch a chip off and try again.`;
      }
    }
    if ((clock += dt) > 0.3) {
      clock = 0;
      tick();
    }
    const k = 1 - Math.exp(-dt * 7);
    guess.sx += (guess.x - guess.sx) * k;
    guess.sy += (guess.y - guess.sy) * k;
    draw();
  };
  let shown = false;
  inView(map, (v) => {
    live = v;
    if (v && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(loop);
    }
    if (v && !shown) {
      shown = true;
      setTimeout(() => !route.length && !drag && !goal && me.y === 39 && walk('Books', near(39, 12), shops[2]), 900);
    }
  });
  tick();
  draw();
  frame.scrollLeft = (frame.scrollWidth - frame.clientWidth) / 2;
}

/* ---------- kitchen ---------- */
const STAGE = [
  ['New', 'Accept order', 'We have your order.'],
  ['Accepted', 'Start cooking', 'The kitchen has accepted it.'],
  ['Preparing', 'Mark ready', 'Your food is being cooked.'],
  ['Ready', 'Hand over', 'Ready. Please come to the counter.'],
  ['Collected', 'Next order', 'Enjoy your meal.'],
];
function kitchen() {
  const stock = [['Pizza dough', 18, 1], ['Mozzarella', 26, 3], ['Pasta', 14, 2], ['Lemons', 22, 4]];
  let at = 0;
  $('kline').append(...STAGE.map(([n]) => el('li', { textContent: n })));
  const draw = () => {
    $('kgo').textContent = STAGE[at][1];
    $('kguest').textContent = STAGE[at][2];
    $('ktick').dataset.at = at;
    [...$('kline').children].forEach((li, i) => li.classList.toggle('on', i <= at));
    const list = (h, a) => el('div', {}, el('span', { textContent: h }), ...a.map((n) => el('b', { textContent: n, className: n === 42 ? 'us' : '' })));
    $('kpick').replaceChildren(list('Preparing', at < 3 ? [40, 42] : [43]), list('Ready', at === 3 ? [39, 42] : [39]));
    $('kstock').replaceChildren(...stock.map(([n, have, use]) => {
      const left = at > 0 ? have - use : have;
      const i = el('i');
      i.style.width = (left / 30) * 100 + '%';
      return el('div', {}, el('span', { textContent: n }), el('div', {}, i), el('span', { textContent: at > 0 ? `${left} (−${use})` : String(left) }));
    }));
  };
  $('kgo').onclick = () => ((at = (at + 1) % STAGE.length), draw());
  draw();
}

/* ---------- office check-in ---------- */
function office() {
  const map = $('geo');
  const at = { x: 78, y: 40 };
  const O = { x: 40, y: 25, r: 17 };
  let inside = false;
  let drag = false;
  const blocks = [[2, 2, 14, 12], [2, 38, 20, 12], [62, 2, 16, 14], [82, 2, 16, 20], [62, 22, 14, 8], [84, 28, 14, 22], [26, 2, 10, 3], [44, 47, 14, 4]];
  map.append(svg('rect', { width: 100, height: 52, class: 'land' }), ...blocks.map(([x, y, width, height]) => svg('rect', { x, y, width, height, rx: 0.8, class: 'blk' })),
    svg('circle', { cx: O.x, cy: O.y, r: O.r, class: 'zone' }), svg('rect', { x: O.x - 8, y: O.y - 6, width: 16, height: 12, rx: 0.8, class: 'office' }), svg('text', { x: O.x, y: O.y + 4.4 }, 'Office'));
  const line = svg('line', { class: 'dist' });
  const man = svg('g', { class: 'man', tabindex: 0, role: 'button', 'aria-label': 'Employee. Use the arrow keys to move' }, svg('circle', { r: 4.5, class: 'hit' }), svg('circle', { r: 2.1, class: 'body' }), svg('circle', { r: 0.8, class: 'core' }));
  map.append(line, man);
  const draw = () => {
    const d = Math.hypot(at.x - O.x, at.y - O.y);
    inside = d <= O.r;
    man.setAttribute('transform', `translate(${at.x} ${at.y})`);
    for (const [k, v] of Object.entries({ x1: O.x, y1: O.y, x2: at.x, y2: at.y })) line.setAttribute(k, v);
    map.classList.toggle('in', inside);
    $('gdist').textContent = `${Math.round(d * 6)} m from the office`;
    $('gstate').textContent = inside ? 'You can check in' : 'Too far to check in';
    $('gbtn').disabled = !inside;
  };
  const move = (x, y) => {
    at.x = clamp(x, 3, 97);
    at.y = clamp(y, 3, 49);
    $('glog').textContent = '';
    draw();
  };
  man.addEventListener('pointerdown', (e) => ((drag = true), man.setPointerCapture(e.pointerId)));
  man.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(map.getScreenCTM().inverse());
    move(p.x, p.y);
  });
  for (const n of ['pointerup', 'pointercancel']) man.addEventListener(n, () => (drag = false));
  man.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] }[e.key];
    if (d) e.preventDefault(), move(at.x + d[0], at.y + d[1]);
  });
  $('gbtn').onclick = () => ($('glog').textContent = `Fingerprint confirmed. Checked in at ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}.`);
  draw();
}

// the titration from Bright Board: one real screen for each millilitre
function lab() {
  const pics = [];
  const load = () => {
    for (let i = pics.length; i < 31; i++) (pics[i] = new Image()).src = `img/board/titration-${i}.webp`;
  };
  const draw = () => {
    const ml = +$('labml').value;
    load();
    $('labpic').src = pics[ml].src;
    $('labn').textContent = ml + ' mL';
    $('labadd').disabled = $('labfive').disabled = ml >= 30;
    $('labsay').textContent = !ml ? 'The flask holds acid. Start adding.' : ml < 20 ? 'Still clear. Keep going.' : ml < 25 ? 'Nearly there. Go slowly.' : ml === 25 ? 'Neutral, pH 7. You stopped at the right place.' : 'Pink. The acid is used up. Fill again and try to stop at pH 7.';
  };
  const add = (n) => () => {
    $('labml').value = +$('labml').value + n;
    draw();
  };
  $('labml').oninput = draw;
  $('labadd').onclick = add(1);
  $('labfive').onclick = add(5);
  $('labagain').onclick = add(-30);
  inView($('labpic'), (v) => v && load());
}
export function software() {
  document.querySelectorAll('.scrolly').forEach(scrolly);
  beacons();
  kitchen();
  lab();
  office();
}
