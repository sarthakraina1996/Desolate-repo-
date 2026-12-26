// One small WebGL stage: renderer, lights, floor shadow, and a loop that only runs while visible.
import * as T from '../vendor/three.module.min.js';

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const lerp = (a, b, k) => a + (b - a) * k;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
export const damp = (dt, rate) => 1 - Math.exp(-dt * rate);

// a photo studio: large soft boxes, a bright ceiling and a darker floor
function envScene() {
  const s = new T.Scene();
  s.background = new T.Color('#5d6066');
  const lamp = (w, h, x, y, z, i, tint = '#ffffff') => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(tint).multiplyScalar(i), side: T.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  lamp(9, 5, 0, 7, 1, 4.6);
  lamp(2.6, 8, -7, 1.5, 3, 7, '#fff6ea');
  lamp(0.7, 8, -5.4, 1.5, 6, 3);
  lamp(2, 8, 7, 1.5, 1, 4, '#eef4ff');
  lamp(10, 3, 0, 2, -8, 2);
  lamp(30, 30, 0, -5, 0, 0.3);
  return s;
}

export class Stage {
  constructor(canvas, { fov = 30, shadows = true, floor = 0.24, dpr = 1.75, fine = 1, near = 0.3 } = {}) {
    this.canvas = canvas;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0, 0);
    this.renderer.toneMapping = T.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.maxDpr = dpr;
    this.fine = fine; // plain screens can draw finer than they show: thin lines stay calm
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(fov, 1, near, 220);
    const pm = new T.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(envScene(), 0.03).texture;
    this.scene.environmentIntensity = 0.95;
    pm.dispose();
    this.key = new T.DirectionalLight('#fff7ee', 1.5);
    this.key.position.set(-3, 6, 5);
    this.scene.add(this.key, this.key.target);
    if (shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = T.VSMShadowMap;
      this.key.castShadow = true;
      this.key.shadow.mapSize.set(1024, 1024);
      this.key.shadow.radius = 14;
      this.key.shadow.blurSamples = 20;
      this.key.shadow.bias = -0.0004;
      this.key.shadow.normalBias = 0.02;
      this.shadowBox(4);
      this.floor = new T.Mesh(new T.PlaneGeometry(60, 60), new T.ShadowMaterial({ opacity: floor }));
      this.floor.rotation.x = -Math.PI / 2;
      this.floor.receiveShadow = true;
      this.scene.add(this.floor);
    }
    this.ray = new T.Raycaster();
    this.t = 0;
    this.last = 0;
    this.visible = false;
    this.frame = () => {};
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    new IntersectionObserver((es) => {
      this.visible = es[es.length - 1].isIntersecting;
      if (this.visible) this.kick();
    }, { rootMargin: '80px' }).observe(canvas);
    document.addEventListener('visibilitychange', () => this.kick());
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  }
  shadowBox(r) {
    const c = this.key.shadow.camera;
    c.left = -r;
    c.right = r;
    c.top = r;
    c.bottom = -r;
    c.near = 0.5;
    c.far = 30;
    c.updateProjectionMatrix();
  }
  resize() {
    // layout size: a transform on the canvas must not change it
    this.w = Math.max(1, this.canvas.offsetWidth);
    this.h = Math.max(1, this.canvas.offsetHeight);
    this.renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio || 1, this.fine), this.maxDpr));
    this.renderer.setSize(this.w, this.h, false);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
    this.onresize?.();
    if (this.visible) this.render();
  }
  kick() {
    if (this.raf || !this.visible || document.hidden) return;
    this.last = performance.now();
    const loop = (now) => {
      this.raf = 0;
      if (!this.visible || document.hidden) return;
      // the first frame's timestamp can be a little older than performance.now()
      const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      this.t += dt;
      // slow machines: drop resolution rather than stutter
      this.slow = (this.slow || 0) * 0.95 + (dt > 0.045 ? 0.05 : 0);
      if (this.slow > 0.7 && (this.onslow?.() || this.maxDpr > 1)) {
        if (!this.eased) this.maxDpr = Math.max(1, this.maxDpr - 0.35);
        this.eased = false;
        this.slow = 0;
        this.resize();
      }
      this.raf = requestAnimationFrame(loop);
      // a scene can answer false when nothing of it can be seen
      if (this.frame(dt, this.t) !== false) this.render();
    };
    this.raf = requestAnimationFrame(loop);
  }
  render() {
    this.renderer.render(this.scene, this.camera);
  }
  pick(e, objects) {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera);
    return this.ray.intersectObjects(objects, true)[0];
  }
  // world point → css pixels in this canvas
  project(v) {
    const p = v.clone().project(this.camera);
    return { x: ((p.x + 1) / 2) * this.w, y: ((1 - p.y) / 2) * this.h, front: p.z < 1 };
  }
}

// soft contact shadow under a display, w × d metres
let blob;
export function contact(w, d, strength = 0.55) {
  if (!blob) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 6, 64, 64, 63);
    g.addColorStop(0, '#000000ff');
    g.addColorStop(0.45, '#00000088');
    g.addColorStop(1, '#00000000');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    blob = new T.CanvasTexture(c);
  }
  const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ map: blob, transparent: true, opacity: strength, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.003;
  return m;
}

// texture that follows a Feed / App canvas
export function feedTexture(canvas) {
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = T.LinearMipmapLinearFilter;
  return t;
}
