// The CNC router that cuts the visitor's name. Its shapes and its light are made in Blender (tools/cnc);
// here the bridge, the head, the cutter, the cable chains and the hoses move with the scroll.
import * as T from '../vendor/three.module.min.js';
import { trace } from './letters.js';
import { Fade } from './scenery.js';

const H = 0.82; // top of the vacuum bed
const THICK = 0.018; // the plywood
const [SW, SD] = [2.44, 1.22];
const LEFT = -0.1; // the name sits a little left, so the bridge can park clear of it
const V = (...a) => new T.Vector3(...a);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

/* ---------- surfaces lit by the light baked in Blender ---------- */
const gain = { value: 0.47 };
function lit({ shine = 1, ...params }, look) {
  const m = new T.MeshStandardMaterial(params);
  m.onBeforeCompile = (s) => {
    s.uniforms.gain = gain;
    s.uniforms.shine = { value: shine };
    if (look) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 surf;\nvarying vec2 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSurf;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;');
    }
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float gain;\nuniform float shine;').replace('#include <lights_fragment_maps>', `
      #ifdef USE_LIGHTMAP
        vec3 baked = texture2D(lightMap, vLightMapUv).rgb * 3.0;
      #else
        float upward = inverseTransformDirection(geometryNormal, viewMatrix).y * 0.5 + 0.5;
        vec3 baked = mix(vec3(0.72, 0.7, 0.66), vec3(1.9, 1.88, 1.83), upward);
      #endif
      irradiance = baked * PI * gain;
      float open = clamp(dot(baked, vec3(0.25)) + 0.05, 0.0, 1.0);
      reflectedLight.directDiffuse = vec3(0.0);
      reflectedLight.directSpecular *= 0.3 * open;
      #ifdef USE_ENVMAP
        radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * open * shine;
      #endif`);
  };
  m.customProgramCacheKey = () => 'cnc' + (look ? 1 : 0);
  return m;
}

/* ---------- a hose that hangs between two ends that move ---------- */
class Hose {
  constructor(r, material, rings = 250, n = 14) {
    Object.assign(this, { r, rings, n });
    const g = (this.geo = new T.BufferGeometry());
    this.pos = new T.BufferAttribute(new Float32Array(rings * n * 3), 3);
    this.nor = new T.BufferAttribute(new Float32Array(rings * n * 3), 3);
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    const ix = [];
    for (let i = 0; i < rings - 1; i++) {
      for (let j = 0; j < n; j++) {
        const [a, b] = [i * n + j, i * n + ((j + 1) % n)];
        ix.push(a, b, a + n, b, b + n, a + n);
      }
    }
    g.setIndex(ix);
    this.mesh = new T.Mesh(g, material);
    this.mesh.frustumCulled = false;
  }
  set(points) {
    const c = new T.CatmullRomCurve3(points, false, 'centripetal');
    const P = c.getSpacedPoints(this.rings - 1);
    const up = V(0.2, 0.3, 0.93).normalize();
    const [t, u, q] = [V(), V(), V()];
    for (let i = 0; i < this.rings; i++) {
      t.subVectors(P[Math.min(i + 1, this.rings - 1)], P[Math.max(i - 1, 0)]).normalize();
      u.crossVectors(t, up).normalize();
      up.crossVectors(u, t).normalize();
      // ribs: every third ring stands out
      const k = i % 3;
      const r = this.r * (k ? 0.93 : 1.04);
      const lean = k === 1 ? 0.75 : k === 2 ? -0.75 : 0;
      for (let j = 0; j < this.n; j++) {
        const a = (j / this.n) * Math.PI * 2;
        q.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        this.pos.setXYZ(i * this.n + j, P[i].x + q.x * r, P[i].y + q.y * r, P[i].z + q.z * r);
        q.addScaledVector(t, lean).normalize();
        this.nor.setXYZ(i * this.n + j, q.x, q.y, q.z);
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
  }
}

/* ---------- a cable chain: flat run, half turn, flat run back ---------- */
function chain(geo, material, pitch, count, radius) {
  const m = new T.InstancedMesh(geo, material, count);
  m.frustumCulled = false;
  const o = new T.Object3D();
  // along: the axis it runs on; from and to: where its fixed and its moving end are
  m.lay = (axis, from, to, low, side) => {
    const flat = count * pitch - Math.PI * radius;
    const end = (flat + from + to) / 2;
    const run = end - from;
    for (let i = 0; i < count; i++) {
      const s = (i + 0.5) * pitch;
      let [a, y, r] = [from + s, low, 0];
      if (s > run + Math.PI * radius) [a, y, r] = [end - (s - run - Math.PI * radius), low + 2 * radius, Math.PI];
      else if (s > run) (r = (s - run) / radius), (a = end + Math.sin(r) * radius), (y = low + radius - Math.cos(r) * radius);
      if (axis === 'x') o.position.set(a, y, side), o.rotation.set(0, 0, r);
      else o.position.set(side, y, a), o.rotation.set(0, -Math.PI / 2, r, 'YXZ');
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  };
  return m;
}

/* ---------- the machine ---------- */
export function router() {
  const g = new Fade();
  const small = Math.min(innerWidth, innerHeight) < 600;
  const [CW, CH] = small ? [1024, 512] : [2048, 1024];
  const loader = new T.TextureLoader();
  const pic = (n, o = {}) => {
    const t = loader.load(`img/cnc/${n}.webp`, () => ((last = null), g.onready?.()));
    return Object.assign(t, { colorSpace: T.SRGBColorSpace, anisotropy: 8, ...o });
  };
  const tile = { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping };
  const light = (n) => pic(n, { channel: 1, anisotropy: 4 });
  let last = null;
  let told = -1;

  // the bridge moves along the bed, the head across it, the cutter up and down
  const bridge = new T.Group();
  const head = new T.Group();
  const tool = new T.Group();
  g.add(bridge);
  bridge.add(head);
  head.add(tool);

  // floor and moving shade
  const floor = new T.Mesh(new T.PlaneGeometry(10, 7.6), new T.MeshBasicMaterial({ map: pic('floor'), transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0.3, 0.002, -0.4);
  floor.renderOrder = -2;
  g.add(floor);
  const shade = (n) => {
    const m = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ map: pic(n), color: '#120c07', transparent: true, depthWrite: false }));
    m.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(12), 3));
    m.geometry.setAttribute('uv', new T.BufferAttribute(new Float32Array(8), 2));
    m.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    m.frustumCulled = false;
    g.add(m);
    // kept on the bed: what falls past its edge is cut off
    m.at = (x, z) => {
      const [x0, x1, z0, z1] = [Math.max(-1.38, x - 1.1), Math.min(1.38, x + 1.1), Math.max(-0.73, z - 0.95), Math.min(0.73, z + 0.95)];
      [[x0, z1], [x1, z1], [x1, z0], [x0, z0]].forEach(([a, b], i) => {
        m.geometry.attributes.position.setXYZ(i, a, H + THICK + 0.0024, b);
        m.geometry.attributes.uv.setXY(i, (a - x + 1.1) / 2.2, 1 - (b - z + 0.95) / 1.9);
      });
      m.geometry.attributes.position.needsUpdate = m.geometry.attributes.uv.needsUpdate = true;
    };
    return m;
  };
  const shades = [shade('shade-bridge'), shade('shade-head')];

  // the plywood: two pictures, uncut and with the whole cut; the order says when the cutter gets to each spot,
  // so the groove follows the cutter without painting the board anew on every frame
  const wood = new Image();
  const plain = new T.Texture(wood);
  const face = canvas(CW, CH);
  const map = new T.CanvasTexture(face);
  for (const t of [plain, map]) Object.assign(t, { colorSpace: T.SRGBColorSpace, anisotropy: 8 });
  const [OW, OH] = small ? [640, 320] : [1024, 512];
  const order = new T.DataTexture(new Float32Array(OW * OH).fill(1e6), OW, OH, T.RedFormat, T.FloatType);
  const reached = { value: 0 };
  wood.onload = () => ((plain.needsUpdate = true), (painted = false), (last = null), g.onready?.());
  wood.src = 'img/cnc/ply.webp';
  let painted = false;
  const board = (p) => {
    const m = lit({ map, roughness: 0.62, ...p });
    const before = m.onBeforeCompile;
    m.onBeforeCompile = (s) => {
      before(s);
      Object.assign(s.uniforms, { plain: { value: plain }, order: { value: order }, reached });
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D plain;\nuniform highp sampler2D order;\nuniform highp float reached;').replace('#include <map_fragment>', `
        highp float turn = texture2D(order, vMapUv).r;
        diffuseColor *= mix(texture2D(plain, vMapUv), texture2D(map, vMapUv), smoothstep(turn - 0.004, turn, reached));`);
    };
    m.customProgramCacheKey = () => 'cnc-board';
    m.userData.pics = [plain, order];
    return m;
  };
  const edge = pic('edge', tile);
  const over = light('board');
  const top = board({ lightMap: over });
  const side = lit({ map: edge, roughness: 0.8 });
  // flat pieces get their picture from where they lie on the sheet
  const cut = (shapes, bevel) => {
    const geo = new T.ExtrudeGeometry(shapes, { depth: THICK, bevelEnabled: false, curveSegments: 1 });
    geo.rotateX(-Math.PI / 2);
    const [p, n] = [geo.attributes.position, geo.attributes.normal];
    const uv = new Float32Array(p.count * 2);
    const lm = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      lm[i * 2] = x / SW + 0.5;
      lm[i * 2 + 1] = 0.5 - z / SD;
      if (Math.abs(n.getY(i)) > 0.9) uv.set([lm[i * 2], lm[i * 2 + 1]], i * 2);
      else uv.set([(x + z) / 0.5, y / THICK], i * 2);
    }
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
    geo.setAttribute('uv1', new T.BufferAttribute(lm, 2));
    return geo;
  };
  const outline = (z = 0) => new T.Shape([[-SW / 2, -SD / 2], [SW / 2, -SD / 2], [SW / 2, SD / 2], [-SW / 2, SD / 2]].map(([a, b]) => new T.Vector2(a, b + z)));
  const whole = new T.Mesh(cut([outline()]), [top, side]);
  const rest = new T.Mesh(new T.BufferGeometry(), [top, side]); // the sheet once the letters are out
  whole.position.y = rest.position.y = H + 0.001;
  // the pale board underneath takes the marks of the cutter and saves the bed
  const spare = new T.Mesh(new T.PlaneGeometry(SW + 0.03, SD + 0.03), lit({ color: '#b99a73', roughness: 0.9, shine: 0.4 }));
  spare.rotation.x = -Math.PI / 2;
  spare.position.y = H + 0.0008;
  g.add(whole, rest, spare);

  // the letters: first plywood, then paint
  const letters = new T.Group();
  g.add(letters);
  const paint = lit({ shine: 0.45, roughness: 0.42, transparent: true, opacity: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const bare = new T.Mesh(new T.BufferGeometry(), [board(), side]);
  const coat = new T.Mesh(bare.geometry, [paint, paint]);
  letters.add(bare, coat);
  const blur = canvas(512, 256);
  const under = new T.Mesh(new T.PlaneGeometry(SW, SD), new T.MeshBasicMaterial({ map: new T.CanvasTexture(blur), transparent: true, depthWrite: false, color: '#120c07' }));
  under.rotation.x = -Math.PI / 2;
  under.position.y = H + THICK + 0.003;
  g.add(under);

  // the screen on the operator's desk
  const desk = canvas(512, 372);
  const deskMap = Object.assign(new T.CanvasTexture(desk), { colorSpace: T.SRGBColorSpace, anisotropy: 8 });

  /* ---- shapes from Blender ---- */
  const solids = []; // drawn first while fading, so the inside of the machine never shows through
  const grey = lit({ color: '#6d7176', roughness: 0.45 });
  const black = lit({ color: '#1b1c1f', roughness: 0.5 });
  const hoses = [new Hose(0.049, grey), new Hose(0.064, grey, 220)];
  let chains = null;
  const build = async ({ parts, bytes }) => {
    // in short steps, so that scrolling goes on meanwhile
    const pause = () => new Promise((r) => setTimeout(r, 16));
    const raw = Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)).buffer;
    const put = { base: g, bridge, head, tool };
    for (const [name, group] of Object.entries(put)) {
      await pause();
      const N = parts[name];
      const lightMap = light(name);
      for (const [kind, e] of Object.entries(N.parts)) {
        const geo = new T.BufferGeometry();
        const q = new Uint16Array(raw, e.p[0], e.p[1]);
        const pos = new Float32Array(q.length);
        for (let i = 0; i < q.length; i++) pos[i] = N.lo[i % 3] + (q[i] / 65535) * (N.hi[i % 3] - N.lo[i % 3]);
        geo.setAttribute('position', new T.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new T.BufferAttribute(new Int8Array(raw, e.n[0], e.n[1]), 3, true));
        geo.setAttribute('uv1', new T.BufferAttribute(new Uint16Array(raw, e.l[0], e.l[1]), 2, true));
        if (e.u) geo.setAttribute('uv', new T.BufferAttribute(new Float32Array(raw, e.u[0], e.u[1]), 2));
        geo.setIndex(new T.BufferAttribute(e.w ? new Uint32Array(raw, e.i[0], e.i[1]) : new Uint16Array(raw, e.i[0], e.i[1]), 1));
        let mat;
        if (kind === 'solid') {
          const id = new Uint8Array(raw, e.m[0], e.m[1]);
          const col = new Float32Array(id.length * 3);
          const surf = new Float32Array(id.length * 2);
          id.forEach((k, i) => {
            const [r, gr, b, rough, metal] = N.looks[k];
            col.set([r, gr, b], i * 3);
            surf.set([rough, metal], i * 2);
          });
          geo.setAttribute('color', new T.BufferAttribute(col, 3));
          geo.setAttribute('surf', new T.BufferAttribute(surf, 2));
          mat = lit({ vertexColors: true, lightMap }, true);
        } else if (kind === 'bed') mat = lit({ map: pic('bed', tile), roughness: 0.55, lightMap });
        else if (kind === 'decal') mat = lit({ map: (sheet ??= pic('decal')), roughness: 0.4, lightMap });
        else if (kind === 'brush') mat = lit({ map: pic('brush', tile), roughness: 0.8, alphaTest: 0.4, side: T.DoubleSide, lightMap });
        else if (kind === 'edge') mat = lit({ map: edge, roughness: 0.8, lightMap });
        else if (kind === 'ply') mat = lit({ map: pic('ply'), roughness: 0.62, lightMap, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }); // the top sheet lies in one plane with the stack
        else if (kind === 'clear') mat = lit({ color: '#dfeaf0', roughness: 0.06, transparent: true, opacity: 0.24, depthWrite: false, lightMap });
        else if (kind === 'screen') mat = new T.MeshBasicMaterial({ map: deskMap, toneMapped: false });
        else mat = lit({ color: { lampR: '#c4261c', lampY: '#e0a01c', lampG: '#1fd35c' }[kind], emissive: kind === 'lampG' ? '#18c850' : '#000000', emissiveIntensity: 0.9, roughness: 0.3, lightMap });
        const m = new T.Mesh(geo, mat);
        m.frustumCulled = false;
        group.add(m);
        if (kind !== 'clear' && kind !== 'brush') {
          const s = new T.Mesh(geo, new T.MeshBasicMaterial({ colorWrite: false }));
          s.material.userData.keep = true;
          s.frustumCulled = false;
          solids.push(s);
          group.add(s);
        }
      }
    }
    const link = (n) => {
      const e = parts[n];
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(new Float32Array(raw, e.p[0], e.p[1]), 3));
      geo.setAttribute('normal', new T.BufferAttribute(new Int8Array(raw, e.n[0], e.n[1]), 3, true));
      geo.setIndex(new T.BufferAttribute(new Uint16Array(raw, e.i[0], e.i[1]), 1));
      return geo;
    };
    chains = [chain(link('linkA'), black, 0.056, 34, 0.08), chain(link('linkB'), black, 0.04, 17, 0.05)];
    g.add(chains[0], hoses[1].mesh, hoses[0].mesh);
    bridge.add(chains[1]);
    last = null;
    const k = g.k;
    g.k = -1;
    g.fade(Math.max(0, k));
    g.cut(0, 0); // chains, hoses and the board stand ready
    g.onready?.();
    g.onbuilt?.();
  };
  // fetched once the page is quiet, or at once if the visitor is already here
  let asked = false;
  const fetchParts = () => {
    if (asked) return;
    asked = true;
    import('./cnc-mesh.js').then(build).catch(() => (asked = false));
  };
  const later = () => setTimeout(fetchParts, 1200);
  document.readyState === 'complete' ? later() : addEventListener('load', later, { once: true });
  let sheet;
  const fade = g.fade.bind(g);
  g.get = fetchParts;
  g.fade = (k) => {
    fade(k);
    for (const s of solids) s.visible = g.k < 0.99;
  };

  /* ---- the name ---- */
  let path = [];
  let total = 0;
  let name = '';
  let colour = '#c82026';
  let specks = [];
  g.setBrand = (text, c) => {
    [name, colour] = [text, c];
    const t = trace(text);
    const s = Math.min(2 / t.w, 0.7);
    const [ox, oz] = [LEFT - (t.w * s) / 2, s * 0.37];
    path = [];
    total = 0;
    let from = [-1.1, 0.3];
    const go = (q, up) => {
      let L = 0;
      const at = q.map((v, i) => (i ? (L += Math.hypot(v[0] - q[i - 1][0], v[1] - q[i - 1][1]) * (up ? 0.3 : 1)) : 0));
      path.push({ q, at, from: total, L, up });
      total += L;
    };
    t.loops.forEach((p) => {
      const q = [...p, p[0]].map(([a, b]) => [ox + a * s, oz - b * s]);
      go([from, q[0]], true); // lifted, on the way to the next cut
      go(q, false);
      from = q[q.length - 1];
    });
    // sawdust thrown beside the cut
    let seed = 5;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    specks = [];
    for (const p of path) {
      if (p.up) continue;
      for (let d = 0; d < p.L; d += 0.0035) {
        let i = 1;
        while (i < p.at.length - 1 && p.at[i] < d) i++;
        const a = rnd() * 6.283;
        const r = 0.005 + Math.abs(rnd() + rnd() - 1) * 0.034;
        specks.push([p.from + d, p.q[i][0] + Math.cos(a) * r, p.q[i][1] + Math.sin(a) * r, 0.0006 + rnd() * 0.0016, rnd() < 0.7]);
      }
    }
    const place = (v) => new T.Vector2(ox + v.x * s, -oz + v.y * s);
    const move = (sh) => {
      const o = new T.Shape(sh.getPoints(1).map(place));
      o.holes = sh.holes.map((h) => new T.Path(h.getPoints(1).map(place)));
      return o;
    };
    const L = t.shapes.map(move);
    bare.geometry.dispose();
    bare.geometry = coat.geometry = cut(L);
    const left = outline();
    left.holes = L.map((l) => new T.Path(l.getPoints(1)));
    rest.geometry.dispose();
    rest.geometry = cut([left, ...L.flatMap((l) => l.holes.map((h) => new T.Shape(h.getPoints(1))))]);
    // the soft shade the lifted letters throw on the sheet
    const x = blur.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, 512, 256);
    x.filter = 'blur(5px)';
    x.setTransform(512 / SW, 0, 0, 256 / SD, 256, 128);
    x.beginPath();
    for (const p of path) if (!p.up) p.q.forEach((v, i) => (i ? x.lineTo(...v) : x.moveTo(...v)));
    x.fill('evenodd');
    x.filter = 'none';
    under.material.map.needsUpdate = true;
    paint.color.set(c);
    last = null;
    painted = false;
    clearTimeout(soon);
    soon = setTimeout(carve, 500); // once the visitor stops typing
  };
  let soon = 0;
  const carve = () => {
    if (painted || !path.length) return;
    clearTimeout(soon);
    painted = true;
    const x = face.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = '#d6b485';
    x.fillRect(0, 0, CW, CH);
    if (wood.complete && wood.naturalWidth) x.drawImage(wood, 0, 0, CW, CH);
    x.setTransform(CW / SW, 0, 0, CH / SD, CW / 2, CH / 2);
    x.lineJoin = x.lineCap = 'round';
    // fine dust along the cut, then the groove: lit far wall, dark bottom
    const cuts = path.filter((p) => !p.up);
    for (const [c, w, dy] of [['rgba(240,216,178,.34)', 0.034, 0], ['#a9773f', 0.0115, 0], ['#2a1b0f', 0.0085, 0.0015]]) {
      x.strokeStyle = c;
      x.lineWidth = w;
      for (const p of cuts) line(x, p.q, 0, dy);
    }
    for (const [, a, b, r, pale] of specks) {
      x.fillStyle = pale ? 'rgba(246,226,190,.9)' : 'rgba(158,112,62,.75)';
      x.fillRect(a, b, r, r * 0.8);
    }
    map.needsUpdate = true;
    // every spot near the cut belongs to the nearest piece of it
    const when = order.image.data.fill(1e6);
    const dist = new Float32Array(OW * OH).fill(9);
    const [dx, dy, R] = [SW / OW, SD / OH, 0.042];
    const [nx, ny] = [Math.ceil(R / dx), Math.ceil(R / dy)];
    for (const p of cuts) {
      for (let i = 1; i < p.q.length; i++) {
        const [a, b] = [p.q[i - 1], p.q[i]];
        const n = Math.max(1, Math.ceil((p.at[i] - p.at[i - 1]) / 0.006));
        for (let j = 0; j < n; j++) {
          const u = j / n;
          const [px, py] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
          const t = p.from + p.at[i - 1] + (p.at[i] - p.at[i - 1]) * u;
          const [cx, cy] = [Math.floor((px + SW / 2) / dx), Math.floor((SD / 2 - py) / dy)];
          for (let v = Math.max(0, cy - ny); v <= Math.min(OH - 1, cy + ny); v++) {
            const ey = SD / 2 - (v + 0.5) * dy - py;
            for (let h = Math.max(0, cx - nx); h <= Math.min(OW - 1, cx + nx); h++) {
              const ex = (h + 0.5) * dx - SW / 2 - px;
              const d = ex * ex + ey * ey;
              const o = v * OW + h;
              if (d < dist[o] && d < R * R) (dist[o] = d), (when[o] = t);
            }
          }
        }
      }
    }
    order.needsUpdate = true;
  };

  /* ---- k: how far the cut is; up: how far the letters have been lifted out ---- */
  const upto = (p, s) => {
    // the outline as far as the cutter has come, and where it stands
    const o = [p.q[0]];
    for (let i = 1; i < p.q.length; i++) {
      if (p.at[i] <= s) {
        o.push(p.q[i]);
        continue;
      }
      const u = (s - p.at[i - 1]) / (p.at[i] - p.at[i - 1] || 1);
      o.push([p.q[i - 1][0] + (p.q[i][0] - p.q[i - 1][0]) * u, p.q[i - 1][1] + (p.q[i][1] - p.q[i - 1][1]) * u]);
      break;
    }
    return o;
  };
  const line = (x, q, dx = 0, dy = 0) => {
    x.beginPath();
    q.forEach((v, i) => (i ? x.lineTo(v[0] + dx, v[1] + dy) : x.moveTo(v[0] + dx, v[1] + dy)));
    x.stroke();
  };
  g.cut = (k, up) => {
    const key = `${Math.round(k * 1400)}|${up.toFixed(3)}`;
    if (key === last || !path.length) return;
    if (last === null) told = -1;
    last = key;
    const s = k * total;
    let tip = path[0].q[0];
    let lift = 1;
    for (const p of path) {
      if (s < p.from) break;
      const q = s >= p.from + p.L ? p.q : upto(p, s - p.from);
      tip = q[q.length - 1];
      if (!p.up) lift = 0;
      else lift = smooth(Math.min(s - p.from, p.from + p.L - s) / 0.02);
    }
    if (k <= 0 || k >= 1) lift = 1;

    if (!painted) carve();
    reached.value = k <= 0 ? -1 : k >= 1 ? 1e5 : s;
    // the desk's small screen does not need every frame
    if (Math.abs(k - told) > 0.007 || (k !== told && (k === 0 || k === 1)) || told < 0) (told = k), screen(k, s, tip);

    // bridge, head and cutter; when the cut is done they park at the end of the bed
    const park = smooth(up * 2.4);
    const x = tip[0] + (1.17 - tip[0]) * park;
    const z = tip[1] + (-0.1 - tip[1]) * park;
    const y = 0.045 * lift + 0.02 * park;
    bridge.position.x = x;
    head.position.z = z;
    tool.position.y = y;
    shades[0].at(x, 0);
    shades[1].at(x, z);
    if (chains) {
      chains[0].lay('x', 0, x + 0.34, 0.54, 0.965);
      chains[1].lay('z', 0, z + 0.05, 1.452, 0.335);
      hoses[0].set([V(x + 0.045, 1 + y, z - 0.092), V(x + 0.04, 1.12 + y, z - 0.105), V(x + 0.02, 1.42 + y, z - 0.2), V(x + 0.13, 1.79 + y * 0.5, z * 0.7 - 0.12), V(x + 0.36, 1.83, z * 0.35 + 0.12), V(x + 0.47, 1.6, 0.36), V(x + 0.465, 1.41, 0.3), V(x + 0.465, 1.4, 0.13)]);
      hoses[1].set([V(x + 0.465, 1.4, -0.9), V(x + 0.465, 1.39, -1.02), V(x + 0.44, 1.2, -1.2), V(0.35 + (x + 0.1) * 0.55, 0.86, -1.36), V(0.35 + (x + 0.1) * 0.1, 0.56, -1.42), V(0.35, 0.42, -1.42)]);
    }

    // the letters rise out of the sheet and get their colour
    const out = smooth((up - 0.28) / 0.6);
    const open = up > 0.28;
    whole.visible = !open;
    rest.visible = letters.visible = under.visible = open;
    letters.position.set(0, H + 0.001 + 0.3 * out, 0);
    letters.rotation.x = 0.42 * out;
    under.material.userData.o = 0.62 * Math.min(1, out * 5) * (1 - 0.45 * out);
    under.material.opacity = under.material.userData.o * Math.max(0, g.k);
    paint.userData.o = smooth((up - 0.52) / 0.42);
    paint.opacity = paint.userData.o * Math.max(0, g.k);
    coat.visible = paint.userData.o > 0.01;
  };

  function screen(k, s, tip) {
    const x = desk.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = '#e9ebef';
    x.fillRect(0, 0, 512, 372);
    x.fillStyle = '#193175';
    x.fillRect(0, 0, 512, 40);
    x.fillStyle = '#fff';
    x.font = '600 21px "Inter Variable",Arial,sans-serif';
    x.fillText(name.slice(0, 26), 14, 27);
    x.fillStyle = '#10151f';
    x.fillRect(12, 52, 488, 226);
    x.save();
    x.translate(256, 165);
    x.scale(488 / 2.6, 488 / 2.6);
    x.strokeStyle = '#4b5a78';
    x.lineWidth = 0.008;
    x.strokeRect(-SW / 2, -SD / 2 + 0.03, SW, SD - 0.06);
    for (const p of path) if (!p.up) line(x, p.q);
    x.strokeStyle = '#5fe08a';
    x.lineWidth = 0.013;
    for (const p of path) if (!p.up && s > p.from) line(x, s >= p.from + p.L ? p.q : upto(p, s - p.from));
    x.fillStyle = '#ffd23c';
    x.beginPath();
    x.arc(tip[0], tip[1], 0.026, 0, 7);
    x.fill();
    x.restore();
    x.fillStyle = '#1d2430';
    x.font = '600 22px "Inter Variable",Arial,sans-serif';
    x.fillText(`X ${Math.round((tip[0] + SW / 2) * 1000)}`, 14, 312);
    x.fillText(`Y ${Math.round((SD / 2 - tip[1]) * 1000)}`, 124, 312);
    x.fillText(k >= 1 ? 'Finished' : k > 0 ? 'Cutting' : 'Ready', 392, 312);
    x.fillStyle = '#c9ced8';
    x.fillRect(12, 334, 488, 18);
    x.fillStyle = '#2fa85a';
    x.fillRect(12, 334, 488 * k, 18);
    deskMap.needsUpdate = true;
  }
  return g;
}
