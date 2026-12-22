// Physics simulations: the numbers and the drawing, with no browser in them, so the physics can be
// tested on its own. Every drawing is an SVG in a 1000 × 600 space, made only from numbers.
const R = Math.PI / 180;
const rad = (d) => d * R, deg = (r) => r / R;
const n1 = (v) => Math.round(v * 10) / 10;
const q = (v, u, d = 2) => (Number.isFinite(v) ? `${v < 0 ? '−' : ''}${+Math.abs(v).toFixed(d)}${u ? (u === '°' ? '°' : ` ${u}`) : ''}` : 'at infinity');
const BLUE = '#223F86', RED = '#C92026', INK = '#182742', GREEN = '#11786F', SOFT = '#8fa3cc';
const L = (x1, y1, x2, y2, c = INK, w = 2, extra = '') => `<line x1="${n1(x1)}" y1="${n1(y1)}" x2="${n1(x2)}" y2="${n1(y2)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
const T = (x, y, s, c = INK, size = 18, anchor = 'middle', extra = '') => `<text x="${n1(x)}" y="${n1(y)}" fill="${c}" font-size="${size}" font-weight="700" font-family="Manrope, Arial, sans-serif" text-anchor="${anchor}" ${extra}>${s}</text>`;
const DASH = 'stroke-dasharray="7 7"';
const arrow = (x1, y1, x2, y2, c, w = 4) => { const a = Math.atan2(y2 - y1, x2 - x1), k = 10 + w; return L(x1, y1, x2 - Math.cos(a) * k * 0.7, y2 - Math.sin(a) * k * 0.7, c, w) + `<polygon points="${[[x2, y2], [x2 - k * Math.cos(a - 0.42), y2 - k * Math.sin(a - 0.42)], [x2 - k * Math.cos(a + 0.42), y2 - k * Math.sin(a + 0.42)]].map((p) => p.map(n1).join()).join(' ')}" fill="${c}"/>`; };
// A ray with a small arrowhead half way along it.
const ray = (x1, y1, x2, y2, c, w = 2.5) => { const a = Math.atan2(y2 - y1, x2 - x1), mx = (x1 + x2) / 2, my = (y1 + y2) / 2; return L(x1, y1, x2, y2, c, w) + `<polygon points="${[[mx + 7 * Math.cos(a), my + 7 * Math.sin(a)], [mx - 8 * Math.cos(a - 0.5), my - 8 * Math.sin(a - 0.5)], [mx - 8 * Math.cos(a + 0.5), my - 8 * Math.sin(a + 0.5)]].map((p) => p.map(n1).join()).join(' ')}" fill="${c}"/>`; };
const curve = (pts, c, w = 3, extra = '') => `<polyline points="${pts.map((p) => p.map(n1).join()).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" ${extra}/>`;
const range = (key, label, min, max, step, unit, def) => ({ key, label, min, max, step, unit, def });
const pick = (key, label, options, def) => ({ key, label, options, def });

// ---------- lenses and mirrors ----------
// New Cartesian signs: light travels to the right, lengths to the left of the centre are negative.
export function thinImage({ kind, u, f, h }) {
  const lens = kind.endsWith('lens'), U = -u;
  const F = kind === 'convex lens' || kind === 'convex mirror' ? f : -f;
  const d = lens ? 1 / F + 1 / U : 1 / F - 1 / U;
  const v = Math.abs(d) < 1e-9 ? Infinity : 1 / d;
  const m = Number.isFinite(v) ? (lens ? v / U : -v / U) : Infinity;
  const real = Number.isFinite(v) ? (lens ? v > 0 : v < 0) : null;
  return { v, m, F, real, height: m * h };
}
const optics = {
  id: 'optics', name: 'Lenses and mirrors', subject: 'Class 10 light', note: 'Thin lenses and mirrors, with rays close to the axis.',
  params: [pick('kind', 'Type', ['convex lens', 'concave lens', 'concave mirror', 'convex mirror'], 'convex lens'), range('u', 'Object distance', 4, 60, 0.5, 'cm', 30), range('f', 'Focal length', 5, 25, 0.5, 'cm', 12), range('h', 'Object height', 2, 12, 0.5, 'cm', 8)],
  read(p) {
    const r = thinImage(p), s = Math.abs(r.m);
    return [['Image distance v', q(r.v, 'cm')], ['Magnification m', Number.isFinite(r.m) ? q(r.m) : 'very large'],
      ['Image', r.real === null ? 'Rays leave parallel: no image on a screen' : `${r.real ? 'Real, inverted' : 'Virtual, upright'}, ${Math.abs(s - 1) < 0.005 ? 'same size' : s > 1 ? 'magnified' : 'smaller'}`]];
  },
  asks: [
    ['Where must the object be for a real image of the same size?', 'At twice the focal length. The image is then also at 2F, on the other side.', { kind: 'convex lens', f: 12, u: 24 }],
    ['When does a convex lens work as a magnifying glass?', 'When the object is closer than the focus. The image is virtual, upright and larger.', { kind: 'convex lens', f: 15, u: 9, h: 4 }],
    ['Why is a convex mirror used on vehicles?', 'Its image is always upright and smaller, so the driver sees a wide area.', { kind: 'convex mirror', f: 12, u: 40 }],
  ],
  drag: (p, x) => ({ u: (500 - x) / 8 }),
  draw(p) {
    const K = 8, lens = p.kind.endsWith('lens'), r = thinImage(p), X = (x) => 500 + x * K, Y = (y) => 300 - y * K, ox = X(-p.u), oy = Y(p.h);
    const convex = p.kind.startsWith('convex');
    let s = L(20, 300, 980, 300, SOFT, 1.5);
    s += [[1, 'F'], [2, '2F']].flatMap(([k, t]) => (lens ? [-1, 1] : [Math.sign(r.F)]).map((side) => { const x = X(side * k * p.f); return `<circle cx="${n1(x)}" cy="300" r="4.5" fill="${INK}"/>${T(x, 328, !lens && k === 2 ? 'C' : t, INK, 16)}`; })).join('');
    if (lens) {
      const b = 16 + 90 / p.f;
      s += convex ? `<path d="M500 110Q${500 + 2 * b} 300 500 490Q${500 - 2 * b} 300 500 110Z" fill="#cfe2f8" stroke="${BLUE}" stroke-width="2.5" opacity="0.85"/>`
        : `<path d="M${500 - b - 4} 110H${500 + b + 4}Q${500 - b + 8} 300 ${500 + b + 4} 490H${500 - b - 4}Q${500 + b - 8} 300 ${500 - b - 4} 110Z" fill="#cfe2f8" stroke="${BLUE}" stroke-width="2.5" opacity="0.85"/>`;
    } else {
      const b = convex ? 34 : -34; // the silvered side is drawn with short lines behind it
      const at = (t) => { const y = 110 + 380 * t, k = (2 * t - 1) ** 2; return [500 + b * k, y]; };
      s += curve(Array.from({ length: 31 }, (_, i) => at(i / 30)), BLUE, 5) + Array.from({ length: 16 }, (_, i) => { const [x, y] = at((i + 0.5) / 16); return L(x + 3, y, x + 14, y - 10, SOFT, 2); }).join('');
    }
    // Every ray from the tip meets the glass at some height, and leaves along the line through the image.
    const reach = r.v === Infinity ? null : [X(r.v), Y(r.height)];
    const out = (yh, c) => {
      const y0 = Y(yh); let dx, dy;
      if (reach) { dx = reach[0] - 500; dy = reach[1] - y0; if (!r.real) { dx = -dx; dy = -dy; } } else { dx = p.u * K; dy = p.h * K; if (!lens) dx = -dx; }
      const far = (lens ? 480 : -480) / dx;
      let t = `${ray(ox, oy, 500, y0, c)}${ray(500, y0, 500 + dx * far, y0 + dy * far, c)}`;
      if (r.real === false) t += L(500, y0, reach[0], reach[1], c, 1.8, DASH);
      return t;
    };
    s += out(p.h, RED) + out(0, GREEN);
    if (Number.isFinite(r.height) && Math.abs(r.height) * K < 185 && Math.abs(p.u - p.f) > 0.4) s += out(r.height, '#7a56c4');
    s += arrow(ox, 300, ox, oy, BLUE, 6) + T(ox, oy - 12, 'Object', BLUE, 16);
    if (reach) { s += arrow(reach[0], 300, reach[0], reach[1], r.real ? RED : '#d98a8d', 6) + T(reach[0], reach[1] + (r.height < 0 ? 26 : -12), 'Image', RED, 16); }
    return s;
  },
};

// ---------- refraction at a surface ----------
export const MEDIA = { air: 1.0003, water: 1.333, oil: 1.47, glass: 1.52, diamond: 2.417 };
export function snell({ from, to, angle }) {
  const a = MEDIA[from], b = MEDIA[to], s = (a / b) * Math.sin(rad(angle));
  const critical = a > b ? deg(Math.asin(b / a)) : null;
  if (s > 1) return { out: null, critical, reflect: 1 };
  const i = rad(angle), t = Math.asin(s), rs = ((a * Math.cos(i) - b * Math.cos(t)) / (a * Math.cos(i) + b * Math.cos(t))) ** 2, rp = ((a * Math.cos(t) - b * Math.cos(i)) / (a * Math.cos(t) + b * Math.cos(i))) ** 2;
  return { out: deg(t), critical, reflect: (rs + rp) / 2 };
}
const media = Object.keys(MEDIA), tint = { air: '#ffffff', water: '#d9eefb', oil: '#fbf1c9', glass: '#dbe6f7', diamond: '#e9e2f6' };
const refraction = {
  id: 'refraction', name: 'Refraction and total internal reflection', subject: 'Class 10 light', note: 'Yellow light at a flat surface.',
  params: [pick('from', 'From', media, 'air'), pick('to', 'Into', media, 'glass'), range('angle', 'Angle of incidence', 0, 89, 1, '°', 45)],
  read(p) { const r = snell(p); return [['Angle of refraction', r.out === null ? 'None: all reflected' : q(r.out, '°', 1)], ['Critical angle', r.critical === null ? 'None in this direction' : q(r.critical, '°', 1)], ['Light reflected', `${+(r.reflect * 100).toFixed(1)}%`]]; },
  asks: [
    ['Light goes from glass into air. What happens past about 41°?', 'No light leaves the glass. This is total internal reflection, used in optical fibres.', { from: 'glass', to: 'air', angle: 50 }],
    ['Why does a pool look shallower than it is?', 'Light from the bottom bends away from the normal as it leaves the water, so it seems to come from higher up.', { from: 'water', to: 'air', angle: 30 }],
    ['When does light cross a surface without bending?', 'When it arrives along the normal, at 0°.', { from: 'air', to: 'glass', angle: 0 }],
  ],
  drag: (p, x, y) => (y < 295 ? { angle: deg(Math.atan2(500 - x, 300 - y)) } : {}),
  draw(p) {
    const r = snell(p), a = rad(p.angle), len = 270;
    let s = `<rect x="-1000" y="-600" width="3000" height="900" fill="${tint[p.from]}"/><rect x="-1000" y="300" width="3000" height="900" fill="${tint[p.to]}"/>` + L(-1000, 300, 2000, 300, INK, 2.5) + L(500, 30, 500, 570, SOFT, 2, DASH);
    s += T(40, 44, `${p.from[0].toUpperCase()}${p.from.slice(1)}, n = ${MEDIA[p.from].toFixed(2)}`, INK, 20, 'start') + T(40, 574, `${p.to[0].toUpperCase()}${p.to.slice(1)}, n = ${MEDIA[p.to].toFixed(2)}`, INK, 20, 'start') + T(512, 46, 'Normal', INK, 15, 'start');
    const arc = (t0, t1, rr, c) => curve(Array.from({ length: 25 }, (_, i) => { const t = t0 + ((t1 - t0) * i) / 24; return [500 + rr * Math.sin(t), 300 - rr * Math.cos(t)]; }), c, 2.5);
    s += ray(500 - len * Math.sin(a), 300 - len * Math.cos(a), 500, 300, '#d99a00', 5) + arc(-a, 0, 74, INK) + T(500 - 104 * Math.sin(a > 1.1 ? a / 2 : a + 0.34), 304 - 100 * Math.cos(a > 1.1 ? a / 2 : a + 0.34), `${Math.round(p.angle)}°`, INK, 18);
    s += `<g opacity="${n1(0.25 + 0.75 * Math.sqrt(r.reflect))}">${ray(500, 300, 500 + len * Math.sin(a), 300 - len * Math.cos(a), '#d99a00', 1.5 + 3.5 * Math.sqrt(r.reflect))}</g>`;
    if (r.out !== null) { const t = rad(r.out); s += ray(500, 300, 500 + len * Math.sin(t), 300 + len * Math.cos(t), '#d99a00', 1.5 + 3.5 * Math.sqrt(1 - r.reflect)) + arc(Math.PI, Math.PI - t, 74, RED) + T(500 + 108 * Math.sin(t + 0.36), 306 + 104 * Math.cos(t + 0.36), `${n1(r.out)}°`, RED, 18); }
    return s;
  },
};

// ---------- prism ----------
// Refractive index by Cauchy's formula (micrometres), fitted to the catalogue values of BK7 and SF10.
const GLASS = { crown: [1.5046, 0.0042], flint: [1.6897, 0.01342] };
export const indexOf = (glass, um) => GLASS[glass][0] + GLASS[glass][1] / (um * um);
export const SPECTRUM = [['red', 0.656, '#e02020'], ['orange', 0.6, '#f08019'], ['yellow', 0.58, '#e8c400'], ['green', 0.53, '#1f9d45'], ['blue', 0.47, '#2468e0'], ['indigo', 0.44, '#4334b8'], ['violet', 0.41, '#8a2be2']];
const bend = ([dx, dy], [nx, ny], k) => { const c = -(dx * nx + dy * ny), s2 = k * k * (1 - c * c); if (s2 > 1) return null; const t = k * c - Math.sqrt(1 - s2); return [k * dx + t * nx, k * dy + t * ny]; };
export function throughPrism({ apex, angle, glass }, um) {
  const a = rad(apex) / 2, H = 330, side = H / Math.cos(a), n = indexOf(glass, um), top = [470, 110];
  const nL = [-Math.cos(a), -Math.sin(a)], nR = [Math.cos(a), -Math.sin(a)];
  const start = [top[0] - (side / 2) * Math.sin(a), top[1] + (side / 2) * Math.cos(a)], into = [Math.cos(a - rad(angle)), Math.sin(a - rad(angle))];
  const inside = bend(into, nL, 1 / n), dR = [Math.sin(a), Math.cos(a)];
  const det = inside[0] * -dR[1] + inside[1] * dR[0], bx = top[0] - start[0], by = top[1] - start[1];
  const t = (bx * -dR[1] + by * dR[0]) / det, along = (inside[0] * by - inside[1] * bx) / det;
  const exit = [start[0] + inside[0] * t, start[1] + inside[1] * t];
  const hits = t > 0 && along > 0 && along < side;
  const outward = hits ? bend(inside, [-nR[0], -nR[1]], n) : null;
  return { n, top, side, a, start, into, exit: hits ? exit : null, out: outward, along, deviation: outward ? deg(Math.acos(Math.min(1, into[0] * outward[0] + into[1] * outward[1]))) : null };
}
const prism = {
  id: 'prism', name: 'Prism and the spectrum', subject: 'Class 10 light', note: 'Real glass data. The spread of colours is not exaggerated.',
  params: [range('angle', 'Angle of incidence', 20, 85, 1, '°', 55), range('apex', 'Angle of the prism', 30, 75, 1, '°', 60), pick('glass', 'Glass', ['crown', 'flint'], 'flint')],
  read(p) {
    const y = throughPrism(p, 0.5893), r = throughPrism(p, 0.656), v = throughPrism(p, 0.41), s = y.n * Math.sin(rad(p.apex) / 2);
    return [['Deviation (yellow)', y.deviation === null ? 'Does not come out of this side' : q(y.deviation, '°', 1)], ['Least possible deviation', s >= 1 ? 'None: always reflected' : q(2 * deg(Math.asin(s)) - p.apex, '°', 1)], ['Red to violet spread', r.deviation === null || v.deviation === null ? 'None' : q(v.deviation - r.deviation, '°', 2)]];
  },
  asks: [
    ['Which colour bends the most?', 'Violet. Glass has a slightly larger refractive index for violet than for red.', { glass: 'flint', apex: 60, angle: 62 }],
    ['Is there an angle that bends the light least?', 'Yes. At minimum deviation the ray inside the prism is parallel to the base.', { glass: 'crown', apex: 60, angle: 50 }],
  ],
  draw(p) {
    const y = throughPrism(p, 0.5893), [tx, ty] = y.top, w = y.side * Math.sin(y.a), by = ty + y.side * Math.cos(y.a);
    let s = `<rect x="-1000" y="-600" width="3000" height="1800" fill="#101a33"/><polygon points="${[[tx, ty], [tx - w, by], [tx + w, by]].map((c) => c.map(n1).join()).join(' ')}" fill="#9fc3f2" fill-opacity="0.22" stroke="#cfe0fb" stroke-width="3"/>`;
    s += L(y.start[0] - y.into[0] * 1600, y.start[1] - y.into[1] * 1600, ...y.start, '#ffffff', 5);
    let gone = 0;
    SPECTRUM.forEach(([, um, c]) => {
      const r = throughPrism(p, um);
      if (!r.exit) { gone++; return; }
      s += L(...r.start, ...r.exit, c, 2.6, 'opacity="0.85"');
      if (r.out) s += L(...r.exit, r.exit[0] + r.out[0] * 1600, r.exit[1] + r.out[1] * 1600, c, 5); else gone++;
    });
    s += T(tx, ty + 46, `${p.apex}°`, '#ffffff', 18);
    if (gone) s += T(720, 60, gone === 7 ? 'All the light is reflected inside' : 'Some colours are reflected inside', '#ffd77a', 20);
    return s;
  },
};

// ---------- pendulum ----------
export const GRAVITY = { Earth: 9.81, Moon: 1.62, Mars: 3.71, Jupiter: 24.79 };
export function pendulumPeriod({ length, start, place }) {
  const small = 2 * Math.PI * Math.sqrt(length / GRAVITY[place]);
  let a = 1, g = Math.cos(rad(start) / 2);
  for (let i = 0; i < 12; i++) [a, g] = [(a + g) / 2, Math.sqrt(a * g)];
  return { small, exact: small / a };
}
export function pendulumAt(p, time) {
  const { exact } = pendulumPeriod(p), t = time % exact, N = 400, h = t / N, k = GRAVITY[p.place] / p.length;
  let a = rad(p.start), w = 0;
  const f = (x) => -k * Math.sin(x);
  for (let i = 0; i < N; i++) { const k1 = w, l1 = f(a), k2 = w + (h * l1) / 2, l2 = f(a + (h * k1) / 2), k3 = w + (h * l2) / 2, l3 = f(a + (h * k2) / 2), k4 = w + h * l3, l4 = f(a + h * k3); a += (h * (k1 + 2 * k2 + 2 * k3 + k4)) / 6; w += (h * (l1 + 2 * l2 + 2 * l3 + l4)) / 6; }
  return { angle: a, speed: w * p.length };
}
const pendulum = {
  id: 'pendulum', name: 'Pendulum', subject: 'Class 9 and 11 motion', note: 'A light string and no air resistance.', moving: true,
  params: [range('length', 'Length', 0.2, 2, 0.05, 'm', 1), range('start', 'Starting angle', 5, 80, 1, '°', 25), pick('place', 'Place', Object.keys(GRAVITY), 'Earth')],
  read(p, t) { const e = pendulumPeriod(p), s = pendulumAt(p, t); return [['Time period', q(e.exact, 's', 3)], ['Small-angle formula', q(e.small, 's', 3)], ['Speed now', q(Math.abs(s.speed), 'm/s')]]; },
  asks: [
    ['How long must the string be for a period of 2 seconds?', 'About 1 metre on Earth.', { length: 1, start: 10, place: 'Earth' }],
    ['Would the same pendulum swing faster on the Moon?', 'Slower. Gravity is about one sixth, so the period is about 2.5 times as long.', { length: 1, start: 25, place: 'Moon' }],
  ],
  drag: (p, x, y) => ({ start: Math.abs(deg(Math.atan2(x - 420, y - 70))) }),
  draw(p, t) {
    const s = pendulumAt(p, t), len = 90 + p.length * 185, x = 420 + len * Math.sin(s.angle), y = 70 + len * Math.cos(s.angle), a = rad(p.start);
    const g = GRAVITY[p.place], top = g * p.length * (1 - Math.cos(a)), ke = (s.speed ** 2) / 2, pe = g * p.length * (1 - Math.cos(s.angle)), B = 330;
    const bar = (i, name, v, c) => `<rect x="${800 + i * 80}" y="${n1(470 - (B * v) / top)}" width="50" height="${n1((B * v) / top)}" rx="6" fill="${c}"/>${T(825 + i * 80, 498, name, INK, 15)}`;
    return `<rect x="330" y="52" width="180" height="16" rx="5" fill="${INK}"/>` + L(420, 70, 420, 90 + len, SOFT, 2, DASH) + curve(Array.from({ length: 41 }, (_, i) => { const b = -a + (2 * a * i) / 40; return [420 + len * Math.sin(b), 70 + len * Math.cos(b)]; }), SOFT, 2, DASH)
      + L(420, 70, x, y, INK, 3) + `<circle cx="420" cy="70" r="6" fill="${INK}"/><circle cx="${n1(x)}" cy="${n1(y)}" r="26" fill="${RED}"/>` + arrow(x, y, x + Math.cos(s.angle) * s.speed * 34, y - Math.sin(s.angle) * s.speed * 34, GREEN, 4)
      + `<rect x="785" y="${470 - B}" width="160" height="${B}" rx="10" fill="#eef2fa"/>` + bar(0, 'Kinetic', Math.min(ke, top), GREEN) + bar(1, 'Potential', Math.min(pe, top), BLUE) + T(865, 122, 'Energy', INK, 17);
  },
};

// ---------- projectile ----------
export function flight({ speed, angle, height, place }) {
  const g = GRAVITY[place], vx = speed * Math.cos(rad(angle)), vy = speed * Math.sin(rad(angle));
  const time = (vy + Math.sqrt(vy * vy + 2 * g * height)) / g;
  return { g, vx, vy, time, range: vx * time, top: height + (vy * vy) / (2 * g) };
}
const projectile = {
  id: 'projectile', name: 'Projectile', subject: 'Class 11 motion', note: 'No air resistance.', moving: true, loop: (p) => flight(p).time + 1,
  params: [range('speed', 'Speed', 2, 40, 0.5, 'm/s', 20), range('angle', 'Angle', 0, 90, 1, '°', 45), range('height', 'Height of launch', 0, 30, 0.5, 'm', 0), pick('place', 'Place', Object.keys(GRAVITY), 'Earth')],
  read(p, t) { const f = flight(p); return [['Range', q(f.range, 'm')], ['Greatest height', q(f.top, 'm')], ['Time in the air', q(f.time, 's')], ['Time now', q(Math.min(t, f.time), 's')]]; },
  asks: [
    ['Which angle sends it farthest on level ground?', '45°. Angles that add up to 90°, such as 30° and 60°, give the same range.', { angle: 45, height: 0, speed: 20, place: 'Earth' }],
    ['Thrown flat from 20 m, does a faster ball land later?', 'No. The fall takes the same time, about 2 seconds, because the downward motion is the same.', { angle: 0, height: 20, speed: 15, place: 'Earth' }],
  ],
  draw(p, time) {
    const f = flight(p), t = Math.min(time, f.time), W = Math.max(f.range, 1), H = Math.max(f.top, 1), k = Math.min(860 / W, 440 / H), at = (s) => [70 + f.vx * s * k, 530 - (p.height + f.vy * s - (f.g * s * s) / 2) * k];
    const raw = 100 / k, e = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((m) => m * e).find((m) => m >= raw * 0.8), pts = (to) => Array.from({ length: 61 }, (_, i) => at((to * i) / 60));
    let s = `<rect x="-1000" y="530" width="3000" height="700" fill="#e6efe3"/>` + L(-1000, 530, 2000, 530, GREEN, 3);
    for (let d = 0; d * k <= 900; d += step) s += L(70 + d * k, 530, 70 + d * k, 540, INK, 2) + T(70 + d * k, 562, `${+d.toFixed(3)}${d ? '' : ' m'}`, INK, 15);
    if (p.height) s += `<rect x="30" y="${n1(530 - p.height * k)}" width="40" height="${n1(p.height * k)}" fill="#cfd8ea" stroke="${SOFT}"/>`;
    s += curve(pts(f.time), SOFT, 2.5, DASH) + curve(pts(t), RED, 4);
    const [x, y] = at(t), vy = f.vy - f.g * t, v = 70 / Math.max(6, p.speed);
    if (t < f.time) s += arrow(x, y, x + f.vx * v, y, BLUE, 3) + arrow(x, y, x, y - vy * v, GREEN, 3);
    return `${s}<circle cx="${n1(x)}" cy="${n1(y)}" r="13" fill="${RED}"/>${T(820, 40, 'Blue: across   Green: up and down', INK, 15)}`;
  },
};

// ---------- waves ----------
export const waveAt = (p, x, t) => { const k1 = (2 * Math.PI) / p.l1, k2 = (2 * Math.PI) / p.l2, back = p.way === 'opposite' ? -1 : 1, c = 1; return [p.a1 * Math.sin(k1 * (x - c * t)), p.a2 * Math.sin(k2 * (x - back * c * t) + rad(p.phase))]; };
const waves = {
  id: 'waves', name: 'Adding waves', subject: 'Class 11 waves', note: 'Two waves of the same speed (1 m/s) on one string.', moving: true,
  params: [range('a1', 'Height of wave 1', 0, 1, 0.05, 'm', 0.8), range('l1', 'Length of wave 1', 0.5, 4, 0.1, 'm', 2), range('a2', 'Height of wave 2', 0, 1, 0.05, 'm', 0.8), range('l2', 'Length of wave 2', 0.5, 4, 0.1, 'm', 2), range('phase', 'Wave 2 shifted by', 0, 360, 5, '°', 0), pick('way', 'Directions', ['same', 'opposite'], 'same')],
  read(p) { const same = Math.abs(p.l1 - p.l2) < 1e-9; const amp = Math.sqrt(p.a1 ** 2 + p.a2 ** 2 + 2 * p.a1 * p.a2 * Math.cos(rad(p.phase))); return [['Frequency 1', q(1 / p.l1, 'Hz')], ['Frequency 2', q(1 / p.l2, 'Hz')], ['Together', p.way === 'opposite' ? (same && p.a1 === p.a2 ? 'A standing wave' : 'Passing through each other') : same ? `Amplitude ${q(amp, 'm')}` : 'Beats']]; },
  asks: [
    ['Can two waves cancel completely?', 'Yes: when they are equal and shifted by 180°. This is destructive interference.', { a1: 0.8, a2: 0.8, l1: 2, l2: 2, phase: 180, way: 'same' }],
    ['What makes a standing wave?', 'Two equal waves moving in opposite directions. Some points, the nodes, never move.', { a1: 0.8, a2: 0.8, l1: 2, l2: 2, phase: 0, way: 'opposite' }],
    ['What are beats?', 'Two slightly different frequencies go in and out of step, so the sum grows and fades.', { a1: 0.8, a2: 0.8, l1: 1, l2: 1.2, phase: 0, way: 'same' }],
  ],
  draw(p, t) {
    const X = (x) => 60 + x * 88, K = 62, xs = Array.from({ length: 351 }, (_, i) => (i / 350) * 10);
    const row = (y, f, c, name, w) => L(60, y, 940, y, SOFT, 1.5) + T(60, y - 72, name, c, 16, 'start') + curve(xs.map((x) => [X(x), y - f(waveAt(p, x, t)) * K]), c, w);
    return row(110, (v) => v[0], BLUE, 'Wave 1', 3) + row(270, (v) => v[1], GREEN, 'Wave 2', 3) + row(470, (v) => v[0] + v[1], RED, 'Together', 4.5);
  },
};

// ---------- circuit ----------
export function circuit({ volts, r1, r2, way }) {
  const total = way === 'series' ? r1 + r2 : (r1 * r2) / (r1 + r2), I = volts / total;
  const i1 = way === 'series' ? I : volts / r1, i2 = way === 'series' ? I : volts / r2;
  return { total, I, i1, i2, v1: i1 * r1, v2: i2 * r2, power: volts * I };
}
const resistor = (x, y, w, label) => `<rect x="${x - w / 2}" y="${y - 20}" width="${w}" height="40" fill="#fff"/>` + curve([[x - w / 2, y], ...Array.from({ length: 8 }, (_, i) => [x - w / 2 + 12 + ((w - 24) * (i + 0.5)) / 8, y + (i % 2 ? 16 : -16)]), [x + w / 2, y]], RED, 4) + T(x, y - 32, label, INK, 18);
const ohm = {
  id: 'circuit', name: 'Ohm’s law', subject: 'Class 10 electricity', note: 'An ideal battery and wires. Dots show conventional current.', moving: true,
  params: [range('volts', 'Battery', 1, 24, 0.5, 'V', 12), range('r1', 'Resistor 1', 1, 50, 1, 'Ω', 10), range('r2', 'Resistor 2', 1, 50, 1, 'Ω', 20), pick('way', 'Joined in', ['series', 'parallel'], 'series')],
  read(p) { const c = circuit(p); return [['Total resistance', q(c.total, 'Ω')], ['Current from battery', q(c.I, 'A')], ['Across R1', `${q(c.v1, 'V')}, ${q(c.i1, 'A')}`], ['Across R2', `${q(c.v2, 'V')}, ${q(c.i2, 'A')}`], ['Power', q(c.power, 'W')]]; },
  asks: [
    ['Is the current the same through both resistors in series?', 'Yes. The voltage is shared instead: the larger resistor takes more.', { way: 'series', r1: 10, r2: 20, volts: 12 }],
    ['Does adding a resistor in parallel raise or lower the total resistance?', 'It lowers it, below the smallest resistor, because the current has another path.', { way: 'parallel', r1: 10, r2: 20, volts: 12 }],
  ],
  draw(p, t) {
    const c = circuit(p), wire = (pts) => curve(pts, INK, 4);
    // Dots move along each path at a speed set by its current.
    const dots = (pts, i) => {
      const seg = pts.slice(1).map((b, k) => Math.hypot(b[0] - pts[k][0], b[1] - pts[k][1])), all = seg.reduce((a, b) => a + b, 0), gap = 46; let s = '';
      for (let d = (t * Math.min(300, i * 60)) % gap; d < all; d += gap) { let r = d, k = 0; while (r > seg[k]) r -= seg[k++]; const f = r / seg[k]; s += `<circle cx="${n1(pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f)}" cy="${n1(pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f)}" r="5.5" fill="#e0a800"/>`; }
      return s;
    };
    const battery = `<rect x="130" y="270" width="80" height="50" fill="#fff"/>` + L(128, 275, 212, 275, INK, 5) + L(150, 315, 190, 315, INK, 11) + T(228, 283, '+', RED, 26, 'start') + T(110, 303, `${q(p.volts, 'V')}`, INK, 20, 'end');
    const amp = (x, y, i) => `<circle cx="${x}" cy="${y}" r="30" fill="#eef2fa" stroke="${BLUE}" stroke-width="4"/>${T(x, y + 6, q(i, 'A'), BLUE, 15)}`;
    if (p.way === 'series') { const loop = [[170, 270], [170, 110], [830, 110], [830, 490], [170, 490], [170, 320]]; return wire(loop) + dots(loop, c.I) + battery + resistor(500, 110, 170, `R1 = ${q(p.r1, 'Ω')}   ${q(c.v1, 'V')}`) + resistor(500, 490, 170, `R2 = ${q(p.r2, 'Ω')}   ${q(c.v2, 'V')}`) + amp(830, 300, c.I); }
    const main = [[170, 270], [170, 80], [420, 80]], back = [[420, 520], [170, 520], [170, 320]], a = [[420, 80], [420, 190], [840, 190], [840, 520], [420, 520]], b = [[420, 190], [420, 390], [840, 390]];
    return wire(main) + wire(back) + wire(a) + wire(b) + dots(main, c.I) + dots(back, c.I) + dots(a.slice(1, 3), c.i1) + dots(b, c.i2) + dots([[840, 190], [840, 390]], c.i1) + dots([[840, 390], [840, 520], [420, 520]], c.I) + dots([[420, 80], [420, 190]], c.I) + battery + resistor(630, 190, 170, `R1 = ${q(p.r1, 'Ω')}`) + resistor(630, 390, 170, `R2 = ${q(p.r2, 'Ω')}`) + amp(290, 80, c.I) + amp(500, 190, c.i1) + amp(500, 390, c.i2);
  },
};

export const SIMS = [optics, refraction, prism, ohm, pendulum, projectile, waves];
export const simById = (id) => SIMS.find((s) => s.id === id);
// Settings from a saved board, kept inside what each control allows.
export function simParams(sim, saved = {}) {
  const o = {};
  for (const c of sim.params) {
    const v = saved?.[c.key];
    if (c.options) o[c.key] = c.options.includes(v) ? v : c.def;
    else o[c.key] = typeof v === 'number' && Number.isFinite(v) ? Math.min(c.max, Math.max(c.min, +(Math.round(v / c.step) * c.step).toFixed(4))) : c.def;
  }
  return o;
}
export const simText = (sim, p) => [`Simulation: ${sim.name}. ${sim.note}`, ...sim.params.map((c) => `${c.label}: ${p[c.key]}${c.unit ? ` ${c.unit}` : ''}`), ...sim.read(p, 0).map(([a, b]) => `${a}: ${b}`)].join('\n');
