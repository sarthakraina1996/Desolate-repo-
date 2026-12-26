# Shape helpers for the planner's furniture: plain numpy, y up, metres. Blender does the rounding, joining and thinning.
import bpy, bmesh, numpy as np
from math import *
from mathutils import Vector
from mathutils.bvhtree import BVHTree

def rot(V, ax, a):
    c, s = cos(a), sin(a); V = np.asarray(V, float)
    M = {'x': [[1,0,0],[0,c,-s],[0,s,c]], 'y': [[c,0,s],[0,1,0],[-s,0,c]], 'z': [[c,-s,0],[s,c,0],[0,0,1]]}[ax]
    return V @ np.array(M).T
def move(m, x=0, y=0, z=0, ry=0, rx=0, rz=0, s=1):
    V, F = m; V = np.asarray(V, float) * s
    if rx: V = rot(V, 'x', rx)
    if rz: V = rot(V, 'z', rz)
    if ry: V = rot(V, 'y', ry)
    return V + np.array([x, y, z]), F
def join(*ms):
    V, F, o = [], [], 0
    for v, f in ms: V.append(np.asarray(v, float)); F += [[i + o for i in q] for q in f]; o += len(v)
    return np.concatenate(V), F
def lathe(P, n=32):
    V, F, idx = [], [], []
    for r, y in P:
        if r < 1e-6: idx.append([len(V)] * n); V.append((0, y, 0)); continue
        idx.append(list(range(len(V), len(V) + n))); V += [(r * sin(2*pi*i/n), y, r * cos(2*pi*i/n)) for i in range(n)]
    for a, b in zip(idx, idx[1:]):
        for i in range(n):
            q = [a[i], a[(i+1) % n], b[(i+1) % n], b[i]]; q = [v for k, v in enumerate(q) if v not in q[:k]]
            if len(q) > 2: F.append(q)
    return np.array(V, float), F
def round_profile(P, r, seg=3):
    """rounds the corners of an open profile; r is one number or one per point"""
    out = []
    for i, p in enumerate(P):
        k = r[i] if hasattr(r, '__len__') else r
        if i in (0, len(P) - 1) or k <= 0: out.append(tuple(p)); continue
        p, a, b = map(np.array, (p, P[i-1], P[i+1])); p = p.astype(float); u, v = a - p, b - p; lu, lv = np.hypot(*u), np.hypot(*v); k = min(k, lu * .48, lv * .48)
        s, e = p + u / lu * k, p + v / lv * k
        for j in range(seg + 1): t = j / seg; out.append(tuple((1-t)**2 * s + 2*t*(1-t) * p + t*t * e))
    return out
def spline(P, n):
    P = np.array(P, float); k = len(P); out = []
    for t in np.linspace(0, k - 1, n):
        i = min(int(t), k - 2); u = t - i; p = [P[max(0, min(k-1, i + j))] for j in (-1, 0, 1, 2)]
        out.append(.5 * ((2*p[1]) + (-p[0]+p[2])*u + (2*p[0]-5*p[1]+4*p[2]-p[3])*u*u + (-p[0]+3*p[1]-3*p[2]+p[3])*u**3))
    return np.array(out)
def frames(P, closed=False, up=(0, 1, 0)):
    P = np.array(P, float); n = len(P); T = np.array([(P[(i+1) % n] - P[i-1]) if closed else (P[min(i+1, n-1)] - P[max(i-1, 0)]) for i in range(n)]); T /= np.linalg.norm(T, axis=1)[:, None]
    U = []; u = np.array(up, float); u = u - T[0] * (u @ T[0])
    if np.linalg.norm(u) < .1: u = np.array([1, 0, 0.]) - T[0] * T[0][0]
    for t in T: u = u - t * (u @ t); u /= np.linalg.norm(u); U.append(u.copy())
    return P, T, np.array(U), np.cross(T, np.array(U))
def sweep(path, section, closed=False, up=(0, 1, 0), scale=None):
    """section: (side, up) points, anticlockwise"""
    P, T, U, S = frames(path, closed, up); m = len(section); V = []; F = []
    for i in range(len(P)):
        k = 1 if scale is None else scale(i / (len(P) - 1)) if callable(scale) else scale[i]
        k = (k, k) if np.isscalar(k) else k
        for a, b in section: V.append(P[i] + S[i] * a * k[0] + U[i] * b * k[1])
    n = len(P)
    for i in range(n if closed else n - 1):
        for j in range(m): a, b = i * m, ((i + 1) % n) * m; F.append([a + j, a + (j+1) % m, b + (j+1) % m, b + j])
    if not closed: F += [list(range(m))[::-1], [(n-1) * m + j for j in range(m)]]
    return np.array(V), F
circle = lambda r, n=12: [(r * cos(2*pi*i/n), r * sin(2*pi*i/n)) for i in range(n)]
def tube(path, r, n=10, closed=False, taper=None): return sweep(path, circle(r, n), closed, scale=taper)
def rrect(w, h, r, seg=3):
    out = []
    for cx, cy, a in ((w/2-r, h/2-r, 0), (-w/2+r, h/2-r, pi/2), (-w/2+r, -h/2+r, pi), (w/2-r, -h/2+r, 1.5*pi)):
        for i in range(seg + 1): b = a + pi/2 * i / seg; out.append((cx + r * cos(b), cy + r * sin(b)))
    return out
def _bm(m):
    b = bmesh.new(); vs = [b.verts.new(v) for v in np.asarray(m[0], float)]
    for f in m[1]:
        try: b.faces.new([vs[i] for i in f])
        except ValueError: pass
    b.verts.ensure_lookup_table(); return b
def _out(b):
    b.verts.index_update(); r = np.array([v.co[:] for v in b.verts]), [[v.index for v in f.verts] for f in b.faces]; b.free(); return r
def rbox(w, h, d, r=.01, seg=2, y=0, puff=0):
    b = bmesh.new(); bmesh.ops.create_cube(b, size=1)
    for v in b.verts: v.co = (v.co.x * w, v.co.y * h, v.co.z * d)
    if puff: bmesh.ops.subdivide_edges(b, edges=b.edges[:], cuts=3, use_grid_fill=True)
    E = b.edges[:] if not puff else [e for e in b.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > .5]
    bmesh.ops.bevel(b, geom=E, offset=min(r, min(w, h, d) * .49), segments=seg, profile=.5, affect='EDGES')
    V, F = _out(b)
    if puff:
        k = np.prod([np.clip(1 - (np.abs(V[:, i]) / (s / 2)) ** 2, 0, 1) ** .5 for i, s in ((0, w), (2, d))], 0); V[:, 1] += np.sign(V[:, 1]) * k * puff
    return V + np.array([0, y, 0]), F
def pillow(w, h, d, sharp=.32, n=10, crown=0, pinch=0):
    """a filled cushion: soft all over, fuller in the middle"""
    b = bmesh.new(); bmesh.ops.create_cube(b, size=2); bmesh.ops.subdivide_edges(b, edges=b.edges[:], cuts=n, use_grid_fill=True); V, F = _out(b)
    e = 1 / sharp; q = (np.abs(V) ** e).sum(1) ** (1 / e); V = V / q[:, None] * np.abs(V).max(1)[:, None]
    x, y, z = V.T; edge = np.maximum(np.abs(x), np.abs(z)); y = y * (1 - .42 * edge ** 4) + crown * (1 - x*x) * (1 - z*z) * np.sign(y)
    c = np.abs(x) ** 6 * np.abs(z) ** 6; x, z = x * (1 + pinch * c), z * (1 + pinch * c)
    return np.stack([x * w / 2, y * h / 2, z * d / 2], 1), F
def squab(w, h, d, n=13):
    """a square scatter cushion: full in the middle, thin at the seam, corners a little drawn out"""
    g = np.linspace(-1, 1, n); g = np.sign(g) * np.abs(g) ** .82; V, F = [], []
    for s in (1, -1):
        for v in g:
            for u in g: t = ((1 - abs(u) ** 2.6) * (1 - abs(v) ** 2.6)) ** .55; k = 1 - .055 * (1 - (u * v) ** 2); V.append((u * w / 2 * (k if abs(u) > .5 else 1 - (1 - k) * (abs(u) * 2) ** 2), v * h / 2 * (k if abs(v) > .5 else 1 - (1 - k) * (abs(v) * 2) ** 2), s * (d / 2 * t + .004)))
    for s in (0, 1):
        o = s * n * n
        for j in range(n - 1):
            for i in range(n - 1): q = [o + j*n+i, o + j*n+i+1, o + (j+1)*n+i+1, o + (j+1)*n+i]; F.append(q[::-1] if s else q)
    rim = [i for i in range(n)] + [j*n + n-1 for j in range(1, n)] + [(n-1)*n + i for i in range(n-2, -1, -1)] + [j*n for j in range(n-2, 0, -1)]
    for a, b in zip(rim, rim[1:] + rim[:1]): F.append([b, a, a + n*n, b + n*n])
    return np.array(V, float), F
def surface(f, nu, nv, thick=0, flip=False):
    V = np.array([f(u, v) for v in np.linspace(0, 1, nv) for u in np.linspace(-1, 1, nu)], float); F = [[j*nu+i, j*nu+i+1, (j+1)*nu+i+1, (j+1)*nu+i] for j in range(nv-1) for i in range(nu-1)]
    if flip: F = [q[::-1] for q in F]
    return modify((V, F), [('SOLIDIFY', dict(thickness=thick, offset=0, use_even_offset=True))]) if thick else (V, F)
def modify(m, mods):
    me = bpy.data.meshes.new('m'); me.from_pydata([tuple(v) for v in m[0]], [], [list(f) for f in m[1]]); me.validate(); ob = bpy.data.objects.new('m', me); bpy.context.collection.objects.link(ob)
    for t, o in mods:
        q = ob.modifiers.new('x', t)
        for k, v in o.items(): setattr(q, k, v)
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); r = e.to_mesh(); V = np.array([v.co[:] for v in r.vertices]); F = [list(p.vertices) for p in r.polygons]; e.to_mesh_clear(); bpy.data.objects.remove(ob); bpy.data.meshes.remove(me); return V, F
sub = lambda m, n=1: modify(m, [('SUBSURF', dict(levels=n, render_levels=n))])
def fuse(m, voxel=.012, smooth=6, faces=3000):
    """melts overlapping parts into one skin"""
    V, F = modify(m, [('REMESH', dict(mode='VOXEL', voxel_size=voxel)), ('SMOOTH', dict(factor=.5, iterations=smooth))])
    return modify((V, F), [('DECIMATE', dict(ratio=min(1, faces / (2 * len(F)))))])
def turned(m):
    """all faces outwards"""
    b = _bm(m); bmesh.ops.recalc_face_normals(b, faces=b.faces[:]); return _out(b)

class Thing:
    def __init__(s, name): s.name, s.parts, s.pens = name, [], []
    def add(s, mat, *ms, keep=False, soft=.7, ink=None):
        """soft: edges flatter than this (radians) look round; ink: angle above which an edge is drawn, None for none"""
        for m in ms: s.parts.append((mat, m if keep else turned(m), soft, ink))
        return s
    def pen(s, path, closed=False):
        P = np.asarray(path, float); s.pens += [np.concatenate([P[i], P[(i+1) % len(P)]]) for i in range(len(P) - (not closed))]; return s
