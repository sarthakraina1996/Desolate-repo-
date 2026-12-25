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

// the way back: where in the screen (0 to 1, 0 to 1) a point of the picture lies
export function into([[x0, y0], [x1, y1], [x2, y2], [x3, y3]], x, y) {
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;
  const den = (x1 - x2) * (y3 - y2) - (x3 - x2) * (y1 - y2);
  const g = (sx * (y3 - y2) - (x3 - x2) * sy) / den;
  const k = ((x1 - x2) * sy - sx * (y1 - y2)) / den;
  const [a, b, d, e] = [x1 - x0 + g * x1, x3 - x0 + k * x3, y1 - y0 + g * y1, y3 - y0 + k * y3];
  const u = (e - y0 * k) * x + (x0 * k - b) * y + (b * y0 - x0 * e);
  const v = (y0 * g - d) * x + (a - x0 * g) * y + (x0 * d - a * y0);
  const n = (d * k - e * g) * x + (b * g - a * k) * y + (a * e - b * d);
  return [u / n, v / n];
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
    // each screen shows a copy of its feed at the size it is seen, with a clear rim that keeps the slanted edges smooth
    this.out = {};
    for (const id of Object.keys(feeds)) {
      const c = (this.out[id] = el('canvas', { className: 'live' }));
      c.dataset.id = id;
      if (masks[id]) {
        const m = el('div', { className: 'mask' }, c);
        m.style.maskImage = m.style.webkitMaskImage = `url(${masks[id]})`;
        this.layer.append(m);
      } else this.layer.append(c);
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
    const k = (this.fit === 'cover' ? Math.max(W / this.s.w, H / this.s.h) : W / this.s.w) * (this.zoom || 1);
    const w = (this.w = this.s.w * k);
    const h = (this.h = this.s.h * k);
    let [fx, fy] = typeof this.focus === 'function' ? this.focus(W / H) : this.focus;
    if (this.aim) {
      fx += (this.aim[0] - fx) * this.pull;
      fy += (this.aim[1] - fy) * this.pull;
    }
    this.x = Math.min(0, Math.max(W - w, W / 2 - fx * w));
    this.y = Math.min(0, Math.max(H - h, H / 2 - fy * h));
    this.layer.style.cssText = `width:${w}px;height:${h}px;left:${this.x}px;top:${this.y}px`;
    for (const id of this.ids) {
      const c = this.out[id];
      const f = this.feeds[id].canvas;
      const q = this.s.q[id].map(([x, y]) => [x * w, y * h]);
      const len = (a, b) => Math.hypot(q[a][0] - q[b][0], q[a][1] - q[b][1]);
      const k2 = Math.min(2, devicePixelRatio || 1) * 1.25 * (this.fine || 1);
      const cw = Math.max(24, Math.min(f.width, Math.round(Math.max(len(0, 1), len(3, 2)) * k2)));
      const ch = Math.max(24, Math.min(f.height, Math.round(Math.max(len(0, 3), len(1, 2)) * k2)));
      if (c.width !== cw || c.height !== ch) {
        c.width = cw;
        c.height = ch;
        this.paint(id);
      }
      c.style.transform = warp(cw, ch, q);
    }
    this.onplace?.();
  }
  // top centre of a screen, in pixels of the box
  tip(id) {
    const q = this.s.q[id];
    return { x: this.x + ((q[0][0] + q[1][0]) / 2) * this.w, y: this.y + Math.min(q[0][1], q[1][1]) * this.h };
  }
  // where a screen is now, in pixels of the box
  quad(id) {
    return this.s.q[id].map(([x, y]) => [this.x + x * this.w, this.y + y * this.h]);
  }
  paint(id) {
    const o = this.out[id];
    const c = o.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.clearRect(0, 0, o.width, o.height);
    c.drawImage(this.feeds[id].canvas, 1.5, 1.5, o.width - 3, o.height - 3);
  }
  all() {
    this.ids.forEach((id) => (this.feeds[id].draw(this.t), this.paint(id)));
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
        this.paint(id);
        this.dirty = Math.max(0, (this.dirty || 0) - 1);
      }
    };
    this.raf = requestAnimationFrame(loop);
  }
}
