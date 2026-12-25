// LED lab: walk from the far side of the street to a single lamp, and compare two pitches side by side.
import { ledMaterial, cabinet, applyExplode, box, M, T } from './models.js';
import { Stage, feedTexture, lerp, clamp, damp, smooth, calm } from './stage.js';
import { Feed } from './content.js';
import { PITCHES } from './data.js';
import { $, el, press, enquire } from './ui.js';

export function led() {
  const sec = $('led');
  const st = new Stage($('c-led'), { fov: 34, shadows: false, dpr: 2 });
  st.scene.environmentIntensity = 0.5;
  st.key.intensity = 0.9;
  const S = { place: 'in', view: 'wall', a: 2.5, b: 4, walk: 0.2, wx: 'sun', nits: 5500, size: { in: [6, 5], out: [8, 5] } };
  const CAB = { in: [0.64, 0.48], out: [0.96, 0.96] };
  const FAR = { in: 14, out: 40 };
  const START = { in: 8, out: 18 }; // from here the whole wall is in view
  const NEAR = 0.025;
  const BEND = 2.4; // gives the last few metres most of the slider

  let feed;
  let tex;
  let wall;
  let mirror;
  let rain;
  let dust;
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
    fronts[key] ||= loader.load(`img/street/${key}.webp`, () => S.place === 'out' && rebuild());
    if (!fronts[key].image) return null;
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

  // falling rain as short streaks, moved in the shader
  function rainfall() {
    const n = 1500;
    const p = new Float32Array(n * 6);
    const e = new Float32Array(n * 2);
    let s = 11;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      const q = [(r() - 0.5) * 34, r() * 15, 0.3 + Math.pow(r(), 1.4) * 20];
      p.set([...q, ...q], i * 6);
      e.set([0, 1], i * 2);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(p, 3));
    g.setAttribute('e', new T.BufferAttribute(e, 1));
    const m = new T.ShaderMaterial({
      uniforms: { t: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: 'attribute float e; uniform float t; varying float a; void main(){ vec3 p=position; float v=8.5+fract(p.x*7.3)*3.; p.y=mod(p.y-t*v,15.)+e*.34; p.x+=e*.03; a=mix(.05,.42,e); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }',
      fragmentShader: 'varying float a; void main(){ gl_FragColor=vec4(.82,.88,.95,a); }',
    });
    const o = new T.LineSegments(g, m);
    o.frustumCulled = false;
    return o;
  }
  // dust carried across the street by the wind
  function drift() {
    const n = 1600;
    const p = new Float32Array(n * 3);
    let s = 23;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) p.set([(r() - 0.5) * 34, r() * r() * 10, 0.2 + r() * 20], i * 3);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(p, 3));
    const m = new T.ShaderMaterial({
      uniforms: { t: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: 'uniform float t; varying float a; void main(){ vec3 p=position; float v=1.6+fract(p.z*5.1)*2.4; p.x=mod(p.x+17.+t*v,34.)-17.; p.y+=sin(t*1.3+p.z*3.)*.18; vec4 q=modelViewMatrix*vec4(p,1.); a=.3+.45*fract(p.z*9.7); gl_Position=projectionMatrix*q; gl_PointSize=clamp(64./-q.z,2.,30.); }',
      fragmentShader: 'varying float a; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(.86,.72,.52,a*smoothstep(.5,.05,d)); }',
    });
    const o = new T.Points(g, m);
    o.frustumCulled = false;
    return o;
  }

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
    feed = new Feed(px[0], px[1], { tpl: 'compare' });
    tex = feedTexture(feed.canvas);
    const mat = ledMaterial(tex, 1, 1);
    rain = dust = mirror = null;
    st.scene.fog = out && S.wx === 'dust' ? new T.Fog('#c9a873', -4, 46) : null;
    wall = put(new T.Mesh(new T.PlaneGeometry(W, H), mat), 0, base + H / 2, 0);
    if (out) {
      const day = S.wx !== 'night';
      const wet = S.wx === 'rain';
      const shade = wet ? '#8d97a3' : '#ffffff';
      const building = (kind, w, h, d, x, z, slide) => {
        const pic = (wide, tint) => {
          const map = front(kind, day, wide, h, slide);
          return new T.MeshBasicMaterial({ map, color: map ? tint : day ? '#8d95a1' : '#1a1d27' });
        };
        const f = pic(w, shade);
        const e = pic(d, wet ? '#6a727d' : day ? '#b4bac6' : '#ffffff');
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
      const road = put(flat(200, 60, wet ? '#5d646d' : '#ffffff', rt), 0, 0, 25);
      road.rotation.x = -Math.PI / 2;
      const wt = ground(day ? 186 : 58, 16, true);
      wt.repeat.set(83, 2.5);
      const walk = put(flat(200, 6, wet ? '#78808a' : '#ffffff', wt), 0, 0.02, 2.5);
      walk.rotation.x = -Math.PI / 2;
      put(box(200, 0.14, 0.2, new T.MeshBasicMaterial({ color: day ? '#a4a6aa' : '#33353b' })), 0, 0, 5.6);
      for (let i = -9; i <= 9; i++) {
        const l = put(flat(2.4, 0.18, day ? '#f3f3f3' : '#8f93a0'), i * 5, 0.03, 12);
        l.rotation.x = -Math.PI / 2;
      }
      if (wet || !day) {
        // the wall's own light on the wet street
        mirror = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide, toneMapped: false }));
        mirror.scale.y = -1;
        put(mirror, 0, -(base + H / 2), 0);
        for (const m of [road, walk]) {
          m.material.transparent = true;
          m.material.opacity = wet ? 0.74 : 0.92;
        }
      }
      if (wet) rain = put(rainfall(), 0, 0, 0);
      if (S.wx === 'dust') dust = put(drift(), 0, 0, 0);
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
    makeCab(cw, ch, mods, out);
    feed.draw(0);
    tex.needsUpdate = true;
    sync();
  }
  function makeCab(cw, ch, mods, out) {
    clear(cabs);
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
  }
  const dist = (w = S.walk) => NEAR + (FAR[S.place] - NEAR) * Math.pow(1 - w, BEND);
  const at = (d) => 1 - Math.pow(clamp((d - NEAR) / (FAR[S.place] - NEAR)), 1 / BEND);
  const metres = (d) => (d >= 10 ? Math.round(d) + ' m' : d >= 1 ? +d.toFixed(1) + ' m' : Math.max(1, Math.round(d * 100)) + ' cm');
  // what a person sees at distance d: k 2 perfectly smooth, 1 clear, 0 too close
  function view(p, d) {
    const r = d / p;
    if (r >= 3.4) return [2, 'Perfectly smooth', 'The eye cannot find a single dot.'];
    if (r >= 0.995) return [1, 'Clear', 'Photos and text look right from here.'];
    if (r >= 0.6) return [0, 'Too close', 'Edges look rough and small letters start to break up.'];
    if (r >= 0.2) return [0, 'Too close', 'You see the dots before you see the picture.'];
    if (d > 0.12) return [0, 'Far too close', 'Only dots. The picture is gone.'];
    return [0, 'At the lamps', `Red, green and blue lights, ${p} mm apart.`];
  }
  function sync() {
    const d = dist();
    const out = S.place === 'out';
    $('walkv').textContent = metres(d);
    const seen = [];
    for (const [k, card, tag, lane] of [['a', 'va', 'ha', 'la'], ['b', 'vb', 'hb', 'lb']]) {
      const p = S[k];
      const [ok, word, say] = view(p, d);
      seen.push(ok);
      const nx = Math.round((W * 1000) / p);
      const ny = Math.round((H * 1000) / p);
      $(card).dataset.ok = $(tag).dataset.ok = ok ? 1 : 0;
      $(card).replaceChildren(el('b', { textContent: word }), say);
      $(tag).replaceChildren(el('b', { textContent: 'P' + p }), el('span', { textContent: ok ? word : `${word}. Best from ${p} m` }));
      $(card + 'd').textContent = `View from ${p} m or more. ${nx.toLocaleString('en-IN')} × ${ny.toLocaleString('en-IN')} dots, ${(nx * ny / 1e6).toFixed(2)} million in all.`;
      $(card + 'q').textContent = `Enquire about P${p}`;
      // the lane under the slider: clear up to the viewing distance, then too close
      $(lane).style.setProperty('--at', at(p) * 100 + '%');
      $(lane).firstChild.textContent = `P${p} from ${p} m`;
      $(lane).lastChild.textContent = 'Too close';
    }
    const [lo, hi] = [Math.min(S.a, S.b), Math.max(S.a, S.b)];
    const ok = (p) => view(p, d)[0] > 0;
    const far = metres(d);
    $('ledwhat').textContent = lo === hi ? `Both sides are P${lo}. Pick a different size on one side to compare.`
      : ok(hi) && view(hi, d)[0] === 2 ? `From ${far} nobody can tell P${lo} from P${hi}. Walk closer to see the difference.`
        : ok(hi) ? `From ${far} both look right. P${hi} is enough if nobody stands closer than ${hi} m.`
          : ok(lo) ? `At ${far} you are inside the viewing distance of P${hi}, so its picture breaks into dots. P${lo} still looks right. If people will stand here, choose P${lo}.`
            : `At ${far} you are too close for both. Step back to ${lo} m for P${lo}, or ${hi} m for P${hi}.`;
    const back = ok(lo) ? hi : lo;
    $('ledback').hidden = ok(hi);
    $('ledback').textContent = `Step back to ${back} m`;
    $('ledback').onclick = () => go(back * 1.02);
    for (const [id, k] of [['pa', 'a'], ['pb', 'b']]) {
      press($(id), (b) => +b.dataset.p === S[k]);
      for (const b of $(id).children) b.disabled = out && +b.dataset.p < 2.5;
    }
    $('lw').querySelector('b').textContent = W.toFixed(2) + ' m';
    $('lh').querySelector('b').textContent = H.toFixed(2) + ' m';
    press($('lplace'), (b) => b.dataset.v === S.place);
    press($('lview'), (b) => b.dataset.v === S.view);
    press($('lwx'), (b) => b.dataset.v === S.wx);
    sec.dataset.place = S.place;
    sec.dataset.view = S.view;
    sec.dataset.wx = out ? S.wx : '';
    const cabv = S.view === 'cab';
    $('leddock').hidden = cabv;
    $('cabnotes').hidden = !cabv;
    $('ledtitle').textContent = cabv ? `Inside an ${out ? 'outdoor' : 'indoor'} LED cabinet` : 'How close will people stand?';
    $('ledsay').textContent = cabv
      ? `Every LED wall is made of cabinets like this one, and a video processor feeds them all. ${out ? 'Outdoor cabinets are IP65 and resist sun, dust and rain. ' : ''}Drag to turn it.`
      : 'P2.5 means the dots are 2.5 mm apart, and the picture looks right from about 2.5 metres. Come closer than that and it breaks into dots. Compare two walls and walk in.';
    $('wxsay').textContent = { sun: 'Bright enough to read in full sun, up to 6,000 nits.', night: 'Turns down at night, so it is easy on the eyes.', rain: 'Rain resistant. The picture keeps playing in a downpour.', dust: 'Dust resistant, for dry and windy streets.' }[S.wx];
    $('ledfar').textContent = out ? 'Across the street' : 'Back of the room';
    $('nitl').textContent = `${S.nits.toLocaleString('en-IN')} nits`;
  }
  let glide = 0;
  // walks to a distance instead of jumping there
  function go(d) {
    cancelAnimationFrame(glide);
    const from = S.walk;
    const to = at(d);
    const t0 = performance.now();
    const ms = calm ? 1 : 1100;
    const step = (now) => {
      const k = smooth((now - t0) / ms);
      S.walk = lerp(from, to, k);
      $('walk').value = S.walk * 1000;
      sync();
      if (k < 1) glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  }

  for (const [id, k] of [['pa', 'a'], ['pb', 'b']])
    PITCHES.forEach((p) => {
      const b = el('button', { type: 'button', textContent: 'P' + p, onclick: () => ((S[k] = p), touched(), k === 'a' ? rebuild() : sync()) });
      b.dataset.p = p;
      b.style.setProperty('--s', p * 3.4 + 'px');
      $(id).append(b);
    });
  let used = false;
  const touched = () => (used = true);
  $('walk').addEventListener('input', (e) => {
    touched();
    cancelAnimationFrame(glide);
    S.walk = e.target.value / 1000;
    sync();
  });
  $('nits').addEventListener('input', (e) => ((S.nits = +e.target.value), sync()));
  $('lwx').onclick = (e) => {
    const v = e.target.dataset.v;
    if (!v || v === S.wx) return;
    S.wx = v;
    touched();
    rebuild();
    if (dist() < 14) go(START.out); // far enough back to see the weather
  };
  $('lplace').onclick = (e) => {
    const v = e.target.dataset.v;
    if (!v || v === S.place) return;
    touched();
    cancelAnimationFrame(glide);
    S.place = v;
    [S.a, S.b] = v === 'out' ? [3, 6] : [2.5, 4];
    S.walk = at(START[v]);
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
  for (const k of ['a', 'b']) $(`v${k}q`).onclick = () => enquire(`LED wall P${S[k]}, ${S.place === 'in' ? 'indoor' : 'outdoor'}, ${W.toFixed(2)} × ${H.toFixed(2)} m`);
  // the first time it is seen, it walks from the back of the room to where the two walls part ways
  new IntersectionObserver((es, o) => {
    if (!es.some((e) => e.isIntersecting)) return;
    o.disconnect();
    if (!calm) setTimeout(() => !used && S.view === 'wall' && walkIn(), 900);
  }, { threshold: 0.55 }).observe(st.canvas);
  function walkIn() {
    const from = S.walk;
    const to = at(3);
    const t0 = performance.now();
    const step = (now) => {
      if (used) return;
      const k = smooth((now - t0) / 4200);
      S.walk = lerp(from, to, k);
      $('walk').value = S.walk * 1000;
      sync();
      if (k < 1) glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  }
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
    if (rain) rain.material.uniforms.t.value = calm ? 0 : t;
    if (dust) dust.material.uniforms.t.value = calm ? 0 : t;
    if (!cabv) {
      d = Math.exp(lerp(Math.log(d), Math.log(dist()), calm ? 1 : damp(dt, 6)));
      if (S.place === 'out' && S.wx !== 'night') gain = lerp(gain, 0.3 + 0.75 * Math.pow((S.wx === 'sun' ? S.nits : 5500) / 6000, 0.8), 0.15);
      else gain = lerp(gain, 1, 0.15);
      wall.material.uniforms.gain.value = gain;
      labels.forEach((s) => (s.style.opacity = 0));
    } else {
      const f = Math.tan((st.camera.fov * Math.PI) / 360);
      st.camera.fov = 34;
      const visH = 0.82;
      const D = Math.max(0.78 / (f * visH) * 0.54, 1.12 / (f * st.camera.aspect) * 0.72);
      ex = lerp(ex, smooth((st.t - openAt - 0.4) / 1.4), calm ? 1 : damp(dt, 6));
      applyExplode(cab, ex);
      if (!drag && !calm) yawTo += Math.sin(t * 0.5) * dt * 0.09;
      yaw = lerp(yaw, yawTo, damp(dt, 6));
      st.camera.near = 0.05;
      st.camera.far = 60;
      st.camera.position.set(Math.sin(yaw) * D, 0.2, Math.cos(yaw) * D);
      st.camera.lookAt(0, 0, 0);
    }
    if (cabv) {
      st.camera.aspect = st.w / st.h;
      st.camera.updateProjectionMatrix();
      st.camera.updateMatrixWorld();
      const [cw, ch] = CAB[S.place];
      const used = [];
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
        s.style.transform = `translate(${x}px,${y}px)`;
        s.style.opacity = ex > 0.7 ? 1 : 0;
      });
    }
  };
  // two walls, one distance: the scene is drawn twice, side by side, or one above the other on a phone
  const paint = st.render.bind(st);
  st.render = () => {
    const r = st.renderer;
    if (S.view === 'cab' || !wall) {
      r.setScissorTest(false);
      r.setViewport(0, 0, st.w, st.h);
      return paint();
    }
    const stack = st.w < 700;
    sec.dataset.stack = stack ? 1 : 0;
    const vw = stack ? st.w : st.w / 2;
    const strip = stack ? 40 : 48; // room for the name of each wall above its picture
    const vh = (stack ? st.h / 2 : st.h) - strip;
    const cam = st.camera;
    const near = START[S.place];
    // the whole wall fits from the starting distance; closer in, the eye settles on one part of the picture
    const fit = 2 * Math.atan(Math.max((W * 0.58) / (vw / vh), H * 0.62) / near);
    const k = smooth((d - 2.4) / (near - 2.4));
    cam.fov = lerp(lerp(34, 11, smooth((d - 0.04) / 1.2)), clamp((fit * 180) / Math.PI, 20, 62), k);
    cam.aspect = vw / vh;
    cam.near = Math.max(0.002, d * 0.04);
    cam.far = d + 120;
    const wide = W > H * 1.05;
    // small print next to the photo: where the two walls differ most
    const px = lerp(W * (wide ? -0.25 : 0), 0, k);
    const py = lerp(base + H * (wide ? 0.29 : 0.56), base + H / 2, k);
    const yw = 0.1 * k;
    cam.position.set(px + Math.sin(yw) * d, lerp(py, S.place === 'out' ? 1.7 : 1.62, k), Math.cos(yw) * d);
    cam.lookAt(px, py, 0);
    cam.updateProjectionMatrix();
    r.setScissorTest(true);
    const u = wall.material.uniforms;
    [S.a, S.b].forEach((p, i) => {
      const x = stack ? 0 : i * vw;
      const y = stack ? (1 - i) * (vh + strip) : 0;
      r.setViewport(x, y, vw, vh);
      r.setScissor(x, y, vw, vh);
      u.grid.value.set(Math.round((W * 1000) / p), Math.round((H * 1000) / p));
      u.arc.value = (p / d) * 3.4377;
      paint();
    });
  };
  S.walk = at(START.in);
  $('walk').value = S.walk * 1000;
  rebuild();
  return { S, rebuild, st, sync, go, at };
}
