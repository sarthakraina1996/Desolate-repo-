// Boards in the page's own document store, under data/users/<id>/, which nobody else who opens
// the page can read. A board is its .brightboard package taken apart: pages and layout in small
// parts written with every version, originals (PDFs, pictures, models) once each by their
// checksum. The board's head is written last, so a save that stops half way changes nothing.
//
//   main/boards/<board>          title, version, and the versions kept
//   main/parts/<board>.<v>.<n>   one version's pages and layout, zipped
//   main/files/<sha256>          an original: its size, type and number of pieces
//   main/pieces/<sha256>.<n>     its bytes
//   main/plans/<plan>            a lesson plan or agenda, whole, with its version
//   main/locks/<board>           a short lease, so two devices cannot save at the same moment
import { unzipSync, zipSync } from 'fflate';
import { cleanPlan } from '../../../shared/plans.js';

const PIECE = 240_000; // characters of base64; a document holds 256 KiB
export const MAX_FILE = 15 * 1024 * 1024;
export const MAX_ALL = 60 * 1024 * 1024;
const KEEP = 6; // versions kept per board, at least this far apart:
const APART = 10 * 60_000;

export function toText(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromText(t) {
  const s = atob(t), u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}
const mb = (n) => `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`;
const fail = (status, message, extra) => Object.assign(new Error(message), { status, extra });

// A few at a time: the store refuses floods.
async function each(list, fn, width = 4) {
  const q = list.map((x, i) => [x, i]);
  await Promise.all(Array.from({ length: Math.min(width, q.length) }, async () => { while (q.length) await fn(...q.shift()); }));
}

// Store errors become the answers a server would give, so the sync code treats them alike.
export function storeError(e) {
  if (e.status) return e;
  if (e.code === 'quota_exceeded') return fail(507, 'This page’s storage on Claude is full. Delete boards you no longer need, or keep this one on this device.');
  if (e.code === 'resource_exhausted' || e.code === 'unavailable') return fail(503, 'Claude’s storage is busy. It will be tried again.');
  if (e.code === 'invalid_argument') return fail(403, 'You can use this page but not save to it, so boards stay on this device.');
  return fail(503, 'Claude’s storage could not be reached. It will be tried again.');
}

// After a save (newest first): the version just replaced is kept only if it is at least APART
// newer than the one before it, so steady work leaves a trail of versions, not a pile of them.
export function thin(versions) {
  const [now, last, before] = versions;
  const drop = last && before && !last.note && Date.parse(last.at) - Date.parse(before.at) < APART;
  return (drop ? [now, ...versions.slice(2)] : versions).slice(0, KEEP);
}

export function createCloud({ db, uid, device, clock = () => new Date() }) {
  const at = (name) => db.collection(`data/users/${uid}/main/${name}`);
  const boards = at('boards'), parts = at('parts'), files = at('files'), pieces = at('pieces'), locks = at('locks'), plans = at('plans');

  async function all(collection) {
    const snap = await collection.get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  async function readText(collection, id, n) {
    const got = new Array(n);
    await each(Array.from({ length: n }, (_, i) => i), async (i) => {
      const d = await collection.doc(`${id}.${i}`).get();
      if (!d.exists) throw fail(503, 'Part of this board has not arrived yet. It will be tried again.');
      got[i] = d.data().t;
    });
    return fromText(got.join(''));
  }
  async function writeText(collection, id, bytes) {
    const t = toText(bytes), n = Math.max(1, Math.ceil(t.length / PIECE));
    await each(Array.from({ length: n }, (_, i) => i), (i) => collection.doc(`${id}.${i}`).set({ t: t.slice(i * PIECE, (i + 1) * PIECE) }));
    return n;
  }
  const erase = (collection, id, n) => each(Array.from({ length: n }, (_, i) => i), (i) => collection.doc(`${id}.${i}`).delete());

  async function sweep() {
    const used = new Set((await all(boards)).flatMap((b) => b.versions.flatMap((v) => v.files)));
    for (const f of await all(files)) {
      if (used.has(f.id)) continue;
      await files.doc(f.id).delete();
      await erase(pieces, f.id, f.n);
    }
  }

  async function lock(id, ttlMs = 20_000) {
    const l = await locks.doc(id).acquire({ holder: device, ttlMs });
    if (!l.acquired) throw fail(429, 'Another device is saving this board. It will be tried again.');
  }
  const headOf = async (id) => { const d = await boards.doc(id).get(); return d.exists ? d.data() : null; };

  const api = {
    async list() {
      const [bs, fs] = await Promise.all([all(boards), all(files)]);
      return { boards: bs.map((b) => ({ id: b.id, title: b.title, headVersion: b.version, access: 'owner', updatedAt: b.versions[0].at })), usage: { used: fs.reduce((n, f) => n + f.size, 0), limit: MAX_ALL } };
    },

    async save(id, { base, op, bytes, note, author }) {
      await lock(id);
      const head = await headOf(id);
      if (head && op && head.op === op) return { version: head.version };
      if ((head?.version || 0) !== base) {
        if (head) throw fail(409, 'Another device saved this board first.', { headVersion: head.version });
      }
      const entries = unzipSync(bytes);
      const mediaPaths = Object.keys(entries).filter((p) => p.startsWith('media/'));
      const have = new Map((await all(files)).map((f) => [f.id, f]));
      const hashOf = (p) => p.slice(6).split('.')[0];
      const fresh = mediaPaths.filter((p) => !have.has(hashOf(p)));
      const big = fresh.find((p) => entries[p].length > MAX_FILE);
      if (big) throw fail(413, `A file on this board is ${mb(entries[big].length)}; Claude’s storage takes up to ${mb(MAX_FILE)} each. The board stays on this device: use Save to device for a copy.`);
      const total = [...have.values()].reduce((n, f) => n + f.size, 0) + fresh.reduce((n, p) => n + entries[p].length, 0);
      if (fresh.length && total > MAX_ALL) throw fail(507, `Your files on Claude would come to ${mb(total)} of ${mb(MAX_ALL)}. The board stays on this device: use Save to device for a copy, or delete boards you no longer need.`);

      const version = Math.max(head?.version || 0, base) + 1;
      for (const p of fresh) {
        const n = await writeText(pieces, hashOf(p), entries[p]);
        await files.doc(hashOf(p)).set({ n, size: entries[p].length, path: p });
      }
      const rest = Object.fromEntries(Object.entries(entries).filter(([p]) => !p.startsWith('media/')));
      const n = await writeText(parts, `${id}.${version}`, zipSync(rest, { level: 6 }));
      const title = JSON.parse(new TextDecoder().decode(entries['manifest.json'])).title;
      const before = head?.versions || [];
      const versions = thin([{ version, at: clock().toISOString(), n, files: [...new Set(mediaPaths.map(hashOf))], author: author || '', ...(note ? { note } : {}) }, ...before]);
      await boards.doc(id).set({ title: String(title || 'Board').slice(0, 120), version, op: op || null, versions });
      // Tidying up can fail without harm; the next save does it.
      const dropped = before.filter((v) => !versions.some((k) => k.version === v.version));
      try {
        for (const v of dropped) await erase(parts, `${id}.${v.version}`, v.n);
        if (dropped.some((v) => v.files.some((h) => !versions.some((k) => k.files.includes(h))))) await sweep();
      } catch { /* later */ }
      return { version };
    },

    async load(id, which = 'head') {
      const head = await headOf(id);
      const v = head && (which === 'head' ? head.versions[0] : head.versions.find((x) => x.version === Number(which)));
      if (!v) throw fail(404, 'That version is no longer kept.');
      const entries = unzipSync(await readText(parts, `${id}.${v.version}`, v.n));
      for (const h of v.files) {
        const f = await files.doc(h).get();
        if (!f.exists) throw fail(503, 'A file on this board has not arrived yet. It will be tried again.');
        entries[f.data().path] = await readText(pieces, h, f.data().n);
      }
      return { version: v.version, bytes: zipSync(Object.fromEntries(Object.entries(entries).map(([p, b]) => [p, [b, { level: 0 }]]))) };
    },

    async versions(id) {
      const head = await headOf(id);
      if (!head) throw fail(404, 'Not on Claude yet.');
      return { board: { id, title: head.title, headVersion: head.version }, versions: head.versions.map((v) => ({ version: v.version, createdAt: v.at, author: v.author || 'You', note: v.note || null })) };
    },

    async restore(id, { version, baseVersion, opId }) {
      const old = await api.load(id, version);
      return api.save(id, { base: baseVersion, op: opId, bytes: old.bytes, note: `Restored from v${version}` });
    },

    async plans() { return { plans: (await all(plans)).map(({ version, plan }) => ({ version, plan })) }; },
    async putPlan(id, { plan, base = 0 }) {
      const clean = cleanPlan({ ...plan, id });
      if (!clean) throw fail(400, 'That is not a lesson plan.');
      await lock(`plan-${id}`, 3000);
      const d = await plans.doc(id).get(), was = d.exists ? d.data() : null;
      if (was && was.version !== base) throw Object.assign(fail(409, 'This plan was changed on another device.', { version: was.version, plan: was.plan }), { code: 'conflict' });
      const version = (was?.version || base) + 1;
      await plans.doc(id).set({ version, plan: clean });
      return { version };
    },
    async removePlan(id) { await plans.doc(id).delete(); return { ok: true }; },

    async remove(id) {
      const head = await headOf(id);
      if (!head) return;
      await boards.doc(id).delete();
      for (const v of head.versions) await erase(parts, `${id}.${v.version}`, v.n);
      await sweep();
    },
  };
  return Object.fromEntries(Object.entries(api).map(([k, f]) => [k, async (...a) => { try { return await f(...a); } catch (e) { throw storeError(e); } }]));
}
