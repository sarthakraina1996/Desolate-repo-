import bpy, math, sys, os, json
from mathutils import Vector, Matrix
a=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]
W,H,SPP,OUT=int(a[0]),int(a[1]),int(a[2]),a[3]
MASK='mask' in a
D=os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
def load(n,loc=(0,0),rot=0,accent=None):
    before=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{D}/{n}.glb')
    new=[o for o in bpy.data.objects if o not in before]
    e=bpy.data.objects.new(n,None); sc.collection.objects.link(e)
    for o in new:
        if o.parent is None: o.parent=e
    e.location=(loc[0],loc[1],0); e.rotation_euler=(0,0,rot)
    for o in new:
        if o.type!='MESH': continue
        for s in o.material_slots:
            m=s.material; k=m.name.split('.')[0]
            b=m.node_tree.nodes.get('Principled BSDF')
            m['kind']=k; m['main']=1 if accent is None else 0
            if not b: continue
            if accent and k in('accent','carpet'): b.inputs['Base Color'].default_value=(*accent,1)
            if not accent and k in('accent','carpet'): b.inputs['Base Color'].default_value=(.82,.82,.82,1)
            if k=='led': b.inputs['Emission Color'].default_value=(1,.86,.66,1); b.inputs['Emission Strength'].default_value=9
            if k=='lens': b.inputs['Emission Color'].default_value=(1,.88,.7,1); b.inputs['Emission Strength'].default_value=26
            if k in('screen','screenP'): b.inputs['Emission Strength'].default_value=1.5 if accent is None else 1.1; b.inputs['Roughness'].default_value=.25
            if k=='print': b.inputs['Emission Strength'].default_value=.75
            if k=='glass':
                b.inputs['Alpha'].default_value=.16; b.inputs['Roughness'].default_value=.02; b.inputs['Base Color'].default_value=(.8,.9,.92,1)
            if k=='frost': b.inputs['Alpha'].default_value=.6
            if k=='white': b.inputs['Base Color'].default_value=(.86,.86,.84,1); b.inputs['Roughness'].default_value=.3
            if k=='oak': b.inputs['Roughness'].default_value=.38
            if accent and k in('screen','screenP','print'):
                # tint a neighbour's pictures
                n=m.node_tree.nodes; l=m.node_tree.links
                mx=n.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs['Factor'].default_value=1
                src=b.inputs['Emission Color'].links[0].from_socket if b.inputs['Emission Color'].links else None
                if src: l.new(src,mx.inputs['A']); mx.inputs['B'].default_value=(*accent,1); l.new(mx.outputs['Result'],b.inputs['Emission Color'])
    return e
load('main')
load('row',(-1.5,7.2),math.pi,(.02,.1,.45)); load('island',(9.5,17),0,(.9,.35,.03))
load('double',(-13,9),.0,(.015,.2,.5)); load('island',(14.5,8.5),0,(.0,.33,.3)); load('pav',(-4,20),0,(.55,.03,.05))
load('double',(20,21),0,(.05,.06,.08)); load('island',(-17,-4),0,(.75,.5,.02)); load('row',(-10,22),0,(.25,.05,.35)); load('island',(16,-6),0,(.02,.1,.4))
def mat(n,c,r=.5,m=0,e=0):
    x=bpy.data.materials.new(n); x.use_nodes=True; b=x.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=m
    if e: b.inputs['Emission Color'].default_value=(1,.97,.92,1); b.inputs['Emission Strength'].default_value=e
    return x
def boxes(name,L,m):
    v=[];f=[]
    for (c,s,R) in L:
        k=len(v)
        for x in(-.5,.5):
            for y in(-.5,.5):
                for z in(-.5,.5): v.append(tuple(R@Vector((x*s[0],y*s[1],z*s[2]))+Vector(c)))
        f+=[(k,k+1,k+3,k+2),(k+4,k+6,k+7,k+5),(k,k+4,k+5,k+1),(k+2,k+3,k+7,k+6),(k,k+2,k+6,k+4),(k+1,k+5,k+7,k+3)]
    me=bpy.data.meshes.new(name); me.from_pydata(v,[],f); o=bpy.data.objects.new(name,me); me.materials.append(m); sc.collection.objects.link(o); return o
I=Matrix.Identity(3)
# floor
fl=mat('floor',(.3,.31,.33),.3); nt=fl.node_tree; b=nt.nodes['Principled BSDF']
no=nt.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=.7; no.inputs['Detail'].default_value=8
cr=nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color=(.23,.235,.25,1); cr.color_ramp.elements[1].color=(.36,.365,.38,1); nt.links.new(no.outputs['Fac'],cr.inputs[0]); nt.links.new(cr.outputs[0],b.inputs['Base Color'])
mr=nt.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value=.2; mr.inputs['To Max'].default_value=.42; nt.links.new(no.outputs['Fac'],mr.inputs[0]); nt.links.new(mr.outputs[0],b.inputs['Roughness'])
tc=nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Object'],no.inputs['Vector'])
boxes('floor',[((0,12,-.05),(110,90,.1),I)],fl)
# roof, trusses, lamps
boxes('roof',[((0,12,12.4),(110,90,.2),I)],mat('roof',(.16,.17,.19),.9))
boxes('ends',[((0,52,6),(110,.3,13),I),((-52,12,6),(.3,90,13),I),((52,12,6),(.3,90,13),I)],mat('ends',(.42,.44,.47),.8))
tr=[]
def beam(p,q,t):
    p,q=Vector(p),Vector(q); d=q-p; R=d.to_track_quat('X','Z').to_matrix(); tr.append(((p+q)/2,(d.length,t,t),R))
for y in range(-18,54,9):
    for dx in(-.45,.45): beam((-52,y+dx,10.9),(52,y+dx,10.9),.11)
    beam((-52,y,9.9),(52,y,9.9),.12)
    for i in range(-17,17):
        x=i*3
        for dx in(-.45,.45): beam((x,y+dx,10.9),(x+1.5,y,9.9),.06); beam((x+1.5,y,9.9),(x+3,y+dx,10.9),.06)
for x in range(-48,50,12): beam((x,-20,11.1),(x,52,11.1),.1)
boxes('truss',tr,mat('truss',(.62,.64,.67),.5,.3))
bpy.ops.object.select_all(action='DESELECT')
duct=mat('duct',(.55,.57,.6),.35,.7)
for y in (-4.5,13.5,31.5):
    bpy.ops.mesh.primitive_cylinder_add(radius=.55,depth=100,location=(0,y,11.2),rotation=(0,math.pi/2,0)); bpy.context.object.data.materials.append(duct); bpy.ops.object.shade_smooth()
lm=mat('lamp',(1,1,1),.5,0,14); L=[]
for y in range(-14,50,9):
    for x in range(-48,50,8): L.append(((x+(y%2)*3,y+.0,10.4),(1.5,.34,.06),I))
boxes('lamps',L,lm)
def area(loc,size,power,col=(1,1,1),to=None,sizey=None):
    l=bpy.data.lights.new('a','AREA'); l.energy=power; l.color=col; l.size=size
    if sizey: l.shape='RECTANGLE'; l.size_y=sizey
    o=bpy.data.objects.new('a',l); o.location=loc; sc.collection.objects.link(o)
    if to: o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    o.visible_camera=False
    return o
for y in (-12,4,20,36):
    for x in (-32,-12,8,28): area((x,y,10.2),7,560,(1,.975,.95))
# the stall's own light
warm=(1,.88,.72)
def spot(loc,to,power,ang=70,r=.05,blend=.8):
    l=bpy.data.lights.new('s','SPOT'); l.energy=power; l.color=warm; l.spot_size=math.radians(ang); l.spot_blend=blend; l.shadow_soft_size=r
    o=bpy.data.objects.new('s',l); o.location=loc; sc.collection.objects.link(o); o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
for x in(-1.0,.4,1.9,2.9,3.9): spot((x,2.0,3.85),(x,2.9,1.6),75,64)
for x,y in((3.55,-1.1),(3.55,0),(3.55,1.1)): spot((x-.3,y-.4,3.4),(x,y,1.0),42,38)
spot((.9,-1.0,3.5),(.9,-2.1,.7),80,60); spot((-1.4,.2,3.5),(-1.4,.0,.5),90,80); spot((1.2,.6,3.5),(.8,.2,.5),90,80)
area((0,0,3.7),6.5,130,(1,.93,.84),(0,0,0),3.8)
area((-2.88,1.7,2.7),1.8,40,(1,.94,.86),(-2.88,1.7,0))
for i in range(6): spot((-2.9+i*1.45,-3.9,4.15),(-2.9+i*1.45,-2.95,3.5),16,70)
area((1.5,-9.5,5.2),5,330,(1,.98,.95),(.5,-2.9,3.4)); area((-3.7,-7.5,4.5),1.8,150,(1,.97,.93),(-3.7,-2.7,2.4))
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.8,.87,1,1); w.node_tree.nodes['Background'].inputs[1].default_value=.12
# camera
c=json.load(open(f'{D}/cam.json'))
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
co.location=(c['x'],-c['z'],c['y']); co.rotation_euler=(math.pi/2,0,c['yaw'])
cam.sensor_fit='VERTICAL'; cam.angle_y=math.radians(c['fov']); cam.shift_x=c['sx']; cam.shift_y=c['sy']; cam.clip_end=300
cam.dof.use_dof=True; cam.dof.focus_distance=c['focus']; cam.dof.aperture_fstop=1.1
r=sc.render; r.engine='CYCLES'; r.resolution_x=W; r.resolution_y=H; r.resolution_percentage=100
sc.cycles.samples=SPP; sc.cycles.use_adaptive_sampling=True; sc.cycles.adaptive_threshold=.015; sc.cycles.max_bounces=7; sc.cycles.diffuse_bounces=4; sc.cycles.glossy_bounces=4; sc.cycles.transparent_max_bounces=12; sc.cycles.sample_clamp_indirect=6; sc.cycles.caustics_reflective=False; sc.cycles.caustics_refractive=False
sc.cycles.use_denoising=True; sc.cycles.denoiser='OPENIMAGEDENOISE'
r.threads_mode='FIXED'; r.threads=4
sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=c.get('ev',.35)
r.image_settings.file_format='PNG'; r.image_settings.color_mode='RGB'
if MASK:
    cam.dof.use_dof=False
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        k=m.get('kind',''); on=m.get('main',0) and k in('accent','carpet','screen','screenP','print')
        clear=k in('glass','frost')
        n=m.node_tree.nodes; l=m.node_tree.links; o=[x for x in n if x.type=='OUTPUT_MATERIAL'][0]
        if clear: s=n.new('ShaderNodeBsdfTransparent')
        else: s=n.new('ShaderNodeEmission'); s.inputs[0].default_value=(1,1,1,1) if on else (0,0,0,1)
        l.new(s.outputs[0],o.inputs['Surface'])
    for o in bpy.data.objects:
        if o.type=='LIGHT': o.hide_render=True
    w.node_tree.nodes['Background'].inputs[1].default_value=0
    sc.cycles.use_denoising=False; sc.cycles.use_adaptive_sampling=False; sc.view_settings.view_transform='Raw'; sc.view_settings.look='None'; sc.view_settings.exposure=0
r.filepath=OUT; bpy.ops.render.render(write_still=True); print('done',OUT)
