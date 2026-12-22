// Turns model files into three.js groups made of named parts. Files are data only: outside links
// in a glTF are never followed, and formats that need a cloud service or a paid reader are refused.
import * as THREE from 'three';

export class ModelError extends Error {}
const paint = (c = '#8fa6d6') => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, metalness: 0.05, side: THREE.DoubleSide });
const MAX_TRIANGLES = 6_000_000;

export async function loadModel(bytes, name) {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  let m;
  try { m = await ({ stl, obj, glb: gltf, gltf, ifc })[ext](buf, name); }
  catch (e) { if (e instanceof ModelError) throw e; throw new ModelError(`${name} could not be read. It may be damaged.`); }
  let tri = 0;
  m.root.traverse((o) => { if (o.isMesh) { const g = o.geometry; tri += (g.index ? g.index.count : g.attributes.position?.count || 0) / 3; for (const x of [o.material].flat()) x.side = THREE.DoubleSide; } });
  if (!tri) throw new ModelError(`${name} has no surfaces to show.`);
  if (tri > MAX_TRIANGLES) throw new ModelError(`${name} has ${Math.round(tri / 1e6)} million triangles, too many to show smoothly in a browser. Export a lighter version.`);
  return { warnings: [], unit: null, ...m, triangles: Math.round(tri) };
}

const part = (mesh, id, name, info = '') => { mesh.userData.part = { id, name, info }; return mesh; };

async function stl(buf, name) {
  const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
  const g = new STLLoader().parse(buf);
  g.computeVertexNormals();
  const root = new THREE.Group();
  root.add(part(new THREE.Mesh(g, paint()), 'solid', name.replace(/\.[^.]+$/, '')));
  return { root, zUp: true, warnings: ['STL files do not store their units, colours or parts.'] };
}

async function obj(buf) {
  const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
  const text = new TextDecoder().decode(buf);
  const root = new OBJLoader().parse(text);
  let i = 0;
  root.traverse((o) => { if (o.isMesh) { if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); o.material = paint(); part(o, `p${i}`, o.name || `Part ${i + 1}`); i++; } });
  return { root, zUp: true, warnings: ['OBJ files do not store their units.', ...(/^mtllib /m.test(text) ? ['Its separate material file (.mtl) is not read, so colours are plain. A .glb keeps them.'] : [])] };
}

async function gltf(buf, name) {
  let json;
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) === 0x46546c67) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, dv.getUint32(12, true))));
  else json = JSON.parse(new TextDecoder().decode(buf));
  if ([...(json.buffers || []), ...(json.images || [])].some((x) => x.uri && !x.uri.startsWith('data:'))) throw new ModelError(`${name} keeps parts of itself in other files. Export it as one .glb file and open that.`);
  const need = (json.extensionsRequired || []).filter((x) => /draco|meshopt|basisu/i.test(x));
  if (need.length) throw new ModelError(`${name} uses ${need.join(', ')} compression, which is not supported here. Export it without compression.`);
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((u) => { if (/^(blob|data):/.test(u)) return u; throw new ModelError('Outside links in a model are not opened.'); });
  const g = await new GLTFLoader(manager).parseAsync(dv.getUint32(0, true) === 0x46546c67 ? buf : new TextDecoder().decode(buf), '');
  const nice = (json.nodes || []).filter((x) => x.mesh !== undefined && x.name);
  let i = 0;
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    const at = o.userData?.name || nice.find((x) => THREE.PropertyBinding.sanitizeNodeName(x.name) === o.name || THREE.PropertyBinding.sanitizeNodeName(x.name) === o.parent?.name)?.name;
    o.material = Array.isArray(o.material) ? o.material.map((x) => x.clone()) : o.material.clone();
    part(o, `p${i}`, at || o.name || `Part ${i + 1}`, [o.material].flat().map((x) => x.name).filter(Boolean).map((x) => `Material: ${x}`).join('\n'));
    i++;
  });
  return { root: g.scene, unit: 'm', warnings: g.animations?.length ? ['Its animation is not played.'] : [] };
}

let ifcApi = null;
async function ifc(buf, name) {
  if (!/^ISO-10303-21/.test(new TextDecoder().decode(buf.slice(0, 40)).trim())) throw new ModelError(`${name} is not an IFC file.`);
  const [WebIFC, { default: wasm }] = await Promise.all([import('web-ifc'), import('web-ifc/web-ifc.wasm?url')]);
  if (!ifcApi) { const api = new WebIFC.IfcAPI(); await api.Init(() => new URL(wasm, location.href).href, true); ifcApi = api; }
  const api = ifcApi;
  const id = api.OpenModel(new Uint8Array(buf), { COORDINATE_TO_ORIGIN: true });
  if (id < 0) throw new ModelError(`${name} could not be read as IFC.`);
  const line = (x) => { try { return api.GetLine(id, x); } catch { return null; } };
  const val = (v) => (v && typeof v === 'object' && 'value' in v ? v.value : v);
  const root = new THREE.Group();
  const storeys = new Map();
  const each = (type, f) => { const l = api.GetLineIDsWithType(id, type); for (let i = 0; i < l.size(); i++) f(line(l.get(i))); };
  each(WebIFC.IFCRELCONTAINEDINSPATIALSTRUCTURE, (r) => { const s = val(line(r?.RelatingStructure?.value)?.Name); for (const e of r?.RelatedElements || []) storeys.set(e.value, s); });
  const psets = new Map();
  each(WebIFC.IFCRELDEFINESBYPROPERTIES, (r) => { for (const e of r?.RelatedObjects || []) { if (!psets.has(e.value)) psets.set(e.value, []); psets.get(e.value).push(r.RelatingPropertyDefinition?.value); } });
  const mats = new Map();
  api.StreamAllMeshes(id, (fm) => {
    const g = new THREE.Group();
    const e = line(fm.expressID);
    const type = String(api.GetNameFromTypeCode(api.GetLineType(id, fm.expressID)) || '').replace(/^IFC/i, '');
    if (/^(SPACE|OPENINGELEMENT)$/i.test(type)) return;
    for (let i = 0; i < fm.geometries.size(); i++) {
      const p = fm.geometries.get(i), geo = api.GetGeometry(id, p.geometryExpressID);
      const v = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize()), ix = api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize());
      const bg = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(new Float32Array(v), 6);
      bg.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
      bg.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3));
      bg.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1));
      const c = p.color, key = [c.x, c.y, c.z, c.w].map((x) => x.toFixed(2)).join();
      if (!mats.has(key)) { const mt = paint(); mt.color.setRGB(c.x, c.y, c.z, THREE.SRGBColorSpace); if (c.w < 1) { mt.transparent = true; mt.opacity = Math.max(0.15, c.w); } mats.set(key, mt); }
      const mesh = new THREE.Mesh(bg, mats.get(key).clone());
      mesh.applyMatrix4(new THREE.Matrix4().fromArray(p.flatTransformation));
      g.add(mesh);
      geo.delete();
    }
    const kind = type.charAt(0) + type.slice(1).toLowerCase();
    g.userData.part = { id: `e${fm.expressID}`, name: val(e?.Name) || `${kind} ${fm.expressID}`, kind, group: storeys.get(fm.expressID) || 'Other', express: fm.expressID, info: [`Type: ${kind}`, storeys.get(fm.expressID) && `Storey: ${storeys.get(fm.expressID)}`, val(e?.GlobalId) && `GlobalId: ${val(e.GlobalId)}`].filter(Boolean).join('\n') };
    root.add(g);
  });
  // Property sets are read when a part is chosen, not for the whole building at once.
  const describe = (p) => (psets.get(p.express) || []).flatMap((x) => { const s = line(x); return (s?.HasProperties || []).map((h) => { const q = line(h.value); return q?.NominalValue !== undefined ? `${val(q.Name)}: ${val(q.NominalValue)}` : null; }).filter(Boolean); }).slice(0, 60);
  return { root, unit: 'm', describe, close: () => { try { api.CloseModel(id); } catch { /* already closed */ } }, warnings: ['Shown from its geometry and properties. Bright Board does not edit IFC files.'] };
}
