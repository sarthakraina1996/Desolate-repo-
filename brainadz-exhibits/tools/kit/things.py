# Everything soft, grown or fine on the planner's stall, modelled in Blender. python things.py <work folder> [names]
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shapes import *
bpy.ops.wm.read_factory_settings(use_empty=True)
ALL = {}
def thing(f): ALL[f.__name__] = f; return f
def rng(s): return np.random.default_rng(s)
lerp = lambda P, v: float(np.interp(v, np.linspace(0, 1, len(P)), P))
cone = lambda a, b, ra, rb, n=10: tube([a, b], 1, n, taper=lambda t: ra + (rb - ra) * t)
ball = lambda x, y, z, a, b=None, c=None, n=14: (lambda m: (m[0] * np.array([a, b or a, c or a]) + np.array([x, y, z]), m[1]))(lathe([(sin(pi*i/n), -cos(pi*i/n)) for i in range(n + 1)], n * 2))
disc = lambda r, h, n=40, k=.004: lathe(round_profile([(0, 0), (r, 0), (r, h), (0, h)], [0, k, k, 0], 2), n)

# ---- seats
@thing
def chair():
    t = Thing('chair')
    side = spline([(.232, .418), (.222, .452), (.11, .448), (-.05, .432), (-.165, .452), (-.226, .54), (-.258, .67), (-.282, .80)], 41)
    wide, up, fwd = [.205, .23, .245, .25, .25, .247, .232, .19], [0, .012, .03, .07, .15, .11, .02, -.03], [-.03, 0, 0, .02, .13, .15, .1, .055]
    def f(u, v):
        z, y = side[int(round(v * 40))]; a = abs(u); return (u * lerp(wide, v), y + lerp(up, v) * a ** 2.6, z + lerp(fwd, v) * a ** 2.4)
    shell = sub(surface(f, 11, 14, .024), 1)
    t.add('fabric', shell, soft=1.2)
    t.pen([f(u, 1) for u in np.linspace(-1, 1, 15)]).pen([f(1, v) for v in np.linspace(0, 1, 21)]).pen([f(-1, v) for v in np.linspace(0, 1, 21)]).pen([f(u, 0) for u in np.linspace(-1, 1, 9)])
    t.add('fabric', move(pillow(.40, .055, .40, .42, 5), y=.462, z=.02), soft=1.2)
    for x, z in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
        a, b = (x * .13, .425, z * .12), (x * .215, 0, z * .205 - .012); t.add('timber', cone(a, b, .0165, .0105, 10), ink=None).pen([a, b])
    t.add('black', move(rbox(.30, .018, .05, .005), y=.41), move(rbox(.05, .018, .28, .005), y=.41)); return t
@thing
def lounge():
    t = Thing('lounge'); P = [(.325, .33), (.335, .1), (.325, -.12), (.255, -.29), (0, -.345), (-.255, -.29), (-.325, -.12), (-.335, .1), (-.325, .33)]; P = spline([(x, 0, z) for x, z in P], 33)
    n = len(P); K = []
    for i in range(n): s = i / (n - 1); b = sin(pi * s) ** 1.6; e = min(1, .62 + .38 * min(1, min(i, n - 1 - i) / 2.2) ** .6); K.append((e, (.78 + .30 * b) * (.9 + .1 * e)))
    body = sweep([(x, .20, z) for x, _, z in P], [(a, b + .2) for a, b in rrect(.115, .40, .05, 3)], scale=K); t.add('fabric', sub(body, 1), soft=1.2)
    for off in (.045, -.045): t.pen([(P[i][0] * (1 + off / .34), .20 + (.2 + .185) * K[i][1], P[i][2] * (1 + off / .34)) for i in range(0, n, 2)])
    t.pen([(P[i][0] * 1.16, .22, P[i][2] * 1.16) for i in range(0, n, 2)])
    seat = move(pillow(.545, .17, .60, .30, 7, crown=.02), y=.385, z=.045); t.add('fabric', seat, soft=1.2).add('fabric', move(rbox(.54, .13, .56, .03, 3), y=.25, z=.03), soft=1)
    t.pen([(-.26, .40, .335), (.26, .40, .335)]).pen([(-.27, .19, .31), (.27, .19, .31)])
    t.add('black', disc(.21, .012, 40), lathe(round_profile([(.0, .01), (.05, .012), (.024, .05), (.024, .20), (0, .2)], [0, .03, .03, .002, 0], 4), 20), ink=.9); return t
def _sofa(name, w, n):
    t = Thing(name); d = .84; t.add('fabric', rbox(w, .17, d, .035, 3, y=.215), rbox(w, .52, .17, .05, 3, y=.44) if 0 else move(rbox(w, .50, .17, .055, 3), y=.44, z=-d/2+.085), soft=1, ink=None)
    for s in (-1, 1): t.add('fabric', move(rbox(.17, .43, d, .055, 3), x=s*(w/2-.085), y=.375), soft=1)
    k = (w - .34) / n
    for i in range(n):
        x = -w/2 + .17 + k * (i + .5); t.add('fabric', move(pillow(k - .008, .19, .68, .26, 8, crown=.018), x=x, y=.385, z=.075), move(pillow(k - .02, .40, .21, .34, 7, crown=.0), x=x, y=.615, z=-.205, rx=-.16), soft=1.2)
        t.pen([(x-k/2+.03, .47, .41), (x+k/2-.03, .47, .41)]).pen([(x+k/2, .47, .4), (x+k/2, .47, -.1)]).pen([(x-k/2+.03, .80, -.24), (x+k/2-.03, .80, -.24)])
    for x, r, c in ((-w/2 + .40, .22, 'felt'), (w/2 - .39, -.3, 'smoke')): t.add(c, move(squab(.45, .45, .17), x=x, y=.67, z=.015, rx=-.30, rz=r*.4, ry=r), soft=1.2)
    X, Z = w/2, d/2
    for y in (.30, .13): t.pen([(-X, y, Z), (X, y, Z), (X, y, -Z), (-X, y, -Z)], True)
    for s in (-1, 1): t.pen([(s*X, .59, -Z), (s*X, .59, Z), (s*X, .13, Z)]).pen([(s*(X-.17), .59, -Z+.17), (s*(X-.17), .59, Z), (s*(X-.17), .30, Z)])
    t.pen([(-X, .69, -Z), (X, .69, -Z), (X, .59, -Z+.1)]).pen([(-X+.17, .69, -Z+.17), (X-.17, .69, -Z+.17)])
    for x in (-1, 1):
        for z in (-1, 1): t.add('black', move(rbox(.05, .13, .05, .004), x=x*(X-.12), y=.065, z=z*(Z-.1)))
    return t
@thing
def sofa(): return _sofa('sofa', 2, 2)
@thing
def stool():
    t = Thing('stool'); t.add('felt', lathe(round_profile([(0, .70), (.15, .70), (.183, .722), (.18, .765), (.13, .782), (0, .776)], [0, .02, .02, .025, .06, 0], 4), 32), soft=1.2)
    arc = [(.175 * sin(a), .905, -.172 * cos(a)) for a in np.linspace(-1.15, 1.15, 15)]
    t.add('felt', sub(sweep(arc, rrect(.026, .10, .012, 2), scale=[.6, .92] + [1] * 11 + [.92, .6]), 1), soft=1.2).pen([(x, .955, z) for x, y, z in arc]).pen([(x, .855, z) for x, y, z in arc])
    for a in (-.75, .75): t.add('black', tube(spline([(.11*sin(a), .705, -.11*cos(a)), (.17*sin(a), .73, -.168*cos(a)), (.183*sin(a), .80, -.182*cos(a)), (.186*sin(a), .90, -.186*cos(a))], 9), .008, 8))
    for k in range(4): a = pi/4 + k * pi/2; p, q = (.10*sin(a), .705, .10*cos(a)), (.215*sin(a), 0, .215*cos(a)); t.add('black', cone(p, q, .0115, .0085, 8)).pen([p, q])
    R = [(.178 * sin(b), .235, .178 * cos(b)) for b in np.linspace(0, 2*pi, 33)[:-1]]; t.add('black', tube(R, .008, 8, True)).pen(R, True)
    for y in (.705, .775): t.pen([(.178 * sin(b), y, .178 * cos(b)) for b in np.linspace(0, 2*pi, 33)[:-1]], True)
    return t

# ---- plants
def leaf(L, W, droop=.6, fold=.25, nv=6, tip=1.6, wave=0, nu=3):
    V = []
    for j in range(nv + 1):
        v = j / nv; a = droop * v; w = W / 2 * max(.02, sin(pi * v ** .85) ** (1 / tip)) if 0 < v < 1 else W * .02
        for i in range(nu): u = -1 + 2 * i / (nu - 1); V.append((u * w, L * v * cos(a) * .0 + L * (sin(a) / droop if droop else v) * 0 + 0, 0)); V[-1] = (u * w * cos(fold * abs(u)), L * (v * 1.0) * -sin(a * .5) * .9 + abs(u) * w * sin(fold) + wave * sin(v * 9 + u * 2) * w * .22, L * v * cos(a * .5))
    return np.array(V), [[j*nu+i, j*nu+i+1, (j+1)*nu+i+1, (j+1)*nu+i] for j in range(nv) for i in range(nu - 1)]
def pot(t, r, h, mat='white', soil=True, foot=.8, n=40):
    t.add(mat, lathe(round_profile([(0, 0), (r * foot, 0), (r, h), (r - .014, h), (r * .93 - .014, h - .05), (0, h - .05)], [0, .012, .006, .006, 0, 0], 3), n), soft=.6)
    if soil: t.add('soil', lathe([(0, h - .035), (r - .02, h - .04)], 24))
    for y, k in ((0, r * foot), (h, r)): t.pen([(k * sin(b), y, k * cos(b)) for b in np.linspace(0, 2*pi, 33)[:-1]], True)
@thing
def ficus():
    t = Thing('ficus'); pot(t, .2, .36); R = rng(4)
    for i, (dx, dz, H) in enumerate(((.02, .01, 1.18), (-.05, -.03, .92))):
        P = spline([(dx, .3, dz), (dx + .03, .6, dz - .02), (dx - .02, .85, dz + .01), (dx * 2.2, .3 + H * .82, dz * 2)], 12); t.add('timber', tube(P, 1, 8, taper=lambda s: .013 - .007 * s), soft=1.2)
        n = 17 - i * 4
        for k in range(n):
            s = .34 + .66 * k / (n - 1); p = P[min(11, int(s * 11))]; a = k * 2.4 + i * 1.3 + R.uniform(-.3, .3); top = k / (n - 1); L = .27 - .07 * top + R.uniform(-.02, .02)
            m = leaf(L, L * .66, .9 + R.uniform(-.2, .4), .30, 6, 1.9, .5); m = move(m, rx=-(.25 + .85 * top ** 2 + R.uniform(-.1, .1))); m = move(m, z=.035); m = move(m, x=p[0], y=p[1], z=p[2], ry=a); t.add('leaf', m, keep=True, soft=1.5)
            if k % 2 == 0: e = m[0].reshape(7, 3, 3); t.pen(np.concatenate([e[:, 0], e[::-1, 2]]), True)
    return t
@thing
def palm():
    t = Thing('palm'); pot(t, .19, .34, foot=.86); R = rng(8)
    for i in range(12):
        a = i * 2.4 + R.uniform(-.2, .2); H = R.uniform(.72, 1.02) * (1 if i > 3 else 1.06); out = R.uniform(.16, .30) if i > 2 else .06
        P = spline([(0, .28, .01), (0, .28 + H * .5, out * .22), (0, .28 + H * .86, out * .7), (0, .28 + H * .93, out * 1.28)], 16); Q = [move((P, []), ry=a)[0]][0]; t.add('leaf', tube(Q, 1, 5, taper=lambda s: .0055 - .004 * s), soft=1.5); t.pen(Q[::3])
        P_, T, U, S = frames(P, up=(0, 0, 1))
        for k in range(12):
            s = .36 + .64 * k / 11; q = min(15, s * 15); j = int(q); p = P[j] + (P[min(15, j + 1)] - P[j]) * (q - j); L = (.20 * sin(pi * min(.97, .25 + .7 * k / 11)) + .045)
            for side in (-1, 1):
                d = T[j] * .75 + np.array([side, 0, 0]) * .8 + np.array([0, -.18, .1]); d /= np.linalg.norm(d); up = np.cross(d, np.cross([0, 1, .3], d)); up /= np.linalg.norm(up); w = np.cross(up, d); V, F = leaf(L, .022, .7, .2, 3, 1.2, 0, 2); V = p + V[:, :1] * w + V[:, 1:2] * up + V[:, 2:] * d; V = rot(V, 'y', a)
                t.add('leaf', (V, F), keep=True, soft=1.5)
    return t
def blades(t, n, r, H, seed, w=.055, y=.0, mat='leaf'):
    R = rng(seed)
    for i in range(n):
        a = i * 2.4; q = r * sqrt((i + .5) / n); h = H * R.uniform(.6, 1); lean = R.uniform(.02, .16); tw = R.uniform(-.8, .8); V = []; nv = 7
        for j in range(nv + 1): s = j / nv; W = w * (.55 + .7 * s) * (1 - s ** 5) * .5 + .001; c = np.array([sin(a) * (q + lean * s * s), y + h * s, cos(a) * (q + lean * s * s)]); b = a + pi/2 + tw * s; V += [c - np.array([sin(b), 0, cos(b)]) * W, c + np.array([sin(a), 0, cos(a)]) * .012, c + np.array([sin(b), 0, cos(b)]) * W]
        V = np.array(V); t.add(mat, (V, [[j*3+k, j*3+k+1, j*3+k+4, j*3+k+3] for j in range(nv) for k in (0, 1)]), keep=True, soft=1.5)
        if i % 2 == 0: e = V.reshape(-1, 3, 3); t.pen(np.concatenate([e[:, 0], e[::-1, 2]]))
@thing
def snake(): t = Thing('snake'); pot(t, .17, .38, foot=.9); blades(t, 15, .10, .82, 3, .06, .33); return t
@thing
def hedge(): # one piece of a long planter, 0.36 m
    t = Thing('hedge'); blades(t, 9, .12, .56, 6, .05); return t
@thing
def pampas(): # stems for a vase, from y = 0
    t = Thing('pampas'); R = rng(2)
    for i in range(7):
        a = i * 2.4 + .4; out = R.uniform(.07, .17); H = R.uniform(.40, .56); P = move((spline([(0, 0, 0), (0, H * .55, out * .3), (0, H, out)], 9), []), ry=a)[0]; t.add('dry', tube(P, .0016, 4), soft=1.5); t.pen(P[::2]); tip, d = P[-1], P[-1] - P[-3]; d /= np.linalg.norm(d)
        for k in range(30):
            s = k / 29; q = tip - d * .02 + d * s * .17; b = k * 2.4; u = np.cross(d, [sin(b), .2, cos(b)]); u /= np.linalg.norm(u); L = .055 * sin(pi * (.15 + .8 * s)) + .015; e = u * .55 + d; e /= np.linalg.norm(e); w = np.cross(e, u); w /= max(1e-6, np.linalg.norm(w))
            t.add('dry', (np.array([q - w * .0035, q + w * .0035, q + e * L * .6 + w * .004, q + e * L, q + e * L * .6 - w * .004]), [[0, 1, 2, 3, 4]]), keep=True, soft=1.5)
    return t
@thing
def eucalypt():
    t = Thing('eucalypt'); R = rng(7)
    for i in range(6):
        a = i * 2.4; out = R.uniform(.10, .20); H = R.uniform(.26, .42); P = move((spline([(0, 0, 0), (0, H * .5, out * .25), (0, H * .85, out * .7), (0, H, out * 1.1)], 13), []), ry=a)[0]; t.add('timber', tube(P, .0018, 4), soft=1.5); t.pen(P[::2])
        for k in range(18):
            p = P[min(12, 3 + k // 2)]; b = k * 2.4 + i; L = .042 - .012 * k / 18; m = leaf(L, L * .92, .3, .12, 3, 2.4); m = move(m, rx=-R.uniform(.1, .7)); m = move(m, x=p[0], y=p[1], z=p[2], ry=b); t.add('leaf2', m, keep=True, soft=1.5)
    return t

# ---- people, plain figures that only show the scale
def human(name, h, pose, dress=None, hair='short', extra=None):
    t = Thing(name); s = h / 1.75; M = []
    prof = [(.90, .155, .105), (1.0, .15, .10), (1.1, .135, .092), (1.22, .15, .104), (1.34, .168, .108), (1.42, .172, .094), (1.465, .12, .075), (1.50, .055, .052)] if dress is None else [(.90, .165, .11), (1.0, .148, .102), (1.1, .118, .086), (1.22, .133, .105), (1.34, .15, .104), (1.42, .155, .086), (1.465, .105, .068), (1.50, .048, .046)]
    base = [(.845, .17, .115)] + prof if dress is None else [(.62, .175, .15), (.76, .172, .135)] + prof
    M.append(sweep([(0, y, 0) for y, _, _ in base], circle(1, 20), up=(0, 0, 1), scale=[(a, b) for _, a, b in base]))
    kl = pose.get('legs', ((0, 0), (0, 0)))
    for i, sx in enumerate((-1, 1)):
        fz, kn = kl[i]; hip, knee, ank = (sx * .085, .90, 0), (sx * .098, .49, .025 + fz * .5 + kn), (sx * .105, .085, fz - .02); r = (.088, .066, .056) if dress is None else (.075, .05, .034)
        M.append(tube(spline([hip, knee, ank], 9), 1, 14, taper=lambda u, r=r: float(np.interp(u, (0, .5, 1), r)))); foot = pillow(.092, .085, .265, .36, 5); foot[0][:, 1] = np.where(foot[0][:, 1] < 0, foot[0][:, 1] * .7, foot[0][:, 1]) ; M.append(move(foot, x=ank[0], y=.035, z=fz + .045, ry=sx * .14))
    for (sx, (el, wr)) in zip((-1, 1), pose['arms']):
        sh = np.array([sx * .178, 1.405, 0.]); r = (.054, .044, .033); M.append(tube(spline([sh + [-sx * .03, .012, 0], el, wr], 11), 1, 12, taper=lambda u, r=r: float(np.interp(u, (0, .5, 1), r)))); d = np.array(wr) - np.array(el); d /= np.linalg.norm(d); c = np.array(wr) + d * .055; M.append(move(ball(0, 0, 0, .034, .068, .022, 8), rx=atan2(d[2], -d[1]) * -1 if 0 else 0, x=c[0], y=c[1], z=c[2])) if abs(d[1]) > .7 else M.append(ball(*c, .036, .026, .062, 8))
    M += [tube([(0, 1.46, -.005), (0, 1.60, .012)], .05 if dress is None else .043, 14), ball(0, 1.655, .012, .073, .104, .088), ball(0, 1.60, .035, .052, .058, .058)]
    M += {'short': [ball(0, 1.683, -.006, .082, .088, .094)], 'bob': [ball(0, 1.672, -.016, .09, .103, .094), ball(0, 1.585, -.05, .078, .07, .05)], 'bun': [ball(0, 1.682, -.006, .08, .088, .092), ball(0, 1.72, -.10, .042, .042, .04)]}[hair]
    V, F = fuse(join(*M), .0125, 9, 5200); V = V * s; V[:, 1] -= V[:, 1].min(); t.add('figure', (V, F), soft=1.6)
    for m, g in (extra or []): t.add(m, (g[0] * s, g[1]), ink=.6)
    # outline for the drawing: front silhouette
    o = []
    for y in np.linspace(.03, h - .02, 60): q = V[np.abs(V[:, 1] - y) < .016]; o.append((q[:, 0].min(), q[:, 0].max(), y)) if len(q) else None
    t.pen([(a, y, 0) for a, _, y in o] + [(b, y, 0) for _, b, y in o[::-1]], True); return t
@thing
def man1(): return human('man1', 1.78, dict(legs=((.03, 0), (-.04, .01)), arms=(((-.255, 1.14, -.05), (-.17, .93, .075)), ((.25, 1.13, -.02), (.262, .87, .05)))))
@thing
def woman1(): return human('woman1', 1.68, dict(legs=((-.03, 0), (.05, .01)), arms=(((-.222, 1.13, .0), (-.07, 1.10, .20)), ((.222, 1.13, .0), (.07, 1.08, .21)))), 'skirt', 'bob', [('ink', move(rbox(.19, .008, .26, .003), x=0, y=1.135, z=.25, rx=.35))])
@thing
def man2(): return human('man2', 1.82, dict(legs=((.06, 0), (-.05, 0)), arms=(((-.25, 1.13, -.02), (-.262, .87, .05)), ((.262, 1.16, .03), (.23, 1.17, .29)))))
@thing
def woman2(): return human('woman2', 1.7, dict(legs=((.0, .02), (-.02, 0)), arms=(((-.225, 1.12, -.02), (-.235, .87, .05)), ((.24, 1.12, -.05), (.16, .95, .06)))), None, 'bun')

# ---- products
@thing
def gear():
    t = Thing('gear'); N = 22; P = []
    for k in range(N):
        for a, r in ((.0, .143), (.16, .146), (.30, .171), (.52, .171), (.66, .146), (.82, .143)): b = (k + a) / N * 2 * pi; P.append((r * cos(b), r * sin(b)))
    def plate(P, hole, w, n=48):
        # a ring of any outline with a round hole
        m = len(P); H = [(hole * cos(2*pi*i/m), hole * sin(2*pi*i/m)) for i in range(m)]; V = [(x, y, z) for z in (-w/2, w/2) for Q in (P, H) for x, y in Q]; F = []
        for i in range(m): j = (i + 1) % m; F += [[2*m+i, 2*m+j, 3*m+j, 3*m+i], [j, i, m+i, m+j], [i, j, 2*m+j, 2*m+i], [m+j, m+i, 3*m+i, 3*m+j]]
        return np.array(V, float), F
    rim = plate(P, .118, .056); rim = modify(turned(rim), [('BEVEL', dict(width=.0022, segments=1, limit_method='ANGLE', angle_limit=.9))]); web = move(lathe(round_profile([(.122, -.008), (.122, .008), (.05, .008), (.05, .036), (.026, .036), (.026, -.036), (.05, -.036), (.05, -.008), (.122, -.008)], .003, 2), 40), rx=pi/2)
    tilt = lambda m: move(m, y=.186, ry=-.5); t.add('steel', tilt(rim), soft=.45, ink=.8).add('metal', tilt(web), soft=.5, ink=.8)
    for k in range(6): a = k * pi / 3; t.add('ink', tilt(move(lathe([(0, 0), (.017, 0), (.017, .0005), (0, .0005)], 18), rx=pi/2, x=.086 * cos(a), y=.086 * sin(a), z=.0082)), tilt(move(lathe([(0, 0), (.017, 0), (.017, .0005), (0, .0005)], 18), rx=pi/2, x=.086 * cos(a), y=.086 * sin(a), z=-.0087)))
    t.add('black', move(rbox(.17, .018, .11, .004), y=.009, ry=-.5), ink=.6); return t
@thing
def valve():
    t = Thing('valve'); Z = lambda m, z=0: move(m, rx=pi/2, y=.135, z=z)
    for z in (-.115, .095): t.add('steel', Z(lathe(round_profile([(.045, 0), (.088, 0), (.088, .02), (.045, .02), (.045, 0)], [0, .003, .003, 0, 0], 2), 40), z + .02 if 0 else z), ink=.8)
    for z in (-.105, .105):
        for k in range(8): a = k * pi / 4 + pi / 8; t.add('metal', move(lathe(round_profile([(0, -.017), (.0085, -.017), (.0085, .017), (0, .017)], [0, .002, .002, 0], 1), 6), rx=pi/2, x=.070 * cos(a), y=.135 + .070 * sin(a), z=z))
    t.add('metal', Z(lathe(round_profile([(.05, -.1), (.05, -.075), (.082, -.03), (.082, .03), (.05, .075), (.05, .1)], [0, .02, .03, .03, .02, 0], 5), 40)), soft=1).add('ink', Z(lathe([(0, .1005), (.046, .1005)], 28)), Z(lathe([(0, -.1005), (.046, -.1005)], 28)), keep=True)
    t.add('steel', move(lathe(round_profile([(0, 0), (.046, 0), (.046, .03), (.062, .03), (.062, .046), (.03, .05), (.022, .10), (.014, .10), (.012, .165), (0, .165)], [0, 0, .004, .003, .003, .01, .006, .003, .002, 0], 3), 32), y=.195), ink=.9)
    R = [(.082 * sin(b), .345, .082 * cos(b)) for b in np.linspace(0, 2*pi, 41)[:-1]]; t.add('accent', tube(R, .0098, 10, True), move(lathe(round_profile([(0, -.012), (.02, -.012), (.02, .014), (0, .014)], [0, .004, .004, 0], 2), 20), y=.345)).pen(R, True)
    for k in range(3): a = k * 2 * pi / 3; t.add('accent', cone((.012 * sin(a), .345, .012 * cos(a)), (.08 * sin(a), .345, .08 * cos(a)), .0085, .006, 8))
    t.add('black', move(rbox(.12, .052, .10, .005), y=.026), ink=.6); return t
@thing
def bearing():
    t = Thing('bearing'); tilt = lambda m: move(move(m, rx=pi/2), y=.175, ry=.55); g = lambda c, r, w: [(c[0] + r * cos(a), c[1] + r * sin(a)) for a in np.linspace(*w, 9)]
    outer = [(.155, -.03), (.155, .03), (.122, .03), *g((.1, 0), .028, (.62, -.62)), (.122, -.03), (.155, -.03)]; inner = [(.05, -.03), (.078, -.03), *g((.1, 0), .028, (-pi+.62+0, -pi-.62)), (.078, .03), (.05, .03), (.05, -.03)]
    for P in (outer, inner): t.add('steel', tilt(lathe(round_profile(P, .003, 1), 48)), soft=.5, ink=.8)
    for k in range(11): a = k / 11 * 2 * pi; t.add('steel', tilt(ball(.1 * sin(a), 0, .1 * cos(a), .0235, n=7)), soft=1.5)
    for s in (-1, 1): t.add('brass', tilt(lathe([(.09, s*.0155), (.11, s*.0155), (.11, s*.0185), (.09, s*.0185), (.09, s*.0155)], 48)))
    t.add('black', move(rbox(.15, .024, .09, .005), y=.012, ry=.55), ink=.6); return t
@thing
def phones():
    t = Thing('phones'); H = .17; band = [(H * .47 * sin(a), .175 + H * .52 * cos(a), 0) for a in np.linspace(-1.75, 1.75, 25)]
    t.add('dark', sweep(band, rrect(.008, .034, .0035, 2), up=(0, 0, 1)), soft=.9).add('fabric', sweep([(x * .92, .175 + (y - .175) * .92, 0) for x, y, z in band[6:19]], rrect(.014, .03, .006, 2), up=(0, 0, 1)), soft=1.2).pen([(x, y, .017) for x, y, z in band]).pen([(x, y, -.017) for x, y, z in band])
    for s in (-1, 1):
        cup = move(lathe(round_profile([(0, 0), (.040, 0), (.042, .014), (.034, .028), (0, .03)], [0, .006, .008, .01, 0], 3), 32), rz=-s*pi/2, x=s*.072, y=.115); pad = move(lathe(round_profile([(.018, 0), (.041, 0), (.041, .02), (.018, .02), (.018, 0)], .009, 4), 32), rz=s*pi/2, x=s*.074, y=.115); t.add('dark', cup, soft=.9).add('smoke', pad, soft=1.2).add('accent', move(lathe([(0, .031), (.014, .031)], 24), rz=-s*pi/2, x=s*.0715, y=.115), keep=True)
        t.pen([(s*.10, .115 + .04 * cos(b), .04 * sin(b)) for b in np.linspace(0, 2*pi, 25)[:-1]], True)
    # a stand to hang them on
    t.add('oak', lathe(round_profile([(0, 0), (.07, 0), (.07, .016), (0, .016)], [0, .004, .004, 0], 2), 36), move(rbox(.022, .235, .022, .004), y=.13), move(rbox(.05, .014, .05, .005), y=.252), ink=.7); return t
@thing
def bottles():
    t = Thing('bottles')
    for x, z, k, mat, cap in ((-.085, .0, 1, 'accent', 'steel'), (.01, .025, .78, 'white', 'brass'), (.09, -.015, .92, 'dark', 'steel')):
        b = lathe(round_profile([(0, 0), (.034, 0), (.034, .125), (.013, .15), (.013, .163), (0, .163)], [0, .005, .02, .01, .001, 0], 4), 32); c = lathe(round_profile([(0, .16), (.0165, .16), (.0165, .205), (0, .205)], [0, .002, .003, 0], 2), 28); t.add(mat, move(b, x=x, z=z, s=k), soft=.7).add(cap, move(c, x=x, z=z, s=k), ink=.8); t.add('paper', move(lathe([(.0344, .035), (.0344, .095)], 32), x=x, z=z, s=k), keep=True)
        for y in (0, .12): t.pen([(x + k * .034 * sin(q), k * y, z + k * .034 * cos(q)) for q in np.linspace(0, 2*pi, 21)[:-1]], True)
    return t

# ---- things for a desk
@thing
def laptop():
    t = Thing('laptop'); t.add('metal', rbox(.32, .013, .22, .005, 3, y=.0085), soft=.6, ink=.6).add('ink', move(rbox(.275, .001, .095, .0004, 1), y=.0153, z=-.035)).add('dark', move(rbox(.10, .001, .06, .0004, 1), y=.0153, z=.06)); L = lambda m: move(move(m, y=.105), rx=-.28, y=.013, z=-.108)
    t.add('metal', L(rbox(.32, .21, .006, .0028, 2)), soft=.6, ink=.6).add('ink', L(move(rbox(.312, .20, .001, .0004, 1), z=.0032))); return t # the page adds the screen
@thing
def cups():
    t = Thing('cups')
    for x, z, a in ((-.06, .02, .6), (.065, -.02, 2.4)):
        s = lathe(round_profile([(0, 0), (.026, 0), (.062, .011), (.062, .014), (.024, .006), (0, .006)], [0, .004, .002, .002, .006, 0], 2), 32); c = lathe(round_profile([(0, .006), (.018, .006), (.036, .035), (.038, .062), (.035, .062), (.032, .035), (.014, .012), (0, .012)], [0, .004, .012, .002, .002, .012, .004, 0], 3), 32); h = tube(spline([(0, .052, .034), (0, .054, .055), (0, .035, .058), (0, .024, .033)], 11), .0038, 8)
        t.add('white', move(s, x=x, z=z), move(c, x=x, z=z), move(h, x=x, z=z, ry=a), soft=.8).add('soil', move(lathe([(0, .053), (.0345, .053)], 24), x=x, z=z), keep=True)
        for r, y in ((.062, .013), (.038, .062)): t.pen([(x + r * sin(q), y, z + r * cos(q)) for q in np.linspace(0, 2*pi, 21)[:-1]], True)
    return t
@thing
def carafe():
    t = Thing('carafe'); t.add('oak', rbox(.36, .014, .20, .005, 2, y=.007), ink=.6)
    P = round_profile([(0, .015), (.046, .015), (.05, .10), (.022, .19), (.024, .255), (.021, .255), (.019, .19), (.046, .10), (.043, .02), (0, .02)], [0, .008, .04, .03, .002, .002, .03, .04, .006, 0], 4); t.add('glass', move(lathe(P, 32), x=-.09), soft=.9, ink=None).add('frost', move(lathe(round_profile([(0, .0205), (.042, .0205), (.0455, .10), (.033, .15), (0, .15)], [0, .006, .03, .001, 0], 3), 28), x=-.09), soft=.9).add('oak', move(lathe(round_profile([(0, .245), (.0205, .245), (.026, .262), (.026, .283), (0, .283)], [0, 0, .003, .004, 0], 2), 24), x=-.09))
    for x, z in ((.045, .03), (.125, -.025)): t.add('glass', move(lathe(round_profile([(0, .015), (.029, .015), (.033, .105), (.031, .105), (.027, .024), (0, .024)], [0, .004, .001, .001, .004, 0], 2), 28), x=x, z=z), soft=.8)
    for x, z, r, y in ((-.09, 0, .05, .1), (-.09, 0, .023, .255), (.045, .03, .033, .105), (.125, -.025, .033, .105)): t.pen([(x + r * sin(q), y, z + r * cos(q)) for q in np.linspace(0, 2*pi, 21)[:-1]], True)
    return t
@thing
def vase():
    t = Thing('vase'); P = round_profile([(0, 0), (.045, 0), (.082, .085), (.06, .165), (.026, .205), (.032, .235), (.027, .235), (.021, .205), (.05, .16), (0, .15)], [0, .01, .06, .05, .02, .003, .003, .01, .02, 0], 6); t.add('clay', lathe(P, 40), soft=1)
    for r, y in ((.045, 0), (.079, .09), (.032, .235)): t.pen([(r * sin(q), y, r * cos(q)) for q in np.linspace(0, 2*pi, 25)[:-1]], True)
    return t
@thing
def bowl():
    t = Thing('bowl'); t.add('white', lathe(round_profile([(0, 0), (.05, 0), (.12, .05), (.132, .085), (.126, .085), (.112, .054), (.045, .012), (0, .012)], [0, .008, .03, .002, .002, .03, .01, 0], 4), 40), soft=1); R = rng(5)
    for i in range(34): r = .10 * sqrt(R.uniform(0, 1)); a = i * 2.4; y = .040 + .035 * (1 - (r / .1) ** 2) * R.uniform(.5, 1) + .022 * (r / .1); t.add(('accent', 'brass', 'white', 'accent')[i % 4], move(pillow(.034, .016, .021, .4, 2), x=r * sin(a), y=y, z=r * cos(a), ry=R.uniform(0, 6), rx=R.uniform(-.6, .6)), soft=1.2)
    for r, y in ((.05, 0), (.132, .085)): t.pen([(r * sin(q), y, r * cos(q)) for q in np.linspace(0, 2*pi, 25)[:-1]], True)
    return t
@thing
def cushion(): t = Thing('cushion'); t.add('felt', move(squab(.42, .42, .17, 15), y=.215, rx=-.32), soft=1.3); a = move((np.array([(-.2, -.2, 0), (.2, -.2, 0), (.2, .2, 0), (-.2, .2, 0)]), []), y=.215, rx=-.32)[0]; t.pen(a, True); return t

# ---- lamps; the light itself is added by the page
@thing
def track(): # hangs from its pivot at the origin and points down
    t = Thing('track'); body = lathe(round_profile([(0, .115), (.034, .115), (.038, -.055), (.031, -.055), (.029, -.03), (0, -.03)], [0, .008, .002, .002, 0, 0], 3), 32); t.add('black', body, soft=.6, ink=.9)
    for i in range(5): t.add('black', move(lathe([(.034, 0), (.0405, 0), (.0405, .0035), (.034, .0035)], 28), y=.066 + i * .009))
    t.add('bulb', lathe([(0, -.0302), (.0288, -.0302)], 28), keep=True); return t
@thing
def dome(): # y = 0 is the rim
    t = Thing('dome'); P = round_profile([(.21, 0), (.19, .085), (.10, .155), (.022, .172), (.022, .21), (0, .21)], [0, .06, .05, .01, .003, 0], 6); Q = [(r - .004, y - .003) for r, y in P[:-8]]
    t.add('black', lathe(P, 48), soft=1).add('brass', lathe([(.0, .1665), (.05, .161), (.10, .149), (.187, .083), (.2065, .0)], 48), keep=True, soft=1.2).add('bulb', ball(0, .075, 0, .043, n=10), soft=1.5)
    for r, y in ((.21, 0), (.10, .152), (.022, .21)): t.pen([(r * sin(q), y, r * cos(q)) for q in np.linspace(0, 2*pi, 33)[:-1]], True)
    return t
@thing
def mushroom(): # table lamp
    t = Thing('mushroom'); t.add('brass', lathe(round_profile([(0, 0), (.075, 0), (.075, .012), (.012, .018), (.0085, .26), (0, .26)], [0, .004, .004, .008, .001, 0], 3), 36), soft=.7).add('linen', lathe(round_profile([(.135, .235), (.115, .31), (.05, .352), (0, .358)], [0, .04, .03, 0], 5), 40), soft=1).add('bulb', ball(0, .275, 0, .026, n=8), soft=1.5)
    for r, y in ((.075, 0), (.135, .235), (.07, .345)): t.pen([(r * sin(q), y, r * cos(q)) for q in np.linspace(0, 2*pi, 29)[:-1]], True)
    return t.pen([(0, .012, 0), (0, .235, 0)])
@thing
def picture(): # a small arm that stands beside a product and leans over it; the head is over (0, .5, 0)
    t = Thing('picture'); t.add('black', move(disc(.05, .014, 32, .003), z=-.17), ink=.9); P = spline([(0, .014, -.17), (0, .30, -.17), (0, .455, -.155), (0, .52, -.09), (0, .528, -.02)], 21); t.add('black', tube(P, .0052, 8), soft=1.2).pen(P[::2])
    t.add('black', move(lathe(round_profile([(0, .03), (.026, .03), (.032, -.022), (.027, -.022), (.025, -.008), (0, -.008)], [0, .006, .002, .002, 0, 0], 2), 28), y=.512, z=.004), soft=.6, ink=.9).add('bulb', move(lathe([(0, -.0082), (.0246, -.0082)], 24), y=.512, z=.004), keep=True); return t
@thing
def arc(): # floor lamp: a bow over a seat; the shade is over (0, 1.62, .55)
    t = Thing('arc'); t.add('dark', move(disc(.16, .04, 40, .006), z=-.45), ink=.9); P = spline([(0, .04, -.45), (0, .9, -.45), (0, 1.55, -.32), (0, 1.93, .06), (0, 1.91, .40), (0, 1.80, .55)], 33); t.add('brass', tube(P, .009, 10), soft=1.2).pen(P[::2])
    t.add('linen', move(lathe(round_profile([(.15, 0), (.13, .10), (.055, .155), (0, .16)], [0, .04, .03, 0], 5), 40), y=1.63, z=.55), soft=1).add('bulb', move(ball(0, .05, 0, .034, n=9), y=1.63, z=.55), soft=1.5).add('brass', move(lathe(round_profile([(0, .155), (.02, .155), (.02, .185), (0, .185)], [0, .003, .003, 0], 2), 20), y=1.63, z=.55))
    for r, y in ((.15, 1.63), (.07, 1.77)): t.pen([(r * sin(q), y, .55 + r * cos(q)) for q in np.linspace(0, 2*pi, 29)[:-1]], True)
    return t
@thing
def puck(): # uplighter on the floor
    t = Thing('puck'); t.add('black', lathe(round_profile([(0, 0), (.075, 0), (.075, .12), (.064, .12), (.06, .10), (0, .10)], [0, .004, .005, .002, 0, 0], 3), 36), ink=.9).add('bulb', lathe([(0, .1005), (.0595, .1005)], 32), keep=True); return t

cube = lambda w, h, d: (np.array([(x * w / 2, y * h / 2, z * d / 2) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float), [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]])
def prism(P, x0, x1): # a side shape (z, y) made as wide as x0 to x1
    n = len(P); return np.array([(x, y, z) for x in (x0, x1) for z, y in P], float), [list(range(n)), list(range(n, 2*n))[::-1]] + [[i, (i+1) % n, n + (i+1) % n, n + i] for i in range(n)]
@thing
def mill(): # a machining centre: 2.2 x 1 m, 1.8 m high, door open to the left half
    t = Thing('mill'); B = lambda mat, x0, x1, y0, y1, z0, z1, r=.014, seg=2, ink=.6: t.add(mat, move(rbox(x1-x0, y1-y0, z1-z0, r, seg) if ink or seg > 1 else cube(x1-x0, y1-y0, z1-z0), x=(x0+x1)/2, y=(y0+y1)/2, z=(z0+z1)/2), soft=.5, ink=ink)
    for x in (-.95, -.32, .32, .95):
        for z in (-.38, .38): t.add('metal', move(lathe([(0, 0), (.045, 0), (.045, .012), (.016, .018), (.016, .06), (0, .06)], 16), x=x, z=z))
    B('dark', -1.06, 1.06, .05, .17, -.46, .46); g = .004
    for a, b in ((-1.1, -.37), (-.37, .36), (.36, 1.1)): B('white', a + g, b - g, .15, .70, -.5, .5) # covers below
    B('accent', -1.102, 1.102, .70, .735, -.502, .503, .004, 1)
    B('white', -1.1, -.80, .74, 1.60, -.5, .5); B('white', .34, 1.1, .74, 1.60, -.5, .5) # beside the door
    side = round_profile([(-.5, 1.60), (.5, 1.60), (.5, 1.66), (.40, 1.80), (-.5, 1.80), (-.5, 1.60)], [0, .004, .03, .04, .012, 0], 4)[:-1]; t.add('white', prism(side, -1.1, 1.1), soft=.5, ink=.6); t.add('accent', prism([(.499, 1.605), (.5055, 1.605), (.5055, 1.662), (.499, 1.662)], -1.1, .34), soft=.3)
    B('dark', -.80, .34, .74, 1.60, -.5, -.44, .004, 1, None); B('dark', -.80, .34, .70, .80, -.44, .44, .004, 1, None)
    # inside: table with slots, a vice with a part in it, the spindle
    for i in range(4): B('steel', -.66, .20, .92, .965, -.24 + i * .115, -.135 + i * .115, .003, 1, None)
    B('metal', -.66, .20, .80, .925, -.24, .21, .006, 1, None); B('metal', -.36, -.10, .965, 1.02, -.09, .09, .005, 2, None); B('dark', -.36, -.31, 1.02, 1.07, -.09, .09, .004, 1, None); B('dark', -.15, -.10, 1.02, 1.07, -.09, .09, .004, 1, None)
    t.add('steel', move(lathe(round_profile([(0, 0), (.078, 0), (.078, .03), (.05, .045), (.05, .075), (.026, .08), (.026, .05), (0, .05)], [0, .003, .004, .006, .003, .002, .004, 0], 2), 32), x=-.23, y=1.03), soft=.6)
    B('white', -.38, -.08, 1.36, 1.62, -.42, .10, .02); t.add('steel', move(lathe(round_profile([(0, .36), (.085, .36), (.085, .27), (.06, .25), (.06, .20), (.034, .17), (.034, .12), (.011, .115), (.011, 0), (0, 0)], [0, 0, .006, .004, .004, .006, .003, .002, .001, 0], 2), 32), x=-.23, y=1.125, z=-.02), soft=.6)
    for i in range(3): t.add('black', tube(spline([(-.38 + i * .03, 1.50, -.2), (-.50 + i * .02, 1.44 - i * .02, -.25), (-.62, 1.56, -.34)], 11), .009, 7), soft=1.2)
    # two sliding doors
    def door(a, b, z):
        for q in ((a, a + .055, .745, 1.595), (b - .055, b, .745, 1.595), (a + .05, b - .05, .745, .81), (a + .05, b - .05, 1.53, 1.595)): B('dark', *q, z, z + .028, .006, 2, None)
        for q in ((a, .745, b, 1.595), (a + .055, .81, b - .055, 1.53)): t.pen([(q[0], q[1], z + .028), (q[2], q[1], z + .028), (q[2], q[3], z + .028), (q[0], q[3], z + .028)], True)
    door(-.80, -.21, .470); door(-.25, .34, .502)
    H = spline([(-.185, .92, .53), (-.185, .925, .575), (-.185, .98, .585), (-.185, 1.36, .585), (-.185, 1.415, .575), (-.185, 1.42, .53)], 25); t.add('steel', tube(H, .011, 10), soft=1.2).pen(H[::3])
    # the control panel: x .52 to .96, turned a little to the operator
    C = lambda m: move(move(m, rx=-.16), x=.74, y=1.20, z=.575); t.add('dark', C(rbox(.46, .66, .075, .016, 3)), soft=.6, ink=.6).add('black', C(move(rbox(.36, .25, .004, .001, 1), y=.165, z=.038))).add('metal', C(move(rbox(.40, .27, .004, .0015, 1), y=-.145, z=.038)))
    for j in range(5):
        for i in range(8): t.add('black' if (i + j) % 7 else 'accent', C(move(cube(.026, .024, .010), x=-.165 + i * .034 + (i > 4) * .02, y=-.05 - j * .035, z=.043)))
    t.add('brass', C(move(lathe([(0, 0), (.032, 0), (.032, .004), (0, .004)], 24), rx=pi/2, x=.155, y=-.245, z=.039))).add('accent', C(move(lathe(round_profile([(0, .024), (.024, .024), (.022, .012), (.012, .010), (.012, 0), (0, 0)], [0, .005, .003, .002, 0, 0], 2), 24), rx=pi/2, x=.155, y=-.245, z=.04))).add('steel', C(move(lathe(round_profile([(0, .02), (.030, .02), (.030, 0), (0, 0)], [0, .003, 0, 0], 2), 28), rx=pi/2, x=-.13, y=-.245, z=.04)))
    # air vents, name rail, lamp on top
    for x in (-.73, .73):
        for i in range(7): B('dark', x - .22, x + .22, .26 + i * .034, .272 + i * .034, .497, .503, .0025, 1, None)
    for i in range(9): B('dark', 1.097, 1.103, .95 + i * .045, .968 + i * .045, -.3, .1, .0025, 1, None)
    t.add('metal', move(lathe([(0, 0), (.03, 0), (.03, .01), (.012, .014), (.012, .09), (0, .09)], 16), x=.92, y=1.80, z=-.30))
    for i, m in enumerate(('leaf', 'brass', 'accent')): t.add(m, move(lathe(round_profile([(0, 0), (.027, 0), (.027, .062), (0, .062)], [0, .004, .004, 0], 2), 20), x=.92, y=1.887 + i * .064, z=-.30))
    return t
@thing
def espresso(): # two groups, cups on top, and the grinder beside it
    t = Thing('espresso'); W = .30
    P = round_profile([(-.20, .03), (.17, .03), (.205, .06), (.19, .095), (.03, .115), (.0, .16), (.0, .27), (.05, .315), (.185, .33), (.20, .37), (.17, .425), (-.20, .425), (-.20, .03)], [0, .02, .015, .015, .04, .04, .04, .04, .015, .03, .03, .03, 0], 4)[:-1]
    for s in (-1, 1): t.add('accent', prism(P, s * W - .009, s * W + .009), soft=.5, ink=.7)
    R = lambda mat, x0, x1, y0, y1, z0, z1, r=.008, seg=2, ink=.6: t.add(mat, move(rbox(x1-x0, y1-y0, z1-z0, r, seg) if ink or seg > 1 else cube(x1-x0, y1-y0, z1-z0), x=(x0+x1)/2, y=(y0+y1)/2, z=(z0+z1)/2), soft=.6, ink=ink)
    R('steel', -W + .01, W - .01, .10, .40, -.19, -.012, .012, 3); R('steel', -W + .01, W - .01, .322, .405, -.19, .17, .02, 3); R('black', -W + .01, W - .01, .035, .085, -.19, .175, .008)
    for i in range(16): R('steel', -.275 + i * .0355, -.258 + i * .0355, .085, .0895, -.0, .16, .0015, 1, None)
    for x in (-.27, .27):
        for z in (-.15, .14): t.add('black', move(lathe([(0, 0), (.018, 0), (.014, .036), (0, .036)], 14), x=x, z=z))
    for x in (-.135, .135):
        t.add('steel', move(lathe(round_profile([(0, 0), (.036, 0), (.036, .03), (.044, .035), (.044, .085), (0, .085)], [0, .003, 0, .004, .004, 0], 1), 24), x=x, y=.245, z=.09), soft=.6).add('steel', move(lathe(round_profile([(0, 0), (.028, 0), (.034, .012), (.034, .034), (0, .034)], [0, .003, .003, .002, 0], 1), 22), x=x, y=.212, z=.09), soft=.6)
        t.add('black', tube(spline([(x, .228, .122), (x, .226, .16), (x, .215, .225), (x, .208, .262)], 9), .0135, 8, taper=lambda u: .6 + .55 * u), soft=1.2)
        for q in (-1, 1): t.add('steel', tube(spline([(x, .214, .09), (x + q * .012, .204, .09), (x + q * .014, .188, .09)], 7), .0052, 8), soft=1.2)
        c = lathe(round_profile([(0, 0), (.018, 0), (.030, .02), (.033, .052), (.030, .052), (.026, .02), (0, .008)], [0, 0, .006, 0, 0, .006, 0], 2), 16); t.add('white', move(c, x=x, y=.09, z=.09), soft=.8)
        t.add('white', move(lathe([(0, 0), (.022, 0), (.022, .004), (0, .004)], 24), rx=pi/2, x=x * .25, y=.365, z=.172)).add('black', move(lathe(round_profile([(0, 0), (.017, 0), (.015, .02), (0, .02)], [0, 0, .004, 0], 2), 18), rx=pi/2, x=x * 1.75, y=.365, z=.172))
    for s in (-1, 1): w = spline([(s * .262, .33, .13), (s * .268, .27, .165), (s * .262, .18, .175), (s * .25, .125, .18)], 15); t.add('steel', tube(w, .0048, 8), soft=1.2).pen(w[::3])
    rail = [(-.27, .445, .14), (.27, .445, .14), (.27, .445, -.17), (-.27, .445, -.17)]; t.add('steel', *[tube([a, b], .004, 7) for a, b in zip(rail, rail[1:] + rail[:1])], *[tube([(x, .40, z), (x, .445, z)], .0035, 7) for x, _, z in rail], soft=1.2)
    cup = lathe(round_profile([(.035, 0), (.030, .042), (.016, .058), (0, .058)], [0, .008, .004, 0], 2), 14)
    for i in range(6):
        for j in range(1 + i % 2, 3): t.add('white', move(cup, x=-.215 + i * .086, y=.405, z=-.115 + j * .092), soft=.8)
    G = .47; R('black', G - .085, G + .085, 0, .03, -.13, .13, .01); R('black', G - .062, G + .062, .03, .30, -.12, .035, .022, 3); R('steel', G - .03, G + .03, .15, .175, .03, .10, .006); t.add('steel', move(lathe(round_profile([(0, 0), (.022, 0), (.034, .05), (0, .05)], [0, .003, .003, 0], 2), 22), x=G, y=.175, z=.055))
    t.add('glass', move(lathe(round_profile([(.040, .30), (.088, .40), (.088, .465), (.084, .465), (.084, .40), (.036, .30)], [0, .02, .001, .001, .02, 0], 3), 28), x=G, z=-.04), soft=.9).add('soil', move(lathe(round_profile([(.036, .302), (.076, .39), (.05, .405), (0, .41)], [0, .008, .01, 0], 3), 24), x=G, z=-.04), soft=.9).add('black', move(lathe(round_profile([(0, .464), (.09, .464), (.09, .476), (0, .48)], [0, .003, .003, 0], 2), 28), x=G, z=-.04))
    return t

if __name__ == '__main__':
    out = sys.argv[1]; names = sys.argv[2:] or list(ALL)
    for n in names:
        t = ALL[n](); d = {}
        for i, (mat, (V, F), soft, ink) in enumerate(t.parts): d[f'v{i}'] = V; d[f'f{i}'] = np.array([q for f in F for q in [len(f), *f]], int)
        np.savez(f'{out}/{n}.npz', pens=np.array(t.pens) if t.pens else np.zeros((0, 6)), meta=np.array([(m, str(s), str(k)) for m, _, s, k in t.parts]), **d); print(n, sum(len(f) - 2 for _, (V, F), _, _ in t.parts for f in F), 'triangles', flush=True)
