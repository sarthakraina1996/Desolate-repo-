# The delivery truck: a cab-over with a 6.6 m curtain-side body, its wheels and the packed crates.
# Page axes: x is the way it drives, y up, z to the viewer. Metres.
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'kit'))
from shapes import *
from mathutils.geometry import delaunay_2d_cdt
L, F, H, D = 6.6, 1.2, 2.45, 2.44                         # body: length, floor above ground, height inside, width
TOP = F + H
AXLE, TYRE = (-2.4, -1.05, 4.1), .5
# colour (linear), roughness, metal, clear coat
MAT = {'paint': ((.0105, .030, .150), .42, 0, 1), 'white': ((.80, .81, .82), .38, 0, .5), 'alu': ((.70, .71, .73), .34, 1, 0), 'steel': ((.50, .51, .53), .38, 1, 0), 'chrome': ((.86, .87, .88), .08, 1, 0),
       'trim': ((.021, .022, .025), .55, 0, 0), 'gloss': ((.006, .006, .008), .12, 0, 1), 'inner': ((.035, .036, .04), .8, 0, 0), 'frame': ((.030, .032, .037), .5, .1, 0), 'rubber': ((.020, .020, .021), .85, 0, 0),
       'tyre': ((.024, .024, .025), .82, 0, 0), 'rim': ((.62, .63, .65), .36, .35, .3), 'dark': ((.012, .012, .013), .7, 0, 0), 'boards': ((.20, .115, .06), .6, 0, 0), 'roof': ((.78, .80, .82), .5, 0, 0), 'lining': ((.62, .47, .30), .7, 0, 0),
       'amber': ((.80, .22, .01), .18, 0, 1), 'red': ((.52, .008, .012), .18, 0, 1), 'milk': ((.82, .83, .84), .2, 0, 1), 'tape': ((.85, .60, .02), .35, 0, 0), 'yellow': ((.86, .62, .03), .4, 0, .4), 'pine': ((.60, .43, .25), .8, 0, 0), 'cloth': ((.05, .055, .065), .9, 0, 0),
       'mirror': ((.75, .78, .80), .04, 1, 0), 'web': ((.03, .05, .13), .8, 0, 0), 'smoke': ((.022, .024, .028), .4, 0, .22), 'polish': ((.80, .81, .83), .17, 1, 0)}
PARTS = []                                                # node, material, points, faces, softness, uv
def add(node, mat, *ms, soft=.6, uv=None, turn=True):
    for m in ms:
        V, Q = turned(m) if turn and len(m) < 3 else m[:2]
        PARTS.append((node, mat, np.asarray(V, float), Q, soft, None if uv is None else np.array([uv(p) for p in np.asarray(V, float)]), m[2] if len(m) > 2 else None))
def flip(m): V = np.array(m[0], float); V[:, 2] *= -1; return (V, [q[::-1] for q in m[1]], *[n * [1, 1, -1] for n in m[2:]])
def both(*ms): return [k for m in ms for k in (m, flip(m))]
def box(x0, x1, y0, y1, z0, z1, r=.006, seg=1): return move(rbox(x1 - x0, y1 - y0, z1 - z0, r, seg), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
def pipe(p, r, n=8): return tube(np.array(p, float), r, n)
def turnz(m, x=0, y=0, z=0): V = np.asarray(m[0], float); return np.stack([V[:, 0] + x, -V[:, 2] + y, V[:, 1] + z], 1), m[1]   # a lathe's axis: y -> z
def turnx(m, x=0, y=0, z=0): V = np.asarray(m[0], float); return np.stack([V[:, 1] + x, -V[:, 0] + y, V[:, 2] + z], 1), m[1]

# ---------- flat sheets with rounded corners, holes and a soft rim, laid on any surface ----------
def outline(P, r=0, seg=4):
    out = []; n = len(P)
    for i, p in enumerate(P):
        k = r[i] if hasattr(r, '__len__') else r; p, a, b = (np.array(q, float) for q in (p, P[i-1], P[(i+1) % n]))
        if k <= 0: out.append(p); continue
        u, v = a - p, b - p; lu, lv = np.hypot(*u), np.hypot(*v); k = min(k, lu * .48, lv * .48); s, e = p + u / lu * k, p + v / lv * k
        out += [(1-t)**2 * s + 2*t*(1-t) * p + t*t * e for t in np.linspace(0, 1, seg + 1)]
    return np.array(out)
def rect(x0, x1, y0, y1, r=0, seg=4): return outline([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], r, seg)
def disc(x, y, r, n=20): a = np.arange(n) / n * 2 * pi; return np.stack([x + r * np.cos(a), y + r * np.sin(a)], 1)
def area(P): x, y = P.T; return .5 * (x * np.roll(y, -1) - y * np.roll(x, -1)).sum()
def dense(P, step):
    out = []
    for a, b in zip(P, np.roll(P, -1, 0)): n = max(1, int(np.ceil(np.max(np.abs(b - a) / step)))); out += [a + (b - a) * t / n for t in range(n)]
    return np.array(out)
def inset(P, b):
    e = np.roll(P, -1, 0) - P; e /= np.maximum(np.linalg.norm(e, axis=1), 1e-9)[:, None]; n = np.stack([-e[:, 1], e[:, 0]], 1); m = n + np.roll(n, 1, 0); m /= np.maximum((m * m).sum(1) / 2, .5)[:, None]; return P + m * b
def inside(p, P):
    x, y = P.T; x2, y2 = np.roll(x, -1), np.roll(y, -1); c = (y > p[1]) != (y2 > p[1])
    with np.errstate(divide='ignore', invalid='ignore'): return (c & (p[0] < (x2 - x) * (p[1] - y) / (y2 - y) + x)).sum() % 2 == 1
def sheet(P, holes=(), lay=None, d0=-.02, d1=0, rim=.004, step=(.05, .12), seg=2, back=False):
    """P, holes: outlines in (s, y). lay(s, y, d) puts them on a surface; d is how far they stand out."""
    step = np.array(step); loops = []
    for i, q in enumerate([P, *holes]):
        q = np.asarray(q, float); q = q if (area(q) > 0) == (i == 0) else q[::-1]; loops.append(dense(q, step))
    V, Q, rims, o = [], [], [], 0
    prof = [(0, d0), *[(rim * (1 - cos(a)), d1 - rim + rim * sin(a)) for a in np.linspace(0, pi / 2, seg + 1)]] if rim else [(0, d0), (0, d1)]
    for q in loops:
        n = len(q); at = []
        for off, d in prof: k = inset(q, off) if off else q; at.append(o); V += [(*p, d) for p in k]; o += n
        for a, b in zip(at, at[1:]): Q += [[a + i, a + (i+1) % n, b + (i+1) % n, b + i] for i in range(n)]
        rims.append((np.array([V[at[-1] + i][:2] for i in range(n)]), at[-1], at[0]))
    pts = np.concatenate([r[0] for r in rims]); ids = np.concatenate([np.arange(len(r[0])) + r[1] for r in rims]); low = np.concatenate([np.arange(len(r[0])) + r[2] for r in rims]); E, k = [], 0
    for r in rims: n = len(r[0]); E += [(k + i, k + (i+1) % n) for i in range(n)]; k += n
    lo, hi = pts.min(0), pts.max(0); grid = []
    for x in np.arange(lo[0] + step[0] * .6, hi[0], step[0]):
        for y in np.arange(lo[1] + step[1] * .6, hi[1], step[1]):
            p = np.array([x, y])
            if inside(p, rims[0][0]) and not any(inside(p, r[0]) for r in rims[1:]) and np.linalg.norm(pts - p, axis=1).min() > step.min() * .35: grid.append(p)
    allp = np.concatenate([pts, grid]) if grid else pts
    v, _, f, src, _, _ = delaunay_2d_cdt([Vector(p) for p in allp], E, [], 0, 1e-7); v = np.array([tuple(p) for p in v]); first = [s[0] if s else -1 for s in src]
    top, bot = {}, {}
    def at(i, up):
        t = top if up else bot
        if i not in t:
            j = first[i]
            if 0 <= j < len(pts): t[i] = int(ids[j] if up else low[j])
            else: t[i] = len(V); V.append((*v[i], d1 if up else d0))
        return t[i]
    for t in f:
        c = v[list(t)].mean(0)
        if not inside(c, rims[0][0]) or any(inside(c, r[0]) for r in rims[1:]): continue
        if area(v[list(t)]) < 0: t = t[::-1]
        Q.append([at(i, True) for i in t])
        if back: Q.append([at(i, False) for i in t[::-1]])
    V = np.array(V)
    if lay is None: return V, Q
    W = np.array([lay(*p) for p in V]); q = max(Q, key=lambda q: abs(area(V[q][:, :2]))); a, b, c = W[q[0]], W[q[1]], W[q[2]]; out = np.array(lay(*(V[q[0]] + [0, 0, .01]))) - a
    Q = Q if np.cross(b - a, c - a) @ out > 0 else [k[::-1] for k in Q]
    if not isinstance(lay, Skin): return W, Q
    N = np.array([np.cross(lay(p[0], p[1] + .01) - lay(p[0], p[1] - .01), lay(p[0] + .004, p[1]) - lay(p[0] - .004, p[1])) for p in V]); N /= np.linalg.norm(N, axis=1)[:, None]; return W, Q, N * np.sign((N[0] @ (np.array(lay(*(V[0] + [0, 0, .01]))) - W[0]))) # the true direction of the surface
side = lambda z: lambda x, y, d: (x, y, z + d)            # a wall to the viewer
fore = lambda x: lambda s, y, d: (x + d, y, s)            # a wall to the front
aft = lambda x: lambda s, y, d: (x - d, y, s)             # a wall to the back
lying = lambda y: lambda x, z, d: (x, y + d, z)

# ---------- the skin of the cab: s runs round it from the middle of the front, y up, d outwards ----------
class Skin:
    SF, SC, SS = .92, 1.27, 2.62
    def __init__(k, front, half, rc, bulge, back):
        q = spline(front, 200); k.fy, k.fx = q[:, 0], q[:, 1]; k.hy, k.hw = np.array(half).T; k.rc, k.b, k.back = rc, bulge, back
    def __call__(k, s, y, d=0):
        g = 1 if s >= 0 else -1; s = abs(s); w = np.interp(y, k.hy, k.hw) - k.rc; x0 = np.interp(y, k.fy, k.fx); t0 = atan(2 * k.b / w); cx, cz = x0 - k.b - k.rc * cos(t0), w - k.rc * sin(t0)
        if s <= k.SF: z = s / k.SF * w; a = atan(2 * k.b * z / w / w); x = x0 - k.b * (z / w) ** 2
        elif s <= k.SC: a = t0 + (pi / 2 - t0) * (s - k.SF) / (k.SC - k.SF); x, z = cx + k.rc * cos(a), cz + k.rc * sin(a)
        else: a = pi / 2; x, z = cx + (k.back - cx) * (s - k.SC) / (k.SS - k.SC), cz + k.rc
        return np.array([x + cos(a) * d, y, g * (z + sin(a) * d)])
    def tilt(k, s, y): a, b = k(s, y - .02), k(s, y + .02); n = k(s, y, 1) - k(s, y); return atan2(-(b - a) @ n, .04)
    def lid(k, y, r, crown, n=6, follow=1):
        """closes the top with a soft edge"""
        S = np.concatenate([np.linspace(-k.SS, -k.SC, 8)[:-1], np.linspace(-k.SC, -k.SF, 8)[:-1], np.linspace(-k.SF, k.SF, 21)[:-1], np.linspace(k.SF, k.SC, 8)[:-1], np.linspace(k.SC, k.SS, 8)]); V, Q = [], []; T = [max(0, k.tilt(s, y)) * follow for s in S]
        for i in range(n + 1):
            for s, t in zip(S, T): a = t + (pi / 2 - t) * i / n; p = k(s, y, -r * (cos(t) - cos(a))); p[1] += r * (sin(a) - sin(t)); V.append(p)
        m = len(S); ring = np.array(V[-m:]); c = np.array([ring[:, 0].min() * .5 + ring[:, 0].max() * .5, ring[:, 1].max() + crown, 0])
        for q in (.85, .66, .44, .2): V += [np.array([c[0] + (p[0] - c[0]) * q, c[1] - (c[1] - p[1]) * q ** 2.2, p[2] * q]) for p in ring]
        for j in range(len(V) // m - 1): Q += [[j*m + i, j*m + i+1, (j+1)*m + i+1, (j+1)*m + i] for i in range(m - 1)] + [[j*m + m-1, j*m, (j+1)*m, (j+1)*m + m-1]]
        V.append(c); o = len(V) - 1 - m; Q += [[o + i, o + (i+1) % m, len(V) - 1] for i in range(m)]; return np.array(V), [q[::-1] for q in Q]
def picture(node, mat, x0, x1, y0, y1, lay, nx=8, ny=4, turned_=False):
    """a printed patch with a picture on it"""
    V, U, Q = [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1): u, v = i / nx, j / ny; V.append(lay(x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, 0)); U.append((1 - u if turned_ else u, v))
    for j in range(ny):
        for i in range(nx): a = j * (nx + 1) + i; q = [a, a + 1, a + nx + 2, a + nx + 1]; Q.append(q[::-1] if turned_ else q)
    PARTS.append((node, mat, np.array(V), Q, .6, np.array(U), None))

# ================= the cab =================
XB = 3.57
C = Skin([(.30, 5.27), (.42, 5.345), (.70, 5.365), (1.0, 5.36), (1.34, 5.335), (1.5, 5.28), (1.95, 5.12), (2.4, 4.955), (2.62, 4.86), (2.78, 4.77)], [(.30, 1.15), (.6, 1.185), (1.5, 1.185), (2.36, 1.12), (2.78, 1.07)], .24, .085, XB)
def skin(P, holes=(), d0=-.022, d1=0, rim=.005, **k): return sheet(P, holes, C, d0, d1, rim, **k)
c = lambda m, *ms, **k: add('cab', m, *ms, **k)
s_ = lambda *ms: both(*ms)
cap = lambda P: np.stack([-P[:, 0], P[:, 1]], 1)
screen = outline([(-1.0, 1.475), (1.0, 1.475), (.955, 2.385), (-.955, 2.385)], .09, 6)
window = outline([(1.535, 1.56), (1.80, 1.63), (2.215, 1.63), (2.205, 2.385), (1.60, 2.385)], [.05, .15, .06, .06, .06], 5)
door = outline([(1.425, 1.115), (2.29, 1.115), (2.285, 2.51), (1.44, 2.51)], [.05, .06, .09, .09], 5)
# painted panels, each with its own gap
c('paint', skin(outline([(-1.417, 1.405), (1.417, 1.405), (1.432, 2.778), (-1.432, 2.778)], .012, 2), [screen]))
c('paint', *s_(skin(door, [window]), skin(outline([(1.44, 2.518), (2.293, 2.518), (2.298, 1.115), (2.60, 1.115), (2.60, 2.778), (1.44, 2.778)], .012, 2))))
c('paint', C.lid(2.778, .15, .05), turn=False, soft=.9)
c('paint', skin(rect(-.795, .795, 1.035, 1.33, .03)), *s_(skin(outline([(.805, 1.035), (1.417, 1.035), (1.417, 1.395), (1.12, 1.395), (.805, 1.33)], [.03, .03, .02, .06, .02]))))
c('paint', box(XB - .035, XB + .02, 1.0, 2.86, -1.08, 1.08, .025, 3))
# black plastic: cowl, arch, steps, lower lip
c('trim', skin(outline([(-1.10, 1.338), (1.10, 1.338), (1.05, 1.398), (-1.05, 1.398)], .02), d1=.004))
arc = lambda r, a0, a1, n=22: [(r * cos(a), r * sin(a)) for a in np.linspace(a0, a1, n)]
sx = lambda x: C.SC + (C(C.SC, 1)[0] - x) / (C(C.SC, 1)[0] - XB) * (C.SS - C.SC)      # an x on the side as s
arch = [(sx(AXLE[2] + x), TYRE + y) for x, y in arc(.60, radians(12), radians(168))]
c('trim', *s_(skin(np.array([(sx(4.72), .62), (sx(4.72), 1.105), (sx(XB + .02), 1.105), (sx(XB + .02), .62)] + arch[::-1]), d0=-.09, d1=.014, rim=.012, step=(.07, .12), seg=3)))
c('dark', *s_(move(sweep([(AXLE[2] + x, TYRE + y, 0) for x, y in arc(.615, radians(8), radians(172), 18)], [(-.28, -.006), (.28, -.006), (.28, .006), (-.28, .006)], up=(1, 0, 0)), z=.86)))
c('dark', *s_(box(4.70, 4.985, .36, 1.05, .80, 1.10, .01)))
for y in (.40, .74): c('trim', *s_(box(4.705, 4.98, y - .03, y, .95, 1.165, .008))), c('alu', *s_(box(4.72, 4.965, y - .004, y + .005, .985, 1.158, .003)))
c('trim', *s_(box(4.955, 4.99, .34, 1.03, .88, 1.13, .01)))
c('trim', skin(outline([(-1.27, .29), (1.27, .29), (1.27, .505), (-1.27, .505)], .05), [rect(-.56, .56, .335, .47, .03), disc(.93, .405, .062), disc(-.93, .405, .062)], d0=-.06, d1=.006, rim=.012, seg=3))
# bumper with grille and lamp openings
grille = outline([(-.70, .56), (.70, .56), (.77, .985), (-.77, .985)], .05)
lampb = outline([(.83, .60), (1.17, .635), (1.20, .845), (.86, .845)], [.04, .06, .05, .03])
c('paint', skin(outline([(-1.27, .515), (1.27, .515), (1.27, 1.027), (-1.27, 1.027)], .04), [grille, lampb, cap(lampb)], d0=-.05, rim=.008, seg=3))
c('dark', skin(rect(-1.1, 1.1, .31, 1.03), d0=-.17, d1=-.16, rim=0))
c('gloss', skin(outline([(-.708, .552), (.708, .552), (.778, .993), (-.778, .993)], .055), [outline([(-.665, .585), (.665, .585), (.725, .96), (-.725, .96)], .035)], d0=-.05, d1=.004, rim=.006))
for i in range(5): y = .628 + i * .072; k = .675 + i * .0115; c('gloss' if i % 2 else 'gloss', skin(rect(-k, k, y - .021, y + .021, .008), d0=-.06, d1=-.008, rim=.008, step=(.09, .12))); c('chrome', skin(rect(-k, k, y - .0215, y - .0155, 0), d0=-.02, d1=-.004, rim=.001, step=(.09, .12)))
for x in np.arange(-.6, .61, .15): c('dark', skin(rect(x - .006, x + .006, .56, .98), d0=-.09, d1=-.05, rim=0))
c('dark', skin(rect(-.55, .55, .34, .465), d0=-.08, d1=-.05, rim=0))
for y in (.375, .42): c('trim', skin(rect(-.55, .55, y - .008, y + .008), d0=-.05, d1=-.012, rim=.003, step=(.09, .1)))
# head lamps: two bowls, a daylight strip, a clear cover
def headlamp(g):
    M = lambda P: P if g > 0 else cap(P); b = 'cab'
    c('dark', skin(M(outline([(.82, .59), (1.18, .625), (1.21, .855), (.85, .855)], .03)), d0=-.13, d1=-.12, rim=0), skin(M(lampb), [M(outline([(.838, .608), (1.163, .642), (1.192, .837), (.868, .837)], .04))], d0=-.12, d1=-.012, rim=.003))
    for s, r in ((.925, .068), (1.075, .062)):
        p = C(g * s, .715, -.055); n = C(g * s, .715, 1) - C(g * s, .715); m = lathe(round_profile([(r + .008, .0), (r + .008, .012), (r, .012), (r * .78, -.03), (r * .3, -.055), (0, -.058)], .004), 24); V = rot(m[0], 'z', -pi / 2); V = rot(V, 'y', -atan2(n[2], n[0])); c('chrome', (V + p, m[1]))
        m = lathe([(0, .012), (r * .2, .01), (r * .33, -.004), (r * .33, -.05)], 16); V = rot(rot(m[0], 'z', -pi / 2), 'y', -atan2(n[2], n[0])); add('cab', 'lampW', (V + p, m[1]))
    add('cab', 'lampW', skin(M(outline([(.872, .806), (1.17, .806), (1.178, .826), (.874, .826)], .006, 2)), d0=-.05, d1=-.018, rim=.003))
    add('cab', 'lampA', skin(M(outline([(1.148, .66), (1.166, .66), (1.18, .795), (1.158, .795)], .006, 2)), d0=-.05, d1=-.018, rim=.003))
    add('cab', 'clear', skin(M(lampb), d0=-.01, d1=-.003, rim=.003), turn=False)
    p = C(g * .93, .405, -.03); add('cab', 'chrome', (rot(lathe([(.058, .0), (.05, .01), (.03, -.02), (0, -.025)], 20)[0], 'z', -pi / 2) + p, lathe([(.058, .0), (.05, .01), (.03, -.02), (0, -.025)], 20)[1])); add('cab', 'clear', skin(M(disc(.93, .405, .056, 18)), d0=-.01, d1=-.004, rim=.002), turn=False)
headlamp(1); headlamp(-1)
# number plate and the maker's badge
c('trim', skin(rect(-.27, .27, .50, .632, .01), d0=-.01, d1=.012, rim=.004)); picture('cab', 'plate', .255, -.255, .513, .62, lambda s, y, d: C(s, y, .0135))
picture('cab', 'badge', .118, -.118, 1.07, 1.297, lambda s, y, d: C(s, y, .0015))
# glass, with a black band round it and rubber in the opening
def pane(P, node='cab', ring=.035, b=.011):
    P = P if area(P) > 0 else P[::-1]; i = inset(P, b); c('rubber', skin(P, [i], d0=-.026, d1=.002, rim=.003)); c('gloss', skin(i, [inset(P, b + ring)], d0=-.016, d1=-.011, rim=0)); add(node, 'glass', skin(inset(P, b + ring * .96), d0=-.016, d1=-.0112, rim=0), turn=False)
pane(screen, ring=.05); pane(window, ring=.028); pane(cap(window)[::-1], ring=.028)
c('trim', *s_(skin(rect(1.555, 2.21, 1.60, 1.618, .006), d1=.007, rim=.003)))
# sun visor
lift = lambda y: .035 + .30 * max(0, (2.575 - y)) ** 1.0
c('smoke', sheet(outline([(-.99, 2.40), (.99, 2.40), (.97, 2.565), (-.97, 2.565)], [.05, .05, .02, .02]), (), lambda s, y, d: C(s, y, lift(y) + d), d0=-.008, d1=0, rim=.003, back=True))
for x in (-.75, 0, .75): c('trim', skin(rect(x - .012, x + .012, 2.45, 2.56), d0=0, d1=.055, rim=.003))
for x in (-.62, -.31, 0, .31, .62): p = C(x, 2.71, .0); add('cab', 'lampA', move(rbox(.05, .028, .10, .012, 3), p[0] - .005, p[1] + .012, p[2])), c('trim', move(rbox(.055, .012, .118, .004), p[0] - .01, p[1] - .004, p[2]))
# wipers
for x in (-.62, .16):
    a = C(x, 1.40, .03); e = C(x + .52, 1.522, .034); c('trim', pipe([a - [0, .03, 0], a, C(x + .26, 1.462, .045), e], .008)); c('rubber', pipe([C(t, 1.50 + (t - x) * .028, .012) for t in np.linspace(x + .10, x + .80, 8)], .007, 6)); c('trim', turnx(lathe([(0, .02), (.022, .018), (.026, 0)], 14), *a))
# mirrors
for g in (1, -1):
    P = lambda s, y, d: C(g * s, y, d); cx, cz = 5.03, g * 1.40
    c('trim', pipe([P(1.345, 2.44, -.01), (5.0, 2.47, g * 1.26), (cx, 2.44, cz), (cx, 2.30, cz)], .016, 10), pipe([P(1.345, 1.60, -.01), (5.07, 1.57, g * 1.26), (cx, 1.55, cz), (cx, 1.66, cz)], .016, 10))
    for y, h, d in ((2.12, .44, .23), (1.75, .24, .23)):
        m = pillow(.15, h, d, .22, 6); V = m[0]; V[:, 0] = np.where(V[:, 0] < 0, V[:, 0] * .45, V[:, 0]); c('trim', move((V, m[1]), cx + .01, y, cz), soft=.9); add('cab', 'mirror', sheet(rect(cz - d * .41, cz + d * .41, y - h * .43, y + h * .43, .04), (), aft(cx - .024), rim=0, d0=-.01))
m = pillow(.15, .17, .24, .3, 6); c('trim', move(m, 5.36, 2.30, 1.0), pipe([C(1.02, 2.42, 0), (5.22, 2.47, .98), (5.34, 2.40, 1.0)], .013, 8), soft=.9)
# door handle, grab rail, side lamps, door sign
c('dark', *s_(skin(rect(2.075, 2.235, 1.40, 1.475, .02), d0=-.01, d1=.0015, rim=.001))); c('trim', *s_(skin(rect(2.085, 2.225, 1.432, 1.466, .012), d0=0, d1=.02, rim=.008, seg=3)))
c('trim', *both(pipe([C(2.44, 1.30, -.01), C(2.44, 1.32, .05), C(2.44, 1.75, .055), C(2.44, 2.18, .05), C(2.44, 2.20, -.01)], .014, 10)))
c('trim', *s_(skin(rect(1.425, 2.29, 1.145, 1.185, .01), d1=.008, rim=.004))); 
for g in (1, -1): add('cab', 'lampA', skin(outline([(g * a, b) for a, b in ((1.29, 1.09), (1.385, 1.09), (1.385, 1.135), (1.30, 1.135))], .012, 3), d1=.012, rim=.006))
for g in (1, -1): picture('cab', 'sign', g * 2.04 if g > 0 else g * 1.54, g * 1.54 if g > 0 else g * 2.04, 1.225, 1.455, lambda s, y, d: C(s, y, .0015))
# inside: lining, floor, seats, dash, wheel
c('inner', skin(rect(-2.58, 2.58, 1.05, 2.76), [inset(P if area(P) > 0 else P[::-1], -.02) for P in (screen, window, cap(window)[::-1])], d0=-.045, d1=-.035, rim=0, back=True, step=(.10, .3)))
c('inner', box(3.6, 5.1, 1.10, 1.16, -1.1, 1.1), box(3.60, 3.64, 1.1, 2.7, -1.0, 1.0), box(3.62, 4.6, 2.72, 2.76, -.96, .96), box(4.78, 5.12, 1.16, 1.50, -1.02, 1.02, .05, 3), box(4.70, 4.92, 1.42, 1.60, .28, .86, .05, 3))
for z in (.58, -.52, -.95 + .5): c('cloth', move(pillow(.52, .16, .50 if z != -.45 else .3, .2, 3), 4.12, 1.52, z), move(pillow(.15, .66, .48 if z != -.45 else .3, .22, 3), 3.88, 1.90, z, rz=.14), soft=.9)
for z in (.58, -.52): c('cloth', move(pillow(.10, .18, .28, .25, 3), 3.80, 2.32, z, rz=.12), soft=.9); c('inner', box(3.9, 4.3, 1.16, 1.46, z - .2, z + .2))
W = [(0, .215 * cos(a), .215 * sin(a)) for a in np.arange(28) / 28 * 2 * pi]; m = tube(W, .015, 8, True); c('trim', move(m, 4.56, 1.70, .58, rz=-.62)); c('trim', pipe([(4.86, 1.40, .58), (4.57, 1.69, .58)], .03, 10), move(rbox(.03, .40, .05, .01), 4.565, 1.695, .58, rz=-.62), move(rbox(.03, .05, .40, .01), 4.565, 1.695, .58, rz=-.62))
# wind deflector on the roof
R_ = Skin([(2.72, 4.83), (2.90, 4.66), (3.10, 4.42), (3.32, 4.13), (3.50, 3.90)], [(2.72, 1.05), (3.1, 1.03), (3.5, .99)], .15, .11, 3.60)
w = lambda m, *ms, **k: add('wing', m, *ms, **k)          # a part of its own: it hides nothing from the light on the roof
w('paint', sheet(rect(-2.6, 2.6, 2.83, 3.50, .0), (), R_, rim=0, step=(.07, .09))); w('paint', R_.lid(3.50, .022, .012, 3, 0), turn=False, soft=.9); w('paint', box(3.585, 3.61, 2.9, 3.50, -.93, .93, .01))

# ================= chassis =================
b = lambda m, *ms, **k: add('body', m, *ms, **k)
def run(x0, x1, sec, y, z): return move(sweep([(x0, 0, 0), (x1, 0, 0)], sec), y=y, z=z)          # a section drawn out along the truck
b('frame', *both(*[run(-3.22, 5.05, q, .805, .42) for q in ([(-.004, -.125), (.004, -.125), (.004, .125), (-.004, .125)], [(-.075, .117), (0, .117), (0, .125), (-.075, .125)], [(-.075, -.125), (0, -.125), (0, -.117), (-.075, -.117)])]))
b('frame', *both(box(-3.25, 3.25, .932, 1.07, .385, .455, .006)))
for x in np.arange(-3.12, 3.2, .52): b('frame', box(x - .03, x + .03, 1.07, 1.078, -1.16, 1.16, .002), box(x - .004, x + .004, 1.075, 1.155, -1.16, 1.16, 0), box(x - .03, x + .03, 1.15, 1.16, -1.16, 1.16, .002))
for x in (-3.1, -1.72, .2, 1.6, 3.3, 4.9): b('frame', box(x - .04, x + .04, .72, .90, -.42, .42, .004))
b('boards', box(-L/2, L/2, 1.16, F, -1.17, 1.17, .004))
# aluminium side rail with grooves, tape and marker lamps
rail = [(0, -.075), (.052, -.075), (.055, -.045), (.047, -.040), (.047, -.012), (.055, -.008), (.055, .034), (.047, .038), (.047, .052), (.055, .056), (.055, .078), (0, .078)]
b('alu', *both(run(-L/2, L/2, rail, 1.135, 1.168)), soft=.3)
for i in range(16): x = -3.18 + i * .4; b('tape', *both(box(x, x + .3, 1.098, 1.121, 1.21, 1.2165, 0)))
for x in (-2.95, -1.55, -.05, 1.5, 2.95): b('trim', *both(box(x - .055, x + .055, 1.03, 1.068, 1.16, 1.205, .006))), b('lampA', *both(box(x - .042, x + .042, 1.036, 1.062, 1.20, 1.216, .008, 3)))
# springs, axles, propeller shaft, air suspension
b('frame', pipe([(-1.05, .56, 0), (.6, .66, 0), (2.9, .74, 0)], .055, 14))
for i, x in enumerate(AXLE):
    if i < 2: b('frame', move(turnz(lathe([(0, -.86), (.075, -.86), (.075, -.24), (.17, -.16), (.215, 0), (.17, .16), (.075, .24), (.075, .86), (0, .86)], 24)), x=x, y=TYRE), turnx(lathe(round_profile([(0, .24), (.09, .22), (.17, .12), (.19, 0)], .02), 20), x, TYRE, 0))
    else: b('frame', box(x - .045, x + .045, .40, .50, -.80, .80, .02, 2))
    w = .62 if i == 2 else .5
    for k in range(5): q = w * (1 - k * .16); b('frame', *both(move(sweep(np.array([(x + t * q, .60 + k * -.014 + .07 * t * t, 0) for t in np.linspace(-1, 1, 9)]), rrect(.075, .012, .002, 1)), z=.46)))
    b('frame', *both(box(x - .05, x + .05, .44, .63, .41, .51, .008))); b('steel', *both(*[pipe([(x + g, .63, .45), (x + g, .42, .45)], .009, 6) for g in (-.04, .04)]))
# fuel tank (near side), battery box and air tanks (far side)
def tank(x0, x1, w, h, y, z): return move(join(*[sweep([(x0 + (x1 - x0) * t, 0, 0) for t in (0, 1)], rrect(w, h, .11, 6)), *[sweep([(x + g * e, 0, 0) for e in (0, .012, .02)], rrect(w, h, .11, 6), scale=[1, .985, .93]) for x, g in ((x1, 1), (x0, -1))]]), y=y, z=z)
b('polish', tank(2.02, 3.24, .60, .56, .72, .84), soft=.5)
for x in (2.25, 3.0): b('steel', move(sweep([(x - .03, 0, 0), (x + .03, 0, 0)], rrect(.612, .572, .115, 6)), y=.72, z=.84), soft=.5); b('frame', box(x - .035, x + .035, .40, .90, .43, .52, .006))
b('trim', turnz(lathe(round_profile([(0, .05), (.06, .05), (.065, 0)], .01), 20), 3.05, .92, 1.12)); b('trim', box(2.02, 2.7, 1.002, 1.012, .62, 1.04, .003))
b('trim', box(2.2, 3.1, .48, .95, -1.14, -.55, .03, 3)); b('frame', *[turnx(lathe(round_profile([(0, -.42), (.12, -.40), (.13, -.35), (.13, .35), (.12, .40), (0, .42)], .03), 18), 1.35, y, z) for y, z in ((.72, -.62), (.72, .62))])
b('trim', box(.62, .98, .56, .92, .52, .88, .03, 3))
# side guards
for y in (.52, .86): b('alu', *both(move(sweep([(-.32, 0, 0), (1.84, 0, 0)], rrect(.028, .105, .008, 2)), y=y, z=1.15)))
for x in (-.12, .76, 1.64): b('frame', *both(box(x - .03, x + .03, .46, 1.07, 1.085, 1.135, .005))); b('steel', *both(*[turnz(lathe([(0, .008), (.012, .007), (.013, 0)], 8), x, y, 1.164) for y in (.52, .86)]))
# mudguards and flaps
for x in AXLE[:2]: b('trim', *both(move(sweep([(x + .562 * cos(a), TYRE + .562 * sin(a), 0) for a in np.linspace(radians(18), radians(162), 24)], [(-.32, -.004), (.32, -.004), (.32, -.03), (.33, -.03), (.33, .006), (-.32, .006)], up=(1, 0, 0)), z=.87)))
b('rubber', *both(box(-3.0, -2.985, .22, .86, .56, 1.18, .004), box(3.45, 3.46, .24, .80, .80, 1.12, .004)))
# back: bumper bar, lamps
b('alu', move(sweep([(0, 0, -1.16), (0, 0, 1.16)], rrect(.06, .11, .015, 2)), x=-3.24, y=.52)); b('frame', *both(box(-3.23, -3.16, .52, .90, .38, .46, .005)))
b('trim', *both(box(-3.33, -3.27, .78, .94, .68, 1.12, .012, 2)))
for z0, z1, m in ((.70, .82, 'red'), (.83, .92, 'amber'), (.93, .99, 'milk'), (1.0, 1.10, 'red')): add('body', 'lampR' if m == 'red' else 'lampA' if m == 'amber' else 'lampW', *both(box(-3.342, -3.325, .80, .92, z0, z1, .008, 2)))
picture('body', 'plate', -.26, .26, .80, .91, aft(-3.335)); b('trim', box(-3.33, -3.28, .79, .92, -.27, .27, .004))

# ================= the body with its sliding curtain =================
X = L / 2
b('white', box(X - .045, X, 1.10, TOP + .02, -1.19, 1.19, .004)); b('lining', box(X - .06, X - .044, F, F + 1.22, -1.15, 1.15, .003)); b('alu', box(X - .075, X - .044, F + 1.22, F + 1.27, -1.15, 1.15, .004))
corner = [(0, 0), (-.10, 0), (-.10, -.05), (-.045, -.05), (-.045, -.10), (0, -.10)]
def post(x, z, gx, gz): return move(sweep([(0, 1.06, 0), (0, TOP + .06, 0)], [(a, d) for a, d in corner], up=(1, 0, 0)), x, 0, z)
for gx in (1, -1): b('alu', *both(box(gx * X - (.085 if gx > 0 else 0), gx * X + (0 if gx > 0 else .085), 1.06, TOP - .06, 1.115, 1.199, .016, 3)))
b('white', *both(run(-X, X, [(0, -.11), (.028, -.11), (.034, -.10), (.034, .03), (.012, .052), (-.06, .052), (-.06, .035), (0, .02)], TOP + .012, 1.19)), soft=.4)
b('trim', *both(run(-X + .02, X - .02, [(-.05, -.02), (-.012, -.02), (-.012, .0), (-.05, .0)], TOP - .065, 1.19)))
V, Q = surface(lambda u, v: (-X + 2 * X * v, TOP + .055 + .035 * (1 - u * u), u * 1.17), 13, 14); add('body', 'roof', (V, Q)); V2, Q2 = surface(lambda u, v: (-X + .02 + 2 * (X - .02) * v, TOP + .045 + .035 * (1 - u * u), u * 1.16), 9, 14); PARTS.append(('body', 'roof', V2, [q if np.cross(V2[q[1]] - V2[q[0]], V2[q[2]] - V2[q[0]])[1] < 0 else q[::-1] for q in Q2], .6, None, None))
for x in np.arange(-2.7, 2.8, .6): b('alu', box(x - .02, x + .02, TOP - .01, TOP + .04, -1.15, 1.15, .004))
# caps that close the roof at both ends
for x, lay in ((X + .004, fore), (-X - .004, aft)): b('white', sheet(np.array([(-1.20, TOP - .03), (1.20, TOP - .03), *[(u * 1.20, TOP + .064 + .040 * (1 - u * u)) for u in np.linspace(1, -1, 15)]]), (), lay(x), d0=-.05, d1=.004, rim=.004))
# far side: closed curtain, posts and boards
b('white', box(-X + .03, X - .03, 1.09, TOP, -1.205, -1.196, 0))
for x in (-1.65, 0, 1.65): b('alu', box(x - .045, x + .045, F, TOP, -1.19, -1.13, .006))
for y in (.28, .72, 1.16, 1.60, 2.04): b('lining', box(-X + .09, X - .06, F + y - .065, F + y + .065, -1.165, -1.143, .003))
# rear doors
b('white', box(-X + .004, -X + .045, 1.12, TOP - .02, -1.13, -.008, .005), box(-X + .004, -X + .045, 1.12, TOP - .02, .008, 1.13, .005)); b('rubber', box(-X + .012, -X + .04, 1.1, TOP, -1.15, 1.15, 0)); b('alu', box(-X - .012, -X + .085, 1.07, 1.125, -1.2, 1.2, .006), box(-X - .012, -X + .085, TOP - .03, TOP + .05, -1.2, 1.2, .006))
for z in (.16, .88):
    b('steel', *both(pipe([(-X - .035, 1.10, z), (-X - .035, TOP - .0, z)], .016, 10))); b('steel', *both(*[box(-X - .058, -X + .004, y - .03, y + .03, z - .035, z + .035, .005) for y in (1.14, 1.9, 2.9, TOP - .06)], box(-X - .062, -X - .045, 1.62, 1.65, min(z, z + .3 * (1 if z < .5 else -1)), max(z, z + .3 * (1 if z < .5 else -1)), .005)))
for y in (1.4, 2.0, 2.7, 3.35): b('steel', *both(box(-X - .02, -X + .006, y - .035, y + .035, .95, 1.17, .006)))
for z in (-1.05, 1.05): add('body', 'lampR', box(-X - .024, -X - .01, TOP - .0, TOP + .03, z - .05, z + .05, .006, 2))
for z in (-1.1, 1.1): add('body', 'lampA', box(X - .01, X + .008, TOP - .02, TOP + .01, z - .05, z + .05, .006, 2))

# ================= wheels: the axis is z, the outside of the truck is +z =================
def tyre(node, z, n=72, fine=True):
    P = [(.262, .105), (.276, .128), (.30, .134), (.345, .146), (.40, .150), (.44, .146), (.468, .136), (.484, .122), (.4965, .104), (.499, .070), (.4995, .066), (.489, .064), (.489, .054), (.4995, .052), (.5, .022), (.489, .020), (.489, .010), (.5, .008)] if fine else [(.262, .105), (.30, .134), (.40, .150), (.468, .136), (.497, .104), (.5, .0)]
    P = P + [(r, -w) for r, w in P[::-1]]; V, Q = [], []
    for i in range(n):
        a = 2 * pi * i / n
        for r, w in P: cut = .012 if fine and i % 3 == 0 and .466 < r < .4992 and abs(w) > .068 else 0; V.append((( r - cut) * cos(a), (r - cut) * sin(a), z + w))
    m = len(P); Q = [[i*m + j, i*m + j+1, ((i+1) % n)*m + j+1, ((i+1) % n)*m + j] for i in range(n) for j in range(m - 1)]; add(node, 'tyre', (np.array(V), Q), soft=.55)
def rim(node, z, dish, face):
    """a steel wheel: the barrel, a disc with hand holes, nuts and the hub"""
    add(node, 'rim', turnz(lathe(round_profile([(.262, .118), (.272, .13), (.268, .137), (.250, .128), (.243, .09), (.236, .06), (.236, -.12)], .006), 48), z=z), turn=False)
    lay = lambda a, r, d: (r * cos(a / .2), r * sin(a / .2), z + float(np.interp(r, [q[0] for q in dish], [q[1] for q in dish])) + d); W = 2 * pi * .2
    for k in range(2): P = rect(W / 2 * k, W / 2 * (k + 1), .118, .238); hs = [disc(W / 10 * (j + .5) + W / 2 * k, .188, .024, 14) for j in range(5)]; hs = [np.stack([(h[:, 0] - h[:, 0].mean()) * 1.05 + h[:, 0].mean(), h[:, 1]], 1) for h in hs]; add(node, 'rim', sheet(P, hs, lay, d0=-.012, d1=0, rim=.003, step=(.03, .025)), soft=.5)
    add(node, 'dark', turnz(lathe([(0, 0), (.236, 0)], 24), z=z - .10))
    for j in range(10): a = 2 * pi * j / 10 + .31; add(node, 'steel', turnz(lathe([(0, .034), (.007, .034), (.009, .02), (.0155, .02), (.0165, .004), (.02, .0)], 6), .1425 * cos(a), .1425 * sin(a), z + float(np.interp(.1425, [q[0] for q in dish], [q[1] for q in dish]))), soft=.4)
    add(node, 'rim' if face > 0 else 'frame', turnz(lathe(round_profile(FACE[node], .008), 28), z=z), soft=.6)
FACE = {'front': [(.122, .055), (.112, .062), (.108, .115), (.094, .134), (.03, .138), (0, .138)], 'rear': [(.122, -.075), (.115, -.06), (.112, .0), (.088, .012), (.084, .055), (.074, .066), (0, .068)]}
tyre('front', 0); rim('front', 0, [(.118, .055), (.16, .055), (.20, .040), (.238, .0)], 1)
tyre('rear', .17); tyre('rear', -.17, 40, False); rim('rear', .17, [(.118, -.075), (.16, -.075), (.20, -.062), (.238, -.03)], -1)

# ================= the crates =================
NAMES = ['Platform', 'Frame', 'Panels', 'Header', 'Graphics', 'Lights', 'Furniture']
HOME = [(-2.3 + i * 1.53, F + .555, .10) if i < 4 else (-2.05 + (i - 4) * 2.05, F + .555 + 1.115, .10) for i in range(7)]
def crate(i):
    n = f'c{i}'; w = 1.45 if i < 4 else 1.95; h, d = 1.0, 1.88; cx, cy, cz = HOME[i]; y0 = cy - .45; o = np.array([cx, y0, cz]); rng = np.random.default_rng(i)
    U = lambda p, k: np.array([(p[0] + k * .37) / 1.6, (p[1] + p[2] * .8 + k * .21) / .8])
    def put(m, *ms, k=0): add(n, m, *[(np.asarray(q[0]) + o, q[1]) for q in ms], uv=lambda p: U(p - o, k + i))
    put('ply', box(-w/2 + .02, w/2 - .02, .02, h - .02, -d/2 + .02, d/2 - .02, .003))
    t, e = .024, .09                                     # battens round every side
    for k, (x0, x1, a0, a1) in enumerate(((-w/2, w/2, 0, e), (-w/2, w/2, h - e, h), (-w/2, -w/2 + e, e, h - e), (w/2 - e, w/2, e, h - e))): put('batten', box(x0 + .001, x1 - .001, a0 + .001, a1 - .001, d/2 - .02, d/2 - .02 + t, .003), box(x0 + .001, x1 - .001, a0 + .001, a1 - .001, -d/2 - .004, -d/2 + .02, .003), k=k)
    for k, (z0, z1, a0, a1) in enumerate(((-d/2 + .02, d/2 - .02, 0, e), (-d/2 + .02, d/2 - .02, h - e, h), (-d/2 + .02, -d/2 + e, e, h - e), (d/2 - e, d/2 - .02, e, h - e), (-e/2, e/2, e, h - e))): put('batten', box(w/2 - .02, w/2 + .004, a0 + .001, a1 - .001, z0, z1, .003), box(-w/2 - .004, -w/2 + .02, a0 + .001, a1 - .001, z0, z1, .003), k=k + 5)
    for x in (-w/2 + e/2, 0, w/2 - e/2): put('batten', box(x - e/2, x + e/2, h - .02, h + .004, -d/2 + .02, d/2 - .02, .003), k=9)
    for x in (-w/2 + .12, 0, w/2 - .12): put('batten', box(x - .05, x + .05, -.10, 0, -d/2 + .02, d/2 - .02, .004), k=11)
    fz = d/2 - .02 + t
    for x in (-w/2, w/2):
        for y in (0, h):
            g, q = (1 if x < 0 else -1), (1 if y == 0 else -1); add(n, 'steel', *[(np.asarray(m[0]) + o, m[1]) for m in (box(min(x, x + g * .11) - .002, max(x, x + g * .11) + .002, min(y, y + q * .11) - .002, max(y, y + q * .11) + .002, fz - .002, fz + .0025, 0), box(x - .0065, x + .0065, min(y, y + q * .11) - .002, max(y, y + q * .11) + .002, fz - .11, fz + .002, 0))])
            add(n, 'dark', *[(np.asarray(m[0]) + o, m[1]) for m in [turnz(lathe([(0, .002), (.007, .0015), (.008, 0)], 8), x + g * a, y + q * b_, fz + .0025) for a, b_ in ((.03, .03), (.085, .03), (.03, .085))]])
    for x in np.linspace(-w/2 + .22, w/2 - .22, 4 if i < 4 else 5):
        for y in (e/2, h - e/2): add(n, 'dark', (np.asarray((m := turnz(lathe([(0, .0012), (.006, .0008), (.007, 0)], 8), x, y, fz))[0]) + o, m[1]))
    picture(n, 'label', cx - w/2 + e, cx + w/2 - e, y0 + e, y0 + h - e, side(cz + d/2 - .0195), 1, 1)
for i in range(7): crate(i)

# ================= one strap of the curtain: hangs on it, buckled under the rail =================
add('strap', 'web', box(-.022, .022, -.10, .44, .004, .008, 0)); add('strap', 'steel', box(-.034, .034, -.035, .045, .008, .020, .004), box(-.028, .028, -.02, .075, .020, .030, .004)); add('strap', 'web', box(-.03, .03, .40, .47, .006, .012, .002)); add('strap', 'steel', box(-.02, .02, -.125, -.095, -.03, .012, .003))
