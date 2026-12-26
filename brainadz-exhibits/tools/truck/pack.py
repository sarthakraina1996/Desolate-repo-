# bakes and shapes -> files for the page: pack.py <site folder>. The work folder is $TRUCK.
import numpy as np, base64, json, sys, os, zlib
from PIL import Image
D = os.environ.get('TRUCK', '/tmp/truck'); OUT = sys.argv[1]; os.makedirs(OUT + '/img/truck', exist_ok=True)
SC = 3.0; TEX = {'plate', 'badge', 'sign', 'ply', 'batten', 'label'}; OWN = TEX | {'glass', 'clear', 'lampW', 'lampA', 'lampR'}
srgb = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.clip(x, 1e-9, None) ** (1/2.4) - .055)
def soft(a, m, s, r=2):
    k = np.exp(-np.arange(-r, r + 1) ** 2 / (2 * s * s)); A = a * m[..., None]; M = m.astype(float)
    for ax in (0, 1): A = sum(np.roll(A, i, ax) * k[i + r] for i in range(-r, r + 1)); M = sum(np.roll(M, i, ax) * k[i + r] for i in range(-r, r + 1))
    return np.where(m[..., None], A / np.maximum(M, 1e-6)[..., None], a)
def save(n, a, q): Image.fromarray((np.clip(srgb(np.clip(a, 0, 1)), 0, 1) * 255 + .5).astype('uint8')).save(f'{OUT}/img/truck/{n}.webp', quality=q, method=6)
LOOK = json.load(open(f'{D}/look.json')); meta = {}; blob = []; off = 0
def add(b):
    global off
    blob.append(b); o = off; off += len(b); return o
def step(a): a = a.astype(np.int64); return np.concatenate([a[:1], np.diff(a, axis=0)])
def wide(a): a = (a.T.reshape(-1) & 0xffff).astype('u2'); return (a & 255).astype('u1').tobytes() + (a >> 8).astype('u1').tobytes()
def slim(a): return (a.T.reshape(-1) & 255).astype('u1').tobytes()
g = np.load(f'{D}/ground.npy')[..., :3]; free = np.median(np.concatenate([g[:12].reshape(-1, 3), g[:, :12].reshape(-1, 3)]), 0); print('open ground', free)
for n in ('cab', 'wing', 'body', 'load', 'front', 'rear', 'strap'):
    f = f'{D}/{n}.npz'
    if not os.path.exists(f): print('no', n); continue
    z = np.load(f); names = [str(k) for k in z['names']]; lit = 'lm' in z
    if lit:
        a = np.load(f'{D}/{n}.npy'); m = a[..., 3] > 0; e = np.load(f'{D}/{n}_g.npy'); q = a[..., :3]; q = np.minimum(q, soft(q, m, 1.6, 3) * 1.5 + .02); q = soft(q, m, .9)
        q = 1.9 * (np.clip(q, 0, None) / free) ** .78                                   # open ground is 1.9; shadows a little opened
        low = np.clip(1 - e[..., 0] * 4 / 1.5, 0, 1) * np.clip((e[..., 1] - .38) * 3, 0, 1) if n != 'load' else 0 * e[..., 0]
        q = q * (1 - .20 * low[..., None] * np.array([.7, .95, 1.25])); save(n, q / SC, 84)
        for d, k in (((0, 0, 1), 'near side'), ((1, 0, 0), 'front'), ((0, 1, 0), 'up')):
            w = (z['n'] @ np.array(d)) > .98; u = z['lm'][w]; h, W = a.shape[:2]; s = q[np.clip(((1 - u[:, 1]) * h).astype(int), 0, h - 1), np.clip((u[:, 0] * W).astype(int), 0, W - 1)]; print(' ', n, k, np.percentile(s.mean(1), (10, 50, 90)).round(2) if len(s) else '')
    lo, hi = z['co'].min(0), z['co'].max(0); P = np.round((z['co'] - lo) / (hi - lo) * 65535).astype(int); N = np.round(np.clip(z['n'], -1, 1) * 127).astype(int); U = np.round(np.clip(z['lm'], 0, 1) * 65535).astype(int) if lit else np.round(np.clip(z['ao'], 0, 1) * 255).astype(int)[:, None]
    part = z['part'] if 'part' in z else np.zeros(len(z['tri']), int); node = {'lo': [round(float(v), 5) for v in lo], 'hi': [round(float(v), 5) for v in hi], 'm': {}}; count = 0
    for p in range(part.max() + 1):
        groups = {}
        for i, k in enumerate(names): groups.setdefault(k if k in OWN else 'solid', []).append(i)
        for k, ids in groups.items():
            w = np.isin(z['mat'], ids) & (part == p); t = z['tri'][w].reshape(-1)
            if not len(t): continue
            cols = [P[t], N[t], U[t], np.repeat(z['mat'][w], 3)[:, None]]
            if k in TEX: cols.append(np.round(z['uv'][t] * 4096).astype(int))
            R = np.concatenate(cols, 1); u, inv = np.unique(R, axis=0, return_inverse=True); inv = inv.reshape(-1); first = np.full(len(u), len(inv)); np.minimum.at(first, inv, np.arange(len(inv))); o = np.argsort(first); rank = np.empty_like(o); rank[o] = np.arange(len(o)); u = u[o]; inv = rank[inv]; assert len(u) < 65536
            seen = np.maximum.accumulate(np.concatenate([[0], inv[:-1] + 1])); seen[0] = 0; back = seen - inv; w_ = U.shape[1]
            b = wide(step(u[:, :3])) + slim(step(u[:, 3:6])) + (wide(step(u[:, 6:8])) if lit else slim(step(u[:, 6:7]))) + slim(step(u[:, 6 + w_:7 + w_])) + (wide(step(u[:, 7 + w_:9 + w_])) if k in TEX else b'') + wide(back[:, None])
            node['m'][f'{p}:{k}' if n == 'load' else k] = [add(b), len(u), len(inv)]; count += len(inv) // 3
    node['looks'] = [LOOK.get(k, [.8, .8, .8, .5, 0, 0]) for k in names]; meta[n] = node; print(n, count, 'triangles')
raw = b''.join(blob); c = zlib.compressobj(9, zlib.DEFLATED, -15); small = c.compress(raw) + c.flush()
open(OUT + '/js/truck-mesh.js', 'w').write('// The delivery truck: shapes made in Blender (tools/truck), packed as numbers. Do not edit by hand.\nexport const parts = ' + json.dumps(meta, separators=(',', ':')) + f';\nexport const size = {len(raw)};\nexport const bytes =\n  "' + base64.b64encode(small).decode() + '";\n'); print('shapes', len(small) * 4 // 3 // 1024, 'KB')
# the shadow under the truck, as see-through
h, w = g.shape[:2]; a = 1 - soft(g, np.ones((h, w), bool), 1.6, 4).mean(-1) / free.mean(); y, x = np.mgrid[0:h, 0:w]; edge = np.clip((1 - np.maximum(np.abs(x / w - .5), np.abs(y / h - .5)) * 2) / .2, 0, 1); a = np.clip((a - .035) / .965, 0, 1) * edge
Image.fromarray((np.stack([a] * 3, -1) * 255 + .5).astype('uint8')).save(f'{OUT}/img/truck/shadow.webp', quality=88, method=6); print('shadow', a.max().round(2))
