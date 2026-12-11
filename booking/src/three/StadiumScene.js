// The 3D stadium: loads the Blender model, puts a chair on every seat, and
// glides the camera between the overview, a section and the view from a seat.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CATEGORIES, COLORS } from '../lib/venue.js';
import { EventScreens, pinTexture, sectionTag } from './screens.js';

const CHAIR_MODEL = { stadium: 'TPL_Stadium', lounge: 'TPL_Lounge', floor: 'TPL_Floor' };
const UP = new THREE.Vector3(0, 1, 0);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

let modelPromise = null;
function loadModel() {
  modelPromise ??= (async () => {
    const loader = new GLTFLoader();
    try {
      return await loader.loadAsync('venue/stadium.glb');
    } catch {
      // Some static hosts won't serve .glb files: the same model as base64 text
      // (written by `npm run build:portable`).
      const res = await fetch('venue/stadium.glb.txt');
      if (!res.ok) throw new Error('Could not load the stadium model');
      const bytes = Uint8Array.from(atob((await res.text()).trim()), (c) => c.charCodeAt(0));
      return loader.parseAsync(bytes.buffer, '');
    }
  })();
  return modelPromise;
}

export class StadiumScene {
  constructor(
    container,
    { venue, event, onHover, onSeatClick, onGaClick, onView, onReady, onError },
  ) {
    this.container = container;
    this.venue = venue;
    this.event = event;
    this.cb = { onHover, onSeatClick, onGaClick, onView, onReady, onError };
    this.sold = new Set();
    this.selected = new Set();
    this.gaSelected = false;
    this.focusCat = null;
    this.hovered = null; // a seat, 'PIT' or null
    this.mode = 'intro';
    this.paused = false;
    this.disposed = false;
    this.timer = new THREE.Timer();
    this.lowPower =
      window.matchMedia('(pointer: coarse)').matches ||
      Math.min(window.innerWidth, window.innerHeight) < 600;
    this.init().catch((err) => {
      console.error(err);
      this.cb.onError?.(err);
    });
  }

  async init() {
    const { container } = this;
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.lowPower ? 1.5 : 2));
    renderer.setSize(w, h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.className = 'stadium-canvas';
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07050d');
    scene.fog = new THREE.FogExp2('#1d1229', 0.002);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 3000);
    camera.position.set(520, 360, -420);
    this.camera = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enabled = false;
    controls.addEventListener('start', () => {
      controls.autoRotate = false;
    });
    this.controls = controls;

    this.addLights();
    this.addSky();

    const gltf = await loadModel();
    if (this.disposed) return;
    this.screens = new EventScreens(this.event);
    this.setupModel(gltf.scene.clone(true));
    this.buildSeats();
    this.buildBeams();
    this.buildTags();
    this.buildPit();

    if (!this.lowPower) {
      const composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.5, 0.88));
      composer.addPass(new OutputPass());
      this.composer = composer;
    }

    this.bindEvents();
    this.resize();
    renderer.setAnimationLoop(() => this.tick());
    this.intro();
    this.cb.onReady?.();
    window.__stadium = this; // handy for debugging in the console
  }

  // --- Scene setup --------------------------------------------------------

  addLights() {
    const { scene } = this;
    scene.add(new THREE.HemisphereLight('#a7a9ff', '#2a1620', 1.05));
    const flood1 = new THREE.DirectionalLight('#fff1dc', 1.0);
    flood1.position.set(60, 120, 80);
    scene.add(flood1);
    const flood2 = new THREE.DirectionalLight('#d9e2ff', 0.7);
    flood2.position.set(-40, 100, -90);
    scene.add(flood2);
    this.stageLights = [];
    for (const [z, col] of [
      [-14, '#ff4fa8'],
      [0, '#6aa8ff'],
      [14, '#ff4fa8'],
    ]) {
      const spot = new THREE.SpotLight(col, 2600, 120, 0.5, 0.7, 1.6);
      spot.position.set(-55, 32, z);
      spot.target.position.set(-82, 2, z * 0.6);
      scene.add(spot, spot.target);
      this.stageLights.push(spot);
    }
    const crowdWash = new THREE.PointLight('#ff7ac0', 900, 150, 1.6);
    crowdWash.position.set(-60, 30, 0);
    scene.add(crowdWash);
  }

  addSky() {
    const n = 1400;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.random() * 0.45 * Math.PI;
      const r = 1400;
      pos[i * 3] = r * Math.cos(th) * Math.cos(ph);
      pos[i * 3 + 1] = 120 + r * Math.sin(ph);
      pos[i * 3 + 2] = r * Math.sin(th) * Math.cos(ph);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(
      g,
      new THREE.PointsMaterial({ color: '#cfd3ff', size: 2.2, sizeAttenuation: false, fog: false }),
    );
    this.scene.add(stars);
  }

  setupModel(root) {
    this.templates = {};
    const s = this.screens;
    const roof = new THREE.MeshStandardMaterial({
      color: '#ecebf5',
      roughness: 0.85,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.roofMat = roof;
    const led = (map) =>
      new THREE.MeshBasicMaterial({
        map,
        color: new THREE.Color(1.5, 1.5, 1.5),
        toneMapped: false,
      });
    const swap = {
      Membrane: roof,
      Glass: new THREE.MeshStandardMaterial({
        color: '#9cc4ff',
        transparent: true,
        opacity: 0.22,
        roughness: 0.1,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      LED_Main: led(s.mainTex),
      LED_Side: led(s.sideTex),
      LED_Ribbon: led(s.bandTex),
      Floodlight: new THREE.MeshBasicMaterial({
        color: new THREE.Color(3, 2.9, 2.6),
        toneMapped: false,
      }),
      RigLight: new THREE.MeshBasicMaterial({
        color: new THREE.Color(3, 1.2, 2.4),
        toneMapped: false,
      }),
      Ground: new THREE.MeshStandardMaterial({ color: '#07050b', roughness: 1 }),
    };
    // Darker concrete than Blender's preview, for a night-show look.
    const tint = { Concrete: '#4d4a57', Facade: '#2b2833', FloorCover: '#0c0a10' };
    this.rigLightMat = swap.RigLight;
    const remove = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      if (o.name.startsWith('TPL_')) {
        this.templates[o.name] = o.geometry;
        remove.push(o);
        return;
      }
      const name = o.material?.name;
      if (swap[name]) o.material = swap[name];
      else if (o.material) {
        o.material.side = THREE.DoubleSide;
        if (tint[name]) o.material.color.set(tint[name]);
      }
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });
    remove.forEach((o) => o.removeFromParent());
    this.scene.add(root);
  }

  buildSeats() {
    const { venue } = this;
    this.seatMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    this.meshes = [];
    this.meshOfSeat = new Array(venue.seats.length);
    const dummy = new THREE.Object3D();
    const dark = new THREE.Color('#24242c');
    this.catColor = {};
    this.catDim = {};
    for (const [k, c] of Object.entries(CATEGORIES)) {
      this.catColor[k] = new THREE.Color(c.color).lerp(dark, 0.25);
      this.catDim[k] = new THREE.Color(c.color).lerp(dark, 0.82);
    }
    this.colors = {
      selected: new THREE.Color(COLORS.selected).multiplyScalar(1.6),
      sold: new THREE.Color(COLORS.sold),
      closed: new THREE.Color(COLORS.closed),
      hover: new THREE.Color(2, 2, 2),
    };
    for (const sec of venue.sections) {
      if (sec.kind === 'ga') continue;
      const seats = sec.rows.flatMap((r) => r.seats);
      if (!seats.length) continue;
      const geo = this.templates[CHAIR_MODEL[sec.chair]];
      const mesh = new THREE.InstancedMesh(geo, this.seatMat, seats.length);
      mesh.userData = { seats, base: seats[0].index, section: sec };
      seats.forEach((seat, i) => {
        dummy.position.set(seat.pos[0], seat.pos[1], seat.pos[2]);
        dummy.rotation.set(0, seat.yaw, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, this.catColor[sec.cat] || this.colors.closed);
        this.meshOfSeat[seat.index] = mesh;
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
      this.meshes.push(mesh);
    }
    this.pinTex = pinTexture();
    this.pins = new THREE.Group();
    this.scene.add(this.pins);
    this.repaint();
  }

  buildBeams() {
    const geo = new THREE.ConeGeometry(1, 1, 32, 1, true);
    geo.translate(0, -0.5, 0);
    const [c0, c1] = this.event.colors;
    this.beams = [];
    const group = new THREE.Group();
    const make = (origin, color, phase, spread, up) => {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0.15 } },
        vertexShader: `
          varying float vY; varying vec3 vN; varying vec3 vV;
          void main() {
            vY = -position.y;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: `
          uniform vec3 uColor; uniform float uOpacity;
          varying float vY; varying vec3 vN; varying vec3 vV;
          void main() {
            float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
            float fade = pow(1.0 - vY, 1.4) * smoothstep(0.0, 0.04, vY);
            gl_FragColor = vec4(uColor * 1.4, uOpacity * edge * fade);
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(origin);
      m.scale.set(up ? 7 : 9, up ? 120 : 150, up ? 7 : 9);
      m.userData = { phase, spread, up };
      m.frustumCulled = false;
      group.add(m);
      this.beams.push(m);
    };
    for (let i = 0; i < 8; i++) {
      const z = -22 + (i * 44) / 7;
      make(new THREE.Vector3(-71, 24.6, z), i % 2 ? c0 : '#ffffff', i * 0.8, z / 22, false);
    }
    for (let i = 0; i < 6; i++) {
      const z = -24 + (i * 48) / 5;
      make(new THREE.Vector3(-70, 2.4, z), i % 2 ? c1 : c0, i * 1.3, z / 24, true);
    }
    this.scene.add(group);
    this.beamGroup = group;
  }

  updateBeams(t) {
    const d = new THREE.Vector3();
    for (const b of this.beams) {
      const { phase, spread, up } = b.userData;
      if (up) {
        d.set(
          0.35 * Math.sin(t * 0.5 + phase),
          1,
          0.45 * Math.sin(t * 0.37 + phase) + spread * 0.4,
        );
      } else {
        d.set(
          1,
          0.22 + 0.18 * Math.sin(t * 0.45 + phase),
          spread * 0.6 + 0.35 * Math.sin(t * 0.31 + phase * 1.7),
        );
      }
      d.normalize();
      b.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d);
    }
  }

  buildTags() {
    this.tags = new THREE.Group();
    for (const sec of this.venue.sections) {
      if (sec.closed) continue;
      const color = CATEGORIES[sec.cat].color;
      const label = sec.kind === 'ga' ? 'PIT' : sec.id.replace('FL-', 'VIP ');
      const mat = new THREE.SpriteMaterial({
        map: sectionTag(label, color),
        depthTest: false,
        fog: false,
        sizeAttenuation: false,
      });
      const sp = new THREE.Sprite(mat);
      const [x, y, z] = sec.centre;
      const lift = sec.tier === 'lounge' ? 4 : sec.kind === 'bowl' ? 7 : 5;
      sp.position.set(x, z + lift, -y);
      const scale = sec.tier === 'lounge' ? 0.65 : sec.kind === 'bowl' ? 1 : 1.2;
      sp.scale.set(0.05 * scale, 0.01875 * scale, 1);
      sp.renderOrder = 10;
      this.tags.add(sp);
    }
    this.scene.add(this.tags);
  }

  buildPit() {
    const pit = this.venue.sectionById.get('PIT');
    const xs = pit.outline.map((p) => p[0]);
    const ys = pit.outline.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    const geo = new THREE.PlaneGeometry(x1 - x0, y1 - y0);
    geo.rotateX(-Math.PI / 2);
    this.pitMat = new THREE.MeshBasicMaterial({
      color: CATEGORIES.pit.color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    const m = new THREE.Mesh(geo, this.pitMat);
    m.position.set((x0 + x1) / 2, 0.12, -(y0 + y1) / 2);
    m.userData.pit = true;
    this.pitMesh = m;
    this.scene.add(m);
  }

  // --- Colours ------------------------------------------------------------

  seatColor(seat) {
    const sec = seat.sec;
    if (sec.closed) return this.colors.closed;
    if (this.selected.has(seat.id)) return this.colors.selected;
    if (this.hovered === seat) return this.colors.hover;
    if (this.sold.has(seat.id)) return this.colors.sold;
    if (this.focusCat && sec.cat !== this.focusCat) return this.catDim[sec.cat];
    return this.catColor[sec.cat];
  }

  paintSeat(seat) {
    const mesh = this.meshOfSeat[seat.index];
    if (!mesh) return;
    mesh.setColorAt(seat.index - mesh.userData.base, this.seatColor(seat));
    mesh.instanceColor.needsUpdate = true;
  }

  repaint() {
    if (!this.meshes) return;
    for (const mesh of this.meshes) {
      const { seats } = mesh.userData;
      for (let i = 0; i < seats.length; i++) mesh.setColorAt(i, this.seatColor(seats[i]));
      mesh.instanceColor.needsUpdate = true;
    }
    this.updatePins();
    this.updatePit();
  }

  updatePins() {
    if (!this.pins) return;
    this.pins.clear();
    for (const id of this.selected) {
      const seat = this.venue.byId.get(id);
      if (!seat) continue;
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.pinTex,
          sizeAttenuation: false,
          depthTest: false,
          fog: false,
        }),
      );
      sp.center.set(0.5, 0);
      sp.scale.set(0.028, 0.035, 1);
      sp.position.set(seat.pos[0], seat.pos[1] + 1.1, seat.pos[2]);
      sp.renderOrder = 20;
      sp.userData.baseY = sp.position.y;
      this.pins.add(sp);
    }
  }

  updatePit() {
    if (!this.pitMat) return;
    const hover = this.hovered === 'PIT';
    this.pitMat.opacity = this.gaSelected
      ? 0.4
      : hover
        ? 0.22
        : this.focusCat === 'pit'
          ? 0.16
          : 0.05;
    this.pitMat.color.set(this.gaSelected ? COLORS.selected : CATEGORIES.pit.color);
  }

  // Called by the page whenever availability or the chosen seats change.
  setState({ sold, selected, ga, focusCat }) {
    if (sold) this.sold = sold;
    if (selected) this.selected = new Set(selected);
    if (ga !== undefined) this.gaSelected = ga;
    if (focusCat !== undefined) this.focusCat = focusCat;
    this.repaint();
  }

  setEvent(event) {
    this.event = event;
    this.screens?.setEvent(event);
  }

  setPaused(p) {
    this.paused = p;
    if (!p) this.resize();
  }

  // --- Camera -------------------------------------------------------------

  overviewPose() {
    const aspect = this.camera.aspect;
    const vfov = THREE.MathUtils.degToRad(45);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const dist =
      Math.max(112 / Math.tan(hfov / 2), 120 / Math.tan(vfov / 2)) * (aspect < 1 ? 0.97 : 0.86);
    const dir = new THREE.Vector3(1, 1.35, 0.32).normalize();
    const target = new THREE.Vector3(-8, 0, 0);
    return { pos: target.clone().addScaledVector(dir, dist), target, fov: 45 };
  }

  sectionPose(sec) {
    const [x, y, z] = sec.centre;
    const c = new THREE.Vector3(x, z, -y);
    const n = new THREE.Vector3(sec.normal[0], 0, -sec.normal[1]);
    if (sec.kind === 'bowl') {
      const far = this.camera.aspect < 1 ? 85 : 60;
      return {
        pos: c
          .clone()
          .addScaledVector(n, -far)
          .add(new THREE.Vector3(0, 34, 0)),
        target: c.clone().addScaledVector(n, -6),
        fov: 50,
      };
    }
    const far = this.camera.aspect < 1 ? 70 : 48;
    return {
      pos: c
        .clone()
        .addScaledVector(n, far)
        .add(new THREE.Vector3(0, 32, 0)),
      target: c,
      fov: 50,
    };
  }

  seatPose(seat) {
    const eye = new THREE.Vector3(seat.pos[0], seat.pos[1] + 1.18, seat.pos[2]);
    eye.x += seat.dir[0] * 0.08;
    eye.z += seat.dir[1] * 0.08;
    const target = new THREE.Vector3(...this.venue.stageFocus);
    return { pos: eye, target, fov: this.camera.aspect < 1 ? 70 : 58, seat: true };
  }

  pitPose() {
    return {
      pos: new THREE.Vector3(-49, 1.75, -9),
      target: new THREE.Vector3(...this.venue.stageFocus),
      fov: this.camera.aspect < 1 ? 70 : 60,
      seat: true,
    };
  }

  flyTo(pose, mode, payload, duration = 2000) {
    const { camera, controls } = this;
    const from = { pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov };
    // If we were looking around from a seat, the orbit target sits right in
    // front of the eye; use where the camera actually looks instead.
    if (this.mode === 'seat') {
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      from.target = camera.position.clone().addScaledVector(dir, 60);
    }
    const dist = from.pos.distanceTo(pose.pos);
    this.tween = {
      from,
      to: pose,
      mode,
      payload,
      t0: performance.now(),
      dur: Math.min(3200, Math.max(900, duration * (0.55 + dist / 500))),
      arc: Math.min(40, dist * 0.12),
    };
    controls.enabled = false;
    controls.autoRotate = false;
    this.mode = 'moving';
    this.cb.onView?.('moving', payload);
  }

  stepTween(now) {
    const tw = this.tween;
    const { camera, controls } = this;
    const t = Math.min(1, (now - tw.t0) / tw.dur);
    const e = ease(t);
    camera.position.lerpVectors(tw.from.pos, tw.to.pos, e);
    camera.position.y += Math.sin(Math.PI * e) * tw.arc;
    const target = new THREE.Vector3().lerpVectors(tw.from.target, tw.to.target, e);
    camera.fov = THREE.MathUtils.lerp(tw.from.fov, tw.to.fov, e);
    camera.updateProjectionMatrix();
    camera.lookAt(target);
    if (t < 1) return;
    this.tween = null;
    this.mode = tw.mode;
    if (tw.to.seat) {
      // Look around from the seat: orbit a point just in front of the eye.
      const dir = target.clone().sub(camera.position).normalize();
      controls.target.copy(camera.position).addScaledVector(dir, 0.6);
      Object.assign(controls, {
        enableZoom: false,
        enablePan: false,
        rotateSpeed: -0.35,
        minDistance: 0.1,
        maxDistance: 5,
        minPolarAngle: 0.3,
        maxPolarAngle: Math.PI - 0.3,
      });
    } else {
      controls.target.copy(target);
      Object.assign(controls, {
        enableZoom: true,
        enablePan: true,
        rotateSpeed: 0.6,
        minDistance: 15,
        maxDistance: 900,
        minPolarAngle: 0,
        maxPolarAngle: 1.42,
      });
      controls.screenSpacePanning = false;
    }
    controls.enabled = true;
    if (tw.mode === 'overview') {
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.35;
    }
    controls.update();
    this.cb.onView?.(tw.mode, tw.payload);
  }

  intro() {
    const pose = this.overviewPose();
    this.camera.position.set(420, 300, -460);
    this.controls.target.set(-8, 0, 0);
    this.flyTo(pose, 'overview', null, 3600);
    this.tween.dur = 3600;
    this.tween.arc = 0;
  }

  flyToOverview() {
    this.flyTo(this.overviewPose(), 'overview', null);
  }

  flyToSection(sec) {
    if (sec.kind === 'ga') return this.flyToPit();
    this.flyTo(this.sectionPose(sec), 'section', sec);
  }

  flyToSeat(seat) {
    this.flyTo(this.seatPose(seat), 'seat', seat, 2400);
  }

  flyToPit() {
    this.flyTo(this.pitPose(), 'seat', 'PIT', 2400);
  }

  // --- Input --------------------------------------------------------------

  bindEvents() {
    const el = this.renderer.domElement;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.down = null;
    this.onMove = (e) => {
      const r = el.getBoundingClientRect();
      this.pointer.set(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        -((e.clientY - r.top) / r.height) * 2 + 1,
      );
      this.pointerPx = [e.clientX - r.left, e.clientY - r.top];
      this.hoverDirty = e.pointerType === 'mouse';
      if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 6)
        this.down.moved = true;
    };
    this.onDown = (e) => {
      this.down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
    };
    this.onUp = (e) => {
      const d = this.down;
      this.down = null;
      if (!d || d.moved || performance.now() - d.t > 700 || this.tween) return;
      this.onMove(e);
      const hit = this.pick();
      if (hit === 'PIT') this.cb.onGaClick?.();
      else if (hit) this.cb.onSeatClick?.(hit);
    };
    this.onLeave = () => this.setHover(null);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointerleave', this.onLeave);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.container);
  }

  pick() {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects([...this.meshes, this.pitMesh], false);
    for (const h of hits) {
      if (h.object.userData.pit) return 'PIT';
      if (h.instanceId !== undefined) return h.object.userData.seats[h.instanceId];
    }
    return null;
  }

  setHover(target) {
    if (target === this.hovered) return;
    const prev = this.hovered;
    this.hovered = target;
    if (prev && prev !== 'PIT') this.paintSeat(prev);
    if (target && target !== 'PIT') this.paintSeat(target);
    this.updatePit();
    this.renderer.domElement.style.cursor = target ? 'pointer' : '';
    this.cb.onHover?.(target, this.pointerPx);
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h || !this.renderer) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
  }

  // --- Frame loop ---------------------------------------------------------

  tick() {
    if (this.paused) return;
    this.timer.update();
    const dt = Math.min(0.05, this.timer.getDelta());
    const now = performance.now();
    const t = now / 1000;
    if (this.tween) this.stepTween(now);
    else this.controls.update();

    if (this.hoverDirty && !this.tween && !this.down) {
      this.hoverDirty = false;
      this.setHover(this.pick());
    }

    const cam = this.camera.position;
    // See through the roof from above; a solid roof from the seats.
    const roofTarget = cam.y > 44 ? 0 : 0.92;
    this.roofMat.opacity += (roofTarget - this.roofMat.opacity) * Math.min(1, dt * 5);
    this.roofMat.visible = this.roofMat.opacity > 0.02;
    // Thinner haze when far away, so the overview stays crisp.
    this.scene.fog.density = 0.42 / Math.max(190, cam.length());
    // Section tags only in the overview and section views.
    // (three.js hides an object only when visible is exactly false)
    this.tags.visible =
      this.mode === 'overview' || this.mode === 'section' || Boolean(this.tween && cam.y > 60);

    this.screens.update(now, dt);
    this.updateBeams(t);
    const pulse = 0.85 + 0.15 * Math.sin(t * 3);
    this.rigLightMat.color.setRGB(3 * pulse, 1.2 * pulse, 2.4 * pulse);
    for (const [i, s] of this.stageLights.entries()) {
      s.target.position.z = Math.sin(t * 0.6 + i * 2) * 14;
    }
    for (const p of this.pins.children)
      p.position.y = p.userData.baseY + Math.abs(Math.sin(t * 2.4)) * 0.5;

    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    if (!this.renderer) return;
    this.renderer.setAnimationLoop(null);
    const el = this.renderer.domElement;
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointerleave', this.onLeave);
    this.ro?.disconnect();
    this.controls.dispose();
    this.screens?.dispose();
    this.scene.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.material?.map) o.material.map.dispose();
    });
    this.composer?.dispose();
    this.renderer.dispose();
    el.remove();
  }
}
