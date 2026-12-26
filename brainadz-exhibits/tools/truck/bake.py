# Blender's light, laid onto the truck: bake.py <cab|wing|body|load|ground|wheels> <samples>. The work folder is $TRUCK.
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scene import *
from mathutils.bvhtree import BVHTree
job, spp = sys.argv[1], int(sys.argv[2]); OUT = os.environ.get('TRUCK', '/tmp/truck'); os.makedirs(OUT, exist_ok=True)
if job == 'wheels':                                       # these turn, so they only keep how deep each point lies
    k = np.arange(48) + .5; r = np.sqrt(k / 48); a = k * 2.399963; HEMI = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - r * r)], 1)
    for name, o in build(['front', 'rear', 'strap'], False).items():
        me = o.data; me.calc_loop_triangles(); nl = len(me.loops); co = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ Y2Z; vi = np.empty(nl, 'i4'); me.loops.foreach_get('vertex_index', vi); cn = np.array([tuple(c.vector) for c in me.corner_normals]) @ Y2Z; tr = np.array([tuple(t.loops) for t in me.loop_triangles]); tm = np.array([t.material_index for t in me.loop_triangles])
        P = co[vi]; tree = BVHTree.FromPolygons([tuple(v) for v in co], [tuple(int(vi[i]) for i in t) for t in tr]); _, first, inv = np.unique(np.concatenate([np.round(P * 4e3), np.round(cn * 16)], 1).astype(int), axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1); ao = np.zeros(len(first)); reach = .22
        for j, q in enumerate(first):
            n = cn[q]; t = np.cross(n, [0, 1, 0] if abs(n[1]) < .9 else [1, 0, 0]); t /= np.linalg.norm(t); b = np.cross(n, t); c = P[q] + n * .002
            for d in HEMI: h = tree.ray_cast(Vector(c), Vector(t * d[0] + b * d[1] + n * d[2]), reach)[3]; ao[j] += (1 if h is None else h / reach * .7) / len(HEMI)
        np.savez(f'{OUT}/{name}.npz', co=P, n=cn, ao=ao[inv], tri=tr, mat=tm, names=np.array(o['mats']))
    json.dump({k: [*c, r, m, co] for k, (c, r, m, co) in MAT.items()}, open(f'{OUT}/look.json', 'w')); sys.exit()
SIZE = {'cab': (1024, 1024), 'wing': (384, 384), 'body': (1536, 1536), 'load': (1024, 1024), 'ground': (640, 400)}; W, Hh = SIZE[job]
obs = build([n for n in ('cab', 'wing', 'body', 'front', 'rear', 'load') if not (n == 'load' and job != n or n == 'wing' and job == 'cab' or n == 'cab' and job == 'wing')]); obs['ground'] = daylight(); cycles(spp, False); sc.cycles.use_adaptive_sampling = False; o = obs[job]
if job == 'ground':                                       # with the curtain closed
    me = bpy.data.meshes.new('curtain'); me.from_pydata([(-X, -1.24, 1.05), (X, -1.24, 1.05), (X, -1.24, TOP), (-X, -1.24, TOP)], [], [[0, 1, 2, 3]]); sc.collection.objects.link(bpy.data.objects.new('curtain', me))
img = bpy.data.images.new('t', W, Hh, alpha=True, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
if job != 'ground':
    l = o.data.uv_layers.new(name='lm'); o.data.uv_layers.active = l; l.active_render = False; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=radians(66), island_margin=2.2 / W, area_weight=0, correct_aspect=True, scale_to_bounds=False, margin_method='FRACTION'); bpy.ops.object.mode_set(mode='OBJECT')
for m in bpy.data.materials:                              # same colours, no shine: only the light is wanted
    if not m.use_nodes: continue
    q = m.node_tree.nodes.get('Principled BSDF')
    if not q: continue
    q.inputs['Metallic'].default_value = 0; q.inputs['Roughness'].default_value = 1; q.inputs['Specular IOR Level'].default_value = 0; q.inputs['Coat Weight'].default_value = 0
    if m.name == 'glass': q.inputs['Alpha'].default_value = .6
    i = m.node_tree.nodes.new('ShaderNodeTexImage'); i.image = img; m.node_tree.nodes.active = i
def bake(name, **k): bpy.ops.object.bake(margin=6, margin_type='EXTEND', use_clear=True, uv_layer='lm', **k); a = np.empty(W * Hh * 4, 'f4'); img.pixels.foreach_get(a); np.save(f'{OUT}/{name}.npy', a.reshape(Hh, W, 4)[::-1])
bake(job, type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'})
if job != 'ground':
    # height above the road and cloudy noise: for the dust a truck collects
    g = bpy.data.materials.new('grime'); g.use_nodes = True; nt = g.node_tree; N = nt.nodes.new; nt.nodes.clear(); e = N('ShaderNodeEmission'); nt.links.new(e.outputs[0], N('ShaderNodeOutputMaterial').inputs[0]); p = N('ShaderNodeNewGeometry'); x = N('ShaderNodeSeparateXYZ'); nt.links.new(p.outputs['Position'], x.inputs[0]); z = N('ShaderNodeSeparateXYZ'); nt.links.new(p.outputs['Normal'], z.inputs[0])
    no = N('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 5; no.inputs['Detail'].default_value = 7; nt.links.new(p.outputs['Position'], no.inputs['Vector']); d = N('ShaderNodeMath'); d.operation = 'DIVIDE'; d.inputs[1].default_value = 4; nt.links.new(x.outputs[2], d.inputs[0]); cc = N('ShaderNodeCombineColor'); nt.links.new(d.outputs[0], cc.inputs[0]); nt.links.new(no.outputs[0], cc.inputs[1]); nt.links.new(z.outputs[2], cc.inputs[2]); nt.links.new(cc.outputs[0], e.inputs[0]); t = N('ShaderNodeTexImage'); t.image = img; nt.nodes.active = t
    keep = [s.material for s in o.material_slots]
    for s in o.material_slots: s.material = g
    sc.cycles.samples = 4; bake(job + '_g', type='EMIT')
    me = o.data; me.calc_loop_triangles(); nl = len(me.loops); co = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ Y2Z; vi = np.empty(nl, 'i4'); me.loops.foreach_get('vertex_index', vi)
    def uvs(n): a = np.empty(nl * 2, 'f4'); me.uv_layers[n].uv.foreach_get('vector', a); return a.reshape(-1, 2)
    part = np.empty(len(me.polygons), 'i4'); me.attributes['part'].data.foreach_get('value', part)
    np.savez_compressed(f'{OUT}/{job}.npz', co=co[vi], n=np.array([tuple(c.vector) for c in me.corner_normals]) @ Y2Z, lm=uvs('lm'), uv=uvs('uv'), tri=np.array([tuple(t.loops) for t in me.loop_triangles]), mat=np.array([t.material_index for t in me.loop_triangles]), part=np.array([part[t.polygon_index] for t in me.loop_triangles]), names=np.array(o['mats']))
print(job, 'done', flush=True)
