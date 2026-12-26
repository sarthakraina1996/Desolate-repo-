# The truck as Blender objects, and the daylight it stands in.
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from model import *
from mathutils import Matrix
import mathutils
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
Y2Z = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)                 # page -> Blender
OTHER = {'glass': ((.012, .016, .02), .05, 0, 1), 'clear': ((.9, .93, .95), .04, 0, 1), 'lampW': ((.85, .86, .88), .2, 0, 1), 'lampA': MAT['amber'], 'lampR': MAT['red'], 'plate': MAT['yellow'], 'badge': MAT['white'], 'sign': MAT['white'], 'ply': ((.62, .47, .30), .75, 0, 0), 'batten': MAT['pine'], 'label': ((.62, .47, .30), .75, 0, 0), 'ground': ((.78, .79, .80), .9, 0, 0)}
def material(n):
    if n in bpy.data.materials: return bpy.data.materials[n]
    m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; c, r, me, co = {**MAT, **OTHER}[n]; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = me; b.inputs['Coat Weight'].default_value = co
    if n in ('glass', 'clear', 'sign', 'badge'): b.inputs['Alpha'].default_value = {'glass': .82, 'clear': .15}.get(n, 0) # the printed signs must not shade the paint under them
    return m
def corners(V, Q, soft, true=None):
    """corner normals: faces that meet at a flat angle share theirs, large faces count more"""
    N = []; A = []
    for q in Q: p = V[q]; n = sum((np.cross(p[i] - p[0], p[i+1] - p[0]) for i in range(1, len(q) - 1)), np.zeros(3)); a = np.linalg.norm(n); N.append(n / a if a > 1e-14 else np.array([0, 1., 0])); A.append(a)
    N = np.array(N); A = np.array(A); _, key = np.unique(np.round(V * 2e4).astype(int), axis=0, return_inverse=True); key = key.reshape(-1); at = {}; lim = cos(soft)
    for f, q in enumerate(Q):
        for i in q: at.setdefault(key[i], []).append(f)
    at = {k: np.array(v) for k, v in at.items()}; out = []
    for f, q in enumerate(Q):
        for i in q: g = at[key[i]]; g = g[N[g] @ N[f] >= lim]; m = (N[g] * A[g][:, None]).sum(0); l = np.linalg.norm(m); m = m / l if l > 1e-14 else N[f]; out.append(true[i] if true is not None and N[f] @ true[i] > .95 and m @ true[i] > .97 else m)
    return np.array(out)
def build(names, at_home=True):
    """one object for every name; load is all the crates in one. Wheels stand at their places."""
    obs = {}
    for name in names:
        Vs, Qs, Ns, Us, Ms, Ps, mats, o = [], [], [], [], [], [], [], 0; group = [f'c{i}' for i in range(7)] if name == 'load' else [name]
        for node, mat, V, Q, soft, uv, true in PARTS:
            if node not in group: continue
            Q = [q for q in Q if len(set(q)) == len(q)]; Ns.append(corners(V, Q, soft, true)); Vs.append(V); Qs += [[i + o for i in q] for q in Q]; o += len(V)
            if mat not in mats: mats.append(mat)
            Ms += [mats.index(mat)] * len(Q); Ps += [group.index(node)] * len(Q); Us.append(np.concatenate([uv[q] for q in Q]) if uv is not None else np.zeros((sum(map(len, Q)), 2)))
        me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in np.concatenate(Vs) @ Y2Z.T], [], Qs)
        for m in mats: me.materials.append(material(m))
        me.polygons.foreach_set('material_index', Ms); me.polygons.foreach_set('use_smooth', [True] * len(Qs)); me.uv_layers.new(name='uv').uv.foreach_set('vector', np.concatenate(Us).astype('f4').reshape(-1)); me.attributes.new('part', 'INT', 'FACE').data.foreach_set('value', Ps); me.normals_split_custom_set([tuple(n) for n in np.concatenate(Ns) @ Y2Z.T]); me.update()
        ob = bpy.data.objects.new(name, me); ob['mats'] = mats; obs[name] = ob; places = [None]
        if name in ('front', 'rear') and at_home: places = [(x, TYRE, g * (1.02 if name == 'front' else .87), g) for x in ([AXLE[2]] if name == 'front' else AXLE[:2]) for g in (1, -1)]
        for i, p in enumerate(places):
            q = ob if i == 0 else bpy.data.objects.new(name + str(i), me); sc.collection.objects.link(q)
            if p: q.location = (p[0], -p[2], p[1]); q.rotation_euler = (0, 0, 0 if p[3] > 0 else pi)
    return obs
def ground():
    me = bpy.data.meshes.new('ground'); me.from_pydata([(-8, 5, 0), (-8, -5, 0), (8, -5, 0), (8, 5, 0)], [], [[0, 1, 2, 3]]); me.materials.append(material('ground')); me.uv_layers.new(name='lm').uv.foreach_set('vector', [0, 1, 0, 0, 1, 0, 1, 1]); g = bpy.data.objects.new('ground', me); sc.collection.objects.link(g); return g
def daylight(floor=True):
    """an open yard under a bright, thinly clouded sky, sun from the front left"""
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; b = nt.nodes['Background']; b.inputs[1].default_value = .75
    g = nt.nodes.new('ShaderNodeTexCoord'); x = nt.nodes.new('ShaderNodeSeparateXYZ'); r = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(g.outputs['Generated'], x.inputs[0]); m = nt.nodes.new('ShaderNodeMapRange'); m.inputs['From Min'].default_value = -1; nt.links.new(x.outputs[2], m.inputs[0]); nt.links.new(m.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs[0])
    e = r.color_ramp.elements; e[0].position = .48; e[0].color = (.42, .42, .41, 1); e[1].position = 1; e[1].color = (1, 1.02, 1.06, 1); q = e.new(.52); q.color = (.80, .82, .85, 1)
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = 2.1; l.angle = radians(14); l.color = (1, .965, .91); o = bpy.data.objects.new('sun', l); sc.collection.objects.link(o); o.rotation_euler = Vector((.42, .62, -.74)).to_track_quat('-Z', 'Y').to_euler()
    return ground() if floor else None
def view(yaw, pitch, rad, t, W, Hh, fov=26):
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); sc.collection.objects.link(o); sc.camera = o; e = Vector((t[0] + rad * sin(yaw) * cos(pitch), t[1] + rad * sin(pitch), t[2] + rad * cos(yaw) * cos(pitch))); b = lambda v: Vector((v[0], -v[2], v[1])); o.location = b(e); o.rotation_euler = (b(t) - b(e)).to_track_quat('-Z', 'Y').to_euler(); c.sensor_fit = 'VERTICAL'; c.angle = radians(fov); sc.render.resolution_x = W; sc.render.resolution_y = Hh
def cycles(spp, clean):
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = spp; sc.cycles.use_denoising = clean; sc.cycles.max_bounces = 6; sc.cycles.transparent_max_bounces = 12; sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False; sc.cycles.sample_clamp_indirect = 5
