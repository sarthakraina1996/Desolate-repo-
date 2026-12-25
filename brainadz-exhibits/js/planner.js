// The stall planner: size, open sides, type and contents, live in 3D.
import * as T from '../vendor/three.module.min.js';
import { Stage, lerp, damp, clamp, calm } from './stage.js';
import { buildStall, renderLooks, lineUniforms } from './stall.js';
import { live, onLive } from './live.js';
import { $, press } from './ui.js';
import { ask } from './enquiry.js';
import { alike, card } from './projects.js';

const KIND = { custom: 'Custom', double: 'Double-decker', pavilion: 'Pavilion' };
export const plan = { w: 9, d: 6, open: 3, kind: 'custom', look: 2 };
let api = null;

function read() {
  plan.w = +$('pw').value;
  plan.d = +$('pd').value;
  $('pwo').textContent = plan.w + ' m';
  $('pdo').textContent = plan.d + ' m';
  $('parea').textContent = plan.w * plan.d + ' m²';
  $('psides').textContent = plan.open === 1 ? 'front open' : plan.open === 4 ? 'open all round' : `${plan.open} sides open`;
  press($('popen'), (b) => +b.dataset.v === plan.open);
  press($('pkind'), (b) => b.dataset.v === plan.kind);
  press($('plook'), (b) => +b.dataset.v === plan.look);
  $('pinside').hidden = plan.kind === 'pavilion';
  const notes = [];
  if (plan.kind === 'double' && (plan.w < 6 || plan.d < 5)) notes.push('A second floor needs about 6 × 5 m or more, so this one is drawn at that size.');
  if (plan.kind === 'pavilion' && plan.w * plan.d < 60) notes.push('A pavilion with several booths starts at around 60 m², so this one is drawn larger.');
  if (plan.kind === 'custom' && $('proom').checked && (plan.w < 6 || plan.d < 4.5)) notes.push('A closed meeting room fits from about 6 × 5 m.');
  $('pnote').textContent = notes.join(' ');
}
const opts = () => {
  const o = { w: plan.w, d: plan.d, open: plan.open, kind: plan.kind, room: $('proom').checked, led: $('pled').checked, plinths: $('pprod').checked ? Math.min(6, 1 + Math.floor(plan.d / 2)) : 0, tables: $('pseat').checked ? Math.min(6, Math.floor(plan.w / 3)) : 0, brand: live.brand, colour: live.colour };
  if (o.kind === 'double') (o.w = Math.max(6, o.w)), (o.d = Math.max(5, o.d));
  if (o.kind === 'pavilion') (o.w = Math.max(10, o.w)), (o.d = Math.max(6, o.d));
  return o;
};
let timer;
function nearby() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const list = alike(plan.w * plan.d, 3);
    $('nearh').textContent = `Real stalls close to ${plan.w * plan.d} m²`;
    $('nearbox').replaceChildren(...list.map((p) => card(p, () => list)));
  }, 250);
}
// controls work with or without the 3D view
export function planControls() {
  const change = () => (read(), api?.rebuild(), nearby());
  for (const i of ['pw', 'pd']) $(i).addEventListener('input', change);
  for (const i of ['proom', 'pled', 'pprod', 'pseat']) $(i).addEventListener('change', change);
  const pick = (id, key, num) => $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    plan[key] = num ? +b.dataset.v : b.dataset.v;
    key === 'look' ? read() : change();
  });
  pick('popen', 'open', true), pick('pkind', 'kind'), pick('plook', 'look', true);
  $('pform').addEventListener('submit', (e) => e.preventDefault());
  $('psend').onclick = () => {
    const inside = plan.kind === 'pavilion' ? [] : [['proom', 'meeting room'], ['pled', 'LED wall'], ['pprod', 'product plinths'], ['pseat', 'seating']].filter(([i]) => $(i).checked).map((a) => a[1]);
    ask({ title: `${KIND[plan.kind]} stall, ${plan.w} × ${plan.d} m`, text: [`${plan.w * plan.d} m²`, $('psides').textContent, ...inside].join(', ') + (live.typed ? `. Name: ${live.brand}` : ''), size: `${plan.w} × ${plan.d} m` });
  };
  read();
  nearby();
}

export function planner() {
  const st = new Stage($('c-plan'), { fov: 26, floor: 0.24, dpr: 1.6 });
  st.key.position.set(-6, 12, 9);
  let S = null;
  let size = { w: 9, d: 6, h: 5 };
  const cam = { yaw: 0.6, r: 26, y: 2, to: 0.6, want: 26, wy: 2 };
  let cut = 1;
  let idle = 0;
  function make() {
    S?.dispose();
    S = buildStall(opts());
    st.scene.add(S.root);
    S.lights(0.5, 0.9);
    size = { w: S.size.w, d: S.size.d, h: Math.max(S.size.wallH, S.opt.kind === 'custom' && S.opt.w >= 4.5 ? S.size.th : S.size.ringY + S.size.ringH) };
    st.shadowBox(Math.max(size.w, size.d) * 0.85 + 2);
    st.key.shadow.camera.far = 60;
    st.key.shadow.camera.updateProjectionMatrix();
    frame();
  }
  const frame = () => {
    const across = Math.hypot(size.w, size.d) * 0.96 + 1.4;
    const f = Math.tan((13 * Math.PI) / 180) * 2;
    cam.want = Math.max(across / (f * (st.w / st.h)), (size.h + size.d * 0.35 + 2) / f) + size.d * 0.3;
    cam.wy = size.h * 0.42;
  };
  st.onresize = frame;
  let wait;
  api = { rebuild: () => (clearTimeout(wait), (wait = setTimeout(() => (make(), !st.raf && st.visible && st.render()), 60))) };
  make();
  cam.r = cam.want;
  cam.y = cam.wy;
  onLive((v) => (S.setBrand(v.brand), S.setColour(v.colour)));

  const plane = new T.Plane(new T.Vector3(1, 0, 0), 0);
  st.frame = (dt, t) => {
    cut = calm ? plan.look / 2 : lerp(cut, plan.look / 2, damp(dt, 4));
    idle += dt;
    if (!drag && !calm && idle > 3) cam.to += Math.sin(t * 0.16) * dt * 0.035;
    cam.yaw = lerp(cam.yaw, cam.to, damp(dt, 9));
    cam.r = lerp(cam.r, cam.want, damp(dt, 6));
    cam.y = lerp(cam.y, cam.wy, damp(dt, 6));
    const pitch = 0.24;
    st.camera.position.set(Math.sin(cam.yaw) * Math.cos(pitch) * cam.r, cam.y + Math.sin(pitch) * cam.r, Math.cos(cam.yaw) * Math.cos(pitch) * cam.r);
    st.camera.lookAt(0, cam.y, 0);
    // the line between drawing and stall runs away from the viewer
    const n = new T.Vector3(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw));
    const reach = Math.hypot(size.w, size.d) / 2 + 0.6;
    plane.normal.copy(n);
    plane.constant = cut < 0.004 ? -99 : lerp(-reach, reach, clamp(cut));
    clock += dt;
    if (clock > 0.12 && cut > 0.05 && !calm) (clock = 0), S.paint(t);
  };
  let clock = 0;
  st.render = () => {
    lineUniforms.reveal.value = 1;
    lineUniforms.width.value = 1.5;
    lineUniforms.alpha.value = 1;
    renderLooks(st, { plane, other: cut > 0.997 ? null : 'draw' });
  };
  let drag = null;
  const cv = $('c-plan');
  cv.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, from: cam.to };
    try { cv.setPointerCapture(e.pointerId); } catch {}
  });
  cv.addEventListener('pointermove', (e) => drag && ((cam.to = drag.from - (e.clientX - drag.x) * 0.008), (idle = 0)));
  for (const e of ['pointerup', 'pointercancel']) cv.addEventListener(e, () => (drag = null));
  return st;
}
