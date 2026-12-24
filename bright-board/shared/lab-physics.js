// Physics experiments: floating, movement, force, turning, springs and coils.
import { n1, q, BLUE, RED, INK, GREEN, SOFT, L, T, DASH, arrow, curve, range, pick, box, dot, shape, clamp, mix, axes } from './sim-draw.js';

const G = 9.81;

// ---------- floating and sinking ----------
const SOLIDS = { cork: 0.24, pine: 0.5, ice: 0.917, candle: 0.93, aluminium: 2.7, iron: 7.87, gold: 19.3 }, LIQUIDS = { 'cooking oil': 0.92, water: 1, 'sea water': 1.025, mercury: 13.6 };
export const floats = ({ solid, liquid, size }) => { const d = SOLIDS[solid], f = LIQUIDS[liquid], V = size ** 3, under = Math.min(1, d / f), weight = (d * V * G) / 1000, up = (f * V * under * G) / 1000; return { d, f, V, under, weight, up, sinks: d > f }; };
const floating = {
  id: 'floating', name: 'Floating and sinking', subject: 'Class 9 gravitation', note: 'Usual densities. The block is solid and stands upright.',
  params: [pick('solid', 'Block', Object.keys(SOLIDS), 'pine'), pick('liquid', 'Liquid', Object.keys(LIQUIDS), 'water'), range('size', 'Side of the cube', 2, 12, 0.5, 'cm', 8)],
  read(p) { const r = floats(p); return [['It', r.sinks ? 'Sinks' : 'Floats'], ['Below the surface', q(r.under * 100, '%', 0)], ['Weight', q(r.weight, 'N', 2)], ['Push of the liquid', q(r.up, 'N', 2)]]; },
  asks: [
    ['How much of an iceberg is under the sea?', 'About nine tenths: the density of ice divided by that of sea water.', { solid: 'ice', liquid: 'sea water' }],
    ['Can iron float?', 'Yes, on mercury, which is denser. An iron ship floats on water because of the air inside it.', { solid: 'iron', liquid: 'mercury' }],
    ['Does a bigger block float differently?', 'No. The same share of it is under the surface, because both forces grow together.', { solid: 'pine', liquid: 'water', size: 12 }],
  ],
  draw(p) {
    const r = floats(p), a = p.size * 17, top = 250, y = r.sinks ? 530 - a : top + a * r.under - a, colour = { cork: '#d9b382', pine: '#e2bd7e', ice: '#dcefff', candle: '#f6efdc', aluminium: '#c3cad5', iron: '#7f858f', gold: '#e8bf3a' }[p.solid], wet = { 'cooking oil': '#f4dd8c', water: '#a9d0f5', 'sea water': '#8fc3dd', mercury: '#b9c0cb' }[p.liquid], x = 360 - a / 2, cy = y + a / 2, k = 150 / Math.max(r.weight, r.up);
    let s = `<rect x="70" y="${top}" width="580" height="282" fill="${wet}"/>` + box(x, y, a, a, colour, mix(colour, '#20304f', 0.5), 3, 4) + `<rect x="70" y="${top}" width="580" height="282" fill="${wet}" opacity="0.35"/>` + shape('M66 190V532H654V190', 'none', '#7d8fb0', 5);
    s += arrow(340, cy, 340, cy + r.weight * k, RED, 7) + T(326, cy + r.weight * k - 4, 'Weight', RED, 20, 'end') + arrow(380, cy, 380, cy - r.up * k, BLUE, 7) + T(396, cy - r.up * k + 18, 'Push of the liquid', BLUE, 20, 'start');
    s += T(820, 90, 'Density (g/cm³)', INK, 20) + [[p.solid, r.d, colour], [p.liquid, r.f, wet]].map(([n, d, c], i) => box(730 + i * 100, 500 - clamp((d / Math.max(r.d, r.f)) * 340, 4, 340), 76, clamp((d / Math.max(r.d, r.f)) * 340, 4, 340), c, INK, 2, 3) + T(768 + i * 100, 490 - clamp((d / Math.max(r.d, r.f)) * 340, 4, 340), q(d, '', 3), INK, 20) + T(768 + i * 100, 528, n, INK, 16)).join('');
    return s + T(360, 578, r.sinks ? 'It sinks: it is denser than the liquid' : `It floats with ${Math.round(r.under * 100)}% under the surface`, GREEN, 22);
  },
};

// ---------- motion graphs ----------
const motionAt = (p, t) => ({ x: p.u * t + 0.5 * p.a * t * t, v: p.u + p.a * t });
const motion = {
  id: 'motion', name: 'Motion graphs', subject: 'Class 9 motion', note: 'Constant acceleration, for 10 seconds.', moving: true, loop: () => 10,
  params: [range('u', 'Starting speed', -10, 10, 0.5, 'm/s', 2), range('a', 'Acceleration', -3, 3, 0.1, 'm/s²', 1)],
  read(p, t) { const m = motionAt(p, t || 0); return [['Time', q(t || 0, 's', 1)], ['Distance from the start', q(m.x, 'm', 1)], ['Velocity', q(m.v, 'm/s', 1)], ['Acceleration', q(p.a, 'm/s²', 1)]]; },
  asks: [['What does the slope of the velocity graph show?', 'The acceleration. The area under it is the distance moved from the start.', { u: 0, a: 1.5 }], ['Can the velocity be zero while it is accelerating?', 'Yes, at the moment it turns round. A ball at the top of its flight does this.', { u: 8, a: -2 }], ['What do the graphs look like at a steady speed?', 'Position is a straight slope, velocity is level and acceleration is zero.', { u: 5, a: 0 }]],
  draw(p, t) {
    const m = motionAt(p, t), ts = Array.from({ length: 101 }, (_, i) => i / 10), xs = ts.map((v) => motionAt(p, v).x), span = Math.max(10, ...xs.map(Math.abs)), nice = [10, 20, 50, 100, 200, 300].find((v) => v >= span) || 300, X = 500 + (m.x / nice) * 440;
    let s = L(40, 130, 960, 130, '#5b6a86', 6) + [-1, -0.5, 0, 0.5, 1].map((k) => L(500 + k * 440, 130, 500 + k * 440, 142, INK, 2) + T(500 + k * 440, 164, `${q(k * nice, 'm', 0)}`, INK, 16)).join('');
    s += box(X - 46, 78, 92, 34, BLUE, INK, 2, 8) + shape(`M${n1(X - 24)} 78L${n1(X - 12)} 56H${n1(X + 14)}L${n1(X + 28)} 78Z`, '#dbe5fb', INK, 2) + dot(X - 26, 116, 13, INK, '#fff', 3) + dot(X + 26, 116, 13, INK, '#fff', 3) + (Math.abs(m.v) > 0.05 ? arrow(X, 34, X + clamp(m.v * 9, -200, 200), 34, GREEN, 6) : '');
    const vTop = Math.max(10, Math.ceil(Math.max(Math.abs(p.u), Math.abs(p.u + 10 * p.a)) / 10) * 10), graphs = [['Position (m)', nice, (v) => motionAt(p, v).x, BLUE], ['Velocity (m/s)', vTop, (v) => motionAt(p, v).v, GREEN], ['Acceleration (m/s²)', 3, () => p.a, RED]];
    graphs.forEach(([name, top, f, c], i) => { const g = axes({ x: 74 + i * 322, y: 232, w: 230, h: 260, xMax: 10, yMin: -top, yMax: top, xs: [0, 5, 10], ys: [-top, 0, top], xName: 'Time (s)', yName: name }); s += g.svg + L(...g.at(0, 0), ...g.at(10, 0), SOFT, 2) + curve(ts.map((v) => g.at(v, f(v))), mix(c, '#ffffff', 0.65), 4) + (t > 0.1 ? curve(ts.filter((v) => v <= t).map((v) => g.at(v, f(v))), c, 5) : '') + dot(...g.at(t, f(t)), 8, c, '#fff', 3); });
    return s;
  },
};

// ---------- a trolley pulled by a force ----------
export const pulled = ({ pull, mass, mu }) => { const most = mu * mass * G, still = pull <= most, rub = still ? pull : most; return { most, still, rub, net: pull - rub, a: still ? 0 : (pull - most) / mass }; };
const force = {
  id: 'force', name: 'Force and acceleration', subject: 'Class 9 and 11', note: 'The same friction coefficient is used at rest and when moving. No air drag.', moving: true, loop: (p) => { const a = pulled(p).a; return a ? Math.min(8, Math.sqrt(2 * 12 / a)) : 4; },
  params: [range('pull', 'Pull', 0, 60, 1, 'N', 30), range('mass', 'Mass', 1, 10, 0.5, 'kg', 4), range('mu', 'Friction', 0, 0.8, 0.05, '', 0.2)],
  read(p, t) { const r = pulled(p); return [['Friction', q(r.rub, 'N', 1)], ['Net force', q(r.net, 'N', 1)], ['Acceleration', q(r.a, 'm/s²', 2)], ['Speed now', q(r.a * (t || 0), 'm/s', 1)]]; },
  asks: [['Double the mass with the same pull and no friction. What happens?', 'The acceleration is halved: a = F ÷ m.', { pull: 30, mass: 8, mu: 0 }], ['Why does a small pull not move it?', 'Friction grows to match the pull, up to its largest value. The net force stays zero.', { pull: 10, mass: 5, mu: 0.4 }], ['If the net force is zero, must it be at rest?', 'No. It may also move at a steady speed. This is Newton’s first law.', { pull: 0, mass: 4, mu: 0 }]],
  draw(p, t) {
    const r = pulled(p), d = 0.5 * r.a * t * t, x = 130 + Math.min(12, d) * 45, h = 60 + p.mass * 11, w = 130, y = 400 - h, k = 4.2;
    let s = `<rect x="0" y="400" width="1000" height="24" fill="${mix('#dfe6f1', '#b28a5c', p.mu)}"/>` + Array.from({ length: Math.round(p.mu * 100) }, (_, i) => shape(`M${n1(10 + i * (980 / Math.max(1, Math.round(p.mu * 100))))} 402l6 -7l6 7`, 'none', '#8a6a45', 2)).join('') + Array.from({ length: 13 }, (_, i) => L(130 + i * 45, 424, 130 + i * 45, 436, INK, 2) + T(130 + i * 45, 460, String(i), INK, 16)).join('') + T(716, 460, 'metres', INK, 16, 'start');
    s += box(x, y, w, h, '#dbe5fb', BLUE, 4, 6) + T(x + w / 2, y + h / 2 + 8, q(p.mass, 'kg', 1), INK, 24);
    if (p.pull) s += arrow(x + w, y + h / 2, x + w + 16 + p.pull * k, y + h / 2, GREEN, 8) + T(x + w + 16, y + h / 2 - 20, `Pull ${q(p.pull, 'N', 0)}`, GREEN, 20, 'start');
    if (r.rub > 0.05) s += arrow(x, 388, x - 12 - r.rub * k * 0.6, 388, RED, 7) + T(Math.max(10, x - 14), 366, `Friction ${q(r.rub, 'N', 1)}`, RED, 19, Math.max(10, x - 14) < 180 ? 'start' : 'end');
    s += T(500, 80, r.still ? (p.pull ? 'The pull and the friction cancel: it stays still' : 'No pull, so nothing changes') : `Net force ${q(r.net, 'N', 1)} = ${q(p.mass, 'kg', 1)} × ${q(r.a, 'm/s²', 2)}`, INK, 26);
    return s + T(500, 540, `Time ${q(t, 's', 1)}  ·  Moved ${q(d, 'm', 1)}  ·  Speed ${q(r.a * t, 'm/s', 1)}`, INK, 21);
  },
};

// ---------- a lever ----------
export const lever = ({ m1, d1, m2, d2 }) => { const a = m1 * G * d1, b = m2 * G * d2; return { left: a, right: b, turns: Math.abs(a - b) < 0.02 * G ? 'level' : a > b ? 'left' : 'right', need: (m1 * d1) / m2 }; };
const balanceBeam = {
  id: 'lever', name: 'Lever and moments', subject: 'Class 8 and 11', note: 'The beam itself is balanced at the pivot. Drag a weight along it.',
  params: [range('m1', 'Left weight', 0.5, 10, 0.5, 'kg', 4), range('d1', 'Its distance', 0.2, 2, 0.05, 'm', 1), range('m2', 'Right weight', 0.5, 10, 0.5, 'kg', 2), range('d2', 'Its distance', 0.2, 2, 0.05, 'm', 1.5)],
  read(p) { const r = lever(p); return [['Turning left', q(r.left, 'N m', 1)], ['Turning right', q(r.right, 'N m', 1)], ['The beam', r.turns === 'level' ? 'Balances' : `Tips to the ${r.turns}`], ['To balance, right weight at', r.need <= 2 ? q(r.need, 'm', 2) : 'Not on this beam']]; },
  asks: [['A 40 kg child sits 1 m from the pivot. Where must a 20 kg child sit?', '2 m away. Half the weight needs twice the distance. This beam shows it with 4 kg and 2 kg.', { m1: 4, d1: 1, m2: 2, d2: 2 }], ['Why is a door handle far from the hinge?', 'The same push then turns the door more.', { m1: 2, d1: 0.5, m2: 2, d2: 2 }]],
  drag: (p, x) => (x < 500 ? { d1: (500 - x) / 215 } : { d2: (x - 500) / 215 }),
  draw(p) {
    const r = lever(p), a = r.turns === 'level' ? 0 : clamp((r.right - r.left) / 12, -1, 1) * 9 || (r.turns === 'left' ? -2 : 2), side = (d, m, sgn, c) => { const s = 42 + m * 8, x = 500 + sgn * d * 215; return box(x - s / 2, 288 - s, s, s, c, mix(c, '#101c36', 0.5), 3, 6) + T(x, 288 - s / 2 + 7, q(m, 'kg', 1), '#fff', 19) + L(500, 334, x, 334, INK, 2, DASH) + T((500 + x) / 2, 358, q(d, 'm', 2), INK, 18); };
    let s = `<g transform="rotate(${n1(a)} 500 300)">` + box(52, 288, 896, 24, '#e2bd7e', '#a5793c', 3, 4) + Array.from({ length: 9 }, (_, i) => (i === 4 ? '' : L(70 + i * 107.5, 290, 70 + i * 107.5, 302, '#7a5626', 2))).join('') + side(p.d1, p.m1, -1, BLUE) + side(p.d2, p.m2, 1, RED) + '</g>';
    s += shape('M500 312L446 440H554Z', '#5b6a86', INK, 3) + L(300, 442, 700, 442, INK, 6);
    return s + T(250, 520, `${q(p.m1 * G, 'N', 1)} × ${q(p.d1, 'm', 2)} = ${q(r.left, 'N m', 1)}`, BLUE, 24) + T(750, 520, `${q(p.m2 * G, 'N', 1)} × ${q(p.d2, 'm', 2)} = ${q(r.right, 'N m', 1)}`, RED, 24) + T(500, 580, r.turns === 'level' ? 'Balanced' : `Tips to the ${r.turns}`, GREEN, 24);
  },
};

// ---------- a spring ----------
export const springAt = (p, t) => { const w = Math.sqrt(p.k / p.mass), rest = (p.mass * G) / p.k; return { rest, period: (2 * Math.PI) / w, x: rest + p.pull * Math.cos(w * t), v: -p.pull * w * Math.sin(w * t) }; };
const spring = {
  id: 'spring', name: 'Spring and bouncing weight', subject: 'Class 11 oscillations', note: 'A light spring that never stretches too far, with no air drag.', moving: true, loop: (p) => springAt(p, 0).period * 3,
  params: [range('mass', 'Weight', 0.1, 1, 0.05, 'kg', 0.5), range('k', 'Stiffness', 15, 100, 1, 'N/m', 40), range('pull', 'Pulled down by', 0, 0.06, 0.005, 'm', 0.05)],
  read(p, t) { const s = springAt(p, t || 0); return [['Stretch at rest', q(s.rest * 100, 'cm', 1)], ['Stretch now', q(s.x * 100, 'cm', 1)], ['One bounce takes', q(s.period, 's', 2)]]; },
  asks: [['Hang twice the weight at rest. How far does the spring stretch?', 'Twice as far. This is Hooke’s law.', { mass: 1, k: 40, pull: 0 }], ['Does a bigger pull make each bounce take longer?', 'No. The time depends on the weight and the stiffness only.', { mass: 0.5, k: 40, pull: 0.06 }]],
  draw(p, t) {
    const s = springAt(p, t), Y = (x) => 150 + x * 420, y = Y(s.x), coils = 11, pts = Array.from({ length: coils * 2 + 1 }, (_, i) => [300 + (i === 0 || i === coils * 2 ? 0 : i % 2 ? 34 : -34), 60 + ((y - 60) * i) / (coils * 2)]), z = 56 + p.mass * 44;
    let o = box(180, 36, 240, 24, '#8d99ae', '#4a5672', 3, 3) + curve(pts, INK, 5) + box(300 - z / 2, y, z, z * 0.8, BLUE, INK, 3, 6) + T(300, y + z * 0.4 + 8, q(p.mass, 'kg', 2), '#fff', 20);
    o += L(120, 150, 120, 460, INK, 3) + Array.from({ length: 8 }, (_, i) => L(108, Y(i / 10), 120, Y(i / 10), INK, 2) + T(98, Y(i / 10) + 6, String(i * 10), INK, 16, 'end')).join('') + T(92, 122, 'Stretch (cm)', INK, 16) + L(124, y, 246, y, RED, 3, DASH);
    const top = s.rest + p.pull > 0.4 ? 80 : s.rest + p.pull > 0.2 ? 40 : 20, g = axes({ x: 560, y: 90, w: 390, h: 380, xMax: 3, yMin: 0, yMax: top, xs: [0, 1, 2, 3], ys: [0, top / 4, top / 2, (top * 3) / 4, top], xName: 'Time (s)', yName: 'Stretch (cm)' }), f = (v) => g.at(v, springAt(p, v).x * 100), ts = Array.from({ length: 181 }, (_, i) => i / 60);
    return o + g.svg + L(...g.at(0, s.rest * 100), ...g.at(3, s.rest * 100), SOFT, 2, DASH) + curve(ts.map(f), '#b9c9ea', 4) + (t > 0.05 ? curve(ts.filter((v) => v <= t).map(f), BLUE, 5) : '') + (t <= 3 ? dot(...f(t), 9, RED, '#fff', 3) : '') + T(300, 578, `Pull of the spring ${q(p.k * s.x, 'N', 1)}`, GREEN, 21);
  },
};

// ---------- the field of a coil ----------
const MU0 = 4e-7 * Math.PI, CORES = { air: 1, iron: 200 };
export const coilField = ({ amps, turns, core }) => MU0 * CORES[core] * (turns / 0.2) * Math.abs(amps);
const magnet = {
  id: 'magnet', name: 'Electromagnet', subject: 'Class 10 magnetism', note: 'Field at the middle of a long coil of 20 cm. The iron core is taken as 200 times air; real iron varies and has a limit.',
  params: [range('amps', 'Current', -5, 5, 0.1, 'A', 2), range('turns', 'Turns', 20, 400, 10, '', 200), pick('core', 'Core', Object.keys(CORES), 'air')],
  acts: [['Switch the current round', (p) => ({ amps: -p.amps })], ['Switch off', () => ({ amps: 0 })]],
  read(p) { const b = coilField(p); return [['Field inside', b >= 0.1 ? q(b, 'T', 2) : q(b * 1000, 'mT', 2)], ['Next to Earth’s field', b ? `${Math.round(b / 45e-6).toLocaleString('en-IN')} times` : 'None'], ['Left end', p.amps ? (p.amps > 0 ? 'South pole' : 'North pole') : 'No pole']]; },
  asks: [['What happens when the current is turned round?', 'The poles change places, and the compass needles turn round.', { amps: -2, turns: 200, core: 'air' }], ['Name two ways to make it stronger.', 'More current, more turns, or an iron core. Any two.', { amps: 4, turns: 400, core: 'iron' }], ['Why is it useful that it can be switched off?', 'A crane in a scrap yard can pick up iron and let it go. A bell uses it too.', { amps: 0, turns: 200, core: 'iron' }]],
  draw(p) {
    const x0 = 320, x1 = 680, cy = 270, R0 = 72, sign = Math.sign(p.amps), on = Math.abs(p.amps) > 0.04, many = Math.round(clamp(p.turns / 20, 6, 20)), step = (x1 - x0) / many;
    // Field of the coil as many loops, two wires each in this section: its direction sets the lines and the needles.
    const field = (x, y) => { let bx = 0, by = 0; for (let i = 0; i < 12; i++) { const X = x0 + ((x1 - x0) * (i + 0.5)) / 12; for (const [Y, d] of [[cy - R0, 1], [cy + R0, -1]]) { const dx = x - X, dy = y - Y, r2 = Math.max(150, dx * dx + dy * dy); bx += (-d * dy) / r2; by += (d * dx) / r2; } } return [-bx * sign, -by * sign]; };
    let s = '';
    if (on) for (const off of [-54, -36, -18, 0, 18, 36, 54]) for (const dir of [1, -1]) {
      let x = 500, y = cy + off; const pts = [[x, y]];
      for (let i = 0; i < 420; i++) { const [bx, by] = field(x, y), m = Math.hypot(bx, by) || 1; x += (dir * bx * 7) / m; y += (dir * by * 7) / m; if (x < -40 || x > 1040 || y < -60 || y > 640) break; pts.push([x, y]); if (i > 60 && Math.hypot(x - 500, y - cy - off) < 9) break; if (off && i > 40 && Math.abs(x - 500) < 4 && Math.abs(y - cy) > R0) break; }
      s += curve(pts, SOFT, 2 + clamp(Math.log10(1 + coilField(p) * 1000), 0, 2.4) * 0.7);
    }
    if (p.core === 'iron') s += box(x0 - 26, cy - 40, x1 - x0 + 52, 80, '#a3abb8', '#5b6a86', 3, 6);
    for (let i = 0; i < many; i++) { const x = x0 + step * (i + 0.5); s += shape(`M${n1(x)} ${cy - R0}C${n1(x + step * 0.9)} ${cy - 30} ${n1(x + step * 0.9)} ${cy + 30} ${n1(x)} ${cy + R0}`, 'none', '#b5622a', 5) + dot(x, cy - R0, 5, '#b5622a') + dot(x, cy + R0, 5, '#b5622a'); }
    s += [[150, 130], [500, 100], [850, 130], [130, 270], [870, 270], [150, 410], [500, 440], [850, 410]].map(([x, y]) => { const [bx, by] = on ? field(x, y) : [0, -1], a = Math.atan2(by, bx), c = Math.cos(a), d = Math.sin(a); return dot(x, y, 30, '#fff', '#7d8fb0', 3) + shape(`M${n1(x + 24 * c)} ${n1(y + 24 * d)}L${n1(x - 8 * d)} ${n1(y + 8 * c)}L${n1(x + 8 * d)} ${n1(y - 8 * c)}Z`, RED, 'none', 0) + shape(`M${n1(x - 24 * c)} ${n1(y - 24 * d)}L${n1(x - 8 * d)} ${n1(y + 8 * c)}L${n1(x + 8 * d)} ${n1(y - 8 * c)}Z`, '#b8c3d6', 'none', 0); }).join('');
    if (on) { const right = p.amps > 0; s += [[x0 - 50, right ? 'S' : 'N'], [x1 + 50, right ? 'N' : 'S']].map(([x, l]) => dot(x, cy, 23, l === 'N' ? RED : BLUE) + T(x, cy + 10, l, '#fff', 28)).join(''); }
    return s + T(500, 560, on ? 'The red end of each compass points along the field, out of N and into S' : 'No current: the needles point north, as they do anywhere', INK, 21, 'middle', 'paint-order="stroke" stroke="#f8faff" stroke-width="8"');
  },
};

export const PHYSICS = [motion, force, floating, balanceBeam, spring, magnet];
