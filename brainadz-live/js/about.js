// About us: one café order followed through our six stages, the numbers, and the offices with their local time.
import { PhotoScene } from './photo.js';
import { SCENES } from './scenes.js';
import { Feed, font } from './content.js';
import { calm, clamp, damp } from './stage.js';
import { $, el } from './ui.js';

const STAGES = [
  ['Understand the need', 'We look at your business, the people who will use it, the systems you already have and the result you want.'],
  ['Agree the plan', 'What you need, what comes first and who does what are settled before anything is built.'],
  ['Design it', 'We map the screens and the steps people take, so it is clear for visitors and simple for the team that runs it.'],
  ['Build and connect', 'Displays, software and the systems you already use are put together, with regular reviews on the way.'],
  ['Test real situations', 'We try what will happen on a busy day before you go live, down to a lost internet connection.'],
  ['Go live and improve', 'We install, train your staff and hand over. Then we stay for fixes, updates and new requests.'],
];
const PLAY = {
  menu: { tpl: 'menu' },
  menub: { tpl: 'offer', headline: 'Lunch thali', offer: '₹220', art: 'thali', colour: '#1f5f4a', image: null },
  menuc: { tpl: 'ribbon', colour: '#233e85' },
  floor: { tpl: 'welcome', colour: '#8a2a2e' },
  aframe: { tpl: 'offer', headline: 'Mango kulfi', offer: '₹90', art: 'kulfi', colour: '#1f5f4a', image: null },
  order: { tpl: 'offer', headline: 'Iced latte', offer: '₹180', art: 'latte', colour: '#c82026', image: null },
  table: { tpl: 'offer', headline: 'Masala dosa', offer: '₹140', art: 'dosa', colour: '#b0692a', image: null },
};
const NAMES = { menu: '3 wall displays, 43″', floor: 'Floor standee, 55″', aframe: 'A-frame, 43″', order: 'Ordering kiosk', table: 'Counter display' };

function journey() {
  const box = $('howbox');
  const list = $('stages');
  const sec = $('project');
  const pin = sec.querySelector('.hpin');
  const now = $('hnow');
  const S = SCENES.cafeday;
  let at = 0;
  let since = 0;
  let scene = null;
  let used = false;
  // the section holds still while the page scrolls through the stages; very low windows keep the plain version
  let held = false;
  let part = 0; // how far the scroll is through the current stage, 0 to 1

  /* what each screen shows at each stage */
  const screen = (id, i) => {
    const live = new Feed(405, 720, PLAY[id]);
    const canvas = document.createElement('canvas');
    canvas.width = 405;
    canvas.height = 720;
    const c = canvas.getContext('2d');
    return {
      canvas,
      draw(t) {
        const s = held ? part * 4 : t - since;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.fillStyle = '#0b0d13';
        c.fillRect(0, 0, 405, 720);
        if (at === 5) {
          live.draw(t);
          c.globalAlpha = calm && !held ? 1 : Math.min(1, Math.max(0, (s - 0.25 - i * 0.16) * 3));
          c.drawImage(live.canvas, 0, 0);
          c.globalAlpha = 1;
          return;
        }
        if (at === 3) {
          const k = calm && !held ? 1 : Math.min(1, Math.max(0, (s - 0.6 - i * 0.22) / 1.2));
          c.fillStyle = '#fff';
          c.textAlign = 'center';
          font(c, 50, 550);
          c.fillText(k < 1 ? 'Connecting' : 'Connected', 202, 350);
          c.fillStyle = '#ffffff33';
          c.fillRect(82, 396, 240, 12);
          c.fillStyle = k < 1 ? '#7ea2ff' : '#3ccb8b';
          c.fillRect(82, 396, 240 * k, 12);
        }
        if (at === 4) {
          // a test card: grid, circle and grey steps
          c.strokeStyle = '#ffffff40';
          c.lineWidth = 2;
          for (let x = 22; x < 405; x += 45) (c.beginPath(), c.moveTo(x, 0), c.lineTo(x, 720), c.stroke());
          for (let y = 0; y <= 720; y += 45) (c.beginPath(), c.moveTo(0, y), c.lineTo(405, y), c.stroke());
          ['#d9d9d9', '#d6c400', '#1ac3c6', '#22b03a', '#c22bb8', '#cc2a22', '#2433c8'].forEach((q, j) => ((c.fillStyle = q), c.fillRect(j * 57.9, 470, 58, 110)));
          c.strokeStyle = '#fff';
          c.lineWidth = 5;
          c.beginPath();
          c.arc(202, 260, 170, 0, 7);
          c.stroke();
          const ok = (calm && !held) || s > 0.8 + i * 0.25;
          c.lineWidth = 26;
          c.lineCap = c.lineJoin = 'round';
          c.strokeStyle = ok ? '#3ccb8b' : '#ffffff30';
          c.beginPath();
          c.moveTo(132, 262);
          c.lineTo(184, 312);
          c.lineTo(276, 208);
          c.stroke();
        }
      },
    };
  };

  /* drawings and notes over the picture; positions are fractions of the picture */
  const quad = (id, by = 0) => S.q[id].map(([x, y], i) => `${((x + (i === 0 || i === 3 ? -by : by)) * 1600).toFixed(1)},${((y + (i < 2 ? -by : by) * 1.6) * 1000).toFixed(1)}`).join(' ');
  const note = (x, y, small, big, cls = '') => {
    const n = el('p', { className: 'mk ' + cls }, small && el('small', { textContent: small }), el('b', { textContent: big }));
    n.style.cssText = `left:${x * 100}%;top:${y * 100}%`;
    return n;
  };
  const svg = (inner) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 1600 1000');
    s.setAttribute('preserveAspectRatio', 'none');
    s.innerHTML = inner;
    return s;
  };
  const top = (id) => [(S.q[id][0][0] + S.q[id][1][0]) / 2, Math.min(S.q[id][0][1], S.q[id][1][1])];
  const low = (id) => Math.max(S.q[id][2][1], S.q[id][3][1]);
  const L = (x1, y1, x2, y2) => `<path d="M${x1 * 1600} ${y1 * 1000}L${x2 * 1600} ${y2 * 1000}"/>`;
  const tick = (x, y, up) => (up ? L(x - 0.006, y, x + 0.006, y) : L(x, y - 0.01, x, y + 0.01));
  const ids = Object.keys(PLAY);
  const shapes = ids.map((id) => `<polygon points="${quad(id, 0.0035)}"/>`).join('');
  const labels = (cls) => Object.entries(NAMES).map(([id, n]) => {
    const [x, y] = top(id === 'menu' ? 'menub' : id);
    return note(id === 'order' ? x - 0.02 : x, y - 0.02, '', n, 'over ' + (id === 'menu' ? '' : 'more ') + cls);
  });
  const hub = [0.545, 0.12];
  const wall = low('menu');
  const marks = [
    () => [
      note(0.545, 0.36, 'Who looks up here?', 'Guests in the queue, 2 to 4 m away'),
      note(0.155, 0.47, 'What brings people in?', 'Today’s offer, seen from the door', 'more'),
      note(0.865, 0.47, 'When is the queue longest?', '1 to 2 pm', 'more'),
      note(0.545, 0.62, 'Who changes the prices?', 'The café manager, from a phone'),
    ],
    () => [svg(`<g class="plan">${shapes}</g>`), ...labels('')],
    () => [
      svg(`<g class="draft">${shapes}${L(0.4553, 0.482, 0.545, 0.482)}${tick(0.4553, 0.482)}${tick(0.545, 0.482)}${L(0.4, wall, 0.4, 0.664)}${tick(0.4, wall, 1)}${tick(0.4, 0.664, 1)}${L(0.69, top('menuc')[1], 0.69, wall)}${tick(0.69, top('menuc')[1], 1)}${tick(0.69, wall, 1)}</g>`),
      note(0.5, 0.507, '', '1.02 m', 'dim'),
      note(0.368, 0.585, '', '1.5 m', 'dim'),
      note(0.728, 0.365, '', '95 cm', 'dim'),
      note(top('floor')[0], low('floor') - 0.1, '', 'Faces the door', 'more'),
      note(top('order')[0] - 0.025, low('order') - 0.07, '', 'Clear of the queue', 'more'),
    ],
    () => [
      svg(`<g class="wire">${ids.map((id) => {
        const [x, y] = top(id);
        const bend = y - 0.1 > hub[1] ? 0.21 : y;
        return `<path d="M${hub[0] * 1600} ${(hub[1] + 0.03) * 1000}V${bend * 1000}H${x * 1600}V${(y - 0.008) * 1000}"/>`;
      }).join('')}</g>`),
      note(...hub, '', 'Cloud signage software', 'hub'),
      note(0.9, 0.655, 'Linked to', 'POS billing', 'more'),
    ],
    () => [
      el('ul', { className: 'mk checks' }, ...['Sharp from the queue', 'New price reaches every screen', 'Plays on without internet', 'Starts again after a power cut'].map((s) => el('li', { textContent: s }))),
    ],
    () => [note(0.545, 0.215, '', '7 screens live', 'on')],
  ];

  const layer = el('div', { className: 'marks' });
  // a note near the side of a cropped picture moves in until all of it can be read; one that would cover another stays away
  function keepIn() {
    const b = box.getBoundingClientRect();
    const kept = [];
    [...layer.querySelectorAll('.mk')].sort((x, y) => x.classList.contains('more') - y.classList.contains('more')).forEach((m) => {
      m.style.marginLeft = m.style.visibility = '';
      let r = m.getBoundingClientRect();
      if (!r.width) return;
      if (!m.classList.contains('dim')) {
        m.style.marginLeft = Math.round(Math.max(0, b.left + 12 - r.left) + Math.min(0, b.right - 12 - r.right)) + 'px';
        r = m.getBoundingClientRect();
      }
      if (kept.some((k) => Math.min(k.right, r.right) > Math.max(k.left, r.left) && Math.min(k.bottom, r.bottom) > Math.max(k.top, r.top))) m.style.visibility = 'hidden';
      else kept.push(r);
    });
  }
  function show(i, by) {
    at = i;
    since = scene ? scene.t : 0;
    if (by) used = true;
    box.dataset.at = i;
    [...list.children].forEach((li, j) => {
      li.firstChild.setAttribute('aria-expanded', String(j === i));
      li.classList.toggle('done', j < i);
      li.lastChild.inert = j !== i;
    });
    now.replaceChildren(el('h3', { textContent: STAGES[i][0] }), el('p', { textContent: STAGES[i][1] }));
    layer.replaceChildren(...marks[i]());
    layer.classList.remove('in');
    keepIn();
    layer.classList.add('in');
    if (scene) {
      scene.dirty = 60;
      if (calm) scene.all();
    }
  }
  STAGES.forEach(([name, say], i) => {
    list.append(el('li', {}, el('button', { type: 'button', onclick: () => (held ? scrollTo({ top: scrollY + sec.getBoundingClientRect().top - rest + ((i + 0.8) / 6) * run, behavior: calm ? 'auto' : 'smooth' }) : show(i, true)) }, el('i', { textContent: i + 1 }), el('span', { textContent: name })), el('div', {}, el('p', { textContent: say }))));
  });
  show(0);

  /* scrolling moves the café along */
  let rest = 0; // where the held part sits under the top bar
  let run = 1; // the distance scrolled while it is held
  let at6 = 0;
  let seen = false;
  const measure = () => {
    const c = getComputedStyle(pin);
    held = c.position === 'sticky';
    rest = parseFloat(c.top) || 0;
    run = Math.max(1, sec.offsetHeight - pin.offsetHeight);
    sec.classList.toggle('held', held);
  };
  const goal = () => clamp((rest - sec.getBoundingClientRect().top) / run) * 6;
  const apply = () => {
    const i = Math.min(5, Math.floor(at6));
    part = at6 - i;
    if (i !== at) show(i);
    sec.style.setProperty('--part', part.toFixed(3));
    sec.style.setProperty('--near', (1.05 - at6 / 120).toFixed(4));
    layer.querySelectorAll('.checks li').forEach((li, j) => li.classList.toggle('ok', part > 0.12 + j * 0.17));
    if (scene) scene.dirty = 14;
  };
  let last = 0;
  const loop = (t) => {
    if (!seen || !held) return;
    const g = goal();
    if (Math.abs(g - at6) > 0.0005) {
      at6 = calm || Math.abs(g - at6) < 0.004 ? g : at6 + (g - at6) * damp(Math.min(0.05, (t - last) / 1000), 9);
      apply();
    }
    last = t;
    requestAnimationFrame(loop);
  };
  new ResizeObserver(measure).observe(sec);
  new IntersectionObserver((es) => {
    const v = es[es.length - 1].isIntersecting;
    if (v && !seen) {
      seen = true;
      measure();
      if (held) (at6 = goal()), apply();
      requestAnimationFrame(loop);
    }
    seen = v;
  }, { rootMargin: '100px' }).observe(sec);

  new IntersectionObserver((es, o) => {
    if (!es.some((e) => e.isIntersecting)) return;
    o.disconnect();
    scene = new PhotoScene(box, { scene: S, images: ['img/rooms/cafeempty.webp', 'img/rooms/cafeday.webp'], feeds: Object.fromEntries(ids.map((id, i) => [id, screen(id, i)])), focus: (r) => [0.545, r < 1.3 ? 0.42 : 0.46] });
    scene.layer.append(layer);
    scene.onplace = keepIn;
    show(at);
    if (held) apply();
  }, { rootMargin: '900px' }).observe(box);

  // without the scroll it goes through once on its own, until someone picks a stage
  if (!calm) {
    let timer = 0;
    new IntersectionObserver((es) => {
      clearInterval(timer);
      if (es[es.length - 1].isIntersecting && !used && !held) timer = setInterval(() => (used || at === 5 ? clearInterval(timer) : show(at + 1)), 4200);
    }, { threshold: 0.6 }).observe(box);
  }
  return { show };
}

/* numbers count up once, the first time they are seen */
export function countUp() {
  if (calm) return;
  for (const box of document.querySelectorAll('.figs')) {
    const figs = [...box.querySelectorAll('b')];
    new IntersectionObserver((es, o) => {
      if (!es.some((e) => e.isIntersecting)) return;
      o.disconnect();
      const t0 = performance.now();
      const goal = figs.map((f) => f.textContent);
      const step = (now) => {
        const k = Math.min(1, (now - t0) / 1300);
        const e = 1 - Math.pow(1 - k, 3);
        figs.forEach((f, i) => (f.textContent = k === 1 ? goal[i] : goal[i].replace(/^[\d,]+/, (n) => Math.round(+n.replace(/,/g, '') * e).toLocaleString('en-IN'))));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, { threshold: 0.6 }).observe(box);
  }
}

export function about() {
  /* local time at each office, and the matching pin */
  const places = [...document.querySelectorAll('#places4 li')];
  const pins = [...document.querySelectorAll('#map button')];
  const pick = (i) => {
    places.forEach((p, j) => p.classList.toggle('on', i === j));
    pins.forEach((p, j) => p.setAttribute('aria-pressed', String(i === j)));
  };
  places.forEach((p, i) => p.addEventListener('pointerenter', () => pick(i)));
  pins.forEach((p, i) => (p.onclick = () => pick(i)));
  const clock = () => places.forEach((p) => (p.querySelector('time').textContent = new Date().toLocaleTimeString('en-IN', { timeZone: p.dataset.tz, hour: 'numeric', minute: '2-digit' })));
  if (places.length) {
    pick(0);
    clock();
    setInterval(clock, 20000);
  }
  return journey();
}
