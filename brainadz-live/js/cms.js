// The CMS demo: a small café with six screens, a studio form, a clock and an internet cable.
import { build, applyExplode, ledMaterial, person, box, plate, M, T } from './models.js';
import { Stage, feedTexture, lerp, clamp, damp, smooth, calm } from './stage.js';
import { Feed, live, setLive, onLive, TEMPLATE_NAMES, templates, ARTS } from './content.js';
import { $, el, press, dots, arts, photo } from './ui.js';

const PARTS = [['all', 'All day', 0, 24], ['breakfast', 'Breakfast', 6, 11], ['lunch', 'Lunch', 11, 16], ['evening', 'Evening', 16, 24]];

export function cms() {
  const st = new Stage($('c-cms'), { fov: 22, floor: 0.0 });
  st.shadowBox(5.5);
  st.key.position.set(-4, 8, 6);
  const std = (c, r = 0.85) => new T.MeshStandardMaterial({ color: c, roughness: r });
  const put = (o, x, y, z, ry = 0) => (o.position.set(x, y, z), (o.rotation.y = ry), st.scene.add(o), o);

  /* ---- designs already on the screens ---- */
  const base = (o) => ({ tpl: 'offer', headline: 'Iced latte', offer: '₹180', art: 'latte', colour: '#c82026', image: null, ...o });
  const first = {
    all: base({ tpl: 'menu' }),
    breakfast: base({ headline: 'Masala dosa', offer: '₹140', art: 'dosa', colour: '#f7b01b' }),
    lunch: base({ headline: 'Lunch thali', offer: '₹220', art: 'thali', colour: '#0f8a5f' }),
    evening: base({ headline: 'Paneer burger', offer: '₹160', art: 'burger', colour: '#e8562a' }),
  };

  /* ---- café ---- */
  put(plate(7.4, 5.6, 0.2, 0.25, std('#d3b48c')), 0, -0.1, 0).rotation.x = -Math.PI / 2;
  const wallM = std('#f5f1ea');
  const back = put(box(7.2, 2.9, 0.12, wallM), 0, 1.45, -2.66);
  const side = put(box(0.12, 2.9, 5.2, std('#c82026', 0.8)), -3.6, 1.45, -0.1);
  back.receiveShadow = side.receiveShadow = true;
  back.castShadow = side.castShadow = false;
  for (let i = 0; i < 24; i++) put(box(0.05, 0.95, 0.05, std('#a8784a')), -0.55 + i * 0.1, 0.475, -1.27);
  put(box(2.5, 0.95, 0.6, std('#c08e5c')), 0.6, 0.475, -1.6);
  put(box(2.66, 0.06, 0.8, M.white), 0.6, 0.98, -1.58);
  // machine and cups on the counter
  put(box(0.5, 0.42, 0.36, M.steel), 1.35, 1.22, -1.62);
  put(box(0.42, 0.05, 0.3, M.black), 1.35, 1.46, -1.62);
  for (let i = 0; i < 4; i++) {
    const cup = new T.Mesh(new T.CylinderGeometry(0.045, 0.035, 0.09, 18), M.white);
    put(cup, 0.1 + i * 0.13, 1.055, -1.42);
  }
  // window on the side wall
  const sky = new T.MeshBasicMaterial({ color: '#bfe2ff' });
  put(new T.Mesh(new T.PlaneGeometry(2.2, 1.4), sky), -3.53, 1.6, 0.9, Math.PI / 2);
  for (const z of [-0.2, 0.9, 2]) put(box(0.05, 1.46, 0.05, M.white), -3.5, 1.6, z);
  for (const y of [0.88, 2.32]) put(box(0.05, 0.05, 2.25, M.white), -3.5, y, 0.9);
  // lamps
  const bulb = new T.MeshBasicMaterial({ color: '#ffe3a6' });
  for (const x of [-0.2, 0.6, 1.4]) {
    put(new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 0.6), M.black), x, 2.62, -1.5);
    put(new T.Mesh(new T.ConeGeometry(0.17, 0.18, 28, 1, true), M.black), x, 2.27, -1.5);
    put(new T.Mesh(new T.SphereGeometry(0.06, 16, 12), bulb), x, 2.2, -1.5);
  }
  put(person('#233e85', 1.72), 0.35, 0, -2.2);
  put(person('#8d9097', 1.68), 1.85, 0, -0.45, 0.6);
  put(person('#6e737e', 1.6), -1.05, 0, 0.75, -0.5);
  for (const [x, z] of [[-2.55, 1.05], [-1.55, 1.75]]) {
    const stool = new T.Mesh(new T.CylinderGeometry(0.19, 0.19, 0.06, 28), M.red);
    stool.castShadow = true;
    put(stool, x, 0.47, z);
    put(new T.Mesh(new T.CylinderGeometry(0.02, 0.02, 0.46), M.dark), x, 0.23, z);
    put(new T.Mesh(new T.CylinderGeometry(0.14, 0.14, 0.02, 24), M.dark), x, 0.01, z);
  }

  /* ---- six screens ---- */
  const screens = [];
  const add = (id, name, w, h, make, tip) => {
    const s = { id, name, slots: { ...first }, phase: 'play', prog: 1, plays: 40 + Math.floor(Math.random() * 50), on: true };
    s.feed = new Feed(w, h, () => current(s));
    s.tex = feedTexture(s.feed.canvas);
    s.obj = make(s.tex);
    s.obj.traverse((o) => (o.userData.screen = s));
    s.tip = new T.Vector3(...tip);
    screens.push(s);
    return s;
  };
  const model = (id, o, x, z, ry) => (map) => {
    const m = build(id, { ...o, map });
    applyExplode(m, 0);
    return put(m.root, x, 0, z, ry);
  };
  add('menu', 'Menu boards', 1280, 480, (map) => {
    const g = new T.Group();
    const mt = new T.MeshBasicMaterial({ map, toneMapped: false });
    for (let i = 0; i < 3; i++) {
      g.add(Object.assign(box(0.98, 1.08, 0.05, M.black), { name: 'f' }));
      g.children.at(-1).position.set((i - 1) * 1.0, 0, 0);
      const geo = new T.PlaneGeometry(0.95, 1.05);
      const uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / 3);
      const p = new T.Mesh(geo, mt);
      p.position.set((i - 1) * 1.0, 0, 0.027);
      g.add(p);
    }
    return put(g, 0.6, 2.05, -2.56);
  }, [0.6, 2.7, -2.5]).slots = { ...first, breakfast: first.all, lunch: first.all, evening: first.all };
  add('led', 'LED sign', 960, 400, (map) => {
    const g = new T.Group();
    g.add(box(2.1, 0.92, 0.1, M.black));
    const p = new T.Mesh(new T.PlaneGeometry(2.04, 0.85), ledMaterial(map, 510, 212));
    p.position.z = 0.052;
    g.add(p);
    return put(g, -3.48, 1.98, -1.42, Math.PI / 2);
  }, [-3.4, 2.55, -1.42]);
  add('order', 'Ordering kiosk', 405, 720, model('order', { inch: 32 }, 2.55, -1.25, -0.25), [2.55, 1.85, -1.25]);
  add('floor', 'Floor standee', 405, 720, model('floor', { inch: 55, touch: false, finish: 'silver' }, 2.45, 1.75, -0.3), [2.45, 2.15, 1.75]);
  add('aframe', 'A-frame at the door', 405, 720, model('aframe', { inch: 43 }, 0.45, 2.0, 0.1), [0.45, 1.62, 2.0]);
  add('table', 'Tabletop', 405, 720, model('table', { inch: 21 }, -2.05, 1.3, 0.35), [-2.05, 1.42, 1.3]);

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

  /* ---- loop ---- */
  let yaw = 0.42;
  let yawTo = 0.42;
  let drag = null;
  const cv = st.canvas;
  cv.addEventListener('pointerdown', (e) => (drag = { x: e.clientX, y0: yawTo, m: 0 }));
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    drag.m = Math.max(drag.m, Math.abs(e.clientX - drag.x));
    yawTo = clamp(drag.y0 - (e.clientX - drag.x) * 0.005, 0.02, 1.15);
  });
  addEventListener('pointercancel', () => (drag = null));
  addEventListener('pointerup', (e) => {
    if (drag && drag.m < 6 && e.target === cv) {
      const s = st.pick(e, st.scene.children)?.object.userData.screen;
      if (s) pick(s);
    }
    drag = null;
  });
  const skies = [[6, '#ffc58f', 1.1], [8, '#bfe2ff', 1.9], [16, '#bfe2ff', 2.1], [18.4, '#ff9d6b', 1.2], [20, '#1a2450', 0.42], [24, '#101735', 0.36]];
  const col = new T.Color();
  let turn = 0;
  let fr = 0;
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
        s.feed.start = st.t + 1.7;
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
  st.frame = (dt, t) => {
    fr++;
    advance(dt, performance.now());
    const s = screens[turn++ % screens.length];
    s.feed.draw(t);
    s.tex.needsUpdate = true;
    // daylight
    let i = 0;
    while (i < skies.length - 2 && hour > skies[i + 1][0]) i++;
    const k = clamp((hour - skies[i][0]) / (skies[i + 1][0] - skies[i][0]));
    col.set(skies[i][1]).lerp(new T.Color(skies[i + 1][1]), k);
    sky.color.lerp(col, 0.12);
    const li = lerp(skies[i][2], skies[i + 1][2], k);
    st.key.intensity = lerp(st.key.intensity, li, 0.12);
    st.scene.environmentIntensity = lerp(st.scene.environmentIntensity, 0.16 + li * 0.17, 0.12);
    yaw = lerp(yaw, yawTo + (calm || drag ? 0 : Math.sin(t * 0.25) * 0.05), damp(dt, 5));
    const f = Math.tan((st.camera.fov * Math.PI) / 360);
    const asp = st.w / st.h;
    const R = Math.max(3.15 / f, 4.8 / (f * asp));
    const pitch = 0.36;
    st.camera.position.set(Math.sin(yaw) * Math.cos(pitch) * R, 1.0 + Math.sin(pitch) * R, Math.cos(yaw) * Math.cos(pitch) * R);
    st.camera.lookAt(-0.2, 1.0, 0);
    st.camera.setViewOffset(st.w, st.h, 0, st.w < 520 ? 60 : 26, st.w, st.h);
    st.camera.updateMatrixWorld();
    const used = [];
    for (const q of screens) {
      const p = st.project(q.tip);
      const lw = q.tag.offsetWidth;
      const lh = q.tag.offsetHeight + 4;
      const x = clamp(p.x - lw / 2, 6, st.w - lw - 6);
      let y = Math.max(8, p.y - 36);
      // a crowded label steps up until it is clear of the others
      for (let n = 0; n < 6; n++) {
        const o = used.find((u) => Math.abs(u.y - y) < lh && x < u.x + u.w + 5 && x + lw + 5 > u.x);
        if (!o) break;
        y = o.y - lh;
      }
      used.push({ x, y, w: lw });
      q.tag.style.transform = `translate(${x}px,${y}px)`;
      q.tag.style.opacity = 1;
    }
  };
  setHour(780);
  count();
  preview();
  screens.forEach((s) => (s.feed.draw(3), (s.tex.needsUpdate = true)));
  return { screens, st };
}
