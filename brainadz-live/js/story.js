// After the opening picture: one standee taken apart as you scroll.
import { build, applyExplode, T } from './models.js';
import { Stage, feedTexture, lerp, clamp, smooth, damp, calm } from './stage.js';
import { templates, live, onLive } from './content.js';
import { warp } from './photo.js';
import { $, el, go } from './ui.js';

export function story(pickProduct, scenes) {
  const sec = $('top');
  const pin = sec.querySelector('.pin');
  const st = new Stage($('c-story'), { fov: 26 });
  st.shadowBox(2.4);
  // the canvas runs on below the window, so leaning it never shows its lower edge
  const BELOW = 1.12;
  st.canvas.style.height = `${BELOW * 100}%`;
  st.resize();
  const tallView = () => (st.w * BELOW) / st.h < 0.95;
  st.key.position.set(-4, 7, 6);

  // screens
  const jobs = [];
  // the advert is drawn taller while the model copies the slim standee of the photograph, so it never looks stretched
  let tallness = 1;
  const ad = document.createElement('canvas');
  ad.width = 540;
  ad.height = 960;
  const adTex = feedTexture(ad);
  jobs.push({ tex: adTex, run: (t) => {
    const c = ad.getContext('2d');
    c.setTransform(1, 0, 0, 1 / tallness, 0, 0);
    templates.water(c, 540, 960 * tallness, t, live);
  } });
  const welcome = adTex;
  const K = build('floor', { inch: 55, touch: true, finish: 'silver', map: welcome });
  applyExplode(K, 0);
  st.scene.add(K.root);
  st.watch(K);
  jobs.forEach((j) => (j.run(0), (j.tex.needsUpdate = true)));

  const lobby = $('lobby');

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
  parts.forEach((p, i) => list.push(cap(START + i * EACH, START + (i + 1) * EACH, p.name, p.key === 'player' ? p.note + ' Non-touch models also come with a remote.' : p.note)));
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
    [END - 0.1, 2.62, 0.13, 3.0, 0, 1.12, -0.25, 0.19, 0],
    [END + 0.55, 6.6, 0.04, 5.2, 0, 1.02, 0, 0.16, 0],
    [TOTAL, 6.6, 0.04, 5.2, 0, 1.02, 0, 0.16, 0],
  ];
  const tall = wide.map((k) => [...k]);
  tall.forEach((k) => {
    k[3] *= 1.42;
    k[7] = 0;
    k[8] = -0.12;
  });
  // a smooth path through the keys: the camera never stops at a key and starts again
  const slopes = new Map();
  const slope = (K2) => {
    if (slopes.has(K2)) return slopes.get(K2);
    const d = K2.slice(1).map((b, i) => b.map((v, j) => (v - K2[i][j]) / (b[0] - K2[i][0])));
    const m = K2.map((k, i) => k.map((_, j) => {
      if (!i || i === K2.length - 1) return 0;
      const [a, b] = [d[i - 1][j], d[i][j]];
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    }));
    slopes.set(K2, m);
    return m;
  };
  const keyAt = (p) => {
    const K2 = tallView() ? tall : wide;
    const m = slope(K2);
    let i = 0;
    while (i < K2.length - 2 && p > K2[i + 1][0]) i++;
    const h = K2[i + 1][0] - K2[i][0];
    const u = clamp((p - K2[i][0]) / h);
    const u2 = u * u;
    const u3 = u2 * u;
    return K2[i].map((v, j) => (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * h * m[i][j] + (3 * u2 - 2 * u3) * K2[i + 1][j] + (u3 - u2) * h * m[i + 1][j]);
  };

  // The photograph hands over to the model in one move: the model stands exactly where the photographed
  // screen is, at the same size, while the room around it clears.
  const HOLD = 0.62;
  const [SW, SH] = [55 * 0.0254 * 9 / Math.hypot(9, 16), 55 * 0.0254 * 16 / Math.hypot(9, 16)];
  const mid = new T.Vector3();
  K.screen.getWorldPosition(mid);
  const zoomAt = (p) => 1 + 0.3 * smooth(p / 0.95);
  let shot = null;
  function photo(p) {
    const { q } = scenes.target();
    const c = [0, 1].map((i) => q.reduce((s, v) => s + v[i], 0) / 4);
    const w = (Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) + Math.hypot(q[2][0] - q[3][0], q[2][1] - q[3][1])) / 2;
    const h = (Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]) + Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1])) / 2;
    const z = zoomAt(p);
    return { q, c, z, h: h * z, squeeze: clamp((w / h) * (SH / SW), 0.55, 1) };
  }

  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  let p = 0;
  let speed = 0;
  const readScroll = () => clamp(-sec.getBoundingClientRect().top / innerHeight, 0, TOTAL);
  let near = 0;
  let drawn = 0;
  let burst = 0;
  onLive(() => (burst = jobs.length));

  function layout() {
    // the other pictures show other products, so they lift away like a page and the standee is behind them
    const lift = scenes.target().id !== 'shop';
    const over = p > (lift ? 1.02 : HOLD + 0.02);
    if (!over && lift) {
      shot = null;
      lobby.style.transform = `translateY(${-p * innerHeight}px)`;
      lobby.style.opacity = 1;
      lobby.style.maskImage = lobby.style.webkitMaskImage = 'none';
    } else if (!over) {
      shot = photo(p);
      lobby.style.transformOrigin = `${shot.c[0]}px ${shot.c[1]}px`;
      lobby.style.transform = `scale(${shot.z})`;
      lobby.style.opacity = 1 - smooth((p - 0.26) / (HOLD - 0.26));
      // soften the top edge of the picture as it goes
      const soft = tallView() ? smooth(p / 0.35) * 26 : 0;
      lobby.style.maskImage = lobby.style.webkitMaskImage = soft > 0.1 ? `linear-gradient(transparent,#000 ${soft}%)` : 'none';
    }
    lobby.style.display = over ? 'none' : '';
    $('c-story').style.visibility = p > 0.1 ? 'visible' : 'hidden';
    scenes.pause(over);
    // with the page-like lift the words travel with the picture; otherwise they fade
    const text = lift ? (over ? 0 : 1) : 1 - smooth((p - 0.06) / 0.26);
    $('hero').style.translate = $('placebar').style.translate = lift ? `0 ${-p * innerHeight}px` : '';
    $('hero').style.opacity = $('placebar').style.opacity = text;
    $('hero').style.visibility = $('placebar').style.visibility = text < 0.01 ? 'hidden' : 'visible';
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

  let warm = 0;
  st.frame = (dt, t) => {
    const target = readScroll();
    // behind the opening picture nothing shows: draw a few times to be ready, then rest
    if (p === target && p < 0.1 && warm > 8) {
      layout();
      return false;
    }
    warm++;
    if (calm) p = target;
    else {
      // critically damped spring: starts and stops gently, never overshoots
      const w = 11;
      const e = Math.exp(-w * dt);
      const x = p - target;
      const v = (speed + w * x) * dt;
      p = target + (x + v) * e;
      speed = (speed - w * v) * e;
      if (Math.abs(p - target) < 0.0004 && Math.abs(speed) < 0.001) {
        p = target;
        speed = 0;
      }
    }
    layout();
    const V = st.h / BELOW; // height of the window
    const k = keyAt(shot ? p : Math.max(p, 1.5));
    // leave the photograph: from the standee's place in the picture to the studio view
    const go = smooth((p - HOLD) / (1.5 - HOLD));
    if (shot && go < 1) {
      const s0 = p <= HOLD + 0.02 ? shot : { ...shot, h: (shot.h / shot.z) * zoomAt(p) };
      const f = 2 * Math.tan((st.camera.fov * Math.PI) / 360);
      const top = lobby.offsetTop;
      const from = [p, 0, 0, (SH * V) / (f * s0.h), mid.x, mid.y, mid.z, (lobby.offsetLeft + s0.c[0]) / st.w - 0.5, (top + s0.c[1]) / V - 0.5];
      from.forEach((v, j) => (k[j] = j === 3 ? Math.exp(lerp(Math.log(v), Math.log(k[3]), go)) : j ? lerp(v, k[j], go) : k[j]));
      K.root.scale.x = lerp(s0.squeeze, 1, go);
      tallness = 1 / K.root.scale.x;
      // lean the whole picture by the same few degrees as the photographed screen, then straighten it
      const straight = smooth((p - HOLD) / 0.4);
      const [rw, rh] = [s0.h * (SW / SH) * s0.squeeze, s0.h];
      const [ox, oy] = [lobby.offsetLeft + s0.c[0], top + s0.c[1]];
      const z = s0.h / shot.h * shot.z;
      const flat = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [ox + (x * rw) / 2, oy + (y * rh) / 2]);
      const lean = flat.map(([x, y], i) => [lerp(ox + (s0.q[i][0] - s0.c[0]) * z, x, straight), lerp(oy + (s0.q[i][1] - s0.c[1]) * z, y, straight)]);
      st.canvas.style.transform = straight < 1 ? `${warp(rw, rh, lean)} translate(${-flat[0][0]}px,${-flat[0][1]}px)` : 'scale(1.0002)';
    } else {
      K.root.scale.x = tallness = 1;
      st.canvas.style.transform = 'scale(1.0002)';
    }
    const hero = (shot ? go : 1) * (1 - clamp((p - 1) / 1.2));
    mouse.sx = lerp(mouse.sx, mouse.x, damp(dt, 3));
    mouse.sy = lerp(mouse.sy, mouse.y, damp(dt, 3));
    const yaw = k[1] + (calm ? 0 : mouse.sx * (0.1 * hero + 0.05 * go));
    const pitch = k[2] - (calm ? 0 : mouse.sy * 0.03 * go);
    st.camera.position.set(k[4] + Math.sin(yaw) * Math.cos(pitch) * k[3], k[5] + Math.sin(pitch) * k[3], k[6] + Math.cos(yaw) * Math.cos(pitch) * k[3]);
    st.camera.lookAt(k[4], k[5], k[6]);
    st.camera.aspect = st.w / V;
    st.camera.setViewOffset(st.w, V, -k[7] * st.w, -k[8] * V, st.w, st.h);
    // redraw the advert when its shape or its text changes, else a few times a second
    if (tallness !== drawn || burst || near++ % 20 === 0) {
      jobs.forEach((j) => (j.run(t), (j.tex.needsUpdate = true)));
      drawn = tallness;
      burst = 0;
    }
  };

  pin.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = (e.clientY / innerHeight) * 2 - 1;
  });
  return st;
}
