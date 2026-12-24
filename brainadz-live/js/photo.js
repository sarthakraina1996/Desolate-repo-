// A rendered room with live screens in it. Each canvas is warped onto the screen's four corners.
import { calm } from './stage.js';
import { el } from './ui.js';

// matrix3d that carries a w × h box onto four points (top-left, top-right, bottom-right, bottom-left)
export function warp(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const sy = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den;
  const k = (dx1 * sy - sx * dy1) / den;
  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + k * x3;
  const d = y1 - y0 + g * y1;
  const e = y3 - y0 + k * y3;
  const n = [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1];
  return `matrix3d(${n.map((v) => +v.toFixed(9)).join(',')})`;
}

export class PhotoScene {
  /* box: element to fill. scene: {w, h, q}. feeds: {id: Feed or App-like {canvas, draw(t)}}
     focus: [x, y] or function(box width / height) → [x, y], the point kept in view when the picture is cropped */
  constructor(box, { scene, images, feeds, focus = [0.5, 0.5], masks = {}, fit = 'cover' }) {
    this.box = box;
    this.s = scene;
    this.feeds = feeds;
    this.focus = focus;
    this.fit = fit;
    this.t = 0;
    this.layer = el('div', { className: 'ps' });
    this.imgs = images.map((src, i) => el('img', { src, alt: '', decoding: 'async', loading: i ? 'lazy' : 'eager', draggable: false }));
    this.layer.append(...this.imgs);
    for (const [id, f] of Object.entries(feeds)) {
      f.canvas.className = 'live';
      f.canvas.dataset.id = id;
      if (masks[id]) {
        const m = el('div', { className: 'mask' }, f.canvas);
        m.style.maskImage = m.style.webkitMaskImage = `url(${masks[id]})`;
        this.layer.append(m);
      } else this.layer.append(f.canvas);
    }
    box.prepend(this.layer);
    this.ids = Object.keys(feeds);
    this.turn = 0;
    new ResizeObserver(() => this.place()).observe(box);
    new IntersectionObserver((es) => {
      this.visible = es[es.length - 1].isIntersecting;
      if (this.visible) this.kick();
    }, { rootMargin: '120px' }).observe(box);
    document.addEventListener('visibilitychange', () => this.kick());
    this.place();
    this.all();
  }
  place() {
    const W = this.box.clientWidth;
    const H = this.box.clientHeight;
    if (!W || !H) return;
    const k = this.fit === 'cover' ? Math.max(W / this.s.w, H / this.s.h) : W / this.s.w;
    const w = (this.w = this.s.w * k);
    const h = (this.h = this.s.h * k);
    const [fx, fy] = typeof this.focus === 'function' ? this.focus(W / H) : this.focus;
    this.x = Math.min(0, Math.max(W - w, W / 2 - fx * w));
    this.y = Math.min(0, Math.max(H - h, H / 2 - fy * h));
    this.layer.style.cssText = `width:${w}px;height:${h}px;left:${this.x}px;top:${this.y}px`;
    for (const id of this.ids) {
      const c = this.feeds[id].canvas;
      // a hair larger than the glass, so no edge of the picture underneath shows
      const q = this.s.q[id];
      const cx = q.reduce((s, p) => s + p[0], 0) / 4;
      const cy = q.reduce((s, p) => s + p[1], 0) / 4;
      c.style.transform = warp(c.width, c.height, q.map(([x, y]) => [(x + (x - cx) * 0.006) * w, (y + (y - cy) * 0.006) * h]));
    }
    this.onplace?.();
  }
  // top centre of a screen, in pixels of the box
  tip(id) {
    const q = this.s.q[id];
    return { x: this.x + ((q[0][0] + q[1][0]) / 2) * this.w, y: this.y + Math.min(q[0][1], q[1][1]) * this.h };
  }
  all() {
    this.ids.forEach((id) => this.feeds[id].draw(this.t));
  }
  kick() {
    if (this.raf || !this.visible || document.hidden) return;
    let last = performance.now();
    const loop = (now) => {
      this.raf = 0;
      if (!this.visible || document.hidden || this.paused) return;
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      this.t += dt;
      this.raf = requestAnimationFrame(loop);
      this.frame?.(dt, this.t);
      if (!calm || this.turn < this.ids.length * 3 || this.dirty) {
        const id = this.ids[this.turn++ % this.ids.length];
        this.feeds[id].draw(this.t);
        this.dirty = Math.max(0, (this.dirty || 0) - 1);
      }
    };
    this.raf = requestAnimationFrame(loop);
  }
}
