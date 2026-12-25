// Procedural 3D models of every display, built with their internals so they can be opened.
import * as T from '../vendor/three.module.min.js';

const IN = 0.0254;
export const screenSize = (inch, portrait = true) => {
  const k = (inch * IN) / Math.hypot(9, 16);
  return portrait ? [9 * k, 16 * k] : [16 * k, 9 * k];
};

/* ---------- materials ---------- */
const cache = {};
const once = (k, fn) => (cache[k] ??= fn());
const std = (color, roughness = 0.5, metalness = 0, extra = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });
export const M = {
  get black() { return once('black', () => std('#17181b', 0.42, 0.35)); },
  get face() { return once('face', () => std('#0c0d0f', 0.2, 0.0)); },
  get brushed() { return once('brushed', () => std('#cfd2d6', 0.27, 0.92)); },
  get blackMetal() { return once('blackMetal', () => std('#1b1c1f', 0.34, 0.55)); },
  get whiteMetal() { return once('whiteMetal', () => std('#f1f1ef', 0.35, 0.05)); },
  get glossy() { return once('glossy', () => std('#0a0b0d', 0.1, 0.0)); },
  get silver() { return once('silver', () => std('#c3c6cb', 0.3, 0.95)); },
  get steel() { return once('steel', () => std('#9aa0a8', 0.42, 0.8)); },
  get dark() { return once('dark', () => std('#2a2c33', 0.55, 0.45)); },
  get white() { return once('white', () => std('#eeeeec', 0.45, 0.0)); },
  get grey() { return once('grey', () => std('#b9bcc2', 0.6, 0.1)); },
  get red() { return once('red', () => std('#c82026', 0.4, 0.05)); },
  get gold() { return once('gold', () => std('#c99b45', 0.3, 0.8)); },
  get copper() { return once('copper', () => std('#c9763a', 0.35, 0.8)); },
  get rubber() { return once('rubber', () => std('#1b1c1f', 0.9, 0)); },
  get wood() { return once('wood', () => std('#b98655', 0.6, 0)); },
  get glass() {
    return once('glass', () => std('#cfe6ff', 0.05, 0.1, { transparent: true, opacity: 0.1, depthWrite: false }));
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
function rrShape(w, h, r) {
  const s = new T.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
// rounded plate, optionally with a rectangular window [w,h,cx,cy]; centred on z
export function plate(w, h, d, r, m, hole) {
  const s = rrShape(w, h, r);
  if (hole) {
    const [hw, hh, cx = 0, cy = 0] = hole;
    // match the corner rounding so the window never crosses the outer edge
    const inset = Math.min((w - hw) / 2, (h - hh) / 2);
    const q = Math.max(0.0005, inset < r ? r - inset * 0.6 : 0.0005);
    const p = new T.Path(rrShape(hw, hh, q).getPoints(6).map((v) => new T.Vector2(v.x + cx, v.y + cy)));
    s.holes.push(p);
  }
  const b = Math.min(d * 0.25, 0.004, hole ? Math.min(w - hole[0], h - hole[1]) * 0.12 : 1);
  const g = new T.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -(d - 2 * b) / 2);
  const o = new T.Mesh(g, m);
  o.castShadow = o.receiveShadow = true;
  return o;
}
const plane = (w, h, m) => new T.Mesh(new T.PlaneGeometry(w, h), m);
const cyl = (r, h, m, seg = 24) => {
  const o = new T.Mesh(new T.CylinderGeometry(r, r, h, seg), m);
  o.castShadow = true;
  return o;
};
const profile = (pts, width, m) => {
  const s = new T.Shape(pts.map(([z, y]) => new T.Vector2(z, y)));
  const g = new T.ExtrudeGeometry(s, { depth: width, bevelEnabled: false });
  g.translate(0, 0, -width / 2);
  g.rotateY(-Math.PI / 2);
  const o = new T.Mesh(g, m);
  o.castShadow = o.receiveShadow = true;
  return o;
};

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
export function screenMaterial(map) {
  return new T.MeshBasicMaterial({ map, toneMapped: false });
}
// Adds front glass, touch film, LCD, diffuser, backlight to `head`; z = front surface
function sandwich(head, parts, { sw, sh, face, faceR = 0.02, faceAt = [0, 0], z, touch, map, faceMat, reach = 1, touchNote, ir }) {
  const [cx, cy] = [-faceAt[0], -faceAt[1]];
  const glass = add(head, new T.Group(), faceAt[0], faceAt[1], z);
  glass.add(plate(face[0], face[1], 0.004, faceR, faceMat || M.glossy, [sw, sh, cx, cy]));
  const pane = add(glass, plane(sw, sh, M.glass), cx, cy, 0.0012);
  pane.renderOrder = 3;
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
  const screen = add(lcd, plane(sw, sh, screenMaterial(map)), 0, 0, 0.0025);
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
function electronics(head, parts, { z, at = [0, 0], s = 1, reach = 1, spread = 1, name = 'Android box' }) {
  const built = name !== 'Android box'; // the teaching board and the tabletop unit have the computer built in
  const b = add(head, built ? androidBoard(1.15 * s) : androidBox(1.25 * s), at[0] - 0.02 * spread, at[1] + 0.04 * s, z);
  b.rotation.y = Math.PI;
  parts.push({ key: 'player', name, note: built ? 'The Android processor is part of the unit, so there is no separate box to fit. It runs your content and the apps.' : 'A small player that runs your content and the apps. HDMI goes to the screen, and Wi-Fi and Bluetooth are built in.', obj: b, dir: [0, 0, -0.22 * reach] });
  const p = add(head, new T.Group(), at[0], at[1], z);
  p.add(add(new T.Group(), psu(0.95 * s), 0.0, -0.19 * s, 0));
  const w = 0.125 * spread;
  add(p, speaker(1.1 * s), -w, -0.19 * s, 0);
  add(p, speaker(1.1 * s), w, -0.19 * s, 0);
  p.rotation.y = Math.PI;
  parts.push({ key: 'power', name: 'Power supply and speakers', note: 'One normal 210–240 V plug runs the screen, the player and the sound.', obj: p, dir: [0, 0, -0.32 * reach] });
}
function rearDoor(head, parts, w, h, z, at, mat, reach = 1, { deep = 0, locks = 0.12 } = {}) {
  const d = add(head, new T.Group(), at[0], at[1], z);
  d.add(plate(w, h, 0.004, 0.012, mat));
  if (deep) add(d, plate(w - 0.006, h - 0.006, deep, 0.01, mat), 0, 0, deep / 2);
  const wide = w > h;
  const v = add(d, plane(wide ? h * 0.5 : w * 0.45, wide ? h * 0.2 : w * 0.3, new T.MeshStandardMaterial({ map: ventTex(), roughness: 0.6 })), 0, h * 0.32, -0.0032);
  v.rotation.y = Math.PI;
  const v2 = v.clone();
  v2.position.y = -h * 0.3;
  d.add(v2);
  for (const y of [h * locks, -h * locks]) {
    const l = cyl(0.009, 0.006, M.silver);
    l.rotation.x = Math.PI / 2;
    add(d, l, w * 0.42, y, -0.004);
  }
  parts.push({ key: 'door', name: 'Lockable back', note: 'Opens with a key for service. Vents let the heat out without a noisy fan.', obj: d, dir: [0, 0, -0.52 * reach] });
}
const finishes = { black: () => [M.black, M.glossy], white: () => [M.white, M.white], silver: () => [M.silver, M.glossy] };

let brandTex;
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
  const p = add(head, plane(w, w * 0.606, new T.MeshBasicMaterial({ map: t, transparent: true, opacity: dark ? 0.92 : 1, depthWrite: false })), x, y, z);
  p.renderOrder = 4;
  return p;
}

/* ---------- products ---------- */
const B = {};

B.floor = ({ inch = 43, touch = true, finish = 'silver', map }) => {
  const [sw, sh] = screenSize(inch);
  const root = new T.Group();
  const parts = [];
  const [frame, front] = finishes[finish]();
  const w = sw + 0.066;
  const h = sh * 0.98 + 0.86;
  const D = 0.056;
  const head = add(root, new T.Group(), 0, h / 2 + 0.014, 0);
  const sy = h / 2 - sh / 2 - 0.045;
  add(head, plate(w + 0.014, h + 0.008, D, 0.034, frame, [w - 0.012, h - 0.02]), 0, 0, 0);
  const face = new T.Group();
  add(head, face, 0, sy, 0);
  const s = sandwich(face, parts, { sw, sh, face: [w, h - 0.006], faceR: 0.028, faceAt: [0, -sy], z: D / 2 + 0.0005, touch, ir: true, map, faceMat: front });
  chin(s.glass, Math.min(0.24, sw * 0.42), 0, -h / 2 + 0.42, 0.0035, finish !== 'white');
  electronics(face, parts, { z: -0.002, at: [0, -sh * 0.12], spread: sw / 0.55 + 0.1 });
  rearDoor(head, parts, w - 0.02, h - 0.03, -D / 2 + 0.004, [0, 0], finish === 'white' ? M.white : M.dark);
  add(root, plate(w + 0.13, 0.36, 0.014, 0.03, finish === 'white' ? M.white : M.black), 0, 0.007, 0).rotation.x = -Math.PI / 2;
  return { root, parts, screen: s.screen, height: h, aspect: 'p' };
};

// round bar bent along a path; corners are rounded by r
function bar(pts, r, rad, m) {
  const c = new T.CurvePath();
  const v = pts.map((q) => new T.Vector3(...q));
  let at = v[0];
  for (let i = 1; i < v.length; i++) {
    if (i === v.length - 1) {
      c.add(new T.LineCurve3(at, v[i]));
      break;
    }
    const a = v[i].clone().addScaledVector(v[i - 1].clone().sub(v[i]).normalize(), r);
    const b = v[i].clone().addScaledVector(v[i + 1].clone().sub(v[i]).normalize(), r);
    c.add(new T.LineCurve3(at, a));
    c.add(new T.QuadraticBezierCurve3(a, v[i], b));
    at = b;
  }
  const o = new T.Mesh(new T.TubeGeometry(c, 90, rad, 14, false), m);
  o.castShadow = o.receiveShadow = true;
  return o;
}
B.aframe = ({ inch = 43, finish = 'silver', map }) => {
  const [sw, sh] = screenSize(inch);
  const root = new T.Group();
  const parts = [];
  const white = finish === 'white';
  const rimM = finish === 'silver' ? M.brushed : white ? M.whiteMetal : M.blackMetal;
  const front = white ? M.white : M.face;
  const legM = white ? M.whiteMetal : M.blackMetal;
  const w = sw + 0.072;
  const H = sh + 0.56; // along the slope
  const D = 0.036;
  const R = 0.042;
  const rim = 0.018; // width of the metal frame, seen from the front
  const top = 0.036; // border above and below the picture
  const gh = sh + top * 2 - rim; // glass
  const ph = 0.16; // closed panel under the glass
  const tilt = 0.15;
  const lean = 0.27;
  const foot = 0.007;
  const head = add(root, new T.Group(), 0, foot, 0.12);
  // one bent frame runs all the way round, with a dark face and a metal edge
  add(head, plate(w, H, D, R, rimM, [w - rim * 2, H - rim * 2]), 0, H / 2, 0);
  if (finish === 'silver') add(head, plate(w - 0.009, H - 0.009, 0.0016, R - 0.0045, front, [w - rim * 2, H - rim * 2]), 0, H / 2, D / 2 + 0.0004);
  const iw = w - rim * 2;
  const gTop = H - rim;
  const gc = gTop - gh / 2;
  const cover = 0.012; // the electronics sit in a shallow cover on the back
  const face = add(head, new T.Group(), 0, gTop - (top - rim) - sh / 2, 0);
  const s = sandwich(face, parts, { sw, sh, face: [iw + 0.002, gh], faceR: R - rim, faceAt: [0, gc - face.position.y], z: D / 2 - 0.0018, touch: false, map, faceMat: front });
  // closed panel, with a thin metal line where it meets the glass
  const py = gTop - gh - ph / 2;
  add(head, box(iw + 0.002, ph - 0.004, 0.02, front), 0, py - 0.002, D / 2 - 0.0122);
  add(head, box(iw, 0.0032, 0.004, finish === 'black' ? M.steel : M.brushed), 0, py + ph / 2 - 0.0002, D / 2 - 0.0022);
  add(head, box(iw, 0.008, D * 0.8, rimM), 0, py - ph / 2, -0.001);
  chin(head, 0.13, 0, py, D / 2 - 0.0016, !white);
  electronics(face, parts, { z: -0.004, at: [0, 0], s: 0.85, spread: 0.85 });
  // back cover
  const bh = gh + ph - 0.012;
  rearDoor(head, parts, iw - 0.03, bh - 0.03, -D / 2 - cover, [0, gTop - bh / 2 - 0.004], white ? M.white : M.dark, 1, { deep: cover + 0.004, locks: 0.38 });
  const lid = add(head, box(iw, bh, 0.003, white ? M.white : M.dark), 0, gTop - bh / 2 - 0.004, -D / 2 + 0.003);
  parts.at(-1).obj.attach(lid);
  // rear stand: one bent bar on two hinges, held by a folding stay on each side
  const Lp = H * 0.66;
  const zb = -D / 2 - cover - 0.002;
  const zp = zb - 0.015;
  const pivotY = Lp * Math.cos(tilt) - zp * -Math.sin(tilt) + foot;
  const L = (pivotY - 0.012) / Math.cos(lean);
  const lw = w / 2 - 0.05;
  const leg = add(head, new T.Group(), 0, Lp, zp);
  leg.add(bar([[-lw, 0.02, 0], [-lw, -L, 0], [lw, -L, 0], [lw, 0.02, 0]], 0.055, 0.0095, legM));
  add(leg, bar([[-lw, -0.16, 0], [lw, -0.16, 0]], 0, 0.006, legM));
  for (const x of [-1, 1]) {
    // hinge: plate on the frame, pin through it
    add(head, box(0.03, 0.085, 0.006, rimM === M.brushed ? M.steel : legM), x * lw, Lp - 0.004, zb - 0.002);
    for (const e of [-1, 1]) add(head, box(0.0035, 0.04, 0.026, rimM === M.brushed ? M.steel : legM), x * lw + e * 0.0128, Lp, zb - 0.013);
    const pin = add(head, cyl(0.0062, 0.036, M.silver, 20), x * lw, Lp, zp);
    pin.rotation.z = Math.PI / 2;
    // rubber feet
    add(head, box(0.05, 0.007, D * 0.72, M.rubber), x * (w / 2 - R - 0.03), -0.0032, 0);
    const f = add(leg, cyl(0.0125, 0.05, M.rubber, 18), x * (lw - 0.09), -L, 0);
    f.rotation.z = Math.PI / 2;
  }
  const stays = [-1, 1].map((x) => {
    const g = add(head, new T.Group(), x * (lw + 0.004), 0, 0);
    const b = add(g, box(0.003, 1, 0.012, M.steel));
    const a = add(g, cyl(0.006, 0.01, M.silver, 16));
    const c = add(g, cyl(0.006, 0.01, M.silver, 16));
    a.rotation.z = c.rotation.z = Math.PI / 2;
    return { b, a, c };
  });
  const hold = 0.3; // how far below the hinge the stays are fixed
  const model = { root, parts, screen: s.screen, height: H * Math.cos(tilt), aspect: 'p' };
  // k: 0 standing, 1 folded flat to carry
  model.fold = (k) => {
    head.rotation.x = -tilt * (1 - k);
    head.position.y = foot + 0.05 * k;
    head.position.z = 0.12 * (1 - k);
    const th = (lean + tilt) * (1 - k);
    leg.rotation.x = th;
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
  const [frame, front] = finishes[finish]();
  const w = Math.max(sw + 0.07, 0.56);
  const h = sh + 0.92;
  const D = 0.2;
  const head = add(root, new T.Group(), 0, h / 2 + 0.03, 0);
  add(head, plate(w + 0.012, h, D, 0.03, frame, [w - 0.016, h - 0.03]), 0, 0, 0);
  const sy = h / 2 - sh / 2 - 0.045;
  const face = add(head, new T.Group(), 0, sy, 0);
  const s = sandwich(face, parts, { sw, sh, face: [w - 0.004, sh + 0.08], faceR: 0.02, z: D / 2, touch, touchNote: ANY, map, faceMat: front });
  electronics(face, parts, { z: 0, at: [0, 0], spread: 1 });
  // lockers
  const lockers = [];
  const bay = add(head, new T.Group(), 0, -h / 2 + 0.44, D / 2 - 0.01);
  add(bay, plate(w - 0.004, 0.76, 0.012, 0.01, M.black), 0, -0.02, -0.1);
  const cw = (w - 0.03) / 3;
  const ch = 0.235;
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      const cell = add(bay, new T.Group(), (c - 1) * cw, 0.245 - r * (ch + 0.012), 0);
      for (const [x, y, ww, hh] of [[-cw / 2, 0, 0.006, ch], [cw / 2, 0, 0.006, ch], [0, ch / 2, cw, 0.006], [0, -ch / 2, cw, 0.006]]) add(cell, box(ww, hh, 0.09, M.dark), x, y, -0.045);
      const phone = add(cell, new T.Group(), 0, -0.015, -0.045);
      phone.add(plate(0.062, 0.128, 0.008, 0.01, M.black));
      const glow = new T.MeshBasicMaterial({ color: '#1f8f4f' });
      add(phone, plane(0.054, 0.116, glow), 0, 0, 0.0045);
      const bolt = new T.Shape([[0.006, 0.028], [-0.013, -0.004], [-0.001, -0.004], [-0.006, -0.028], [0.013, 0.005], [0.001, 0.005]].map((p) => new T.Vector2(...p)));
      add(phone, new T.Mesh(new T.ShapeGeometry(bolt), new T.MeshBasicMaterial({ color: '#ffffff' })), 0, 0, 0.0055);
      phone.rotation.x = -0.12;
      add(cell, box(0.01, 0.012, 0.008, M.gold), 0, -0.085, -0.04);
      const hinge = add(cell, new T.Group(), -cw / 2 + 0.003, 0, 0.004);
      const door = add(hinge, plate(cw - 0.008, ch - 0.008, 0.008, 0.006, M.black), cw / 2 - 0.003, 0, 0);
      const pad = add(door, plate(0.05, 0.075, 0.006, 0.006, M.silver), cw * 0.18, 0.02, 0.006);
      for (let k = 0; k < 12; k++) add(pad, box(0.01, 0.01, 0.003, M.dark), ((k % 3) - 1) * 0.0135, 0.022 - Math.floor(k / 3) * 0.0145, 0.004);
      const lamp = new T.MeshBasicMaterial({ color: '#39ff7a' });
      add(door, box(0.012, 0.004, 0.002, lamp), cw * 0.18, -0.045, 0.005);
      hinge.userData = { door: true, open: 0, to: 0 };
      door.traverse((o) => (o.userData.locker = hinge));
      phone.traverse((o) => (o.userData.locker = hinge));
      lockers.push(hinge);
    }
  parts.push({ key: 'lockers', name: 'Charging lockers', note: 'Each phone charges behind its own locked door. Tap a door on the model to open it.', obj: bay, dir: [0, 0, 0.3] });
  rearDoor(head, parts, w - 0.02, h - 0.03, -D / 2 + 0.004, [0, 0], M.dark);
  add(root, plate(w + 0.1, 0.42, 0.03, 0.03, M.black), 0, 0.015, 0).rotation.x = -Math.PI / 2;
  return { root, parts, screen: s.screen, height: h, aspect: 'p', lockers };
};

B.wall = ({ inch = 43, touch = true, finish = 'black', map }) => {
  const [sw, sh] = screenSize(inch);
  const root = new T.Group();
  const parts = [];
  const [frame, front] = finishes[finish]();
  const w = sw + 0.045;
  const h = sh + 0.045 + (inch > 24 ? 0.1 : 0.03);
  const y = 1.42;
  const panel = add(root, box(1.9, 2.5, 0.04, std('#d9dade', 0.9)), 0, 1.25, -0.09);
  panel.castShadow = false;
  const head = add(root, new T.Group(), 0, y, 0);
  add(head, plate(w + 0.01, h + 0.01, 0.045, 0.022, frame, [w - 0.01, h - 0.01]), 0, 0, 0);
  const sy = h / 2 - sh / 2 - 0.0225;
  const face = add(head, new T.Group(), 0, sy, 0);
  const s = sandwich(face, parts, { sw, sh, face: [w, h], faceR: 0.018, faceAt: [0, -sy], z: 0.023, touch, touchNote: ANY, map, faceMat: front });
  const k = Math.min(1, sw / 0.42);
  electronics(face, parts, { z: -0.002, at: [0, 0], s: 0.9 * k, spread: k });
  const br = add(head, new T.Group(), 0, 0, -0.045);
  add(br, box(Math.min(0.4, sw * 0.8), 0.05, 0.012, M.steel), 0, 0.09 * k, 0);
  add(br, box(Math.min(0.4, sw * 0.8), 0.05, 0.012, M.steel), 0, -0.09 * k, 0);
  for (const x of [-0.13, 0.13]) add(br, box(0.03, 0.34 * k, 0.016, M.dark), x * k, 0, 0.012);
  parts.push({ key: 'bracket', name: 'Wall bracket', note: 'Two rails on the wall, two hooks on the screen. It sits almost flat.', obj: br, dir: [0, 0, 0] });
  return { root, parts, screen: s.screen, height: 2.5, aspect: 'p', forward: { obj: head, by: 0.62 }, focusY: y };
};

B.dmodel = ({ inch = 43, touch = true, finish = 'white', map }) => {
  const [sw, sh] = screenSize(inch, false);
  const root = new T.Group();
  const parts = [];
  const [frame, front] = finishes[finish]();
  const w = sw + 0.06;
  const h = sh + 0.06;
  const nw = Math.min(0.42, w * 0.42);
  const neck = profile([[-0.16, 0.0], [0.03, 0.0], [0.17, 0.46], [0.02, 0.98], [-0.17, 0.98], [-0.0, 0.46]], nw, frame);
  root.add(neck);
  add(root, plate(nw + 0.26, 0.56, 0.018, 0.05, frame), 0, 0.009, 0.05).rotation.x = -Math.PI / 2;
  const head = add(root, new T.Group(), 0, 1.02, -0.02);
  head.rotation.x = -0.92;
  add(head, plate(w + 0.01, h + 0.01, 0.05, 0.016, frame, [w - 0.01, h - 0.01]), 0, 0, 0.02);
  const face = add(head, new T.Group(), 0, 0, 0.02);
  const s = sandwich(face, parts, { sw, sh, face: [w, h], faceR: 0.012, z: 0.0255, touch, map, faceMat: finish === 'white' ? M.glossy : front, reach: 0.9 });
  const k = Math.min(1, sh / 0.5);
  electronics(face, parts, { z: -0.004, at: [0, 0.03], s: 0.85 * k, spread: 1.6 * k, reach: -0.0 });
  // the neck fills the space behind this head, so the electronics move out sideways
  parts.find((p) => p.key === 'player').dir = [-sw * 0.78, 0, 0.1];
  parts.find((p) => p.key === 'power').dir = [sw * 0.8, 0, 0.1];
  return { root, parts, screen: s.screen, height: 1.35, aspect: 'l' };
};

B.order = ({ inch = 32, finish = 'white', mount = 'floor', map }) => {
  const [sw, sh] = screenSize(inch);
  const root = new T.Group();
  const parts = [];
  const [frame] = finishes[finish]();
  const w = sw + 0.075;
  const h = sh + 0.33;
  const D = 0.08;
  const y0 = mount === 'floor' ? 0.72 : 0.78;
  const head = add(root, new T.Group(), 0, y0 + h / 2, 0.02);
  add(head, plate(w, h, D, 0.035, frame, [w - 0.02, h - 0.02]), 0, 0, 0);
  const sy = h / 2 - sh / 2 - 0.055;
  const face = add(head, new T.Group(), 0, sy, 0);
  const s = sandwich(face, parts, { sw, sh, face: [w - 0.004, h - 0.004], faceR: 0.033, faceAt: [0, -sy], z: D / 2, touch: true, map, faceMat: frame });
  const cam = cyl(0.007, 0.004, M.glossy);
  cam.rotation.x = Math.PI / 2;
  add(s.glass, cam, 0, h / 2 - 0.026, 0.003);
  electronics(face, parts, { z: -0.004, at: [0, 0], s: 0.85, spread: 0.85 });
  const dy = -h / 2 + 0.13;
  const pay = add(head, new T.Group(), 0, dy, D / 2);
  const slot = add(pay, plate(0.105, 0.05, 0.012, 0.008, M.dark), -w * 0.26, 0.01, 0.006);
  add(slot, box(0.085, 0.006, 0.004, M.rubber), 0, 0.004, 0.006);
  const scan = add(pay, plate(0.062, 0.05, 0.012, 0.008, M.black), 0.02, 0.01, 0.006);
  add(scan, plane(0.045, 0.032, new T.MeshBasicMaterial({ color: '#6e1015' })), 0, 0, 0.0065);
  const term = add(pay, new T.Group(), w * 0.3, 0.0, 0.03);
  term.rotation.x = -0.25;
  term.add(plate(0.076, 0.15, 0.03, 0.012, M.black));
  add(term, plane(0.058, 0.042, new T.MeshBasicMaterial({ color: '#bfe3ff' })), 0, 0.042, 0.0155);
  for (let k = 0; k < 12; k++) add(term, box(0.013, 0.01, 0.004, k === 11 ? M.red : M.grey), ((k % 3) - 1) * 0.018, 0.004 - Math.floor(k / 3) * 0.0155, 0.016);
  parts.push({ key: 'pay', name: 'Printer, scanner, card machine', note: 'Prints the bill, reads a QR code and takes card or UPI. No counter needed.', obj: pay, dir: [0, 0, 0.34] });
  // receipt
  const rc = document.createElement('canvas');
  rc.width = 256;
  rc.height = 420;
  const rt = new T.CanvasTexture(rc);
  rt.colorSpace = T.SRGBColorSpace;
  const rg = new T.PlaneGeometry(0.08, 0.131);
  rg.translate(0, -0.0655, 0);
  const paper = add(pay, new T.Mesh(rg, new T.MeshStandardMaterial({ map: rt, side: T.DoubleSide, roughness: 0.9 })), -w * 0.26, 0.012, 0.016);
  paper.rotation.x = -0.12;
  paper.scale.y = 0.001;
  paper.visible = false;
  rearDoor(head, parts, w - 0.02, h - 0.02, -D / 2 + 0.004, [0, 0], M.steel);
  if (mount === 'floor') {
    for (const x of [-1, 1]) add(root, box(0.052, y0 + 0.25, 0.034, frame), x * w * 0.24, (y0 + 0.25) / 2, -0.045);
    add(root, box(w * 0.48, 0.05, 0.024, frame), 0, y0 * 0.62, -0.045);
    for (const z of [-0.12, 0.1]) add(root, plate(w * 0.98, 0.15, 0.022, 0.06, frame), 0, 0.011, z).rotation.x = -Math.PI / 2;
    add(root, plate(w * 0.62, 0.3, 0.02, 0.03, frame), 0, 0.01, 0).rotation.x = -Math.PI / 2;
  } else {
    const wall = add(root, box(1.7, 2.3, 0.04, std('#d9dade', 0.9)), 0, 1.15, -0.1);
    wall.castShadow = false;
  }
  return { root, parts, screen: s.screen, height: y0 + h, aspect: 'p', receipt: { mesh: paper, canvas: rc, tex: rt }, forward: mount === 'wall' ? { obj: head, by: 0.6 } : null };
};

B.table = ({ inch = 15.6, touch = true, finish = 'black', map }) => {
  const [sw, sh] = screenSize(inch);
  const root = new T.Group();
  const parts = [];
  const [frame, front] = finishes[finish]();
  const w = sw + 0.026;
  const h = sh + 0.026;
  const top = cyl(0.42, 0.03, M.wood, 48);
  top.receiveShadow = true;
  add(root, top, 0, 0.735, 0);
  add(root, cyl(0.035, 0.72, M.dark), 0, 0.36, 0);
  add(root, cyl(0.24, 0.02, M.dark, 40), 0, 0.01, 0);
  const cup = add(root, new T.Group(), 0.23, 0.75, 0.12);
  const c1 = new T.Mesh(new T.CylinderGeometry(0.036, 0.026, 0.06, 28), M.white);
  c1.castShadow = true;
  add(cup, c1, 0, 0.032, 0);
  add(cup, new T.Mesh(new T.CircleGeometry(0.032, 24), std('#6b3f1f', 0.5)), 0, 0.0625, 0).rotation.x = -Math.PI / 2;
  add(cup, cyl(0.055, 0.005, M.white, 32), 0, 0.003, 0);
  const head = add(root, new T.Group(), 0, 0.752 + h / 2, 0);
  head.rotation.x = -0.1;
  add(head, plate(w, h, 0.024, 0.008, frame, [w - 0.01, h - 0.01]), 0, 0, 0);
  const face = add(head, new T.Group(), 0, 0, 0);
  const s = sandwich(face, parts, { sw, sh, face: [w, h], faceR: 0.008, z: 0.0125, touch, touchNote: ANY, map, faceMat: front, reach: 0.42 });
  electronics(face, parts, { z: -0.0065, at: [0, 0.02], s: 0.5, spread: 0.5, reach: 0.5, name: 'Built-in Android board' });
  const stand = box(0.05, 0.16, 0.005, frame);
  add(head, stand, 0, -h / 2 + 0.085, -0.045).rotation.x = 0.45;
  rearDoor(head, parts, w - 0.008, h - 0.008, -0.0105, [0, 0], finish === 'white' ? M.white : M.dark, 0.38);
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
  const s = sandwich(face, parts, { sw, sh, face: [w - 0.004, h - 0.004], faceR: 0.012, faceAt: [0, -0.012], z: 0.036, touch: true, map, touchNote: 'Tracks pens and several fingers at once, so two students can write side by side.' });
  parts[0].note = '3.2 mm toughened glass, made for a full school day of pens, palms and dusters.';
  add(s.glass, box(w * 0.99, 0.02, 0.03, M.steel), 0, -h / 2 + 0.008, 0.012);
  for (let i = 0; i < 5; i++) add(s.glass, box(0.014, 0.006, 0.004, M.black), -w * 0.42 + i * 0.024, -h / 2 + 0.008, 0.028);
  const cam = add(head, new T.Group(), 0, h / 2 + 0.016, 0.012);
  cam.add(plate(0.19, 0.036, 0.034, 0.014, M.black));
  const l = cyl(0.009, 0.006, M.glossy);
  l.rotation.x = Math.PI / 2;
  add(cam, l, 0, 0, 0.018);
  add(cam, box(0.004, 0.004, 0.002, new T.MeshBasicMaterial({ color: '#39ff7a' })), 0.03, 0, 0.018);
  parts.push({ key: 'camera', name: '48 MP camera', note: 'Auto-focus 4K camera for video lessons and meetings.', obj: cam, dir: [0, 0.22, 0.3] });
  electronics(face, parts, { z: -0.004, at: [0, 0.1], s: 1.5, spread: 2.4, name: 'RK3576 mainboard' });
  parts.find((p) => p.key === 'player').note = 'Octa-core RK3576 with 8 or 16 GB RAM, running Android with the Google Play Store.';
  rearDoor(head, parts, w - 0.03, h - 0.03, -0.031, [0, 0], M.dark);
  const st = add(root, new T.Group(), 0, 0, -0.1);
  for (const x of [-1, 1]) {
    add(st, box(0.05, y + 0.2, 0.04, M.steel), x * 0.34, (y + 0.2) / 2 + 0.06, 0);
    add(st, box(0.06, 0.04, 0.68, M.steel), x * 0.42, 0.1, 0.06);
    for (const z of [-0.26, 0.38]) {
      const wh = cyl(0.04, 0.03, M.rubber);
      wh.rotation.z = Math.PI / 2;
      add(st, wh, x * 0.42, 0.04, z);
    }
  }
  add(st, box(0.8, 0.04, 0.05, M.steel), 0, 0.1, 0);
  add(st, box(0.76, 0.03, 0.2, M.dark), 0, 0.66, 0.08);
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
  const m = screenMaterial(map);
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
  parts.push({ key: 'player', name: 'Media player', note: 'Cuts one picture into tiles and sends each screen its own piece over HDMI. It can also play something different on every screen.', obj: pl, dir: [0, 0, 0.62] });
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
  add(root, box(W, base, 0.34, M.dark), 0, base / 2, -0.12);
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
    if (p.fade) p.fade.opacity = Math.min(0.95, k * 4);
  }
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
export function build(id, opts) {
  const m = B[id](opts);
  if (REMOTE[id] && !opts.touch) {
    const [x, y, z, k] = REMOTE[id](m, opts);
    const r = add(m.root, remoteControl(k), x, y, z);
    r.rotation.set(-0.12, 0.35, -0.08);
    m.parts.push({ key: 'remote', name: 'Remote control', note: 'A non-touch screen comes with this. Change the source, volume and settings from across the room.', obj: r, dir: [0, 0, 0.02], grow: k });
  }
  finish(m.parts);
  m.screens ||= [m.screen];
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
