// Industries: pick yours and a room fills with the screens we would start with, showing what they would play.
import { Feed } from './content.js';
import { PhotoScene } from './photo.js';
import { SCENES, MASKS } from './scenes.js';
import { OrderApp, WayApp, BoardApp } from './apps.js';
import { MeetApp } from './meet.js';
import { Sign } from './signs.js';
import { INDUSTRIES, byId } from './data.js';
import { calm } from './stage.js';
import { $, el, enquire } from './ui.js';

const app = (a) => ({ canvas: a.canvas, draw: (t) => a.render(t) });
const FEED = {
  report: () => app(new MeetApp()),
  lesson: () => app(new BoardApp()),
  hospital: () => app(new WayApp('hospital')),
  way: () => app(new WayApp()),
  order: () => app(new OrderApp()),
  offer: () => new Feed(540, 960, { tpl: 'offer', headline: 'Paneer burger', offer: '₹160', art: 'burger', colour: '#1f5f4a', image: null }),
  water: () => new Feed(540, 1300, { tpl: 'water' }),
  stage: () => new Feed(1440, 560, { tpl: 'stage' }),
};
function screen(kind, q, s) {
  if (FEED[kind]) return FEED[kind]();
  const w = Math.hypot((q[1][0] - q[0][0]) * s.w, (q[1][1] - q[0][1]) * s.h);
  const h = Math.hypot((q[3][0] - q[0][0]) * s.w, (q[3][1] - q[0][1]) * s.h);
  return w > h ? new Sign(kind, 1280, 720, kind === 'carmenu' ? 0 : [2, 2]) : new Sign(kind, 540, Math.round(540 * Math.min(1.85, Math.max(1.5, h / w))));
}

export function industries() {
  const list = $('ilist');
  const view = $('iview');
  const text = $('itext');
  const made = [];
  let at = -1;
  let near = false;

  function build(i) {
    const d = INDUSTRIES[i];
    const s = SCENES[d.scene];
    const box = el('div', { className: 'ibox' });
    view.append(box);
    const ids = Object.keys(d.feeds);
    const span = (list) => {
      const x = list.flatMap((id) => s.q[id].map((p) => p[0]));
      return [Math.min(...x), Math.max(...x)];
    };
    const [a, b] = span(ids);
    const [c, e] = span([ids.map((id) => [s.q[id][1][0] - s.q[id][0][0], id]).sort((x, y) => y[0] - x[0])[0][1]]);
    // show every screen when they fit side by side, otherwise the largest one
    const focus = (r) => [b - a + 0.05 < r / (s.w / s.h) ? (a + b) / 2 : (c + e) / 2, d.y || 0.46];
    const p = new PhotoScene(box, { scene: s, images: [`img/rooms/${d.scene}.webp`], masks: MASKS[d.scene], feeds: Object.fromEntries(ids.map((id) => [id, screen(d.feeds[id], s.q[id], s)])), focus });
    if (d.zoom) {
      p.zoom = d.zoom;
      p.place();
    }
    return p;
  }
  function show(i) {
    if (i === at) return;
    at = i;
    const d = INDUSTRIES[i];
    [...list.children].forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
    if (near) {
      made[i] ||= build(i);
      made.forEach((m, j) => {
        m.box.classList.toggle('on', j === i);
        m.paused = j !== i;
      });
      made[i].dirty = 12;
      if (calm) made[i].all();
      made[i].kick();
    }
    view.setAttribute('aria-label', `${d.n}: ${d.uses.map((u) => byId(u[0]).name + ', ' + u[1]).join('; ')}`);
    text.replaceChildren(
      el('h3', { textContent: d.n }),
      el('p', { className: 'isay', textContent: d.say }),
      el('ul', {}, ...d.uses.map(([id, where, what]) => {
        const a = el('a', { href: '#displays' }, el('img', { src: `img/products/${id}.webp`, alt: '', width: 72, height: 72 }), el('span', {}, el('b', { textContent: byId(id).name }), el('i', { textContent: where }), what));
        a.dataset.pick = id;
        return el('li', {}, a);
      })),
      el('div', { className: 'acts' },
        el('button', { type: 'button', className: 'btn', textContent: 'Enquire now', onclick: () => enquire('Screens for ' + d.n.toLowerCase()) }),
        el('a', { className: 'link', href: d.soft[1], textContent: 'Runs with ' + d.soft[0] })),
    );
  }
  INDUSTRIES.forEach((d, i) => list.append(el('button', { type: 'button', textContent: d.n, onclick: () => show(i) })));
  show(0);
  new IntersectionObserver((es, o) => {
    if (!es.some((e) => e.isIntersecting)) return;
    o.disconnect();
    near = true;
    const i = at;
    at = -1;
    show(i);
  }, { rootMargin: '800px' }).observe(view);
  return { show };
}
