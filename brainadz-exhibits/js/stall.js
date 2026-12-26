// One stall, built from its real parts. Everything is in metres. The same code draws the plan,
// the 3D design and the finished stall, so all of them always match.
import * as T from '../vendor/three.module.min.js';
import { letterGeometry, trace, fit } from './letters.js';
import { dress } from './studio.js';
import { put } from './pieces.js';

/* ---------- textures ---------- */
export const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
export const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
export function texture(c, repeat) {
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}
function grain(c, x, y, w, h, tone, r, along = 'x') {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = tone;
  c.fillRect(x, y, w, h);
  const n = Math.round((along === 'x' ? h : w) * 0.9);
  for (let i = 0; i < n; i++) {
    c.strokeStyle = r() > 0.5 ? `rgba(92,58,24,${0.03 + r() * 0.09})` : `rgba(255,236,205,${0.03 + r() * 0.1})`;
    c.lineWidth = 0.6 + r() * 1.6;
    c.beginPath();
    const o = r() * (along === 'x' ? h : w);
    const a = r() * 7;
    for (let k = 0; k <= 8; k++) {
      const u = k / 8;
      const q = o + Math.sin(u * 5 + a) * 2.4;
      along === 'x' ? c.lineTo(x + u * w, y + q) : c.lineTo(x + q, y + u * h);
    }
    c.stroke();
  }
  c.restore();
}
let shared;
export function textures() {
  if (shared) return shared;
  const r = rng(11);
  const oak = canvas(1024, 1024); // 2.4 × 2.4 m of planks
  {
    const c = oak.getContext('2d');
    const tones = ['#c79d6c', '#d0a878', '#bf9462', '#cba170', '#c49a68'];
    for (let j = 0; j < 12; j++) {
      const y = (j * 1024) / 12;
      const off = r() * 700;
      for (let x = -1024 + off; x < 1024; x += 700) grain(c, x, y, 698, 1024 / 12 - 1.2, tones[Math.floor(r() * 5)], r);
    }
  }
  const slat = canvas(512, 256); // 0.6 m wide, 8 slats
  {
    const c = slat.getContext('2d');
    c.fillStyle = '#20160d';
    c.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 8; i++) {
      grain(c, i * 64 + 9, 0, 46, 256, ['#c1935f', '#b98a56', '#c79a67'][i % 3], r, 'y');
      const g = c.createLinearGradient(i * 64 + 9, 0, i * 64 + 55, 0);
      g.addColorStop(0, 'rgba(255,240,215,.35)');
      g.addColorStop(0.2, 'rgba(255,240,215,0)');
      g.addColorStop(0.8, 'rgba(30,15,0,0)');
      g.addColorStop(1, 'rgba(30,15,0,.45)');
      c.fillStyle = g;
      c.fillRect(i * 64 + 9, 0, 46, 256);
    }
  }
  const ply = canvas(512, 1024); // one 1.22 × 2.44 m sheet
  {
    const c = ply.getContext('2d');
    grain(c, 0, 0, 512, 1024, '#dcbc8e', r, 'y');
    for (let i = 0; i < 9; i++) {
      const [x, y] = [r() * 512, r() * 1024];
      c.fillStyle = 'rgba(120,76,36,.3)';
      c.beginPath();
      c.ellipse(x, y, 5, 13, 0, 0, 7);
      c.fill();
    }
    c.strokeStyle = 'rgba(80,50,20,.55)';
    c.lineWidth = 2.5;
    c.strokeRect(0, 0, 512, 1024);
    c.fillStyle = 'rgba(60,40,20,.5)';
    for (let j = 0; j < 6; j++) for (const x of [10, 502]) c.fillRect(x - 2, 60 + j * 180, 4, 4);
  }
  const glow = canvas(128, 256); // light falling down a wall from one spot
  {
    const c = glow.getContext('2d');
    const g = c.createRadialGradient(64, -10, 4, 64, 40, 190);
    g.addColorStop(0, 'rgba(255,236,205,.95)');
    g.addColorStop(0.25, 'rgba(255,232,196,.5)');
    g.addColorStop(1, 'rgba(255,230,190,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 256);
    const d = c.getImageData(0, 0, 128, 256);
    for (let i = 0; i < d.data.length; i += 4) {
      const x = ((i / 4) % 128) / 127;
      const y = Math.floor(i / 512) / 255;
      const spread = 0.13 + y * 0.42;
      const across = Math.max(0, 1 - Math.pow(Math.abs(x - 0.5) / spread, 2));
      d.data[i + 3] *= across * across * Math.min(1, y * 9);
    }
    c.putImageData(d, 0, 0);
  }
  shared = {
    oak: texture(oak, [1 / 2.4, 1 / 2.4]),
    slat: texture(slat, [1 / 0.6, 1]),
    ply: texture(ply, [1 / 1.22, 1 / 2.44]),
    glow: texture(glow),
  };
  return shared;
}

/* ---------- pictures for the stall's own walls ---------- */
export const mix = (hex, k) => `#${new T.Color(hex).lerp(new T.Color(k > 0 ? '#ffffff' : '#000000'), Math.abs(k)).getHexString()}`;
// a visitor's own logo, white or in its own colours, fitted into a box
export function stamp(c, img, x, y, w, h, left) {
  const k = Math.min(w / img.width, h / img.height);
  c.drawImage(img, left ? x : x + (w - img.width * k) / 2, y + (h - img.height * k) / 2, img.width * k, img.height * k);
}
export function poster(c, w, h, { brand, colour, logo }) {
  const g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, mix(colour, 0.2));
  g.addColorStop(1, mix(colour, -0.35));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 7; i++) {
    c.beginPath();
    c.arc(w * 1.02, h * 0.98, w * (0.28 + i * 0.17), 0, 7);
    c.strokeStyle = `rgba(255,255,255,${0.34 - i * 0.04})`;
    c.lineWidth = w * (0.045 - i * 0.004);
    c.stroke();
  }
  if (logo) return stamp(c, inkOn(colour) === '#ffffff' ? logo.white : logo.dark, w * 0.09, h * 0.08, w * 0.7, h * 0.2, true);
  if (!brand) return;
  const ink = inkOn(colour);
  c.fillStyle = ink;
  c.textBaseline = 'alphabetic';
  let s = w * 0.17;
  c.font = `600 ${s}px "Inter Variable",Arial,sans-serif`;
  const m = c.measureText(brand).width;
  if (m > w * 0.8) c.font = `600 ${(s *= (w * 0.8) / m)}px "Inter Variable",Arial,sans-serif`;
  c.fillText(brand, w * 0.09, h * 0.2);
  c.font = `450 ${w * 0.062}px "Inter Variable",Arial,sans-serif`;
  c.globalAlpha = 0.86;
  c.fillText('Your picture prints here', w * 0.09, h * 0.2 + w * 0.12);
  c.globalAlpha = 1;
}
export function film(c, w, h, t, { brand, colour, logo }) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, mix(colour, -0.55));
  g.addColorStop(1, mix(colour, -0.1));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  for (let k = 0; k < 5; k++) {
    c.beginPath();
    c.moveTo(0, h);
    for (let i = 0; i <= 32; i++) {
      const x = i / 32;
      c.lineTo(x * w, h * (0.86 - k * 0.1 + 0.07 * Math.sin(x * 4.4 + t * (0.5 + k * 0.13) + k * 1.3) + 0.04 * Math.sin(x * 9 - t * 0.7 + k)));
    }
    c.lineTo(w, h);
    c.closePath();
    c.fillStyle = `rgba(255,255,255,${0.07 + k * 0.025})`;
    c.fill();
  }
  if (logo) return stamp(c, logo.white, w * 0.12, h * 0.2, w * 0.76, h * 0.34);
  if (!brand) return;
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  let s = h * 0.24;
  c.font = `600 ${s}px "Inter Variable",Arial,sans-serif`;
  const m = c.measureText(brand).width;
  if (m > w * 0.82) c.font = `600 ${(s *= (w * 0.82) / m)}px "Inter Variable",Arial,sans-serif`;
  c.fillText(brand, w / 2, h * 0.47);
  c.textAlign = 'left';
}

/* ---------- materials ---------- */
function materials(colour) {
  const t = textures();
  const m = (name, o) => Object.assign(new T.MeshStandardMaterial(o), { name });
  return {
    white: m('white', { color: '#f3f3f0', roughness: 0.42 }),
    accent: m('accent', { color: colour, roughness: 0.4 }),
    oak: m('oak', { map: t.oak, roughness: 0.55 }),
    slat: m('slat', { map: t.slat, roughness: 0.6 }),
    timber: m('timber', { color: '#c89a63', roughness: 0.65 }),
    metal: m('metal', { color: '#a9afb8', roughness: 0.38, metalness: 0.8 }),
    black: m('black', { color: '#1b1c20', roughness: 0.45, metalness: 0.2 }),
    fabric: m('fabric', { color: '#e6e2da', roughness: 0.95 }),
    carpet: m('carpet', { color: colour, roughness: 1 }),
    leaf: m('leaf', { color: '#4c7a43', roughness: 0.6, side: T.DoubleSide }),
    soil: m('soil', { color: '#3b2f26', roughness: 1 }),
    steel: m('steel', { color: '#c4c9d0', roughness: 0.25, metalness: 0.95 }),
    letter: m('letter', { color: colour, roughness: 0.35 }),
    letterW: m('letterW', { color: '#ffffff', roughness: 0.4, emissive: '#ffffff', emissiveIntensity: 0.35 }),
    led: m('led', { color: '#ffffff', emissive: '#fff4de', emissiveIntensity: 0 }),
    lens: m('lens', { color: '#dfe3ea', emissive: '#fff1d6', emissiveIntensity: 0 }),
    glass: m('glass', { color: '#d9ecf2', roughness: 0.05, transparent: true, opacity: 0.2, depthWrite: false }),
    frost: m('frost', { color: '#f4f8fa', roughness: 0.6, transparent: true, opacity: 0.62, depthWrite: false }),
    screen: m('screen', { color: '#000000', emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.3 }),
    screenP: m('screenP', { color: '#000000', emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.3 }),
    print: m('print', { color: '#ffffff', roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0 }),
    glow: Object.assign(new T.MeshBasicMaterial({ map: t.glow, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }), { name: 'glow' }),
  };
}

// surfaces for the planner, made by tools/look/tex.py: a colour picture and a slope picture each
let extra;
const waiting = new Set(); // called when another picture has arrived
export const onSurface = (f) => waiting.add(f);
function finishes() {
  if (extra) return extra;
  const load = (n, size, colour) => {
    const t = new T.TextureLoader().load(`img/look/${n}.webp`, () => waiting.forEach((f) => f()));
    if (colour) t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(1 / size, 1 / size);
    return t;
  };
  // name: metres one picture covers, how strong its relief is
  const list = { planks: [2.4, 1], veneer: [1.2, 0.7], slate: [2.4, 0.8], terrazzo: [1.6, 0], carpet: [0.42, 0.8], cloth: [0.16, 0.55], moss: [1, 1.3], concrete: [4, 0] };
  extra = {};
  for (const [k, [size, deep]] of Object.entries(list)) extra[k] = { map: load(k, size, true), ...(deep && { normalMap: load(k + '-n', size), normalScale: new T.Vector2(deep, deep) }) };
  // darkness that falls off from an edge, for devices without the studio light
  const fall = canvas(8, 128);
  const f = fall.getContext('2d');
  for (let y = 0; y < 128; y++) {
    const k = Math.round(255 * 0.62 * ((y + 0.5) / 128) ** 2.6);
    f.fillStyle = `rgb(${k},${k},${k})`;
    f.fillRect(0, y, 8, 1);
  }
  extra.fall = new T.CanvasTexture(fall);
  return extra;
}
export const hallFloor = () => finishes().concrete.map;
// very light brand colours are darkened a little for lettering on white
export const legible = (hex) => {
  const c = new T.Color(hex);
  for (let i = 0; i < 12 && 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.42; i++) c.multiplyScalar(0.88);
  return `#${c.getHexString()}`;
};
// readable lettering on a coloured ground
const clampTo = (x, a, b) => Math.min(b, Math.max(a, x));
export const inkOn = (hex) => {
  const c = new T.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.42 ? '#16181d' : '#ffffff';
};
// glass is clear seen straight on; towards its edges, and where it mirrors a lamp, it shows itself
const clearer = (m) => {
  const was = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    was?.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
      float rim = pow(1. - saturate(abs(dot(normalize(normal), normalize(vViewPosition)))), 2.6);
      vec3 shine = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
      diffuseColor.a = clamp(diffuseColor.a + rim * .42 + max(shine.r, max(shine.g, shine.b)) * .55, 0., .92);
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'glass';
  return m;
};
function planMaterials(colour) {
  const t = finishes();
  const m = (name, o, polish = 0) => Object.assign(dress(new T.MeshStandardMaterial(o), polish), { name });
  const flatOn = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, roughness: 0.6 };
  return {
    // what is built
    white: m('white', { color: '#efeeea', roughness: 0.38 }),
    accent: m('accent', { color: colour, roughness: 0.34 }),
    dark: m('dark', { color: '#2a2b2f', roughness: 0.42 }),
    black: m('black', { color: '#141518', roughness: 0.42, metalness: 0.1 }),
    oak: m('oak', { ...t.veneer, roughness: 0.46 }),
    slat: m('slat', { ...t.veneer, roughness: 0.55 }),
    timber: m('timber', { ...t.veneer, color: '#e8cfae', roughness: 0.5 }),
    metal: m('metal', { color: '#b4b8be', roughness: 0.32, metalness: 0.9 }),
    steel: m('steel', { color: '#cdd1d6', roughness: 0.19, metalness: 1 }),
    brass: m('brass', { color: '#c9a261', roughness: 0.26, metalness: 1 }),
    moss: m('moss', { ...t.moss, roughness: 1 }),
    glass: clearer(m('glass', { color: '#cfe3e8', roughness: 0.04, transparent: true, opacity: 0.13, depthWrite: false })),
    // floors
    planks: m('planks', { ...t.planks, roughness: 0.4 }, 0.42),
    stone: m('stone', { ...t.slate, roughness: 0.34 }, 0.85),
    gloss: m('gloss', { color: '#e9e8e4', roughness: 0.17 }, 0.8),
    terrazzo: m('terrazzo', { ...t.terrazzo, roughness: 0.2 }, 0.8),
    grey: m('grey', { ...t.carpet, color: '#8a8f97', roughness: 1 }),
    grass: m('grass', { ...t.moss, color: '#c9e6a4', roughness: 1 }),
    carpet: m('carpet', { ...t.carpet, color: colour, roughness: 1 }),
    // soft things
    fabric: m('fabric', { ...t.cloth, color: '#dcd6ca', roughness: 0.95 }),
    felt: m('felt', { ...t.cloth, color: colour, roughness: 0.95 }),
    smoke: m('smoke', { ...t.cloth, color: '#6d727b', roughness: 0.95 }),
    leaf: m('leaf', { color: '#3f6d38', roughness: 0.46, side: T.DoubleSide }),
    leaf2: m('leaf2', { color: '#7f9268', roughness: 0.6, side: T.DoubleSide }),
    dry: m('dry', { color: '#d8c19a', roughness: 0.95, side: T.DoubleSide }),
    soil: m('soil', { color: '#2e251e', roughness: 1 }),
    clay: m('clay', { color: '#b9b1a5', roughness: 0.85 }),
    paper: m('paper', { color: '#f6f4ef', roughness: 0.8 }),
    ink: m('ink', { color: '#0b0c0f', roughness: 0.12 }),
    figure: m('figure', { color: '#cfd2d8', roughness: 0.62 }),
    letter: m('letter', { color: colour, roughness: 0.3 }),
    onBrand: m('onBrand', { color: inkOn(colour), roughness: 0.4 }),
    plain: m('plain', { color: '#ffffff', roughness: 0.4, emissive: '#ffffff', emissiveIntensity: 0.3 }),
    bulb: Object.assign(new T.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 1 }), { name: 'bulb' }),
    linen: m('linen', { color: '#f3ead9', roughness: 0.9, emissive: '#ffffff', emissiveIntensity: 0.4, side: T.DoubleSide }),
    print: m('print', { color: '#ffffff', roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0 }),
    cone: Object.assign(new T.ShaderMaterial({
      uniforms: { tint: { value: new T.Color('#ffffff') }, k: { value: 0.1 } },
      transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
      vertexShader: 'varying float h; varying float f; void main(){ h = -position.y; vec4 p = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normal); f = abs(dot(n, normalize(p.xyz))); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 tint; uniform float k; varying float h; varying float f; void main(){ float a = pow(1. - h, 1.7) * f * f * k * smoothstep(0., .03, h); gl_FragColor = vec4(tint * a, 0.); }',
    }), { name: 'cone' }),
    halo: Object.assign(new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false }), { name: 'halo' }),
    shade: Object.assign(new T.MeshBasicMaterial({ color: '#000000', alphaMap: t.fall, transparent: true, opacity: 0.6, side: T.DoubleSide, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1 }), { name: 'shade' }),
    label: m('label', flatOn),
    labelW: m('labelW', flatOn),
    logo: m('logo', flatOn), // the visitor's logo: its own colours, on the brand colour, on dark
    logoB: m('logoB', flatOn),
    logoD: m('logoD', flatOn),
  };
}

/* ---------- geometry ---------- */
export const box = (w, h, d) => new T.BoxGeometry(w, h, d);
// a box with its edges broken by a few millimetres, as every made thing has them: they catch the light
export function softBox(w, h, d, e = 0.004) {
  const k = Math.min(e, Math.min(w, h, d) * 0.24);
  const [X, Y, Z] = [w / 2, h / 2, d / 2];
  const [x, y, z] = [X - k, Y - k, Z - k];
  const [pos, nor] = [[], []];
  const q = (list, normals) => {
    // keep every face turned outwards
    const [a, b, c] = list;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const m = normals[0].map((_, i) => normals.reduce((s, t) => s + t[i], 0));
    const flip = n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0;
    const order = list.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    for (const i of flip ? order.reverse() : order) pos.push(...list[i]), nor.push(...normals[i]);
  };
  for (const s of [-1, 1]) {
    q([[s * X, -y, -z], [s * X, y, -z], [s * X, y, z], [s * X, -y, z]], Array(4).fill([s, 0, 0]));
    q([[-x, s * Y, -z], [x, s * Y, -z], [x, s * Y, z], [-x, s * Y, z]], Array(4).fill([0, s, 0]));
    q([[-x, -y, s * Z], [x, -y, s * Z], [x, y, s * Z], [-x, y, s * Z]], Array(4).fill([0, 0, s]));
    for (const t of [-1, 1]) {
      q([[s * X, t * y, -z], [s * X, t * y, z], [s * x, t * Y, z], [s * x, t * Y, -z]], [[s, 0, 0], [s, 0, 0], [0, t, 0], [0, t, 0]]);
      q([[s * X, -y, t * z], [s * X, y, t * z], [s * x, y, t * Z], [s * x, -y, t * Z]], [[s, 0, 0], [s, 0, 0], [0, 0, t], [0, 0, t]]);
      q([[-x, s * Y, t * z], [x, s * Y, t * z], [x, s * y, t * Z], [-x, s * y, t * Z]], [[0, s, 0], [0, s, 0], [0, 0, t], [0, 0, t]]);
      for (const o of [-1, 1]) q([[s * X, t * y, o * z], [s * x, t * Y, o * z], [s * x, t * y, o * Z]], [[s, 0, 0], [0, t, 0], [0, 0, o]]);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  return g;
}
// a round thing with softly turned rims
export function softCyl(r, r2, h, n = 32, e = 0.004) {
  const k = Math.min(e, h * 0.3, Math.min(r, r2) * 0.3);
  const c = 0.3 * k;
  return new T.LatheGeometry([[0, 0], [r - k * 1.6, 0], [r - k, 0], [r - c, c], [r, k], [r, k * 1.6], [r2, h - k * 1.6], [r2, h - k], [r2 - c, h - c], [r2 - k, h], [r2 - k * 1.6, h], [0, h]].map(([a, b]) => new T.Vector2(a, b)), n);
}
export function rr(w, d, r) {
  const s = new T.Shape();
  const [a, b] = [w / 2, d / 2];
  r = Math.min(r, a - 0.001, b - 0.001);
  s.moveTo(-a + r, -b);
  s.lineTo(a - r, -b);
  s.absarc(a - r, -b + r, r, -Math.PI / 2, 0);
  s.lineTo(a, b - r);
  s.absarc(a - r, b - r, r, 0, Math.PI / 2);
  s.lineTo(-a + r, b);
  s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-a, -b + r);
  s.absarc(-a + r, -b + r, r, Math.PI, 1.5 * Math.PI);
  return s;
}
// a shape seen from above, pulled up from y = 0 to y = h
export function lift(shape, h, bevel = 0, seg = 10) {
  const g = new T.ExtrudeGeometry(shape, { depth: h - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: seg });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  if (fine && !bevel && h > 0.012) g.userData.soft = () => ((fine = false), (g.soft = lift(shape, h, Math.min(0.004, h * 0.22), seg)), (fine = true), g.soft);
  return g;
}
export const slab = (w, h, d, r = 0.02, bevel = 0) => Object.assign(lift(rr(w, d, r), h, bevel), { posts: [w, h, d, r] });
export const cyl = (r, h, n = 24, r2 = r) => {
  const g = new T.CylinderGeometry(r2, r, h, n).translate(0, h / 2, 0);
  if (fine) g.userData.soft = () => softCyl(r, r2, h, Math.max(12, n));
  return g;
};

export function solid(name, G, mats, key) {
  const mesh = new T.Mesh(G, mats[name]);
  mesh.name = `${key}.${name}`;
  const clear = ['glass', 'frost', 'glow', 'shade', 'halo'].includes(name);
  const print = name.startsWith('label') || name.startsWith('logo');
  mesh.castShadow = !clear && !print && !['led', 'bulb', 'linen'].includes(name);
  mesh.receiveShadow = !clear;
  if (clear || print) mesh.layers.set(2);
  if (name === 'glow') mesh.renderOrder = 2;
  if (name === 'shade') mesh.renderOrder = 1;
  return mesh;
}
// wraps lettering round a curve of radius R
const bend = (a, R) => {
  for (let i = 0; i < a.length; i += 3) {
    const [k, z] = [a[i] / R, R + a[i + 2]];
    a[i] = Math.sin(k) * z;
    a[i + 2] = Math.cos(k) * z - R;
  }
  return a;
};
// planner pieces are seen from close by: curves get smooth normals, edges stay sharp
let fine = false;
export const closeUp = (on) => (fine = on);
function smoothed(g, limit = Math.cos(0.62)) {
  const p = g.attributes.position;
  const n = p.count;
  const face = new Float32Array(n);
  const [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  const N = [];
  const at = new Map();
  const key = (i) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i), b.fromBufferAttribute(p, i + 1), c.fromBufferAttribute(p, i + 2);
    const m = c.sub(b).cross(a.clone().sub(b));
    const area = m.length();
    N.push([m.x / (area || 1), m.y / (area || 1), m.z / (area || 1), area]);
    for (let j = i; j < i + 3; j++) {
      const k = key(j);
      face[j] = i / 3;
      at.has(k) ? at.get(k).push(i / 3) : at.set(k, [i / 3]);
    }
  }
  const out = new Float32Array(n * 3);
  for (let j = 0; j < n; j++) {
    const f = N[face[j]];
    let [x, y, z] = [0, 0, 0];
    for (const q of at.get(key(j))) {
      const o = N[q];
      if (f[0] * o[0] + f[1] * o[1] + f[2] * o[2] >= limit) (x += o[0] * o[3]), (y += o[1] * o[3]), (z += o[2] * o[3]);
    }
    const L = Math.hypot(x, y, z) || 1;
    out.set([x / L, y / L, z / L], j * 3);
  }
  g.setAttribute('normal', new T.BufferAttribute(out, 3));
  return g;
}
// lays a texture on from the side each triangle faces, in metres
function project(q, tall, [su, sv] = [0, 0]) {
  const p = q.attributes.position.array;
  const u = new Float32Array((p.length / 3) * 2);
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az] = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]];
    const [bx, by, bz] = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
    const [a, b, c] = [Math.abs(ay * bz - az * by), Math.abs(az * bx - ax * bz), Math.abs(ax * by - ay * bx)];
    const top = b >= a && b >= c;
    for (let j = 0; j < 9; j += 3) {
      const [x, y, z] = [p[i + j], p[i + j + 1], p[i + j + 2]];
      const across = top || a <= c ? x : z;
      const o = ((i + j) / 3) * 2;
      u[o] = (tall && !top ? y : across) + su;
      u[o + 1] = (top ? z : tall ? across : y) + sv;
    }
  }
  q.setAttribute('uv', new T.BufferAttribute(u, 2));
}
// collects shapes for one part and joins them by material
export class Part {
  constructor(key, name, phase, extra = {}) {
    Object.assign(this, { key, name, phase, raw: true, ...extra });
    this.by = {};
    this.lines = [];
    this.group = new T.Group();
    this.group.name = key;
  }
  add(g, mat, { at = [0, 0, 0], ry = 0, rx = 0, rz = 0, edges, uv = 'box', angle = 28, tall = false, only = false, from } = {}) {
    const M = new T.Matrix4().compose(new T.Vector3(...at), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(1, 1, 1));
    if (edges !== false) {
      const e = new T.EdgesGeometry(edges || g, angle);
      e.applyMatrix4(M);
      this.lines.push(e.attributes.position.array);
      e.dispose();
      const c = (edges || g).posts;
      if (c) {
        // round corners have no edge of their own: draw one upright on each
        const [a, b] = [c[0] / 2 - c[3] * 0.293, c[2] / 2 - c[3] * 0.293];
        const up = new T.BufferGeometry();
        up.setAttribute('position', new T.Float32BufferAttribute([[a, b], [-a, b], [a, -b], [-a, -b]].flatMap(([x, z]) => [x, 0, z, x, c[1], z]), 3));
        up.applyMatrix4(M);
        this.lines.push(up.attributes.position.array);
      }
    }
    if (only) return g.dispose(), this; // lines for the drawing, nothing for the finished stall
    const own = fine && (g.userData.soft?.() || (g.type === 'BoxGeometry' && Math.min(...Object.values(g.parameters).slice(0, 3)) > 0.009 && softBox(g.parameters.width, g.parameters.height, g.parameters.depth)));
    let q = own || g;
    q = q.index ? q.toNonIndexed() : q.clone();
    if (fine && q.type === 'ExtrudeGeometry') q = smoothed(q);
    q.applyMatrix4(M);
    if (uv === 'box') project(q, tall, from);
    (this.by[mat] ??= []).push(q);
    return this;
  }
  // a finished shape, already shaded: see pieces.js
  raws(g, mat, M) {
    const q = g.clone().applyMatrix4(M);
    project(q);
    (this.by[mat] ??= []).push(q);
  }
  // joined shapes, one per material
  joined() {
    return Object.entries(this.by).map(([name, list]) => {
      const n = list.reduce((s, g) => s + g.attributes.position.count, 0);
      const G = new T.BufferGeometry();
      for (const [a, k] of [['position', 3], ['normal', 3], ['uv', 2]]) {
        const out = new Float32Array(n * k);
        let o = 0;
        for (const g of list) out.set(g.attributes[a].array, o), (o += g.attributes[a].array.length);
        G.setAttribute(a, new T.BufferAttribute(out, k));
      }
      if (list.some((g) => g.attributes.dark)) {
        const out = new Float32Array(n);
        let o = 0;
        for (const g of list) g.attributes.dark && out.set(g.attributes.dark.array, o), (o += g.attributes.position.count);
        G.setAttribute('dark', new T.BufferAttribute(out, 1));
      }
      list.forEach((g) => g.dispose());
      return [name, G];
    });
  }
  done(mats) {
    for (const [name, G] of this.joined()) this.group.add(solid(name, G, mats, this.key));
    const box3 = new T.Box3().setFromObject(this.group);
    this.box = box3;
    this.mid = box3.getCenter(new T.Vector3());
    return this;
  }
}

/* ---------- drawn lines, a set width on screen, that draw themselves ---------- */
export const lineUniforms = { res: { value: new T.Vector2(1, 1) }, width: { value: 1.6 }, reveal: { value: 1 }, plane: { value: new T.Vector4(0, 0, 0, 1) }, ink: { value: new T.Color('#193175') }, alpha: { value: 1 } };
const lineMat = new T.ShaderMaterial({
  uniforms: lineUniforms,
  transparent: true,
  depthWrite: false,
  side: T.DoubleSide,
  vertexShader: `
    attribute vec3 a; attribute vec3 b; attribute float o;
    uniform vec2 res; uniform float width, reveal;
    varying vec3 vW; varying float vK;
    void main(){
      float k = clamp((reveal * 1.22 - o) / .22, 0., 1.);
      vec3 e = mix(a, b, k);
      vec4 A = projectionMatrix * modelViewMatrix * vec4(a, 1.);
      vec4 B = projectionMatrix * modelViewMatrix * vec4(e, 1.);
      vec2 d = (B.xy / max(B.w, .01) - A.xy / max(A.w, .01)) * res;
      float L = length(d);
      d = L > .0001 ? d / L : vec2(1., 0.);
      vec4 P = position.x < .5 ? A : B;
      P.xy += (vec2(-d.y, d.x) * position.y + d * (position.x * 2. - 1.) * .35) * width / res * P.w * 1.;
      P.z -= .00004 * P.w;
      vW = (modelMatrix * vec4(position.x < .5 ? a : e, 1.)).xyz;
      vK = (A.w < .05 || B.w < .05) ? 0. : k;
      gl_Position = P;
    }`,
  fragmentShader: `
    uniform vec4 plane; uniform vec3 ink; uniform float alpha; varying vec3 vW; varying float vK;
    void main(){
      if (dot(vW, plane.xyz) + plane.w > 0. || vK < .002) discard;
      gl_FragColor = vec4(ink, alpha);
      #include <colorspace_fragment>
    }`,
});
const quad = new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, -1, 0, 1, 1, 0, 0, 1, 0]);
export function drawn(arrays, seed = 1, mat = lineMat) {
  const n = arrays.reduce((s, a) => s + a.length / 6, 0);
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(quad, 3));
  const [a, b, o] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n)];
  const r = rng(seed * 97 + 5);
  let i = 0;
  arrays.forEach((p, k) => {
    for (let j = 0; j < p.length; j += 6, i++) {
      a.set(p.subarray(j, j + 3), i * 3);
      b.set(p.subarray(j + 3, j + 6), i * 3);
      o[i] = Math.min(1, (k / arrays.length) * 0.75 + r() * 0.25);
    }
  });
  g.setAttribute('a', new T.InstancedBufferAttribute(a, 3));
  g.setAttribute('b', new T.InstancedBufferAttribute(b, 3));
  g.setAttribute('o', new T.InstancedBufferAttribute(o, 1));
  g.instanceCount = n;
  const m = new T.Mesh(g, mat);
  m.frustumCulled = false;
  m.layers.set(1);
  m.renderOrder = 5;
  return m;
}

/* ---------- made for the planner ---------- */
const ringLine = (r, y, x = 0, z = 0) => new Float32Array(Array.from({ length: 32 }, (_, i) => [i, i + 1].flatMap((k) => [x + Math.sin((k / 16) * Math.PI) * r, y, z + Math.cos((k / 16) * Math.PI) * r])).flat());
// a turned shape: [radius, height] from the bottom up
export const turned = (P, list, mat, { at = [0, 0, 0], rings = [], n = 44 } = {}) => {
  P.add(new T.LatheGeometry(list.map(([a, b]) => new T.Vector2(a, b)), n), mat, { at, edges: false });
  for (const [r, y] of rings) P.lines.push(ringLine(r, at[1] + y, at[0], at[2]));
};
// upright battens on a dark board
export function battens(P, w, h, x, y, z, { ry = 0, step = 0.052, deep = 0.022, mat = 'slat', back = 'dark', lines = 5 } = {}) {
  const n = Math.max(2, Math.round(w / step));
  const [c, s] = [Math.cos(ry), Math.sin(ry)];
  P.add(box(w, h, 0.012), back, { at: [x, y + h / 2, z], ry, edges: lines ? undefined : false });
  for (let i = 0; i < n; i++) {
    const u = -w / 2 + (w * (i + 0.5)) / n;
    const o = 0.006 + deep / 2;
    P.add(box((w / n) * 0.58, h, deep), mat, { at: [x + u * c + o * s, y + h / 2, z - u * s + o * c], ry, tall: true, from: [(i * 0.618) % 1.2, (i * 0.437) % 1.2], edges: !lines || i % lines ? false : undefined }); // every batten is cut from another place in the wood
  }
}
// round tables on a trumpet foot
export function roundTable(P, x, z, r, h = 0.72, y = 0, top = 'white') {
  P.add(cyl(r, 0.022, 56), top, { at: [x, y + h, z] });
  const f = Math.min(0.62 * r, 0.27);
  turned(P, [[0, 0], [f, 0], [f + 0.002, 0.004], [f, 0.009], [f * 0.55, 0.02], [0.05, 0.05], [0.029, 0.12], [0.025, h * 0.5], [0.03, h - 0.09], [0.07, h - 0.012], [0.11, h], [0, h]], 'metal', { at: [x, y, z], rings: [[f, 0]] });
}
// ry points from the table to the sitter's back
export const seat = (P, x, z, ry, mat = 'fabric', y = 0) => put(P, 'chair', { at: [x, y, z], ry: ry + Math.PI, as: { fabric: mat === 'carpet' ? 'felt' : mat } });
// a spotlight on a thin arm: it stands on an edge and shines back onto the face below
function armSpot(P, x, y, z, ry) {
  const at = (u, v) => [x + Math.sin(ry) * u, y + v, z + Math.cos(ry) * u];
  P.add(box(0.05, 0.012, 0.09), 'black', { at: at(-0.01, 0.006), ry, edges: false });
  P.add(cyl(0.007, 0.44, 10), 'black', { at: at(0, 0.03), ry, rx: Math.PI / 2, edges: false });
  P.lines.push(new Float32Array([...at(0, 0.03), ...at(0.44, 0.03)]));
  put(P, 'track', { at: at(0.44, 0.0), ry: ry + Math.PI, rx: 0.62, s: 0.82, as: { bulb: 'lens' } });
}

/* ---------- furniture ---------- */
// ry points from the table to the sitter's back
export function chair(P, x, z, ry, mat = 'fabric', y0 = 0) {
  ry += Math.PI;
  const arc = new T.Shape();
  arc.absarc(0, 0, 0.33, -0.35, Math.PI + 0.35, false);
  arc.absarc(0, 0, 0.27, Math.PI + 0.35, -0.35, true);
  const at = (y) => ({ at: [x, y0 + y, z], ry });
  P.add(lift(arc, 0.4, 0.012, 14), mat, { ...at(0.4), edges: lift(arc, 0.4, 0, 14) });
  P.add(new T.CylinderGeometry(0.29, 0.27, 0.12, 28).translate(0, 0.42, 0), mat, at(0));
  for (const [a, b] of [[0.18, 0.18], [-0.18, 0.18], [0.18, -0.18], [-0.18, -0.18]]) P.add(cyl(0.012, 0.37, 8).translate(a, 0, b), 'timber', { ...at(0), edges: false });
}
export function table(P, x, z, r = 0.38, h = 0.72, y = 0) {
  P.add(cyl(r, 0.028, 40), 'white', { at: [x, y + h, z] });
  P.add(cyl(0.028, h, 12), 'metal', { at: [x, y, z], edges: false });
  P.add(cyl(r * 0.62, 0.012, 32), 'metal', { at: [x, y, z] });
}
export function plant(P, x, z, s = 1, y = 0, seed = 3) {
  P.add(slab(0.36 * s, 0.4 * s, 0.36 * s, 0.05), 'white', { at: [x, y, z] });
  P.add(slab(0.32 * s, 0.012, 0.32 * s, 0.04), 'soil', { at: [x, y + 0.4 * s, z], edges: false });
  const r = rng(seed * 131 + 7);
  for (let i = 0; i < 30; i++) {
    const n = 6;
    const len = (0.45 + r() * 0.55) * s;
    const wide = (0.028 + r() * 0.022) * s;
    const bend = 0.5 + r() * 1.1;
    const pos = [];
    const ring = [];
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      const a = u * bend;
      const px = (Math.sin(a) * u * len) * 0.8;
      const py = Math.cos(a * 0.75) * u * len;
      const w = wide * Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.14));
      ring.push([px, py, w]);
    }
    for (let k = 0; k < n; k++) {
      const [a, b] = [ring[k], ring[k + 1]];
      pos.push(a[0], a[1], -a[2], b[0], b[1], -b[2], b[0], b[1], b[2], a[0], a[1], -a[2], b[0], b[1], b[2], a[0], a[1], a[2]);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    P.add(g, 'leaf', { at: [x + (r() - 0.5) * 0.14 * s, y + 0.38 * s, z + (r() - 0.5) * 0.14 * s], ry: i * 2.4 + r(), edges: i % 3 ? false : undefined, angle: 60 });
  }
}
export function spot(P, x, y, z, ry, mat = 'black') {
  P.add(box(0.03, 0.03, 0.34), mat, { at: [x + Math.sin(ry) * 0.17, y + 0.02, z + Math.cos(ry) * 0.17], ry, edges: false });
  P.add(new T.CylinderGeometry(0.05, 0.062, 0.14, 16), mat, { at: [x + Math.sin(ry) * 0.36, y - 0.02, z + Math.cos(ry) * 0.36], ry, rx: -0.5 });
  P.add(new T.CylinderGeometry(0.05, 0.05, 0.006, 16), 'lens', { at: [x + Math.sin(ry) * 0.325, y - 0.088, z + Math.cos(ry) * 0.325], ry, rx: -0.5, edges: false });
}
export function product(P, i, x, y, z) {
  if (i % 3 === 0) {
    const s = new T.Shape();
    const N = 18;
    for (let k = 0; k < N * 4; k++) {
      const a = (k / (N * 4)) * Math.PI * 2;
      const r = k % 4 < 2 ? 0.17 : 0.145;
      k ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(r, 0);
    }
    const h = new T.Path();
    h.absarc(0, 0, 0.05, 0, Math.PI * 2, true);
    s.holes.push(h);
    const g = new T.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1, curveSegments: 20 }).translate(0, 0.18, -0.035);
    P.add(g, 'steel', { at: [x, y, z], ry: -0.5, angle: 40 });
    P.add(box(0.16, 0.02, 0.12), 'black', { at: [x, y + 0.01, z], ry: -0.5 });
  } else if (i % 3 === 1) {
    P.add(cyl(0.1, 0.2, 32), 'steel', { at: [x, y, z] });
    P.add(cyl(0.13, 0.025, 32), 'steel', { at: [x, y, z] });
    P.add(cyl(0.13, 0.025, 32), 'steel', { at: [x, y + 0.19, z] });
    P.add(cyl(0.022, 0.1, 12), 'steel', { at: [x, y + 0.2, z], edges: false });
    P.add(new T.TorusGeometry(0.085, 0.013, 10, 32), 'accent', { at: [x, y + 0.3, z], rx: Math.PI / 2, edges: false });
    P.add(box(0.16, 0.014, 0.018), 'accent', { at: [x, y + 0.3, z] });
    P.add(box(0.018, 0.014, 0.16), 'accent', { at: [x, y + 0.3, z] });
  } else {
    P.add(new T.TorusGeometry(0.13, 0.04, 20, 48), 'steel', { at: [x, y + 0.17, z], ry: 0.6, edges: false });
    P.add(new T.TorusGeometry(0.075, 0.022, 14, 40), 'steel', { at: [x, y + 0.17, z], ry: 0.6, edges: false });
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * Math.PI * 2;
      const [u, v] = [Math.cos(a) * 0.1, Math.sin(a) * 0.1];
      P.add(new T.SphereGeometry(0.02, 12, 8), 'steel', { at: [x + u * Math.cos(0.6), y + 0.17 + v, z - u * Math.sin(0.6)], edges: false });
    }
  }
}

/* ---------- the stall ----------
   w × d metres; open: how many sides face an aisle (1 to 4); kind: custom | double | pavilion
   side: which side is open when two are; high: wall height; raised: platform or flat floor
   top: band | slim | arch | ring | timber | open; head: its colour; hang: sign above the stall
   wall, floor: finishes; kit: leave the inside empty, the planner furnishes it from kit.js */
export const DEFAULT = { w: 9, d: 6, open: 3, side: 'right', kind: 'custom', high: 3.95, raised: true, top: 'band', head: 'white', wall: 'mix', floor: 'oak', tower: true, hang: 'none', kit: false, room: true, led: true, plinths: 3, tables: 2, brand: 'Your Brand', colour: '#c82026' };
const INSET = 0.1;
function measures(o) {
  const { w, d } = o;
  const [X, Z] = [w / 2, d / 2];
  const two = o.kind === 'double';
  const pav = o.kind === 'pavilion';
  const island = o.open === 4;
  const left = o.open >= 3 || (o.open === 2 && o.side === 'left');
  const right = o.open >= 3 || (o.open === 2 && o.side !== 'left');
  const top = two || pav ? 'band' : o.top;
  const D = o.raised ? 0.1 : 0.02;
  const wallH = two ? 5.7 : pav ? 3.1 : o.high;
  const ringH = { slim: 0.1, timber: 0.22, arch: 0.36, ring: 0.5, open: 0 }[top] ?? Math.min(0.75, 0.34 + w * 0.05, two || pav ? 9 : Math.max(0.3, o.high - 2.2));
  const ringY = two ? 2.75 : pav ? 3.9 : top === 'ring' ? o.high + 0.35 : o.high + 0.03 - ringH;
  const totem = o.tower && !pav && w >= 4.5;
  const tw = Math.min(1.35, w * 0.16);
  const tower = { tw, th: two ? 6.3 : o.high + 0.8, tx: -X + INSET + tw / 2 + 0.1, tz: Z - 0.25 };
  // columns that carry the header
  const posts = [];
  if (['band', 'slim', 'timber'].includes(top)) {
    const k = { slim: 0.15, timber: 0.2 }[top] ?? INSET + 0.42;
    const [px, pz] = [X - k, Z - k];
    if (right) posts.push([px, pz]);
    if (left && !totem) posts.push([-px, pz]);
    if (island || pav) posts.push([px, -pz], [-px, -pz]);
    if (pav) posts.push([-px, pz]), w > 14 && posts.push([0, pz], [0, -pz]);
    if (w > 11 && !pav && right) posts.push([px, 0]);
    if (!right && w > 7) posts.push([px - 0.1, pz]);
  }
  const arches = [];
  if (top === 'arch') {
    const n = Math.max(2, Math.round(d / 1.9) + 1);
    for (let i = 0; i < n; i++) arches.push(Z - 0.24 - ((d - (island ? 0.48 : 0.6)) * i) / (n - 1));
  }
  // booths of a pavilion
  const cols = Math.max(2, Math.floor((w - 1.4) / 3));
  const rows = d >= 9 ? 2 : 1;
  return { X, Z, two, pav, island, left, right, top, D, wallH, ringH, ringY, totem, tower, posts, arches, cols, rows };
}
// the free floor and what stands in the way, for placing things in the planner
export function zones(opt) {
  const o = { ...DEFAULT, ...opt };
  const m = measures(o);
  const { X, Z } = m;
  const blocks = [];
  if (m.totem) blocks.push({ x: m.tower.tx, z: m.tower.tz, w: m.tower.tw + 0.06, d: 0.54 });
  for (const [x, z] of m.posts) blocks.push({ x, z, w: 0.36, d: 0.36 });
  for (const z of m.arches) for (const s of [-1, 1]) blocks.push({ x: s * (X - 0.22), z, w: 0.4, d: 0.34 });
  if (m.two) blocks.push({ x: X - 1.05, z: Z - 2.3, w: 1.15, d: 3.2 });
  if (m.pav) blocks.push(m.rows > 1 ? { x: 0, z: 0, w: m.cols * 3 + 0.1, d: 5.3 } : { x: 0, z: -Z + 1.97, w: m.cols * 3 + 0.1, d: 2.6 });
  return { x0: -X + (m.left ? 0.1 : 0.14), x1: X - (m.right ? 0.1 : 0.14), z0: -Z + (m.island ? 0.1 : 0.13), z1: Z - 0.1, blocks, ...m };
}
export function buildStall(opt = {}) {
  const o = { ...DEFAULT, ...opt };
  const { w, d, kit } = o;
  closeUp(!!kit);
  const mats = materials(o.colour);
  if (kit) Object.assign(mats, planMaterials(o.colour));
  const M = measures(o);
  const parts = [];
  const add = (...a) => (parts.push(new Part(...a)), parts[parts.length - 1]);
  const { X, Z, two, pav, island, left, right, top, D, wallH, ringH, ringY, totem } = M;
  const tight = Math.min(w, d) < 3.6; // small stalls lose the loose furniture first
  const skin = { slat: 'slat', brand: 'accent', dark: 'dark', moss: 'moss' }[o.wall] || 'white'; // wall finish
  const cap = o.wall === 'dark' ? 'dark' : 'white';
  const head = { brand: 'accent', dark: 'dark', oak: 'oak' }[o.head] || 'white';
  const onHead = { accent: 'onBrand', dark: 'plain' }[head] || 'letter';
  const zb = -Z + 0.12; // front face of the back wall
  const q = { deck: w * d, frame: 0, panels: 0, ring: 0, print: 0, lights: 0, screens: 0 };

  /* platform */
  let P = add('deck', 'Platform', 'floor');
  if (o.raised) P.add(slab(w, D - 0.012, d, 0.03, 0.006), 'white', { edges: slab(w, D, d, 0.03) });
  const mat = { oak: kit ? 'planks' : 'oak', brand: 'carpet', grey: 'grey', stone: 'stone', white: kit ? 'gloss' : 'white', grass: 'grass', terrazzo: 'terrazzo' }[o.floor];
  P.add(slab(w - (o.raised ? 0.06 : 0), 0.013, d - (o.raised ? 0.06 : 0), 0.02), mat, { at: [0, D - 0.012, 0], edges: o.raised ? false : slab(w, 0.013, d, 0.02) });
  if (kit) {
    // an aluminium edge all round, so that no raw board shows
    const rim = rr(w + 0.004, d + 0.004, 0.032);
    rim.holes.push(rr(w - 0.056, d - 0.056, 0.02));
    P.add(lift(rim, o.raised ? 0.022 : D + 0.002), 'metal', { at: [0, o.raised ? D - 0.02 : 0, 0], edges: false });
  }
  if (o.raised) {
  P = add('strip', 'Light strip round the platform', 'lights', { raw: false });
  P.add(box(w - 0.02, 0.018, 0.012), 'led', { at: [0, 0.03, Z + 0.004], edges: false });
  if (left) P.add(box(0.012, 0.018, d - 0.02), 'led', { at: [-X - 0.004, 0.03, 0], edges: false });
  if (right) P.add(box(0.012, 0.018, d - 0.02), 'led', { at: [X + 0.004, 0.03, 0], edges: false });
  }

  /* where things stand */
  const rw = Math.min(3, w * 0.34);
  const rd = Math.min(2.4, d * 0.42);
  const room = !kit && o.room && !pav && w >= 6 && d >= 4.5;
  const roomX = island ? 0 : -X + rw / 2 + 0.12;
  const roomZ = island ? 0 : zb + rd / 2;
  const roomH = 2.75;

  /* frame: studs behind the panels, posts and beams inside the header */
  P = add('frame', 'Frame', 'frame');
  const stud = (x, y, z, a, b, c) => (P.add(box(a, b, c), 'timber', { at: [x, y, z], edges: false }), (q.frame += Math.max(a, b, c)));
  const studs = (x0, x1, z, along, H) => {
    const L = x1 - x0;
    const n = Math.max(2, Math.round(L / 0.61) + 1);
    for (let i = 0; i < n; i++) {
      const u = x0 + 0.025 + ((L - 0.05) * i) / (n - 1);
      along === 'x' ? stud(u, D + H / 2, z, 0.045, H, 0.07) : stud(z, D + H / 2, u, 0.07, H, 0.045);
    }
    for (const y of [0.03, H * 0.33, H * 0.66, H - 0.03]) along === 'x' ? stud((x0 + x1) / 2, D + y, z, L, 0.045, 0.07) : stud(z, D + y, (x0 + x1) / 2, 0.07, 0.045, L);
  };
  const H = wallH - D;
  if (!island) studs(-X, X, zb - 0.07, 'x', H);
  if (!left) studs(-Z + 0.12, Z - 0.035, -X + 0.05, 'z', two ? 2.65 : H);
  if (!right) studs(-Z + 0.12, Z - 0.035, X - 0.05, 'z', two ? 2.65 : H);
  if (!pav && top === 'band') {
    const [a, b] = [w - 0.36, d - 0.36];
    for (const y of [ringY + 0.05, ringY + ringH - 0.05]) {
      for (const s of [-1, 1]) {
        stud(0, y, (s * b) / 2, a - 0.8, 0.05, 0.05);
        stud((s * a) / 2, y, 0, 0.05, 0.05, b - 0.8);
      }
    }
  }

  /* wall panels, one metre each */
  const wall = add('walls', 'Wall panels', 'walls');
  const panel = (x, z, ry, pw, ph, mat = 'white', y = D) => {
    wall.add(box(pw - 0.004, ph, 0.036), mat, { at: [x, y + ph / 2, z], ry, only: kit });
    q.panels += pw * ph;
  };
  const row = (x0, x1, z, along, ph, face) => {
    const L = x1 - x0;
    const n = Math.max(1, Math.round(L / 1.22));
    for (let i = 0; i < n; i++) {
      const u = x0 + (L * (i + 0.5)) / n;
      along === 'x' ? panel(u, z, 0, L / n, ph, face?.(u) || skin) : panel(z, u, Math.PI / 2, L / n, ph, skin);
    }
    if (!kit) return;
    // the joints are filled and painted over: one smooth board for each finish
    for (let i = 0, from = 0; i < n; i++) {
      const mat = (k) => (along === 'x' && face?.(x0 + (L * (k + 0.5)) / n)) || skin;
      if (i + 1 < n && mat(i + 1) === mat(i)) continue;
      const [a, b] = [x0 + (L * from) / n, x0 + (L * (i + 1)) / n];
      if (mat(i) === 'slat') {
        const side = z < 0 ? 1 : -1; // side walls face inwards
        along === 'x' ? battens(wall, b - a, ph, (a + b) / 2, D, z - 0.022, { step: 0.09, deep: 0.034, lines: 0 }) : battens(wall, b - a, ph, z - side * 0.022, D, (a + b) / 2, { ry: (side * Math.PI) / 2, step: 0.09, deep: 0.034, lines: 0 });
      } else wall.add(box(b - a, ph, 0.036), mat(i), { at: along === 'x' ? [(a + b) / 2, D + ph / 2, z] : [z, D + ph / 2, (a + b) / 2], ry: along === 'x' ? 0 : Math.PI / 2, edges: false });
      from = i + 1;
    }
  };
  if (!island) {
    row(-X, X, zb - 0.018, 'x', H, (u) => (o.wall === 'mix' && !pav && u > X * 0.42 ? 'slat' : skin));
    wall.add(box(w, H, 0.02), cap, { at: [0, D + H / 2, -Z + 0.012], edges: false });
    wall.add(box(w, 0.05, 0.14), cap, { at: [0, wallH + 0.025, -Z + 0.072], edges: false });
  }
  const sideH = two ? 2.65 : H;
  if (!left) row(-Z + 0.12, Z, -X + 0.108, 'z', sideH), wall.add(box(0.014, sideH, d), cap, { at: [-X + 0.008, D + sideH / 2, 0], edges: false }), wall.add(box(0.12, 0.05, d), cap, { at: [-X + 0.06, D + sideH + 0.025, 0] }), wall.add(box(0.13, sideH, 0.03), cap, { at: [-X + 0.065, D + sideH / 2, Z - 0.015] });
  if (!right) row(-Z + 0.12, Z, X - 0.108, 'z', sideH), wall.add(box(0.014, sideH, d), cap, { at: [X - 0.008, D + sideH / 2, 0], edges: false }), wall.add(box(0.12, 0.05, d), cap, { at: [X - 0.06, D + sideH + 0.025, 0] }), wall.add(box(0.13, sideH, 0.03), cap, { at: [X - 0.065, D + sideH / 2, Z - 0.015] });

  if (kit) finish();
  function finish() {
    const foot = ['dark', 'moss'].includes(skin) ? 'black' : 'metal';
    const h = 0.07;
    // closed ends where the back wall meets an aisle
    if (!island) for (const [s, open] of [[-1, left], [1, right]]) if (open) wall.add(box(0.03, H + 0.05, 0.146), cap, { at: [s * (X - 0.011), D + (H + 0.05) / 2, -Z + 0.071], edges: false });
    const a = -X + (left ? 0.03 : 0.126);
    const b = X - (right ? 0.03 : 0.126);
    const c = -Z + (island ? 0.03 : 0.12);
    const e = Z - 0.03;
    // skirting
    if (!island) wall.add(box(b - a, h, 0.01), foot, { at: [(a + b) / 2, D + h / 2, zb + 0.005], edges: false });
    if (!left) wall.add(box(0.01, h, e - c), foot, { at: [a + 0.005, D + h / 2, (c + e) / 2], edges: false });
    if (!right) wall.add(box(0.01, h, e - c), foot, { at: [b - 0.005, D + h / 2, (c + e) / 2], edges: false });
    // soft darkness where surfaces meet
    const dark = add('shade', 'Soft shadows', 'lights', { raw: false });
    const strip = (p, q, u, v) => {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute([...p, ...q, ...u, ...p, ...u, ...v], 3));
      g.setAttribute('normal', new T.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
      dark.add(g, 'shade', { uv: 'keep', edges: false });
    };
    const y = D + 0.003;
    const [W, U] = [0.6, 0.55]; // how far it reaches over the floor and up the wall
    const g = 0.003;
    if (!island) {
      strip([a, y, zb], [b, y, zb], [b, y, zb + W], [a, y, zb + W]);
      strip([a, y, zb + g], [b, y, zb + g], [b, y + U, zb + g], [a, y + U, zb + g]);
    }
    for (const [open, x, s] of [[left, a, 1], [right, b, -1]]) {
      if (open) continue;
      strip([x, y, c], [x, y, e], [x + s * W, y, e], [x + s * W, y, c]);
      strip([x + s * g, y, c], [x + s * g, y, e], [x + s * g, y + U, e], [x + s * g, y + U, c]);
      if (island) continue;
      strip([x, D, zb + g], [x, D + sideH, zb + g], [x + s * W, D + sideH, zb + g], [x + s * W, D, zb + g]);
      strip([x + s * g, D, zb], [x + s * g, D + sideH, zb], [x + s * g, D + sideH, zb + W], [x + s * g, D, zb + W]);
    }
    // round the feet of tower and columns
    const round = (cx, cz, w2, d2, k) => {
      const inner = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [cx + (i * w2) / 2, y, cz + (j * d2) / 2]);
      const outer = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [clampTo(cx + i * (w2 / 2 + k), -X, X), y, clampTo(cz + j * (d2 / 2 + k), -Z, Z)]);
      for (let i = 0; i < 4; i++) strip(inner[i], inner[(i + 1) % 4], outer[(i + 1) % 4], outer[i]);
    };
    if (totem) round(M.tower.tx, M.tower.tz, M.tower.tw, 0.46, 0.4);
    for (const [x, z] of M.posts) round(x, z, ['slim', 'timber'].includes(top) ? 0.2 : 0.36, ['slim', 'timber'].includes(top) ? 0.2 : 0.36, 0.22);
  }

  /* meeting room */
  if (room) {
    P = add('room', 'Meeting room', 'walls');
    const [x0, x1, z1] = [roomX - rw / 2, roomX + rw / 2, roomZ + rd / 2];
    P.add(box(0.07, roomH, rd), 'accent', { at: [x1, D + roomH / 2, roomZ] });
    if (left || island) P.add(box(0.07, roomH, rd), 'white', { at: [x0, D + roomH / 2, roomZ] });
    if (island) P.add(box(rw, roomH, 0.07), 'white', { at: [roomX, D + roomH / 2, roomZ - rd / 2] });
    P.add(box(rw + 0.07, 0.3, 0.09), 'white', { at: [roomX, D + roomH - 0.15, z1] });
    P.add(box(rw + 0.07, 0.03, rd), 'white', { at: [roomX, D + roomH, roomZ] });
    P.add(box(rw - 0.06, 0.05, 0.05), 'black', { at: [roomX, D + 0.025, z1] });
    const n = 3;
    for (let i = 0; i <= n; i++) P.add(box(0.035, roomH - 0.3, 0.05), 'black', { at: [x0 + 0.05 + ((rw - 0.1) * i) / n, D + (roomH - 0.3) / 2, z1], edges: false });
    P.add(box(rw - 0.1, roomH - 0.35, 0.012), 'glass', { at: [roomX, D + (roomH - 0.3) / 2, z1] });
    P.add(box(rw - 0.1, 0.62, 0.016), 'frost', { at: [roomX, D + 1.15, z1], edges: false });
    P.add(box(0.02, 0.5, 0.04), 'steel', { at: [x0 + 0.05 + (rw - 0.1) * 0.61, D + 1.05, z1 + 0.05], edges: false });
    q.panels += rd * roomH * 2 + rw * 0.3 + rw * rd;
  }

  /* header */
  P = add('ring', pav ? 'Canopy' : 'Header', 'header');
  const ring = (a, b, r, t) => {
    const s = rr(a, b, r);
    s.holes.push(rr(a - t * 2, b - t * 2, Math.max(0.02, r - t)));
    return s;
  };
  const inset = INSET;
  const [ra, rb] = [w - inset * 2, d - inset * 2];
  const rad = Math.min(0.7, Math.min(w, d) * 0.12);
  const topY = ringY + ringH;
  // the round header: a circle, or a long loop when the stall is much wider than it is deep
  const oval = { b: Math.min(w, d) * 0.72, a: 0 };
  oval.a = Math.abs(w - d) < Math.min(w, d) * 0.6 ? oval.b : Math.max(w, d) * 0.72;
  const along = w >= d;
  const loop = (g = 0) => (along ? rr(oval.a - g * 2, oval.b - g * 2, oval.b / 2 - g) : rr(oval.b - g * 2, oval.a - g * 2, oval.b / 2 - g));
  const hoop = (g, t) => {
    const s = loop(g);
    s.holes.push(loop(g + t));
    return s;
  };
  const cable = (x, z, y, up = 1.5) => P.add(box(0.012, up, 0.012), 'metal', { at: [x, y + up / 2, z], edges: false });
  if (top === 'band') {
    P.add(lift(ring(ra, rb, rad, 0.2), ringH, 0.012, 16), head, { at: [0, ringY, 0], edges: lift(ring(ra, rb, rad, 0.2), ringH, 0, 16) });
    P.add(lift(ring(ra - 0.002, rb - 0.002, rad, 0.204), 0.05, 0, 16), head === 'accent' ? 'white' : 'accent', { at: [0, ringY - 0.05, 0], edges: false });
    q.ring = 2 * (ra + rb);
    q.panels += q.ring * ringH * 2;
    if (!pav) {
      // oak battens across the open top
      const from = two ? -Z + 0.4 : -Z + 0.5;
      let nth = 0;
      for (let z = Z - 0.75; z > (two ? Z * 0.12 : from); z -= 0.42) P.add(box(ra - 0.42, 0.13, 0.045), 'oak', { at: [0, ringY + ringH * 0.42, z], edges: nth++ % 3 ? false : undefined });
    } else {
      for (let x = -ra / 2 + 1.2; x < ra / 2 - 0.6; x += 1.2) P.add(box(0.05, 0.16, rb - 0.4), 'oak', { at: [x, ringY + ringH * 0.4, 0] });
    }
    P = add('halo', 'Light line under the header', 'lights', { raw: false });
    P.add(lift(ring(ra - 0.42, rb - 0.42, Math.max(0.02, rad - 0.2), 0.03), 0.02, 0, 12), 'led', { at: [0, ringY + 0.06, 0], edges: false });
    P.add(lift(ring(ra - 0.09, rb - 0.09, rad - 0.045, 0.03), 0.012, 0, 12), 'led', { at: [0, ringY - 0.06, 0], edges: false });
  } else if (top === 'slim' || top === 'timber') {
    const t = top === 'slim' ? 0.1 : 0.14;
    P.add(lift(ring(ra, rb, 0.02, t), ringH, 0, 4), head, { at: [0, ringY, 0] });
    if (top === 'slim') for (let k = 1, n = Math.max(2, Math.round(w / 1.8)); k < n; k++) P.add(box(0.06, 0.06, rb - 0.2), head, { at: [-ra / 2 + (ra * k) / n, ringY + 0.05, 0] });
    else for (let k = 1, n = Math.max(3, Math.round(d / 0.55)); k < n; k++) P.add(box(ra - 0.28, 0.16, 0.07), head, { at: [0, ringY + 0.13, -rb / 2 + (rb * k) / n] });
    q.ring = 2 * (ra + rb);
    P = add('halo', 'Light line under the header', 'lights', { raw: false });
    P.add(lift(ring(ra - t * 2 + 0.004, rb - t * 2 + 0.004, 0.02, 0.02), 0.03, 0, 4), 'led', { at: [0, ringY + 0.02, 0], edges: false });
  } else if (top === 'arch') {
    const [aw, ah] = [w - 0.24, topY - D];
    const gate = (g) => {
      const [x, y, k] = [aw / 2 - g, ah - g, Math.min(0.75, aw * 0.16) - g * 0.8];
      const s = new T.Shape();
      s.moveTo(-x, 0);
      s.lineTo(-x, y - k);
      s.absarc(-x + k, y - k, k, Math.PI, Math.PI / 2, true);
      s.absarc(x - k, y - k, k, Math.PI / 2, 0, true);
      s.lineTo(x, 0);
      return { s, x, y, k };
    };
    const portal = (g, t) => {
      const [a, b] = [gate(g), gate(g + t)];
      a.s.lineTo(b.x, 0);
      a.s.lineTo(b.x, b.y - b.k);
      a.s.absarc(b.x - b.k, b.y - b.k, b.k, 0, Math.PI / 2, false);
      a.s.absarc(-b.x + b.k, b.y - b.k, b.k, Math.PI / 2, Math.PI, false);
      a.s.lineTo(-b.x, 0);
      return a.s;
    };
    const solidArch = new T.ExtrudeGeometry(portal(0, 0.22), { depth: 0.16, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -0.08);
    const lit = new T.ExtrudeGeometry(portal(0.215, 0.015), { depth: 0.03, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -0.015);
    const H0 = parts[parts.length - 1];
    const L0 = add('halo', 'Light line in the arches', 'lights', { raw: false });
    for (const z of M.arches) {
      H0.add(solidArch, head, { at: [0, D, z] });
      L0.add(lit, 'led', { at: [0, D, z], edges: false });
      q.ring += aw + ah * 2;
    }
  } else if (top === 'ring') {
    P.add(lift(hoop(0, 0.09), ringH, 0, 40), head, { at: [0, ringY, 0] });
    for (const [x, z] of [[0.28, 0.36], [-0.28, 0.36], [0.28, -0.36], [-0.28, -0.36]]) cable(x * (along ? oval.a : oval.b), z * (along ? oval.b : oval.a) * 0.98, topY - 0.05);
    q.ring = 2 * (oval.a + oval.b);
    P = add('halo', 'Light line under the header', 'lights', { raw: false });
    P.add(lift(hoop(0.02, 0.05), 0.02, 0, 40), 'led', { at: [0, ringY - 0.02, 0], edges: false });
  }
  if (top === 'open') parts.pop();

  /* sign hung from the roof of the hall */
  const hangY = topY + (top === 'ring' ? 1 : 1.3);
  const hang = pav || two ? 'none' : o.hang;
  const hs = clampTo(Math.min(w, d) * 0.55, 1.4, 4);
  const hh = clampTo(hs * 0.32, 0.6, 1.1);
  if (hang !== 'none') {
    P = add('hang', 'Hanging sign', 'graphics', { raw: false });
    const s = hang === 'round' ? rr(hs, hs, hs / 2) : rr(hs, hs, 0.04);
    s.holes.push(hang === 'round' ? rr(hs - 0.1, hs - 0.1, hs / 2 - 0.05) : rr(hs - 0.1, hs - 0.1, 0.02));
    P.add(lift(s, hh, 0, 40), 'accent', { at: [0, hangY, 0] });
    for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) cable(x * hs * 0.34, z * hs * 0.34, hangY + hh - 0.05, 1.3);
    q.print += hs * 4 * hh;
  }

  /* columns */
  P = add('posts', 'Columns', 'header');
  const thin = { slim: 0.1, timber: 0.14 }[top];
  for (const [x, z] of M.posts) {
    if (thin) P.add(box(thin, ringY - D, thin), head, { at: [x, D + (ringY - D) / 2, z] });
    else P.add(slab(0.3, ringY - D, 0.3, 0.05), 'oak', { at: [x, D, z], tall: true });
    P.add(slab(thin ? thin + 0.1 : 0.36, thin ? 0.015 : 0.05, thin ? thin + 0.1 : 0.36, thin ? 0.02 : 0.06), 'black', { at: [x, D, z], edges: false });
  }
  if (kit && !Object.keys(P.by).length) parts.pop();
  const px = X - inset - 0.42;
  const pz = Z - inset - 0.42;

  /* tower in the brand colour */
  const { tw, th, tx, tz } = M.tower;
  if (totem) {
    P = add('tower', 'Tower', 'header');
    P.add(slab(tw, th - D, 0.46, 0.05, 0.008), 'accent', { at: [tx, D, tz], edges: slab(tw, th - D, 0.46, 0.05) });
    P.add(box(tw - 0.04, 0.012, 0.48), 'led', { at: [tx, th - 0.18, tz], edges: false });
    q.panels += (tw + 0.46) * 2 * th;
  }

  /* upper floor */
  if (two) {
    P = add('upper', 'Upper floor and stairs', 'frame');
    const ud = d * 0.56;
    const uz = -Z + 0.12 + ud / 2;
    P.add(box(w - 0.5, 0.16, ud), 'white', { at: [0, 3.0, uz] });
    P.add(box(w - 0.54, 0.014, ud - 0.04), 'oak', { at: [0, 3.088, uz], edges: false });
    const top = 3.1 + 0.5;
    P.add(box(w - 0.5, 1, 0.014), 'glass', { at: [0, top, uz + ud / 2 - 0.05] });
    P.add(box(w - 0.5, 0.045, 0.05), 'metal', { at: [0, top + 0.52, uz + ud / 2 - 0.05], edges: false });
    for (const s of [-1, 1]) {
      P.add(box(0.014, 1, ud), 'glass', { at: [s * (X - 0.27), top, uz] });
      P.add(box(0.05, 0.045, ud), 'metal', { at: [s * (X - 0.27), top + 0.52, uz], edges: false });
    }
    // stairs climb along the open right side
    const n = 15;
    for (let i = 0; i < n; i++) P.add(box(0.95, 0.045, 0.27), 'oak', { at: [X - 1.05, D + ((i + 1) * 2.95) / n, Z - 0.9 - i * 0.2] });
    for (const s of [-0.5, 0.5]) P.add(box(0.04, 0.22, Math.hypot(n * 0.2, 2.95)), 'black', { at: [X - 1.05 + s, D + 1.5, Z - 0.9 - (n * 0.2) / 2 + 0.1], rx: Math.atan2(2.95, n * 0.2), edges: undefined });
    P = add('loungeUp', 'Upstairs lounge', 'furniture', { raw: false });
    const count = Math.max(1, Math.floor((w - 3) / 2.4));
    for (let i = 0; i < count; i++) {
      const x = -X + 1.7 + i * 2.4;
      (kit ? roundTable : table)(P, x, uz, 0.36, 0.72, 3.1);
      (kit ? seat : chair)(P, x - 0.7, uz, -Math.PI / 2, 'fabric', 3.1), (kit ? seat : chair)(P, x + 0.7, uz, Math.PI / 2, 'carpet', 3.1);
    }
  }

  /* screens and prints */
  const free0 = island ? roomX - 1.6 : (room ? -X + rw + 0.3 : -X + 0.3);
  const free1 = island ? roomX + 1.6 : X * 0.4;
  const mid = (free0 + free1) / 2;
  const span = free1 - free0;
  const sw = Math.min(3.4, span * 0.86);
  const sh = Math.min((sw * 9) / 16, 1.95);
  if (!kit && o.led && !pav && !island && sw > 1.1) {
    P = add('screen', 'LED wall', 'graphics', { raw: false });
    P.add(box(sw + 0.08, sh + 0.08, 0.08), 'black', { at: [mid, D + 0.95 + sh / 2, zb + 0.04] });
    P.add(new T.PlaneGeometry(sw, sh), 'screen', { at: [mid, D + 0.95 + sh / 2, zb + 0.0835], uv: 'keep', edges: false });
    P.add(box(sw * 0.9, 0.5, 0.36), 'white', { at: [mid, D + 0.34, zb + 0.2] });
    P.add(box(sw * 0.9, 0.03, 0.38), 'oak', { at: [mid, D + 0.605, zb + 0.2], edges: false });
    q.screens += sw * sh;
  }
  if (!pav) {
    P = add('print', 'Printed graphics', 'graphics', { raw: false });
    const gw = kit ? 0 : Math.min(2, X * 0.5);
    const gh = gw * 1.28;
    if (!island && gw > 0.7) {
      const gx = X * 0.42 + (X * 0.58) / 2 - 0.05;
      P.add(box(gw + 0.05, gh + 0.05, 0.07), 'metal', { at: [gx, D + 0.75 + gh / 2, zb + 0.035] });
      P.add(new T.PlaneGeometry(gw, gh), 'print', { at: [gx, D + 0.75 + gh / 2, zb + 0.0735], uv: 'keep', edges: false });
      q.print += gw * gh;
    }
    if (island && room) {
      P.add(new T.PlaneGeometry(rw - 0.3, 2.1), 'screen', { at: [roomX, D + 1.4, roomZ - rd / 2 - 0.04], ry: Math.PI, uv: 'keep', edges: false });
      P.add(new T.PlaneGeometry(rd * 0.8, rd), 'print', { at: [roomX - rw / 2 - 0.04, D + 1.4, roomZ], ry: -Math.PI / 2, uv: 'keep', edges: false });
      q.print += rd * rd * 0.8;
      q.screens += (rw - 0.3) * 2.1;
    }
    if (room && left && !island) {
      const s = Math.min(rd * 0.8, 1.7);
      P.add(new T.PlaneGeometry(s, s * 1.28), 'print', { at: [roomX - rw / 2 - 0.038, D + 0.3 + s * 0.64, roomZ], ry: -Math.PI / 2, uv: 'keep', edges: new T.PlaneGeometry(s, s * 1.28) });
      q.print += s * s * 1.28;
    }
    if (totem) {
      P.add(box(tw * 0.62 + 0.05, tw * 1.1 + 0.05, 0.03), 'black', { at: [tx, D + 1.55, tz + 0.235] });
      P.add(new T.PlaneGeometry(tw * 0.62, tw * 1.1), 'screenP', { at: [tx, D + 1.55, tz + 0.2515], uv: 'keep', edges: false });
      q.screens += tw * 0.62 * tw * 1.1;
    }
    if (!Object.keys(P.by).length) parts.pop();
  }

  /* furniture; the planner brings its own */
  const cw = Math.min(2.1, w * 0.3);
  const cx = tight ? X - cw / 2 - 0.4 : Math.min(X - cw / 2 - 1.35, w * 0.1);
  const cz = Z - 0.95;
  if (kit && !pav) {
    // nothing here: see kit.js
  } else if (!pav) {
    P = add('counter', 'Reception counter', 'furniture');
    P.add(slab(cw - 0.08, 0.1, 0.5, 0.22), 'black', { at: [cx, D, cz], edges: false });
    P.add(slab(cw, 0.86, 0.58, 0.26, 0.006), 'white', { at: [cx, D + 0.1, cz], edges: slab(cw, 0.86, 0.58, 0.26) });
    P.add(slab(cw + 0.004, 0.09, 0.584, 0.262), 'accent', { at: [cx, D + 0.1, cz], edges: false });
    P.add(slab(cw + 0.05, 0.04, 0.64, 0.29), 'oak', { at: [cx, D + 0.96, cz] });
    q.panels += cw * 2.4;
    P = add('lounge', 'Tables and chairs', 'furniture', { raw: false });
    const n = tight ? 0 : Math.max(0, Math.min(o.tables, Math.floor((w - 2.4) / 2)));
    const lz = island ? Z * 0.3 + 0.55 : -Z * 0.02 + (two ? 0.35 : 0);
    const lx0 = island ? -X * 0.55 : room ? -X * 0.38 : -X * 0.55;
    for (let i = 0; i < n; i++) {
      const x = lx0 + i * 2.05;
      const z = lz + (i % 2 ? -0.35 : 0.35) * (d > 5 ? 1 : 0.4) + (room ? 0.35 : 0);
      if (x > X - 1.9) break;
      table(P, x, z, 0.38);
      for (let k = 0; k < 3; k++) {
        const a = k * 2.094 + i * 0.8 + 0.4;
        chair(P, x + Math.sin(a) * 0.72, z + Math.cos(a) * 0.72, a, k === 1 ? 'carpet' : 'fabric');
      }
    }
    if (room) {
      table(P, roomX, roomZ - 0.1, 0.45);
      for (const a of [0.6, 2.2, 3.8, 5.3]) chair(P, roomX + Math.sin(a) * 0.8, roomZ - 0.1 + Math.cos(a) * 0.66, a);
    }
    P.group.position.y = D;
    if (!Object.keys(P.by).length) parts.pop();
    if (o.plinths) {
      P = add('plinths', 'Product plinths', 'furniture', { raw: false });
      const room4 = Math.min(o.plinths, Math.max(1, Math.floor((d - 2.2) / 1.05)));
      for (let i = 0; i < room4; i++) {
        const x = island ? -X + 0.8 : X - 0.95 - (!right ? 0.2 : 0);
        const z = pz - 1.35 - i * 1.1;
        if (z < -Z + 0.6 || (two && !island)) break;
        P.add(slab(0.52, 0.86, 0.52, 0.03), 'white', { at: [x, D, z] });
        P.add(slab(0.524, 0.05, 0.524, 0.032), 'accent', { at: [x, D + 0.8, z], edges: false });
        product(P, i, x, D + 0.86, z);
        P.add(box(0.46, 0.46, 0.46), 'glass', { at: [x, D + 0.86 + 0.23, z] });
      }
      if (!Object.keys(P.by).length) parts.pop();
    }
    P = add('plants', 'Plants', 'furniture', { raw: false });
    if (totem) plant(P, tx + tw / 2 + 0.34, tz + 0.02, 0.9, D, 2);
    if (right) plant(P, px, pz - 0.46, 0.8, D, 5);
    else if (!tight) plant(P, Math.min(cx + cw / 2 + 0.3, X - 0.5), cz, 0.8, D, 5);
    if (room && !island) plant(P, roomX + rw / 2 + 0.3, roomZ + rd / 2 - 0.2, 1, D, 9);
  } else {
    // pavilion: rows of equal booths under one canopy
    P = add('booths', 'Member booths', 'walls');
    const names = add('boards', 'Booth name boards', 'graphics', { raw: false });
    const bits = add('counters', 'Booth counters and seats', 'furniture', { raw: false });
    const cols = Math.max(2, Math.floor((w - 1.4) / 3));
    const rows = d >= 9 ? 2 : 1;
    for (let r = 0; r < rows; r++) {
      const dir = rows === 1 || r === 0 ? 1 : -1;
      const zc = rows === 1 ? -Z + 1.7 : 0;
      for (let i = 0; i < cols; i++) {
        const x = (i - (cols - 1) / 2) * 3;
        const z = zc + dir * 1.35 * (rows === 1 ? 0.2 : 1);
        if (rows > 1 || island) P.add(box(3, 2.5, 0.05), 'white', { at: [x, D + 1.25, zc] });
        P.add(box(0.05, 2.5, 2.4), 'white', { at: [x - 1.5, D + 1.25, z] });
        if (i === cols - 1) P.add(box(0.05, 2.5, 2.4), 'white', { at: [x + 1.5, D + 1.25, z] });
        P.add(box(3, 0.34, 0.07), 'accent', { at: [x, D + 2.5, z + dir * 1.2] });
        names.add(new T.PlaneGeometry(1.5, 1.1), 'print', { at: [x, D + 1.55, z - dir * 1.2 + dir * 0.13], ry: dir > 0 ? 0 : Math.PI, uv: 'keep', edges: new T.PlaneGeometry(1.5, 1.1) });
        bits.add(slab(1, 0.9, 0.45, 0.12), 'white', { at: [x - 0.6, D, z + dir * 0.85] });
        bits.add(slab(1.04, 0.035, 0.5, 0.14), 'oak', { at: [x - 0.6, D + 0.9, z + dir * 0.85], edges: false });
        (kit ? seat : chair)(bits, x + 0.75, z + dir * 0.2, dir > 0 ? Math.PI * 0.75 : Math.PI * 0.25);
        q.panels += 14;
        q.print += 1.65;
      }
    }
    P = add('plants', 'Plants', 'furniture', { raw: false });
    if (kit) for (const q of [-1, 1]) put(P, 'ficus', { at: [q * px, D, pz - 0.42], ry: q });
    else plant(P, px, pz + 0.05 - 0.45, 1, D, 5), plant(P, -px, pz - 0.4, 1, D, 7);
  }

  /* spotlights and the light they throw */
  P = add('spots', 'Spotlights', 'lights', { raw: false });
  const G = add('glow', 'Light', 'lights', { raw: false });
  const bars = M.posts.length > 0 || top === 'band'; // something at the front edge to fix them to
  const each = 1.5;
  const lampOn = kit ? armSpot : spot;
  const nx = Math.max(2, Math.round((w - 1.2) / each));
  for (let i = 0; i < nx; i++) {
    const x = -X + 0.8 + ((w - 1.6) * i) / (nx - 1);
    if (bars && !(totem && x < tx + tw / 2)) lampOn(P, x, topY, Z - inset - 0.12, 0), q.lights++;
    if (!island && !pav) {
      if (!two && !(room && x < -X + rw)) {
        lampOn(P, x, wallH, zb, 0);
        q.lights++;
        G.add(new T.PlaneGeometry(1.5, 3).translate(0, -1.5, 0), 'glow', { at: [x, wallH - 0.05, zb + 0.012], uv: 'keep', edges: false });
      }
    }
  }
  if (room && !island) G.add(new T.PlaneGeometry(rw, 2.4).translate(0, -1.2, 0), 'glow', { at: [roomX, D + roomH - 0.05, zb + 0.01], uv: 'keep', edges: false });
  if (right && bars) {
    const nz = Math.max(1, Math.round((d - 1.4) / 1.6));
    for (let i = 0; i < nz; i++) lampOn(P, X - inset - 0.12, topY, Z - 1 - i * 1.6, Math.PI / 2), q.lights++;
  }
  if (!Object.keys(G.by).length) parts.pop();
  if (!Object.keys(P.by).length) parts.splice(parts.indexOf(P), 1);

  /* the name */
  const nameAt = [];
  const front = (mat, s) => nameAt.push({ mat, ...s });
  const nameW = Math.min(w * 0.5, 5.2);
  const nameX = totem ? Math.min((tx + tw / 2 + X - rad) / 2, X) : 0;
  const sideW = Math.min(d * 0.55, 4);
  if (top === 'band') {
    const lh = ringH * 0.56;
    const y = ringY + (ringH - lh) / 2;
    front(onHead, { at: [nameX, y, Z - inset], ry: 0, w: nameW, h: lh, deep: 0.045 });
    if (right) front(onHead, { at: [X - inset, y, 0], ry: Math.PI / 2, w: sideW, h: lh, deep: 0.045 });
    if (left) front(onHead, { at: [-X + inset, y, 0], ry: -Math.PI / 2, w: sideW, h: lh, deep: 0.045 });
    if (island || pav) front(onHead, { at: [0, y, -Z + inset], ry: Math.PI, w: nameW, h: lh, deep: 0.045 });
  } else if (top === 'ring') {
    const lh = ringH * 0.56;
    const y = ringY + (ringH - lh) / 2;
    const R = oval.b / 2;
    const flatW = oval.a - oval.b;
    const [hx, hz] = along ? [oval.a / 2, R] : [R, oval.a / 2];
    // long loops carry flat lettering on the straight, round ones letters bent to the curve
    const on = (ry, x, z, straight) => front(onHead, { at: [x, y, z], ry, w: straight ? flatW * 0.92 : Math.min(R * 1.5, 4.5), h: lh, deep: 0.04, bend: straight ? 0 : R });
    on(0, 0, hz, along && flatW > 1.2), on(Math.PI / 2, hx, 0, !along && flatW > 1.2), on(-Math.PI / 2, -hx, 0, !along && flatW > 1.2);
    if (island) on(Math.PI, 0, -hz, along && flatW > 1.2);
  } else if (top === 'open') {
    if (!island) front(skin === 'accent' ? 'onBrand' : skin === 'dark' || skin === 'moss' ? 'plain' : 'letter', { at: [0, wallH - 0.72, zb + 0.004], ry: 0, w: Math.min(w * 0.6, 5), h: Math.min(0.5, w * 0.08), deep: 0.05 });
  } else {
    // letters stand on the beam
    const lh = Math.min(0.5, 0.22 + w * 0.035);
    const stand = (x, z, ry, W) => front('letter', { at: [x, topY - 0.01, z], ry, w: W, h: lh, deep: 0.06, foot: true });
    const zf = top === 'arch' ? M.arches[0] - 0.03 : Z - inset - 0.08;
    stand(top === 'arch' ? 0 : nameX, zf, 0, nameW);
    if (top !== 'arch' && right) stand(X - inset - 0.08, 0, Math.PI / 2, sideW);
    // on the far sides stands a sign with the name on both faces, so nobody reads it backwards
    const board = (x, z, ry, W) => {
      parts.find((p) => p.key === 'ring').add(box(W + 0.3, lh + 0.12, 0.04), head, { at: [x, topY + lh / 2 + 0.05, z], ry });
      for (const s of kit ? [1, -1] : [1]) front(onHead, { at: [x + Math.sin(ry) * 0.02 * s, topY + 0.05, z + Math.cos(ry) * 0.02 * s], ry: s > 0 ? ry : ry + Math.PI, w: W, h: lh, deep: 0.03 });
    };
    if (top !== 'arch' && left && !totem) board(-X + inset + 0.08, 0, -Math.PI / 2, Math.min(sideW, lh * 5));
    if (island) board(0, top === 'arch' ? M.arches[M.arches.length - 1] : -Z + inset + 0.08, Math.PI, Math.min(nameW, lh * 6));
  }
  if (hang !== 'none') for (const ry of hang === 'round' ? [0.35, 2.45, -1.75] : [0, Math.PI / 2, Math.PI, -Math.PI / 2]) front('onBrand', { at: [Math.sin(ry) * hs * 0.5, hangY + hh * 0.26, Math.cos(ry) * hs * 0.5], ry, w: hs * (hang === 'round' ? 0.8 : 0.84), h: hh * 0.48, deep: 0.02, bend: hang === 'round' ? hs / 2 : 0 });
  if (!pav && !kit) front('letter', { at: [cx, D + 0.45, cz + 0.29], ry: 0, w: cw * 0.6, h: 0.17, deep: 0.014 });
  if (totem) front(kit ? 'onBrand' : 'letterW', { at: [tx, D + (two ? 3.6 : Math.max(1.9, th - 1.8 + 0.1)), tz + 0.23], ry: 0, w: tw * 0.6, h: 0.72, deep: 0.03, one: true });

  const root = new T.Group();
  const names = new Part('letters', 'Letters', 'graphics', { raw: false });
  parts.push(names);
  const line = {};
  parts.forEach((p, i) => {
    if (p !== names) p.done(mats);
    if (p.lines.length) {
      line[p.key] = drawn(p.lines, i + 1);
      p.group.add(line[p.key]);
      delete p.lines;
    }
    p.home = p.group.position.clone();
    root.add(p.group);
  });

  /* pictures on screens */
  const cs = canvas(960, 540);
  const cp = canvas(400, 512);
  const cv = canvas(360, 640);
  const ts = texture(cs);
  const tp = texture(cp);
  const tv = texture(cv);
  mats.screen.emissiveMap = ts;
  mats.screenP.emissiveMap = tv;
  mats.print.map = mats.print.emissiveMap = tp;
  const plate = {};
  // the letters stand off their board and light it from behind
  const glows = [];
  function glowBehind(s, M) {
    const t = s.one ? [...o.brand][0].toUpperCase() : o.brand;
    const k = fit(t, s.w, s.h);
    const e = trace(t);
    const [W, H] = [e.w * k + s.h * 1.5, s.h * 2];
    const px = Math.min(1024 / W, 220 / H);
    const c = canvas(Math.max(8, Math.round(W * px)), Math.max(8, Math.round(H * px)));
    const x = c.getContext('2d');
    const up = (s.h - k * 0.74) / 2;
    x.shadowColor = '#fff', (x.shadowOffsetX = 4000), (x.fillStyle = '#fff');
    x.beginPath();
    for (const p of e.loops) p.forEach((a, i) => x[i ? 'lineTo' : 'moveTo']((a[0] * k - (e.w * k) / 2 + W / 2) * px - 4000, (H - (a[1] * k + up + s.h * 0.5)) * px)), x.closePath();
    for (const blur of [0.34, 0.12]) (x.shadowBlur = s.h * blur * px), x.fill('evenodd');
    const m = mats.halo.clone();
    (m.map = texture(c)), (m.color = mats.halo.color), (m.opacity = mats.halo.opacity);
    glows.push(m);
    const g = new T.PlaneGeometry(W, H, s.bend ? 24 : 1, 1).translate(0, s.h / 2, 0.003);
    if (s.bend) bend(g.attributes.position.array, s.bend);
    const q = new T.Mesh(g.applyMatrix4(M), m);
    q.layers.set(2);
    q.name = 'halo';
    return q;
  }
  const api = {
    root, parts, mats, size: { w, d, ringY, ringH, wallH, th, D }, opt: o, names: nameAt, qty: q,
    part: (k) => parts.find((p) => p.key === k),
    setBrand(text) {
      o.brand = text || 'Your Brand';
      for (const m of glows.splice(0)) m.map.dispose(), m.dispose();
      for (const c of [...names.group.children]) names.group.remove(c), c.geometry.dispose();
      const L = [];
      const v = new T.Vector3();
      nameAt.forEach((s) => {
        const M = new T.Matrix4().makeRotationY(s.ry).setPosition(...s.at);
        const seg = [];
        const line = (a, b) => { for (const c of [a, b]) seg.push(c[0], c[1], s.deep + 0.002); };
        let m;
        if (o.logo) {
          const k = Math.min(s.w / o.logo.img.width, (s.h * 1.25) / o.logo.img.height);
          const [W, H] = [o.logo.img.width * k, o.logo.img.height * k];
          const y = s.foot ? 0.03 : (s.h - H) / 2;
          const g = new T.PlaneGeometry(W, H, s.bend ? 24 : 1, 1).translate(0, y + H / 2, 0.012);
          if (s.bend) bend(g.attributes.position.array, s.bend);
          m = new T.Mesh(g.applyMatrix4(M), mats[{ letter: 'logo', plain: 'logoD' }[s.mat] || 'logoB']);
          m.layers.set(2);
          const c = [[-W / 2, y], [W / 2, y], [W / 2, y + H], [-W / 2, y + H]];
          c.forEach((a, i) => line(a, c[(i + 1) % 4]));
        } else {
          const t = s.one ? [...o.brand][0].toUpperCase() : o.brand;
          const g = letterGeometry(t, s.w, s.h, s.deep);
          const H2 = g.userData.size;
          const up = s.foot ? 0 : (s.h - H2 * 0.74) / 2; // capitals are about three quarters of the font size
          g.translate(0, up, 0);
          if (s.bend) bend(g.attributes.position.array, s.bend);
          m = new T.Mesh(g.applyMatrix4(M), mats[s.mat]);
          m.castShadow = true;
          const e = trace(t).loops;
          const k = fit(t, s.w, s.h);
          const half = (trace(t).w * k) / 2;
          const at = (a) => [a[0] * k - half, a[1] * k + up];
          e.forEach((p) => p.forEach((a, i) => line(at(a), at(p[(i + 1) % p.length]))));
        }
        m.name = 'letters.' + s.mat;
        names.group.add(m);
        if (kit && !s.foot && !o.logo) names.group.add(glowBehind(s, M));
        if (s.bend) bend(seg, s.bend);
        for (let i = 0; i < seg.length; i += 3) v.set(seg[i], seg[i + 1], seg[i + 2]).applyMatrix4(M).toArray(seg, i);
        L.push(new Float32Array(seg));
      });
      names.group.add(drawn(L, 77));
      api.paint(0, true);
    },
    setColour(hex) {
      o.colour = hex;
      for (const k of ['accent', 'carpet', 'felt']) mats[k]?.color.set(hex);
      mats.letter.color.set(kit ? legible(hex) : hex);
      mats.onBrand?.color.set(inkOn(hex));
      api.paint(0, true);
    },
    // { img, white, dark }: three canvases of the visitor's logo, or null for lettering
    setLogo(l) {
      o.logo = l;
      for (const [k, c] of [['logo', l?.img], ['logoD', l?.white]]) mats[k].map?.dispose(), (mats[k].map = c ? texture(c) : null), (mats[k].needsUpdate = true);
      api.setBrand(o.brand);
    },
    // name plates for counters: the logo if there is one, otherwise the name
    plates() {
      const light = inkOn(o.colour) === '#ffffff';
      for (const [k, ink, img] of [['label', legible(o.colour), o.logo?.img], ['labelW', inkOn(o.colour), o.logo && (light ? o.logo.white : o.logo.dark)]]) {
        const c = (plate[k] ??= canvas(512, 128));
        const x = c.getContext('2d');
        x.clearRect(0, 0, 512, 128);
        if (img) stamp(x, img, 16, 8, 480, 112);
        else {
          let s = 104;
          x.font = `700 ${s}px "Inter Variable",Arial,sans-serif`;
          const m = x.measureText(o.brand).width;
          if (m > 490) x.font = `700 ${(s *= 490 / m)}px "Inter Variable",Arial,sans-serif`;
          x.fillStyle = ink;
          x.textAlign = 'center';
          x.textBaseline = 'middle';
          x.fillText(o.brand, 256, 68);
        }
        mats[k].map ??= texture(c);
        mats[k].map.needsUpdate = true;
      }
      const want = o.logo && (light ? o.logo.white : o.logo.dark);
      if (mats.logoB.map?.image !== want) mats.logoB.map?.dispose(), (mats.logoB.map = want ? texture(want) : null), (mats.logoB.needsUpdate = true);
    },
    paint(t, all) {
      film(cs.getContext('2d'), 960, 540, t, o);
      ts.needsUpdate = true;
      const v = cv.getContext('2d');
      v.save();
      film(v, 360, 640, t + 4, o);
      v.restore();
      tv.needsUpdate = true;
      if (all) poster(cp.getContext('2d'), 400, 512, o), (tp.needsUpdate = true);
      if (all && kit) api.plates();
    },
    // the light behind the letters
    glow(colour, k) {
      mats.halo?.color.set(colour).multiplyScalar(k);
    },
    // 0: dark, 1: everything switched on
    lights(k, screens = k) {
      mats.led.emissiveIntensity = 3.4 * k;
      mats.lens.emissiveIntensity = 5 * k;
      mats.glow.opacity = 0.5 * k;
      mats.letterW.emissiveIntensity = 0.3 + 0.7 * k;
      mats.screen.emissiveIntensity = mats.screenP.emissiveIntensity = 1.15 * screens;
      mats.print.emissiveIntensity = 0.75 * k;
    },
    dispose() {
      root.traverse((m) => m.geometry && m.geometry.dispose());
      for (const k of ['label', 'labelW', 'logo', 'logoB', 'logoD']) mats[k]?.map?.dispose();
      Object.values(mats).forEach((m) => m.dispose());
      for (const m of glows) m.map.dispose(), m.dispose();
      [ts, tp, tv].forEach((t) => t.dispose());
      root.removeFromParent();
    },
  };
  if (kit) mats.letter.color.set(legible(o.colour));
  if (kit && o.logo) api.setLogo(o.logo);
  else api.setBrand(o.brand);
  api.lights(1);
  closeUp(false);
  return api;
}

/* ---------- three ways of looking at it ---------- */
const flat = new T.MeshBasicMaterial({ color: '#fbfbf9', polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2, side: T.DoubleSide });
let plyMat;
const ply = () => (plyMat ??= new T.MeshStandardMaterial({ map: textures().ply, roughness: 0.8, side: T.DoubleSide }));
const pass = [new T.Plane(), new T.Plane()];
/* sweep: world plane; the finished stall shows on its positive side, the drawing or bare ply on the other.
   behind: an optional scene for the surroundings; alone: draw nothing else */
export function renderLooks(stage, { plane, other = 'draw', behind, floor = true, outline = 0, alone = false }) {
  const r = stage.renderer;
  const c = stage.camera;
  r.autoClear = false;
  // a steady stage draws its shadows only when something moved, not on every frame
  if (stage.steady && stage.moved) {
    r.clippingPlanes = [];
    r.shadowMap.autoUpdate = true;
    c.layers.set(0);
    r.setScissorTest(true), r.setScissor(0, 0, 1, 1);
    r.render(stage.scene, c);
    r.setScissorTest(false);
    stage.moved = false;
    stage.studio?.sky.change();
  }
  const studio = stage.studio?.level > 0 ? stage.studio : null;
  const built = plane.constant > -50; // false: only the drawing is on show
  if (studio) studio.prepare(c, other === 'draw' ? [plane.clone()] : [], floor, !built);
  else r.clear();
  pass[1].copy(plane);
  pass[0].normal.set(0, 1, 0), (pass[0].constant = 1e4);
  if (behind) {
    r.shadowMap.autoUpdate = false;
    r.clippingPlanes = [pass[0]];
    c.layers.enableAll();
    r.render(behind, c);
    if (alone) {
      c.layers.set(0);
      r.shadowMap.autoUpdate = true;
      return;
    }
  }
  r.clippingPlanes = [pass[1]];
  c.layers.set(0);
  c.layers.enable(2);
  r.shadowMap.autoUpdate = false;
  if (floor && (built || other !== 'draw')) {
    // the ground shadow has a layer of its own; under a drawing it is cut at the same line
    stage.floor.layers.set(3);
    stage.key.layers.enable(3);
    r.clippingPlanes = [other === 'draw' ? pass[1] : pass[0]];
    c.layers.set(3);
    r.render(stage.scene, c);
    c.layers.set(0);
    c.layers.enable(2);
    r.clippingPlanes = [pass[1]];
  }
  r.shadowMap.autoUpdate = !stage.steady;
  if (built) r.render(stage.scene, c);
  r.shadowMap.autoUpdate = false;
  pass[1].negate();
  if (other) {
    c.layers.set(0);
    stage.scene.overrideMaterial = other === 'ply' ? ply() : flat;
    r.render(stage.scene, c);
    stage.scene.overrideMaterial = null;
    if (other === 'draw') {
      lineUniforms.plane.value.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      lineUniforms.res.value.set(stage.w, stage.h);
      c.layers.set(1);
      r.render(stage.scene, c);
    }
  }
  if (outline) {
    // outlines on top, so that wood on wood stays readable from above
    r.clippingPlanes = [];
    lineUniforms.plane.value.set(0, 0, 0, -1);
    lineUniforms.res.value.set(stage.w, stage.h);
    lineUniforms.alpha.value = outline;
    lineUniforms.width.value = 1;
    c.layers.set(1);
    r.render(stage.scene, c);
  }
  studio?.develop();
  c.layers.set(0);
  r.shadowMap.autoUpdate = true;
}
