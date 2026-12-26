// The photo studio around the displays: large soft lamps, surfaces with a real finish,
// soft shadows from the whole room and a satin floor that mirrors what stands on it.
import * as T from '../vendor/three.module.min.js';

/* ---------- the room ---------- */
export const ROOM = { min: new T.Vector3(-5, 0, -5), max: new T.Vector3(5, 4.6, 6.5), eye: new T.Vector3(0, 1.25, 0) };
function glow(soft, stops) {
  // a lamp is brightest in the middle and fades towards its cloth edges
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const im = x.createImageData(128, 128);
  for (let j = 0; j < 128; j++)
    for (let i = 0; i < 128; i++) {
      const u = Math.abs(i - 63.5) / 63.5;
      const v = Math.abs(j - 63.5) / 63.5;
      const edge = Math.min(1, (1 - u) / soft) * Math.min(1, (1 - v) / soft);
      const mid = 1 - 0.45 * Math.min(1, u * u + v * v);
      let k = edge * edge * (3 - 2 * edge) * mid;
      if (stops && (Math.abs(i - 63.5) < 1.6 || Math.abs((j % 43) - 21) < 1)) k *= 0.35;
      im.data.set([255 * k, 255 * k, 255 * k, 255], (j * 128 + i) * 4);
    }
  x.putImageData(im, 0, 0);
  return new T.CanvasTexture(c);
}
export function roomScene() {
  const s = new T.Scene();
  const { min, max } = ROOM;
  const wall = (w, h, x, y, z, ry, rx, top, low) => {
    const g = new T.PlaneGeometry(w, h);
    const a = new T.Color(top);
    const b = new T.Color(low);
    g.setAttribute('color', new T.Float32BufferAttribute([a, a, b, b].flatMap((c) => [c.r, c.g, c.b]), 3));
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    s.add(m);
  };
  const H = max.y;
  const midZ = (min.z + max.z) / 2;
  const L = max.z - min.z;
  wall(10, H, 0, H / 2, min.z, 0, 0, '#c9ccd2', '#d6d8dc'); // light backdrop behind the display
  wall(10, H, 0, H / 2, max.z, Math.PI, 0, '#3c3f45', '#5a5d63'); // darker towards the camera
  wall(L, H, min.x, H / 2, midZ, Math.PI / 2, 0, '#6d7076', '#8b8e94');
  wall(L, H, max.x, H / 2, midZ, -Math.PI / 2, 0, '#54575d', '#7b7e84');
  wall(10, L, 0, H, midZ, 0, Math.PI / 2, '#73767c', '#5f6268');
  wall(10, L, 0, 0, midZ, 0, -Math.PI / 2, '#e3e4e7', '#d3d4d8');
  const lamp = (w, h, x, y, z, to, i, tint, soft = 0.22, stops) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: glow(soft, stops), color: new T.Color(tint).multiplyScalar(i), side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }));
    m.position.set(x, y, z);
    m.lookAt(...to);
    s.add(m);
  };
  // overhead bank, tall strips in front whose reflection slides over the glass, side and rim lamps
  lamp(7.4, 2.5, -0.3, H - 0.05, 2.9, [-0.3, 0, 2.9], 7.4, '#ffffff', 0.25);
  lamp(7.4, 2.4, -0.3, H - 0.05, -2.7, [-0.3, 0, -2.7], 6.4, '#ffffff', 0.25);
  lamp(0.95, 4.2, -4.0, 2.2, max.z - 0.05, [-4.0, 2.2, 0], 4.6, '#fffaf3', 0.3);
  lamp(0.5, 4.0, 4.1, 2.1, max.z - 0.05, [4.1, 2.1, 0], 3.6, '#f3f7ff', 0.45);
  lamp(0.6, 4.2, min.x + 0.05, 2.2, 4.4, [0, 2.2, 4.4], 5, '#ffffff', 0.35);
  lamp(3.0, 3.4, min.x + 0.05, 2.1, 0.6, [0, 2.1, 0.6], 6.2, '#fff8ee', 0.3);
  lamp(1.6, 3.4, max.x - 0.05, 2.0, 0.0, [0, 2.0, 0.0], 5.6, '#eef4ff', 0.35);
  lamp(8.5, 2.6, 0, 2.1, min.z + 0.05, [0, 2.1, 0], 1.6, '#ffffff', 0.4);
  return s;
}

/* ---------- fine surface detail, one small repeating map ---------- */
let fine;
function fineMap() {
  if (fine) return fine;
  const N = 256;
  let q = 11;
  const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
  const field = (cells) => {
    const g = Array.from({ length: cells * cells }, rnd);
    return (i, j) => {
      const x = (i / N) * cells;
      const y = (j / N) * cells;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const f = (t) => t * t * (3 - 2 * t);
      const a = f(x - x0);
      const b = f(y - y0);
      const at = (u, v) => g[((v % cells) * cells) + (u % cells)];
      return (at(x0, y0) * (1 - a) + at(x0 + 1, y0) * a) * (1 - b) + (at(x0, y0 + 1) * (1 - a) + at(x0 + 1, y0 + 1) * a) * b;
    };
  };
  const [a, b, c, d, e] = [field(64), field(32), field(5), field(11), field(128)];
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = a(i, j) * 0.6 + b(i, j) * 0.4;
  const px = new Uint8Array(N * N * 4);
  const H = (i, j) => h[((j + N) % N) * N + ((i + N) % N)];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = (j * N + i) * 4;
      px[k] = 127.5 + (H(i + 1, j) - H(i - 1, j)) * 230; // slope of the grain
      px[k + 1] = 127.5 + (H(i, j + 1) - H(i, j - 1)) * 230;
      px[k + 2] = 255 * (c(i, j) * 0.65 + d(i, j) * 0.35); // slow unevenness
      px[k + 3] = 255 * e(i, j); // hairlines when stretched
    }
  fine = new T.DataTexture(px, N, N);
  fine.wrapS = fine.wrapT = T.RepeatWrapping;
  fine.magFilter = T.LinearFilter;
  fine.minFilter = T.LinearMipmapLinearFilter;
  fine.generateMipmaps = true;
  fine.anisotropy = 4;
  fine.needsUpdate = true;
  return fine;
}

/* ---------- every material in the studio goes through this ---------- */
const VOX = [48, 80, 48];
const TILE = [8, 6];
const none = { map: { value: null }, min: { value: new T.Vector3() }, size: { value: new T.Vector3(1, 1, 1) }, on: { value: 0 }, room: { value: 0 } };
function dress(sh, renderer) {
  const u = renderer.studio || none;
  const m = this.userData;
  Object.assign(sh.uniforms, {
    skyMap: u.map, skyMin: u.min, skySize: u.size, skyOn: u.on, roomOn: u.room,
    roomMin: { value: ROOM.min }, roomMax: { value: ROOM.max }, roomEye: { value: ROOM.eye },
    fineMap: { value: fineMap() },
    // grain, change in gloss, hairlines, strength of reflections (three.js ignores envMapIntensity when the room lights the scene)
    look: { value: new T.Vector4(...(m.look || [0, 0, 0]), ...(m.look?.length > 3 ? [] : [1])) },
  });
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vW,vO,vON;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;vO=transformed;vON=objectNormal;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
varying vec3 vW,vO,vON; uniform sampler2D skyMap,fineMap; uniform vec3 skyMin,skySize,roomMin,roomMax,roomEye; uniform float skyOn,roomOn; uniform vec4 look;
vec4 skyTap(vec3 g){ float z=clamp(g.z,.5,${VOX[2]}.-.5)-.5; float k=floor(z); vec2 xy=clamp(g.xy,vec2(.5),vec2(${VOX[0]}.-.5,${VOX[1]}.-.5));
 vec2 full=vec2(${VOX[0] * TILE[0]}.,${VOX[1] * TILE[1]}.); float k2=min(k+1.,${VOX[2]}.-1.);
 vec2 a=vec2(mod(k,${TILE[0]}.),floor(k/${TILE[0]}.)),b=vec2(mod(k2,${TILE[0]}.),floor(k2/${TILE[0]}.)); vec2 c=vec2(${VOX[0]}.,${VOX[1]}.);
 return mix(texture2D(skyMap,(a*c+xy)/full),texture2D(skyMap,(b*c+xy)/full),z-k); }
float skyOpen(vec3 p,vec3 d,float lobe){ if(skyOn<.5) return 1.; vec3 g=(p-skyMin)/skySize; vec3 e=smoothstep(vec3(0.),vec3(.1,.06,.1),g)*smoothstep(vec3(1.),vec3(.9,.94,.9),g);
 vec4 s=skyTap(g*vec3(${VOX.map((v) => v + '.').join(',')})); return mix(1.,clamp(s.x+dot(s.yzw,d)*lobe,0.,1.),e.x*e.y*e.z*skyOn); }
vec3 inRoom(vec3 d){ if(roomOn<.5) return d; vec3 a=(roomMax-vW)/d,b=(roomMin-vW)/d; vec3 f=max(a,b); float t=max(.2,min(min(f.x,f.y),f.z)); return normalize(vW+d*t-roomEye); }
vec4 fineAt(vec2 s){ vec3 n=abs(vON); bool x=n.x>n.y&&n.x>n.z, y=!x&&n.y>n.z; vec2 p=x?vO.zy:y?vO.xz:vO.xy; vec3 dx=dFdx(vO),dy=dFdy(vO);
 vec2 a=x?dx.zy:y?dx.xz:dx.xy,b=x?dy.zy:y?dy.xz:dy.xy; return textureGrad(fineMap,p*s,a*s,b*s); }`)
    .replace('#include <envmap_physical_pars_fragment>', T.ShaderChunk.envmap_physical_pars_fragment
      .replace('envMapRotation * reflectVec', 'envMapRotation * inRoom(reflectVec)'))
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
if(look.y>0.){ float r=fineAt(vec2(1.1)).b*.6+fineAt(vec2(4.7)).b*.4; roughnessFactor=clamp(roughnessFactor*(1.+(r-.5)*look.y),.02,1.); }
if(look.z!=0.){ float l=fineAt(look.z>0.?vec2(3.,220.):vec2(220.,3.)).a-.5; roughnessFactor=clamp(roughnessFactor+l*.16,.05,1.); diffuseColor.rgb*=1.+l*.13; }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if(look.x>0.){ vec2 b=(fineAt(vec2(24.)).rg-.5)*look.x; vec3 tx=normalize(dFdx(vViewPosition)),ty=normalize(cross(normal,tx)); normal=normalize(normal+tx*b.x+ty*b.y); }`)
    .replace('#include <aomap_fragment>', `reflectedLight.directSpecular*=.25;
vec3 wN=inverseTransformDirection(geometryNormal,viewMatrix); vec3 wR=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix);
float open=skyOpen(vW+wN*.045,wN,.667); reflectedLight.indirectDiffuse*=mix(open,1.,.06);
reflectedLight.indirectSpecular*=look.w*mix(1.,smoothstep(.0,.8,skyOpen(vW+wN*.03+wR*.09,wR,1.)),.92);`);
}
export function dressed(m, look) {
  m.userData.look = look;
  m.onBeforeCompile = dress;
  return m;
}

/* ---------- light from everywhere ---------- */
const FULL = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const fib = (n) => Array.from({ length: n }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / n;
  const r = Math.sqrt(1 - y * y);
  const a = i * 2.39996323;
  return new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
});
/* Looks at the display from many sides and remembers which way each point in the space around it can see out.
   From that come the soft shadow on the floor and the darker corners on the display itself. */
export class Sky {
  constructor(renderer, { dirs = 144, key = 28, floor = 5 } = {}) {
    this.r = renderer;
    this.look = { map: { value: null }, min: { value: new T.Vector3() }, size: { value: new T.Vector3(1, 1, 1) }, on: { value: 0 }, room: { value: 1 } };
    this.floorAt = { value: new T.Vector3(0, 0, floor) }; // centre x, z and width
    this.floorMap = { value: null };
    const half = { type: T.HalfFloatType, depthBuffer: false, magFilter: T.LinearFilter, minFilter: T.LinearFilter };
    this.vol = [0, 1].map(() => new T.WebGLRenderTarget(VOX[0] * TILE[0], VOX[1] * TILE[1], half));
    this.flr = [0, 1].map(() => new T.WebGLRenderTarget(512, 512, half));
    this.depth = new T.WebGLRenderTarget(384, 384, { depthTexture: new T.DepthTexture(384, 384, T.UnsignedIntType) });
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.casters = new T.Scene();
    this.casters.matrixWorldAutoUpdate = false;
    this.black = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide });
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.flat = new T.Scene();
    this.flat.add(this.quad);
    const add = { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendEquation: T.AddEquation, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneFactor, depthTest: false, depthWrite: false, transparent: true };
    const common = { depthMap: { value: this.depth.depthTexture }, vp: { value: new T.Matrix4() }, dir: { value: new T.Vector3() }, w: { value: new T.Vector4() }, bias: { value: 0 } };
    this.volMat = new T.ShaderMaterial({ ...add, uniforms: { ...common, lo: this.look.min, sz: { value: new T.Vector3() } }, vertexShader: FULL, fragmentShader: `
      uniform highp sampler2D depthMap; uniform mat4 vp; uniform vec3 dir,lo,sz; uniform vec4 w; uniform float bias;
      void main(){ vec2 c=floor(gl_FragCoord.xy); vec2 n=vec2(${VOX[0]}.,${VOX[1]}.); vec2 t=floor(c/n); vec3 g=vec3(c-t*n,t.y*${TILE[0]}.+t.x);
        vec4 q=vp*vec4(lo+(g+.5)/vec3(${VOX.map((v) => v + '.').join(',')})*sz,1.); vec3 p=q.xyz*.5+.5; float d=texture2D(depthMap,p.xy).r;
        float v=max(smoothstep(-bias,bias,d-p.z),step(.9999,d)); gl_FragColor=vec4(v,v*dir*3.)*w.x; }` });
    this.flrMat = new T.ShaderMaterial({ ...add, uniforms: { ...common, at: this.floorAt }, vertexShader: FULL, fragmentShader: `
      uniform highp sampler2D depthMap; uniform mat4 vp; uniform vec3 at,dir; uniform vec4 w; uniform float bias; varying vec2 vUv;
      float see(vec2 p,float z){ float d=texture2D(depthMap,p).r; return max(smoothstep(0.,bias,d-z+bias*.75),max(step(.9999,d),step(.5,max(abs(p.x-.5),abs(p.y-.5))))); }
      // the further from the foot, the wider the lamp smears the edge
      void main(){ vec2 g=(vUv-.5)*at.z+at.xy; vec4 q=vp*vec4(g.x,0.002,g.y,1.); vec3 p=q.xyz*.5+.5;
        float big=smoothstep(1.2,1.7,1./w.w); float r=w.w*(.012+.03*big+(.11+.09*big)*smoothstep(.12,2.,length(g-at.xy))); float v=0.;
        for(int i=0;i<12;i++){ float k=float(i)+.5; float a=k*2.39996+dir.x*97.; v+=see(p.xy+vec2(cos(a),sin(a))*sqrt(k/12.)*r,p.z); }
        v/=12.; gl_FragColor=vec4(v*w.y,v*w.z,0.,0.); }` });
    this.dirs = fib(dirs);
    this.nKey = key;
    this.keyDir = new T.Vector3(-0.4, 0.75, 0.6).normalize();
    this.step = 0;
    this.back = 0;
    this.sum = 0;
  }
  // root: what casts the shadow; movers: the parts that can move on their own
  watch(root, movers = []) {
    this.casters.children.slice().forEach((o) => (o.geometry.dispose(), this.casters.remove(o)));
    this.root = root;
    const set = new Set(movers);
    const groups = new Map();
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.castShadow || !o.visible) return;
      let k = o;
      while (k !== root && !set.has(k)) k = k.parent;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(o);
    });
    const v = new T.Vector3();
    for (const [k, list] of groups) {
      const inv = k.matrixWorld.clone().invert();
      const pos = [];
      const idx = [];
      for (const o of list) {
        const m = inv.clone().multiply(o.matrixWorld);
        const p = o.geometry.attributes.position;
        const at = pos.length / 3;
        for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m), pos.push(v.x, v.y, v.z);
        if (o.geometry.index) for (const i of o.geometry.index.array) idx.push(at + i);
        else for (let i = 0; i < p.count; i++) idx.push(at + i);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeBoundingBox();
      const o = new T.Mesh(g, this.black);
      o.matrixAutoUpdate = false;
      o.frustumCulled = false;
      o.userData.from = k;
      this.casters.add(o);
    }
    this.fresh = true;
    this.sum = NaN;
  }
  moved() {
    let s = 0;
    for (const o of this.casters.children) {
      const e = o.userData.from.matrixWorld.elements;
      for (let i = 0; i < 16; i++) s += e[i] * (i + 1.37);
      o.matrixWorld.copy(o.userData.from.matrixWorld);
    }
    const same = Math.abs(s - this.sum) < 1e-5;
    this.sum = s;
    return !same;
  }
  // a few directions per frame; the picture swaps to the new result when all are in
  update(budget) {
    if (!this.root) return;
    if (this.moved()) this.stale = true;
    if (!this.step) {
      if (!this.stale) return;
      this.stale = false;
      const b = new T.Box3();
      const q = new T.Box3();
      for (const o of this.casters.children) b.union(q.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
      this.box = b.expandByScalar(0.16);
      this.ball = b.getBoundingSphere(new T.Sphere());
      this.low = b.min.clone();
      this.span = b.getSize(new T.Vector3());
    }
    const r = this.r;
    const keep = [r.getRenderTarget(), r.autoClear, r.shadowMap.autoUpdate, r.getClearAlpha()];
    r.shadowMap.autoUpdate = false;
    r.setClearAlpha(0);
    const n = this.dirs.length;
    const all = n + this.nKey;
    const cam = this.cam;
    const { center: c, radius: R } = this.ball;
    const [V, F] = [this.vol[this.back], this.flr[this.back]];
    if (!this.step) for (const t of [V, F]) (r.setRenderTarget(t), r.clear());
    const wide = this.dirs.reduce((s, d) => s + Math.max(0, d.y), 0);
    const side = new T.Vector3(0, 1, 0).cross(this.keyDir).normalize();
    const up = this.keyDir.clone().cross(side);
    for (let k = 0; k < (this.fresh ? Math.max(budget, 64) : budget) && this.step < all; k++, this.step++) {
      const i = this.step;
      const isKey = i >= n;
      let d;
      if (isKey) {
        // points spread over a round lamp
        const j = i - n + 0.5;
        const q = Math.sqrt(j / this.nKey) * 0.2;
        d = this.keyDir.clone().addScaledVector(side, Math.cos(j * 2.4) * q).addScaledVector(up, Math.sin(j * 2.4) * q).normalize();
      } else d = this.dirs[(i * 37) % n];
      cam.left = cam.bottom = -R;
      cam.right = cam.top = R;
      cam.near = 0;
      cam.far = R * 2;
      cam.position.copy(c).addScaledVector(d, R);
      cam.up.set(0, 1, 0);
      if (Math.abs(d.y) > 0.98) cam.up.set(0, 0, 1);
      cam.lookAt(c);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      r.autoClear = true;
      r.setRenderTarget(this.depth);
      r.render(this.casters, cam);
      r.autoClear = false;
      for (const [mat, target, use] of [[this.volMat, V, !isKey], [this.flrMat, F, isKey || d.y > 0.02]]) {
        if (!use) continue;
        const u = mat.uniforms;
        u.vp.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        u.dir.value.copy(d);
        u.w.value.set(1 / n, isKey ? 0 : Math.max(0, d.y) / wide, isKey ? 1 / this.nKey : 0, 1 / R);
        u.bias.value = (mat === this.volMat ? 0.02 : 0.006) / (R * 2);
        if (mat === this.volMat) (u.lo.value = this.low, u.sz.value.copy(this.span));
        this.quad.material = mat;
        r.setRenderTarget(target);
        r.render(this.flat, cam);
      }
    }
    if (this.step >= all) {
      this.step = 0;
      this.fresh = false;
      this.look.map.value = V.texture;
      this.look.min.value.copy(this.low);
      this.look.size.value.copy(this.span);
      this.look.on.value = 1;
      this.floorMap.value = F.texture;
      this.back ^= 1;
    }
    r.setRenderTarget(keep[0]);
    r.autoClear = keep[1];
    r.shadowMap.autoUpdate = keep[2];
    r.setClearAlpha(keep[3]);
  }
}

/* ---------- satin floor ---------- */
export class Floor extends T.Mesh {
  constructor(sky, { shade = 0.62, mirror = 0.34 } = {}) {
    const far = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthTexture: new T.DepthTexture(4, 4, T.UnsignedIntType) });
    const m = new T.ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true,
      uniforms: { map: sky.floorMap, at: sky.floorAt, seen: { value: far.texture }, deep: { value: far.depthTexture }, tm: { value: new T.Matrix4() }, px: { value: new T.Vector2() }, nf: { value: new T.Vector2() }, shade: { value: shade }, mirror: { value: mirror }, ready: { value: 0 } },
      vertexShader: 'uniform mat4 tm; varying vec4 vT; varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vT=tm*w; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `
        uniform sampler2D map,seen; uniform highp sampler2D deep; uniform vec3 at; uniform vec2 px,nf; uniform float shade,mirror,ready; varying vec4 vT; varying vec3 vW;
        #include <common>
        float dist(vec2 p){ float z=texture2D(deep,p).r*2.-1.; return 2.*nf.x*nf.y/(nf.y+nf.x-z*(nf.y-nf.x)); }
        void main(){
          vec2 g=(vW.xz-at.xy)/at.z+.5; vec2 e=smoothstep(vec2(0.),vec2(.16),g)*smoothstep(vec2(1.),vec2(.84),g);
          vec2 open=ready>.5?texture2D(map,g).rg:vec2(1.);
          float dark=(1.-open.r)*.78+(1.-open.g)*.34; dark=(1.-exp(-dark*1.5))*shade*e.x*e.y;
          vec2 p=vT.xy/vT.w; float here=vT.w; float near=1e3;
          float a=6.2831*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));
          for(int i=0;i<5;i++){ float t=float(i)*2.39996+a; near=min(near,dist(p+vec2(cos(t),sin(t))*sqrt(float(i)/4.)*px*10.)); }
          float r=1.2+clamp(near-here,0.,2.5)*13.; vec4 c=vec4(0.);
          // each sample fades with its own height above the floor, so thin edges leave no streaks
          for(int i=0;i<14;i++){ float k=float(i)+.5; float q=sqrt(k/14.)*r; float t=k*2.39996+a; vec2 o=p+vec2(cos(t),sin(t))*q*px; c+=texture2D(seen,o)*exp(-clamp(dist(o)-here,0.,2.5)*1.6); }
          c/=14.;
          vec3 v=normalize(cameraPosition-vW); float f=mirror*(.35+.65*pow(1.-max(v.y,0.),4.))*e.x*e.y;
          gl_FragColor=vec4(c.rgb/max(c.a,.01),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor=vec4(gl_FragColor.rgb*c.a*f,1.-(1.-dark)*(1.-c.a*f));
        }`,
    });
    super(new T.PlaneGeometry(sky.floorAt.value.z, sky.floorAt.value.z), m);
    this.sky = sky;
    this.far = far;
    this.rotation.x = -Math.PI / 2;
    this.renderOrder = -5;
    this.eye = new T.PerspectiveCamera();
    this.hide = []; // things that leave no reflection
  }
  // draw the scene as the floor sees it
  look(renderer, scene, camera, w, h) {
    this.position.set(this.sky.floorAt.value.x, 0, this.sky.floorAt.value.y);
    const u = this.material.uniforms;
    u.ready.value = this.sky.floorMap.value ? 1 : 0;
    if (camera.position.y < 0.02) return;
    const W = Math.max(8, Math.round(w / 2));
    const H = Math.max(8, Math.round(h / 2));
    if (this.far.width !== W || this.far.height !== H) this.far.setSize(W, H);
    u.px.value.set(1 / W, 1 / H);
    u.nf.value.set(camera.near, camera.far);
    const e = this.eye;
    camera.updateMatrixWorld();
    const flip = new T.Vector3(1, -1, 1);
    const at = new T.Vector3();
    camera.getWorldDirection(at);
    e.position.copy(camera.position).multiply(flip);
    e.up.set(0, 1, 0).applyQuaternion(camera.quaternion).multiply(flip);
    e.lookAt(at.add(camera.position).multiply(flip));
    e.updateMatrixWorld();
    e.projectionMatrix.copy(camera.projectionMatrix);
    e.projectionMatrix.elements[8] *= -1; // the mirrored picture is off-centre the other way
    e.projectionMatrixInverse.copy(e.projectionMatrix).invert();
    u.tm.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(e.projectionMatrix).multiply(e.matrixWorldInverse);
    const was = this.hide.map((o) => o.visible);
    this.hide.forEach((o) => (o.visible = false));
    this.visible = false;
    const [t, sh, tone] = [renderer.getRenderTarget(), renderer.shadowMap.autoUpdate, renderer.toneMapping];
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.far);
    renderer.clear();
    renderer.render(scene, e);
    renderer.setRenderTarget(t);
    renderer.shadowMap.autoUpdate = sh;
    renderer.toneMapping = tone;
    this.visible = true;
    this.hide.forEach((o, i) => (o.visible = was[i]));
  }
}
