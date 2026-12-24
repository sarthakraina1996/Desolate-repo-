// Opening scene: the line-up, then one standee taken apart as you scroll.
import { build, applyExplode, T } from './models.js';
import { Stage, contact, feedTexture, lerp, clamp, smooth, damp, calm } from './stage.js';
import { Feed, onLive } from './content.js';
import { PhotoScene } from './photo.js';
import { SCENES, MASKS } from './scenes.js';
import { OrderApp } from './apps.js';
import { $, el, go } from './ui.js';

export function story(pickProduct) {
  const sec = $('top');
  const pin = sec.querySelector('.pin');
  const st = new Stage($('c-story'), { fov: 26, floor: 0.3 });
  st.shadowBox(5.5);
  st.key.position.set(-4, 7, 6);

  // screens
  const jobs = [];
  const feed = (w, h, o) => {
    const f = new Feed(w, h, o);
    const tex = feedTexture(f.canvas);
    jobs.push({ run: (t) => f.draw(t), tex });
    return tex;
  };
  const welcome = feed(540, 960, { tpl: 'welcome' });
  const K = build('floor', { inch: 55, touch: true, finish: 'black', map: welcome });
  applyExplode(K, 0);
  st.scene.add(K.root, contact(1.5, 1.0, 0.5));
  jobs.forEach((j) => (j.run(0), (j.tex.needsUpdate = true)));

  // the opening picture: a rendered lobby with live screens
  const kiosk = new OrderApp();
  const room = new PhotoScene($('lobby'), {
    scene: SCENES.hero,
    images: ['img/rooms/hero.webp'],
    feeds: {
      film: new Feed(1024, 574, { tpl: 'ribbon' }),
      welcome: new Feed(540, 960, { tpl: 'welcome' }),
      offer: new Feed(432, 768, { tpl: 'offer' }),
      order: { canvas: kiosk.canvas, draw: (t) => kiosk.render(t) },
    },
    masks: MASKS.hero,
    focus: (r) => (r < 1 ? [0.7, 0.5] : [0.56, 0.5]),
  });
  const lobby = $('lobby');
  const shows = { film: 'led', welcome: 'floor', offer: 'aframe', order: 'order' };
  room.layer.addEventListener('click', (e) => {
    const id = shows[e.target.dataset.id];
    if (id) {
      pickProduct(id);
      go('displays');
    }
  });

  // parts, in the order they come off
  const order = ['glass', 'touch', 'lcd', 'diffuser', 'backlight', 'door', 'power', 'player'];
  const parts = order.map((k) => K.parts.find((p) => p.key === k));
  const door = parts[5];
  door.dirV.set(-0.55, 0, -0.75);
  const START = 2.0;
  const EACH = 0.86;
  const END = START + EACH * parts.length;
  const TOTAL = 9.8;

  // captions
  const caps = $('caps');
  const cap = (from, to, h, p, ...more) => {
    const d = el('div', {}, el('h2', { textContent: h }), el('p', { textContent: p }), ...more);
    caps.append(d);
    return { from, to, d };
  };
  const list = [cap(1.25, START, 'Let’s open one up', 'This is the 55″ floor standee. Keep scrolling and it comes apart, front to back.')];
  parts.forEach((p, i) => list.push(cap(START + i * EACH, START + (i + 1) * EACH, p.name, p.note)));
  const btn = el('button', { type: 'button', className: 'btn', textContent: 'Use the touch screen', onclick: () => (pickProduct('floor'), go('displays')) });
  list.push(cap(END, 99, 'And back together', 'One plug, one Wi-Fi login. It arrives ready, and our team sets it up with you.', btn));

  const scrollToP = (p) => scrollTo({ top: sec.offsetTop + p * innerHeight, behavior: calm ? 'auto' : 'smooth' });
  const ticks = parts.map((p, i) => {
    const b = el('button', { type: 'button', textContent: p.name, onclick: () => scrollToP(START + (i + 0.6) * EACH) });
    $('ticks').append(el('li', {}, b));
    return b;
  });

  // camera keys: [p, yaw, pitch, radius, tx, ty, tz, shiftX, shiftY]
  const wide = [
    [0, -0.1, 0.03, 6.4, 0, 1.02, 0, 0.16, 0.035],
    [1.0, 0.0, 0.03, 5.8, 0, 1.02, 0, 0.16, 0.035],
    [START, 0.3, 0.05, 5.8, 0, 1.02, 0.1, 0.14, 0.035],
    [START + 1.2, 0.82, 0.09, 6.4, 0, 1.02, 0.25, 0.12, 0.035],
    [START + 4.2, 0.98, 0.09, 6.4, 0, 1.02, 0.18, 0.12, 0.035],
    [START + 5 * EACH + 0.4, 2.45, 0.13, 5.2, 0, 1.06, -0.16, 0.15, 0],
    [END - 0.1, 2.62, 0.13, 3.6, 0, 1.2, -0.2, 0.16, 0],
    [END + 0.55, 6.6, 0.04, 5.2, 0, 1.02, 0, 0.16, 0],
    [TOTAL, 6.6, 0.04, 5.2, 0, 1.02, 0, 0.16, 0],
  ];
  const tall = wide.map((k) => [...k]);
  tall.forEach((k) => {
    k[3] *= 1.42;
    k[7] = 0;
    k[8] = -0.12;
  });
  const cam = [];
  const keyAt = (p) => {
    const K2 = st.w / st.h < 0.95 ? tall : wide;
    let i = 0;
    while (i < K2.length - 2 && p > K2[i + 1][0]) i++;
    const a = K2[i];
    const b = K2[i + 1];
    const k = smooth((p - a[0]) / (b[0] - a[0]));
    return a.map((v, j) => lerp(v, b[j], k));
  };

  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  let p = 0;
  const readScroll = () => clamp(-sec.getBoundingClientRect().top / innerHeight, 0, TOTAL);
  let near = 0;
  let turn = 0;
  let burst = 0;
  onLive(() => ((burst = jobs.length), (room.dirty = 8)));

  function layout() {
    // step into the picture, then the same standee stands in the studio
    const w = smooth((p - 0.3) / 0.7);
    lobby.style.opacity = 1 - smooth((p - 0.62) / 0.4);
    lobby.style.visibility = p > 1.04 ? 'hidden' : 'visible';
    lobby.style.transform = `scale(${1 + w * 0.55})`;
    room.paused = p > 1.04;
    if (!room.paused) room.kick();
    $('hero').style.opacity = clamp(1 - (p - 0.25) / 0.4);
    $('hero').style.visibility = p > 0.66 ? 'hidden' : 'visible';
    for (const c of list) {
      const a = clamp((p - c.from) / 0.16) * clamp((c.to - p) / 0.1);
      c.d.style.opacity = a;
      c.d.style.visibility = a > 0.01 ? 'visible' : 'hidden';
    }
    const inside = p > START - 0.2 && p < END + 0.2;
    $('ticks').style.opacity = inside ? 1 : 0;
    $('ticks').style.visibility = inside ? 'visible' : 'hidden';
    ticks.forEach((b, i) => (Math.floor((p - START) / EACH) === i ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
    const close = smooth((p - END) / 0.55);
    applyExplode(K, (part) => {
      const i = parts.indexOf(part);
      if (i < 0) return 0;
      // the back panel leaves the frame once it has been explained
      const away = i === 5 ? 3.4 * smooth((p - START - 5.75 * EACH) / 0.4) : 0;
      return (smooth((p - START - i * EACH) / 0.5) + away) * (1 - close);
    });
  }

  st.frame = (dt, t) => {
    const target = readScroll();
    p = calm ? target : lerp(p, target, damp(dt, 9));
    if (Math.abs(p - target) < 0.0005) p = target;
    layout();
    const k = keyAt(p);
    const hero = 1 - clamp(p / 1.2);
    mouse.sx = lerp(mouse.sx, mouse.x, damp(dt, 3));
    mouse.sy = lerp(mouse.sy, mouse.y, damp(dt, 3));
    const yaw = k[1] + (calm ? 0 : mouse.sx * (0.16 * hero + 0.05));
    const pitch = k[2] - (calm ? 0 : mouse.sy * 0.03);
    st.camera.position.set(k[4] + Math.sin(yaw) * Math.cos(pitch) * k[3], k[5] + Math.sin(pitch) * k[3], k[6] + Math.cos(yaw) * Math.cos(pitch) * k[3]);
    st.camera.lookAt(k[4], k[5], k[6]);
    st.camera.setViewOffset(st.w, st.h, -k[7] * st.w, -k[8] * st.h, st.w, st.h);
    // refresh screens in turn; when the text changes, catch up quickly
    const n = burst > 0 ? 3 : 1;
    const many = 1;
    if (many === 1 && near++ % 2 && !burst) return;
    for (let i = 0; i < n; i++) {
      const j = jobs[turn++ % many];
      j.run(t);
      j.tex.needsUpdate = true;
      burst = Math.max(0, burst - 1);
    }
  };

  pin.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = (e.clientY / innerHeight) * 2 - 1;
  });
  return st;
}
