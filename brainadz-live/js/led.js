// LED lab: walk from the far side of the street to a single lamp, and compare two pitches side by side.
import { ledMaterial, cabinet, applyExplode, box, M, T } from './models.js';
import { Stage, feedTexture, lerp, clamp, damp, smooth, calm } from './stage.js';
import { Feed, live } from './content.js';
import { PITCHES } from './data.js';
import { $, el, press, enquire } from './ui.js';

export function led() {
  const sec = $('led');
  const st = new Stage($('c-led'), { fov: 34, shadows: false, dpr: 2 });
  st.scene.environmentIntensity = 0.5;
  st.key.intensity = 0.9;
  const S = { place: 'in', view: 'wall', a: 1.5, b: 4, walk: 0.13, night: false, nits: 5500, size: { in: [6, 5], out: [8, 5] } };
  const CAB = { in: [0.64, 0.48], out: [0.96, 0.96] };
  const FAR = { in: 24, out: 60 };
  const NEAR = 0.011;

  let feed;
  let tex;
  let wall;
  let mirror;
  let W = 1;
  let H = 1;
  let base = 0.6;
  const world = new T.Group();
  const cabs = new T.Group();
  st.scene.add(world, cabs);
  let cab = null;
  let labels = [];

  const std = (c, r = 0.9, m = 0) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  // rendered building fronts, each picture 26 × 24 m
  const loader = new T.TextureLoader();
  const fronts = {};
  const front = (kind, day, w, h, slide = 0) => {
    const key = kind + (day ? '-day' : '-night');
    fronts[key] ||= loader.load(`img/street/${key}.webp`);
    const t = fronts[key].clone();
    t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.MirroredRepeatWrapping;
    t.anisotropy = 8;
    t.repeat.set(w / 26, h / 24);
    t.offset.x = 0.5 - w / 52 + slide;
    return t;
  };
  // asphalt and paving: fine grain, plus joints for the pavement
  const ground = (tone, spread, joints) => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    const im = x.createImageData(256, 256);
    let s = 7;
    for (let i = 0; i < im.data.length; i += 4) {
      s = (s * 16807) % 2147483647;
      const v = tone + ((s % 100) / 100 - 0.5) * spread;
      im.data.set([v, v, v * 1.02, 255], i);
    }
    x.putImageData(im, 0, 0);
    if (joints) {
      x.fillStyle = `rgba(0,0,0,.28)`;
      for (let i = 0; i < 4; i++) {
        x.fillRect(0, i * 64, 256, 1.5);
        x.fillRect(i * 64, 0, 1.5, 256);
      }
    }
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };

  function clear(g) {
    g.traverse((o) => o.geometry?.dispose());
    g.clear();
  }
  const put = (o, x, y, z) => (o.position.set(x, y, z), world.add(o), o);
  const flat = (w, h, color, map) => new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color, map: map || null }));

  function rebuild() {
    clear(world);
    clear(cabs);
    const out = S.place === 'out';
    const [cw, ch] = CAB[S.place];
    const [nx, ny] = S.size[S.place];
    W = cw * nx;
    H = ch * ny;
    base = out ? 4.2 : 0.55;
    const asp = W / H;
    const px = asp > 1 ? [1280, Math.round(1280 / asp)] : [Math.round(1000 * asp), 1000];
    tex?.dispose();
    feed = new Feed(px[0], px[1], () => ({ tpl: 'festival', headline: live.brand, offer: live.headline }));
    tex = feedTexture(feed.canvas);
    const mat = ledMaterial(tex, 1, 1);
    mat.uniforms.split.value = 0.5;
    wall = put(new T.Mesh(new T.PlaneGeometry(W, H), mat), 0, base + H / 2, 0);
    if (out) {
      const day = !S.night;
      const building = (kind, w, h, d, x, z, slide) => {
        const f = new T.MeshBasicMaterial({ map: front(kind, day, w, h, slide) });
        const e = new T.MeshBasicMaterial({ map: front(kind, day, d, h, slide), color: day ? '#b4bac6' : '#ffffff' });
        const r = new T.MeshBasicMaterial({ color: '#555a63' });
        return put(new T.Mesh(new T.BoxGeometry(w, h, d), [e, e, r, r, f, f]), x, h / 2, z - d / 2);
      };
      building('glass', W + 6.5, base + H + 9.2, 9, 0, -0.35, 0);
      building('stone', 15.6, 16.5, 10, -(W / 2 + 13), -3, 0);
      building('stone', 18.2, 26.4, 12, W / 2 + 14.5, -6, 0.1);
      building('glass', 16, 44, 10, -(W / 2 + 24), -26, 0.2);
      building('glass', 18, 34, 10, W / 2 + 34, -20, 0.4);
      put(box(W + 0.4, H + 0.4, 0.34, M.black), 0, base + H / 2, -0.18);
      const rt = ground(day ? 104 : 34, day ? 34 : 14);
      rt.repeat.set(66, 20);
      const road = put(flat(200, 60, '#ffffff', rt), 0, 0, 25);
      road.rotation.x = -Math.PI / 2;
      const wt = ground(day ? 186 : 58, 16, true);
      wt.repeat.set(83, 2.5);
      const walk = put(flat(200, 6, '#ffffff', wt), 0, 0.02, 2.5);
      walk.rotation.x = -Math.PI / 2;
      put(box(200, 0.14, 0.2, new T.MeshBasicMaterial({ color: day ? '#a4a6aa' : '#33353b' })), 0, 0, 5.6);
      for (let i = -9; i <= 9; i++) {
        const l = put(flat(2.4, 0.18, day ? '#f3f3f3' : '#8f93a0'), i * 5, 0.03, 12);
        l.rotation.x = -Math.PI / 2;
      }
      st.renderer.setClearColor(0, 0);
    } else {
      const gc = document.createElement('canvas');
      gc.width = gc.height = 256;
      const gx = gc.getContext('2d');
      const gr = gx.createRadialGradient(128, 170, 10, 128, 170, 130);
      gr.addColorStop(0, '#6a5548');
      gr.addColorStop(0.55, '#3a3438');
      gr.addColorStop(1, '#1b1d27');
      gx.fillStyle = gr;
      gx.fillRect(0, 0, 256, 256);
      const gt = new T.CanvasTexture(gc);
      gt.colorSpace = T.SRGBColorSpace;
      put(flat(18, 7, '#ffffff', gt), 0, 3.5, -0.12);
      put(box(W + 0.05, H + 0.05, 0.08, M.black), 0, base + H / 2, -0.045);
      for (const s of [-1, 1]) {
        const side = put(flat(24, 7, '#14161e'), s * 8, 3.5, 12);
        side.rotation.y = -s * (Math.PI / 2);
        for (let i = 0; i < 4; i++) {
          const lamp = put(flat(0.08, 5, '#ffd9a0'), s * 7.98, 3.2, 2 + i * 4);
          lamp.rotation.y = -s * (Math.PI / 2);
        }
      }
      const ceil = put(flat(26, 40, '#12141b'), 0, 7, 12);
      ceil.rotation.x = Math.PI / 2;
      for (let i = -1; i <= 1; i++) {
        const l = put(flat(0.12, 22, '#fff1d6'), i * 4.4, 6.98, 11);
        l.rotation.x = Math.PI / 2;
      }
      // polished floor: a mirrored wall seen through dark glass
      mirror = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide, toneMapped: false }));
      mirror.scale.y = -1;
      put(mirror, 0, -(base + H / 2), 0);
      const fl = put(new T.Mesh(new T.PlaneGeometry(26, 40), new T.MeshBasicMaterial({ color: '#0d0f15', transparent: true, opacity: 0.86 })), 0, 0, 18);
      fl.rotation.x = -Math.PI / 2;
    }
    // the cabinet for the second view
    const mods = out ? [3, 6] : [2, 3];
    const p = S.a;
    cab = cabinet({
      w: cw, h: ch, cols: mods[0], rows: mods[1], outdoor: out, reach: out ? 1.5 : 1,
      material: (i, j) => {
        const m = ledMaterial(tex, Math.round((cw / mods[0]) * 1000 / p), Math.round((ch / mods[1]) * 1000 / p));
        m.uniforms.sub.value.set(0.25 + (i / mods[0]) * 0.5, 0.25 + (j / mods[1]) * 0.5, 0.5 / mods[0], 0.5 / mods[1]);
        return m;
      },
    });
    cab.root.scale.setScalar(out ? 0.56 : 1);
    cabs.add(cab.root);
    applyExplode(cab, 0);
    $('llabels').replaceChildren();
    labels = cab.parts.map((q) => {
      const s = el('span', { textContent: q.name });
      $('llabels').append(s);
      return s;
    });
    $('cabnotes').replaceChildren(...cab.parts.map((q) => el('p', {}, el('b', { textContent: q.name }), q.note)));
    grids();
    feed.draw(0);
    tex.needsUpdate = true;
    sync();
  }
  function grids() {
    const u = wall.material.uniforms;
    u.grid.value.set(Math.round((W * 1000) / S.a), Math.round((H * 1000) / S.a));
    u.gridB.value.set(Math.round((W * 1000) / S.b), Math.round((H * 1000) / S.b));
  }

  const dist = (w = S.walk) => FAR[S.place] * Math.pow(NEAR / FAR[S.place], w);
  const say = (d) => (d >= 10 ? Math.round(d) + ' m away' : d >= 1 ? d.toFixed(1) + ' m away' : Math.max(1, Math.round(d * 100)) + ' cm away');
  function verdict(p, d) {
    const arc = ((p / 1000 / d) * 180 * 60) / Math.PI;
    const s = arc < 1 ? 'Perfectly smooth' : arc < 2.4 ? 'Smooth to most people' : arc < 7 ? 'You can see the dots' : arc < 60 ? 'All dots' : 'One lamp at a time';
    const res = `${Math.round((W * 1000) / p).toLocaleString('en-IN')} × ${Math.round((H * 1000) / p).toLocaleString('en-IN')}\nBest from ${p} m`;
    return [`P${p}: ${s}`, res];
  }
  function sync() {
    const d = dist();
    $('walkv').textContent = say(d);
    for (const [id, p] of [['va', S.a], ['vb', S.b]]) {
      const [a, b] = verdict(p, d);
      $(id).replaceChildren(el('b', { textContent: a }), b);
    }
    for (const [id, k] of [['pa', 'a'], ['pb', 'b']]) {
      press($(id), (b) => +b.dataset.p === S[k]);
      for (const b of $(id).children) b.disabled = S.place === 'out' && +b.dataset.p < 2.5;
    }
    $('lw').querySelector('b').textContent = W.toFixed(2) + ' m';
    $('lh').querySelector('b').textContent = H.toFixed(2) + ' m';
    press($('lplace'), (b) => b.dataset.v === S.place);
    press($('lview'), (b) => b.dataset.v === S.view);
    sec.dataset.place = S.place;
    const cabv = S.view === 'cab';
    $('leddock').hidden = cabv;
    $('cabnotes').hidden = !cabv;
    $('ledtitle').textContent = cabv ? `Inside an ${S.place === 'out' ? 'outdoor' : 'indoor'} LED cabinet` : 'Walk towards an LED wall';
    $('ledsay').textContent = cabv
      ? 'Every LED wall is made of cabinets like this one. Drag to turn it.'
      : 'P2 means the dots are 2 mm apart. The closer people stand, the smaller the pitch you need. Slide to walk in, all the way to a single lamp.';
    sec.style.setProperty('--near', cabv ? 0 : Math.max(S.place === 'out' ? 0.85 : 0, clamp(1.5 - d / Math.max(W, H))));
    const day = S.place === 'out' && !S.night;
    sec.style.background = cabv ? '#1c1f29' : S.place === 'in' ? '#0b0c10' : day ? 'linear-gradient(#5b8fc4,#c9dbe8 58%,#dfe6ea)' : 'linear-gradient(#070a14,#1d2437 62%)';
    $('sky').textContent = S.night ? 'Switch to day' : 'Switch to night';
    $('nitl').textContent = `${S.nits.toLocaleString('en-IN')} nits`;
  }

  for (const [id, k] of [['pa', 'a'], ['pb', 'b']])
    PITCHES.forEach((p) => {
      const b = el('button', { type: 'button', textContent: 'P' + p, onclick: () => ((S[k] = p), k === 'a' ? rebuild() : (grids(), sync())) });
      b.dataset.p = p;
      b.style.setProperty('--s', p * 3.4 + 'px');
      $(id).append(b);
    });
  $('walk').addEventListener('input', (e) => ((S.walk = e.target.value / 1000), sync()));
  $('nits').addEventListener('input', (e) => ((S.nits = +e.target.value), sync()));
  $('sky').onclick = () => ((S.night = !S.night), rebuild());
  $('lplace').onclick = (e) => {
    const v = e.target.dataset.v;
    if (!v || v === S.place) return;
    S.place = v;
    [S.a, S.b] = v === 'out' ? [3, 6] : [1.5, 4];
    S.walk = v === 'out' ? 0.075 : 0.13;
    $('walk').value = S.walk * 1000;
    rebuild();
  };
  let openAt = 0;
  $('lview').onclick = (e) => {
    const v = e.target.dataset.v;
    if (!v) return;
    S.view = v;
    openAt = st.t;
    sync();
    st.resize();
  };
  for (const [id, i, lo, hi] of [['lw', 0, 3, 16], ['lh', 1, 2, 9]]) {
    const [less, more] = $(id).querySelectorAll('button');
    const step = (d) => () => {
      const s = S.size[S.place];
      s[i] = clamp(s[i] + d, lo, S.place === 'in' && i ? 11 : hi);
      rebuild();
    };
    less.onclick = step(-1);
    more.onclick = step(1);
  }
  $('ledq').onclick = () => {
    enquire(`LED wall P${S.a}, ${S.place === 'in' ? 'indoor' : 'outdoor'}, ${W.toFixed(2)} × ${H.toFixed(2)} m`);
  };
  let yaw = 0.7;
  let yawTo = 0.7;
  let drag = null;
  st.canvas.addEventListener('pointerdown', (e) => (drag = [e.clientX, yawTo]));
  addEventListener('pointermove', (e) => drag && S.view === 'cab' && (yawTo = drag[1] - (e.clientX - drag[0]) * 0.008));
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => (drag = null));

  let d = 24;
  let fr = 0;
  let gain = 1;
  let ex = 0;
  const v = new T.Vector3();
  st.frame = (dt, t) => {
    if (fr++ % 2 === 0) {
      feed.draw(t);
      tex.needsUpdate = true;
    }
    const cabv = S.view === 'cab';
    world.visible = !cabv;
    cabs.visible = cabv;
    const small = innerWidth <= 900;
    const dock = small ? 0 : (cabv ? $('cabnotes') : $('leddock')).offsetHeight;
    if (!cabv) {
      d = Math.exp(lerp(Math.log(d), Math.log(dist()), calm ? 1 : damp(dt, 5)));
      const k = smooth(d / (Math.max(W, H) * 1.3));
      const cy = base + H / 2;
      // up close, look at the ring of petals so the lamps keep changing colour
      const ring = Math.min(W, H) * 0.455;
      const fy = lerp(cy + ring, cy, smooth(d / (H * 0.8)));
      const eye = lerp(fy, S.place === 'out' ? 1.7 : 1.62, k);
      const yw = 0.2 * k;
      st.camera.near = Math.max(0.002, d * 0.04);
      st.camera.far = d + 120;
      st.camera.position.set(Math.sin(yw) * d, eye, Math.cos(yw) * d);
      st.camera.lookAt(0, fy, 0);
      if (S.place === 'out' && !S.night) gain = lerp(gain, 0.3 + 0.75 * Math.pow(S.nits / 6000, 0.8), 0.15);
      else gain = lerp(gain, S.place === 'out' ? 0.75 + 0.3 * (S.nits / 6000) : 1, 0.15);
      wall.material.uniforms.gain.value = gain;
      labels.forEach((s) => (s.style.opacity = 0));
    } else {
      const f = Math.tan((st.camera.fov * Math.PI) / 360);
      const visH = (st.h - dock - (small ? 0 : 150)) / st.h;
      const D = Math.max(0.78 / (f * visH) * 0.62, 1.12 / (f * st.camera.aspect) * 0.72);
      ex = lerp(ex, smooth((st.t - openAt - 0.4) / 1.4), calm ? 1 : damp(dt, 6));
      applyExplode(cab, ex);
      if (!drag && !calm) yawTo += Math.sin(t * 0.5) * dt * 0.09;
      yaw = lerp(yaw, yawTo, damp(dt, 6));
      st.camera.near = 0.05;
      st.camera.far = 60;
      st.camera.position.set(Math.sin(yaw) * D, 0.2, Math.cos(yaw) * D);
      st.camera.lookAt(0, 0, 0);
    }
    st.camera.setViewOffset(st.w, st.h, cabv && !small ? -st.w * 0.09 : 0, dock / 2 - (small ? 0 : cabv ? 45 : S.place === 'in' ? 55 : 30), st.w, st.h);
    st.camera.updateProjectionMatrix();
    if (cabv) {
      st.camera.updateMatrixWorld();
      const [cw, ch] = CAB[S.place];
      const used = [];
      const oy = small ? st.canvas.offsetTop : 0;
      labels.forEach((s, i) => {
        const p = cab.parts[i];
        p.obj.getWorldPosition(v);
        const inner = p.key === 'receiver' || p.key === 'power';
        const low = i % 2 === 1 && !inner;
        v.y += (inner ? -0.1 : low ? -ch / 2 : ch / 2) * cab.root.scale.y;
        const q = st.project(v);
        const lw = s.offsetWidth;
        const x = clamp(q.x - lw / 2, 8, st.w - lw - 8);
        let y = q.y + (inner ? 30 : low ? 14 : -42);
        for (let k = 0; k < 10 && used.some((u) => Math.abs(u.y - y) < 31 && x < u.x + u.w + 6 && x + lw + 6 > u.x); k++) y += inner || low ? 33 : -33;
        used.push({ x, y, w: lw });
        s.style.transform = `translate(${x}px,${y + oy}px)`;
        s.style.opacity = ex > 0.7 ? 1 : 0;
      });
    }
  };
  rebuild();
  return { S, rebuild, st, sync };
}
