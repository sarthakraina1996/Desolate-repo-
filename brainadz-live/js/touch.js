// A touch sensor you can feel: electrodes, charge, and the two readings that make a point.
import { calm, lerp } from './stage.js';
import { $, el } from './ui.js';

export function touch() {
  const cv = $('c-touch');
  const c = cv.getContext('2d');
  const COLS = 14;
  const ROWS = 11;
  let w = 0;
  let h = 0;
  let k = 1;
  const heat = new Float32Array(COLS * ROWS);
  const pts = new Map();
  const drops = [];
  let used = false;
  let on = false;
  let raf = 0;
  const steps = [...$('tsteps').children];
  const size = () => {
    const r = cv.getBoundingClientRect();
    k = Math.min(2, devicePixelRatio || 1);
    w = r.width;
    h = r.height;
    cv.width = Math.round(w * k);
    cv.height = Math.round(h * k);
  };
  const M = 0.13; // margin for the readings
  const at = (e) => {
    const r = cv.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  cv.addEventListener('pointerdown', (e) => {
    used = true;
    cv.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { p: at(e), down: true });
    drops.push({ p: at(e), t: performance.now() });
  });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || pts.has(e.pointerId)) {
      used = true;
      pts.set(e.pointerId, { p: at(e), down: e.buttons > 0 });
    }
  });
  const off = (e) => pts.delete(e.pointerId);
  for (const n of ['pointerleave', 'pointercancel']) cv.addEventListener(n, off);
  cv.addEventListener('pointerup', (e) => (e.pointerType === 'mouse' ? pts.set(e.pointerId, { p: at(e), down: false }) : off(e)));

  function frame(now) {
    raf = 0;
    if (!on) return;
    const t = now / 1000;
    const L = w * M;
    const T0 = 18;
    const R = w - 18;
    const B = h - h * M;
    const cw = (R - L) / COLS;
    const ch = (B - T0) / ROWS;
    const list = [...pts.values()];
    if (!used && !calm) list.push({ p: [L + (R - L) * (0.5 + Math.cos(t * 0.7) * 0.32), T0 + (B - T0) * (0.5 + Math.sin(t * 1.1) * 0.3)], down: true, ghost: true });
    else if (!used) list.push({ p: [L + (R - L) * 0.62, T0 + (B - T0) * 0.4], down: true, ghost: true });
    const inside = list.filter(({ p }) => p[0] > L && p[0] < R && p[1] > T0 && p[1] < B);
    for (let j = 0; j < ROWS; j++)
      for (let i = 0; i < COLS; i++) {
        let v = 0;
        for (const q of inside) {
          const d = Math.hypot(L + (i + 0.5) * cw - q.p[0], T0 + (j + 0.5) * ch - q.p[1]) / cw;
          v = Math.max(v, Math.exp(-d * d * 0.42) * (q.down ? 1 : 0.62));
        }
        heat[j * COLS + i] = lerp(heat[j * COLS + i], v, 0.28);
      }
    c.setTransform(k, 0, 0, k, 0, 0);
    c.fillStyle = '#101a3a';
    c.fillRect(0, 0, w, h);
    const dia = (x, y, rx, ry) => {
      c.beginPath();
      c.moveTo(x, y - ry);
      c.lineTo(x + rx, y);
      c.lineTo(x, y + ry);
      c.lineTo(x - rx, y);
      c.closePath();
    };
    c.lineWidth = 1.5;
    c.strokeStyle = '#3e5196';
    for (let i = 0; i < COLS; i++) {
      c.beginPath();
      c.moveTo(L + (i + 0.5) * cw, T0);
      c.lineTo(L + (i + 0.5) * cw, B + 8);
      c.stroke();
    }
    c.strokeStyle = '#6a3b56';
    for (let j = 0; j < ROWS; j++) {
      c.beginPath();
      c.moveTo(L - 8, T0 + (j + 0.5) * ch);
      c.lineTo(R, T0 + (j + 0.5) * ch);
      c.stroke();
    }
    for (let j = 0; j < ROWS; j++)
      for (let i = 0; i < COLS; i++) {
        const v = heat[j * COLS + i];
        const x = L + (i + 0.5) * cw;
        const y = T0 + (j + 0.5) * ch;
        const g = 1 + v * 0.18;
        c.fillStyle = `rgb(${lerp(36, 255, v)},${lerp(52, 92, v)},${lerp(112, 74, v)})`;
        dia(x, y, cw * 0.4 * g, ch * 0.4 * g);
        c.fill();
        if (i < COLS - 1 && j < ROWS - 1) {
          const u = (v + heat[(j + 1) * COLS + i + 1]) / 2;
          c.strokeStyle = `rgb(${lerp(70, 255, u)},${lerp(92, 190, u)},${lerp(170, 120, u)})`;
          dia(x + cw / 2, y + ch / 2, cw * 0.36, ch * 0.36);
          c.stroke();
        }
      }
    // readings
    for (let i = 0; i < COLS; i++) {
      let m = 0;
      for (let j = 0; j < ROWS; j++) m = Math.max(m, heat[j * COLS + i]);
      c.fillStyle = m > 0.5 ? '#ff5c4a' : '#7f93dd';
      const bh = 4 + m * (h * M - 30);
      c.beginPath();
      c.roundRect(L + (i + 0.5) * cw - cw * 0.28, B + 14, cw * 0.56, bh, 4);
      c.fill();
    }
    for (let j = 0; j < ROWS; j++) {
      let m = 0;
      for (let i = 0; i < COLS; i++) m = Math.max(m, heat[j * COLS + i]);
      c.fillStyle = m > 0.5 ? '#ff5c4a' : '#7f93dd';
      const bw = 4 + m * (L - 34);
      c.beginPath();
      c.roundRect(L - 14 - bw, T0 + (j + 0.5) * ch - ch * 0.28, bw, ch * 0.56, 4);
      c.fill();
    }
    for (const q of inside) {
      c.strokeStyle = '#ffffff';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(q.p[0], q.p[1], q.down ? cw * 0.75 : cw * 0.95, 0, 7);
      c.stroke();
      const X = Math.round(((q.p[0] - L) / (R - L)) * 1080);
      const Y = Math.round(((q.p[1] - T0) / (B - T0)) * 1920);
      q.xy = [X, Y];
      c.font = '700 17px "Inter Variable", sans-serif';
      const s = `${X}, ${Y}`;
      const tw = c.measureText(s).width + 20;
      const bx = Math.min(R - tw, q.p[0] + cw * 0.9);
      const by = Math.max(T0 + 6, q.p[1] - cw * 1.5);
      c.fillStyle = '#fff';
      c.beginPath();
      c.roundRect(bx, by, tw, 30, 15);
      c.fill();
      c.fillStyle = '#17181c';
      c.textBaseline = 'middle';
      c.fillText(s, bx + 10, by + 16);
    }
    for (let i = drops.length - 1; i >= 0; i--) {
      const a = (now - drops[i].t) / 700;
      if (a > 1) {
        drops.splice(i, 1);
        continue;
      }
      c.strokeStyle = `rgba(255,255,255,${1 - a})`;
      c.lineWidth = 4 * (1 - a) + 0.5;
      c.beginPath();
      c.arc(...drops[i].p, 20 + a * 130, 0, 7);
      c.stroke();
    }
    const q = inside[0];
    $('tread').textContent = q ? (inside.length > 1 ? `${inside.length} touches at once` : `x ${q.xy[0]}, y ${q.xy[1]}`) : 'No touch';
    const pressed = inside.some((x) => x.down && !x.ghost);
    steps[0].classList.toggle('on', !!q);
    steps[1].classList.toggle('on', !!q);
    steps[2].classList.toggle('on', pressed || (!!q && !used));
    raf = requestAnimationFrame(frame);
  }
  new ResizeObserver(size).observe(cv);
  new IntersectionObserver(([e]) => {
    on = e.isIntersecting;
    if (on && !raf) raf = requestAnimationFrame(frame);
  }).observe(cv);
}
