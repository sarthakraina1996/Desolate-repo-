// Built-in 3D models, made here from simple solids (so there is no outside licence to track). Each
// says what is simplified. They have not been checked by an outside subject expert yet, and the
// pane says so.
import * as THREE from 'three';

const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.02, side: THREE.DoubleSide, ...(o.opacity ? { transparent: true, opacity: o.opacity, depthWrite: false } : {}), ...(o.glow ? { emissive: c, emissiveIntensity: 0.6 } : {}) });
const ball = (r, c, o) => new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), M(c, o));
const rod = (a, b, r, c) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, p.distanceTo(q), 20), M(c)); m.position.copy(p).lerp(q, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()); return m; };
const at = (m, x, y, z) => { m.position.set(x, y, z); return m; };
const P = (id, name, info, items, extra = {}) => { const g = new THREE.Group(); g.add(...[items].flat()); g.userData.part = { id, name, info, ...extra }; return g; };
const all = (...parts) => { const g = new THREE.Group(); g.add(...parts); return g; };
// A shell with a quarter removed, its open end facing +x when `mouth` is set.
const shell = (r, c, { mouth = 0, o } = {}) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 72, 48, 0, Math.PI * 1.5, mouth, Math.PI - mouth), M(c, o)); return m; };
const toX = (g) => { g.rotation.set(0, 0, -Math.PI / 2); return g; };

export const MODELS = [
  { id: 'eye', name: 'Human eye', subject: 'Biology and physics', note: 'Cut open to show the inside. Thicknesses are exaggerated.', look: 'iso', build: () => {
    // Pole axis turned to +x: light enters from the right.
    const wrap = (m) => { const g = new THREE.Group(); g.add(m); toX(g); g.rotation.x = Math.PI * 0.25; return g; };
    return all(
      P('sclera', 'Sclera', 'The tough white outer coat. It protects the eye and keeps its shape.', wrap(shell(1.2, '#f3f1ea', { mouth: 0.5 })), { tip: [-0.7, 0.98, 0], away: [-1, 0.4, 0], reach: 0.3 }),
      P('choroid', 'Choroid', 'A dark layer full of blood vessels. It feeds the retina and stops stray reflections.', wrap(shell(1.14, '#8d3b2e', { mouth: 0.56 })), { tip: [-0.95, -0.6, 0.2], away: [-1, -0.5, 0], reach: 0.2 }),
      P('retina', 'Retina', 'The light-sensitive layer. The lens forms a real, inverted image here.', wrap(shell(1.08, '#e8a24a', { mouth: 0.9 })), { tip: [-1.05, 0.15, 0.2], away: [-1, 0, 0], reach: 0.1 }),
      P('cornea', 'Cornea', 'The clear front window. Most of the bending of light happens at its surface.', (() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.72, 40, 20, 0, Math.PI * 2, 0, 0.9), M('#a9d8f2', { opacity: 0.45 })); const g = new THREE.Group(); g.add(m); toX(g); g.position.x = 0.62; return g; })(), { tip: [1.3, 0.1, 0], away: [1, 0, 0], reach: 0.9 }),
      P('iris', 'Iris', 'The coloured ring of muscle. It changes the size of the pupil to control how much light enters.', (() => { const m = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.56, 48), M('#3f7fb8')); m.rotation.y = Math.PI / 2; m.position.x = 1.0; return m; })(), { tip: [1.0, 0.4, 0.1], away: [1, 0, 0], reach: 0.6 }),
      P('pupil', 'Pupil', 'The opening in the iris. It looks black because the light that enters is absorbed inside.', (() => { const m = new THREE.Mesh(new THREE.CircleGeometry(0.2, 40), M('#0b0f18')); m.rotation.y = Math.PI / 2; m.position.x = 0.995; return m; })(), { tip: [1.0, 0, 0], away: [1, 0, 0], reach: 0.6 }),
      P('lens', 'Lens', 'A flexible convex lens. It becomes thicker to focus on near things: this is accommodation.', (() => { const m = ball(0.44, '#d7ecf7', { opacity: 0.8 }); m.scale.x = 0.42; m.position.x = 0.74; return m; })(), { tip: [0.74, -0.3, 0], away: [1, 0, 0], reach: 0.35 }),
      P('ciliary', 'Ciliary muscle', 'The ring of muscle around the lens. When it tightens, the lens becomes more curved.', (() => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.075, 16, 60), M('#c65b56')); m.rotation.y = Math.PI / 2; m.position.x = 0.76; return m; })(), { tip: [0.76, 0.6, 0], away: [1, 0.3, 0], reach: 0.35 }),
      P('nerve', 'Optic nerve', 'Carries signals from the retina to the brain. Where it leaves there are no light-sensitive cells: the blind spot.', rod([-1.1, -0.18, 0], [-2, -0.5, 0], 0.16, '#e9c46a'), { tip: [-1.7, -0.4, 0], away: [-1, -0.3, 0], reach: 0.6 }),
      P('vitreous', 'Vitreous humour', 'Clear jelly that fills the eye and holds the retina in place.', ball(0.98, '#cfe6f5', { opacity: 0.12 }), { tip: [-0.3, -0.2, 0.3], ghost: true, away: [0, 1, 0], reach: 0 }),
    );
  } },
  { id: 'earth', name: 'Inside the Earth', subject: 'Geography', note: 'Core and mantle are to scale. The crust is drawn thicker than it is.', build: () => all(
    P('crust', 'Crust', 'The thin solid outer layer we live on: about 5 to 10 km thick under oceans and 30 to 70 km under continents.', shell(1.0, '#2f7fae'), { tip: [0, 1.0, 0], away: [0, 1, 0], reach: 0.5 }),
    P('mantle', 'Mantle', 'Hot rock about 2,900 km thick. It is solid but flows very slowly, moving the plates above.', shell(0.985, '#c9512c'), { tip: [0.75, -0.6, 0], away: [0, 0.6, 0], reach: 0.25 }),
    P('outer', 'Outer core', 'Liquid iron and nickel, about 2,200 km thick. Its movement makes the Earth’s magnetic field.', shell(0.546, '#f0932b'), { tip: [0.4, 0.36, 0], away: [0, -1, 0], reach: 0.4 }),
    P('inner', 'Inner core', 'A solid ball of iron and nickel about 1,220 km in radius. It is solid because of the enormous pressure.', ball(0.1915, '#ffe08a', { glow: true }), { tip: [0, 0, 0.19], away: [1, 0, 1], reach: 0.6 }),
  ) },
  { id: 'solar', name: 'Solar System', subject: 'Science', note: 'Order and colours only: sizes and distances are not to scale.', build: () => {
    const sun = P('sun', 'Sun', 'A star. It holds about 99.8% of the mass of the Solar System.', ball(0.9, '#ffc93c', { glow: true }), { tip: [0, 0.9, 0], reach: 0 });
    const d = [['mercury', 'Mercury', 'The smallest planet, and the closest to the Sun. It has no moons.', 0.12, '#9a938c', 1.5], ['venus', 'Venus', 'The hottest planet: its thick carbon dioxide air traps heat.', 0.2, '#e3b778', 2.05], ['earth', 'Earth', 'Our home, and the only place known to have life. One moon.', 0.21, '#3b86d1', 2.7], ['mars', 'Mars', 'The red planet. Its colour comes from iron oxide. Two small moons.', 0.15, '#c1502e', 3.3], ['jupiter', 'Jupiter', 'The largest planet, a gas giant with a storm called the Great Red Spot.', 0.5, '#d6a57a', 4.3], ['saturn', 'Saturn', 'A gas giant with bright rings of ice and rock.', 0.42, '#e6cf98', 5.6], ['uranus', 'Uranus', 'An ice giant that spins tipped over on its side.', 0.3, '#9bdbe0', 6.8], ['neptune', 'Neptune', 'The farthest planet, an ice giant with the fastest winds.', 0.29, '#3f5fd0', 7.8]];
    return all(sun, ...d.map(([id, n, info, r, c, R], i) => {
      const a = i * 2.2, x = R * Math.cos(a), z = R * Math.sin(a), items = [at(ball(r, c), x, 0, z)];
      if (id === 'saturn') { const ring = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.85, 64), M('#cdb98a')); ring.rotation.x = -Math.PI / 2 + 0.45; items.push(at(ring, x, 0, z)); }
      const orbit = new THREE.Mesh(new THREE.TorusGeometry(R, 0.008, 6, 160), M('#b8c4dc')); orbit.rotation.x = Math.PI / 2; items.push(orbit);
      return P(id, n, info, items, { tip: [x, r, z], reach: 0 });
    }));
  } },
  { id: 'atom', name: 'Carbon atom', subject: 'Chemistry', note: 'The Bohr model. Real electrons do not follow fixed circles, and the nucleus is far smaller than shown.', build: () => {
    const spots = []; for (let i = 0; i < 12; i++) { const y = 1 - (i / 11) * 2, r = Math.sqrt(1 - y * y), t = i * 2.39996; spots.push([Math.cos(t) * r * 0.27, y * 0.27, Math.sin(t) * r * 0.27]); }
    const ring = (R, tilt) => { const m = new THREE.Mesh(new THREE.TorusGeometry(R, 0.012, 8, 120), M('#9fb3dc')); m.rotation.set(Math.PI / 2 + tilt, 0, 0); return m; };
    const es = (R, k, tilt) => Array.from({ length: k }, (_, i) => { const a = (i / k) * 2 * Math.PI + 0.4, v = new THREE.Vector3(R * Math.cos(a), 0, R * Math.sin(a)).applyAxisAngle(new THREE.Vector3(1, 0, 0), tilt); return at(ball(0.075, '#1f49c4'), v.x, v.y, v.z); });
    return all(P('protons', 'Protons', 'Six protons, each with one positive charge. The number of protons makes it carbon.', spots.filter((_, i) => i % 2 === 0).map((s) => at(ball(0.13, '#d5322f'), ...s)), { reach: 0.2, away: [-1, 1, 0] }),
      P('neutrons', 'Neutrons', 'Six neutrons in carbon-12. They have no charge.', spots.filter((_, i) => i % 2).map((s) => at(ball(0.13, '#8a94a8'), ...s)), { reach: 0.2, away: [1, -1, 0] }),
      P('k', 'First shell', 'Holds up to 2 electrons, and is full in carbon.', [ring(0.9, 0.35), ...es(0.9, 2, 0.35)], { tip: [0.9, 0, 0], reach: 0 }),
      P('l', 'Second shell', 'Four electrons. Carbon shares these four, so it forms four bonds.', [ring(1.55, -0.2), ...es(1.55, 4, -0.2)], { tip: [1.55, 0, 0], reach: 0 }));
  } },
  { id: 'molecules', name: 'Simple molecules', subject: 'Chemistry', note: 'Ball-and-stick models with real bond angles. Atoms are not to scale.', build: () => {
    const bond = (c, dirs, L, col, r, main, R) => [at(ball(R, main), ...c), ...dirs.flatMap((d) => { const v = new THREE.Vector3(...d).normalize().multiplyScalar(L), e = [c[0] + v.x, c[1] + v.y, c[2] + v.z]; return [rod(c, e, 0.05, '#b9c3d6'), at(ball(r, col), ...e)]; })];
    const h = (104.5 / 2) * (Math.PI / 180), t = (107 / 2) * (Math.PI / 180);
    // Ammonia: three bonds with 107° between each pair, evenly round the vertical axis.
    const down = Math.asin(Math.sqrt((4 / 3) * Math.sin(t) ** 2)), nh = [0, 1, 2].map((i) => { const a = (i * 2 * Math.PI) / 3; return [Math.sin(down) * Math.cos(a), -Math.cos(down), Math.sin(down) * Math.sin(a)]; });
    return all(P('water', 'Water, H₂O', 'Bent, with an angle of 104.5°. Two lone pairs on oxygen push the bonds together.', bond([-2.4, 0, 0], [[Math.sin(h), -Math.cos(h), 0], [-Math.sin(h), -Math.cos(h), 0]], 0.62, '#eef1f7', 0.19, '#d5322f', 0.3), { tip: [-2.4, 0.3, 0], reach: 0.3 }),
      P('co2', 'Carbon dioxide, CO₂', 'Straight: the angle is 180°. Each oxygen is joined by a double bond.', [at(ball(0.29, '#3c4454'), -0.7, 0, 0), ...[-1, 1].flatMap((s) => [rod([-0.7, 0.07, 0], [-0.7 + s * 0.7, 0.07, 0], 0.035, '#b9c3d6'), rod([-0.7, -0.07, 0], [-0.7 + s * 0.7, -0.07, 0], 0.035, '#b9c3d6'), at(ball(0.28, '#d5322f'), -0.7 + s * 0.7, 0, 0)])], { tip: [-0.7, 0.3, 0], reach: 0.3 }),
      P('ammonia', 'Ammonia, NH₃', 'A pyramid with angles of about 107°.', bond([1.05, 0, 0], nh, 0.62, '#eef1f7', 0.19, '#2f56c0', 0.3), { tip: [1.05, 0.3, 0], reach: 0.3 }),
      P('methane', 'Methane, CH₄', 'Tetrahedral: every angle is 109.5°.', bond([2.7, 0, 0], [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]], 0.66, '#eef1f7', 0.19, '#3c4454', 0.3), { tip: [2.7, 0.3, 0], reach: 0.3 }));
  } },
  { id: 'plant-cell', name: 'Plant cell', subject: 'Biology', note: 'A simplified cell, opened from the top. Parts are not to scale.', build: () => {
    const tray = (w, h, d, c, o) => { const g = new THREE.Group(), t = 0.06; for (const [x, y, z, a, b, e] of [[0, -h / 2, 0, w, t, d], [-w / 2, 0, 0, t, h, d], [w / 2, 0, 0, t, h, d], [0, 0, -d / 2, w, h, t], [0, 0, d / 2, w, h, t]]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(a, b, e), M(c, o)), x, y, z)); return g; };
    const egg = (c, s, x, y, z, o) => { const m = ball(1, c, o); m.scale.set(...s); return at(m, x, y, z); };
    return all(P('wall', 'Cell wall', 'A stiff outer layer of cellulose. Animal cells do not have one.', tray(3.4, 1.3, 2.3, '#7cb342', { opacity: 0.5 }), { tip: [1.7, 0.4, 0.6], away: [0, -1, 0], reach: 0.35 }),
      P('membrane', 'Cell membrane', 'Controls what goes into and out of the cell.', tray(3.2, 1.15, 2.1, '#f2d388', { opacity: 0.65 }), { tip: [1.6, 0.1, -0.6], away: [0, -1, 0], reach: 0.15 }),
      P('nucleus', 'Nucleus', 'Holds the DNA and controls the activities of the cell.', [egg('#8f63c9', [0.42, 0.42, 0.42], -1.0, 0, 0.35), egg('#5d3a99', [0.17, 0.17, 0.17], -0.86, 0.3, 0.5)], { tip: [-1.0, 0.42, 0.35], reach: 0.8, away: [-0.5, 1, 0.3] }),
      P('vacuole', 'Vacuole', 'A large space filled with cell sap. It keeps the cell firm.', egg('#8fc7e8', [0.95, 0.42, 0.62], 0.5, -0.02, -0.15, { opacity: 0.75 }), { tip: [0.5, 0.4, -0.15], reach: 0.6, away: [0, 1, 0] }),
      P('chloroplast', 'Chloroplasts', 'Contain chlorophyll. Photosynthesis happens here.', [[0.2, 0.1, 0.8], [1.2, 0.1, 0.72], [-0.4, 0.1, -0.78], [0.9, 0.1, -0.86], [-1.35, 0.1, -0.45]].map((p) => egg('#2e8b3d', [0.24, 0.12, 0.14], ...p)), { tip: [1.2, 0.22, 0.72], reach: 0.7, away: [1, 0.7, 1] }),
      P('mitochondria', 'Mitochondria', 'Release energy from food in respiration.', [[-0.45, 0.1, 0.8], [1.42, 0.1, 0.1], [-1.35, 0.1, -0.85]].map((p) => egg('#e4703a', [0.2, 0.1, 0.1], ...p)), { tip: [-0.45, 0.2, 0.8], reach: 0.7, away: [-1, 0.7, 1] }));
  } },
  { id: 'dna', name: 'DNA double helix', subject: 'Biology', note: 'A right-handed helix with about 10.5 base pairs in each turn. Bases are drawn as rods.', build: () => {
    const n = 22, up = 0.165, off = 2.4, pos = (i, s) => { const a = (i / 10.5) * 2 * Math.PI + s * off; return [0.7 * Math.cos(a), (i - n / 2) * up, -0.7 * Math.sin(a)]; };
    const strand = (s, c) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: n * 4 + 1 }, (_, i) => new THREE.Vector3(...pos(i / 4, s)))), 200, 0.085, 12), M(c));
    const at2 = 'ATGCCGATTAGCGATACGTTAC', pair = (i, l, r2) => { const a = pos(i + 0.5, 0), b = pos(i + 0.5, 1), m = a.map((v, k) => (v + b[k]) / 2); return [rod(a, m, 0.05, l), rod(m, b, 0.05, r2)]; };
    const C = { A: '#d5322f', T: '#f0a92b', G: '#2e8b3d', C: '#2f56c0' }, other = { A: 'T', T: 'A', G: 'C', C: 'G' };
    const rods = (set) => [...at2].flatMap((b, i) => (set.includes(b) ? pair(i, C[b], C[other[b]]) : []));
    return all(P('one', 'First strand', 'A backbone of sugar and phosphate.', strand(0, '#223f86'), { tip: pos(20, 0), reach: 0.25, away: [-1, 0, 0] }), P('two', 'Second strand', 'Runs in the opposite direction to the first.', strand(1, '#7c8fbf'), { tip: pos(18, 1), reach: 0.25, away: [1, 0, 0] }),
      P('at', 'A–T pairs', 'Adenine (red) always pairs with thymine (yellow), by two hydrogen bonds.', rods('AT'), { tip: pos(6.5, 0).map((v, i) => (i === 1 ? v : 0)), reach: 0 }), P('gc', 'G–C pairs', 'Guanine (green) always pairs with cytosine (blue), by three hydrogen bonds.', rods('GC'), { tip: pos(12.5, 0).map((v, i) => (i === 1 ? v : 0)), reach: 0 }));
  } },
  { id: 'solids', name: 'Solids and volumes', subject: 'Maths', note: 'r is the radius, h the height, l the length and b the width.', build: () => {
    const S = (g, c, x, z) => { const m = new THREE.Mesh(g, M(c)); g.computeBoundingBox(); return at(m, x, -g.boundingBox.min.y, z); };
    const s = (id, n, info, g, c, x, z) => P(id, n, info, S(g, c, x, z), { reach: 0.3 });
    return all(s('cube', 'Cube', 'Volume = a³. Surface area = 6a².', new THREE.BoxGeometry(1, 1, 1), '#2f56c0', -2, 0.8), s('cuboid', 'Cuboid', 'Volume = l × b × h. Surface area = 2(lb + bh + hl).', new THREE.BoxGeometry(1.4, 0.7, 0.9), '#11786f', 0, 0.8), s('sphere', 'Sphere', 'Volume = (4/3)πr³. Surface area = 4πr².', new THREE.SphereGeometry(0.55, 48, 32), '#c92026', 2, 0.8),
      s('cylinder', 'Cylinder', 'Volume = πr²h. Curved surface = 2πrh.', new THREE.CylinderGeometry(0.5, 0.5, 1.1, 64), '#e0a800', -2, -0.9), s('cone', 'Cone', 'Volume = (1/3)πr²h: one third of the cylinder around it.', new THREE.ConeGeometry(0.5, 1.1, 64), '#7a56c4', 0, -0.9), s('prism', 'Triangular prism', 'Volume = area of the triangle × length.', new THREE.CylinderGeometry(0.6, 0.6, 1.1, 3), '#d9743a', 2, -0.9));
  } },
];
export const modelById = (id) => MODELS.find((m) => m.id === id);
