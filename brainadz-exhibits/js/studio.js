// The picture quality of the 3D views. On top of plain three.js it adds what a render studio adds:
// soft shading where things meet, skylight that fades under tables and roofs, polished floors that mirror
// the stall, and a glow round lamps and screens. Where a device cannot do it, the plain picture stays.
import * as T from '../vendor/three.module.min.js';

const V2 = T.Vector2;
const flatTex = (v) => {
  const t = new T.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
};
const white = flatTex(255);

/* ---------- what every surface knows about the light around it ---------- */
export const shared = {
  uAO: { value: white }, uAOk: { value: 0 }, uRes: { value: new V2(1, 1) },
  uMirror: { value: white }, uMirrorM: { value: new T.Matrix4() }, uMirrorK: { value: 0 }, uMirrorPx: { value: new V2(1, 1) },
  uSky: { value: white }, uSkyK: { value: 0 },
  // five planes that carry skylight: deck, hall floor, back wall, left wall, right wall
  uSkyA: { value: Array.from({ length: 5 }, () => new T.Vector4()) }, // corner and size
  uSkyH: { value: new Float32Array(5) }, // where each plane lies
  uFloorTint: { value: new T.Color('#c4a37d') },
};
const SKY = `
  uniform sampler2D uSky; uniform float uSkyK; uniform vec4 uSkyA[5]; uniform float uSkyH[5];
  float skyTile(int i, vec2 q) {
    vec4 a = uSkyA[i];
    vec2 u = (q - a.xy) / a.zw;
    if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1. || a.z <= 0.) return 1.;
    u = clamp(u, .004, .996);
    vec2 cell = vec2(mod(float(i), 3.), floor(float(i) / 3.));
    vec2 s = texture2D(uSky, (cell + u) / vec2(3., 2.)).rg;
    return s.g > .001 ? s.r / s.g : 1.;
  }`;
const HEAD = `
  varying vec3 vAt; varying float vDark;
  uniform sampler2D uAO; uniform float uAOk; uniform vec2 uRes; uniform vec3 uFloorTint;
  uniform sampler2D uMirror; uniform mat4 uMirrorM; uniform float uMirrorK; uniform vec2 uMirrorPx;
  ${SKY}
  float skyAt(vec3 p, vec3 n) {
    if (uSkyK <= 0.) return 1.;
    float k = 1.;
    if (n.y > .7 && abs(p.y - uSkyH[0]) < .02) k = skyTile(0, p.xz);
    else if (n.y > .7 && abs(p.y - uSkyH[1]) < .02) k = skyTile(1, p.xz);
    else if (n.z > .7 && abs(p.z - uSkyH[2]) < .045) k = skyTile(2, p.xy);
    else if (n.x > .7 && abs(p.x - uSkyH[3]) < .045) k = skyTile(3, p.zy);
    else if (n.x < -.7 && abs(p.x - uSkyH[4]) < .045) k = skyTile(4, p.zy);
    else k = mix(1., skyTile(0, p.xz), .55 * (1. - smoothstep(uSkyH[0], uSkyH[0] + 1.1, p.y))); // low things stand in the same shade as the floor
    return mix(1., .16 + .84 * k, uSkyK);
  }
  vec4 mirrorAt(vec3 p, float rough) {
    vec4 q = uMirrorM * vec4(p, 1.);
    vec2 u = q.xy / q.w;
    float spread = 3. + rough * 60.;
    vec4 s = vec4(0.);
    float sum = 0.;
    float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832;
    for (int i = 0; i < 8; i++) {
      float r = sqrt((float(i) + .5) / 8.);
      float t = float(i) * 2.39996 + a;
      vec4 c = textureLod(uMirror, u + vec2(cos(t), sin(t) * 1.7) * r * spread / uMirrorPx, .6 + rough * 5.);
      float w = 1. / (1. + 2. * max(c.r, max(c.g, c.b))); // a lamp itself is so bright that one hit would show as a grain
      s += c * w, sum += w;
    }
    return s / sum;
  }`;
const lightMaps = T.ShaderChunk.lights_fragment_maps;
// gives a material the shared light; polish: 0..1, how much of the mirror picture it takes
export function dress(m, polish = 0) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; attribute float dark; varying float vDark;').replace('#include <project_vertex>', '#include <project_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.)).xyz; vDark = dark;');
    let f = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD);
    // surface maps carry the slope in red and green and the roughness in blue
    f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness;\n#ifdef USE_NORMALMAP_TANGENTSPACE\nroughnessFactor = clamp(roughnessFactor * texture2D( normalMap, vNormalMapUv ).b * 2., .04, 1.);\n#endif');
    f = f.replace('#include <normal_fragment_maps>', T.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', 'vec3 mapN = vec3(texture2D( normalMap, vNormalMapUv ).xy * 2.0 - 1.0, 0.); mapN.z = sqrt(max(.05, 1. - dot(mapN.xy, mapN.xy)));'));
    f = f.replace('#include <lights_fragment_maps>', polish ? lightMaps.replace('radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', `
      vec3 around = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
      if (uMirrorK > 0. && inverseTransformDirection(geometryNormal, viewMatrix).y > .8) {
        vec4 seen = mirrorAt(vAt + inverseTransformDirection(geometryNormal, viewMatrix) * vec3(.5, 0., .5), material.roughness * .35);
        around = mix(around, seen.rgb + around * (1. - seen.a) * .85, uMirrorK * ${polish.toFixed(2)});
      }
      radiance += around;`) : lightMaps);
    f = f.replace('#include <aomap_fragment>', `
      {
        vec3 wn = inverseTransformDirection(geometryNormal, viewMatrix);
        float near = mix(1., texture2D(uAO, gl_FragCoord.xy / uRes).r, uAOk);
        float own = 1. - vDark;
        float tight = min(near, own);
        float ao = tight * skyAt(vAt, normalize(vNormal * mat3(viewMatrix)));
        vec3 kd = material.diffuseColor;
        vec3 a = 2.0404 * kd - .3324, b = -4.7951 * kd + .6417, c = 2.7552 * kd + .6903;
        vec3 many = max(vec3(ao), ((ao * a + b) * ao + c) * ao); // pale surfaces pass light on, so their corners stay lighter
        // light that comes back up from the floor
        reflectedLight.indirectDiffuse += BRDF_Lambert(kd) * uFloorTint * clamp(-wn.y * .5 + .3, 0., 1.) * exp(-max(0., vAt.y - .1) * .55) * reflectedLight.indirectDiffuse * 2.2;
        reflectedLight.indirectDiffuse *= many;
        reflectedLight.directDiffuse *= mix(1., tight, .55);
        reflectedLight.directSpecular *= mix(1., tight, .7);
        float nv = saturate(dot(geometryNormal, geometryViewDir));
        reflectedLight.indirectSpecular *= clamp(pow(nv + ao, exp2(-16. * material.roughness - 1.)) - 1. + ao, 0., 1.);
      }`);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `dress${polish}`;
  return m;
}

/* ---------- the hall floor round the stall: fades out into the backdrop ---------- */
export function groundMaterial(map) {
  const m = new T.ShadowMaterial({ transparent: true, depthWrite: false });
  m.fog = false;
  const u = (m.userData.u = { paper: { value: new T.Color(1, 1, 1) }, spill: { value: new T.Color(0, 0, 0) }, stall: { value: new V2(4, 3) }, reach: { value: 14 }, uMap: { value: map }, sheen: { value: 1 } });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying float vDark;').replace('#include <project_vertex>', '#include <project_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.)).xyz; vDark = 0.;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}\nuniform vec3 paper, spill; uniform vec2 stall; uniform float reach, sheen; uniform sampler2D uMap;`).replace(/gl_FragColor = vec4\( color[\s\S]*?\);/, `
      float open = mix(1., skyTile(1, vAt.xz), uSkyK) * mix(1., texture2D(uAO, gl_FragCoord.xy / uRes).r, uAOk);
      float away = length(max(abs(vAt.xz) - stall, 0.));
      vec3 c = paper * (texture2D(uMap, vAt.xz / 4.).r * texture2D(uMap, vAt.zx / 9.3).r * .55 + .55);
      c = c * mix(.3, 1., open) * mix(1., getShadowMask(), .3) + spill * exp(-away * 1.15) * open;
      vec3 eye = normalize(cameraPosition - vAt);
      float f = (.05 + .5 * pow(1. - max(eye.y, 0.), 4.)) * sheen * uMirrorK;
      vec4 seen = mirrorAt(vAt, .16);
      c = mix(c, seen.rgb, f * min(1., seen.a * 1.2));
      float edge = 1. - smoothstep(reach * .42, reach, length(vAt.xz / vec2(1.15, 1.)));
      gl_FragColor = vec4(c, edge);`);
  };
  m.customProgramCacheKey = () => 'ground';
  return m;
}

/* ---------- full-screen work ---------- */
const sheet = new T.Mesh(new T.PlaneGeometry(2, 2));
sheet.frustumCulled = false;
const table = new T.Scene();
table.add(sheet);
const lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const job = (fragmentShader, uniforms, o = {}) => new T.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: T.NoBlending, ...o });

// how much of the surroundings is open near each point (after Jimenez and others, "Practical Real-Time Strategies for Accurate Indirect Occlusion")
const AO = `
  varying vec2 vUv; uniform sampler2D tN, tD; uniform mat4 P, Pi; uniform vec2 px; uniform float radius;
  vec3 at(vec2 u) { float z = texture2D(tD, u).r; vec4 q = Pi * vec4(vec3(u, z) * 2. - 1., 1.); return q.xyz / q.w; }
  void main() {
    float z = texture2D(tD, vUv).r;
    if (z >= .99999) { gl_FragColor = vec4(1., 1., 0., 1.); return; }
    vec3 p = at(vUv);
    vec3 n = normalize(texture2D(tN, vUv).xyz * 2. - 1.);
    vec3 v = normalize(-p);
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    float grain2 = fract(grain * 7.31 + .37);
    float size = clamp(radius * P[1][1] * .5 / max(.1, -p.z), px.y * 3., .16);
    float sum = 0.;
    for (int s = 0; s < 3; s++) {
      float a = (float(s) + grain) * 1.0471976;
      vec2 w = vec2(cos(a), sin(a));
      vec3 dir = vec3(w, 0.);
      vec3 ortho = dir - dot(dir, v) * v;
      vec3 axis = normalize(cross(dir, v));
      vec3 np = n - axis * dot(n, axis);
      float nl = max(length(np), 1e-4);
      float g = sign(dot(ortho, np)) * acos(clamp(dot(np, v) / nl, -1., 1.));
      vec2 h = vec2(-1.);
      for (int k = 0; k < 5; k++) {
        float r = (float(k) + .3 + grain2 * .7) / 5.;
        vec2 o = w * r * r * size * vec2(px.x / px.y, 1.);
        vec3 d1 = at(vUv + o) - p, d2 = at(vUv - o) - p;
        float l1 = length(d1), l2 = length(d2);
        h.x = max(h.x, mix(-1., dot(d1 / l1, v), clamp(2. - 2. * l1 / radius, 0., 1.)));
        h.y = max(h.y, mix(-1., dot(d2 / l2, v), clamp(2. - 2. * l2 / radius, 0., 1.)));
      }
      float h1 = g + clamp(-acos(h.y) - g, -1.5708, 1.5708), h2 = g + clamp(acos(h.x) - g, -1.5708, 1.5708);
      sum += nl * .25 * ((-cos(2. * h1 - g) + cos(g) + 2. * h1 * sin(g)) + (-cos(2. * h2 - g) + cos(g) + 2. * h2 * sin(g)));
    }
    gl_FragColor = vec4(clamp(sum / 3., 0., 1.), 1., 0., 1.);
  }`;
const SOFT = `
  varying vec2 vUv; uniform sampler2D tA, tD; uniform vec2 by; uniform vec2 nf;
  float far(vec2 u) { float z = texture2D(tD, u).r * 2. - 1.; return 2. * nf.x * nf.y / (nf.y + nf.x - z * (nf.y - nf.x)); }
  void main() {
    float d = far(vUv), a = 0., w = 0.;
    for (int i = -4; i <= 4; i++) {
      vec2 u = vUv + by * float(i);
      float k = exp(-float(i * i) / 9.) * max(0., 1. - abs(far(u) - d) / (.02 * d + .01));
      a += texture2D(tA, u).r * k; w += k;
    }
    gl_FragColor = vec4(a / max(w, 1e-4), 1., 0., 1.);
  }`;
const BRIGHT = `
  varying vec2 vUv; uniform sampler2D tA; uniform vec2 px; uniform float from;
  void main() {
    vec3 c = vec3(0.); float n = 0.;
    for (int i = 0; i < 4; i++) {
      vec3 s = min(texture2D(tA, vUv + (vec2(i & 1, i >> 1) - .5) * px * 1.0).rgb, vec3(24.));
      float l = max(s.r, max(s.g, s.b)), w = 1. / (1. + l);
      c += s * (max(0., l - from) / max(l, 1e-4)) * w; n += w;
    }
    gl_FragColor = vec4(c / n, 1.);
  }`;
const DOWN = `
  varying vec2 vUv; uniform sampler2D tA; uniform vec2 px;
  void main() {
    vec3 c = texture2D(tA, vUv).rgb * 4.;
    for (int i = 0; i < 4; i++) c += texture2D(tA, vUv + (vec2(i & 1, i >> 1) * 2. - 1.) * px).rgb;
    gl_FragColor = vec4(c / 8., 1.);
  }`;
const UP = `
  varying vec2 vUv; uniform sampler2D tA; uniform vec2 px; uniform float k;
  void main() {
    vec3 c = vec3(0.);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) c += texture2D(tA, vUv + vec2(i, j) * px).rgb * (i == 0 ? 2. : 1.) * (j == 0 ? 2. : 1.);
    gl_FragColor = vec4(c / 16. * k, 1.);
  }`;
const LAST = `
  varying vec2 vUv; uniform sampler2D tA, tB; uniform float exposure, bloom, solid, punch; uniform vec3 top, low;
  vec3 neutral(vec3 c) {
    float x = min(c.r, min(c.g, c.b)), o = x < .08 ? x - 6.25 * x * x : .04;
    c -= o;
    float p = max(c.r, max(c.g, c.b));
    if (p < .76) return c;
    float np = 1. - .0576 / (p + .24 - .76);
    c *= np / p;
    return mix(c, vec3(np), 1. - 1. / (.15 * (p - np) + 1.));
  }
  vec3 out3(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-6)), vec3(1. / 2.4)) - .055, step(vec3(.0031308), c)); }
  void main() {
    vec4 s = texture2D(tA, vUv);
    vec3 glow = texture2D(tB, vUv).rgb * bloom;
    vec3 back = mix(low, top, smoothstep(.1, .95, vUv.y));
    vec3 c = s.a > .001 ? s.rgb / s.a : vec3(0.);
    c = out3(neutral(max(vec3(0.), c * exposure)));
    c = mix(c, c * c * (3. - 2. * c), punch);
    c *= s.a;
    float a = mix(s.a, 1., solid);
    c += back * (1. - s.a) * solid;
    vec3 g = 1. - exp(-glow * exposure);
    c = c + g * (1. - c);
    float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
    gl_FragColor = vec4(c + n / 255. * a, a);
  }`;
// what a colour must be before the picture is developed, so that it comes out as wanted
export function before(hex, exposure = 1) {
  const c = new T.Color(hex);
  const p = Math.max(c.r, c.g, c.b);
  const lift = p > 0.76 ? (0.0576 / (1 - Math.min(p, 0.985)) + 0.52) / p : 1;
  const x = Math.min(c.r, c.g, c.b);
  c.multiplyScalar(lift);
  return c.addScalar(x > 0.04 ? 0.04 : Math.sqrt(Math.max(0, x) / 6.25) - x * 0.5).multiplyScalar(1 / exposure);
}

/* ---------- skylight ---------- */
const TILE = 320;
class Sky {
  constructor(r) {
    this.r = r;
    const o = { type: T.HalfFloatType, depthBuffer: false, generateMipmaps: false };
    this.live = new T.WebGLRenderTarget(TILE * 3, TILE * 2, o);
    this.next = new T.WebGLRenderTarget(TILE * 3, TILE * 2, o);
    this.seen = new T.WebGLRenderTarget(640, 640, { depthTexture: new T.DepthTexture(640, 640), generateMipmaps: false });
    this.seen.depthTexture.type = T.UnsignedIntType;
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 60);
    this.block = new T.MeshBasicMaterial({ side: T.DoubleSide, colorWrite: false });
    this.add = job(`
      varying vec2 vUv; uniform sampler2D tD; uniform mat4 M; uniform vec4 A; uniform float H; uniform int kind; uniform vec3 way;
      void main() {
        vec2 q = A.xy + vUv * A.zw;
        vec3 n = kind < 2 ? vec3(0., 1., 0.) : kind == 2 ? vec3(0., 0., 1.) : vec3(kind == 3 ? 1. : -1., 0., 0.);
        vec3 p = kind < 2 ? vec3(q.x, H, q.y) : kind == 2 ? vec3(q, H) : vec3(H, q.y, q.x);
        float w = max(dot(n, way), 0.);
        vec4 s = M * vec4(p + n * .02 + way * .01, 1.);
        vec3 u = s.xyz * .5 + .5;
        float z = 0.;
        for (int i = 0; i < 4; i++) z += step(u.z - .0008, texture2D(tD, u.xy + (vec2(i & 1, i >> 1) - .5) / 640.).r);
        gl_FragColor = vec4(w * z * .25, w, 0., 1.);
      }`, { tD: { value: this.seen.depthTexture }, M: { value: new T.Matrix4() }, A: { value: null }, H: { value: 0 }, kind: { value: 0 }, way: { value: new T.Vector3() } }, { blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor, transparent: true });
    // the few directions leave faint edges: spread them over some ten centimetres
    this.even = job(`
      varying vec2 vUv; uniform sampler2D tA; uniform vec2 by, cell;
      void main() {
        vec2 s = vec2(0.); float n = 0.;
        for (int i = -7; i <= 7; i++) {
          float w = exp(-float(i * i) / 18.);
          s += texture2D(tA, (cell + clamp(vUv + by * float(i), .002, .998)) / vec2(3., 2.)).rg * w; n += w;
        }
        gl_FragColor = vec4(s / n, 0., 1.);
      }`, { tA: { value: null }, by: { value: new V2() }, cell: { value: new V2() } });
    // even over the upper half of the sky, more from above
    this.ways = Array.from({ length: 84 }, (_, i) => {
      const y = 0.06 + 0.94 * Math.sqrt((((i * 0.7548776662) % 1) + 0.02) / 1.02);
      const a = i * 2.399963;
      const s = Math.sqrt(1 - y * y);
      return new T.Vector3(Math.cos(a) * s, y, Math.sin(a) * s);
    });
    this.n = 1e9;
  }
  // the planes of this stall
  fit(plan, F, D, wallH) {
    const [X, Z] = [plan.w / 2, plan.d / 2];
    const m = 5;
    const top = Math.max(wallH, 3);
    shared.uSkyA.value[0].set(-X, -Z, plan.w, plan.d), (shared.uSkyH.value[0] = D);
    shared.uSkyA.value[1].set(-X - m, -Z - m, plan.w + m * 2, plan.d + m * 2), (shared.uSkyH.value[1] = 0);
    shared.uSkyA.value[2].set(-X, D, F.island ? 0 : plan.w, top - D), (shared.uSkyH.value[2] = -Z + 0.12);
    shared.uSkyA.value[3].set(-Z, D, F.left ? 0 : plan.d, top - D), (shared.uSkyH.value[3] = -X + 0.126);
    shared.uSkyA.value[4].set(-Z, D, F.right ? 0 : plan.d, top - D), (shared.uSkyH.value[4] = X - 0.126);
    this.size = Math.hypot(X, Z, top) + 1;
    this.mid = new T.Vector3(0, top / 2, 0);
  }
  change() {
    if (this.n >= this.ways.length) this.n = 0;
    else this.again = true;
  }
  // some more directions; true when finished
  step(scene, count) {
    if (this.n >= this.ways.length) return true;
    const { r, cam } = this;
    const keep = [r.getRenderTarget(), r.clippingPlanes, r.autoClear, r.shadowMap.autoUpdate, scene.overrideMaterial, scene.environment];
    r.clippingPlanes = [];
    r.shadowMap.autoUpdate = false;
    r.autoClear = false;
    if (!this.n) r.setRenderTarget(this.next), r.setClearColor(0, 0), r.clear();
    const s = this.size;
    Object.assign(cam, { left: -s, right: s, top: s, bottom: -s, near: 0.1, far: s * 4 });
    cam.updateProjectionMatrix();
    cam.layers.set(0);
    for (let k = 0; k < count && this.n < this.ways.length; k++, this.n++) {
      const way = this.ways[this.n];
      cam.position.copy(this.mid).addScaledVector(way, s * 2);
      cam.up.set(0, 1, 0);
      if (way.y > 0.99) cam.up.set(0, 0, 1);
      cam.lookAt(this.mid);
      cam.updateMatrixWorld();
      scene.overrideMaterial = this.block;
      r.setRenderTarget(this.seen), r.clear(), r.render(scene, cam);
      scene.overrideMaterial = null;
      const u = this.add.uniforms;
      u.M.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      u.way.value.copy(way);
      sheet.material = this.add;
      for (let i = 0; i < 5; i++) {
        const A = shared.uSkyA.value[i];
        if (A.z <= 0) continue;
        u.A.value = A, (u.H.value = shared.uSkyH.value[i]), (u.kind.value = i);
        this.next.viewport.set((i % 3) * TILE, Math.floor(i / 3) * TILE, TILE, TILE);
        r.setRenderTarget(this.next), r.render(table, lens);
      }
    }
    if (this.n >= this.ways.length) {
      const u = this.even.uniforms;
      sheet.material = this.even;
      for (const [from, to, x, y] of [[this.next, this.live, 0.036, 0], [this.live, this.next, 0, 0.036]]) {
        for (let i = 0; i < 5; i++) {
          const A = shared.uSkyA.value[i];
          if (A.z <= 0) continue;
          u.tA.value = from.texture, u.by.value.set(x / A.z, y / A.w), u.cell.value.set(i % 3, Math.floor(i / 3));
          to.viewport.set((i % 3) * TILE, Math.floor(i / 3) * TILE, TILE, TILE);
          r.setRenderTarget(to), r.render(table, lens);
        }
        to.viewport.set(0, 0, TILE * 3, TILE * 2);
      }
    }
    this.next.viewport.set(0, 0, TILE * 3, TILE * 2);
    r.setRenderTarget(keep[0]);
    [, r.clippingPlanes, r.autoClear, r.shadowMap.autoUpdate, scene.overrideMaterial, scene.environment] = keep;
    if (this.n < this.ways.length) return false;
    [this.live, this.next] = [this.next, this.live];
    shared.uSky.value = this.live.texture;
    shared.uSkyK.value = 1;
    if (this.again) (this.again = false), (this.n = 0);
    return true;
  }
}

/* ---------- the studio ---------- */
export class Studio {
  static ok(r) {
    const g = r.getContext();
    return !!(g.getExtension('EXT_color_buffer_float') || g.getExtension('EXT_color_buffer_half_float')) && g.getParameter(g.MAX_TEXTURE_IMAGE_UNITS) >= 16;
  }
  constructor(stage) {
    this.stage = stage;
    this.r = stage.renderer;
    this.level = 2; // 2 everything, 1 without mirror, 0 plain
    this.sets = {};
    this.sky = new Sky(this.r);
    this.mirrorY = 0.1;
    this.look = { exposure: 1, bloom: 0.5, from: 1.6, solid: 1, punch: 0.16, top: new T.Color('#e4e8ed'), low: new T.Color('#eef0f2'), ao: 1 };
    this.normal = new T.MeshNormalMaterial({ side: T.DoubleSide });
    const t = () => ({ value: null });
    this.ao = job(AO, { tN: t(), tD: t(), P: { value: new T.Matrix4() }, Pi: { value: new T.Matrix4() }, px: { value: new V2() }, radius: { value: 0.55 } });
    this.soft = job(SOFT, { tA: t(), tD: t(), by: { value: new V2() }, nf: { value: new V2() } });
    this.bright = job(BRIGHT, { tA: t(), px: { value: new V2() }, from: { value: 1.6 } });
    this.down = job(DOWN, { tA: t(), px: { value: new V2() } });
    this.up = job(UP, { tA: t(), px: { value: new V2() }, k: { value: 1 } }, { blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor, transparent: true });
    this.last = job(LAST, { tA: t(), tB: t(), exposure: { value: 1 }, bloom: { value: 0.5 }, solid: { value: 1 }, punch: { value: 0.16 }, top: { value: null }, low: { value: null } });
    this.eye = new T.PerspectiveCamera();
  }
  // picture buffers for one use ('main' or 'photo'), in pixels
  set(name, w, h) {
    const s = this.sets[name];
    if (s && s.w === w && s.h === h) return s;
    s?.all.forEach((t) => (t.depthTexture?.dispose(), t.dispose()));
    const half = { type: T.HalfFloatType, generateMipmaps: false, depthBuffer: false };
    const main = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: 4, generateMipmaps: false });
    // shading is worked out on at most about a million points
    const k = Math.min(1, Math.sqrt(1.1e6 / (w * h)));
    const [aw, ah] = [Math.round(w * k), Math.round(h * k)];
    const pre = new T.WebGLRenderTarget(aw, ah, { depthTexture: new T.DepthTexture(aw, ah), generateMipmaps: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
    pre.depthTexture.type = T.UnsignedIntType;
    const [a, b] = [0, 1].map(() => new T.WebGLRenderTarget(aw, ah, { depthBuffer: false, generateMipmaps: false }));
    const [mw, mh] = [Math.max(64, w >> 1), Math.max(64, h >> 1)];
    const mirror = new T.WebGLRenderTarget(mw, mh, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
    const glow = [];
    for (let i = 0, [x, y] = [w >> 1, h >> 1]; i < 6 && Math.min(x, y) > 6; i++, x >>= 1, y >>= 1) glow.push(new T.WebGLRenderTarget(x, y, half));
    return (this.sets[name] = { w, h, main, pre, a, b, mirror, glow, all: [main, pre, a, b, mirror, ...glow] });
  }
  blit(mat, to) {
    sheet.material = mat;
    this.r.setRenderTarget(to);
    this.r.render(table, lens);
  }
  // before the picture itself: near shading and the mirror
  prepare(cam, cuts, ground, plain) {
    const { r, stage } = this;
    const px = r.getPixelRatio();
    const size = this.size || [Math.round(stage.w * px), Math.round(stage.h * px)];
    const s = (this.now = this.set(this.size ? 'photo' : 'main', ...size));
    const scene = stage.scene;
    cam.updateMatrixWorld();
    const layers = cam.layers.mask;
    r.shadowMap.autoUpdate = false;
    r.autoClear = false;
    r.setClearColor(0, 0);
    shared.uAOk.value = shared.uMirrorK.value = 0;
    shared.uAO.value = shared.uMirror.value = white;
    if (plain) return r.setRenderTarget(s.main), r.clear(); // a drawing needs none of it
    // normals and depth
    cam.layers.set(0);
    if (ground) cam.layers.enable(3);
    r.clippingPlanes = cuts;
    scene.overrideMaterial = this.normal;
    r.setRenderTarget(s.pre), r.clear(), r.render(scene, cam);
    scene.overrideMaterial = null;
    r.clippingPlanes = [];
    let u = this.ao.uniforms;
    u.tN.value = s.pre.texture, (u.tD.value = s.pre.depthTexture);
    u.P.value.copy(cam.projectionMatrix), u.Pi.value.copy(cam.projectionMatrixInverse);
    u.px.value.set(1 / s.pre.width, 1 / s.pre.height);
    this.blit(this.ao, s.a);
    u = this.soft.uniforms;
    u.tD.value = s.pre.depthTexture;
    u.nf.value.set(cam.near, cam.far);
    u.tA.value = s.a.texture, u.by.value.set(1 / s.a.width, 0), this.blit(this.soft, s.b);
    u.tA.value = s.b.texture, u.by.value.set(0, 1 / s.a.height), this.blit(this.soft, s.a);
    // the stall upside down, as a polished floor sees it
    const e = this.eye;
    if (this.level > 1 && cam.position.y > this.mirrorY + 0.05) {
      const y = this.mirrorY;
      const aim = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).add(cam.position);
      const up = new T.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
      e.position.set(cam.position.x, 2 * y - cam.position.y, cam.position.z);
      e.up.set(up.x, -up.y, up.z);
      e.lookAt(aim.x, 2 * y - aim.y, aim.z);
      e.updateMatrixWorld();
      e.projectionMatrix.copy(cam.projectionMatrix), e.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
      e.layers.set(0), e.layers.enable(2);
      r.clippingPlanes = [...cuts, new T.Plane(new T.Vector3(0, 1, 0), -y - 0.004)];
      r.setRenderTarget(s.mirror), r.clear(), r.render(scene, e);
      r.clippingPlanes = [];
      shared.uMirror.value = s.mirror.texture;
      shared.uMirrorPx.value.set(s.mirror.width, s.mirror.height);
      shared.uMirrorM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(e.projectionMatrix).multiply(e.matrixWorldInverse);
      shared.uMirrorK.value = 1;
    }
    shared.uAO.value = s.a.texture;
    shared.uAOk.value = this.look.ao;
    shared.uRes.value.set(s.w, s.h);
    cam.layers.mask = layers;
    r.setRenderTarget(s.main);
    r.clear();
  }
  // after it: glow, exposure, and out to the page
  develop() {
    const { r, look } = this;
    const s = this.now;
    r.clippingPlanes = [];
    r.shadowMap.autoUpdate = false;
    let u = this.bright.uniforms;
    u.tA.value = s.main.texture, u.px.value.set(1 / s.w, 1 / s.h), (u.from.value = look.from);
    this.blit(this.bright, s.glow[0]);
    u = this.down.uniforms;
    for (let i = 1; i < s.glow.length; i++) {
      u.tA.value = s.glow[i - 1].texture, u.px.value.set(1 / s.glow[i - 1].width, 1 / s.glow[i - 1].height);
      this.blit(this.down, s.glow[i]);
    }
    u = this.up.uniforms;
    for (let i = s.glow.length - 1; i > 0; i--) {
      u.tA.value = s.glow[i].texture, u.px.value.set(1 / s.glow[i].width, 1 / s.glow[i].height), (u.k.value = 0.72);
      this.blit(this.up, s.glow[i - 1]);
    }
    u = this.last.uniforms;
    u.tA.value = s.main.texture, (u.tB.value = s.glow[0].texture);
    for (const k of ['exposure', 'bloom', 'solid', 'punch']) u[k].value = look[k];
    u.top.value = look.top.clone().convertLinearToSRGB(), (u.low.value = look.low.clone().convertLinearToSRGB());
    this.blit(this.last, null);
    shared.uAOk.value = 0;
    shared.uMirrorK.value = 0;
  }
}
