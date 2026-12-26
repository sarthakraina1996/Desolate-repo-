// One small WebGL stage: renderer, lights, floor shadow, and a loop that only runs while visible.
import { T } from './models.js';
import { ROOM, roomScene, Sky, Floor } from './studio.js';

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const lerp = (a, b, k) => a + (b - a) * k;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
export const damp = (dt, rate) => 1 - Math.exp(-dt * rate);

export class Stage {
  constructor(canvas, { fov = 30, shadows = true, floor = 0.62, mirror = 0.34, dpr = 1.75 } = {}) {
    this.canvas = canvas;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0, 0);
    this.renderer.toneMapping = T.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.maxDpr = dpr;
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(fov, 1, 0.02, 200);
    const pm = new T.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(roomScene(), 0.012, 0.1, 100, { position: ROOM.eye }).texture;
    this.scene.environmentIntensity = 0.82;
    pm.dispose();
    this.key = new T.DirectionalLight('#fff7ee', 2.3);
    this.key.position.set(-3, 6, 5);
    this.scene.add(this.key, this.key.target);
    if (shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = T.PCFShadowMap;
      this.key.castShadow = true;
      this.key.shadow.mapSize.set(2048, 2048);
      this.key.shadow.radius = 3.2;
      this.key.shadow.bias = -0.0004;
      this.key.shadow.normalBias = 0.012;
      this.shadowBox(4);
      this.sky = new Sky(this.renderer);
      this.renderer.studio = this.sky.look;
      this.floor = new Floor(this.sky, { shade: floor, mirror });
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
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.maxDpr));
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
      if (this.slow > 0.7 && this.maxDpr > 1) {
        this.maxDpr = Math.max(1, this.maxDpr - 0.35);
        this.slow = 0;
        this.resize();
      } else if (this.slow > 0.85) this.plain = true; // leave the floor reflection out
      this.raf = requestAnimationFrame(loop);
      // a scene can answer false when nothing of it can be seen
      if (this.frame(dt, this.t) !== false) this.render();
    };
    this.raf = requestAnimationFrame(loop);
  }
  render() {
    if (this.sky) {
      this.scene.updateMatrixWorld();
      this.sky.update(this.slow > 0.4 ? 6 : 16);
      if (!this.plain) this.floor.look(this.renderer, this.scene, this.camera, this.w * this.renderer.getPixelRatio(), this.h * this.renderer.getPixelRatio());
    }
    this.renderer.render(this.scene, this.camera);
  }
  // the display that casts the soft shadows
  watch(model) {
    this.sky.keyDir.copy(this.key.position).normalize();
    this.sky.watch(model.root, model.movers);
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

// texture that follows a Feed / App canvas
export function feedTexture(canvas) {
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = T.LinearMipmapLinearFilter;
  return t;
}
