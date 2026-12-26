# Shading and packing: python pack.py shade <work folder> <names>   then   python pack.py pack <work folder> <out.js>
import sys, os, glob, json, base64, gzip, numpy as np
FLOAT = {'track', 'dome', 'pampas', 'eucalypt'} # these never stand on anything themselves
def tris(z, i):
    f = z[f'f{i}']; k = 0; out = []
    while k < len(f): n = f[k]; q = f[k+1:k+1+n]; k += n + 1; out += [(q[0], q[j], q[j+1]) for j in range(1, n - 1)]
    return z[f'v{i}'], np.array(out)
def normals(V, F, soft):
    """corner normals: faces that meet at less than `soft` share theirs"""
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); A = np.linalg.norm(n, axis=1); u = n / np.maximum(A, 1e-12)[:, None]
    _, key = np.unique(np.round(V * 2e4).astype(int), axis=0, return_inverse=True); K = key.reshape(-1)[F]
    at = {}
    for f in range(len(F)):
        for c in range(3): at.setdefault(K[f, c], []).append(f)
    N = np.zeros((len(F), 3, 3)); lim = np.cos(soft)
    for f in range(len(F)):
        for c in range(3): q = np.array(at[K[f, c]]); q = q[u[q] @ u[f] >= lim - 1e-6]; m = n[q].sum(0); l = np.linalg.norm(m); N[f, c] = m / l if l > 1e-12 else u[f]
    return N, u, A, K
if sys.argv[1] == 'shade':
    import bpy; from mathutils.bvhtree import BVHTree; from mathutils import Vector
    k = np.arange(56) + .5; r = np.sqrt(k / 56); a = k * 2.399963; HEMI = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - r * r)], 1)
    for name in sys.argv[3:]:
        z = np.load(f'{sys.argv[2]}/{name}.npz'); meta = z['meta']; parts = {}; allV, allF, o = [], [], 0; pens = [z['pens'].reshape(-1, 6)]
        for i, (mat, soft, ink) in enumerate(meta):
            V, F = tris(z, i); a = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1); F = F[a > 1e-10]
            N, u, A, K = normals(V, F, float(soft)); p = parts.setdefault(mat, [[], []]); p[0].append(V[F].reshape(-1, 3)); p[1].append(N.reshape(-1, 3))
            if mat not in ('glass', 'bulb'): allV.append(V); allF.append(F + o); o += len(V)
            if ink != 'None':
                e = {}
                for f in range(len(F)):
                    for c in range(3): q = (K[f, c], K[f, (c+1) % 3]); e.setdefault((min(q), max(q)), []).append((f, c))
                pens.append(np.array([np.concatenate([V[F[l[0][0], l[0][1]]], V[F[l[0][0], (l[0][1]+1) % 3]]]) for l in e.values() if len(l) == 1 or u[l[0][0]] @ u[l[1][0]] < np.cos(float(ink))]).reshape(-1, 6))
        AV, AF = np.concatenate(allV), np.concatenate(allF); size = np.linalg.norm(AV.max(0) - AV.min(0)); reach = min(.45, size * .6)
        if name not in FLOAT: n = len(AV); g = 3.; AV = np.concatenate([AV, [(-g, -.001, -g), (-g, -.001, g), (g, -.001, g), (g, -.001, -g)]]); AF = np.concatenate([AF, [(n, n+1, n+2), (n, n+2, n+3)]])
        tree = BVHTree.FromPolygons([tuple(v) for v in AV], [tuple(map(int, f)) for f in AF]); out = {}
        for mat, (P, N) in parts.items():
            P, N = np.concatenate(P), np.concatenate(N); R = np.concatenate([np.round(P * 5e3), np.round(N * 24)], 1).astype(int); _, first, inv = np.unique(R, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1); D = np.zeros(len(first))
            for j, q in enumerate(first):
                n = N[q]; t = np.cross(n, [0, 1, 0] if abs(n[1]) < .9 else [1, 0, 0]); t /= np.linalg.norm(t); b = np.cross(n, t); c = P[q] + n * .0025
                if mat == 'leaf' or mat == 'leaf2': c = c + n * .004
                s = 0
                for d in HEMI:
                    h = tree.ray_cast(Vector(c), Vector(t * d[0] + b * d[1] + n * d[2]), reach)[3]
                    if h is not None: s += 1 - h / reach * .55
                D[j] = s / len(HEMI)
            out[mat + '_p'], out[mat + '_n'], out[mat + '_i'], out[mat + '_d'] = P[first], N[first], inv, D
        np.savez(f'{sys.argv[2]}/{name}.lit', pens=np.concatenate(pens), mats=np.array(list(parts)), **out); print(name, 'shaded', flush=True)
else:
    # numbers that change little from one to the next squeeze well: differences, low and high bytes apart, then deflate
    import zlib
    D, out = sys.argv[2:4]; meta = {}; blob = []; off = 0
    def add(b):
        global off
        blob.append(b); o = off; off += len(b); return o
    def step(a): a = a.astype(np.int64); return np.concatenate([a[:1], np.diff(a, axis=0)])
    def wide(a): a = (a.T.reshape(-1) & 0xffff).astype('u2'); return (a & 255).astype('u1').tobytes() + (a >> 8).astype('u1').tobytes()
    def slim(a): return (a.T.reshape(-1) & 255).astype('u1').tobytes()
    for f in sorted(glob.glob(f'{D}/*.lit.npz')):
        name = os.path.basename(f)[:-8]; z = np.load(f); mats = list(z['mats']); P = np.concatenate([z[m + '_p'] for m in mats] + [z['pens'].reshape(-1, 3)]); lo, hi = P.min(0), P.max(0); q = lambda a: np.round((a - lo) / np.maximum(hi - lo, 1e-9) * 65535).astype(int); L = q(z['pens'].reshape(-1, 3)); e = {'lo': [round(float(v), 5) for v in lo], 'hi': [round(float(v), 5) for v in hi], 'l': [add(wide(step(L))), len(L)], 'm': {}}
        for m in mats:
            p, n, i, d = (z[m + k] for k in ('_p', '_n', '_i', '_d')); first = np.full(len(p), len(i)); np.minimum.at(first, i, np.arange(len(i))); o = np.argsort(first); rank = np.empty_like(o); rank[o] = np.arange(len(o)); assert len(p) < 65536
            top = 0; back = []
            for v in rank[i]: back.append(top - v); top += v == top
            e['m'][m] = [add(wide(step(q(p[o]))) + slim(step(np.round(n[o] * 127).astype(int))) + slim(step(np.round(np.clip(d[o], 0, 1) * 255).astype(int)[:, None])) + wide(np.array(back)[:, None])), len(p), len(i)]
        meta[name] = e
    raw = b''.join(blob); c = zlib.compressobj(9, zlib.DEFLATED, -15); small = c.compress(raw) + c.flush()
    open(out, 'w').write('// Furniture, plants, people and lamps for the planner: shapes made in Blender (tools/kit), packed as numbers. Do not edit by hand.\nexport const parts = ' + json.dumps(meta, separators=(',', ':')) + f';\nexport const size = {len(raw)};\nexport const bytes =\n  "' + base64.b64encode(small).decode() + '";\n'); print(len(meta), 'things', len(raw) // 1024, 'KB, packed', os.path.getsize(out) // 1024, 'KB')
