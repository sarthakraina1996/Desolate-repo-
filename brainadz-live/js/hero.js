// Opening picture: four real settings with live screens, switched by the tabs under the text.
import { Feed, onLive } from './content.js';
import { PhotoScene } from './photo.js';
import { SCENES, MASKS } from './scenes.js';
import { OrderApp, WayApp } from './apps.js';
import { $, el, go } from './ui.js';

const app = (A, ...o) => {
  const a = new A(...o);
  return { canvas: a.canvas, draw: (t) => a.render(t) };
};
/* look: where the live screen sits across the picture; at: where it should sit across the window */
const PLACES = [
  { id: 'shop', tab: 'Store', name: 'Floor standee', note: '32 to 65″, IR touch or non-touch', pick: 'floor', look: 0.69, feeds: () => ({ welcome: new Feed(540, 1500, { tpl: 'water' }) }) },
  { id: 'rest', tab: 'Restaurant', name: 'Self-ordering kiosk', note: 'Orders go straight to the kitchen', pick: 'order', look: 0.828, feeds: () => ({ order: app(OrderApp), small: new Feed(432, 768, { tpl: 'offer' }) }) },
  { id: 'hosp', tab: 'Reception', name: 'D-model touch kiosk', note: '22 to 55″, PCAP touch, with maps', pick: 'dmodel', look: 0.69, feeds: () => ({ way: app(WayApp, 'hospital') }) },
  { id: 'event', tab: 'Event', name: 'LED wall', note: 'P1.5 to P6, any size', go: 'led', look: 0.6, feeds: () => ({ stage: new Feed(1440, 560, { tpl: 'stage' }) }) },
];

export function hero(pickProduct) {
  const lobby = $('lobby');
  const tabs = $('places');
  const tag = $('placetag');
  const made = {};
  let now;
  let paused = false;

  function show(p) {
    now = p;
    if (!made[p.id]) {
      const box = el('div', { className: 'place' });
      lobby.append(box);
      const scene = SCENES[p.id];
      made[p.id] = new PhotoScene(box, {
        scene,
        images: [`img/rooms/${p.id}.webp`],
        feeds: p.feeds(),
        masks: MASKS[p.id],
        // keep the screen right of the text on a wide window, in the middle on a phone
        focus: (r) => {
          const seen = Math.min(1, (r * scene.h) / scene.w);
          return r < 1.3 ? [p.look, 0] : [p.look - 0.18 * seen, 0.42];
        },
      });
      made[p.id].layer.addEventListener('click', (e) => e.target.classList.contains('live') && open());
    }
    for (const q of PLACES) {
      const s = made[q.id];
      if (!s) continue;
      s.box.classList.toggle('on', q === p);
      s.paused = paused || q !== p;
    }
    made[p.id].dirty = 8;
    made[p.id].kick();
    [...tabs.children].forEach((b, i) => b.setAttribute('aria-pressed', String(PLACES[i] === p)));
    tag.replaceChildren(el('b', { textContent: p.name }), el('span', { textContent: p.note }));
  }
  function open() {
    if (now.pick) pickProduct(now.pick);
    go(now.go || 'displays');
  }
  tag.onclick = open;
  PLACES.forEach((p) => tabs.append(el('button', { type: 'button', textContent: p.tab, onclick: () => show(p) })));
  show(PLACES[0]);
  onLive(() => Object.values(made).forEach((s) => (s.dirty = 8)));
  return {
    // the main screen of the picture on show, in pixels of the lobby
    target() {
      const s = made[now.id];
      return { id: now.id, q: s.quad(s.ids[0]) };
    },
    pause(on) {
      if (on === paused) return;
      paused = on;
      made[now.id].paused = on;
      if (!on) made[now.id].kick();
    },
  };
}
