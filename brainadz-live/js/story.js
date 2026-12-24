// Opening scene: the line-up, then one standee taken apart as you scroll.
import { build, applyExplode, T } from './models.js';
import { Stage, feedTexture, lerp, clamp, smooth, damp, calm } from './stage.js';
import { Feed, onLive, mix, RED } from './content.js';
import { OrderApp, WayApp, BoardApp } from './apps.js';
import { $, el, go } from './ui.js';
import { byId } from './data.js';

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
  const app = (A) => {
    const a = new A();
    const tex = feedTexture(a.canvas);
    jobs.push({ run: (t) => a.render(t), tex });
    return tex;
  };
  const welcome = feed(540, 960, { tpl: 'welcome' });
  const offer = feed(432, 768, { tpl: 'offer' });
  const menu = feed(432, 768, { tpl: 'menu' });
  const film = feed(1024, 576, { tpl: 'ribbon' });
  const fest = feed(432, 768, { tpl: 'festival' });

  // line-up
  const crowd = [];
  const put = (id, opts, x, z, ry) => {
    const m = build(id, opts);
    applyExplode(m, 0);
    m.root.position.set(x, 0, z);
    m.root.rotation.y = ry;
    m.root.userData.pid = id;
    m.home = [x, z];
    st.scene.add(m.root);
    crowd.push(m);
    return m;
  };
  const K = put('floor', { inch: 55, touch: true, finish: 'silver', map: welcome }, 0, 0, 0);
  put('led', { inch: 138, pitch: 2.5, map: film }, 1.75, -3.1, -0.12);
  put('aframe', { inch: 43, map: offer, finish: 'black' }, -0.92, 0.55, 0.32);
  put('order', { inch: 32, map: app(OrderApp) }, 1.02, 0.28, -0.18);
  put('dmodel', { inch: 43, map: app(WayApp), finish: 'white' }, 2.0, 0.75, -0.42);
  put('charging', { inch: 43, map: fest }, 2.0, -0.75, -0.3);
  put('board', { inch: 65, map: app(BoardApp) }, 3.15, -1.35, -0.4);
  put('table', { inch: 21, map: menu }, -0.42, 1.55, 0.15);
  const others = crowd.slice(1);
  jobs.forEach((j) => (j.run(0), (j.tex.needsUpdate = true)));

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
    [0, -0.16, 0.055, 9.3, 0.85, 1.12, 0, 0.25, 0.02],
    [0.35, -0.16, 0.055, 9, 0.85, 1.12, 0, 0.25, 0.02],
    [1.4, 0.02, 0.03, 5.6, 0, 1.02, 0, 0.16, 0.035],
    [START, 0.3, 0.05, 5.8, 0, 1.02, 0.1, 0.14, 0.035],
    [START + 1.2, 0.82, 0.09, 6.4, 0, 1.02, 0.25, 0.12, 0.035],
    [START + 4.2, 0.98, 0.09, 6.4, 0, 1.02, 0.18, 0.12, 0.035],
    [START + 5 * EACH + 0.4, 2.45, 0.13, 5.2, 0, 1.06, -0.16, 0.15, 0],
    [END - 0.1, 2.62, 0.13, 3.6, 0, 1.2, -0.2, 0.16, 0],
    [END + 0.55, 6.6, 0.04, 5.2, 0, 1.02, 0, 0.16, 0],
    [TOTAL, 6.6, 0.04, 5.2, 0, 1.02, 0, 0.16, 0],
  ];
  const tall = wide.map((k) => [...k]);
  tall.forEach((k, i) => {
    k[3] *= i < 2 ? 1.02 : 1.42;
    if (i < 2) {
      k[1] = -0.05;
      k[4] = 0.15;
      k[7] = 0.02;
      k[8] = 0.25;
    } else {
      k[7] = 0;
      k[8] = -0.12;
    }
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
  let white = -1;
  let burst = 0;
  onLive(() => (burst = jobs.length));

  function layout() {
    const w = smooth((p - 0.55) / 0.75);
    if (w !== white) {
      white = w;
      pin.style.background = mix(RED, '#ffffff', w);
      st.floor.material.opacity = lerp(0.34, 0.17, w);
    }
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
    // the others walk off
    const out = smooth((p - 0.45) / 1.05);
    for (const m of others) {
      m.root.visible = out < 0.995;
      const s = m.home[0] >= 0.3 ? 1 : -1;
      m.root.position.set(m.home[0] + s * out * 6, 0, m.home[1] - out * 1.5);
    }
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
    const many = p < 1.5 ? jobs.length : 1;
    if (many === 1 && near++ % 2 && !burst) return;
    for (let i = 0; i < n; i++) {
      const j = jobs[turn++ % many];
      j.run(t);
      j.tex.needsUpdate = true;
      burst = Math.max(0, burst - 1);
    }
  };

  // pointer
  const cv = st.canvas;
  const tip = $('storytip');
  const owner = (e) => {
    if (p > 0.5) return null;
    let o = st.pick(e, crowd.map((m) => m.root))?.object;
    while (o && !o.userData.pid) o = o.parent;
    return o;
  };
  pin.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = (e.clientY / innerHeight) * 2 - 1;
    const o = e.target === cv ? owner(e) : null;
    cv.style.cursor = o ? 'pointer' : '';
    tip.style.opacity = o ? 1 : 0;
    if (o) {
      tip.textContent = byId(o.userData.pid).name;
      const r = pin.getBoundingClientRect();
      tip.style.transform = `translate(${Math.min(e.clientX + 16, r.width - 210)}px,${e.clientY - r.top - 44}px)`;
    }
  });
  cv.addEventListener('click', (e) => {
    const o = owner(e);
    if (o) {
      pickProduct(o.userData.pid);
      go('displays');
    }
  });
  return st;
}
