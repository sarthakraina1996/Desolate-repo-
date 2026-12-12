// The 3D stadium: loads the Blender model, puts a chair on every seat, and
// glides the camera between the overview, a section and the view from a seat.
//
// Seats far away are a dozen faces each; the ones round the camera in the
// seat view swap to the detailed Blender chair (moulded shell, steel
// pedestal), lit by the floodlights with real shadows on desktop.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CATEGORIES, COLORS } from '../lib/venue.js';
import { EventScreens, grassTexture, pinTexture, sectionTag, signTexture } from './screens.js';

const CHAIR_MODEL = {
  stadium: 'TPL_Stadium',
  club: 'TPL_Club',
  lounge: 'TPL_Lounge',
  floor: 'TPL_Floor',
};
const CHAIR_DETAIL = {
  stadium: 'TPL_StadiumHi',
  club: 'TPL_ClubHi',
  lounge: 'TPL_LoungeHi',
  floor: 'TPL_FloorHi',
};
// How long the pointer rests on a block before it lights up (ms).
const HOVER_DELAY = 180;
// Tread heights of the first rows of the middle and upper tiers (see blender/build_arena.py).
const FRONT_ROW_HEIGHTS = [18.4, 32.0];
// What the seats really look like (the same colours as the Blender build),
// used in the view from a seat. Light grey accent seats make the pattern.
const REAL_COLOR = {
  stadium: '#1c2c68',
  accent: '#cfd4de',
  club: '#1b2350',
  lounge: '#b0845a',
  floor: '#19191d',
};
const KEY_DIR = new THREE.Vector3(0.35, 1, 0.45).normalize(); // floodlights, high over the field
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const damp = (dt, rate) => 1 - Math.exp(-dt * rate);
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

let modelPromise = null;
function loadModel() {
  modelPromise ??= (async () => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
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

// A chair template as plain float geometry at the origin. The compressed
// model stores positions quantized with the scale in the node transform;
// templates sit 500 m below the stadium in Blender.
function bakeTemplate(o) {
  const src = o.geometry;
  const m = new THREE.Matrix4().makeTranslation(0, 500, 0).multiply(o.matrixWorld);
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  const pos = src.getAttribute('position');
  const nor = src.getAttribute('normal');
  const uv = src.getAttribute('uv');
  const n = pos.count;
  const P = new Float32Array(n * 3);
  const N = new Float32Array(n * 3);
  const U = new Float32Array(n * 2);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m).toArray(P, i * 3);
    if (nor) v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize().toArray(N, i * 3);
    if (uv) {
      U[i * 2] = uv.getX(i);
      U[i * 2 + 1] = uv.getY(i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  if (src.index) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(src.index.array), 1));
  if (!nor) g.computeVertexNormals();
  return g;
}

export class StadiumScene {
  constructor(
    container,
    { venue, event, onHover, onSeatClick, onSectionClick, onGaClick, onView, onReady, onError },
  ) {
    this.container = container;
    this.venue = venue;
    this.event = event;
    this.stadiumMode = venue.mode; // concert, cricket or football
    this.cb = { onHover, onSeatClick, onSectionClick, onGaClick, onView, onReady, onError };
    this.sold = new Set();
    this.selected = new Set();
    this.gaSelected = false;
    this.focusCat = null;
    this.hovered = null; // a seat, a section (in the overview), 'PIT' or null
    this.mode = 'intro';
    this.viewing = null; // the seat (or 'PIT') the camera sits at in seat mode
    this.look = { yaw: 0, pitch: 0, tYaw: 0, tPitch: 0, fov: 58, tFov: 58 };
    this.real = { value: 0 }; // 0: price colours, 1: the seats' real colours
    this.detailOf = new Map(); // seat index -> its detailed chair { mesh, i }
    this.paused = false;
    this.disposed = false;
    this.timer = new THREE.Timer();
    this.lowPower =
      window.matchMedia('(pointer: coarse)').matches ||
      Math.min(window.innerWidth, window.innerHeight) < 600;
    this.shadows = !this.lowPower;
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
    if (this.shadows) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false; // the lights stand still: redraw on demand
    }
    renderer.domElement.className = 'stadium-canvas';
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b1030');
    scene.fog = new THREE.FogExp2('#1b1f4a', 0.002);
    this.scene = scene;

    // The near plane moves with the camera (see tick) so the depth buffer
    // stays precise: that keeps the field, track and floor from flickering.
    const camera = new THREE.PerspectiveCamera(45, w / h, 1, 3000);
    this.look.fov = this.look.tFov = w / h < 1 ? 70 : 58;
    camera.position.set(600, 420, -480);
    this.camera = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enabled = false;
    controls.addEventListener('start', () => {
      controls.autoRotate = false;
    });
    controls.zoomToCursor = true;
    this.controls = controls;

    this.addLights();
    this.addSky();
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const gltf = await loadModel();
    if (this.disposed) return;
    this.screens = new EventScreens(this.event);
    this.setupModel(gltf.scene.clone(true));
    this.buildSeats();
    this.buildDetail();
    if (this.stadiumMode === 'concert') this.buildBeams();
    this.buildTags();
    this.buildPit();
    this.buildSigns();

    if (!this.lowPower) {
      const composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.5, 0.88);
      composer.addPass(this.bloom);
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
    scene.add(new THREE.HemisphereLight('#b9c2ff', '#2a2440', 1.0));
    // The key light: floodlights on the roof ring. It casts the shadows.
    const key = new THREE.DirectionalLight('#fff1dc', 1.35);
    key.position.copy(KEY_DIR).multiplyScalar(200);
    scene.add(key, key.target);
    if (this.shadows) {
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.02;
      key.shadow.radius = 2;
    }
    this.key = key;
    const flood2 = new THREE.DirectionalLight('#d9e2ff', 0.7);
    flood2.position.set(-40, 100, -90);
    scene.add(flood2);
    this.stageLights = [];
    if (this.stadiumMode !== 'concert') {
      // Sports: an even floodlit field.
      const fill = new THREE.DirectionalLight('#ffffff', 0.55);
      fill.position.set(60, 120, 80);
      scene.add(fill);
      return;
    }
    for (const [z, col] of [
      [-14, '#ff4fa8'],
      [0, '#6aa8ff'],
      [14, '#ff4fa8'],
    ]) {
      const spot = new THREE.SpotLight(col, 2600, 120, 0.5, 0.7, 1.6);
      spot.position.set(-56, 30, z);
      spot.target.position.set(-74, 4, z * 0.6);
      scene.add(spot, spot.target);
      this.stageLights.push(spot);
    }
    const crowdWash = new THREE.PointLight('#ff7ac0', 380, 120, 1.6);
    crowdWash.position.set(-58, 28, 0);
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
      color: '#eef0f8',
      roughness: 0.7,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.roofMat = roof;
    const led = (map, k = 1.4) =>
      new THREE.MeshBasicMaterial({
        map,
        color: new THREE.Color(k, k, k),
        toneMapped: false,
        side: THREE.DoubleSide,
      });
    const glow = (r, g, b) =>
      new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), toneMapped: false });
    const swap = {
      Membrane: roof,
      Glass: new THREE.MeshStandardMaterial({
        color: '#b9d6ff',
        transparent: true,
        opacity: 0.2,
        roughness: 0.05,
        metalness: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      Net: new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      LED_Main: led(s.arenaTex),
      LED_Side: led(s.sideTex),
      LED_Ribbon: led(s.bandTex, 1.2),
      LED_Board: led(s.boardTex, 1.2),
      LED_Stage: led(s.mainTex, 1.0),
      LED_StageSide: led(s.sideTex, 1.0),
      Floodlight: glow(1.9, 1.85, 1.7),
      WarmLight: glow(2.2, 1.5, 0.9),
      StepLight: glow(1.6, 1.8, 2.4),
      AccentBlue: glow(0.25, 0.45, 1.7),
      RigLight: glow(3, 1.2, 2.4),
      Grass: new THREE.MeshStandardMaterial({
        map: grassTexture(),
        roughness: 0.95,
        polygonOffset: true,
        polygonOffsetFactor: 2,
        polygonOffsetUnits: 8,
      }),
      Plaza: new THREE.MeshStandardMaterial({
        color: '#24232b',
        roughness: 1,
        polygonOffset: true,
        polygonOffsetFactor: 4,
        polygonOffsetUnits: 16,
      }),
    };
    // Flat layers on the field, pushed back in depth from the ones laid over
    // them, so they never shimmer through each other.
    const layer = { PitchClay: 1 };
    const noShadow = new Set([
      'Membrane',
      'Glass',
      'Net',
      'Plaza',
      'Grass',
      'LED_Main',
      'LED_Side',
      'LED_Ribbon',
      'LED_Board',
      'StepLight',
      'WarmLight',
    ]);
    this.rigLightMat = swap.RigLight;
    // Only the set for this event: the stage, or the cricket or football markings.
    for (const m of ['concert', 'cricket', 'football']) {
      const g = root.getObjectByName(`MODE_${m}`);
      if (g) g.visible = m === this.stadiumMode;
    }
    root.updateMatrixWorld(true);
    const remove = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      if (o.name.startsWith('TPL_')) {
        this.templates[o.name] = bakeTemplate(o);
        remove.push(o);
        return;
      }
      const name = o.material?.name;
      if (this.shadows) {
        o.receiveShadow = name !== 'Membrane' && name !== 'Glass' && name !== 'Net';
        o.castShadow = !noShadow.has(name);
      }
      if (swap[name]) o.material = swap[name];
      else if (o.material) {
        o.material.side = THREE.DoubleSide;
        // Brushed, not mirror-polished: no glare off the roof ring.
        if (name === 'Steel' || name === 'Truss') {
          o.material.roughness = Math.max(0.5, o.material.roughness);
          o.material.metalness = Math.min(0.55, o.material.metalness);
        }
        if (layer[name]) {
          o.material.polygonOffset = true;
          o.material.polygonOffsetFactor = layer[name];
          o.material.polygonOffsetUnits = layer[name] * 4;
        }
      }
      o.matrixAutoUpdate = false;
    });
    remove.forEach((o) => o.removeFromParent());
    this.scene.add(root);
  }

  // One material for every chair. Each instance carries two colours: the
  // price colour (instanceColor) and the seat's real colour (realColor);
  // uReal blends between them. The chair's UVs hold a metal mask (u) and
  // the occlusion baked in Blender (v), so steel stays steel whatever the tint.
  makeSeatMaterial() {
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.48,
      metalness: 0,
      envMap: this.envMap,
      envMapIntensity: 0.32,
    });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uReal = this.real;
      sh.vertexShader = sh.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec2 chairUv;
          attribute vec3 realColor;
          uniform float uReal;
          varying float vMetal;
          varying float vAO;`,
        )
        .replace(
          '#include <color_vertex>',
          `#include <color_vertex>
          vColor.rgb = mix(vColor.rgb, realColor, uReal);
          vMetal = chairUv.x;
          vAO = 1.0 - chairUv.y; // glTF stores V flipped`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying float vMetal;
          varying float vAO;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.2, 0.22), vMetal) * vAO;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.3, vMetal);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          metalnessFactor = mix(metalnessFactor, 0.85, vMetal);`,
        );
    };
    mat.customProgramCacheKey = () => 'bzl-seat-1';
    return mat;
  }

  // A chair model for n instances: the template's shape plus per-instance colours.
  chairGeometry(name, n) {
    const tpl = this.templates[name];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', tpl.getAttribute('position'));
    geo.setAttribute('normal', tpl.getAttribute('normal'));
    const uv = tpl.getAttribute('uv');
    geo.setAttribute(
      'chairUv',
      uv || new THREE.BufferAttribute(new Float32Array(tpl.getAttribute('position').count * 2), 2),
    );
    if (tpl.index) geo.setIndex(tpl.index);
    geo.setAttribute('realColor', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
    return geo;
  }

  buildSeats() {
    const { venue } = this;
    this.seatMat = this.makeSeatMaterial();
    this.meshes = [];
    this.meshOfSeat = new Array(venue.seats.length);
    const dummy = new THREE.Object3D();
    const dark = new THREE.Color('#24242c');
    this.catColor = {};
    this.catDim = {};
    this.catHover = {};
    for (const [k, c] of Object.entries(CATEGORIES)) {
      this.catColor[k] = new THREE.Color(c.color).lerp(dark, 0.25);
      this.catDim[k] = new THREE.Color(c.color).lerp(dark, 0.82);
      // A gentle lift towards white: bright enough to see, not so bright
      // that the glow pass makes the block flare.
      this.catHover[k] = this.catColor[k].clone().lerp(new THREE.Color(1, 1, 1), 0.35);
    }
    this.colors = {
      selected: new THREE.Color(COLORS.selected).multiplyScalar(1.6),
      sold: new THREE.Color(COLORS.sold),
      closed: new THREE.Color(COLORS.closed),
      hover: new THREE.Color(1.15, 1.15, 1.15),
    };
    // Real colours, each seat a touch lighter or darker (sun, wear).
    this.realBase = new Float32Array(venue.seats.length * 3);
    const tmp = new THREE.Color();
    let seed = 12345;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const seat of venue.seats) {
      tmp
        .set(seat.accent ? REAL_COLOR.accent : REAL_COLOR[seat.sec.chair] || REAL_COLOR.stadium)
        .multiplyScalar(0.9 + 0.18 * rand());
      tmp.toArray(this.realBase, seat.index * 3);
    }
    for (const sec of venue.sections) {
      if (sec.kind === 'ga') continue;
      const seats = sec.rows.flatMap((r) => r.seats);
      if (!seats.length) continue;
      const geo = this.chairGeometry(CHAIR_MODEL[sec.chair], seats.length);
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
      mesh.castShadow = mesh.receiveShadow = this.shadows;
      this.scene.add(mesh);
      this.meshes.push(mesh);
    }
    this.pinTex = pinTexture();
    this.pins = new THREE.Group();
    this.scene.add(this.pins);
    this.repaint();
  }

  // Detailed chairs, swapped in for the seats round the camera.
  buildDetail() {
    const cap = this.lowPower ? 900 : 2400;
    this.detail = {};
    for (const [kind, name] of Object.entries(CHAIR_DETAIL)) {
      if (!this.templates[name]) continue;
      const mesh = new THREE.InstancedMesh(this.chairGeometry(name, cap), this.seatMat, cap);
      mesh.count = 0;
      mesh.userData = { seats: [], detail: true };
      mesh.setColorAt(0, this.colors.closed);
      mesh.castShadow = mesh.receiveShadow = this.shadows;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.detail[kind] = mesh;
    }
  }

  // Put detailed chairs on the seats nearest to `centre` (a THREE.Vector3).
  setDetail(centre) {
    if (!this.detail) return;
    const lo = new Set();
    for (const idx of this.detailOf.keys()) {
      const seat = this.venue.seats[idx];
      lo.add(this.meshOfSeat[idx]);
      this.meshOfSeat[idx].setMatrixAt(
        idx - this.meshOfSeat[idx].userData.base,
        this.seatMatrix(seat),
      );
    }
    this.detailOf.clear();
    for (const m of Object.values(this.detail)) {
      m.count = 0;
      m.userData.seats = [];
    }
    if (centre) {
      const r = this.lowPower ? 15 : 26;
      const near = [];
      for (const seat of this.venue.seats) {
        const dx = seat.pos[0] - centre.x;
        const dy = seat.pos[1] - centre.y;
        const dz = seat.pos[2] - centre.z;
        const d2 = dx * dx + dy * dy * 4 + dz * dz; // rows above and below matter less
        if (d2 < r * r) near.push([d2, seat]);
      }
      near.sort((a, b) => a[0] - b[0]);
      const cap = this.detail.stadium?.instanceMatrix.count ?? 0;
      for (const [, seat] of near) {
        const mesh = this.detail[seat.sec.chair];
        if (!mesh || mesh.count >= cap) continue;
        const i = mesh.count++;
        mesh.setMatrixAt(i, this.seatMatrix(seat));
        mesh.userData.seats[i] = seat;
        this.detailOf.set(seat.index, { mesh, i });
        const loMesh = this.meshOfSeat[seat.index];
        loMesh.setMatrixAt(seat.index - loMesh.userData.base, HIDDEN);
        lo.add(loMesh);
      }
    }
    for (const m of lo) m.instanceMatrix.needsUpdate = true;
    for (const m of Object.values(this.detail)) {
      m.instanceMatrix.needsUpdate = true;
      if (m.count) m.computeBoundingSphere();
    }
    this.repaint();
    if (this.renderer.shadowMap.enabled) this.renderer.shadowMap.needsUpdate = true;
  }

  seatMatrix(seat) {
    this._dummy ??= new THREE.Object3D();
    const d = this._dummy;
    d.position.set(seat.pos[0], seat.pos[1], seat.pos[2]);
    d.rotation.set(0, seat.yaw, 0);
    d.updateMatrix();
    return d.matrix;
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
          varying float vY; varying vec3 vN; varying vec3 vV; varying float vD;
          void main() {
            vY = -position.y;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            vD = length(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }`,
        fragmentShader: `
          uniform vec3 uColor; uniform float uOpacity;
          varying float vY; varying vec3 vN; varying vec3 vV; varying float vD;
          void main() {
            float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
            // Fade out round the camera, so a seat inside a beam isn't washed out.
            float fade = pow(1.0 - vY, 1.4) * smoothstep(0.0, 0.04, vY) * smoothstep(10.0, 45.0, vD);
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
      make(new THREE.Vector3(-67, 25, z), i % 2 ? c0 : '#ffffff', i * 0.8, z / 22, false);
    }
    for (let i = 0; i < 6; i++) {
      const z = -24 + (i * 48) / 5;
      make(new THREE.Vector3(-66, 2.6, z), i % 2 ? c1 : c0, i * 1.3, z / 24, true);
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

  // Block names over the stands. Only the blocks round the one you are
  // looking at show (there are 200 of them), plus the floor in the overview.
  buildTags() {
    this.tags = new THREE.Group();
    for (const sec of this.venue.sections) {
      if (sec.closed) continue;
      const color = CATEGORIES[sec.cat].color;
      const label = sec.kind === 'ga' ? 'PIT' : sec.id.replace('F-', 'FLOOR ');
      const mat = new THREE.SpriteMaterial({
        map: sectionTag(label, color),
        depthTest: false,
        fog: false,
        sizeAttenuation: false,
      });
      const sp = new THREE.Sprite(mat);
      const [x, y, z] = sec.centre;
      const small = sec.tier === 'suite' || sec.tier === 'club';
      const lift = small ? 2.5 : sec.kind === 'bowl' ? 5 : 4;
      sp.position.set(x, z + lift, -y);
      const scale = small ? 0.62 : sec.kind === 'bowl' ? 0.8 : 1.05;
      sp.scale.set(0.05 * scale, 0.01875 * scale, 1);
      sp.renderOrder = 10;
      sp.userData.sec = sec;
      this.tags.add(sp);
    }
    this.scene.add(this.tags);
    this.showTags(null);
  }

  showTags(focus) {
    const near = focus && focus.centre;
    for (const sp of this.tags.children) {
      const sec = sp.userData.sec;
      if (near) {
        const d = Math.hypot(sec.centre[0] - near[0], sec.centre[1] - near[1]);
        sp.visible = d < 46 && Math.abs(sec.centre[2] - near[2]) < 14;
      } else sp.visible = sec.tier === 'floor';
    }
  }

  buildPit() {
    const pit = this.venue.sectionById.get('PIT');
    if (!pit?.outline) return;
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
    m.position.set((x0 + x1) / 2, 0.32, -(y0 + y1) / 2); // just above the event floor
    m.userData.pit = true;
    this.pitMesh = m;
    this.scene.add(m);
  }

  // Gate signs over the entrances and the block signs at the aisles, the
  // same text as in the Blender renders.
  buildSigns() {
    const group = new THREE.Group();
    for (const sign of this.venue.signs || []) {
      const tex = signTexture(sign);
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
      const geo = new THREE.PlaneGeometry(sign.w * 0.96, sign.h * 0.9);
      const m = new THREE.Mesh(geo, mat);
      const [x, y, z] = sign.pos;
      const [nx, ny] = sign.normal;
      m.position.set(x + nx * 0.06, z, -(y + ny * 0.06));
      m.rotation.y = Math.atan2(nx, -ny);
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      group.add(m);
    }
    this.scene.add(group);
  }

  // --- Colours ------------------------------------------------------------

  seatColor(seat) {
    const sec = seat.sec;
    if (sec.closed) return this.colors.closed;
    if (this.selected.has(seat.id)) return this.colors.selected;
    if (this.hovered === seat) return this.colors.hover;
    if (this.sold.has(seat.id)) return this.colors.sold;
    if (this.hovered === sec) return this.catHover[sec.cat];
    if (this.focusCat && sec.cat !== this.focusCat) return this.catDim[sec.cat];
    return this.catColor[sec.cat];
  }

  // The seat's real colour, still showing what matters: chosen, pointed at,
  // and a little darker when sold.
  realColor(seat, out) {
    if (this.selected.has(seat.id)) return out.set(COLORS.selected).multiplyScalar(0.8);
    if (this.hovered === seat) return out.setRGB(1.0, 1.0, 1.0);
    out.fromArray(this.realBase, seat.index * 3);
    if (seat.sec.closed) return out.multiplyScalar(0.35);
    if (this.sold.has(seat.id)) return out.multiplyScalar(0.55);
    return out;
  }

  writeSeat(seat) {
    this._c ??= new THREE.Color();
    const c = this.seatColor(seat);
    const r = this.realColor(seat, this._c);
    const lo = this.meshOfSeat[seat.index];
    if (!lo) return;
    const i = seat.index - lo.userData.base;
    lo.setColorAt(i, c);
    r.toArray(lo.geometry.attributes.realColor.array, i * 3);
    const hi = this.detailOf.get(seat.index);
    if (hi) {
      hi.mesh.setColorAt(hi.i, c);
      r.toArray(hi.mesh.geometry.attributes.realColor.array, hi.i * 3);
    }
  }

  flagColours(meshes) {
    for (const m of meshes) {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.geometry.attributes.realColor.needsUpdate = true;
    }
  }

  paintSeat(seat) {
    if (!this.meshOfSeat[seat.index]) return;
    this.writeSeat(seat);
    const hi = this.detailOf.get(seat.index);
    this.flagColours(hi ? [this.meshOfSeat[seat.index], hi.mesh] : [this.meshOfSeat[seat.index]]);
  }

  paintSection(sec) {
    const meshes = new Set();
    for (const row of sec.rows)
      for (const seat of row.seats) {
        this.writeSeat(seat);
        meshes.add(this.meshOfSeat[seat.index]);
      }
    meshes.delete(undefined);
    this.flagColours([...meshes, ...Object.values(this.detail || {})]);
  }

  repaint() {
    if (!this.meshes) return;
    for (const seat of this.venue.seats) this.writeSeat(seat);
    this.flagColours([...this.meshes, ...Object.values(this.detail || {})]);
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
      Math.max(142 / Math.tan(hfov / 2), 150 / Math.tan(vfov / 2)) * (aspect < 1 ? 1.0 : 0.98);
    const dir = new THREE.Vector3(1, 1.0, 0.5).normalize();
    const target = new THREE.Vector3(this.stadiumMode === 'concert' ? -14 : 0, 0, 0);
    return { pos: target.clone().addScaledVector(dir, dist), target, fov: 45 };
  }

  sectionPose(sec) {
    const [x, y, z] = sec.centre;
    const c = new THREE.Vector3(x, z, -y);
    const n = new THREE.Vector3(sec.normal[0], 0, -sec.normal[1]);
    if (sec.kind === 'bowl') {
      const far = (this.camera.aspect < 1 ? 85 : 58) * (sec.tier === 'suite' || sec.tier === 'club' ? 0.6 : 1);
      return {
        pos: c
          .clone()
          .addScaledVector(n, -far)
          .add(new THREE.Vector3(0, sec.tier === 'suite' ? 10 : 30, 0)),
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
    // The front rows of the middle and upper tiers sit right behind a glass
    // balustrade whose handrail is at seated eye height: sit up a little and
    // lean back so the rail drops to the bottom of the view.
    const front = seat.row.index === 0 && FRONT_ROW_HEIGHTS.some((h) => Math.abs(seat.pos[1] - h) < 0.05);
    const eye = new THREE.Vector3(seat.pos[0], seat.pos[1] + (front ? 1.44 : 1.18), seat.pos[2]);
    const lean = front ? -0.12 : 0.08;
    eye.x += seat.dir[0] * lean;
    eye.z += seat.dir[1] * lean;
    const target = new THREE.Vector3(...this.venue.stageFocus);
    return { pos: eye, target, fov: this.look.tFov, seat: true };
  }

  pitPose() {
    return {
      pos: new THREE.Vector3(-45, 2.0, -9),
      target: new THREE.Vector3(...this.venue.stageFocus),
      fov: this.look.tFov,
      seat: true,
    };
  }

  lookDir(out = new THREE.Vector3()) {
    return this.camera.getWorldDirection(out);
  }

  flyTo(pose, mode, payload, { duration, arc, quiet = false } = {}) {
    const { camera, controls } = this;
    const from = { pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov };
    // Where the camera actually looks (the orbit target is not used from a seat).
    if (this.mode === 'seat' || this.tween) {
      from.target = camera.position.clone().addScaledVector(this.lookDir(), 60);
    }
    const dist = from.pos.distanceTo(pose.pos);
    this.tween = {
      from,
      to: pose,
      mode,
      payload,
      quiet,
      t0: performance.now(),
      dur: duration ?? THREE.MathUtils.clamp(500 + dist * 7, 700, 2600),
      arc: arc ?? Math.min(30, dist * 0.1),
      target: from.target.clone(),
    };
    controls.enabled = false;
    controls.autoRotate = false;
    this.mode = 'moving';
    this.setHover(null);
    this.showTags(mode === 'section' ? payload : null);
    // Detailed chairs and sharp shadows where the camera is going.
    if (pose.seat) {
      this.setDetail(pose.pos);
      this.fitShadow(pose.pos, this.lowPower ? 0 : 24);
    } else {
      this.setDetail(null);
      if (mode === 'section') {
        const [x, y, z] = payload.centre;
        this.fitShadow(new THREE.Vector3(x, z, -y), 46);
      } else this.fitShadow(null);
    }
    if (!quiet) this.cb.onView?.('moving', payload);
  }

  stepTween(now) {
    const tw = this.tween;
    const { camera } = this;
    const t = Math.min(1, (now - tw.t0) / tw.dur);
    const e = ease(t);
    camera.position.lerpVectors(tw.from.pos, tw.to.pos, e);
    camera.position.y += Math.sin(Math.PI * e) * tw.arc;
    tw.target.lerpVectors(tw.from.target, tw.to.target, e);
    camera.fov = THREE.MathUtils.lerp(tw.from.fov, tw.to.fov, e);
    camera.updateProjectionMatrix();
    camera.lookAt(tw.target);
    if (t >= 1) this.endTween();
  }

  // Finish the glide where the camera is now (it may be cut short by a drag).
  endTween() {
    const tw = this.tween;
    const { camera, controls } = this;
    this.tween = null;
    this.mode = tw.mode;
    if (tw.to.seat) {
      // Look around from the seat with our own drag-to-look (see onMove).
      const d = this.lookDir();
      const l = this.look;
      l.yaw = l.tYaw = Math.atan2(d.x, d.z);
      l.pitch = l.tPitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
      l.fov = l.tFov = camera.fov;
      this.viewing = tw.payload;
      controls.enabled = false;
    } else {
      this.viewing = null;
      controls.target.copy(tw.target);
      Object.assign(controls, {
        enableZoom: true,
        enablePan: true,
        rotateSpeed: 0.6,
        minDistance: 15,
        maxDistance: 1000,
        minPolarAngle: 0,
        maxPolarAngle: 1.42,
      });
      controls.screenSpacePanning = false;
      controls.enabled = true;
      if (tw.mode === 'overview' && !this.lowPower) {
        controls.autoRotate = true;
        controls.autoRotateSpeed = 0.25;
      }
      controls.update();
    }
    this.cb.onView?.(tw.mode, tw.payload);
  }

  fitShadow(centre, radius) {
    if (!this.shadows) return;
    const cam = this.key.shadow.camera;
    // No shadows (an empty box under the ground) in the overview.
    const c = centre && radius ? centre : new THREE.Vector3(0, -200, 0);
    const r = centre && radius ? radius : 1;
    this.key.target.position.copy(c);
    this.key.position.copy(c).addScaledVector(KEY_DIR, 150);
    this.key.target.updateMatrixWorld();
    this.key.updateMatrixWorld();
    Object.assign(cam, { left: -r, right: r, top: r, bottom: -r, near: 60, far: 260 });
    cam.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
  }

  intro() {
    const pose = this.overviewPose();
    this.camera.position.set(520, 380, -560);
    this.controls.target.copy(pose.target);
    this.flyTo(pose, 'overview', null, { duration: 3400, arc: 0 });
  }

  flyToOverview() {
    this.flyTo(this.overviewPose(), 'overview', null);
  }

  flyToSection(sec) {
    if (sec.kind === 'ga') return this.flyToPit();
    this.flyTo(this.sectionPose(sec), 'section', sec);
  }

  flyToSeat(seat) {
    const pose = this.seatPose(seat);
    // Moving to a nearby seat: a short slide that keeps the way you look.
    if (this.mode === 'seat' && this.camera.position.distanceTo(pose.pos) < 12) {
      pose.target = pose.pos.clone().addScaledVector(this.lookDir(), 60);
      const d = this.camera.position.distanceTo(pose.pos);
      return this.flyTo(pose, 'seat', seat, {
        duration: 380 + d * 60,
        arc: Math.min(0.5, d * 0.1),
        quiet: true,
      });
    }
    this.flyTo(pose, 'seat', seat);
  }

  flyToPit() {
    this.flyTo(this.pitPose(), 'seat', 'PIT');
  }

  // The seat next to this one: ds = +1/-1 along the row (right/left as you
  // sit), dr = -1 for the row in front, +1 for the row behind.
  neighbour(seat, ds, dr) {
    if (!seat || seat === 'PIT') return null;
    if (ds) return seat.row.seats[seat.k + ds] || null;
    const rows = seat.sec.rows;
    const row = rows[rows.indexOf(seat.row) + dr];
    if (!row) return null;
    let best = null;
    let bd = Infinity;
    for (const s of row.seats) {
      const d = (s.pos[0] - seat.pos[0]) ** 2 + (s.pos[2] - seat.pos[2]) ** 2;
      if (d < bd) [best, bd] = [s, d];
    }
    return best;
  }

  step(ds, dr) {
    if (this.mode !== 'seat') return false;
    const next = this.neighbour(this.viewing, ds, dr);
    if (next) this.flyToSeat(next);
    return Boolean(next);
  }

  back() {
    if (this.tween) return;
    if (this.mode === 'seat' && this.viewing && this.viewing !== 'PIT')
      this.flyToSection(this.viewing.sec);
    else if (this.mode === 'seat' || this.mode === 'section') this.flyToOverview();
  }

  // --- Input --------------------------------------------------------------

  bindEvents() {
    const el = this.renderer.domElement;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointers = new Map(); // touches / mouse buttons held down
    this.down = null;
    this.pinch = null;
    this.onMove = (e) => {
      const r = el.getBoundingClientRect();
      this.pointer.set(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        -((e.clientY - r.top) / r.height) * 2 + 1,
      );
      this.pointerPx = [e.clientX - r.left, e.clientY - r.top];
      this.hoverDirty = e.pointerType === 'mouse';
      const prev = this.pointers.get(e.pointerId);
      if (prev) {
        // Drag to look around from a seat (OrbitControls handles the rest).
        if (this.mode === 'seat' && this.pointers.size === 1) {
          const k = THREE.MathUtils.degToRad(this.camera.fov) / Math.max(1, r.height);
          const l = this.look;
          l.tYaw += (e.clientX - prev.x) * k;
          l.tPitch = THREE.MathUtils.clamp(l.tPitch + (e.clientY - prev.y) * k, -1.25, 1.1);
        }
        prev.x = e.clientX;
        prev.y = e.clientY;
        if (this.pinch && this.pointers.size === 2) {
          const [a, b] = [...this.pointers.values()];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (this.mode === 'seat') this.zoomTo((this.pinch.fov * this.pinch.d) / Math.max(1, d));
        }
      }
      if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 8)
        this.down.moved = true;
    };
    // Runs in the capture phase, before OrbitControls sees the press, so a
    // drag can take over from a glide straight away.
    this.onDown = (e) => {
      if (e.target !== el) return;
      // Pressing to drag: drop any highlight so it doesn't ride along.
      this.hoverPending = null;
      if (this.hovered) this.setHover(null);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.down = { x: e.clientX, y: e.clientY, t: e.timeStamp, moved: false };
      } else {
        if (this.down) this.down.moved = true;
        const [a, b] = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), fov: this.look.tFov };
      }
      const tw = this.tween;
      if (tw && !tw.to.seat && performance.now() - tw.t0 > 250) {
        this.endTween();
        if (this.down) this.down.moved = true; // grabbing the view is not a tap
      }
      if (this.mode === 'seat') el.setPointerCapture?.(e.pointerId);
    };
    this.onUp = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      const d = this.down;
      if (this.pointers.size === 0) this.down = null;
      if (!d || d.moved || e.timeStamp - d.t > 800 || this.tween) return;
      this.onMove(e);
      this.tap(this.pick());
    };
    this.onCancel = (e) => {
      this.pointers.delete(e.pointerId);
      this.pinch = null;
      this.down = null;
    };
    this.onWheel = (e) => {
      if (this.mode !== 'seat') return;
      e.preventDefault();
      this.zoomTo(this.look.tFov * Math.exp(e.deltaY * 0.0012));
    };
    this.onKey = (e) => {
      if (this.paused || this.disposed) return;
      if (e.target.closest?.('input, textarea, select, [role="dialog"]')) return;
      const map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (map[e.key] && this.mode === 'seat') {
        e.preventDefault();
        if (!this.tween) this.step(...map[e.key]);
      } else if (e.key === 'Escape') this.back();
    };
    this.onLeave = () => {
      this.hoverPending = null;
      this.setHover(null);
    };
    this.container.addEventListener('pointerdown', this.onDown, true);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onCancel);
    el.addEventListener('pointerleave', this.onLeave);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKey);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.container);
  }

  zoomTo(fov) {
    this.look.tFov = THREE.MathUtils.clamp(fov, 24, 80);
  }

  // A tap: in the overview it opens the block; closer in it picks the seat.
  tap(hit) {
    if (!hit) return;
    if (this.mode === 'overview') {
      if (hit === 'PIT') this.flyToPit();
      else this.cb.onSectionClick?.(hit.sec);
    } else if (hit === 'PIT') this.cb.onGaClick?.();
    else this.cb.onSeatClick?.(hit);
  }

  pick() {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const detail = Object.values(this.detail || {}).filter((m) => m.count);
    const hits = this.raycaster.intersectObjects([...this.meshes, ...detail, this.pitMesh].filter(Boolean), false);
    for (const h of hits) {
      if (h.object.userData.pit) return 'PIT';
      if (h.instanceId === undefined) continue;
      const seat = h.object.userData.seats[h.instanceId];
      // A far-away chair hidden behind its detailed copy.
      if (!h.object.userData.detail && this.detailOf.has(seat.index)) continue;
      return seat;
    }
    return null;
  }

  // Light a block (or seat) up only once the pointer rests on it for a
  // moment, so sweeping the mouse across the bowl doesn't leave a trail of
  // flashing stands. Moving off clears the highlight straight away.
  hoverIntent(hit) {
    const key = hit && hit !== 'PIT' && this.mode === 'overview' ? hit.sec : hit;
    const now = performance.now();
    if (key === this.hovered) {
      this.hoverPending = null;
      return;
    }
    if (this.hovered) this.setHover(null);
    if (!key) {
      this.hoverPending = null;
      return;
    }
    if (this.hoverPending?.key !== key) this.hoverPending = { key, t: now };
    else if (now - this.hoverPending.t > HOVER_DELAY) {
      this.hoverPending = null;
      this.setHover(hit);
    }
  }

  setHover(hit) {
    // In the overview the whole block lights up, not one tiny seat.
    const target = hit && hit !== 'PIT' && this.mode === 'overview' ? hit.sec : hit;
    if (target === this.hovered) return;
    const prev = this.hovered;
    this.hovered = target;
    for (const t of [prev, target]) {
      if (!t || t === 'PIT') continue;
      if (t.rows) this.paintSection(t);
      else this.paintSeat(t);
    }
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
    const { camera } = this;
    if (this.tween) this.stepTween(now);
    else if (this.mode === 'seat') {
      // Smoothly follow the drag / zoom.
      const l = this.look;
      const k = damp(dt, 14);
      l.yaw += (l.tYaw - l.yaw) * k;
      l.pitch += (l.tPitch - l.pitch) * k;
      l.fov += (l.tFov - l.fov) * k;
      const cp = Math.cos(l.pitch);
      this._v ??= new THREE.Vector3();
      this._v.set(Math.sin(l.yaw) * cp, Math.sin(l.pitch), Math.cos(l.yaw) * cp);
      camera.lookAt(this._v.add(camera.position));
      if (Math.abs(camera.fov - l.fov) > 0.01) {
        camera.fov = l.fov;
        camera.updateProjectionMatrix();
      }
    } else this.controls.update();

    if ((this.hoverDirty || this.hoverPending) && !this.tween && !this.down) {
      this.hoverDirty = false;
      let hit = this.pick();
      // From a seat, only the chairs round you are worth a label.
      if (this.mode === 'seat' && hit?.pos) {
        const [x, y, z] = hit.pos;
        if (this.camera.position.distanceToSquared(this._v.set(x, y, z)) > 900) hit = null;
      }
      this.hoverIntent(hit);
    }

    const cam = camera.position;
    // Keep the depth buffer precise: push the near plane out when the camera
    // is high above everything (no flicker on the field from far away).
    const near = this.mode === 'seat' ? 0.05 : THREE.MathUtils.clamp((cam.y - 60) * 0.05, 0.1, 12);
    if (Math.abs(near - camera.near) > 0.01) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
    // Real seat colours in the view from a seat, price colours elsewhere.
    const realTarget =
      this.mode === 'seat' || (this.tween?.to.seat && cam.distanceTo(this.tween.to.pos) < 30)
        ? 1
        : 0;
    this.real.value += (realTarget - this.real.value) * damp(dt, 4);
    // Softer glow close up, where the screens fill the view.
    if (this.bloom) this.bloom.strength = 0.42 - 0.24 * this.real.value;
    // See through the roof from above; a solid roof from the seats.
    const roofTarget = cam.y > 62 ? 0.12 : 0.92;
    this.roofMat.opacity += (roofTarget - this.roofMat.opacity) * damp(dt, 5);
    this.roofMat.visible = this.roofMat.opacity > 0.02;
    // Thinner haze when far away, so the overview stays crisp.
    this.scene.fog.density = 0.42 / Math.max(190, cam.length());
    // Section tags only in the overview and section views.
    // (three.js hides an object only when visible is exactly false)
    this.tags.visible =
      this.mode === 'overview' || this.mode === 'section' || Boolean(this.tween && cam.y > 60);

    this.screens.update(now, dt);
    if (this.beams) this.updateBeams(t);
    const pulse = 0.85 + 0.15 * Math.sin(t * 3);
    this.rigLightMat.color.setRGB(3 * pulse, 1.2 * pulse, 2.4 * pulse);
    for (const [i, s] of this.stageLights.entries()) {
      s.target.position.z = Math.sin(t * 0.6 + i * 2) * 14;
    }
    for (const p of this.pins.children)
      p.position.y = p.userData.baseY + Math.abs(Math.sin(t * 2.4)) * 0.5;

    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, camera);
  }

  dispose() {
    this.disposed = true;
    if (!this.renderer) return;
    this.renderer.setAnimationLoop(null);
    const el = this.renderer.domElement;
    this.container.removeEventListener('pointerdown', this.onDown, true);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointercancel', this.onCancel);
    el.removeEventListener('pointerleave', this.onLeave);
    el.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('keydown', this.onKey);
    this.ro?.disconnect();
    this.controls.dispose();
    this.screens?.dispose();
    this.envMap?.dispose();
    this.scene.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.material?.map) o.material.map.dispose();
    });
    this.composer?.dispose();
    this.renderer.dispose();
    el.remove();
  }
}
