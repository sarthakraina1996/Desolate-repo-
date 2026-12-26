// The scroll story: one stall from the empty plot to the open show and back into store.
import * as T from '../vendor/three.module.min.js';
import { Stage, lerp, clamp, smooth, damp, calm } from './stage.js';
import { buildStall, renderLooks, lineUniforms } from './stall.js';
import { plot, hall } from './scenery.js';
import { truck } from './truck.js';
import { router } from './router.js';
import { TOTAL, toScroll, toStory, SCREENS, follower } from './pace.js';
import { live, onLive } from './live.js';
import { CAM, PIC } from './hero.js';
import { $, el } from './ui.js';

const ease = (x) => ((x = clamp(x)), 1 - Math.pow(1 - x, 3));
// start and end of every step; how much scrolling that is, pace.js decides
export const STEPS = { brief: [1.25, 2.2], plan: [2.2, 3.2], design: [3.2, 4.5], cost: [4.5, 5.6], cut: [5.6, 6.8], trial: [6.8, 8.1], move: [8.1, 9.3], install: [9.3, 10.9], show: [10.9, 12], after: [12, 13.2] };

// where each part goes when the stall is taken apart
const APART = { deck: [0, -0.2, 0], strip: [0, -0.2, 0], frame: [0, 0.3, -3.4], walls: [0, 0.2, -1.5], room: [-3, 0.15, 0.2], ring: [0, 2.3, 0], halo: [0, 2.3, 0], posts: [2, 0.1, 1.2], tower: [-2.4, 0.1, 1.4], screen: [0, 0.8, 0.8], print: [0.5, 0.6, 0.3], letters: [0, 2.5, 1.9], counter: [0.4, 0, 2.6], lounge: [-0.4, 0.45, 1], plinths: [2.7, 0, 0.2], plants: [0.2, 0, 2.6], spots: [0, 3.5, 0], glow: [0, 0, 0] };
// the order in which fitters put it up
const ORDER = ['deck', 'frame', 'walls', 'room', 'ring', 'posts', 'tower', 'letters', 'print', 'screen', 'spots', 'halo', 'strip', 'glow', 'counter', 'lounge', 'plinths', 'plants'];
const PHASE = { deck: 0, frame: 1, walls: 2, room: 2, ring: 3, posts: 3, tower: 3, letters: 4, print: 4, screen: 4, spots: 5, halo: 5, strip: 5, glow: 5, counter: 6, lounge: 6, plinths: 6, plants: 6 };

export function story(H) {
  const sec = $('top');
  const pin = sec.querySelector('.pin');
  const cv = $('c-story');
  const st = new Stage(cv, { fov: 26, floor: 0.26, dpr: 1.6 });
  st.shadowBox(9.5);
  // the shadow is soft anyway: a small one is four times quicker while the parts move
  st.key.shadow.mapSize.set(512, 512);
  st.key.shadow.radius = 7;
  st.key.shadow.blurSamples = 12;
  st.key.position.set(-6, 12, 9);
  st.key.shadow.camera.far = 40;
  st.key.shadow.camera.updateProjectionMatrix();
  const S = buildStall({ brand: live.brand, colour: live.colour });
  st.scene.add(S.root);
  const lamps = [[-1.6, 3.3, 0.6, 26], [2, 3.3, 0.4, 26], [0.6, 6.2, 7.5, 60]].map((p) => {
    const l = new T.PointLight('#ffe8c8', 0, 16, 1.6);
    l.userData.full = p[3];
    l.position.set(p[0], p[1], p[2]);
    S.root.add(l);
    return l;
  });

  // surroundings live in a scene of their own
  const around = new T.Scene();
  around.environment = st.scene.environment;
  around.environmentIntensity = 0.95;
  const sun = new T.DirectionalLight('#fff7ee', 1.4);
  sun.position.set(-5, 10, 8);
  around.add(sun);
  const P = plot(9, 6);
  const R = router();
  R.position.set(-15, 0, 0.5);
  const K = truck();
  K.start = 12.2;
  K.position.set(12.2, 0, -0.8);
  const N = hall(9, 6);
  around.add(P, R, K, N);
  R.setBrand(live.brand, live.colour);
  // a soft pool of light on the hall floor when the show opens
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, 20, 128, 128, 126);
  g.addColorStop(0, 'rgba(255,226,186,.9)'), g.addColorStop(0.5, 'rgba(255,214,164,.28)'), g.addColorStop(1, 'rgba(255,205,150,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  const pool = new T.Mesh(new T.PlaneGeometry(20, 15), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0 }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.012;
  around.add(pool);

  onLive((v) => (S.setBrand(v.brand), S.setColour(v.colour), R.setBrand(v.brand, v.colour)));

  /* ---- captions and the list of steps ---- */
  const caps = [...$('caps').children];
  const keys = caps.map((d) => d.dataset.step);
  // one screen of scrolling, taken from the section: on a phone the window's own height changes while you scroll
  const screen = () => sec.offsetHeight / (SCREENS + 1);
  const scrollToP = (p) => scrollTo({ top: sec.offsetTop + toScroll(p) * screen(), behavior: calm ? 'auto' : 'smooth' });
  const mid = (k) => STEPS[k][0] + (STEPS[k][1] - STEPS[k][0]) * 0.62;
  const ticks = caps.map((d) => {
    const b = el('button', { type: 'button', textContent: d.dataset.name, onclick: () => scrollToP(mid(d.dataset.step)) });
    $('ticks').append(el('li', {}, b));
    return b;
  });
  $('approve').onclick = () => {
    $('stamp').classList.add('on');
    setTimeout(() => scrollToP(mid('cost')), calm ? 0 : 750);
  };
  $('start').onclick = (e) => (e.preventDefault(), scrollToP(mid('brief')));

  /* ---- labels that stick to points in the scene ---- */
  const tags = [];
  const tag = (step, text, pos, from = 0.18, to = 0.94, cls = '') => {
    const d = el('span', { className: 'tag ' + cls, textContent: text });
    $('tags').append(d);
    const [a, b] = STEPS[step];
    tags.push({ d, pos: typeof pos === 'function' ? pos : () => pos, from: lerp(a, b, from), to: lerp(a, b, to) });
    return d;
  };
  const v3 = (a) => new T.Vector3(...a);
  tag('brief', '9 m', v3(P.marks.w), 0, 1), tag('brief', '6 m', v3(P.marks.d), 0, 1);
  tag('brief', 'Your plot', new T.Vector3(0, 0, 0), 0, 1, 'strong');
  for (const m of ['a1', 'a2', 'a3']) tag('brief', 'Aisle', v3(P.marks[m]), 0.05, 1, 'soft');
  tag('brief', 'Neighbour', v3(P.marks.back), 0.05, 1, 'soft');
  const at = (k, dx = 0, dy = 0, dz = 0) => {
    const p = S.part(k);
    const v = new T.Vector3();
    return () => v.copy(p.mid).add(p.group.position).sub(p.home).add(new T.Vector3(dx, dy, dz));
  };
  tag('plan', 'Meeting room', new T.Vector3(-2.9, 2.8, -1.7), 0.5, 0.98), tag('plan', 'LED wall', new T.Vector3(0.45, 2.9, -2.45), 0.55, 0.98), tag('plan', 'Seating', new T.Vector3(-0.5, 1, 0.3), 0.6, 0.98);
  tag('plan', 'Reception', new T.Vector3(0.9, 1.1, 2.05), 0.65, 0.98), tag('plan', 'Products', new T.Vector3(3.5, 1.4, -0.4), 0.7, 0.98), tag('plan', 'Tower', new T.Vector3(-3.6, 4.8, 2.75), 0.75, 0.98);
  const q = S.qty;
  const n = (v) => Math.round(v).toLocaleString('en-IN');
  const bill = [['Platform', `${n(q.deck)} m²`], ['Timber frame', `${n(q.frame)} m`], ['Wall and header panels', `${n(q.panels)} m²`], ['Header', `${n(q.ring)} m round`], ['LED screens', `${q.screens.toFixed(1)} m²`], ['Printed graphics', `${q.print.toFixed(1)} m²`], ['Spotlights', n(q.lights)]];
  [['spots', 'Spotlights', [-2.4, 0.3, 3]], ['ring', 'Header', [2.6, 0.2, 2.9]], ['frame', 'Timber frame', [3.6, 1.7, 0]], ['room', 'Meeting room', [0, 1.5, 1.2]], ['screen', 'LED wall', [0, 0, 0.2]], ['deck', 'Platform', [-3.4, 0.1, 2.6]], ['counter', 'Counter', [0, 0.1, 0.4]]].forEach(([k, name, o], i) => tag('cost', name, at(k, ...o), 0.22 + i * 0.035, 0.9, 'wide'));
  $('bill').append(...bill.flatMap(([a, b]) => [el('div', {}, el('dt', { textContent: a }), el('dd', { textContent: b }))]));
  tag('after', 'Header, lights and frame: stored for the next show', at('ring', 0, 0.9, 3), 0.42, 1, 'wide keep'), tag('after', 'Platform and panels: used again', at('deck', 2.4, 0.1, 3), 0.48, 1, 'wide keep'), tag('after', 'Printed graphics: recycled or repurposed', at('print', 0.4, 0.4, 0), 0.54, 1, 'wide turn');

  /* ---- camera ---- */
  // [p, yaw, pitch, radius, tx, ty, tz, shift x, shift y]
  const F = 1 / Math.tan((26 * Math.PI) / 360);
  const wide = [
    [1.25, 0, 1.2, 44, 0, 0, 0, 0.1, 0],
    [1.7, 0, 1.5, 38, 0, 0, 0, 0.1, 0],
    [2.95, 0, 1.5, 30, 0, 0, 0, 0.1, 0],
    [3.6, 0.42, 0.34, 31, 0, 1.9, 0, 0.1, 0.02],
    [4.4, 0.66, 0.13, 27, 0, 2, 0, 0.11, 0.02],
    [5.15, 0.52, 0.34, 40, 0, 2.6, 0, 0.12, 0.03],
    [5.55, 0.4, 0.34, 38, 0, 2.4, 0, 0.12, 0.03],
    [5.95, -0.5, 0.36, 10.2, -14.6, 0.95, 0.4, 0.12, 0.02],
    [6.75, -0.2, 0.5, 9, -14.7, 0.95, 0.4, 0.12, 0.02],
    [7.3, 0.62, 0.16, 29, 0, 2.1, 0, 0.11, 0.02],
    [8.05, 0.3, 0.14, 29, 0, 2.1, 0, 0.11, 0.02],
    [8.38, 0.3, 0.14, 40, 6.6, 2, 0, 0.12, 0.02],
    [8.76, 0.48, 0.1, 23.5, 13.5, 1.8, 0, 0.12, 0.02],
    [9.1, 0.52, 0.1, 25, 14, 1.8, 0, 0.12, 0.02],
    [9.75, -0.5, 0.3, 34, 0, 2, 0, 0.11, 0.03],
    [10.8, 0.5, 0.17, 30, 0, 2, 0, 0.11, 0.03],
    [11.4, 0.42, 0.035, 25, 0, 2.1, 0, 0.1, 0.0],
    [11.95, 0.26, 0.03, 23, 0, 2.1, 0, 0.1, 0.0],
    [12.7, -0.36, 0.3, 42, 0, 2.4, 0, 0.11, 0.03],
    [TOTAL, -0.44, 0.3, 42, 0, 2.4, 0, 0.11, 0.03],
  ];
  const tall = wide.map((k) => {
    const t = [...k];
    t[3] *= k[4] < -14 ? 1.75 : k[0] > 10.8 && k[0] < 12.2 ? 2.12 : 1.86;
    t[7] = 0;
    t[8] = -0.17;
    return t;
  });
  // the free space between the words on the left and the list on the right
  const room = { k: 1, x: 0.1 };
  const measure = () => {
    const c = $('caps');
    const l = $('ticks');
    const a = c.offsetLeft + c.offsetWidth + 16;
    const b = l.offsetWidth ? l.offsetLeft - 14 : st.w - 14;
    cv.style.setProperty('--m', a + 'px');
    room.x = (a + b) / 2 / st.w - 0.5;
    room.k = Math.max(0.9, 0.86 / ((b - a) / st.h));
  };
  const slopes = new Map();
  const slope = (A) => {
    if (slopes.has(A)) return slopes.get(A);
    const d = A.slice(1).map((b, i) => b.map((v, j) => (v - A[i][j]) / (b[0] - A[i][0])));
    const m = A.map((k, i) => k.map((_, j) => {
      if (!i || i === A.length - 1) return 0;
      const [a, b] = [d[i - 1][j], d[i][j]];
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    }));
    slopes.set(A, m);
    return m;
  };
  const keyAt = (p) => {
    const A = st.w / st.h < 0.95 ? tall : wide;
    p = clamp(p, A[0][0], TOTAL);
    const m = slope(A);
    let i = 0;
    while (i < A.length - 2 && p > A[i + 1][0]) i++;
    const h = A[i + 1][0] - A[i][0];
    const u = (p - A[i][0]) / h;
    const [u2, u3] = [u * u, u * u * u];
    const out = A[i].map((v, j) => (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * h * m[i][j] + (3 * u2 - 2 * u3) * A[i + 1][j] + (u3 - u2) * h * m[i + 1][j]);
    if (A === wide) (out[3] *= room.k), (out[7] = room.x);
    return out;
  };
  // the opening picture's camera, written the same way
  const R0 = 16.5;
  const start = [0, CAM.yaw, 0, R0, CAM.x - Math.sin(CAM.yaw) * R0, CAM.y, CAM.z - Math.cos(CAM.yaw) * R0];
  const lens = (p, k) => {
    // [scale x, scale y, move x, move y] of the projection
    const s = [F / (st.w / st.h), F, -2 * k[7], 2 * k[8]];
    const u = smooth((p - 0.72) / 0.75);
    if (u >= 1) return s;
    const a = H.place;
    const f = 1 / Math.tan((CAM.fov * Math.PI) / 360);
    const [kx, ky] = [a.w / st.w, a.h / st.h];
    const ox = (2 * a.x) / st.w - 1 + kx;
    const oy = 1 - (2 * a.y) / st.h - ky;
    const h = [(f / PIC) * kx, f * ky, ((2 * CAM.sx) / PIC) * kx - ox, 2 * CAM.sy * ky - oy];
    return h.map((v, i) => lerp(v, s[i], u));
  };
  function aim(p, dt) {
    const k = keyAt(p);
    const u = smooth((p - 0.72) / 0.75);
    if (u < 1) start.forEach((v, i) => i && (k[i] = i === 3 ? Math.exp(lerp(Math.log(v), Math.log(k[3]), u)) : lerp(v, k[i], u)));
    mouse.sx = lerp(mouse.sx, mouse.x, damp(dt, 3));
    mouse.sy = lerp(mouse.sy, mouse.y, damp(dt, 3));
    turn.v = lerp(turn.v, turn.to, damp(dt, 8));
    const free = u * (1 - smooth((k[2] - 0.8) / 0.4));
    const yaw = k[1] + (calm ? 0 : mouse.sx * 0.05 * free) + turn.v * free;
    const pitch = Math.max(0.012, k[2] - (calm ? 0 : mouse.sy * 0.025 * free));
    const [cp, sp] = [Math.cos(u < 0.001 ? 0 : pitch), Math.sin(u < 0.001 ? 0 : pitch)];
    st.camera.position.set(k[4] + Math.sin(yaw) * cp * k[3], k[5] + sp * k[3], k[6] + Math.cos(yaw) * cp * k[3]);
    st.camera.up.set(0, 1, 0);
    st.camera.lookAt(k[4], k[5], k[6]);
    st.camera.updateProjectionMatrix();
    const e = st.camera.projectionMatrix.elements;
    [e[0], e[5], e[8], e[9]] = lens(p, k);
    st.camera.projectionMatrixInverse.copy(st.camera.projectionMatrix).invert();
    st.camera.updateMatrixWorld();
  }

  /* ---- what the stall looks like at p ---- */
  const plane = new T.Plane(new T.Vector3(1, 0, 0), 99);
  const paper = new T.Color('#fbfbf9');
  const studio = new T.Color('#eceef2');
  const night = new T.Color('#11141c');
  const bg = new T.Color();
  let look = 'draw';
  function pose(p) {
    const { cost, cut, trial, move, install, show, after } = STEPS;
    const parts = S.parts;
    let env = 0.95;
    let lit = 0;
    look = 'draw';
    plane.normal.set(1, 0, 0);
    plane.constant = 99;
    lineUniforms.reveal.value = 1;
    lineUniforms.width.value = 1.6;
    lineUniforms.alpha.value = 1;
    S.root.visible = true;
    for (const a of parts) a.group.visible = true, a.group.position.copy(a.home), a.group.scale.setScalar(1);

    // drawing: rubbed out after the opening picture, drawn again as a plan, then filled in
    if (p < cost[0]) {
      const out = 1 - smooth((p - 0.95) / 0.5);
      const again = smooth((p - 2.25) / 0.75);
      lineUniforms.reveal.value = p < 1.6 ? out : again;
      S.root.visible = p < 1.6 ? out > 0.01 : again > 0.005;
      // a floor plan has no roof: header, lights and letters join when the view tips over
      const roof = smooth((p - 3.12) / 0.3);
      if (p > 1.6) for (const k of ['ring', 'halo', 'spots', 'letters', 'glow']) S.part(k).group.visible = roof > 0.02, (S.part(k).group.position.y += (1 - roof) * 1.5);
      const sweep = smooth((p - 3.45) / 0.8);
      plane.constant = sweep > 0 ? -lerp(5.6, -5.6, sweep) : -99;
      plane.normal.set(1, 0, 0);
      if (sweep >= 1) look = null;
      lit = smooth((p - 3.95) / 0.35) * 0.55;
    } else if (p < cut[0] + 0.15) {
      look = null;
      lit = 0.55 * (1 - smooth((p - cost[0]) / 0.4));
      const k = smooth((p - cost[0] - 0.05) / 0.55);
      const gone = smooth((p - cut[0] + 0.12) / 0.25);
      for (const a of parts) {
        const d = APART[a.key] || [0, 0, 0];
        a.group.position.add(new T.Vector3(...d).multiplyScalar(k + gone * 0.5));
        a.group.visible = a.key !== 'glow' && gone < 0.98;
        a.group.scale.setScalar(1 - gone * 0.999 || 0.001);
      }
    } else if (p < trial[0]) S.root.visible = false;
    else if (p < move[0] + 0.02) {
      // put together once at the factory: bare boards first, then paint and fittings
      const u = (p - trial[0]) / (trial[1] - trial[0]);
      const paint = smooth((u - 0.5) / 0.28);
      look = paint >= 1 ? null : 'ply';
      plane.normal.set(-1, 0, 0);
      plane.constant = lerp(-5.8, 5.8, paint);
      const raw = ['deck', 'frame', 'walls', 'room', 'ring', 'posts', 'tower', 'counter'];
      for (const a of parts) {
        const i = raw.indexOf(a.key);
        const t = i >= 0 ? ease((u - 0.02 - i * 0.045) / 0.16) : ease((u - 0.72 - (ORDER.indexOf(a.key) - 7) * 0.012) / 0.12);
        a.group.visible = t > 0.01 && a.key !== 'glow';
        a.group.position.y += (1 - t) * (i === 0 ? 0.6 : 2.6);
      }
    } else if (p < install[0] - 0.25) {
      look = null;
      const u = (p - move[0]) / (move[1] - move[0]);
      for (const a of parts) {
        const f = PHASE[a.key];
        const t = smooth((u - 0.02 - (6 - f) * 0.035) / 0.2);
        const to = K.crates[f].home;
        a.group.visible = t < 0.97 && a.key !== 'glow';
        a.group.position.lerp(new T.Vector3(12.2 + to.x, to.y, 0.6), t);
        a.group.position.y += Math.sin(t * Math.PI) * 1.6;
        a.group.scale.setScalar(Math.max(0.02, 1 - t * 0.93));
      }
      S.root.visible = parts.some((a) => a.group.visible);
    } else if (p < show[0]) {
      look = null;
      const u = (p - install[0] - 0.02) / (install[1] - install[0] - 0.18);
      for (const a of parts) {
        const i = ORDER.indexOf(a.key);
        const t = ease((u - 0.02 - PHASE[a.key] * 0.125 - (i % 3) * 0.012) / 0.13);
        a.group.visible = t > 0.01 && a.key !== 'glow';
        a.group.position.y += (1 - t) * (a.key === 'deck' ? 0.8 : 3.2);
      }
    } else {
      look = null;
      const on = smooth((p - show[0] - 0.02) / 0.4) * (1 - smooth((p - after[0] + 0.05) / 0.35));
      lit = on;
      env = lerp(0.95, 0.24, on);
      const k = smooth((p - after[0] - 0.25) / 0.6);
      for (const a of parts) a.group.position.add(new T.Vector3(...(APART[a.key] || [0, 0, 0])).multiplyScalar(k)), a.key === 'glow' && (a.group.visible = on > 0.01);
    }

    // surroundings
    P.fade(smooth((p - 1.15) / 0.35) * (1 - smooth((p - 3.05) / 0.3)));
    const near = smooth((p - 5.5) / 0.25) * (1 - smooth((p - 6.84) / 0.2));
    if (near) R.get();
    R.fade(near * smooth(R.shown));
    if (R.visible) {
      const u = (p - cut[0]) / (cut[1] - cut[0]);
      R.cut(clamp((u - 0.2) / 0.5), smooth((u - 0.74) / 0.2));
    }
    const here = smooth((p - 8.1) / 0.25) * (1 - smooth((p - 9.25) / 0.15));
    if (here) K.get();
    K.fade(here * smooth(K.shown));
    if (K.visible) {
      const u = (p - move[0]) / (move[1] - move[0]);
      K.load(clamp((u - 0.12) / 0.36), smooth((u - 0.5) / 0.15));
      K.drive(Math.pow(clamp((u - 0.75) / 0.25), 1.8) * 18);
    }
    N.fade(smooth((p - 9.25) / 0.35));

    // light
    const dark = clamp((0.95 - env) / 0.71);
    S.lights(lit, look === null ? 0.35 + 0.65 * Math.max(lit, 0.5) : 0.7);
    lamps.forEach((l) => (l.intensity = l.userData.full * dark));
    S.mats.letter.emissive.set(live.colour);
    S.mats.letter.emissiveIntensity = 0.9 * dark;
    st.scene.environmentIntensity = around.environmentIntensity = env;
    st.key.intensity = 1.5 * lerp(1, 0.12, dark);
    sun.intensity = 1.4 * lerp(1, 0.1, dark);
    pool.material.opacity = 0.42 * dark;
    bg.copy(paper).lerp(studio, smooth((p - 3.4) / 0.8)).lerp(night, dark);
    pin.style.backgroundColor = '#' + bg.getHexString();
    pin.classList.toggle('dark', dark > 0.5);
  }

  /* ---- everything outside the canvas ---- */
  const lift = $('lobby');
  let was = -2;
  function page(p) {
    // opening picture: the drawing covers it, then the live drawing takes over
    const over = p > 0.98;
    H.scroll(clamp(p / 0.55));
    lift.style.visibility = over ? 'hidden' : 'visible';
    // fully covered by the drawing: stop painting the photo-real picture
    $('pic').style.display = p > 0.56 ? 'none' : '';
    lift.style.opacity = 1 - smooth((p - 0.7) / 0.22);
    cv.style.visibility = p > 0.5 ? 'visible' : 'hidden';
    cv.classList.toggle('soft', p > 1.15);
    const text = 1 - smooth((p - 0.08) / 0.3);
    $('hero').style.opacity = text;
    $('hero').style.visibility = text < 0.01 ? 'hidden' : 'visible';
    let now = -1;
    caps.forEach((d, i) => {
      const [a, b] = STEPS[keys[i]];
      const last = i === caps.length - 1;
      const k = clamp((p - a) / 0.14) * (last ? 1 : clamp((b - p) / 0.1));
      d.style.opacity = k;
      d.style.visibility = k > 0.01 ? 'visible' : 'hidden';
      if (p >= a && (p < b || last)) now = i;
    });
    const list = smooth((p - STEPS.brief[0]) / 0.2);
    $('ticks').style.opacity = list;
    $('ticks').style.visibility = list > 0.01 ? 'visible' : 'hidden';
    if (now !== was) {
      was = now;
      ticks.forEach((b, i) => (i === now ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
      // on a phone the list is a row: keep the current step in the middle
      const row = $('ticks');
      const b = ticks[now];
      if (b && row.scrollWidth > row.clientWidth) row.scrollTo({ left: b.parentElement.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' });
    }
    $('b').classList.toggle('instory', p > 0.5 && p < TOTAL - 0.05);
    $('bar').style.transform = `scaleX(${clamp((p - 1.25) / (TOTAL - 1.25))})`;
    if (p < STEPS.design[0] || p > STEPS.cost[1]) $('stamp').classList.remove('on');
  }
  function labels(p) {
    const put = [];
    for (const t of tags) {
      const k = clamp((p - t.from) / 0.1) * clamp((t.to - p) / 0.08);
      if (k < 0.01) {
        if (t.on) (t.d.style.visibility = 'hidden'), (t.on = false);
        continue;
      }
      const s = st.project(t.pos());
      // labels never sit on each other or run off the picture
      if (!t.w) [t.w, t.h] = [t.d.offsetWidth, t.d.offsetHeight];
      s.x = clamp(s.x, t.w / 2 + 6, st.w - t.w / 2 - 6);
      let tries = 40;
      for (let i = 0; i < put.length && tries--; i++) {
        const o = put[i];
        if (Math.abs(o.x - s.x) < (o.w + t.w) / 2 + 5 && Math.abs(o.y - s.y) < (o.h + t.h) / 2 + 4) (s.y = o.y + (o.h + t.h) / 2 + 5), (i = -1);
      }
      put.push({ x: s.x, y: s.y, w: t.w, h: t.h });
      t.d.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px) translate(-50%,-50%)`;
      t.d.style.opacity = k;
      t.d.style.visibility = 'visible';
      t.on = true;
    }
  }

  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  const turn = { v: 0, to: 0 };
  let clock = 0;
  const read = () => {
    const r = sec.getBoundingClientRect();
    return toStory((-r.top / r.height) * (SCREENS + 1));
  };
  let p = read();
  const walk = follower(p);
  let warm = 0;
  st.frame = (dt, t) => {
    const target = read();
    if (p === target && p < 0.45 && warm > 3) {
      page(p);
      return false;
    }
    warm++;
    if (calm || Math.abs(p - target) > 3) walk.jump((p = target));
    else p = walk.step(target, dt);
    for (const g of [R, K]) if (g.ready && g.shown < 1) g.shown = calm ? 1 : Math.min(1, g.shown + dt / 0.4);
    page(p);
    pose(warm === 1 ? 7.45 : warm < 3 ? 4.4 : p); // the first frames prepare every material
    aim(p, dt);
    labels(p);
    clock += dt;
    const moving = !calm && clock > 0.09 && p > 3.6 && look !== 'draw' && S.root.visible && S.part('screen').group.visible;
    if (moving) (clock = 0), S.paint(t);
    // nothing moved: keep the last picture
    const c = st.camera.position;
    const now = [p, c.x, c.y, c.z, R.shown, K.shown].map((v) => v.toFixed(4)).join();
    still = now === sig ? still + 1 : 0; // the shadow on the floor comes one picture late
    const same = still > 1 && !moving && warm > 6;
    sig = now;
    return !same;
  };
  let sig = '';
  let still = 0;
  onLive(() => ((sig = ''), (lay = null)));
  R.onready = K.onready = () => (sig = '');
  st.onresize = () => (measure(), tags.forEach((t) => (t.w = 0)));
  measure();
  // with the stall out of sight only the surroundings are drawn, once its shadow has gone
  let away = 0;
  let lay = null;
  let rest = 0;
  st.render = () => {
    st.floor.visible = S.root.visible;
    away = S.root.visible ? 0 : away + 1;
    // the stall's soft shadow is worked out again only while its parts move
    const spots = S.root.visible ? S.parts.map(({ group: g }) => (g.visible ? [g.position.x, g.position.y, g.position.z, g.scale.x].map((v) => v.toFixed(3)).join() : '')).join('|') : '';
    rest = spots === lay ? rest + 1 : 0;
    lay = spots;
    st.steady = rest > 1;
    renderLooks(st, { plane, other: look, behind: around, alone: away > 3 });
  };

  /* ---- the machine and the truck are made ready long before they are needed: nothing stutters when they appear ---- */
  const pause = () => new Promise((r) => setTimeout(r, 30));
  const high = new T.Plane(new T.Vector3(0, 1, 0), 1e4);
  const prepare = async (g) => {
    const r = st.renderer;
    const meshes = [];
    g.traverse((o) => o.material && meshes.push(o));
    if (r.extensions.has('KHR_parallel_shader_compile')) await Promise.race([r.compileAsync(g, st.camera, around), new Promise((f) => setTimeout(f, 5000))]).catch(() => {});
    // pictures, one at a time
    const pics = new Set();
    g.traverse((o) => o.material && [o.material].flat().forEach((m) => [m.map, m.alphaMap, m.lightMap, ...(m.userData.pics || [])].forEach((t) => t && pics.add(t))));
    const sent = new Map();
    const send = async () => {
      for (const t of pics) if (t.version && sent.get(t) !== t.version) sent.set(t, t.version), r.initTexture(t), await pause();
    };
    for (let i = 0; i < 60 && [...pics].some((t) => !t.version); i++) await send(), await pause();
    await send();
    // shapes: a few at a time, drawn once into a single pixel
    while (meshes.length) {
      const few = new Set(meshes.splice(0, 6));
      const was = [];
      const show = (o, v) => (was.push([o, o.visible]), (o.visible = v));
      around.children.forEach((o) => show(o, o === g || !!o.isLight));
      g.traverse((o) => o !== g && show(o, !o.material || few.has(o)));
      r.setScissorTest(true), r.setScissor(0, 0, 1, 1);
      r.clippingPlanes = [high];
      r.shadowMap.autoUpdate = false;
      st.camera.layers.enableAll();
      r.render(around, st.camera);
      // once more as it is after fading in: solid, no longer see-through
      const firm = [...few].flatMap((o) => o.material).filter((m) => m.transparent && m.userData.t === false);
      firm.forEach((m) => (m.transparent = false));
      r.render(around, st.camera);
      firm.forEach((m) => (m.transparent = true));
      st.camera.layers.set(0);
      r.shadowMap.autoUpdate = true;
      r.setScissorTest(false);
      was.forEach(([o, v]) => (o.visible = v));
      if (st.visible && p > 0.44) st.render();
      await pause();
    }
    sig = '';
  };
  for (const g of [R, K]) (g.shown = 0), (g.onbuilt = () => prepare(g).catch(console.warn).then(() => ((g.ready = true), (sig = ''), g === K && prepare(N).catch(console.warn))));

  // look round the stall by dragging
  let drag = null;
  cv.addEventListener('pointerdown', (e) => (drag = { x: e.clientX, from: turn.to }));
  addEventListener('pointermove', (e) => {
    if (drag) turn.to = clamp(drag.from - (e.clientX - drag.x) * 0.006, -1.1, 1.1);
    if (e.pointerType === 'touch') return;
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = (e.clientY / innerHeight) * 2 - 1;
  });
  for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => (drag = null));
  addEventListener('scroll', () => !drag && (turn.to *= 0.9), { passive: true });
  return st;
}
