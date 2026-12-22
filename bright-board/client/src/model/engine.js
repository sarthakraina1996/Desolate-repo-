// The 3D view used by model files and the built-in library: orbit, sections, measuring, hiding,
// labels and pictures for the board. It draws only when something changes.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

let count = 0;
export function createViewer(host, { onDraw = () => {} } = {}) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false }); }
  catch { throw new Error('3D is not available in this browser. Turn on hardware acceleration, or open Bright Board in another browser.'); }
  const canvas = renderer.domElement;
  canvas.className = 'model-canvas';
  canvas.tabIndex = 0;
  host.prepend(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c4dc, 2.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  scene.add(sun, camera);
  const world = new THREE.Group();
  scene.add(world);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false;
  controls.zoomToCursor = true;
  let radius = 1, box = new THREE.Box3(), parts = new Map(), plane = null, cut = null, frame = 0, spin = null, root = null, gone = false;

  const draw = () => { frame = 0; if (gone) return; sun.position.copy(camera.position).add(new THREE.Vector3(radius, radius * 2, radius * 0.5)); renderer.render(scene, camera); onDraw(); };
  const render = () => { if (!frame && !gone) frame = requestAnimationFrame(draw); };
  controls.addEventListener('change', render);
  const resize = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(w, h, false); camera.aspect = w / h; const up = h > 320 ? 30 : 0; if (up) camera.setViewOffset(w, h, 0, up, w, h); else camera.clearViewOffset(); camera.updateProjectionMatrix(); render(); }; // moved up a little, clear of the toolbar
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  const measureBox = () => { world.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(world, true); radius = Math.max(1e-4, box.getSize(new THREE.Vector3()).length() / 2); };
  const VIEWS = { iso: [1, 0.75, 1.2], front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], top: [0, 1, 0.0001] };
  // How far back the camera must be for the whole model to be in view, from any side.
  const distance = (d) => {
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), d).normalize(), up = new THREE.Vector3().crossVectors(d, right);
    const ty = Math.tan((camera.fov * Math.PI) / 360) * 0.86, tx = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * 0.9, c = box.getCenter(new THREE.Vector3());
    let far = 0;
    for (let i = 0; i < 8; i++) { const v = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c); far = Math.max(far, v.dot(d) + Math.max(Math.abs(v.dot(right)) / tx, Math.abs(v.dot(up)) / ty)); }
    return far;
  };
  const view = (name = 'iso') => {
    const c = box.getCenter(new THREE.Vector3()), d = new THREE.Vector3(...(VIEWS[name] || VIEWS.iso)).normalize();
    const fit = distance(d);
    camera.near = radius / 200; camera.far = radius * 60; camera.updateProjectionMatrix();
    camera.position.copy(c).addScaledVector(d, fit);
    controls.target.copy(c); controls.minDistance = radius / 50; controls.maxDistance = radius * 20;
    controls.update(); render();
  };
  const partOf = (o) => { while (o && o !== world) { if (o.userData.part) return o; o = o.parent; } return null; };
  const mats = (o, f) => o.traverse((m) => { if (m.isMesh) [m.material].flat().forEach(f); });

  let changed = 0;
  const api = {
    id: ++count, changes: () => changed,
    THREE, camera, canvas, render, view, resize,
    set(model, { upright = false, look = 'iso' } = {}) {
      changed++;
      world.clear(); parts = new Map();
      root = model.root;
      world.add(root);
      world.rotation.x = !!model.zUp !== upright ? -Math.PI / 2 : 0;
      // Thin lines along the edges, so pale parts read clearly. Skipped on very heavy models.
      if (!model.builtin && (model.triangles || 0) < 300_000) {
        const pen = new THREE.LineBasicMaterial({ color: 0x33415f, transparent: true, opacity: 0.55 }), meshes = [];
        root.traverse((o) => o.isMesh && meshes.push(o));
        for (const m of meshes) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), pen));
      }
      root.traverse((o) => { if (o.userData.part) { parts.set(o.userData.part.id, o); o.userData.home = o.position.clone(); } });
      measureBox(); resize(); view(look);
    },
    parts: () => [...parts.values()].map((o) => o.userData.part),
    size: () => box.getSize(new THREE.Vector3()).toArray(),
    hide(ids) { changed++; const h = new Set(ids); for (const [id, o] of parts) o.visible = !h.has(id); render(); },
    choose(id) { for (const [k, o] of parts) mats(o, (m) => { if (!m.emissive) return; m.userData.was ??= m.emissive.getHex(); m.emissive.setHex(k === id ? 0x2f56c0 : m.userData.was); m.emissiveIntensity = k === id ? 0.55 : 1; }); render(); },
    // A cut through the model, from 0 (nothing removed) to 1, along one axis.
    section(axis, t) {
      changed++;
      cut = axis ? { axis, t } : null;
      if (!axis) plane = null;
      else { const i = 'xyz'.indexOf(axis), n = new THREE.Vector3(); n.setComponent(i, -1); plane = new THREE.Plane(n, box.max.getComponent(i) - t * (box.max.getComponent(i) - box.min.getComponent(i)) + radius * 1e-4); }
      renderer.clippingPlanes = plane ? [plane] : []; render();
    },
    explode(t) {
      changed++;
      const c = box.getCenter(new THREE.Vector3());
      for (const o of parts.values()) {
        const home = o.userData.home; o.position.copy(home);
        if (!t) continue;
        const way = o.userData.part.away ? new THREE.Vector3(...o.userData.part.away) : new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).sub(c);
        if (way.length() < radius * 0.02) continue;
        const q = o.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
        o.position.add(way.normalize().multiplyScalar(t * radius * (o.userData.part.reach ?? 0.7)).applyQuaternion(q));
      }
      render();
    },
    spin(on) {
      cancelAnimationFrame(spin); spin = null;
      if (!on) return;
      let last = performance.now();
      const go = (now) => { if (gone) return; const a = (now - last) / 6000; last = now; camera.position.sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), a).add(controls.target); controls.update(); render(); spin = requestAnimationFrame(go); };
      spin = requestAnimationFrame(go);
    },
    // What is under a point of the pane: the part and the exact place, in the model's own axes.
    pick(x, y, snap = true) {
      const r = canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects([...parts.values()].filter((o) => o.visible), true).find((h) => h.object.isMesh && (!plane || plane.distanceToPoint(h.point) >= 0) && !partOf(h.object)?.userData.part.ghost);
      if (!hit) return null;
      let p = hit.point;
      if (snap && hit.face) {
        // A corner within 14 pixels wins over the exact spot pressed.
        const pos = hit.object.geometry.attributes.position; let best = 14;
        for (const i of [hit.face.a, hit.face.b, hit.face.c]) { const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(hit.object.matrixWorld), s = api.toScreen(v), d = Math.hypot(s.x - (x - r.left), s.y - (y - r.top)); if (d < best) { best = d; p = v; } }
      }
      return { part: partOf(hit.object)?.userData.part || null, at: world.worldToLocal(p.clone()).toArray() };
    },
    toScreen(v) { const q = v.clone().project(camera); return { x: ((q.x + 1) / 2) * host.clientWidth, y: ((1 - q.y) / 2) * host.clientHeight, front: q.z < 1 }; },
    project(at) { return api.toScreen(world.localToWorld(new THREE.Vector3(...at))); },
    // Where each part can be seen: the view is drawn small with one flat colour for each part, solid
    // parts first and glassy ones apart, and each label points at the middle of what shows.
    spots() {
      const w = 180, h = Math.max(40, Math.round((w * host.clientHeight) / Math.max(1, host.clientWidth)));
      const target = new THREE.WebGLRenderTarget(w, h), list = [...parts.values()].filter((o) => o.visible), flat = [], lines = [], out = new Map();
      scene.traverse((o) => { if (o.isLine && o.visible) { o.visible = false; lines.push(o); } });
      const glassy = (m) => [m.material].flat()[0].transparent;
      list.forEach((o, i) => o.traverse((m) => { if (m.isMesh) flat.push({ m, was: m.material, glass: glassy(m), id: new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false, color: new THREE.Color().setRGB((i + 1) / 255, 0, 0, THREE.LinearSRGBColorSpace) }) }); }));
      const px = new Uint8Array(w * h * 4);
      for (const glass of [false, true]) {
        for (const f of flat) { f.m.material = f.id; f.m.visible = f.glass === glass; }
        renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera); renderer.readRenderTargetPixels(target, 0, 0, w, h, px);
        const sum = new Map();
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = px[(y * w + x) * 4]; if (!i) continue; const s = sum.get(i) || { n: 0, x: 0, y: 0, p: [] }; s.n++; s.x += x; s.y += y; s.p.push(x, y); sum.set(i, s); }
        for (const [i, s] of sum) {
          if (s.n < 4 || !list[i - 1]) continue;
          const cx = s.x / s.n, cy = s.y / s.n; let best = Infinity, at = null;
          for (let k = 0; k < s.p.length; k += 2) { const d = (s.p[k] - cx) ** 2 + (s.p[k + 1] - cy) ** 2; if (d < best) { best = d; at = [s.p[k], s.p[k + 1]]; } }
          out.set(list[i - 1].userData.part.id, { x: ((at[0] + 0.5) / w) * host.clientWidth, y: (1 - (at[1] + 0.5) / h) * host.clientHeight, front: true });
        }
      }
      renderer.setRenderTarget(null); target.dispose();
      for (const f of flat) { f.m.material = f.was; f.m.visible = true; f.id.dispose(); }
      for (const l of lines) l.visible = true;
      return out;
    },
    // Where a part's label points when it is hidden behind others: a given place on it, or its middle.
    anchor(id) { const o = parts.get(id); if (!o || !o.visible) return null; const p = o.userData.part; return api.toScreen(p.tip ? o.parent.localToWorld(new THREE.Vector3(...p.tip).add(o.position).sub(o.userData.home)) : new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())); },
    async picture(background = '#ffffff') {
      const was = renderer.getPixelRatio();
      renderer.setPixelRatio(2); renderer.setSize(host.clientWidth, host.clientHeight, false);
      scene.background = new THREE.Color(background);
      renderer.render(scene, camera);
      const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
      c.getContext('2d').drawImage(canvas, 0, 0);
      scene.background = null; renderer.setPixelRatio(was); resize();
      return c;
    },
    cut: () => cut,
    dispose() { gone = true; cancelAnimationFrame(frame); cancelAnimationFrame(spin); ro.disconnect(); controls.dispose(); world.traverse((o) => { if (o.isMesh || o.isLine) { o.geometry.dispose(); [o.material].flat().forEach((m) => { m.map?.dispose(); m.dispose(); }); } }); renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); },
  };
  return api;
}
