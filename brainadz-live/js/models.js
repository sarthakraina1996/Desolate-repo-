// Procedural 3D models of every display, built with their internals so they can be opened.
import * as T from '../vendor/three.module.min.js';
import { outline, rr, ring, solid, mesh, join, sheet } from './solid.js';
import { dressed } from './studio.js';

const IN = 0.0254;
export const screenSize = (inch, portrait = true) => {
  const k = (inch * IN) / Math.hypot(9, 16);
  return portrait ? [9 * k, 16 * k] : [16 * k, 9 * k];
};

/* ---------- materials ---------- */
const cache = {};
const once = (k, fn) => (cache[k] ??= fn());
// look: grain, change in gloss, hairlines (see studio.js)
const std = (color, roughness = 0.5, metalness = 0, extra = {}, look = [0, 0, 0]) => dressed(new T.MeshStandardMaterial({ color, roughness, metalness, ...extra }), look);
const paint = [0.09, 0.35, 0]; // powder coat
export const M = {
  get black() { return once('black', () => std('#1a1b1d', 0.46, 0, {}, paint)); },
  get print() { return once('print', () => std('#060607', 0.035, 0, {}, [0, 0.8, 0])); }, // black glass
  get printTilt() { return once('printTilt', () => std('#060607', 0.05, 0, {}, [0, 0.8, 0, 0.22])); }, // coated against glare: it lies under the ceiling lamps
  get printW() { return once('printW', () => std('#ecedec', 0.04, 0, {}, [0, 0.8, 0])); }, // white glass
  get brushed() { return once('brushed', () => std('#c6c9cd', 0.31, 1, {}, [0.08, 0.2, 1])); },
  get anodised() { return once('anodised', () => std('#2b2d30', 0.36, 0.85, {}, [0.12, 0.25, 0.6])); },
  get whiteMetal() { return once('whiteMetal', () => std('#e6e6e3', 0.4, 0, {}, paint)); },
  get glossy() { return once('glossy', () => std('#08090a', 0.07, 0, {}, [0, 0.4, 0])); },
  get silver() { return once('silver', () => std('#c9ccd1', 0.24, 1, {}, [0, 0.3, 0])); },
  get steel() { return once('steel', () => std('#9ba1a8', 0.4, 0.9, {}, [0.15, 0.5, 0.4])); },
  get dark() { return once('dark', () => std('#25272b', 0.52, 0.1, {}, paint)); },
  get white() { return once('white', () => std('#e8e8e5', 0.42, 0, {}, paint)); },
  get ceramic() { return once('ceramic', () => std('#f0eeea', 0.09, 0, {}, [0, 0.3, 0])); },
  get grey() { return once('grey', () => std('#b4b7bd', 0.5, 0)); },
  get nylon() { return once('nylon', () => std('#70747b', 0.5, 0)); },
  get red() { return once('red', () => std('#c4161d', 0.4, 0)); },
  get yellow() { return once('yellow', () => std('#e5b413', 0.45, 0)); },
  get green() { return once('green', () => std('#1f9a48', 0.45, 0)); },
  get blue() { return once('blue', () => std('#7f93a8', 0.45, 0)); },
  get gold() { return once('gold', () => std('#c99b45', 0.3, 0.9)); },
  get copper() { return once('copper', () => std('#c9763a', 0.35, 0.9)); },
  get rubber() { return once('rubber', () => std('#141516', 0.88, 0)); },
  get hollow() { return once('hollow', () => new T.MeshBasicMaterial({ color: '#030304' })); }, // slots and holes
  get wood() {
    return once('wood', () => {
      const m = std('#ffffff', 0.34, 0, {}, [0.25, 0.7, 0]);
      const t = new T.TextureLoader().load('img/surface/oak.webp');
      t.colorSpace = T.SRGBColorSpace;
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.repeat.set(1.25, 1.25);
      t.anisotropy = 8;
      m.map = t;
      return m;
    });
  },
  // clear glass: only its reflection is added to what is behind it
  get glass() {
    return once('glass', () => std('#000000', 0.035, 0, { transparent: true, blending: T.AdditiveBlending, depthWrite: false }, [0, 0.8, 0]));
  },
  get edge() { return once('edge', () => std('#8fc7c4', 0.1, 0.1, { transparent: true, opacity: 0.55 })); },
};

function tex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}
const pcbTex = () => once('pcb', () => tex(512, 384, (c, w, h) => {
  c.fillStyle = '#0c5a3c';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = '#2b8a62';
  c.lineWidth = 2;
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) {
    let x = r() * w;
    let y = r() * h;
    c.beginPath();
    c.moveTo(x, y);
    for (let j = 0; j < 3; j++) {
      if (j % 2) x += (r() - 0.5) * 150;
      else y += (r() - 0.5) * 110;
      c.lineTo(x, y);
    }
    c.stroke();
  }
  c.fillStyle = '#d9b25e';
  for (let i = 0; i < 120; i++) c.fillRect(r() * w, r() * h, 5, 5);
  c.fillStyle = '#14151a';
  for (let i = 0; i < 26; i++) c.fillRect(r() * w, r() * h, 12 + r() * 20, 8 + r() * 10);
}));
const beamTex = () => once('beams', () => tex(512, 512, (c, w) => {
  // the light itself is invisible; drawn here so the idea can be seen
  c.clearRect(0, 0, w, w);
  c.strokeStyle = '#ff5a45';
  c.lineWidth = 1.5;
  for (let i = 0; i < 20; i++) {
    const a = ((i + 0.5) / 20) * w;
    c.beginPath();
    c.moveTo(a, 0);
    c.lineTo(a, w);
    c.moveTo(0, a);
    c.lineTo(w, a);
    c.stroke();
  }
}));
const gridTex = () => once('grid', () => tex(512, 512, (c, w) => {
  // diamond electrodes, the pattern of a PCAP touch film
  c.clearRect(0, 0, w, w);
  const n = 8;
  const s = w / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      for (const [ox, oy, k] of [[0.5, 0, '#f08a4b'], [0, 0.5, '#4f8dff']]) {
        const x = (i + ox) * s;
        const y = (j + oy) * s;
        for (const [dx, dy] of [[0, 0], [ox ? 0 : w, ox ? w : 0]]) {
          c.fillStyle = k + '66';
          c.strokeStyle = k;
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(x + dx, y + dy - s * 0.44);
          c.lineTo(x + dx + s * 0.44, y + dy);
          c.lineTo(x + dx, y + dy + s * 0.44);
          c.lineTo(x + dx - s * 0.44, y + dy);
          c.closePath();
          c.fill();
          c.stroke();
        }
      }
    }
  c.strokeStyle = '#f08a4b';
  c.lineWidth = 3;
  for (let i = 0; i < n; i++) {
    c.beginPath();
    c.moveTo((i + 0.5) * s, 0);
    c.lineTo((i + 0.5) * s, w);
    c.stroke();
  }
  c.strokeStyle = '#4f8dff';
  for (let i = 0; i < n; i++) {
    c.beginPath();
    c.moveTo(0, (i + 0.5) * s);
    c.lineTo(w, (i + 0.5) * s);
    c.stroke();
  }
}));
const backlightTex = () => once('bl', () => tex(256, 256, (c, w) => {
  c.fillStyle = '#dfe4ea';
  c.fillRect(0, 0, w, w);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const x = (i + 0.5) * 64;
      const y = (j + 0.5) * 64;
      const g = c.createRadialGradient(x, y, 2, x, y, 30);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.25, '#fff6cf');
      g.addColorStop(1, '#fff6cf00');
      c.fillStyle = g;
      c.fillRect(x - 32, y - 32, 64, 64);
      c.fillStyle = '#f5c93d';
      c.fillRect(x - 4, y - 4, 8, 8);
    }
}));
const ventTex = () => once('vent', () => tex(128, 128, (c, w) => {
  c.fillStyle = '#2a2c33';
  c.fillRect(0, 0, w, w);
  c.fillStyle = '#0a0b0d';
  for (let i = 0; i < 5; i++) {
    c.beginPath();
    c.roundRect(14, 10 + i * 24, 100, 9, 5);
    c.fill();
  }
}));

/* ---------- geometry helpers ---------- */
const add = (p, o, x = 0, y = 0, z = 0) => (o.position.set(x, y, z), p.add(o), o);
export const box = (w, h, d, m) => {
  const o = new T.Mesh(new T.BoxGeometry(w, h, d), m);
  o.castShadow = o.receiveShadow = true;
  return o;
};
// rounded plate, optionally with a rectangular window [w,h,cx,cy]; centred on z. b: rounding of its edges
export function plate(w, h, d, r, m, hole, b) {
  b ??= Math.min(d * 0.25, 0.0022, hole ? Math.min(w - hole[0], h - hole[1]) * 0.12 : 1);
  const holes = [];
  if (hole) {
    const [hw, hh, cx = 0, cy = 0] = hole;
    // match the corner rounding so the window never crosses the outer edge
    const inset = Math.min((w - hw) / 2, (h - hh) / 2);
    holes.push(rr(hw, hh, Math.max(0.0008, inset < r ? r - inset * 0.6 : 0.0008), 6, cx, cy));
  }
  const edge = Array.isArray(r) ? r.map((v) => Math.max(v, b)) : Math.max(r, b);
  return mesh(solid(rr(w, h, edge), d, { b, holes, steps: b > 0.004 ? 5 : 2 }), m);
}
// block with every edge rounded
const rbox = (w, h, d, m, r = 0.002) => mesh(solid(rr(w, h, r, 3), d, { b: r, steps: r > 0.004 ? 4 : 2 }), m);
const plane = (w, h, m) => new T.Mesh(new T.PlaneGeometry(w, h), m);
const cyl = (r, h, m, seg = 28) => {
  const g = solid(ring(r, seg), h, { b: Math.min(r * 0.12, h * 0.2, 0.0012), steps: 2 });
  g.rotateX(-Math.PI / 2);
  return mesh(g, m);
};
// something lying flat on the floor, drawn as [x, z, r] from above
const flat = (pts, h, m, b) => {
  const g = solid(outline(pts.map(([x, z, r]) => [x, -z, r]).reverse()), h, { b, steps: 3 });
  g.rotateX(-Math.PI / 2);
  return mesh(g, m);
};
// corners [x, y, r] of a shape, all sides moved in by d
const shrink = (pts, d) => pts.map(([x, y, r], i) => {
  const [ax, ay] = pts[(i + pts.length - 1) % pts.length];
  const [bx, by] = pts[(i + 1) % pts.length];
  const la = Math.hypot(x - ax, y - ay);
  const lb = Math.hypot(bx - x, by - y);
  const [ux, uy, vx, vy] = [(x - ax) / la, (y - ay) / la, (bx - x) / lb, (by - y) / lb];
  const turn = ux * vy - uy * vx;
  return [x + ((vx - ux) * d) / turn, y + ((vy - uy) * d) / turn, Math.max(0.005, turn > 0 ? r - d : r + d)];
});
// pan-head screws with a hex socket, facing +z: [x, y]
function screws(pts, z, r = 0.0042, m = M.steel) {
  const g = new T.Group();
  g.add(join(pts.map(([x, y]) => [solid(ring(r, 18), 0.0024, { b: 0.0009, steps: 3 }), x, y, z]), m));
  g.add(join(pts.map(([x, y]) => [new T.CircleGeometry(r * 0.46, 6), x, y, z + 0.00125]), M.hollow, false));
  return g;
}
/* Swivel wheel with a foot brake. Its top is at y = 0 and it stands CASTOR lower. The wheel trails towards +z,
   where the pedal is. stem: fixed with one bolt into a tube, in place of the square plate. */
const CASTOR = 0.068;
function castor(stem) {
  const g = new T.Group();
  const turn = add(g, new T.Group()); // everything below the plate
  const [az, ay] = [0.018, -0.043]; // the axle
  const across = (o) => (o.rotateY(-Math.PI / 2), o); // drawn from the side as [z, y]
  const cheek = across(solid(outline([[0.0095, -0.052, 0.0075], [0.0265, -0.052, 0.0075], [0.0212, -0.0115, 0.003], [-0.017, -0.0115, 0.003]]), 0.0022, { b: 0.0005 }));
  const hex = across(solid(ring(0.0072, 6), 0.0045, { b: 0.0006 }));
  const cap = solid(rr(0.0312, 0.038, 0.004, 4), 0.0024, { b: 0.0006 });
  const list = [[cheek, 0.0145], [cheek, -0.0145], [cap, 0, -0.0127, 0.002, -Math.PI / 2], [hex, 0.0176, ay, az], [hex, -0.0176, ay, az]];
  turn.add(join(list, M.steel));
  const top = stem ? [[solid(ring(0.0055, 24), 0.014, { b: 0.0005 }), 0, 0.001, 0, -Math.PI / 2], [solid(ring(0.0115, 6), 0.006, { b: 0.0008 }), 0, 0.0004, 0, -Math.PI / 2]]
    : [[solid(rr(0.058, 0.058, 0.007, 4), 0.0026, { b: 0.0006 }), 0, -0.0013, 0, -Math.PI / 2]];
  g.add(join(top, M.steel));
  g.add(lathe([[0, -0.0116], [0.0185, -0.0116], [0.0214, -0.009], [0.0216, -0.0048], [0.0206, -0.0026], [0, -0.0025]], M.silver));
  const wheel = add(turn, new T.Group(), 0, ay, az);
  const tyre = add(wheel, lathe([[0.0162, -0.0096], [0.0224, -0.0105], [0.0243, -0.0088], [0.025, -0.0045], [0.025, 0.0045], [0.0243, 0.0088], [0.0224, 0.0105], [0.0162, 0.0096]], M.rubber, 56));
  tyre.rotation.z = Math.PI / 2;
  const holes = [0, 1, 2, 3, 4].map((i) => ring(0.0031, 14, Math.cos(i * 1.2566) * 0.0112, Math.sin(i * 1.2566) * 0.0112));
  wheel.add(mesh(across(solid(ring(0.0166, 44), 0.0178, { b: 0.0009, holes })), M.nylon));
  // the pedal bends round the wheel and presses on it when it is down
  const [pz, py] = [0.016, -0.0145];
  const arc = Array.from({ length: 17 }, (_, i) => 0.4 + i * 0.071);
  const at = (a, R, d) => [az + Math.cos(a) * R - pz, ay + Math.sin(a) * R - py, Math.cos(a) * d, Math.sin(a) * d];
  const band = [...arc.map((a) => at(a, 0.0312, 1)), ...[...arc].reverse().map((a) => at(a, 0.0285, -1))];
  const [bx, by] = at(0.4, 0.0298, 1);
  const pedal = add(turn, new T.Group(), 0, py, pz);
  const tab = solid(rr(0.0165, 0.0032, 0.0012, 4), 0.0205, { b: 0.0008 });
  const rib = solid(rr(0.0011, 0.0016, 0.0005, 3), 0.0185, { b: 0.0003 });
  const [tx, ty, tr] = [bx + 0.0066, by - 0.0006, -0.12];
  pedal.add(join([[across(solid(band, 0.0205, { b: 0.0006 }))], [across(tab), 0, ty, tx, -tr]], M.dark));
  pedal.add(join([0, 1, 2].map((i) => [across(rib.clone()), 0, ty + 0.0016 - 0.0003 * i, tx + 0.0008 + i * 0.0026]), M.red, false));
  pedal.rotation.x = 0.08;
  return Object.assign(g, { turn, wheel, pedal });
}
// all wheels of one unit point the way it was last pushed, give or take
export const PUSH = 0.62;
const turnOf = [0.05, -0.07, -0.04, 0.09];

// key lock facing +z
function lock(r = 0.0095) {
  const g = new T.Group();
  g.add(mesh(solid(ring(r, 28), 0.005, { b: 0.0014, holes: [ring(r * 0.72, 28)] }), M.silver));
  g.add(mesh(solid(ring(r * 0.7, 24), 0.003, { b: 0.0004 }), M.steel));
  g.add(add(new T.Group(), plane(r * 0.24, r * 0.86, M.hollow), 0, 0, 0.0016));
  return g;
}
// cooling slots facing +z, each with a lip that catches the light
function slots(cols, rows, len, pitch, m) {
  const g = new T.Group();
  const at = [];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) at.push([(i - (cols - 1) / 2) * (len + 0.012), (j - (rows - 1) / 2) * pitch]);
  const cut = rr(len, 0.0046, 0.0022, 4);
  const pts = sheet(cut).geometry;
  const lip = solid(rr(len + 0.0016, 0.0022, 0.001, 3), 0.0016, { b: 0.0006, steps: 2 });
  g.add(join(at.map(([x, y]) => [pts, x, y, 0.0004]), M.hollow, false));
  g.add(join(at.map(([x, y]) => [lip, x, y - 0.0033, 0.0004]), m, false));
  return g;
}
// sockets on the back: mains inlet with switch, HDMI, network, USB
function sockets() {
  const g = new T.Group();
  g.add(plate(0.2, 0.052, 0.003, 0.005, M.steel));
  const z = 0.0018;
  add(g, plate(0.03, 0.026, 0.004, 0.004, M.black), -0.072, 0, z);
  add(g, sheet(outline([[-0.011, -0.008, 0.001], [0.011, -0.008, 0.001], [0.011, 0.004, 0.001], [0.006, 0.009, 0.001], [-0.006, 0.009, 0.001], [-0.011, 0.004, 0.001]]), M.hollow), -0.072, 0, z + 0.0022);
  g.add(join([[-0.078, -0.002], [-0.066, -0.002], [-0.072, 0.003]].map(([x, y]) => [new T.BoxGeometry(0.0016, 0.0044, 0.006), x, y, z + 0.004]), M.silver));
  add(g, plate(0.018, 0.026, 0.005, 0.002, M.black), -0.044, 0, z);
  const rock = add(g, plate(0.012, 0.02, 0.005, 0.001, M.red), -0.044, 0, z + 0.002);
  rock.rotation.x = 0.16;
  for (const [x, w, h] of [[-0.018, 0.0155, 0.0062], [0.006, 0.0155, 0.0125], [0.03, 0.013, 0.006], [0.05, 0.013, 0.006], [0.07, 0.006, 0.006]]) {
    add(g, plate(w + 0.0024, h + 0.0024, 0.003, 0.001, M.silver), x, 0, z);
    add(g, plane(w, h, M.hollow), x, 0, z + 0.0016);
  }
  return g;
}
// printed rating label
const labelTex = (name, line) => tex(512, 256, (c, w, h) => {
  c.fillStyle = '#eceae4';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#17181b';
  c.font = '700 40px "Inter Variable",Inter,Arial,sans-serif';
  c.fillText('BrainADZ Live', 26, 58);
  c.font = '500 26px "Inter Variable",Inter,Arial,sans-serif';
  [name, line, 'Input: 210–240 V~ 50 Hz', 'For indoor use'].forEach((t, i) => c.fillText(t, 26, 108 + i * 38));
  c.strokeStyle = '#17181b';
  c.lineWidth = 3;
  c.strokeRect(8, 8, w - 16, h - 16);
});
const sticker = (name, line) => add(new T.Group(), plane(0.1, 0.05, std('#ffffff', 0.5, 0, { map: labelTex(name, line) })), 0, 0, 0);

/* ---------- the LED pixel shader: wall → lamp → three dies ---------- */
export function ledMaterial(map, cols, rows) {
  return new T.ShaderMaterial({
    uniforms: { map: { value: map }, grid: { value: new T.Vector2(cols, rows) }, gridB: { value: new T.Vector2(cols, rows) }, split: { value: -1 }, gain: { value: 1 }, sub: { value: new T.Vector4(0, 0, 1, 1) }, arc: { value: -1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `
      uniform sampler2D map; uniform vec2 grid,gridB; uniform float split,gain,arc; uniform vec4 sub; varying vec2 vUv;
      float rb(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
      void main(){
        vec2 G = (split>=0. && vUv.x>split) ? gridB : grid;
        vec2 g = vUv*G;
        vec2 fwv = fwidth(vUv)*G; float fw = max(fwv.x,fwv.y);
        vec2 cell = (floor(g)+.5)/G;
        vec3 smoothc = texture2D(map, sub.xy+vUv*sub.zw).rgb;
        vec3 pix = textureGrad(map, sub.xy+cell*sub.zw, dFdx(vUv)*sub.zw, dFdy(vUv)*sub.zw).rgb;
        vec2 f = fract(g)-.5;
        // level 1: average, level 2: round lamps, level 3: the red, green and blue dies
        float d = length(f);
        float aa = clamp(fw,.004,.3);
        vec3 lamp = pix*(arc>0. ? 1.9 : 1.55)*smoothstep(.4+aa*.5,.4-aa*.5-.06,d) + vec3(.012,.013,.016);
        float body = smoothstep(aa,-aa,rb(f,vec2(.36),.07));
        float cup = smoothstep(aa,-aa,length(f)-.29);
        vec3 close = mix(vec3(.010,.011,.014), vec3(.035,.036,.042), body);
        close = mix(close, vec3(.075,.076,.085)+pix*.22, cup);
        vec3 die = vec3(length((f-vec2(0.,.14))*vec2(1.,1.25)), length(f*vec2(1.,1.25)), length((f+vec2(0.,.14))*vec2(1.,1.25)));
        vec3 on = pix*(exp(-die*die*160.)*2.6+exp(-die*die*28.)*.55);
        close += on*cup;
        float pads = smoothstep(aa,-aa,rb(vec2(abs(f.x)-.395,abs(abs(f.y)-.14)-.0),vec2(.035,.045),.01));
        close = mix(close, vec3(.42,.36,.24), pads);
        // arc: size of one dot for the viewer, in arcminutes. Good eyes start to see dots at about 3
        float seen = arc>0. ? smoothstep(1.8,3.4,arc) : smoothstep(1.2,.6,fw);
        float dots = arc>0. ? smoothstep(2.9,5.6,arc)*smoothstep(.66,.36,fw) : smoothstep(.42,.2,fw);
        vec3 c = mix(smoothc, pix, seen);
        c = mix(c, lamp, dots);
        c = mix(c, close, smoothstep(.034,.012,fw));
        if(split>=0.){ float s=abs(vUv.x-split)/fwidth(vUv.x); c=mix(vec3(1.),c,smoothstep(1.,2.,s)); }
        gl_FragColor = vec4(c*gain,1.);
        #include <colorspace_fragment>
      }`,
  });
}

/* ---------- electronics ---------- */
function androidBoard(s = 1) {
  const g = new T.Group();
  const side = std('#0a4a31', 0.6);
  const top = std('#ffffff', 0.55, 0.1, { map: pcbTex() });
  const b = new T.Mesh(new T.BoxGeometry(0.17, 0.12, 0.004), [side, side, side, side, top, side]);
  b.castShadow = true;
  g.add(b);
  const chip = add(g, box(0.034, 0.034, 0.005, M.black), -0.02, 0.012, 0.0045);
  for (let i = 0; i < 6; i++) add(g, box(0.034, 0.0028, 0.012, M.steel), -0.02, -0.002 + i * 0.0058, 0.011);
  add(g, box(0.022, 0.016, 0.004, M.black), 0.03, 0.02, 0.004);
  add(g, box(0.022, 0.016, 0.004, M.black), 0.03, -0.004, 0.004);
  for (const [x, w, m] of [[-0.06, 0.016, M.silver], [-0.036, 0.016, M.silver], [-0.008, 0.018, M.black], [0.02, 0.02, M.silver], [0.05, 0.014, M.copper]]) add(g, box(w, 0.018, 0.013, m), x, -0.054, 0.008);
  const led = add(g, box(0.004, 0.004, 0.003, new T.MeshBasicMaterial({ color: '#39ff7a' })), 0.075, 0.05, 0.003);
  g.userData.led = led;
  chip.castShadow = false;
  g.scale.setScalar(s);
  return g;
}
// the small black player that sits inside a standee
function androidBox(s = 1) {
  const g = new T.Group();
  const W = 0.128;
  const shell = once('abox', () => std('#24272c', 0.62, 0.15));
  g.add(plate(W, W, 0.024, 0.032, shell));
  // soft light across the lid
  const lid = once('abox-lid', () => new T.MeshStandardMaterial({
    map: tex(256, 256, (c, w) => {
      const k = c.createLinearGradient(0, 0, w * 0.35, w);
      k.addColorStop(0, '#454a52');
      k.addColorStop(0.5, '#2b2f35');
      k.addColorStop(1, '#1a1c20');
      c.fillStyle = k;
      c.beginPath();
      c.roundRect(2, 2, w - 4, w - 4, 62);
      c.fill();
    }), transparent: true, roughness: 0.55, metalness: 0.1 }));
  for (const z of [1, -1]) {
    const f = add(g, plane(W * 0.96, W * 0.96, lid), 0, 0, z * 0.01225);
    if (z < 0) f.rotation.y = Math.PI;
  }
  // power, HDMI, sound and USB along one edge
  for (const [x, w, h, m] of [[-0.03, 0.008, 0.007, M.rubber], [-0.012, 0.016, 0.006, M.gold], [0.008, 0.006, 0.006, M.rubber], [0.025, 0.014, 0.007, M.silver]]) add(g, box(w, 0.003, h, m), x, -W / 2 - 0.0003, 0);
  add(g, box(0.004, 0.0015, 0.0015, new T.MeshBasicMaterial({ color: '#ffffff' })), 0, W / 2 + 0.0003, 0);
  // cables that leave the back edge
  for (const [x, r] of [[-0.03, 0.0022], [-0.012, 0.003]]) {
    const cv = new T.CatmullRomCurve3([[x, -W / 2, 0], [x, -W / 2 - 0.03, 0], [x + 0.012, -W / 2 - 0.055, 0.004], [x + 0.03, -W / 2 - 0.07, 0]].map((q) => new T.Vector3(...q)));
    const t = new T.Mesh(new T.TubeGeometry(cv, 18, r, 8), M.rubber);
    t.castShadow = true;
    g.add(t);
    add(g, box(r * 4.6, 0.016, r * 3, M.rubber), x, -W / 2 - 0.008, 0);
  }
  g.scale.setScalar(s);
  return g;
}
const remoteTex = () => once('remote', () => tex(256, 1080, (c, w, h) => {
  const k = c.createLinearGradient(0, 0, w, 0);
  k.addColorStop(0, '#3b3f46');
  k.addColorStop(0.45, '#4a4f57');
  k.addColorStop(1, '#33373d');
  c.fillStyle = k;
  c.beginPath();
  c.roundRect(3, 3, w - 6, h - 6, 34);
  c.fill();
  const key = (x, y, r) => {
    c.fillStyle = '#30343a';
    c.strokeStyle = '#1d2024';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fill();
    c.stroke();
  };
  const ink = '#c3c7ce';
  const pen = (fn, col = ink, lw = 5) => {
    c.strokeStyle = c.fillStyle = col;
    c.lineWidth = lw;
    c.lineCap = 'round';
    c.beginPath();
    fn();
    c.stroke();
  };
  key(128, 62, 30);
  pen(() => (c.arc(128, 64, 12, -0.9, 4.04), c.moveTo(128, 46), c.lineTo(128, 62)), '#ef8b4a');
  key(128, 142, 30);
  pen(() => (c.roundRect(121, 124, 14, 22, 7), c.moveTo(114, 140), c.arc(128, 140, 14, Math.PI, 0, true), c.moveTo(128, 154), c.lineTo(128, 160)), ink, 4);
  key(128, 306, 108);
  key(128, 306, 46);
  key(48, 470, 30);
  key(128, 470, 30);
  key(208, 470, 30);
  c.fillStyle = ink;
  for (let i = 0; i < 9; i++) c.fillRect(37 + (i % 3) * 8.5, 459 + Math.floor(i / 3) * 8.5, 5, 5);
  pen(() => (c.moveTo(140, 470), c.lineTo(116, 470), c.moveTo(125, 460), c.lineTo(116, 470), c.lineTo(125, 480)), ink, 4);
  pen(() => c.arc(208, 470, 11, 0, 7), ink, 4);
  c.fillStyle = '#30343a';
  c.strokeStyle = '#1d2024';
  c.lineWidth = 3;
  c.beginPath();
  c.roundRect(98, 540, 60, 150, 30);
  c.fill();
  c.stroke();
  pen(() => (c.moveTo(116, 570), c.lineTo(140, 570), c.moveTo(128, 558), c.lineTo(128, 582), c.moveTo(116, 658), c.lineTo(140, 658)), ink, 4);
}));
export function remoteControl(s = 1) {
  const g = new T.Group();
  g.add(plate(0.04, 0.168, 0.014, 0.006, once('rcase', () => std('#32363c', 0.5, 0.2))));
  add(g, plane(0.0392, 0.1655, once('rface', () => new T.MeshStandardMaterial({ map: remoteTex(), transparent: true, roughness: 0.5 }))), 0, 0, 0.00725);
  for (const [y, r] of [[0.0359, 0.0158], [0.0359, 0.0068]]) {
    const ring = new T.Mesh(new T.TorusGeometry(r, 0.0006, 8, 40), once('rring', () => std('#5a6069', 0.4, 0.4)));
    add(g, ring, 0, y, 0.0075);
  }
  g.scale.setScalar(s);
  return g;
}
// finned media player with an aerial, for walls made of several screens
function playerBox(s = 1) {
  const g = new T.Group();
  const m = once('pbox', () => std('#33363b', 0.5, 0.5));
  g.add(plate(0.2, 0.05, 0.17, 0.006, m));
  for (let i = 0; i < 17; i++) add(g, box(0.006, 0.012, 0.165, m), -0.092 + i * 0.0115, 0.03, 0);
  const f = 0.086;
  add(g, box(0.014, 0.014, 0.003, M.rubber), -0.074, -0.002, f);
  add(g, box(0.026, 0.01, 0.003, M.gold), -0.044, -0.002, f);
  for (const x of [-0.012, 0.014]) {
    add(g, box(0.01, 0.026, 0.003, M.silver), x, 0, f);
    add(g, box(0.006, 0.021, 0.004, once('usb', () => std('#1f62d0', 0.4))), x, 0, f);
  }
  add(g, box(0.03, 0.026, 0.003, M.silver), 0.052, 0, f);
  add(g, box(0.02, 0.016, 0.004, M.rubber), 0.052, -0.002, f);
  for (const x of [0.043, 0.061]) add(g, box(0.006, 0.004, 0.005, new T.MeshBasicMaterial({ color: '#7be04a' })), x, 0.01, f);
  add(g, cyl(0.004, 0.02, M.gold, 14), 0.108, 0, -0.04).rotation.z = Math.PI / 2;
  add(g, cyl(0.0085, 0.11, M.rubber, 18), 0.122, 0.05, -0.04);
  g.scale.setScalar(s);
  return g;
}
// rack-mount video processor for LED walls
function processorBox(s = 1) {
  const g = new T.Group();
  g.add(plate(0.44, 0.066, 0.26, 0.004, once('proc', () => std('#222429', 0.55, 0.35))));
  const f = 0.132;
  for (const x of [-1, 1]) {
    add(g, box(0.03, 0.066, 0.006, M.black), x * 0.232, 0, f - 0.004);
    for (const y of [-0.02, 0.02]) add(g, box(0.012, 0.006, 0.002, M.silver), x * 0.234, y, f);
    for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) add(g, box(0.006, 0.006, 0.002, M.rubber), x * (0.145 + i * 0.0095), -0.017 + j * 0.0115, f);
  }
  const lcd = new T.MeshBasicMaterial({ map: once('plcd', () => tex(256, 144, (c, w, h) => {
    const k = c.createLinearGradient(0, 0, w, h);
    k.addColorStop(0, '#0b3fd0');
    k.addColorStop(0.5, '#1f7bff');
    k.addColorStop(1, '#0a2fae');
    c.fillStyle = k;
    c.fillRect(0, 0, w, h);
  })) });
  add(g, box(0.094, 0.046, 0.003, M.rubber), -0.072, 0, f);
  add(g, plane(0.08, 0.034, lcd), -0.072, 0, f + 0.0018);
  for (let i = 0; i < 6; i++) add(g, box(0.018, 0.013, 0.005, M.steel), 0 + (i % 3) * 0.022, i < 3 ? 0.011 : -0.009, f);
  const knob = add(g, cyl(0.022, 0.016, M.steel, 32), 0.094, 0, f + 0.006);
  knob.rotation.x = Math.PI / 2;
  add(g, new T.Mesh(new T.TorusGeometry(0.0235, 0.0012, 8, 40), new T.MeshBasicMaterial({ color: '#2f86ff' })), 0.094, 0, f + 0.002);
  g.scale.setScalar(s);
  return g;
}
function psu(s = 1) {
  const g = new T.Group();
  g.add(box(0.11, 0.18, 0.03, M.steel));
  for (let i = 0; i < 7; i++) add(g, box(0.07, 0.006, 0.002, M.rubber), 0, 0.06 - i * 0.016, 0.0155);
  add(g, box(0.09, 0.016, 0.012, M.rubber), 0, -0.078, 0.02);
  for (let i = 0; i < 5; i++) add(g, box(0.01, 0.008, 0.004, M.gold), -0.034 + i * 0.017, -0.078, 0.027);
  g.scale.setScalar(s);
  return g;
}
function speaker(s = 1) {
  const g = new T.Group();
  g.add(box(0.045, 0.1, 0.022, M.black));
  for (const y of [-0.024, 0.024]) {
    const c = cyl(0.018, 0.004, M.dark);
    c.rotation.x = Math.PI / 2;
    add(g, c, 0, y, 0.012);
    const d = cyl(0.008, 0.006, M.steel);
    d.rotation.x = Math.PI / 2;
    add(g, d, 0, y, 0.013);
  }
  g.scale.setScalar(s);
  return g;
}

/* ---------- LCD sandwich ---------- */
// the picture with the glass in front of it: light from the panel plus a faint reflection of the room
export function screenMaterial(map, matt = false, shine = 1) {
  return std('#000000', matt ? 0.32 : 0.035, 0, { emissive: '#ffffff', emissiveMap: map, toneMapped: false }, [0, 0.8, 0, shine]);
}
// Adds front glass, touch film, LCD, diffuser, backlight to `head`; z = front surface
function sandwich(head, parts, { sw, sh, face, faceR = 0.02, faceAt = [0, 0], z, touch, map, faceMat, reach = 1, touchNote, ir, soft, shine }) {
  const [cx, cy] = [-faceAt[0], -faceAt[1]];
  head.userData.free = z - 0.0198; // room for the electronics starts here
  const glass = add(head, new T.Group(), faceAt[0], faceAt[1], z);
  glass.add(plate(face[0], face[1], 0.004, faceR, faceMat || M.print, [sw, sh, cx, cy], 0.0008));
  const pane = add(glass, plane(sw, sh, M.glass), cx, cy, 0.0018);
  pane.renderOrder = 3;
  pane.visible = false;
  glass.userData.pane = pane; // shown once the glass is lifted off; until then the screen carries the reflection
  parts.push({ key: 'glass', name: 'Toughened glass', note: touch ? 'The part people actually touch. It takes knocks, wiping and thousands of fingers a day.' : 'Protects the screen. It takes knocks and daily wiping.', obj: glass, dir: [0, 0, 0.62 * reach] });
  if (touch && ir) {
    // infrared frame: a rim of lamps and receivers, with beams crossing the picture
    const rim = add(head, new T.Group(), 0, 0, z - 0.004);
    const m = new T.MeshBasicMaterial({ map: beamTex(), transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide });
    const p = plane(sw, sh, m);
    p.renderOrder = 2;
    rim.add(p);
    const lamp = new T.MeshBasicMaterial({ color: '#ff5a45', toneMapped: false });
    const eye = new T.MeshBasicMaterial({ color: '#5b6275' });
    const b = 0.014;
    for (const s of [-1, 1]) {
      add(rim, box(sw + b * 2, b, 0.0036, M.black), 0, s * (sh / 2 + b / 2), 0);
      add(rim, box(b, sh, 0.0036, M.black), s * (sw / 2 + b / 2), 0, 0);
      const nx = Math.round(sw / 0.035);
      const ny = Math.round(sh / 0.035);
      for (let i = 0; i < nx; i++) add(rim, box(0.007, 0.005, 0.0042, s > 0 ? lamp : eye), ((i + 0.5) / nx - 0.5) * sw, s * (sh / 2 + 0.005), 0);
      for (let i = 0; i < ny; i++) add(rim, box(0.005, 0.007, 0.0042, s < 0 ? lamp : eye), s * (sw / 2 + 0.005), ((i + 0.5) / ny - 0.5) * sh, 0);
    }
    parts.push({ key: 'touch', name: 'IR touch frame', note: 'Infrared lamps and receivers around the edge. A finger blocks the invisible beams, and that gives its position. Works with gloves too.', obj: rim, dir: [0, 0, 0.44 * reach], fade: m });
  } else if (touch) {
    const film = add(head, new T.Group(), 0, 0, z - 0.004);
    const t = gridTex().clone();
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(Math.round(sw / 0.2) || 1, Math.round(sh / 0.2) || 1);
    const m = new T.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide });
    const p = plane(sw, sh, m);
    p.renderOrder = 2;
    film.add(p);
    add(film, box(0.06, 0.03, 0.0008, M.gold), 0, -sh / 2 - 0.016, 0).visible = false;
    parts.push({ key: 'touch', name: 'Touch layer', note: touchNote || 'A clear PCAP film with a fine grid of electrodes. A finger changes the charge where the lines cross.', obj: film, dir: [0, 0, 0.44 * reach], fade: m });
  }
  const lcd = add(head, new T.Group(), 0, 0, z - 0.008);
  const screen = add(lcd, plane(sw, sh, screenMaterial(map, soft, shine)), 0, 0, 0.0025);
  const lb = box(sw, sh, 0.003, M.black);
  lcd.add(lb);
  for (let i = -1; i <= 1; i++) add(lcd, box(sw * 0.16, 0.012, 0.002, M.copper), i * sw * 0.28, -sh / 2 + 0.006, -0.003);
  parts.push({ key: 'lcd', name: 'LCD panel', note: 'Makes the picture. Every pixel is a tiny shutter that lets red, green or blue light through.', obj: lcd, dir: [0, 0, 0.27 * reach] });
  const diff = add(head, new T.Group(), 0, 0, z - 0.0125);
  diff.add(box(sw * 0.985, sh * 0.985, 0.0025, std('#ffffff', 0.9, 0, { emissive: '#ffffff', emissiveIntensity: 0.28 })));
  parts.push({ key: 'diffuser', name: 'Diffuser sheets', note: 'Spread the light evenly, so there are no bright spots and no dull corners.', obj: diff, dir: [0, 0, 0.13 * reach] });
  const back = add(head, new T.Group(), 0, 0, z - 0.017);
  back.add(box(sw, sh, 0.004, M.steel));
  const bt = backlightTex().clone();
  bt.wrapS = bt.wrapT = T.RepeatWrapping;
  bt.repeat.set(Math.max(1, Math.round(sw / 0.24)), Math.max(1, Math.round(sh / 0.24)));
  add(back, plane(sw * 0.98, sh * 0.98, new T.MeshBasicMaterial({ map: bt })), 0, 0, 0.0025);
  parts.push({ key: 'backlight', name: 'LED backlight', note: 'Rows of white LEDs behind the panel. This is where the brightness comes from.', obj: back, dir: [0, 0, 0.02 * reach] });
  return { screen, glass };
}
// size of a part measured in its parent
function depthOf(o) {
  const b = new T.Box3();
  o.updateMatrixWorld(true);
  const inv = o.parent.matrixWorld.clone().invert();
  o.traverse((q) => {
    if (!q.isMesh) return;
    q.geometry.computeBoundingBox();
    b.union(q.geometry.boundingBox.clone().applyMatrix4(inv.clone().multiply(q.matrixWorld)));
  });
  return b;
}
function electronics(head, parts, { zb, at = [0, 0], s = 1, reach = 1, spread = 1, name = 'Android box' }) {
  const built = name !== 'Android box'; // the teaching board and the tabletop unit have the computer built in
  const b = add(head, built ? androidBoard(1.15 * s) : androidBox(1.25 * s), at[0] - 0.02 * spread, at[1] + 0.04 * s, 0);
  b.rotation.y = Math.PI;
  parts.push({ key: 'player', name, note: built ? 'The Android processor is part of the unit, so there is no separate box to fit. It runs your content and the apps.' : 'A small player that runs your content and the apps. HDMI goes to the screen, and Wi-Fi and Bluetooth are built in.', obj: b, dir: [0, 0, -0.22 * reach] });
  const p = add(head, new T.Group(), at[0], at[1], 0);
  p.add(add(new T.Group(), psu(0.95 * s), 0.0, -0.19 * s, 0));
  const w = 0.125 * spread;
  add(p, speaker(1.1 * s), -w, -0.19 * s, 0);
  add(p, speaker(1.1 * s), w, -0.19 * s, 0);
  p.rotation.y = Math.PI;
  // both sit between the backlight and the back cover, so nothing pokes through
  const zf = head.userData.free;
  for (const o of [b, p]) {
    const q = depthOf(o);
    const k = Math.min(1, (zf - zb) / (q.max.z - q.min.z));
    o.scale.z *= k;
    o.position.z = zf - q.max.z * k;
  }
  parts.push({ key: 'power', name: 'Power supply and speakers', note: 'One normal 210–240 V plug runs the screen, the player and the sound.', obj: p, dir: [0, 0, -0.32 * reach] });
}
// lockable back: a pressed-steel cover with cooling slots, key locks, sockets and a rating label
function rearDoor(head, parts, w, h, z, at, mat, reach = 1, { step = 0.022, locks = 0.3, ports = -0.36, label, fit = 0.05 } = {}) {
  const d = add(head, new T.Group(), at[0], at[1], z);
  d.add(plate(w, h, 0.003, 0.02, mat));
  const [cw, ch] = [w - fit * 2, h - fit * 2];
  add(d, plate(cw, ch, step, 0.016, mat, null, Math.min(0.006, step * 0.4)), 0, 0, -step / 2);
  const back = add(d, new T.Group(), 0, 0, -step);
  back.rotation.y = Math.PI;
  const k = Math.min(1, cw / 0.46);
  const cols = Math.max(2, Math.round(cw / 0.13));
  for (const y of [0.38, -0.22]) add(back, slots(cols, Math.max(4, Math.round(ch * 5)), (cw * 0.78) / cols - 0.012, 0.013, mat), 0, ch * y, 0);
  for (const y of locks ? [locks, -locks] : []) add(back, lock(), cw * 0.5 - 0.028, ch * y, 0.0024);
  if (cw > 0.2) {
    const p = add(back, sockets(), cw * 0.5 - 0.13 * k, ch * ports, 0.001);
    p.scale.setScalar(k);
    if (label) add(back, sticker(...label), -cw * 0.5 + 0.075 * k, ch * ports, 0.0006).scale.setScalar(k);
  }
  const e = 0.014;
  back.add(screws([-1, 1].flatMap((x) => [-0.48, -0.16, 0.16, 0.48].map((y) => [x * (cw / 2 - e), y * (ch - e * 2)])), 0.0006, 0.0036));
  parts.push({ key: 'door', name: 'Lockable back', note: 'Opens with a key for service. Vents let the heat out without a noisy fan.', obj: d, dir: [0, 0, -0.52 * reach] });
  return d;
}
// body metal, front glass, back cover
const finishes = {
  black: () => [M.anodised, M.print, M.black],
  white: () => [M.whiteMetal, M.printW, M.whiteMetal],
  silver: () => [M.brushed, M.print, M.black],
};

function chin(head, w, x, y, z, dark = true) {
  // printed logo on the body
  const key = dark ? 'chinW' : 'chinC';
  const t = once(key, () => {
    const t = tex(4, 4, () => {});
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = Math.round((512 * im.height) / im.width);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      t.image = c;
      t.dispose();
      t.needsUpdate = true;
    };
    im.src = dark ? 'img/logo-white.svg' : 'img/logo.svg';
    return t;
  });
  const p = add(head, plane(w, w * 0.606, new T.MeshBasicMaterial({ map: t, transparent: true, opacity: dark ? 0.86 : 0.95, depthWrite: false })), x, y, z);
  p.renderOrder = 2;
  return p;
}
// small parts on the front of a display: power light and remote sensor
function sensor(p, x, y, z, live = '#ff3b30') {
  add(p, mesh(solid(ring(0.0036, 18), 0.001, { b: 0.0003 }), M.glossy, false), x - 0.012, y, z);
  add(p, new T.Mesh(new T.CircleGeometry(0.0013, 14), new T.MeshBasicMaterial({ color: live })), x + 0.004, y, z + 0.0003);
}

/* ---------- products ---------- */
const B = {};

B.floor = ({ inch = 43, touch = true, finish = 'silver', map }) => {
  const [sw, sh] = screenSize(inch);
  const root = new T.Group();
  const parts = [];
  const [frame, front, back] = finishes[finish]();
  const w = sw + 0.05;
  const h = sh * 0.98 + 0.86;
  const D = 0.05;
  const lift = 0.02; // the body stands on a recessed foot, so a dark gap shows above the base
  const head = add(root, new T.Group(), 0, h / 2 + lift, 0);
  const sy = h / 2 - sh / 2 - 0.036;
  // extruded aluminium frame with round sides
  add(head, mesh(solid(rr(w + 0.02, h + 0.02, 0.036, 14), D, { b: 0.0086, back: 0.0086, steps: 7, holes: [rr(w + 0.001, h + 0.001, 0.0265, 12)] }), frame));
  const face = add(head, new T.Group(), 0, sy, 0);
  const s = sandwich(face, parts, { sw, sh, face: [w, h], faceR: 0.026, faceAt: [0, -sy], z: D / 2 - 0.0022, touch, ir: true, map, faceMat: front });
  chin(s.glass, Math.min(0.24, sw * 0.42), 0, -h / 2 + 0.42, 0.0022, finish !== 'white');
  sensor(s.glass, 0, sy - sh / 2 - 0.018, 0.0021);
  electronics(face, parts, { zb: -0.042, at: [0, -sh * 0.12], spread: sw / 0.55 + 0.1 });
  rearDoor(head, parts, w, h, -D / 2 + 0.002, [0, 0], back, 1, { ports: -0.4, label: ['Model BLFM', `${inch}″ floor standee`] });
  // steel base plate, bolted to the foot
  const bw = w + 0.17;
  add(root, flat([[-bw / 2, -0.18, 0.022], [bw / 2, -0.18, 0.022], [bw / 2, 0.18, 0.022], [-bw / 2, 0.18, 0.022]], 0.007, back, 0.0016), 0, 0.0065, 0);
  add(root, box(w * 0.86, lift - 0.008, 0.036, M.rubber), 0, 0.0145, -0.002);
  const bolts = add(root, screws([[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z]) => [x * (w / 2 - 0.05), z * 0.125]), 0, 0.0078, M.steel), 0, 0.0106, 0);
  bolts.rotation.x = -Math.PI / 2;
  const sole = add(root, box(bw - 0.05, 0.003, 0.31, M.rubber), 0, 0.0015, 0);
  return { root, parts, screen: s.screen, height: h + lift + 0.01, aspect: 'p', base: { sole, x: bw / 2 - 0.045, z: [-0.134, 0.134], under: 0.003, top: 0.01 } };
};

B.aframe = ({ inch = 43, finish = 'black', wheels, map }) => {
  const [sw, sh] = screenSize(inch);
  const root = new T.Group();
  const parts = [];
  const white = finish === 'white';
  const tube = white ? M.whiteMetal : finish === 'silver' ? M.brushed : M.black; // square steel tube
  const [, front, back] = finishes[finish]();
  const rim = 0.017; // the tube, seen from the front
  const D = 0.032;
  const R = white ? 0.034 : 0.012;
  const w = sw + 0.026 + rim * 2;
  const ph = 0.27; // closed panel under the picture
  const open = 0.235; // open frame below it
  const H = sh + 0.02 + ph + open + rim * 2; // along the slope
  const iw = w - rim * 2;
  const gh = sh + 0.02 + ph; // one sheet of glass covers the picture and the panel
  const tilt = 0.15;
  const lean = 0.3;
  const foot = wheels ? CASTOR + 0.005 : 0.006;
  const head = add(root, new T.Group(), 0, foot, 0.12);
  add(head, plate(w, H, D, R, tube, [iw, H - rim * 2], 0.0022), 0, H / 2, 0);
  const gTop = H - rim;
  const gc = gTop - gh / 2;
  const face = add(head, new T.Group(), 0, gTop - 0.012 - sh / 2, 0);
  const s = sandwich(face, parts, { sw, sh, face: [iw - 0.001, gh - 0.001], faceR: Math.max(0.0015, R - rim), faceAt: [0, gc - face.position.y], z: D / 2 - 0.0034, touch: false, map, faceMat: front });
  chin(s.glass, Math.min(0.17, sw * 0.32), 0, -gh / 2 + ph / 2, 0.0022, !white);
  sensor(s.glass, iw / 2 - 0.03, -gh / 2 + 0.016, 0.0021);
  electronics(face, parts, { zb: -0.027, at: [0, 0], s: 0.85, spread: 0.85 });
  rearDoor(head, parts, iw - 0.001, gh, -D / 2 + 0.004, [0, gc], back, 1, { step: 0.018, ports: -0.4, locks: 0.18, fit: 0.034, label: ['Model BLAF', `${inch}″ A-frame standee`] });
  // tray under the panel
  add(head, rbox(iw, 0.012, D * 0.86, tube, 0.0015), 0, gTop - gh - 0.006, 0);
  // rear leg: a square-tube frame with a crossbar, hinged behind the picture
  const Lp = H * 0.6;
  const zb = -D / 2 - 0.018;
  const zp = zb - 0.013;
  const pivotY = Lp * Math.cos(tilt) - zp * -Math.sin(tilt) + foot;
  const L = (pivotY - foot) / Math.cos(lean);
  const leg = add(head, new T.Group(), 0, Lp, zp);
  const lw = w - 0.07;
  const t2 = 0.0165;
  add(leg, plate(lw, L + 0.024, 0.017, white ? 0.026 : 0.006, tube, [lw - t2 * 2, L + 0.024 - t2 * 2], 0.0018), 0, -L / 2 + 0.012, 0);
  add(leg, rbox(lw - t2 * 2 + 0.002, t2, 0.0155, tube, 0.0014), 0, -L * 0.44, 0);
  const castors = [];
  for (const x of [-1, 1]) {
    // hinge: folded bracket on the cover, pin through the tube
    add(head, plate(0.044, 0.07, 0.003, 0.004, M.steel), x * (lw / 2 - 0.012), Lp + 0.004, zb + 0.0005);
    for (const e of [-1, 1]) add(head, plate(0.024, 0.032, 0.0024, 0.006, M.steel), x * (lw / 2 - t2 / 2) + e * 0.0104, Lp, zp + 0.002).rotation.y = Math.PI / 2;
    const pin = add(head, cyl(0.0048, 0.03, M.silver, 20), x * (lw / 2 - t2 / 2), Lp, zp);
    pin.rotation.z = Math.PI / 2;
    if (wheels) {
      castors.push([add(head, castor(true), x * (w / 2 - Math.max(R, 0.02) - 0.014), -0.005, 0), 0], [add(leg, castor(true), x * (lw / 2 - 0.055), -L - 0.005, 0), 1]);
      continue;
    }
    // rubber feet
    add(head, box(0.04, 0.007, D * 0.8, M.rubber), x * (w / 2 - Math.max(R, 0.02) - 0.022), -0.0026, 0);
    add(leg, rbox(0.04, 0.007, 0.02, M.rubber, 0.002), x * (lw / 2 - 0.05), -L - 0.0025, 0);
  }
  // folding stay on each side
  const stays = [-1, 1].map((x) => {
    const g = add(head, new T.Group(), x * (lw / 2 - t2 - 0.004), 0, 0);
    const b = add(g, box(0.0026, 1, 0.011, M.steel));
    const a = add(g, cyl(0.0052, 0.008, M.silver, 16));
    const c = add(g, cyl(0.0052, 0.008, M.silver, 16));
    a.rotation.z = c.rotation.z = Math.PI / 2;
    return { b, a, c };
  });
  const hold = 0.2; // how far below the hinge the stays are fixed
  castors.forEach(([c], i) => (c.turn.rotation.y = PUSH + turnOf[i]));
  const flat = Math.max(foot, L - Lp + foot); // folded, it stands on whichever foot is lower
  const model = { root, parts, screen: s.screen, height: H * Math.cos(tilt) + (wheels ? foot : 0), aspect: 'p', movers: [head, leg], castors: castors.map(([c]) => c) };
  // k: 0 standing, 1 folded flat to carry
  model.fold = (k) => {
    head.rotation.x = -tilt * (1 - k);
    head.position.y = foot + (flat - foot) * k;
    head.position.z = 0.12 * (1 - k);
    const th = (lean + tilt) * (1 - k);
    leg.rotation.x = th;
    // the wheels stay upright whatever the frame does
    for (const [c, onLeg] of castors) c.rotation.x = tilt * (1 - k) - (onLeg ? th : 0);
    const p0 = [Lp - hold * 0.72, zb - 0.002];
    const p1 = [Lp - Math.cos(th) * hold, zp - Math.sin(th) * hold];
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    for (const { b, a, c } of stays) {
      b.position.set(0, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
      b.scale.y = len;
      b.rotation.x = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
      a.position.set(0, ...p0);
      c.position.set(0, ...p1);
    }
  };
  model.fold(0);
  return model;
};

// touch type not fixed for these models, so the page does not name one
const ANY = 'Finds where a finger presses. We confirm the touch type for this model with your order.';
B.charging = ({ inch = 43, touch = false, finish = 'silver', map }) => {
  const [sw, sh] = screenSize(inch);
  const root = new T.Group();
  const parts = [];
  const [frame, front, back] = finishes[finish]();
  const w = Math.max(sw + 0.05, 0.5);
  const h = sh + 0.93;
  const D = 0.07;
  const foot = 0.075;
  const head = add(root, new T.Group(), 0, h / 2 + foot, 0);
  // upper part: slim screen housing with a bright rim, running down both sides
  add(head, mesh(solid(rr(w + 0.024, h, 0.036, 14), D, { b: 0.0095, back: 0.0095, steps: 7, holes: [rr(w + 0.001, h - 0.023, 0.026, 12)] }), frame), 0, 0, 0.075);
  const sy = h / 2 - sh / 2 - 0.045;
  const gh = sh + 0.066;
  const face = add(head, new T.Group(), 0, sy, 0);
  const s = sandwich(face, parts, { sw, sh, face: [w, gh], faceR: [0.0012, 0.026], z: 0.108, touch, touchNote: ANY, map, faceMat: front });
  sensor(s.glass, w / 2 - 0.05, -sh / 2 - 0.017, 0.0021);
  electronics(face, parts, { zb: 0.016, at: [0, 0], spread: 1 });
  // lower part: a deeper steel cabinet for the lockers
  const bh = h - gh - 0.024;
  const by = -h / 2 + bh / 2 + 0.006;
  const cab = 0.27;
  add(head, plate(w + 0.05, bh + 0.02, cab - 0.05, 0.012, M.dark, null, 0.004), 0, by - 0.004, -0.075);
  const lockers = [];
  const bay = add(head, new T.Group(), 0, by, 0.108);
  const cw = w / 3;
  const ch = (bh - 0.004) / 3;
  const bayW = 0.0024; // gap round every door
  bay.add(mesh(solid(rr(w, bh, 0.003, 3), 0.004, { b: 0.0008, holes: Array.from({ length: 9 }, (_, i) => rr(cw - 0.012, ch - 0.012, 0.003, 3, ((i % 3) - 1) * cw, (1 - Math.floor(i / 3)) * ch)) }), M.dark));
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      const cell = add(bay, new T.Group(), (c - 1) * cw, (1 - r) * ch, 0);
      add(cell, box(cw - 0.012, ch - 0.012, 0.002, M.dark), 0, 0, -0.085);
      for (const [x, y, ww, hh] of [[-cw / 2 + 0.005, 0, 0.002, ch - 0.012], [cw / 2 - 0.005, 0, 0.002, ch - 0.012], [0, ch / 2 - 0.005, cw - 0.012, 0.002], [0, -ch / 2 + 0.005, cw - 0.012, 0.002]]) add(cell, box(ww, hh, 0.084, M.steel), x, y, -0.043);
      const phone = add(cell, new T.Group(), 0, -0.012, -0.05);
      phone.add(plate(0.062, 0.128, 0.008, 0.01, M.anodised));
      add(phone, plane(0.056, 0.121, new T.MeshBasicMaterial({ color: '#16713f' })), 0, 0, 0.0042);
      const bolt = new T.Shape([[0.006, 0.028], [-0.013, -0.004], [-0.001, -0.004], [-0.006, -0.028], [0.013, 0.005], [0.001, 0.005]].map((p) => new T.Vector2(...p)));
      add(phone, new T.Mesh(new T.ShapeGeometry(bolt), new T.MeshBasicMaterial({ color: '#ffffff' })), 0, 0, 0.0048);
      phone.rotation.x = -0.12;
      add(cell, rbox(0.012, 0.016, 0.007, M.rubber, 0.002), 0, -0.08, -0.044);
      const hinge = add(cell, new T.Group(), -cw / 2 + 0.003, 0, 0.004);
      const door = add(hinge, plate(cw - bayW * 2, ch - bayW * 2, 0.009, 0.004, M.black, null, 0.0014), cw / 2 - 0.003, 0, 0);
      // number pad: light grey body, soft keys, green and red
      const pad = add(door, plate(0.048, 0.078, 0.008, 0.008, M.white, null, 0.002), cw * 0.16, 0.012, 0.0072);
      const key = solid(rr(0.0098, 0.0092, 0.0022, 3), 0.003, { b: 0.0009, steps: 2 });
      const keys = Array.from({ length: 12 }, (_, k) => [key, ((k % 3) - 1) * 0.0132, 0.014 - Math.floor(k / 3) * 0.0128, 0.0046]);
      pad.add(join(keys.filter((_, k) => k !== 9 && k !== 11), M.blue), join([keys[9]], M.red), join([keys[11]], M.green));
      add(pad, plate(0.036, 0.011, 0.002, 0.0015, M.glossy), 0, 0.0285, 0.0036);
      add(door, lock(0.0062), -cw * 0.22, -ch * 0.28, 0.0062);
      const lamp = new T.MeshBasicMaterial({ color: '#39e07a' });
      add(door, plane(0.012, 0.0028, lamp), cw * 0.16, -0.04, 0.0047);
      hinge.userData = { door: true, open: 0, to: 0 };
      door.traverse((o) => (o.userData.locker = hinge));
      phone.traverse((o) => (o.userData.locker = hinge));
      lockers.push(hinge);
    }
  parts.push({ key: 'lockers', name: 'Charging lockers', note: 'Each phone charges behind its own locked door. Tap a door on the model to open it.', obj: bay, dir: [0, 0, 0.3] });
  rearDoor(head, parts, w, gh, 0.042, [0, sy], back, 1, { step: 0.03, ports: -0.36 });
  // weighted plinth, wider at the floor
  const bw = w + 0.05;
  const pl = solid(outline([[-0.2, 0, 0.004], [0.25, 0, 0.004], [0.13, foot, 0.012], [-0.2, foot, 0.006]], 5), bw, { b: 0.003 });
  pl.rotateY(-Math.PI / 2);
  add(root, mesh(pl, M.dark), 0, 0.004, 0.004);
  const sole = add(root, box(bw - 0.04, 0.005, 0.4, M.rubber), 0, 0.0025, 0.02);
  return { root, parts, screen: s.screen, height: h + foot, aspect: 'p', lockers, base: { sole, x: bw / 2 - 0.045, z: [-0.15, 0.2], under: 0.004 } };
};

// a plastered wall with a skirting board, fading out on every side. Seen from the front only, so the back of a display stays in view
const wallFade = () => once('wallFade', () => {
  const t = tex(256, 256, (c, w, h) => {
    const im = c.createImageData(w, h);
    const f = (x) => ((x = Math.min(1, Math.max(0, x))), x * x * (3 - 2 * x));
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const v = 255 * f(Math.min(i, w - 1 - i) / (w * 0.3)) * f((j / h) / 0.24);
        im.data.set([v, v, v, 255], (j * w + i) * 4);
      }
    c.putImageData(im, 0, 0);
  });
  t.colorSpace = T.NoColorSpace;
  return t;
});
const wallPanel = (w, h) => {
  const g = new T.Group();
  const paintwork = once('plaster', () => std('#d9d7d2', 0.93, 0, { alphaMap: wallFade(), transparent: true, depthWrite: false }, [0.35, 0.3, 0]));
  const wall = plane(w, h, paintwork);
  const board = plane(w, 0.09, once('skirting', () => {
    const m = std('#efeeeb', 0.45, 0, { transparent: true, depthWrite: false });
    m.alphaMap = wallFade().clone();
    m.alphaMap.repeat.set(1, 0.05);
    m.alphaMap.offset.set(0, 0.2);
    return m;
  }));
  const line = plane(w, 0.004, once('skirtline', () => {
    const m = std('#8d8b86', 0.8, 0, { transparent: true, depthWrite: false });
    m.alphaMap = board.material.alphaMap;
    return m;
  }));
  wall.receiveShadow = board.receiveShadow = true;
  [wall, board, line].forEach((o, i) => (o.renderOrder = -5 + i));
  g.add(wall);
  add(g, board, 0, -h / 2 + 0.045, 0.004);
  add(g, line, 0, -h / 2 + 0.092, 0.0045);
  return g;
};
B.wall = ({ inch = 43, touch = true, finish = 'black', map }) => {
  const [sw, sh] = screenSize(inch);
  const root = new T.Group();
  const parts = [];
  const [frame, front, back] = finishes[finish]();
  const chinH = inch > 24 ? 0.075 : 0.012;
  const w = sw + 0.03;
  const h = sh + 0.03 + chinH;
  const D = 0.036;
  const y = 1.42;
  add(root, wallPanel(4.2, 2.9), 0, 1.45, -0.066);
  const head = add(root, new T.Group(), 0, y, 0);
  add(head, mesh(solid(rr(w + 0.016, h + 0.016, 0.02, 10), D, { b: 0.0066, back: 0.0066, steps: 6, holes: [rr(w + 0.001, h + 0.001, 0.0125, 8)] }), frame));
  const sy = h / 2 - sh / 2 - 0.015;
  const face = add(head, new T.Group(), 0, sy, 0);
  const s = sandwich(face, parts, { sw, sh, face: [w, h], faceR: 0.012, faceAt: [0, -sy], z: D / 2 - 0.0022, touch, touchNote: ANY, map, faceMat: front });
  if (chinH > 0.05) chin(s.glass, Math.min(0.1, sw * 0.2), 0, -h / 2 + 0.043, 0.0022, finish !== 'white');
  sensor(s.glass, w / 2 - 0.035, -h / 2 + 0.012, 0.0021);
  const k = Math.min(1, sw / 0.42);
  electronics(face, parts, { zb: -0.028, at: [0, 0], s: 0.9 * k, spread: k });
  add(head, plate(w, h, 0.003, 0.012, back), 0, 0, -D / 2 + 0.002);
  const br = add(head, new T.Group(), 0, 0, -0.042);
  const bw = Math.min(0.4, sw * 0.8);
  for (const s of [0.09, -0.09]) {
    add(br, plate(bw, 0.05, 0.003, 0.004, M.steel), 0, s * k, -0.018);
    add(br, rbox(bw, 0.004, 0.014, M.steel, 0.001), 0, s * k + 0.023, -0.011);
    br.add(add(new T.Group(), screws([-0.4, -0.2, 0.2, 0.4].map((x) => [x * bw, 0]), 0, 0.006, M.silver), 0, s * k, -0.0156));
  }
  for (const x of [-0.13, 0.13]) add(br, plate(0.03, 0.34 * k, 0.014, 0.003, M.dark), x * k, 0, 0.008);
  parts.push({ key: 'bracket', name: 'Wall bracket', note: 'Two rails on the wall, two hooks on the screen. It sits almost flat.', obj: br, dir: [0, 0, 0] });
  return { root, parts, screen: s.screen, height: 2.5, aspect: 'p', forward: { obj: head, by: 0.62 }, focusY: y };
};

B.dmodel = ({ inch = 43, touch = true, finish = 'white', map }) => {
  const [sw, sh] = screenSize(inch, false);
  const root = new T.Group();
  const parts = [];
  const [frame, , back] = finishes[finish]();
  const body = finish === 'white' ? M.whiteMetal : M.black;
  const w = sw + 0.056;
  const h = sh + 0.056;
  const nw = Math.min(0.42, w * 0.42);
  // folded sheet-metal neck, drawn from the side as [z, y, bend radius]
  const bends = [[-0.165, 0, 0.004], [0.03, 0, 0.004], [0.172, 0.455, 0.075], [0.035, 0.972, 0.004], [-0.175, 0.972, 0.004], [-0.004, 0.455, 0.05]];
  const side = outline(bends, 9);
  const neck = solid(side, nw, { b: 0.0035, steps: 4 });
  neck.rotateY(-Math.PI / 2);
  add(root, mesh(neck, body), 0, 0.012, 0);
  // a removable cover on each side, with a fine shadow line round it
  for (const x of [-1, 1]) {
    const g = add(root, new T.Group(), x * (nw / 2), 0.012, 0);
    const line = sheet(outline(shrink(bends, 0.022), 9), M.hollow);
    const cover = mesh(solid(outline(shrink(bends, 0.0238), 9), 0.0022, { b: 0.0009, steps: 2 }), body);
    const pan = add(g, new T.Group());
    pan.rotation.y = x > 0 ? Math.PI / 2 : -Math.PI / 2;
    // the outline runs along +z; mirror it for the side that is seen from the other way
    for (const o of [line, cover]) {
      if (x > 0) {
        o.geometry.scale(-1, 1, 1);
        const i = o.geometry.index.array;
        for (let q = 0; q < i.length; q += 3) [i[q], i[q + 1]] = [i[q + 1], i[q]];
      }
      pan.add(o);
    }
    line.position.z = 0.0004;
    cover.position.z = 0.0008;
    const at = [[-0.105, 0.045], [0.005, 0.045], [0.098, 0.455], [0.0, 0.915], [-0.112, 0.915]];
    pan.add(screws(at.map(([z, y]) => [x > 0 ? -z : z, y]), 0.0022, 0.0042));
  }
  // base with a curved cut-out for the toes
  const b = nw / 2 + 0.115;
  const base = [[-b, -0.25, 0.035], [b, -0.25, 0.035], [b, 0.3, 0.03], [b * 0.6, 0.3, 0.05], [b * 0.3, 0.215, 0.13], [-b * 0.3, 0.215, 0.13], [-b * 0.6, 0.3, 0.05], [-b, 0.3, 0.03]];
  add(root, flat(base, 0.012, body, 0.003), 0, 0.01, 0);
  const sole = add(root, box(b * 1.7, 0.004, 0.42, M.rubber), 0, 0.002, -0.02);
  const bolts = add(root, screws([[-1, 0.17], [1, 0.17], [-1, -0.2], [1, -0.2]].map(([x, z]) => [x * (nw / 2 + 0.06), -z]), 0, 0.0075, M.steel), 0, 0.0166, 0);
  bolts.rotation.x = -Math.PI / 2;
  const head = add(root, new T.Group(), 0, 1.02, -0.02);
  head.rotation.x = -0.92;
  const D = 0.034;
  add(head, mesh(solid(rr(w + 0.014, h + 0.014, 0.02, 10), D, { b: 0.0055, back: 0.0055, steps: 6, holes: [rr(w + 0.001, h + 0.001, 0.0135, 8)] }), frame), 0, 0, 0.026);
  const face = add(head, new T.Group(), 0, 0, 0.02);
  const s = sandwich(face, parts, { sw, sh, face: [w, h], faceR: 0.013, z: 0.0208, touch, map, faceMat: M.printTilt, shine: 0.16, reach: 0.9 });
  sensor(s.glass, 0, -h / 2 + 0.013, 0.0021);
  add(head, plate(w, h, 0.003, 0.013, body), 0, 0, 0.011);
  add(head, plate(w * 0.74, h * 0.66, 0.03, 0.02, body, null, 0.009), 0, 0, -0.004);
  const k = Math.min(1, sh / 0.5);
  electronics(face, parts, { zb: -0.03, at: [0, 0.03], s: 0.85 * k, spread: 1.6 * k, reach: -0.0 });
  // the neck fills the space behind this head, so the electronics move out sideways
  parts.find((p) => p.key === 'player').dir = [-sw * 0.78, 0, 0.1];
  parts.find((p) => p.key === 'power').dir = [sw * 0.8, 0, 0.1];
  return { root, parts, screen: s.screen, height: 1.35, aspect: 'l', base: { sole, x: b - 0.046, z: [-0.202, 0.25], under: 0.004, top: 0.016 } };
};

// hand-held card machine in a cradle
const payTex = () => once('pay', () => tex(256, 200, (c, w, h) => {
  c.fillStyle = '#f3f6f8';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#12355f';
  c.fillRect(0, 0, w, 40);
  c.fillStyle = '#ffffff';
  c.font = '600 22px "Inter Variable",Inter,Arial,sans-serif';
  c.fillText('Ready to pay', 16, 28);
  c.fillStyle = '#17181b';
  c.font = '700 30px "Inter Variable",Inter,Arial,sans-serif';
  c.fillText('Tap, insert', 16, 98);
  c.fillText('or swipe card', 16, 136);
  c.strokeStyle = '#12355f';
  c.lineWidth = 5;
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.arc(196, 160, 10 + i * 10, -0.8, 0.8);
    c.stroke();
  }
}));
function cardMachine() {
  const g = new T.Group();
  add(g, plate(0.052, 0.07, 0.03, 0.006, M.dark, null, 0.003), 0, -0.03, -0.028);
  add(g, plate(0.079, 0.166, 0.026, 0.014, M.black, null, 0.0055));
  add(g, plate(0.066, 0.056, 0.0016, 0.004, M.glossy), 0, 0.042, 0.0132);
  add(g, plane(0.054, 0.042, new T.MeshBasicMaterial({ map: payTex() })), 0, 0.0425, 0.0142);
  const key = solid(rr(0.0148, 0.0088, 0.003, 3), 0.004, { b: 0.0011, steps: 2 });
  const at = (k) => [key, ((k % 3) - 1) * 0.019, 0.002 - Math.floor(k / 3) * 0.0128, 0.0138];
  g.add(join(Array.from({ length: 12 }, (_, k) => at(k)), M.grey), join([at(12)], M.red), join([at(13)], M.yellow), join([at(14)], M.green));
  add(g, box(0.056, 0.0024, 0.012, M.hollow), 0, -0.0828, 0.002);
  return g;
}
B.order = ({ inch = 32, finish = 'white', mount = 'floor', map }) => {
  const [sw, sh] = screenSize(inch);
  const root = new T.Group();
  const parts = [];
  const body = finish === 'white' ? M.whiteMetal : M.black;
  const w = sw + 0.082;
  const h = sh + 0.33;
  const D = 0.078;
  const y0 = mount === 'floor' ? 0.72 : 0.78;
  const head = add(root, new T.Group(), 0, y0 + h / 2, 0.02);
  const sy = h / 2 - sh / 2 - 0.066;
  const [gw, gh] = [sw + 0.034, sh + 0.034]; // black glass around the picture
  // steel body with a window for the screen; the front stays on when the back is opened
  add(head, mesh(solid(rr(w, h, 0.034, 12), D, { b: 0.0075, back: 0.004, steps: 6, holes: [rr(gw + 0.0016, gh + 0.0016, 0.0148, 8, 0, sy)] }), body));
  const face = add(head, new T.Group(), 0, sy, 0);
  const s = sandwich(face, parts, { sw, sh, face: [gw, gh], faceR: 0.014, z: D / 2 - 0.0024, touch: true, map, faceMat: M.print });
  // camera bar above the screen
  const cam = add(head, new T.Group(), 0, h / 2 - 0.026, D / 2 + 0.0006);
  cam.add(plate(0.074, 0.018, 0.003, 0.0085, M.glossy, null, 0.0012));
  for (const [x, r] of [[-0.02, 0.0044], [0.0, 0.0056], [0.021, 0.003]]) {
    add(cam, mesh(solid(ring(r, 24), 0.0012, { b: 0.0004, holes: [ring(r * 0.74, 24)] }), M.steel), x, 0, 0.0018);
    add(cam, new T.Mesh(new T.CircleGeometry(r * 0.72, 22), once('lens', () => std('#0b1220', 0.03, 0.2))), x, 0, 0.002);
  }
  electronics(face, parts, { zb: -0.048, at: [0, 0], s: 0.85, spread: 0.85 });
  const dy = -h / 2 + 0.128;
  const pay = add(head, new T.Group(), 0, dy, D / 2);
  const q = Math.min(1, w / 0.44);
  // code reader: dark window, lens and white lights
  const scan = add(pay, new T.Group(), -w * 0.285, 0.006, 0);
  scan.scale.setScalar(q);
  scan.add(plate(0.076, 0.07, 0.008, 0.009, M.black, null, 0.0024));
  add(scan, plate(0.06, 0.054, 0.002, 0.004, M.glossy), 0, 0, 0.0042);
  add(scan, new T.Mesh(new T.RingGeometry(0.0055, 0.0085, 28), M.steel), 0, 0.004, 0.0054);
  add(scan, plane(0.03, 0.0016, new T.MeshBasicMaterial({ color: '#ff2f22' })), 0, -0.013, 0.0054);
  for (const x of [-0.018, 0.018]) add(scan, new T.Mesh(new T.CircleGeometry(0.0034, 16), new T.MeshBasicMaterial({ color: '#f4f7ff' })), x, 0.004, 0.0054);
  const term = add(pay, cardMachine(), 0, 0.004, 0.036);
  term.rotation.x = -0.24;
  term.scale.setScalar(q * 0.96);
  // bill printer: dark bezel, flap, paper slot
  const px = w * 0.285;
  const print = add(pay, new T.Group(), px, 0.006, 0);
  print.scale.setScalar(q);
  print.add(plate(0.1, 0.084, 0.008, 0.008, M.black, null, 0.0024));
  add(print, plate(0.086, 0.05, 0.004, 0.004, M.dark, null, 0.0014), 0, 0.0105, 0.0046);
  add(print, box(0.084, 0.0042, 0.003, M.hollow), 0, -0.0195, 0.0036);
  add(print, box(0.084, 0.0016, 0.006, M.steel), 0, -0.0226, 0.0046);
  add(print, new T.Mesh(new T.CircleGeometry(0.0018, 14), new T.MeshBasicMaterial({ color: '#39e07a' })), 0.036, -0.0325, 0.0043);
  parts.push({ key: 'pay', name: 'Printer, scanner, card machine', note: 'Prints the bill, reads a QR code and takes card or UPI. No counter needed.', obj: pay, dir: [0, 0, 0.34] });
  // receipt
  const rc = document.createElement('canvas');
  rc.width = 256;
  rc.height = 420;
  const rt = new T.CanvasTexture(rc);
  rt.colorSpace = T.SRGBColorSpace;
  const rg = new T.PlaneGeometry(0.08, 0.131);
  rg.translate(0, -0.0655, 0);
  const paper = add(pay, new T.Mesh(rg, std('#ffffff', 0.9, 0, { map: rt, side: T.DoubleSide })), px, -0.0135 * q, 0.0085);
  paper.rotation.x = -0.12;
  paper.scale.set(q, 0.001, 1);
  paper.visible = false;
  rearDoor(head, parts, w - 0.012, h - 0.012, -D / 2 + 0.002, [0, 0], body, 1, { step: 0.014, ports: -0.4, locks: 0.12, fit: 0.03 });
  let base;
  if (mount === 'floor') {
    // two square posts with a crossbar, on one heavy base with a curved front
    for (const x of [-1, 1]) add(root, rbox(0.05, y0 + 0.26, 0.03, body, 0.0035), x * w * 0.24, (y0 + 0.26) / 2 + 0.02, -0.052);
    add(root, rbox(w * 0.48 - 0.046, 0.046, 0.022, body, 0.003), 0, y0 * 0.66, -0.052);
    const b = w / 2 + 0.012;
    add(root, flat([[-b, -0.2, 0.05], [b, -0.2, 0.05], [b, 0.2, 0.045], [b * 0.62, 0.2, 0.06], [b * 0.3, 0.115, 0.14], [-b * 0.3, 0.115, 0.14], [-b * 0.62, 0.2, 0.06], [-b, 0.2, 0.045]], 0.034, body, 0.009), 0, 0.021, 0);
    const sole = add(root, box(b * 1.7, 0.005, 0.24, M.rubber), 0, 0.0025, -0.05);
    base = { sole, x: b - 0.044, z: [-0.15, 0.142], under: 0.004, top: 0.038 };
    for (const x of [-1, 1]) {
      add(root, plate(0.074, 0.054, 0.004, 0.006, M.steel), x * w * 0.24, 0.0395, -0.052).rotation.x = Math.PI / 2;
      const c = add(root, screws([[-0.029, 0], [0.029, 0]], 0, 0.0052, M.silver), x * w * 0.24, 0.0424, -0.052);
      c.rotation.x = -Math.PI / 2;
    }
  } else add(root, wallPanel(4.2, 2.9), 0, 1.45, -0.066);
  return { root, parts, screen: s.screen, height: y0 + h, aspect: 'p', receipt: { mesh: paper, canvas: rc, tex: rt }, forward: mount === 'wall' ? { obj: head, by: 0.6 } : null, base };
};

// turned on a lathe: [radius, height]
const lathe = (pts, m, seg = 48) => mesh(new T.LatheGeometry(pts.map((p) => new T.Vector2(...p)), seg), m);
const coffeeTex = () => once('coffee', () => tex(128, 128, (c, w) => {
  const g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, '#8a5630');
  g.addColorStop(0.62, '#7a4825');
  g.addColorStop(0.88, '#b98050');
  g.addColorStop(1, '#4d2a14');
  c.fillStyle = g;
  c.fillRect(0, 0, w, w);
}));
B.table = ({ inch = 15.6, touch = true, finish = 'black', map }) => {
  const [sw, sh] = screenSize(inch);
  const root = new T.Group();
  const parts = [];
  const [frame, front, back] = finishes[finish]();
  const w = sw + 0.03;
  const h = sh + 0.03;
  // café table in oiled oak
  const top = solid(ring(0.42, 96), 0.028, { b: 0.005, steps: 4 });
  top.rotateX(-Math.PI / 2);
  add(root, mesh(top, M.wood), 0, 0.736, 0);
  add(root, cyl(0.12, 0.006, M.black, 40), 0, 0.7185, 0);
  add(root, cyl(0.03, 0.71, M.black, 40), 0, 0.365, 0);
  add(root, lathe([[0, 0.028], [0.034, 0.028], [0.05, 0.022], [0.22, 0.01], [0.232, 0.006], [0.234, 0]], M.black, 64));
  const cup = add(root, new T.Group(), 0.21, 0.75, 0.13);
  cup.add(lathe([[0.02, 0.006], [0.0225, 0.0045], [0.024, 0.008], [0.0315, 0.024], [0.0378, 0.048], [0.0392, 0.0605], [0.0386, 0.0618], [0.0376, 0.0605], [0.036, 0.046], [0.03, 0.022], [0.02, 0.01], [0, 0.009]], M.ceramic));
  add(cup, new T.Mesh(new T.CircleGeometry(0.0368, 40), once('coffee-top', () => std('#ffffff', 0.16, 0, { map: coffeeTex() }))), 0, 0.0535, 0).rotation.x = -Math.PI / 2;
  const ear = add(cup, mesh(new T.TorusGeometry(0.0145, 0.0033, 12, 28, 4.1), M.ceramic), 0.0425, 0.034, 0);
  ear.rotation.z = -2.05;
  cup.rotation.y = -0.7;
  cup.add(lathe([[0, 0.002], [0.026, 0.002], [0.03, 0.0032], [0.052, 0.0075], [0.0632, 0.0118], [0.064, 0.0108], [0.053, 0.0055], [0.032, 0.0005], [0, 0]], M.ceramic));
  const head = add(root, new T.Group(), 0, 0.751 + h / 2, 0);
  head.rotation.x = -0.1;
  const D = 0.02;
  add(head, mesh(solid(rr(w + 0.004, h + 0.004, 0.0075, 6), D, { b: 0.0009, back: 0.0009, holes: [rr(w + 0.0006, h + 0.0006, 0.0055, 5)] }), frame));
  const face = add(head, new T.Group(), 0, 0, 0);
  const s = sandwich(face, parts, { sw, sh, face: [w, h], faceR: 0.0052, z: D / 2 - 0.0022, touch, touchNote: ANY, map, faceMat: front, reach: 0.42 });
  sensor(s.glass, 0, -h / 2 + 0.0072, 0.0021);
  electronics(face, parts, { zb: -0.0185, at: [0, 0.02], s: 0.5, spread: 0.5, reach: 0.5, name: 'Built-in Android board' });
  rearDoor(head, parts, w, h, -D / 2 + 0.001, [0, 0], back, 0.38, { step: 0.011, ports: 0.02, locks: 0, fit: 0.012 });
  // folding foot on two pins
  const stand = add(head, new T.Group(), 0, -h * 0.5 + 0.118, -D / 2 - 0.012);
  add(stand, plate(0.05, 0.112, 0.005, 0.008, back, [0.026, 0.07, 0, -0.006]), 0, -0.052, 0);
  stand.rotation.x = 0.62;
  add(head, plate(0.062, 0.026, 0.008, 0.004, M.dark), 0, -h * 0.5 + 0.12, -D / 2 - 0.013);
  return { root, parts, screen: s.screen, height: 0.75 + h, aspect: 'p', focusY: 0.75 + h / 2, close: 0.72 };
};

B.board = ({ inch = 75, map }) => {
  const [sw, sh] = screenSize(inch, false);
  const root = new T.Group();
  const parts = [];
  const w = sw + 0.045;
  const h = sh + 0.075;
  const y = 1.42;
  const head = add(root, new T.Group(), 0, y, 0);
  add(head, plate(w, h, 0.07, 0.014, M.dark, [w - 0.02, h - 0.02]), 0, 0, 0);
  const face = add(head, new T.Group(), 0, 0.012, 0);
  const s = sandwich(face, parts, { sw, sh, face: [w - 0.004, h - 0.004], faceR: 0.012, faceAt: [0, -0.012], z: 0.036, touch: true, map, soft: true, touchNote: 'Tracks pens and several fingers at once, so two students can write side by side.' });
  parts[0].note = '3.2 mm toughened glass, made for a full school day of pens, palms and dusters.';
  add(s.glass, rbox(w * 0.985, 0.018, 0.034, M.steel, 0.004), 0, -h / 2 + 0.008, 0.012);
  for (let i = 0; i < 5; i++) add(s.glass, box(0.014, 0.006, 0.004, M.black), -w * 0.42 + i * 0.024, -h / 2 + 0.008, 0.028);
  const cam = add(head, new T.Group(), 0, h / 2 + 0.016, 0.012);
  cam.add(plate(0.19, 0.036, 0.034, 0.014, M.black));
  const l = cyl(0.009, 0.006, M.glossy);
  l.rotation.x = Math.PI / 2;
  add(cam, l, 0, 0, 0.018);
  add(cam, box(0.004, 0.004, 0.002, new T.MeshBasicMaterial({ color: '#39ff7a' })), 0.03, 0, 0.018);
  parts.push({ key: 'camera', name: '48 MP camera', note: 'Auto-focus 4K camera for video lessons and meetings.', obj: cam, dir: [0, 0.22, 0.3] });
  electronics(face, parts, { zb: -0.05, at: [0, 0.1], s: 1.5, spread: 2.4, name: 'RK3576 mainboard' });
  parts.find((p) => p.key === 'player').note = 'Octa-core RK3576 with 8 or 16 GB RAM, running Android with the Google Play Store.';
  rearDoor(head, parts, w - 0.03, h - 0.03, -0.031, [0, 0], M.dark, 1, { label: ['Model BLDB', `${inch}″ interactive board`] });
  // trolley: two upright tubes, a shelf and four braked wheels
  const st = add(root, new T.Group(), 0, 0, -0.1);
  for (const x of [-1, 1]) {
    add(st, rbox(0.06, y + 0.14, 0.04, M.steel, 0.006), x * 0.34, (y + 0.14) / 2 + 0.1, 0);
    add(st, rbox(0.06, 0.045, 0.7, M.steel, 0.007), x * 0.42, 0.112, 0.06);
    for (const z of [-0.26, 0.38]) {
      const c = add(st, castor(), x * 0.42, 0.0895, z);
      c.scale.setScalar(0.0895 / CASTOR);
      c.turn.rotation.y = PUSH + turnOf[(x + 1) + (z > 0)];
    }
  }
  add(st, rbox(0.8, 0.045, 0.05, M.steel, 0.006), 0, 0.112, 0);
  add(st, rbox(0.76, 0.022, 0.24, M.black, 0.005), 0, 0.66, 0.1);
  return { root, parts, screen: s.screen, height: y + h / 2, aspect: 'l', focusY: y };
};

function subPlane(w, h, u0, v0, u1, v1, m) {
  const g = new T.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return new T.Mesh(g, m);
}

B.lfd = ({ inch = 43, grid = 2, map }) => {
  const [tw, th] = screenSize(inch, false);
  const n = grid;
  const root = new T.Group();
  const parts = [];
  const extra = [];
  const W = tw * n;
  const H = th * n;
  const base = 0.62;
  const m = screenMaterial(map, true);
  const head = add(root, new T.Group(), 0, base + H / 2, 0);
  const ci = Math.floor(n / 2);
  const cj = Math.floor((n - 1) / 2);
  const screens = [];
  const rim = 0.0035; // the thin black line between two screens
  let feat;
  // one complete TV: its own frame, back cover and sockets
  const shell = (g) => {
    g.add(plate(tw - 0.001, th - 0.001, 0.036, 0.004, M.black, [tw - 0.012, th - 0.012]));
    const back = add(g, new T.Group(), 0, 0, -0.022);
    back.add(plate(tw * 0.985, th * 0.985, 0.01, 0.008, M.dark));
    add(back, plate(tw * 0.62, th * 0.5, 0.018, 0.012, M.dark), 0, -th * 0.12, -0.012);
    for (let i = 0; i < 9; i++) add(back, box(tw * 0.3, 0.004, 0.002, M.rubber), 0, th * 0.4 - i * 0.012, -0.0055);
    return back;
  };
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const a = i - (n - 1) / 2;
      const b = j - (n - 1) / 2;
      const g = add(head, new T.Group(), a * tw, b * th, 0);
      const p = subPlane(tw - rim * 2, th - rim * 2, i / n, j / n, (i + 1) / n, (j + 1) / n, m);
      p.userData.sub = [i / n, j / n, 1 / n];
      // opening the wall first pulls the screens apart, so each one is seen on its own
      extra.push({ obj: g, rest: g.position.clone(), dirV: new T.Vector3(a * 0.3, b * 0.24, 0) });
      if (i === ci && j === cj) {
        const back = shell(g);
        const lcd = add(g, new T.Group(), 0, 0, 0.0185);
        lcd.add(p);
        add(lcd, box(tw - 0.006, th - 0.006, 0.004, M.black), 0, 0, -0.003);
        const diff = add(g, box(tw * 0.975, th * 0.975, 0.003, std('#ffffff', 0.9, 0, { emissive: '#fff', emissiveIntensity: 0.28 })), 0, 0, 0.01);
        const light = add(g, new T.Group(), 0, 0, 0.004);
        light.add(box(tw * 0.975, th * 0.975, 0.004, M.steel));
        const bt = backlightTex().clone();
        bt.wrapS = bt.wrapT = T.RepeatWrapping;
        bt.repeat.set(5, 3);
        add(light, plane(tw * 0.96, th * 0.96, new T.MeshBasicMaterial({ map: bt })), 0, 0, 0.0025);
        const brd = add(g, new T.Group(), 0, 0, -0.006);
        add(brd, androidBoard(1.2), -0.17, 0, 0).rotation.y = Math.PI;
        add(brd, psu(1.0), 0.17, 0, 0).rotation.y = Math.PI;
        const arm = add(g, new T.Group(), 0, 0, -0.05);
        for (const y of [0.1, -0.1]) add(arm, box(tw * 0.7, 0.03, 0.014, M.steel), 0, y, 0);
        for (const x of [-0.16, 0.16]) {
          add(arm, box(0.03, 0.3, 0.012, M.silver), x, 0, 0.012);
          const l1 = add(arm, box(0.02, 0.012, 0.12, M.steel), x, 0.06, -0.05);
          const l2 = add(arm, box(0.02, 0.012, 0.12, M.steel), x, -0.06, -0.05);
          l1.rotation.x = 0.5;
          l2.rotation.x = -0.5;
        }
        parts.push(
          { key: 'lcd', name: 'Samsung QB screen', note: 'Every tile is a complete 4K commercial TV. Four of them make the smallest wall, and more can join later.', obj: lcd, dir: [0, 0, 1.05] },
          { key: 'diffuser', name: 'Diffuser sheets', note: 'Spread the light evenly, so all the screens match in brightness.', obj: diff, dir: [0, 0, 0.8] },
          { key: 'backlight', name: 'LED backlight', note: 'Rows of white LEDs behind the picture. This is what makes an LFD wall different from an LED wall, where the LEDs are the picture.', obj: light, dir: [0, 0, 0.56] },
          { key: 'board', name: 'The TV’s own board and power', note: 'Each screen has its own power supply and HDMI input, so if one needs service the others keep playing.', obj: brd, dir: [0, 0, 0.3] },
          { key: 'cover', name: 'Back cover', note: 'Holds the sockets for power, HDMI, USB and network.', obj: back, dir: [0, 0, -0.12] },
          { key: 'bracket', name: 'Pop-out bracket', note: 'Lines the screens up to the millimetre. Push a screen and it slides out for service.', obj: arm, dir: [0, 0, -0.42] },
        );
        feat = p;
      } else {
        shell(g);
        add(g, p, 0, 0, 0.0185);
      }
      screens.push(p);
    }
  const pl = add(root, playerBox(1.35), -W * 0.24, base - 0.28, 0);
  parts.push({ key: 'player', name: 'Media player', note: 'Cuts one picture into tiles and sends each screen its own piece over HDMI. It can also play something different on every screen.', obj: pl, dir: [0, 0, 0.62], outside: true });
  // cabinet below the wall
  add(root, box(W * 0.98, 0.025, 0.36, M.dark), 0, base - 0.03, 0);
  add(root, box(W * 0.98, 0.025, 0.36, M.dark), 0, 0.09, 0);
  add(root, box(W * 0.98, base - 0.1, 0.02, M.black), 0, base / 2 + 0.02, -0.17);
  for (const x of [-0.49, 0, 0.49]) add(root, box(0.025, base - 0.1, 0.36, M.dark), x * W, base / 2 + 0.02, 0);
  add(root, box(W * 0.94, 0.08, 0.3, M.black), 0, 0.04, -0.02);
  add(root, box(W * 0.46, base - 0.13, 0.018, M.dark), W * 0.245, base / 2 + 0.02, 0.18);
  return { root, parts, extra, screen: feat, screens, height: base + H, width: W, aspect: 'l', focusY: base + H / 2 };
};

B.led = ({ inch = 138, pitch = 2, map }) => {
  const [W, H] = screenSize(inch, false);
  const n = 5;
  const cw = W / n;
  const ch = H / n;
  const root = new T.Group();
  const parts = [];
  const base = 0.4;
  const head = add(root, new T.Group(), 0, base + H / 2, 0);
  const screens = [];
  const mats = [];
  const pk = [3, 2];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const m = ledMaterial(map, Math.round((cw * 1000) / pitch), Math.round((ch * 1000) / pitch));
      m.uniforms.sub.value.set(i / n, j / n, 1 / n, 1 / n);
      mats.push(m);
      const g = add(head, new T.Group(), (i - 2) * cw, (j - 2) * ch, 0);
      const face = plane(cw + 0.0016, ch + 0.0016, m); // a hair over size, so no gap shows between cabinets
      face.userData.sub = [i / n, j / n, 1 / n];
      screens.push(face);
      if (i === pk[0] && j === pk[1]) {
        const cab = cabinet({ w: cw, h: ch, cols: 2, rows: 2, face, reach: 1.1 });
        g.add(cab.root);
        parts.push(...cab.parts);
      } else {
        const back = add(g, plane(cw, ch, M.black), 0, 0, -0.03);
        back.rotation.y = Math.PI;
        back.castShadow = true;
        add(g, face, 0, 0, 0.033);
      }
    }
  // the outside edge of the wall. Joins between cabinets stay out of sight, as on a real one
  for (const x of [-1, 1]) add(head, box(0.004, H, 0.062, M.black), x * (W / 2 + 0.002), 0, 0);
  add(head, box(W + 0.008, 0.004, 0.062, M.black), 0, H / 2 + 0.002, 0);
  const inner = [];
  parts.forEach((p) => p.obj.traverse((o) => o.isMesh && !screens.includes(o) && inner.push(o)));
  add(root, rbox(W, base, 0.34, M.black, 0.003), 0, base / 2, -0.12);
  const pr = add(root, processorBox(1.1), -W * 0.26, base / 2, -0.16);
  parts.push({ key: 'processor', name: 'Video processor', note: 'Takes HDMI from a laptop, camera or player, fits the picture to the wall and sends it to every cabinet.', obj: pr, dir: [0, 0, 0.75] });
  return { root, parts, inner, screen: screens[pk[0] * n + pk[1]], screens, mats, height: base + H, width: W, aspect: 'l', focusY: base + H / 2 };
};

// one LED cabinet, opened up. Used by the explorer and the LED lab
export function cabinet({ w, h, cols, rows, face, outdoor = false, reach = 1, material }) {
  const root = new T.Group();
  const parts = [];
  const mw = w / cols;
  const mh = h / rows;
  const D = outdoor ? 0.11 : 0.06;
  const mask = add(root, new T.Group(), 0, 0, D / 2 + 0.001);
  if (face) add(mask, face, 0, 0, 0.002);
  const lampSide = std('#0b0c0e', 0.7);
  const pcbs = add(root, new T.Group(), 0, 0, D / 2 - 0.006);
  const drv = add(root, new T.Group(), 0, 0, D / 2 - 0.012);
  const pcbMat = std('#ffffff', 0.55, 0.1, { map: pcbTex() });
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const x = (i - (cols - 1) / 2) * mw;
      const y = (j - (rows - 1) / 2) * mh;
      if (material) add(mask, plane(mw - 0.0008, mh - 0.0008, material(i, j)), x, y, 0.0025);
      add(mask, box(mw - 0.001, mh - 0.001, 0.004, lampSide), x, y, material ? 0 : -0.0025);
      const b = new T.Mesh(new T.BoxGeometry(mw - 0.004, mh - 0.004, 0.003), [lampSide, lampSide, lampSide, lampSide, pcbMat, pcbMat]);
      add(pcbs, b, x, y, 0);
      for (let k = 0; k < 8; k++) add(pcbs, box(mw * 0.07, mh * 0.11, 0.005, M.black), x + ((k % 4) - 1.5) * mw * 0.22, y + (k < 4 ? 1 : -1) * mh * 0.22, 0.003);
      add(drv, plate(mw - 0.006, mh - 0.006, 0.01, 0.004, M.rubber, [mw * 0.7, mh * 0.62]), x, y, 0);
      for (const a of [-1, 1]) for (const c of [-1, 1]) add(drv, cyl(0.007, 0.012, M.silver, 12), x + a * mw * 0.42, y + c * mh * 0.4, 0).rotation.x = Math.PI / 2;
    }
  parts.push({ key: 'lamps', name: outdoor ? 'LED modules with sun louvres' : 'LED modules', note: outdoor ? 'Each dot holds a red, a green and a blue LED. Small hoods above the lamps keep the sun off and the rain out.' : 'Each dot holds a red, a green and a blue LED, set in a matt black mask for contrast.', obj: mask, dir: [0, 0, 0.62 * reach] });
  parts.push({ key: 'ics', name: 'Driver ICs', note: 'Chips on the back of each module switch every LED thousands of times a second. Power-saving ICs cut the electricity bill.', obj: pcbs, dir: [0, 0, 0.42 * reach] });
  parts.push({ key: 'kit', name: outdoor ? 'Magnets and rubber seal' : 'Magnetic frame', note: outdoor ? 'A rubber gasket seals every module against water and dust, for the IP65 rating.' : 'Magnets hold each module, so one can be swapped from the front in a minute.', obj: drv, dir: [0, 0, 0.24 * reach] });
  const fr = add(root, new T.Group(), 0, 0, 0);
  fr.add(plate(w, h, D * 0.8, 0.004, outdoor ? M.steel : M.silver, [w * 0.93, h * 0.92]));
  add(fr, box(w * 0.94, 0.022, D * 0.3, M.steel), 0, 0, 0);
  add(fr, box(0.022, h * 0.94, D * 0.3, M.steel), 0, 0, 0);
  parts.push({ key: 'cabinet', name: 'Die-cast cabinet', note: 'A light, dead-flat metal frame. Cabinets lock together so the joins disappear.', obj: fr, dir: [0, 0, 0] });
  const k = Math.min(1, w / 0.6);
  const rc = add(root, androidBoard(0.8 * k), -w * 0.2, h * 0.16, -0.004);
  parts.push({ key: 'receiver', name: 'Receiving card', note: 'Gets the video over a network cable and tells each module which pixels to light.', obj: rc, dir: [0, 0, -0.24 * reach] });
  const pw = add(root, psu(0.9 * k), w * 0.2, 0.0, -0.004);
  parts.push({ key: 'power', name: 'Power supply', note: 'Turns 220 V into the low voltage the LEDs need. High-efficiency units waste less as heat.', obj: pw, dir: [0, 0, -0.34 * reach] });
  if (outdoor) {
    const dr = add(root, new T.Group(), 0, 0, -D / 2);
    dr.add(plate(w * 0.98, h * 0.98, 0.006, 0.006, M.steel));
    for (const x of [-0.28, 0.28]) {
      const fan = cyl(w * 0.09, 0.012, M.rubber, 28);
      fan.rotation.x = Math.PI / 2;
      add(dr, fan, x * w, h * 0.25, -0.005);
    }
    for (const x of [-0.3, 0.3]) add(dr, box(0.03, 0.09, 0.02, M.black), x * w, -h * 0.12, -0.012);
    parts.push({ key: 'door', name: 'Sealed back door', note: 'Closes the electronics off from rain and dust, with locks and cooling fans.', obj: dr, dir: [0, 0, -0.56 * reach] });
  }
  finish(parts);
  return { root, parts };
}

function finish(parts) {
  for (const p of parts) {
    if (p.rest) continue;
    p.rest = p.obj.position.clone();
    p.dirV = new T.Vector3(...p.dir);
    p.e = 0;
  }
}
// parts nobody can see while the display is closed
const SHUT = new Set(['touch', 'diffuser', 'backlight', 'player', 'power']);
export function applyExplode(model, e) {
  model.inner?.forEach((o) => (o.visible = e > 0.002));
  // e: number for all parts, or a function part → number
  let max = 0;
  for (const p of model.parts) {
    const k = typeof e === 'function' ? e(p) : e;
    p.e = k;
    max = Math.max(max, k);
    p.obj.position.copy(p.rest).addScaledVector(p.dirV, k);
    if (p.grow) p.obj.scale.setScalar(Math.max(0.0001, p.grow * Math.min(1, Math.max(0, k * 1.8 - 0.1))));
    if (p.obj.userData.pane) p.obj.userData.pane.visible = k > 0.03;
    if (p.fade) p.fade.opacity = Math.min(0.95, k * 4);
  }
  for (const p of model.parts) if (SHUT.has(p.key) && !p.outside) p.obj.visible = max > 0.004;
  for (const x of model.extra || []) x.obj.position.copy(x.rest).addScaledVector(x.dirV, Math.min(1, max * 1.5));
  if (model.forward) {
    const f = model.forward;
    f.z ??= f.obj.position.z;
    f.obj.position.z = f.z + f.by * max;
  }
}
// where the remote appears when a non-touch model is opened: x, y, z and size
const side = (m, o) => screenSize(o.inch)[0] / 2 + 0.72;
const REMOTE = {
  floor: (m, o) => [side(m, o), 1.05, 0.05, 2.5],
  aframe: (m, o) => [side(m, o), 0.75, 0.05, 2.5],
  charging: (m, o) => [side(m, o) + 0.05, 1.1, 0.05, 2.5],
  dmodel: () => [0.95, 0.7, 0.1, 2.4],
  wall: (m, o) => [side(m, o), 1.2, 0.55, 2.5],
  table: () => [0.5, 0.95, 0.02, 1.1],
  lfd: (m) => [m.width / 2 + 0.5, 0.85, 0.15, 2.6],
};
// put a unit on four braked wheels: everything goes up, the rubber sheet comes off
function onWheels(m, k) {
  const { sole, x, z, under, top } = m.base;
  const rise = CASTOR * k - under;
  sole.removeFromParent();
  sole.geometry.dispose();
  for (const o of m.root.children) o.position.y += rise;
  m.height += rise;
  const set = add(m.root, new T.Group());
  m.castors = [[-1, 0], [1, 0], [-1, 1], [1, 1]].map(([s, f], i) => {
    const c = add(set, castor(), s * x, CASTOR * k, z[f]);
    c.scale.setScalar(k);
    c.turn.rotation.y = PUSH + turnOf[i];
    // the four bolts that hold it, seen from above
    if (top) add(m.root, screws([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [s * x + a * 0.02, b * 0.02 - z[f]]), 0, 0.0036, M.silver), 0, top + rise + 0.0006, 0).rotation.x = -Math.PI / 2;
    return c;
  });
  return set;
}
export function build(id, opts) {
  const wheels = opts.mount === 'wheels';
  const m = B[id](wheels ? { ...opts, mount: 'floor', wheels } : opts);
  const set = wheels && m.base ? onWheels(m, opts.inch >= 55 && id === 'floor' ? 1.18 : 1) : null;
  if (wheels) m.parts.push({ key: 'wheels', name: 'Wheels with brakes', note: 'Four swivel wheels, so one person can move it. Press the pedals down and it stays where it is.', obj: set || m.castors[0], dir: [0, 0, 0] });
  if (REMOTE[id] && !opts.touch) {
    const [x, y, z, k] = REMOTE[id](m, opts);
    const r = add(m.root, remoteControl(k), x, y, z);
    r.rotation.set(-0.12, 0.35, -0.08);
    m.parts.push({ key: 'remote', name: 'Remote control', note: 'A non-touch screen comes with this. Change the source, volume and settings from across the room.', obj: r, dir: [0, 0, 0.02], grow: k });
  }
  finish(m.parts);
  m.screens ||= [m.screen];
  // everything that can move on its own, for the soft shadows
  m.movers = [...(m.movers || []), ...m.parts.map((p) => p.obj), ...(m.extra || []).map((x) => x.obj), ...(m.lockers || []), ...(m.forward ? [m.forward.obj] : [])];
  m.id = id;
  return m;
}
export function dispose(root) {
  const shared = new Set(Object.values(cache));
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [o.material].flat()) if (m && !shared.has(m)) m.dispose();
  });
}
export { T };
