// Standees in real settings: each room is a rendered picture with live screens, a few facts and an enquiry button.
import { Feed } from './content.js';
import { PhotoScene } from './photo.js';
import { SCENES, MASKS } from './scenes.js';
import { OrderApp, WayApp } from './apps.js';
import { ROOMS, byId } from './data.js';
import { $, el, enquire } from './ui.js';

const PLAY = {
  offer: { tpl: 'offer' },
  dosa: { tpl: 'offer', headline: 'Masala dosa', offer: '₹120', art: 'dosa', colour: '#1f5f4a', image: null },
  thali: { tpl: 'offer', headline: 'Lunch thali', offer: '₹260', art: 'thali', colour: '#c82026', image: null },
  ribbon: { tpl: 'ribbon' },
  menu: { tpl: 'menu' },
  welcome: { tpl: 'welcome' },
};
function player(kind, q, scene) {
  if (kind === 'order' || kind === 'way') {
    const app = kind === 'order' ? new OrderApp() : new WayApp('hospital');
    return { canvas: app.canvas, draw: (t) => app.render(t) };
  }
  // same shape as the glass it sits on
  const w = Math.hypot((q[1][0] - q[0][0]) * scene.w, (q[1][1] - q[0][1]) * scene.h);
  const h = Math.hypot((q[3][0] - q[0][0]) * scene.w, (q[3][1] - q[0][1]) * scene.h);
  return w > h ? new Feed(960, 540, PLAY[kind]) : new Feed(540, Math.round(Math.min(1300, Math.max(960, (540 * h) / w))), PLAY[kind]);
}
function picture(name, feeds, focus) {
  const box = el('div', { className: 'shot' });
  const scene = SCENES[name];
  if (scene) {
    const ids = Object.keys(feeds);
    const wide = (id) => scene.q[id][1][0] - scene.q[id][0][0];
    const big = ids.filter((id) => wide(id) > 0.09); // frame the main screens, not one in the distance
    const mid = (big.length ? big : ids).reduce((s, id) => s + (scene.q[id][0][0] + scene.q[id][1][0]) / 2, 0) / (big.length || ids.length);
    // built when it comes near, so the page opens quickly
    new IntersectionObserver((es, o) => {
      if (!es.some((e) => e.isIntersecting)) return;
      o.disconnect();
      new PhotoScene(box, { scene, images: [`img/rooms/${name}.webp`], feeds: Object.fromEntries(ids.map((id) => [id, player(feeds[id], scene.q[id], scene)])), masks: MASKS[name], focus: focus || [mid, 0.5] });
    }, { rootMargin: '900px' }).observe(box);
  }
  return box;
}

export function rooms(pick) {
  ROOMS.forEach((r, i) => {
    const p = byId(r.id);
    const box = picture(r.scene, r.feeds);
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', `${r.title} in use`);
    const facts = el('dl', { className: 'facts4' }, ...r.facts.map(([a, b]) => el('div', {}, el('dt', { textContent: a }), el('dd', { textContent: b }))));
    const more = el('details', {},
      el('summary', { textContent: 'More details' }),
      el('dl', {}, ...p.specs.map(([a, b]) => el('div', {}, el('dt', { textContent: a }), el('dd', { textContent: b })))),
      el('p', {}, el('b', { textContent: 'Good for ' }), r.uses + '.'));
    const see = el('a', { href: '#displays', className: 'link', textContent: 'Turn it and open it in 3D' });
    see.addEventListener('click', () => pick(r.id));
    const ask = el('button', { type: 'button', className: 'btn', textContent: 'Enquire now', ariaLabel: 'Enquire about the ' + r.title, onclick: () => enquire(r.title) });
    $('rooms').append(el('article', { className: 'room' + (i % 2 ? ' flip' : ''), id: 'room-' + r.id }, box, el('div', { className: 'about' }, el('h3', { textContent: r.title }), el('p', { textContent: r.say }), facts, el('div', { className: 'acts' }, ask, see), more)));
    if (r.id === 'floor') {
      const all = picture('sizes', { s32: 'welcome', s43: 'welcome', s55: 'welcome', s65: 'welcome' }, [0.5, 0.5]);
      const names = el('ul', {}, ...[32, 43, 55, 65].map((n) => el('li', {}, el('b', { textContent: n + '″' }), { 32: 'Counters and narrow entrances', 43: 'Shops and receptions', 55: 'Lobbies and malls', 65: 'Large halls and showrooms' }[n])));
      $('rooms').append(el('figure', { className: 'sizes' }, all, el('figcaption', {}, el('h3', { textContent: 'Four sizes, side by side' }), names)));
    }
  });
}
