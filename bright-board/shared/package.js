// The portable .brightboard package: a ZIP with a versioned manifest, one JSON file per page,
// immutable media originals named by content hash, and thumbnails. Every file is listed in the
// manifest with its SHA-256; import rejects unknown paths, oversize content, hash mismatches and
// newer format versions. Packages never contain credentials. Private material (attendance,
// chat, answer keys) lives under private/ and is left out of student or guest copies.
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { cleanObject, BACKGROUNDS, uid } from './board-model.js';
import { cleanExtra } from './pane-extra.js';

export const FORMAT = 'brightboard';
export const VERSION = 1;
export const EXTENSION = '.brightboard';
export const MIME = 'application/vnd.brainadz.brightboard+zip';
export const LIMITS = { maxFiles: 5000, maxEntry: 250 * 1024 * 1024, maxTotal: 1024 * 1024 * 1024 };

const PATH_RE = /^(manifest\.json|panes\/[A-Za-z0-9_-]{1,64}\/(page|annotations)-\d{1,5}\.json|media\/[a-f0-9]{64}\.[a-z0-9]{1,8}|thumbnails\/[a-z0-9-]{1,40}\.png|private\/[a-z0-9-]{1,40}\.json)$/;
const EXT = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx', 'application/vnd.ms-excel.sheet.macroEnabled.12': 'xlsm', 'text/csv': 'csv', 'text/tab-separated-values': 'tsv', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx', 'image/vnd.dxf': 'dxf', 'model/stl': 'stl', 'model/obj': 'obj', 'model/gltf-binary': 'glb', 'model/gltf+json': 'gltf', 'application/x-step': 'ifc' };

export async function sha256(bytes) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const extFor = (mime, name = '') => EXT[mime] || (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] || 'bin').toLowerCase();

// Panes on one board. What is written is always read back: a board with more is refused, not cut short.
export const MAX_PANES = 100;
// board: the in-memory board. media: Map(hash → { bytes, mime, name }).
export async function writePackage(board, { media = new Map(), thumbnails = {}, audience = 'owner', appVersion = '0.1.0', author, leaveOut } = {}) {
  // A game holds its answers, so a copy for students goes without it.
  if (audience === 'student') {
    board = { ...board, panes: board.panes.filter((p) => p.type !== 'game') };
    if (!board.panes.some((p) => p.type !== 'empty')) throw new PackageError('Only games are left on this board, and a game holds its answers. Add a whiteboard page to share.');
  }
  if (board.panes.length > MAX_PANES) throw new PackageError(`A board holds up to ${MAX_PANES} files, experiments and games. Close some to save it.`);
  const files = {};
  const listed = {};
  const add = async (path, bytes) => {
    files[path] = bytes;
    // leaveOut: files whoever receives this already has. They are listed, by the hash that is their name, and not sent.
    const held = leaveOut?.has(path.slice(6, 70)) && path.startsWith('media/');
    if (held) { listed[path] = { sha256: path.slice(6, 70), size: bytes.byteLength }; return; }
    listed[path] = { sha256: await sha256(bytes), size: bytes.byteLength };
  };
  const panes = [];
  for (const pane of board.panes) {
    const meta = { id: pane.id, type: pane.type, title: pane.title, ...(pane.locked ? { locked: true } : {}), ...cleanExtra(pane) };
    if (pane.type === 'board') {
      meta.page = pane.page;
      meta.pages = [];
      for (let i = 0; i < pane.pages.length; i++) {
        const path = `panes/${pane.id}/page-${i + 1}.json`;
        await add(path, strToU8(JSON.stringify({ id: pane.pages[i].id, objects: pane.pages[i].objects })));
        meta.pages.push({ id: pane.pages[i].id, background: pane.pages[i].background, file: path });
      }
    } else if (pane.source) {
      const m = media.get(pane.source.hash);
      if (!m) throw new Error(`Missing original for ${pane.title}.`);
      const path = `media/${pane.source.hash}.${extFor(pane.source.mime, pane.source.name)}`;
      if (!files[path]) await add(path, m.bytes);
      meta.source = { ...pane.source, file: path };
      meta.page = pane.page || 0;
      if (pane.pageCount) meta.pageCount = pane.pageCount;
      if (pane.sheet) meta.sheet = pane.sheet;
      meta.annotations = [];
      for (const [page, objects] of Object.entries(pane.annotations || {})) {
        if (!objects.length) continue;
        const ap = `panes/${pane.id}/annotations-${Number(page) + 1}.json`;
        await add(ap, strToU8(JSON.stringify({ objects })));
        meta.annotations.push({ page: Number(page), file: ap });
      }
    }
    panes.push(meta);
  }
  // Images placed on boards travel with the package.
  for (const pane of board.panes) {
    const layers = pane.type === 'board' ? pane.pages.map((p) => p.objects) : Object.values(pane.annotations || {});
    for (const layer of layers) for (const o of layer) {
      if (o.type !== 'image') continue;
      const m = media.get(o.media);
      if (!m) throw new Error('An image on the board is missing its original.');
      const path = `media/${o.media}.${extFor(m.mime, m.name)}`;
      if (!files[path]) await add(path, m.bytes);
    }
  }
  for (const [name, bytes] of Object.entries(thumbnails)) await add(`thumbnails/${name}.png`, bytes);

  const manifest = {
    format: FORMAT, version: VERSION,
    app: { name: 'Bright Board', vendor: 'BrainADZ Live', version: appVersion },
    id: board.id, title: board.title, workspace: board.workspace,
    createdAt: board.createdAt, updatedAt: board.updatedAt,
    author: author ? { displayName: author } : undefined,
    audience,
    layout: { kind: board.layout.kind, ratio: board.layout.ratio, order: board.layout.order, arrangement: board.layout.arrangement || 'auto' },
    panes,
    files: listed,
    mediaIndex: Object.fromEntries([...media.entries()].filter(([h]) => Object.keys(files).some((f) => f.startsWith(`media/${h}.`))).map(([h, m]) => [h, { name: m.name, mime: m.mime, size: m.bytes.byteLength }])),
  };
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  // Media is usually compressed already; store it, deflate the JSON.
  const entries = Object.fromEntries(Object.entries(files).filter(([p]) => !(leaveOut?.has(p.slice(6, 70)) && p.startsWith('media/'))).map(([p, b]) => [p, [b, { level: p.startsWith('media/') || p.endsWith('.png') ? 0 : 6 }]]));
  return zipSync(entries);
}

export class PackageError extends Error {}

// A package apart: the writing, and the files it shows. Kept so, a file is stored once however often its board is saved.
export function splitPackage(bytes) {
  const media = new Map(), rest = {};
  for (const [p, b] of Object.entries(unzipSync(bytes))) { if (p.startsWith('media/')) media.set(p.slice(6, 70), b); else rest[p] = [b, { level: p.endsWith('.png') ? 0 : 6 }]; }
  return { slim: media.size ? zipSync(rest) : bytes, media };
}
// And together again. get: hash → bytes. The same files, so every hash in the manifest still holds.
export function joinPackage(slim, get) {
  const files = unzipSync(slim), listed = Object.keys(JSON.parse(strFromU8(files['manifest.json'])).files || {});
  for (const p of listed) if (!files[p] && PATH_RE.test(p) && p.startsWith('media/')) files[p] = get(p.slice(6, 70));
  return zipSync(Object.fromEntries(Object.entries(files).map(([p, b]) => [p, [b, { level: p.startsWith('media/') || p.endsWith('.png') ? 0 : 6 }]])));
}

// have: for a package sent without files the reader already holds, hash → its bytes, or true when it is
// enough to know that it is there. Anything else that is missing makes the package incomplete.
export async function readPackage(bytes, limits = LIMITS, have) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.byteLength < 22 || u8[0] !== 0x50 || u8[1] !== 0x4b) throw new PackageError('This is not a Bright Board file, or it is damaged.');
  const seen = [];
  let total = 0;
  let files;
  try {
    files = unzipSync(u8, {
      filter: (f) => {
        if (!PATH_RE.test(f.name)) throw new PackageError(`Unexpected item in package: ${f.name.slice(0, 80)}`);
        if (seen.includes(f.name)) throw new PackageError('Package contains duplicate entries.');
        seen.push(f.name);
        if (seen.length > limits.maxFiles) throw new PackageError('Package contains too many files.');
        if (f.originalSize > limits.maxEntry) throw new PackageError('A file inside the package is too large.');
        total += f.originalSize;
        if (total > limits.maxTotal) throw new PackageError('Package is too large to open.');
        return true;
      },
    });
  } catch (e) {
    if (e instanceof PackageError) throw e;
    throw new PackageError('This Bright Board file is damaged and cannot be opened.');
  }
  if (!files['manifest.json']) throw new PackageError('This is not a Bright Board file (no manifest).');
  let m;
  try { m = JSON.parse(strFromU8(files['manifest.json'])); } catch { throw new PackageError('The package manifest is damaged.'); }
  if (m.format !== FORMAT) throw new PackageError('This is not a Bright Board file.');
  if (!Number.isInteger(m.version) || m.version > VERSION) throw new PackageError(`This file was made by a newer Bright Board (format ${m.version}). Update to open it.`);
  const held = new Set();
  for (const [path, entry] of Object.entries(have ? m.files || {} : {})) {
    const hash = path.slice(6, 70);
    if (files[path] || !path.startsWith('media/') || !PATH_RE.test(path) || entry?.sha256 !== hash) continue;
    const got = await have(hash);
    if (got === true) held.add(path); else if (got) files[path] = got;
  }
  // Every file must be listed with a matching hash, and nothing unlisted may be present.
  for (const path of Object.keys(files)) {
    if (path === 'manifest.json') continue;
    const entry = m.files?.[path];
    if (!entry) throw new PackageError(`Unlisted item in package: ${path}`);
    if ((await sha256(files[path])) !== entry.sha256) throw new PackageError(`${path} does not match its recorded checksum. The file may be damaged.`);
  }
  for (const path of Object.keys(m.files || {})) if (!files[path] && !held.has(path)) throw new PackageError(`Missing item: ${path}`);

  const json = (p) => { try { return JSON.parse(strFromU8(files[p])); } catch { throw new PackageError(`${p} is damaged.`); } };
  const clean = (arr) => (Array.isArray(arr) ? arr.map(cleanObject).filter(Boolean) : []);
  const media = new Map();
  for (const path of [...Object.keys(files), ...held]) {
    const mm = /^media\/([a-f0-9]{64})\./.exec(path);
    if (!mm) continue;
    if (files[path] && m.files[path].sha256 !== mm[1]) throw new PackageError('A media file does not match its name.');
    const info = m.mediaIndex?.[mm[1]] || {};
    media.set(mm[1], { bytes: files[path] || null, mime: String(info.mime || 'application/octet-stream').slice(0, 100), name: String(info.name || path.split('/').pop()).slice(0, 200) });
  }

  const panes = [];
  for (const p of Array.isArray(m.panes) ? m.panes.slice(0, MAX_PANES) : []) {
    const base = { id: /^[A-Za-z0-9_-]{1,64}$/.test(p.id) ? p.id : uid('pane'), title: String(p.title || 'Pane').slice(0, 120), ...(p.locked === true ? { locked: true } : {}) };
    if (p.type === 'board') {
      const pages = (p.pages || []).map((pg) => ({
        id: /^[A-Za-z0-9_-]{1,64}$/.test(pg.id) ? pg.id : uid('pg'),
        background: BACKGROUNDS.includes(pg.background) ? pg.background : 'dots',
        objects: clean(json(pg.file).objects),
      }));
      if (!pages.length) pages.push({ id: uid('pg'), background: 'dots', objects: [] });
      panes.push({ ...base, type: 'board', page: Math.min(Math.max(0, p.page | 0), pages.length - 1), pages });
    } else if ((p.type === 'model' && cleanExtra(p).builtin) || (p.type === 'sim' && cleanExtra(p).sim) || (p.type === 'game' && cleanExtra(p).game)) {
      panes.push({ ...base, type: p.type, ...cleanExtra(p) });
    } else if (['pdf', 'image', 'workbook', 'document', 'slides', 'drawing', 'model'].includes(p.type) && p.source && /^[a-f0-9]{64}$/.test(p.source.hash) && media.has(p.source.hash)) {
      const annotations = {};
      for (const a of p.annotations || []) annotations[a.page | 0] = clean(json(a.file).objects);
      const src = { hash: p.source.hash, name: String(p.source.name || '').slice(0, 200), mime: String(p.source.mime || '').slice(0, 100), size: Number(p.source.size) || 0 };
      panes.push({ ...base, type: p.type, source: src, page: p.page | 0, pageCount: p.pageCount | 0 || undefined, sheet: p.sheet ? String(p.sheet).slice(0, 100) : undefined, annotations, ...cleanExtra(p) });
    }
  }
  if (!panes.length) throw new PackageError('This Bright Board file has no pages.');
  const kind = ['single', 'two', 'three', 'four'].includes(m.layout?.kind) ? m.layout.kind : 'single';
  // The saved pane order decides which panes are on screen; unknown IDs are ignored.
  const ids = panes.map((p) => p.id);
  const saved = Array.isArray(m.layout?.order) ? m.layout.order.filter((id, i, a) => ids.includes(id) && a.indexOf(id) === i) : [];
  const order = [...saved, ...ids.filter((id) => !saved.includes(id))];
  const board = {
    id: /^[A-Za-z0-9_-]{1,64}$/.test(m.id) ? m.id : uid('bb'),
    title: String(m.title || 'Untitled board').slice(0, 120),
    workspace: m.workspace === 'corporate' ? 'corporate' : 'education',
    createdAt: m.createdAt, updatedAt: m.updatedAt, seq: 0,
    layout: { kind, ratio: Math.min(0.7, Math.max(0.3, Number(m.layout?.ratio) || 0.5)), active: order[0], maximised: null, order, arrangement: ['side', 'stack'].includes(m.layout?.arrangement) ? m.layout.arrangement : 'auto' },
    panes,
  };
  const thumbnails = Object.fromEntries(Object.keys(files).filter((p) => p.startsWith('thumbnails/')).map((p) => [p.slice(11, -4), files[p]]));
  return { board, media, thumbnails, audience: m.audience === 'student' ? 'student' : 'owner', author: m.author?.displayName ? String(m.author.displayName).slice(0, 80) : null };
}
