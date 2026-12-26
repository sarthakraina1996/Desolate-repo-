import sys,os,json; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from model import *; import light
job=sys.argv[1]; spp=int(sys.argv[2])
light.lights(); light.cycles(spp); sc.cycles.use_denoising=False; sc.cycles.use_adaptive_sampling=False
JOIN={}
def join(k):
    v=NODES[k]; bpy.ops.object.select_all(action='DESELECT')
    for o in v: o.select_set(True)
    bpy.context.view_layer.objects.active=v[0]; bpy.ops.object.join(); o=v[0]; o.name=k; JOIN[k]=o; return o
SIZE={'base':(2048,2048),'bridge':(1024,1024),'head':(512,512),'tool':(1024,1024),'floor':(1000,760),'board':(512,256),'shA':(220,190),'shB':(220,190),'sh0':(220,190)}
def unwrap(o,n):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
    l=o.data.uv_layers.new(name='lm'); o.data.uv_layers.active=l; l.active_render=False
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=2.2/n,area_weight=0,correct_aspect=True,scale_to_bounds=False,margin_method='FRACTION')
    bpy.ops.object.mode_set(mode='OBJECT')
def neutral(n):                                            # same colours, no shine: only the light is wanted
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        b=m.node_tree.nodes.get('Principled BSDF')
        if not b: continue
        b.inputs['Metallic'].default_value=0; b.inputs['Roughness'].default_value=1; b.inputs['Specular IOR Level'].default_value=0
        if m.name=='clear': b.inputs['Alpha'].default_value=.15
        if m.name=='screen': b.inputs['Emission Strength'].default_value=0
        i=m.node_tree.nodes.new('ShaderNodeTexImage'); i.image=n; i.name='target'; m.node_tree.nodes.active=i
def hide(*ks):
    for k in ks:
        for o in ([JOIN[k]] if k in JOIN else NODES[k]): o.hide_render=True
hide('linkA','linkB')
W,Hh=SIZE[job]; img=bpy.data.images.new('t',W,Hh,alpha=True,float_buffer=True); img.colorspace_settings.name='Non-Color'
if job in ('base','bridge','head','tool'):
    o=join(job); unwrap(o,W)
elif job in ('floor','board'): o=join(job); o.data.uv_layers.new(name='lm'); 
else:
    bm=bmesh.new(); v=[bm.verts.new(p) for p in ((-1.1,H+.0187,.95),(1.1,H+.0187,.95),(1.1,H+.0187,-.95),(-1.1,H+.0187,-.95))]; bm.faces.new(v)
    o=finish(bm,'light','plane',uv=lambda f,c:((c.x+1.1)/2.2,(.95-c.z)/1.9)); o.data.uv_layers.new(name='lm')
if job=='base': hide('bridge','head','tool','board')
if job=='board': hide('bridge','head','tool')
if job=='sh0': hide('bridge','head','tool')
if job=='shA': hide('head','tool')
if job.startswith('sh'): hide('board')
if job=='board':
    # planar over the top
    l=o.data.uv_layers['lm'].data
    for p in o.data.polygons:
        for i in p.loop_indices: c=o.data.vertices[o.data.loops[i].vertex_index].co; l[i].uv=((c.x+1.22)/2.44,(c.y+.61)/1.22) if abs(p.normal.z)>.9 and p.center.z>H+.0181 else (-1,-1)
elif job=='floor' or job.startswith('sh'):
    for i,u in enumerate(o.data.uv_layers['uv'].data): o.data.uv_layers['lm'].data[i].uv=(u.uv[0]/2.5,u.uv[1]/1.9) if job=='floor' else u.uv
neutral(img)
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; o.data.uv_layers.active=o.data.uv_layers['lm']
def bake(name,**k):
    bpy.ops.object.bake(margin=6,margin_type='EXTEND',use_clear=True,uv_layer='lm',**k)
    a=np.empty(W*Hh*4,'f4'); img.pixels.foreach_get(a); np.save(f'{D}/out/{name}.npy',a.reshape(Hh,W,4)[::-1])
os.makedirs(f'{D}/out',exist_ok=True)
bake(job,type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'})
if job in ('base','bridge','head','tool'):
    # where dust settles and dirt collects: r = facing up x cloudy noise, g = crevices
    g=bpy.data.materials.new('grime'); g.use_nodes=True; nt=g.node_tree; N=nt.nodes.new; nt.nodes.clear(); out=N('ShaderNodeOutputMaterial'); em=N('ShaderNodeEmission'); nt.links.new(em.outputs[0],out.inputs[0])
    ge=N('ShaderNodeNewGeometry'); sx=N('ShaderNodeSeparateXYZ'); nt.links.new(ge.outputs['Normal'],sx.inputs[0]); tc=N('ShaderNodeTexCoord'); no=N('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=7; no.inputs['Detail'].default_value=6; nt.links.new(tc.outputs['Object'],no.inputs['Vector'])
    ao=N('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value=.05; ao.samples=4; co=N('ShaderNodeCombineColor')
    nt.links.new(sx.outputs[2],co.inputs[0]); nt.links.new(ao.outputs['AO'],co.inputs[1]); nt.links.new(no.outputs[0],co.inputs[2]); nt.links.new(co.outputs[0],em.inputs[0])
    t=N('ShaderNodeTexImage'); t.image=img; nt.nodes.active=t
    mats=[s.material for s in o.material_slots]
    for s in o.material_slots: s.material=g
    sc.cycles.samples=8; bake(job+'_g',type='EMIT')
    for s,m in zip(o.material_slots,mats): s.material=m
    # the mesh for the page
    me=o.data; me.calc_loop_triangles(); nl=len(me.loops); inv=np.array(C.inverted().to_3x3())
    co_=np.empty(len(me.vertices)*3,'f4'); me.vertices.foreach_get('co',co_); co_=co_.reshape(-1,3)@inv.T
    vi=np.empty(nl,'i4'); me.loops.foreach_get('vertex_index',vi); cn=np.array([tuple(c.vector) for c in me.corner_normals])@inv.T
    def uvs(n): a=np.empty(nl*2,'f4'); me.uv_layers[n].uv.foreach_get('vector',a); return a.reshape(-1,2)
    tr=np.array([tuple(t.loops) for t in me.loop_triangles]); tm=np.array([me.polygons[t.polygon_index].material_index for t in me.loop_triangles])
    np.savez_compressed(f'{D}/out/{job}.npz',co=co_[vi],n=cn,lm=uvs('lm'),uv=uvs('uv'),tri=tr,mat=tm,names=np.array([m.name for m in mats]))
if job=='board':                                           # small things that need no light: chain links and the table of looks
    import json
    json.dump({k:[*c,r,m] for k,(c,r,m) in MAT.items()},open(f'{D}/look.json','w'))
    inv=np.array(C.inverted().to_3x3())
    for k in ('linkA','linkB'):
        for q in NODES[k]: q.hide_render=False
        q=join(k); me=q.data; me.calc_loop_triangles(); vi=[l.vertex_index for l in me.loops]
        np.savez(f'{D}/out/{k}.npz',co=np.array([tuple(me.vertices[i].co) for i in vi])@inv.T,n=np.array([tuple(c.vector) for c in me.corner_normals])@inv.T,tri=np.array([tuple(t.loops) for t in me.loop_triangles]))
