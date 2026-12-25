// The opening picture: one stall, drawn on the left of the handle and built on the right of it.
// The name is drawn live on both, through the same camera as the picture.
import * as T from '../vendor/three.module.min.js';
import { live, onLive } from './live.js';
import { trace, fit } from './letters.js';
import { $, calmer } from './ui.js';
import { clamp, smooth, lerp } from './stage.js';

export const CAM = { x: 6.75, y: 1.62, z: 15.6, yaw: 0.33, fov: 33, sx: -0.45, sy: 0.105 };
export const PIC = 16 / 9;
// clip = projection × view for the picture itself (x and y from -1 to 1 across the picture)
export function pictureMatrix() {
  const f = 1 / Math.tan((CAM.fov * Math.PI) / 360);
  const P = new T.Matrix4().set(f / PIC, 0, (2 * CAM.sx) / PIC, 0, 0, f, 2 * CAM.sy, 0, 0, 0, -1, -0.6, 0, 0, -1, 0);
  const V = new T.Matrix4().makeRotationY(CAM.yaw).setPosition(CAM.x, CAM.y, CAM.z).invert();
  return P.multiply(V);
}

export function hero(names) {
  const pic = $('pic');
  const box = $('shot');
  const M = pictureMatrix();
  const v = new T.Vector4();
  const place = { x: 0, y: 0, w: 1, h: 1 };
  const at = (m, x, y, z) => {
    v.set(x, y, z, 1).applyMatrix4(m).applyMatrix4(M);
    return [((v.x / v.w + 1) / 2) * place.w, ((1 - v.y / v.w) / 2) * place.h];
  };
  const layers = [$('nreal'), $('ndraw')];
  function draw() {
    const k = Math.min(2, devicePixelRatio || 1);
    layers.forEach((c, drawing) => {
      c.width = Math.round(place.w * k);
      c.height = Math.round(place.h * k);
      const x = c.getContext('2d');
      x.scale(k, k);
      for (const n of names) {
        // sides that this camera cannot see
        if (n.ry < -1 || n.ry > 3) continue;
        const text = n.one ? [...live.brand][0].toUpperCase() : live.brand;
        const t = trace(text);
        const s = fit(text, n.w, n.h);
        const up = (n.h - s * 0.74) / 2;
        const m = new T.Matrix4().makeRotationY(n.ry).setPosition(...n.at);
        const path = (z, grow = 0) => {
          x.beginPath();
          for (const p of t.loops) {
            p.forEach(([a, b], i) => {
              const q = at(m, a * s - (t.w * s) / 2, b * s + up + grow, z);
              i ? x.lineTo(...q) : x.moveTo(...q);
            });
            x.closePath();
          }
        };
        if (drawing) {
          path(n.deep);
          x.strokeStyle = '#193175';
          x.lineWidth = n.h > 0.3 ? 1.5 : 1;
          x.stroke();
          continue;
        }
        const white = n.mat === 'letterW';
        const c0 = new T.Color(white ? '#ffffff' : live.colour);
        const side = '#' + c0.clone().multiplyScalar(white ? 0.62 : 0.45).getHexString();
        x.save();
        x.shadowColor = white ? 'rgba(255,255,255,.55)' : 'rgba(40,20,10,.4)';
        x.shadowBlur = (white ? 0.012 : 0.006) * place.w;
        x.shadowOffsetY = white ? 0 : 0.0016 * place.w;
        path(0);
        x.fillStyle = side;
        x.fill('evenodd');
        x.restore();
        const steps = Math.max(2, Math.round(n.deep / 0.008));
        for (let i = 0; i < steps; i++) path((n.deep * i) / steps), (x.fillStyle = side), x.fill('evenodd');
        path(n.deep);
        x.fillStyle = '#' + c0.getHexString();
        x.fill('evenodd');
      }
    });
  }
  function paint() {
    $('tint').style.backgroundColor = live.colour;
    draw();
  }
  onLive(paint);

  let cut = 1;
  let want = 0;
  let held = false;
  const narrow = () => box.clientWidth / box.clientHeight < 1;
  const rest = () => (narrow() ? 0.5 : 0.655);
  const least = () => (narrow() ? 0.04 : Math.min(0.62, ($('hero').offsetLeft + $('hero').offsetWidth + 24) / box.clientWidth));
  const line = $('cut');
  const show = () => {
    const x = cut * box.clientWidth;
    $('paper').style.clipPath = `inset(0 ${Math.max(0, box.clientWidth - x)}px 0 0)`;
    line.style.transform = `translateX(${x}px)`;
    line.setAttribute('aria-valuenow', Math.round(cut * 100));
  };
  function size() {
    const W = box.clientWidth;
    const H = box.clientHeight;
    // the stall sits right of the middle: keep it in view when the picture is cropped
    const tall = narrow();
    const h = tall ? Math.min(H, (W / 0.66) * (9 / 16)) : Math.max(H, W / PIC);
    place.w = h * PIC;
    place.h = h;
    place.x = tall ? W / 2 - 0.655 * place.w : Math.min(0, Math.max(W - place.w, W - place.w));
    place.y = tall ? H - h : (H - h) * 0.42;
    for (const p of document.querySelectorAll('.pic')) p.style.cssText = `left:${place.x}px;top:${place.y}px;width:${place.w}px;height:${place.h}px`;
    if (!held) cut = want ? rest() : cut;
    draw();
    show();
  }
  new ResizeObserver(size).observe(box);
  size();

  // opening move: the drawing is complete, then the built stall is uncovered
  const run = (to, ms, done) => {
    const from = cut;
    const t0 = performance.now();
    const step = (now) => {
      if (held) return;
      const k = clamp((now - t0) / ms);
      cut = lerp(from, to, smooth(k));
      show();
      k < 1 ? requestAnimationFrame(step) : done?.();
    };
    requestAnimationFrame(step);
  };
  want = 1;
  if (calmer) (cut = rest()), show();
  else setTimeout(() => run(narrow() ? 0.2 : least(), 1500, () => run(rest(), 900)), 500);

  const move = (e) => {
    const r = box.getBoundingClientRect();
    cut = clamp((e.clientX - r.left) / r.width, least(), 0.995);
    show();
  };
  line.addEventListener('pointerdown', (e) => {
    held = true;
    line.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  line.addEventListener('pointermove', (e) => line.hasPointerCapture(e.pointerId) && move(e));
  line.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -0.04, ArrowRight: 0.04, Home: -1, End: 1 }[e.key];
    if (!d) return;
    e.preventDefault();
    held = true;
    cut = clamp(cut + d, least(), 0.995);
    show();
  });
  paint();
  return {
    place,
    // scrolling pulls the drawing over the whole picture
    scroll(k) {
      const x = lerp(cut, 1, smooth(k)) * box.clientWidth;
      $('paper').style.clipPath = `inset(0 ${Math.max(0, box.clientWidth - x)}px 0 0)`;
      line.style.transform = `translateX(${x}px)`;
      line.style.opacity = 1 - smooth(k * 1.6 - 0.5);
    },
    pic,
  };
}
