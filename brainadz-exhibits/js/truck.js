// The delivery truck. Its shapes and its daylight are made in Blender (tools/truck); here the crates go in,
// the curtain is drawn shut and the wheels turn with the scroll.
import * as T from '../vendor/three.module.min.js';
import { inflate } from './inflate.js';
import { Fade } from './scenery.js';

export const CRATES = ['Platform', 'Frame', 'Panels', 'Header', 'Graphics', 'Lights', 'Furniture'];
const [L, FLOOR, HEIGHT] = [6.6, 1.2, 2.45]; // the body: length, floor above ground, height inside
const HOME = CRATES.map((_, i) => (i < 4 ? [-2.3 + i * 1.53, FLOOR + 0.555, 0.1] : [-2.05 + (i - 4) * 2.05, FLOOR + 1.67, 0.1]));
const WHEELS = [['front', 4.1, 1.02], ['rear', -1.05, 0.87], ['rear', -2.4, 0.87]];
const TYRE = 0.5;
const SUN = [-0.4, 0.71, 0.58];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

/* ---------- what the paint, the glass and the chrome mirror: a bright yard with a dark skyline ---------- */
function yard(w) {
  const h = w / 2;
  const d = new Uint16Array(w * h * 4);
  const half = T.DataUtils.toHalfFloat;
  const one = half(1);
  for (let x = 0; x < w; x++) {
    const a = (x / w) * Math.PI * 2;
    const [ca, sa] = [Math.cos(a), Math.sin(a)];
    const line = 0.055 + 0.02 * Math.sin(a * 3 + 1) + (Math.sin(a * 7) > 0.35 ? 0.035 : 0) + (Math.sin(a * 11 + 2) > 0.6 ? 0.03 : 0);
    for (let y = 0; y < h; y++) {
      const e = (y / h - 0.5) * Math.PI; // up is positive
      const [cx, cy, cz] = [Math.cos(e) * ca, Math.sin(e), Math.cos(e) * sa];
      let v;
      if (e < 0) v = 0.62 - 0.3 * smooth(-e / 0.9) - 0.3 * smooth((e + 0.16) / 0.16);
      else {
        v = 1.18 - 0.35 * smooth(e / 1.2);
        // one long bright cloud above the truck
        v += 1.7 * smooth((0.42 - Math.abs(cz / Math.max(cy, 0.1) - 0.5)) / 0.2) * smooth((cy - 0.35) / 0.25);
        v = v + (0.3 - v) * (1 - smooth((e - line + 0.05) / 0.1));
      }
      const s = cx * SUN[0] + cy * SUN[1] + cz * SUN[2];
      const glow = 14 * smooth((s - 0.992) / 0.005) + 0.6 * smooth((s - 0.9) / 0.1);
      const i = (y * w + x) * 4;
      const cool = e > 0 ? 0.02 : -0.015;
      d[i] = half(v * (1 - cool) + glow);
      d[i + 1] = half(v + glow * 0.96);
      d[i + 2] = half(v * (1 + cool) + glow * 0.9);
      d[i + 3] = one;
    }
  }
  const t = new T.DataTexture(d, w, h, T.RGBAFormat, T.HalfFloatType, T.EquirectangularReflectionMapping);
  t.magFilter = t.minFilter = T.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/* ---------- surfaces lit by the light baked in Blender ---------- */
const gain = { value: 0.47 };
// look: colour, roughness, metal and clear coat come with the points; deep: how far a point lies inside; under: darker towards the top, below the body
function lit({ shine = 1, coat = 0, look = false, deep = false, under = false, loose, ...params }) {
  const m = new T.MeshStandardMaterial(params);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { gain, shine: { value: shine }, coat: { value: coat }, loose: loose || { value: 0 } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying float vHigh;\n${look ? 'attribute vec3 surf;\nvarying vec3 vSurf;' : ''}\n${deep ? 'attribute float deep;\nvarying float vDeep;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvHigh = (modelMatrix * vec4(transformed, 1.0)).y;\n${look ? 'vSurf = surf;' : ''}\n${deep ? 'vDeep = deep;' : ''}`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float gain, shine, coat, loose;\nvarying float vHigh;\n${look ? 'varying vec3 vSurf;' : ''}\n${deep ? 'varying float vDeep;' : ''}`);
    if (look) f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;');
    s.fragmentShader = f.replace('#include <lights_fragment_maps>', `
      vec3 facing = inverseTransformDirection(geometryNormal, viewMatrix);
      vec3 baked = mix(vec3(0.62, 0.61, 0.6), vec3(1.2, 1.22, 1.25), facing.y * 0.5 + 0.5) + vec3(1.0, 0.96, 0.9) * max(0.0, dot(facing, vec3(${SUN.map((v) => v.toFixed(2))})));
      ${deep ? 'baked *= vDeep;' : ''}
      ${under ? 'baked *= mix(1.0, 0.3, smoothstep(0.35, 1.0, vHigh));' : ''}
      #ifdef USE_LIGHTMAP
        baked = mix(texture2D(lightMap, vLightMapUv).rgb * 3.0, baked, loose);
      #endif
      irradiance = baked * PI * gain;
      float open = clamp(dot(baked, vec3(0.3)) - 0.05, 0.0, 1.0);
      reflectedLight.directDiffuse = vec3(0.0);
      reflectedLight.directSpecular = vec3(0.0);
      #ifdef USE_ENVMAP
        radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * open * shine;
        // clear lacquer on top: thin, sharp, strongest at the edges
        float lacquer = ${look ? 'vSurf.z' : 'coat'};
        if (lacquer > 0.0) reflectedLight.indirectSpecular += getIBLRadiance(geometryViewDir, geometryNormal, min(1.0, 0.03 + geometryRoughness * 1.5)) * (0.045 + 0.955 * pow(1.0 - saturate(dot(geometryViewDir, geometryNormal)), 5.0)) * open * lacquer;
      #endif`);
  };
  m.customProgramCacheKey = () => ['truck', look, deep, under].join();
  return m;
}

/* ---------- shapes: every number is stored as the difference to the one before ---------- */
function reader(raw) {
  let at = 0;
  const column = (n, wide, Kind) => {
    const out = new Kind(n);
    for (let i = 0, v = 0; i < n; i++) out[i] = v += raw[at + i] | (wide ? raw[at + n + i] << 8 : 0);
    at += n * (wide ? 2 : 1);
    return out;
  };
  // several columns are stored one after the other: all low bytes, then all high bytes
  const table = (n, k, wide, Kind) => {
    const out = new Kind(n * k);
    for (let c = 0; c < k; c++) for (let i = 0, v = 0; i < n; i++) {
      const j = at + c * n + i;
      out[i * k + c] = v += raw[j] | (wide ? raw[j + n * k] << 8 : 0);
    }
    at += n * k * (wide ? 2 : 1);
    return out;
  };
  return (N, [from, verts, count], baked, printed) => {
    at = from;
    const q = table(verts, 3, true, Uint16Array);
    const pos = new Float32Array(verts * 3);
    for (let i = 0; i < q.length; i++) pos[i] = N.lo[i % 3] + (q[i] / 65535) * (N.hi[i % 3] - N.lo[i % 3]);
    const g = new T.BufferGeometry();
    const put = (name, a, k, unit) => g.setAttribute(name, new T.BufferAttribute(a, k, unit));
    put('position', pos, 3);
    put('normal', table(verts, 3, false, Int8Array), 3, true);
    if (baked) put('uv1', table(verts, 2, true, Uint16Array), 2, true);
    else put('deep', column(verts, false, Uint8Array), 1, true);
    const id = column(verts, false, Uint8Array);
    const col = new Float32Array(verts * 3);
    const surf = new Float32Array(verts * 3);
    id.forEach((k, i) => (col.set(N.looks[k].slice(0, 3), i * 3), surf.set(N.looks[k].slice(3), i * 3)));
    put('color', col, 3), put('surf', surf, 3);
    if (printed) put('uv', Float32Array.from(table(verts, 2, true, Int16Array), (v) => v / 4096), 2);
    const ix = new Uint16Array(count);
    for (let i = 0, top = 0; i < count; i++) {
      const v = top - (raw[at + i] | (raw[at + count + i] << 8));
      if (v === top) top++;
      ix[i] = v;
    }
    g.setIndex(new T.BufferAttribute(ix, 1));
    return g;
  };
}
const PRINTED = ['plate', 'badge', 'sign', 'ply', 'batten', 'label'];

export function truck() {
  const g = new Fade();
  const small = Math.min(innerWidth, innerHeight) < 600;
  const loader = new T.TextureLoader();
  const fresh = () => g.onready?.();
  const pic = (n, o = {}) => Object.assign(loader.load(n, fresh), { colorSpace: T.SRGBColorSpace, anisotropy: 8, ...o });
  const drawn = (w, h, draw) => {
    const c = canvas(w, h);
    const t = Object.assign(new T.CanvasTexture(c), { colorSpace: T.SRGBColorSpace, anisotropy: 8 });
    const again = () => (draw(c.getContext('2d'), w, h), (t.needsUpdate = true), fresh());
    again();
    document.fonts?.ready.then(again);
    return [t, again];
  };
  const image = (src, then) => {
    const im = new Image();
    im.onload = then;
    im.src = src;
    return im;
  };
  const has = (im) => im?.complete && im.naturalWidth;

  const sprung = new T.Group(); // everything that rides on the springs
  g.add(sprung);
  const wheels = [];
  const lamps = [];
  const crates = HOME.map((p) => {
    const q = new T.Group();
    q.home = new T.Vector3(...p);
    q.loose = { value: 1 };
    q.visible = false;
    sprung.add(q);
    return q;
  });
  const shadow = new T.Mesh(new T.PlaneGeometry(16, 10), new T.MeshBasicMaterial({ color: '#0d0f14', alphaMap: pic('img/truck/shadow.webp', { colorSpace: T.NoColorSpace }), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.003;
  shadow.renderOrder = -2;
  g.add(shadow);

  /* ---- the curtain: gathered in folds at the back, or drawn tight ---- */
  const [N, FOLDS] = [small ? 200 : 320, 20];
  const [low, top] = [1.13, FLOOR + HEIGHT - 0.075];
  const cloth = new T.BufferGeometry();
  const cp = new T.BufferAttribute(new Float32Array((N + 1) * 6), 3);
  const cn = new T.BufferAttribute(new Float32Array((N + 1) * 6), 3);
  {
    const uv = new Float32Array((N + 1) * 4);
    const ix = [];
    for (let i = 0; i <= N; i++) uv.set([i / N, 0, i / N, 1], i * 4);
    for (let i = 0; i < N; i++) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    cloth.setAttribute('position', cp), cloth.setAttribute('normal', cn), cloth.setAttribute('uv', new T.BufferAttribute(uv, 2));
    cloth.setIndex(ix);
  }
  let strap = null;
  let pole = null;
  let shutNow = -1;
  const o3 = new T.Object3D();
  const curtain = (shut) => {
    if (Math.abs(shut - shutNow) < 0.0005 && strap?.done) return;
    shutNow = shut;
    const wide = (L - 0.06) * (0.1 + 0.9 * shut); // how much of the side it covers
    const s = wide / (L - 0.06);
    // the cloth keeps its length: the less it covers, the deeper the folds
    const slope = Math.sqrt(Math.max(0, 1 / (s * s) - 1)) * 1.25;
    const deep = Math.max(0.0016, (slope * wide) / (Math.PI * 2 * FOLDS));
    const at = (u) => {
      const a = u * FOLDS * Math.PI * 2;
      const lean = (1 - s) * 0.4 * Math.sin(u * 47); // no two folds alike
      return [-L / 2 + 0.03 + wide * u, deep * (1 + Math.cos(a + lean)) + 0.003 * (1 + Math.sin(u * 23)) * s];
    };
    for (let i = 0; i <= N; i++) {
      const [x, z] = at(i / N);
      const [x0, z0] = at(i / N - 0.0008);
      const [x1, z1] = at(i / N + 0.0008);
      const l = Math.hypot(x1 - x0, z1 - z0);
      cp.setXYZ(i * 2, x, low, 1.2305 + z), cp.setXYZ(i * 2 + 1, x, top, 1.204 + z);
      for (const k of [0, 1]) cn.setXYZ(i * 2 + k, -(z1 - z0) / l, 0.01, (x1 - x0) / l);
    }
    cp.needsUpdate = cn.needsUpdate = true;
    if (strap) {
      for (let i = 0; i < strap.count; i++) {
        const [x, z] = at((i + 0.5) / strap.count);
        o3.position.set(x, 1.155, 1.2305 + z);
        o3.updateMatrix();
        strap.meshes.forEach((m) => m.setMatrixAt(i, o3.matrix));
      }
      strap.meshes.forEach((m) => (m.instanceMatrix.needsUpdate = true));
      strap.done = true;
    }
    if (pole) pole.position.x = -L / 2 + 0.03 + wide;
  };

  /* ---- everything else comes from Blender ---- */
  const solids = []; // drawn first while fading, so the inside never shows through
  const build = async ({ parts, bytes, size }) => {
    // in short steps, so that scrolling goes on meanwhile
    const pause = () => new Promise((r) => setTimeout(r, 16));
    const packed = Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0));
    await pause();
    const shape = reader(inflate(packed, size));
    await pause();
    const envMap = yard(small ? 512 : 1024);
    await pause();
    const M = (p) => lit({ envMap, ...p });
    const logo = image('img/logo-ex.webp', () => paintSide());
    const white = image('img/logo-white.webp', () => paintSign());
    const mark = image('img/br-white.webp', () => paintBadge());
    const [side, paintSide] = drawn(small ? 1024 : 2048, small ? 384 : 768, (x, w, h) => {
      const k = w / 2048;
      x.setTransform(k, 0, 0, k, 0, 0);
      x.fillStyle = '#fbfbfc';
      x.fillRect(0, 0, 2048, 768);
      x.fillStyle = '#c82026';
      x.fillRect(0, 654, 2048, 114);
      if (has(logo)) x.drawImage(logo, 150, 118, 900, (900 * logo.height) / logo.width);
      x.fillStyle = '#193175';
      x.font = '550 84px "Inter Variable",Arial,sans-serif';
      x.fillText('Exhibition stalls,', 1210, 300);
      x.fillText('designed and built', 1210, 404);
      x.font = '500 50px "Inter Variable",Arial,sans-serif';
      x.fillText('brainadzexhibits.com', 1214, 506);
      // welded seams, and the shade of the rail on top
      x.fillStyle = 'rgba(30,40,70,.07)';
      for (let i = 1; i < 5; i++) x.fillRect((2048 / 5) * i, 0, 3, 768);
      const s = x.createLinearGradient(0, 0, 0, 70);
      s.addColorStop(0, 'rgba(10,14,26,.5)'), s.addColorStop(0.35, 'rgba(10,14,26,.16)'), s.addColorStop(1, 'rgba(10,14,26,0)');
      x.fillStyle = s;
      x.fillRect(0, 0, 2048, 70);
    });
    // both logos are plain white: the drawing only says where
    const [sign, paintSign] = drawn(512, 236, (x, w, h) => {
      x.fillRect(0, 0, w, h);
      if (has(white)) x.drawImage(white, 0, 0, w, h);
    });
    const [badge, paintBadge] = drawn(256, 246, (x, w, h) => (x.fillRect(0, 0, w, h), has(mark) && x.drawImage(mark, 0, 0, w, h)));
    const [plate] = drawn(512, 112, (x, w, h) => {
      x.fillStyle = '#f2b90c';
      x.fillRect(0, 0, w, h);
      x.strokeStyle = x.fillStyle = '#15161a';
      x.lineWidth = 5;
      x.strokeRect(8, 8, w - 16, h - 16);
      x.font = '700 74px "Inter Variable",Arial,sans-serif';
      x.textAlign = 'center';
      x.fillText('BRAINADZ', w / 2, 82);
    });
    const ply = image('img/cnc/ply.webp', () => labels.forEach((l) => l[1]()));
    const labels = CRATES.map((name, i) => drawn(small ? 384 : 768, small ? 256 : 512, (x, w, h) => {
      const k = w / 768;
      x.setTransform(k, 0, 0, k, 0, 0);
      if (has(ply)) x.drawImage(ply, (i * 173) % 700, (i * 97) % 400, 1240, 620, 0, 0, 768, 512);
      else (x.fillStyle = '#d9bd92'), x.fillRect(0, 0, 768, 512);
      // stencilled in black: the name, this way up, fragile
      x.fillStyle = x.strokeStyle = 'rgba(24,20,16,.86)';
      const f = i < 4 ? 1 : 0.76; // the long crates have a wider front
      x.save();
      x.translate(384, 0), x.scale(f, 1);
      x.textAlign = 'center';
      x.font = '700 132px "Inter Variable",Arial,sans-serif';
      x.fillText(name, 0, 268);
      x.font = '600 40px "Inter Variable",Arial,sans-serif';
      x.fillText('BrainADZ Exhibits', 0, 338);
      x.lineWidth = 9;
      for (const d of [-1, 1]) {
        const a = 272 * d;
        for (const b of [-20, 20]) x.beginPath(), x.moveTo(a + b, 458), x.lineTo(a + b, 402), x.moveTo(a + b - 14, 420), x.lineTo(a + b, 398), x.lineTo(a + b + 14, 420), x.stroke();
        x.fillRect(a - 42, 464, 84, 9);
      }
      x.restore();
    }));

    const tile = { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping };
    const wood = pic('img/cnc/ply.webp', tile);
    const light = Object.fromEntries(['cab', 'wing', 'body', 'load'].map((n) => [n, pic(`img/truck/${n}.webp`, { channel: 1, anisotropy: 4 })]));
    const place = (group, geo, mat, solid = true) => {
      const m = new T.Mesh(geo, mat);
      m.frustumCulled = false;
      group.add(m);
      if (!solid) return m;
      const s = new T.Mesh(geo, new T.MeshBasicMaterial({ colorWrite: false, side: mat.side }));
      s.material.userData.keep = true;
      s.frustumCulled = false;
      solids.push(s);
      group.add(s);
      return m;
    };
    const free = { value: 1 }; // the signs are lit without Blender: they are left out of the bake
    const make = {
      solid: (lightMap) => M({ vertexColors: true, look: true, lightMap }),
      glass: (lightMap) => M({ color: '#0b0f13', roughness: 0.05, coat: 2.6, transparent: true, opacity: 0.66, depthWrite: false, lightMap }),
      clear: (lightMap) => M({ color: '#eef3f6', roughness: 0.04, coat: 1, transparent: true, opacity: 0.16, depthWrite: false, lightMap }),
      lampW: (lightMap) => M({ color: '#e9eef2', roughness: 0.2, coat: 1, emissive: '#fff4dc', emissiveIntensity: 0, lightMap }),
      lampA: (lightMap) => M({ color: '#e0730a', roughness: 0.2, coat: 1, emissive: '#ff8a10', emissiveIntensity: 0.12, lightMap }),
      lampR: (lightMap) => M({ color: '#b5101a', roughness: 0.2, coat: 1, emissive: '#ff1a1a', emissiveIntensity: 0.05, lightMap }),
      plate: (lightMap) => M({ map: plate, roughness: 0.4, coat: 0.3, lightMap }),
      badge: (lightMap) => M({ loose: free, alphaMap: badge, roughness: 0.3, coat: 1, transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, lightMap }),
      sign: (lightMap) => M({ loose: free, alphaMap: sign, roughness: 0.3, coat: 0.6, transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, lightMap }),
    };
    const flat = ['glass', 'clear', 'badge', 'sign'];
    for (const n of ['cab', 'wing', 'body']) {
      await pause();
      for (const [kind, e] of Object.entries(parts[n].m)) {
        const mat = make[kind](light[n]);
        if (/^lamp[WR]/.test(kind)) lamps.push([mat, kind === 'lampW' ? 1.1 : 0.5, mat.emissiveIntensity]);
        place(sprung, shape(parts[n], e, true, PRINTED.includes(kind)), mat, !flat.includes(kind)).renderOrder = flat.includes(kind) ? 2 : 0;
      }
    }
    await pause();
    for (const [key, e] of Object.entries(parts.load.m)) {
      const [i, kind] = key.split(':');
      const q = crates[i];
      const p = { lightMap: light.load, loose: q.loose, shine: 0.5 };
      const mat = kind === 'solid' ? M({ ...p, shine: 1, vertexColors: true, look: true }) : kind === 'label' ? M({ ...p, map: labels[i][0], roughness: 0.75 }) : M({ ...p, map: wood, color: kind === 'batten' ? '#fff6ea' : '#ffffff', roughness: 0.8 });
      const inner = (q.inner ??= new T.Group());
      inner.position.copy(q.home).negate();
      q.add(inner);
      place(inner, shape(parts.load, e, true, PRINTED.includes(kind)), mat);
    }
    await pause();
    const turn = Object.fromEntries(['front', 'rear'].map((n) => [n, shape(parts[n], parts[n].m.solid, false, false)]));
    const rolling = M({ vertexColors: true, look: true, deep: true, under: true });
    for (const [n, x, z] of WHEELS) {
      for (const s of [1, -1]) {
        const stand = new T.Group();
        stand.position.set(x, TYRE, z * s);
        stand.rotation.y = s > 0 ? 0 : Math.PI;
        const q = new T.Group();
        q.way = s;
        stand.add(q);
        g.add(stand);
        place(q, turn[n], rolling);
        wheels.push(q);
      }
    }
    // the curtain, its straps and the pole at its front edge
    place(sprung, cloth, M({ map: side, color: new T.Color(1.14, 1.14, 1.14), roughness: 0.42, coat: 0.25, side: T.DoubleSide }));
    const sg = shape(parts.strap, parts.strap.m.solid, false, false);
    const m = new T.InstancedMesh(sg, M({ vertexColors: true, look: true, deep: true }), 11);
    m.frustumCulled = false;
    sprung.add(m);
    strap = { count: 11, meshes: [m] };
    pole = new T.Mesh(new T.CylinderGeometry(0.017, 0.017, top - low + 0.02, 12), M({ color: '#b9bdc4', roughness: 0.35, metalness: 1 }));
    pole.position.set(0, (top + low) / 2, 1.212);
    sprung.add(pole);
    curtain(Math.max(0, shutNow));
    g.built = true;
    const k = g.k;
    g.k = -1;
    g.fade(Math.max(0, k));
    fresh();
    g.onbuilt?.();
  };

  // fetched once the page is quiet, or at once if the visitor is already here
  let asked = false;
  const get = () => {
    if (asked) return;
    asked = true;
    import('./truck-mesh.js').then(build).catch((e) => (console.warn(e), (asked = false)));
  };
  const later = () => setTimeout(get, 2400);
  document.readyState === 'complete' ? later() : addEventListener('load', later, { once: true });
  const fade = g.fade.bind(g);
  g.get = get;
  g.fade = (k) => {
    fade(k);
    for (const s of solids) s.visible = g.k < 0.99;
  };

  // k: how far the loading is; shut: how far the curtain is drawn
  g.load = (k, shut) => {
    crates.forEach((q, i) => {
      const u = clamp(k * 1.6 - i * 0.1);
      const e = 1 - Math.pow(1 - clamp((u - 0.25) / 0.75), 3); // first packed beside the truck, then pushed in
      q.visible = u > 0.02;
      q.scale.setScalar(0.2 + 0.8 * smooth(u / 0.4));
      q.position.set(q.home.x, q.home.y + (1 - e) * 0.16, q.home.z + (1 - e) * 2.5);
      q.loose.value = smooth((1 - e) * 1.6);
    });
    curtain(shut);
    sprung.position.y = 0.03 * (1 - k); // the springs give a little under the load
    lamps.forEach(([m, on, off]) => (m.emissiveIntensity = off + (on - off) * smooth((shut - 0.9) / 0.1)));
  };
  g.drive = (x) => {
    g.position.x = g.start + x;
    wheels.forEach((q) => (q.rotation.z = (-x / TYRE) * q.way));
    sprung.rotation.z = 0.006 * smooth(x / 0.6) * (1 - smooth((x - 2) / 8)); // it leans back as it pulls away
  };
  g.start = 0;
  g.crates = crates;
  return g;
}
