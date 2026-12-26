// The lights of a planned stall: warm, white or dim. One rig, three settings.
// Spotlights aim at what stands on the floor, products first.
import * as T from '../vendor/three.module.min.js';
import { BY } from './kit.js';

export const LIGHTS = {
  warm: {
    name: 'Warm', note: 'About 3000 K, like a hotel lobby', words: 'warm white, about 3000 K', paper: '#f8f2e8',
    lamp: '#ffd09a', led: '#ffd6a0', sky: ['#80776b', '#ffe6c8', '#ffecd4', '#ffdcb4'], env: 0.9, key: ['#ffe2bd', 1.6], spot: 14, wash: 0.42, strip: 0.8, glow: 0.5, print: 0.38, screen: 0.88, exposure: 1.08, hall: ['#d9d0c4', '#e9e3da', '#d8cfc2'], spill: 0.03, bloom: 0.5, own: 24, cone: 0.1, halo: 0.55,
  },
  white: {
    name: 'White', note: 'About 4000 K, like daylight', words: 'white, about 4000 K', paper: '#fbfbf9',
    lamp: '#f3f6ff', led: '#f6f9ff', sky: ['#878c94', '#ffffff', '#fdfdff', '#eef4ff'], env: 0.92, key: ['#ffffff', 1.75], spot: 10, wash: 0.3, strip: 0.6, glow: 0.35, print: 0.36, screen: 0.86, exposure: 1.12, hall: ['#dadee3', '#e8eaed', '#d3d6da'], spill: 0, bloom: 0.4, own: 24, cone: 0.07, halo: 0.45,
  },
  dim: {
    name: 'Dim', note: 'Lamps low, spotlights on the products', words: 'dim, with spotlights on the products', paper: '#1b202d',
    lamp: '#ffdcb2', led: '#ffd9ae', sky: ['#1a1e28', '#ffe2bd', '#a9b4cc', '#8fa4d6'], env: 0.3, key: ['#c5d2f2', 0.24], spot: 30, wash: 0.85, strip: 1.1, glow: 2.4, print: 0.85, screen: 1.05, exposure: 1.08, hall: ['#0d1017', '#171b25', '#161a23'], spill: 0.22, bloom: 0.9, own: 30, cone: 0.2, halo: 1.3,
  },
};
export const LIGHT_KEYS = ['white', 'warm', 'dim']; // the order in plan codes: add new ones at the end

// what each light does to what is on this stall, in plain words
export function effects(light, plan, colour) {
  const c = new T.Color(colour);
  const h = c.getHSL({ h: 0, s: 0, l: 0 });
  const tone = h.s < 0.12 ? 'grey' : h.h < 0.12 || h.h > 0.92 ? 'red' : h.h < 0.2 ? 'yellow' : h.h < 0.45 ? 'green' : h.h < 0.72 ? 'blue' : 'purple';
  const wood = ['mix', 'slat'].includes(plan.wall) || plan.floor === 'oak' || plan.head === 'oak';
  const pale = ['white', 'mix'].includes(plan.wall);
  const steel = plan.items.some((t) => BY[t.k].set === 'show' || /^(gear|valve|bearing|phones|bottles|boxes)1$/.test(t.k));
  const screens = plan.items.some((t) => BY[t.k].set === 'screen') || plan.tower;
  const green = plan.wall === 'moss' || plan.floor === 'grass' || plan.items.some((t) => ['greenwall', 'plant', 'planter', 'ficus1', 'snake1', 'leaves1', 'vase1'].includes(t.k));
  const say = {
    warm: {
      Walls: pale ? 'White turns to cream. Wood glows and shows its grain.' : plan.wall === 'moss' ? 'The green goes softer and more olive.' : plan.wall === 'dark' ? 'Dark walls look brown rather than black.' : 'The colour looks deeper.',
      Floor: { oak: 'Wood looks golden.', stone: 'Dark tile looks softer.', white: 'White turns to cream.', grass: 'Grass looks a little yellow.', grey: 'Grey carpet looks beige.', brand: 'The carpet looks deeper.' }[plan.floor],
      Products: 'Steel gets a golden shine. Food, fabric, leather and wood look their best.',
      'Your colour': { red: 'Reds look rich and a little orange.', yellow: 'Yellows look full and strong.', green: 'Greens lose some freshness.', blue: 'Blues lose strength and look greyer.', purple: 'Purples lean to red.', grey: 'Greys and white look creamy.' }[tone],
      Screens: 'Pictures look cooler than the room around them.',
      Visitors: 'Feels calm and friendly. People sit down and stay longer.',
    },
    white: {
      Walls: pale ? 'White stays white, so prints and letters stand out.' : plan.wall === 'moss' ? 'The green looks fresh.' : 'The finish looks as it does on the sample.',
      Floor: { oak: 'Wood looks lighter and more even.', stone: 'Tile looks clean, with sharp reflections.', white: 'Stays bright. Marks show sooner.', grass: 'Grass looks fresh.', grey: 'Grey stays neutral.', brand: 'The carpet matches your brand colour.' }[plan.floor],
      Products: 'Steel, machines and medical goods look crisp. Small print is easy to read.',
      'Your colour': 'Closest to your brand book.',
      Screens: 'Easy to read, though the bright room takes away some contrast.',
      Visitors: 'Feels open and awake. Good for busy stalls and quick demos.',
    },
    dim: {
      Walls: pale ? 'White walls fall back to grey between the spotlights.' : 'The walls almost disappear, so the lit parts come forward.',
      Floor: 'The floor goes dark, with pools of light in front of the products.',
      Products: 'Each product stands in its own light, with strong highlights and shadows.',
      'Your colour': 'Strong where a lamp hits it, dark elsewhere. Lit letters read best.',
      Screens: 'The brightest thing on the stall. Best for films and launches.',
      Visitors: 'Feels like a show. Add light where people read or sign.',
    },
  }[light];
  if (!wood && light === 'warm' && pale) say.Walls = 'White turns to cream.';
  if (!steel) delete say.Products;
  if (!screens) delete say.Screens;
  if (green && light !== 'dim') say.Plants = light === 'warm' ? 'Leaves look a little yellow.' : 'Leaves look fresh and green.';
  return Object.entries(say);
}

// the room that polished things mirror
function room([back, top, side, far], dim) {
  const s = new T.Scene();
  s.background = new T.Color(back);
  const lamp = (w, h, x, y, z, i, tint) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(tint).multiplyScalar(i), side: T.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  if (dim) {
    // a dark hall with a few strong lamps
    for (const [x, z] of [[-3, 2.6], [0, 3.4], [3, 2.6], [-3, -2], [3, -2]]) lamp(1.1, 1.1, x, 5, z, 34, top);
    lamp(9, 4, 0, 7, 0, 1.2, side);
    lamp(1.2, 6, -7, 1.5, 3, 5, side), lamp(1.2, 6, 7, 1.5, 1, 5, far);
  } else {
    lamp(9, 5, 0, 7, 1, 4.6, top);
    lamp(2.6, 8, -7, 1.5, 3, 6.4, side);
    lamp(0.7, 8, -5.4, 1.5, 6, 3, side);
    lamp(2, 8, 7, 1.5, 1, 4, far);
    lamp(10, 3, 0, 2, -8, 2, top);
  }
  lamp(30, 30, 0, -5, 0, dim ? 0.1 : 0.3, side);
  return s;
}

const SPOTS = 8; // a fixed number, so that nothing has to be prepared again when a lamp is added
const SHARP = 3; // so many of them throw shadows
export const LAMPS = SPOTS;
export class Rig {
  constructor(st) {
    this.st = st;
    this.env = {};
    this.spots = Array.from({ length: SPOTS }, (_, i) => {
      const l = new T.SpotLight('#ffffff', 0, 9, 0.44, 0.95, 1.6);
      if (i < SHARP) {
        l.castShadow = true;
        l.shadow.mapSize.set(1024, 1024);
        l.shadow.camera.near = 0.12, l.shadow.camera.far = 7;
        l.shadow.bias = -0.0006, l.shadow.normalBias = 0.012, l.shadow.radius = 4;
      }
      st.scene.add(l, l.target);
      return l;
    });
    this.glow = new T.PointLight('#ffffff', 0, 7, 1.8); // what a large screen throws into the stall
    st.scene.add(this.glow);
  }
  // the lamps the visitor hung up come first; the rest point at products, then counters, then the walls
  aim(plan, S, own = []) {
    const top = Math.min(3.2, Math.max(2.3, Math.min(S.size.wallH, S.size.ringY) - 0.55 - S.size.D)); // clear of the header
    const rank = (t) => ({ show: 0, one: 9, desk: 9, lamp: 9, use: t.k === 'stage' || t.k === 'coffee' ? 1 : 9, green: t.k === 'greenwall' || t.k === 'photo' ? 2 : 9, screen: 9, meet: ['counter', 'curve'].includes(t.k) ? 1 : ['room', 'roomS', 'roomC'].includes(t.k) ? 9 : 3 }[BY[t.k].set]);
    const at = [];
    const sharp = [];
    for (const { i, from: [x, y, z], to } of own) {
      const l = i.lamp;
      (l.cast && sharp.length < SHARP ? sharp : at).push({ own: l, p: [x, y, z], to, wide: l.wide });
    }
    const near = (t, d) => own.some((o) => o.i.hang && Math.hypot(o.to[0] - t.x, o.to[2] - t.z) < d);
    const things = plan.items.map((t) => [rank(t), t]).filter(([k]) => k < 9).sort((a, b) => a[0] - b[0]);
    for (const [, t] of things) {
      if (near(t, 0.5) || [...sharp, ...at].some((o) => !o.own && Math.hypot(o.x - t.x, o.z - t.z) < 0.9)) continue; // one lamp can serve two that stand close
      const i = BY[t.k];
      const [fx, fz] = [Math.sin(((t.r + (t.q || 0) / 2) * Math.PI) / 2), Math.cos(((t.r + (t.q || 0) / 2) * Math.PI) / 2)];
      // from above and in front, a little towards the aisle, so that the side people see is lit
      const out = 0.55 + i.d / 2;
      (sharp.length < SHARP ? sharp : at).push({ x: t.x, z: t.z, y: Math.min(1.5, i.h * 0.7), px: t.x + fx * out + 0.2, pz: t.z + fz * out + (fz ? 0.2 : 1.25), soft: rank(t) ? 0.85 : 1.5, wide: Math.min(0.62, 0.3 + Math.max(i.w, i.d) * 0.12) });
    }
    // what is left over washes the back wall
    const n = Math.max(0, SPOTS - Math.max(SHARP, sharp.length) - at.length);
    for (let i = 0; i < n; i++) {
      const x = ((i + 1) / (n + 1) - 0.5) * plan.w;
      at.push({ x, z: S.size.d * -0.5 + 0.3, y: 1.2, px: x, pz: S.size.d * -0.5 + 1.7, wide: 0.5, soft: plan.open === 4 ? 0.4 : 0.8 });
    }
    while (sharp.length < SHARP) sharp.push(at.length > SPOTS - SHARP ? at.shift() : { off: true, x: 0, z: 0, y: 0, px: 0, pz: 0.01, wide: 0.3, soft: 0 });
    this.spots.forEach((l, i) => {
      const o = i < SHARP ? sharp[i] : at[i - SHARP];
      if (o.own) l.position.set(...o.p), l.target.position.set(...o.to);
      else l.position.set(o.px, S.size.D + top, o.pz), l.target.position.set(o.x, S.size.D + o.y, o.z);
      l.target.updateMatrixWorld();
      l.angle = o.wide;
      l.penumbra = o.own ? (o.own.soft ?? 0.55) : 0.95;
      l.visible = true;
      l.userData.k = o.soft ?? 1;
      l.userData.own = o.own ? o.own.power : 0;
    });
    const big = plan.items.filter((t) => ['ledL', 'led'].includes(t.k)).sort((a, b) => BY[b.k].w - BY[a.k].w)[0];
    this.screen = big ? (BY[big.k].w / 5) * 1 : 0;
    if (big) this.glow.position.set(big.x + Math.sin((big.r * Math.PI) / 2) * 1.1, S.size.D + 1.5, big.z + Math.cos((big.r * Math.PI) / 2) * 1.1);
  }
  set(name, S) {
    const L = LIGHTS[name];
    const { st } = this;
    if (!this.env[name]) {
      const cut = st.renderer.clippingPlanes; // a cut left from the last picture would cut the room too
      st.renderer.clippingPlanes = [];
      const pm = new T.PMREMGenerator(st.renderer);
      this.env[name] = pm.fromScene(room(L.sky, name === 'dim'), 0.03).texture;
      pm.dispose();
      st.renderer.clippingPlanes = cut;
    }
    st.scene.environment = this.env[name];
    st.scene.environmentIntensity = L.env;
    st.renderer.toneMappingExposure = L.exposure;
    st.key.color.set(L.key[0]);
    st.key.intensity = L.key[1];
    for (const l of this.spots) l.color.set(L.lamp), (l.intensity = l.userData.own ? L.own * l.userData.own : L.spot * l.userData.k);
    const m = S.mats;
    m.led.emissive.set(L.led), (m.led.emissiveIntensity = 3.4 * L.strip);
    m.lens.emissive.set(L.led), (m.lens.emissiveIntensity = 5 * L.strip);
    m.glow.color.set(L.led), (m.glow.opacity = L.wash);
    m.letterW.emissiveIntensity = 0.3 + 0.7 * L.strip;
    m.screen.emissiveIntensity = m.screenP.emissiveIntensity = 1.15 * L.screen;
    m.screen.roughness = m.screenP.roughness = 0.9; // no lamps mirrored in the screens
    m.print.emissiveIntensity = L.print;
    for (const n of ['letter', 'onBrand']) m[n].emissive.copy(m[n].color), (m[n].emissiveIntensity = name === 'dim' ? 0.95 : 0);
    this.glow.color.set(m.accent.color).lerp(new T.Color('#ffffff'), 0.45);
    this.glow.intensity = L.glow * this.screen * 2.4;
    if (m.bulb) m.bulb.emissive.set(L.led), (m.bulb.emissiveIntensity = 4.5);
    if (m.linen) m.linen.emissive.set(L.lamp), (m.linen.emissiveIntensity = name === 'dim' ? 0.95 : 0.6);
    if (m.cone) m.cone.uniforms.tint.value.set(L.lamp), (m.cone.uniforms.k.value = st.studio?.level ? L.cone : 0);
    S.glow?.(L.led, L.halo);
    if (m.shade) m.shade.opacity = st.studio?.level ? 0 : name === 'dim' ? 0.85 : 0.62;
  }
}

/* ---------- soft shadows where things touch the floor ---------- */
// each kind of thing is photographed once from below, blurred, and laid under every copy of it
const PAD = 0.32;
export class Contact {
  constructor(st) {
    this.st = st;
    this.made = new Map();
    this.edge = { value: new T.Vector2(1, 1) }; // the stall's floor: no shadow beyond it
    this.near = new T.ShaderMaterial({
      side: T.DoubleSide,
      vertexShader: 'varying float h; void main(){ vec4 w = modelMatrix * vec4(position, 1.); h = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying float h; void main(){ float k = clamp(1. - h / .55, 0., 1.); gl_FragColor = vec4(0., 0., 0., k * k); }',
    });
    this.blur = new T.ShaderMaterial({
      uniforms: { map: { value: null }, by: { value: new T.Vector2() } },
      depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: 'uniform sampler2D map; uniform vec2 by; varying vec2 u; void main(){ float a = 0., n = 0.; for (float i = -8.; i <= 8.; i++) { float w = exp(-i * i / 26.); a += texture2D(map, u + by * i).a * w; n += w; } gl_FragColor = vec4(0., 0., 0., a / n); }',
    });
    this.sheet = new T.Mesh(new T.PlaneGeometry(2, 2), this.blur);
    this.sheet.frustumCulled = false;
  }
  under(k, build) {
    const i = BY[k];
    if (!this.made.has(k)) this.made.set(k, this.make(i, build()));
    const m = new T.Mesh(new T.PlaneGeometry(i.w + PAD * 2, i.d + PAD * 2).rotateX(Math.PI / 2), this.made.get(k));
    m.position.y = 0.004;
    m.layers.set(2);
    m.renderOrder = 1;
    m.name = 'contact';
    return m;
  }
  make(i, g) {
    const r = this.st.renderer;
    const [W, D] = [i.w + PAD * 2, i.d + PAD * 2];
    const px = 72; // per metre
    const size = [Math.min(512, Math.round(W * px)), Math.min(512, Math.round(D * px))];
    const [a, b] = [0, 1].map(() => new T.WebGLRenderTarget(size[0], size[1], { depthBuffer: true }));
    const s = new T.Scene();
    s.add(g);
    s.overrideMaterial = this.near;
    // from below, so that the lowest parts win
    const c = new T.OrthographicCamera(-W / 2, W / 2, D / 2, -D / 2, 0, 1.1);
    c.position.set(0, -0.5, 0);
    c.up.set(0, 0, 1);
    c.lookAt(0, 1, 0);
    c.layers.set(0);
    const keep = [r.getRenderTarget(), r.clippingPlanes, r.autoClear, r.shadowMap.autoUpdate];
    (r.clippingPlanes = []), (r.autoClear = true), (r.shadowMap.autoUpdate = false);
    r.setRenderTarget(a), r.clear(), r.render(s, c);
    const q = new T.Scene();
    q.add(this.sheet);
    for (const [from, to, x, y] of [[a, b, 0.012, 0], [b, a, 0, 0.012], [a, b, 0.006, 0], [b, a, 0, 0.006]]) {
      this.blur.uniforms.map.value = from.texture;
      this.blur.uniforms.by.value.set((x / W) * 1.6, (y / D) * 1.6);
      r.setRenderTarget(to), r.clear(), r.render(q, c);
    }
    r.setRenderTarget(keep[0]);
    [, r.clippingPlanes, r.autoClear, r.shadowMap.autoUpdate] = keep;
    b.dispose();
    const m = new T.MeshBasicMaterial({ color: '#000000', map: a.texture, transparent: true, opacity: 0.62, side: T.BackSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, toneMapped: false });
    m.onBeforeCompile = (p) => {
      p.uniforms.edge = this.edge;
      p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn = (modelMatrix * vec4(position, 1.)).xz;');
      p.fragmentShader = p.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vOn;\nuniform vec2 edge;').replace('#include <map_fragment>', '#include <map_fragment>\nif (abs(vOn.x) > edge.x || abs(vOn.y) > edge.y) discard;');
    };
    return m;
  }
}
