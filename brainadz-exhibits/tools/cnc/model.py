# The CNC router, built from measured parts. Page axes (x along the bed, y up, z to the viewer), metres.
import bpy, bmesh, math, os, sys, random
import numpy as np
from mathutils import Vector, Matrix
D=os.environ.get('CNC','/tmp/cnc')                      # working folder
random.seed(4)
C=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))   # page -> Blender
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
H=.82                                                  # top of the bed
# ---------- materials: name -> colour, roughness, metal
MAT={'light':((.70,.72,.735),.42,0),'dark':((.055,.06,.07),.45,0),'navy':((.012,.035,.17),.36,0),'steel':((.62,.63,.65),.26,1),'alu':((.72,.73,.75),.36,1),
 'black':((.018,.018,.02),.55,0),'rubber':((.022,.022,.024),.8,0),'grey':((.36,.38,.40),.5,0),'red':((.55,.012,.015),.35,0),'yellow':((.80,.50,.02),.4,0),'green':((.02,.32,.09),.4,0),'orange':((.80,.20,.02),.45,0),
 'pvc':((.30,.33,.36),.45,0),'clear':((.86,.92,.95),.05,0),'bed':((1,1,1),.6,0),'decal':((1,1,1),.4,0),'brush':((1,1,1),.8,0),'screen':((.02,.03,.05),.15,0),'edge':((1,1,1),.75,0),'ply':((1,1,1),.6,0),'pallet':((.42,.29,.17),.85,0),'brass':((.72,.48,.16),.3,1),'lampR':((.8,.03,.02),.3,0),'lampY':((.9,.55,.02),.3,0),'lampG':((.03,.6,.15),.3,0),'floor':((1,1,1),.6,0)}
TEX={'bed':'bed','decal':'decal','brush':'brush','edge':'edge','ply':'ply','floor':'concrete'}
def mat(n):
    if n in bpy.data.materials: return bpy.data.materials[n]
    m=bpy.data.materials.new(n); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; c,r,me=MAT[n]
    b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=me
    if n in TEX:
        i=nt.nodes.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(f'{D}/tex/{TEX[n]}.png',check_existing=True); i.name='albedo'
        u=nt.nodes.new('ShaderNodeUVMap'); u.uv_map='uv'; nt.links.new(u.outputs[0],i.inputs[0]); nt.links.new(i.outputs[0],b.inputs['Base Color'])
        if n=='brush': nt.links.new(i.outputs[1],b.inputs['Alpha'])
    if n=='clear': b.inputs['Alpha'].default_value=.22
    if n=='screen': b.inputs['Emission Color'].default_value=(.05,.22,.6,1); b.inputs['Emission Strength'].default_value=1
    if n.startswith('lamp'): b.inputs['Emission Color'].default_value=(*c,1); b.inputs['Emission Strength'].default_value=2.2 if n=='lampG' else .05
    return m
NODES={}
def finish(bm,m,node,uv=None,flat=False,M=None):
    """bm in page axes. uv: function(face,loop)->(u,v)"""
    if M is not None: bm.transform(M)
    lay=bm.loops.layers.uv.new('uv')
    if uv:
        bm.normal_update()
        for f in bm.faces:
            for l in f.loops: l[lay].uv=uv(f,l.vert.co)
    bm.transform(C); bm.normal_update()
    me=bpy.data.meshes.new(m); 
    if flat: bmesh.ops.split_edges(bm,edges=[e for e in bm.edges if len(e.link_faces)==2 and e.calc_face_angle(0)>.5])
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth=True
    # normals weighted by face area: big faces stay flat, bevels catch the light
    n=len(me.vertices); acc=np.zeros((n,3))
    for p in me.polygons:
        v=np.array(p.normal)*p.area
        for i in p.vertices: acc[i]+=v
    acc/=np.maximum(np.linalg.norm(acc,axis=1,keepdims=True),1e-12)
    me.normals_split_custom_set_from_vertices([tuple(a) for a in acc])
    me.materials.append(mat(m))
    o=bpy.data.objects.new(f'{node}.{m}',me); sc.collection.objects.link(o); NODES.setdefault(node,[]).append(o); o['node']=node
    return o
T=Matrix.Translation
def R(ax,a): return Matrix.Rotation(a,4,ax)
def box(node,m,x,y,z,w,h,d,b=.004,seg=1,rot=None,uv=None):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bm.transform(Matrix.Diagonal((w,h,d,1)))
    if b: bmesh.ops.bevel(bm,geom=bm.edges[:],offset=min(b,min(w,h,d)*.45),segments=seg,profile=.5,affect='EDGES')
    M=T((x,y,z)); 
    if rot is not None: M=M@rot
    return finish(bm,m,node,uv,flat=not b,M=M)
AX={'y':R('X',-math.pi/2),'x':R('Y',math.pi/2),'z':Matrix.Identity(4)}
def cyl(node,m,x,y,z,r,L,ax='y',n=20,b=.003,r2=None,rot=None,seg=1):
    bm=bmesh.new(); bmesh.ops.create_cone(bm,cap_ends=True,segments=n,radius1=r,radius2=r if r2 is None else r2,depth=L)
    if b:
        e=[e for e in bm.edges if any(len(f.verts)>4 for f in e.link_faces)]
        bmesh.ops.bevel(bm,geom=e,offset=min(b,L*.4,r*.4),segments=seg,profile=.5,affect='EDGES')
    M=T((x,y,z))@(rot if rot is not None else AX[ax]); return finish(bm,m,node,flat=not b,M=M)
def lathe(node,m,x,y,z,prof,ax='y',n=28,rot=None):
    """prof: [(radius, height)...]"""
    bm=bmesh.new(); rings=[]
    for r,h in prof: rings.append([bm.verts.new((r*math.cos(i*2*math.pi/n),r*math.sin(i*2*math.pi/n),h)) for i in range(n)])
    for a,b_ in zip(rings,rings[1:]):
        for i in range(n): bm.faces.new((a[i],a[(i+1)%n],b_[(i+1)%n],b_[i]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    return finish(bm,m,node,flat=True,M=T((x,y,z))@(rot if rot is not None else AX[ax]))
def plate(node,m,pts,z,d,b=.004,ax='xy',at=(0,0,0),holes=(),seg=1):
    """a flat plate cut from an outline"""
    bm=bmesh.new(); vs=[bm.verts.new((px,py,-d/2)) for px,py in pts]; f=bm.faces.new(vs)
    bmesh.ops.triangulate(bm,faces=[f]) if False else None
    r=bmesh.ops.extrude_face_region(bm,geom=[f]); bmesh.ops.translate(bm,verts=[v for v in r['geom'] if isinstance(v,bmesh.types.BMVert)],vec=(0,0,d))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if b: bmesh.ops.bevel(bm,geom=[e for e in bm.edges],offset=b,segments=seg,profile=.5,affect='EDGES')
    M=T(at)@T((0,0,z)) if ax=='xy' else T(at)@Matrix(((0,0,1,0),(0,1,0,0),(-1,0,0,0),(0,0,0,1)))@T((0,0,z))
    return finish(bm,m,node,flat=not b,M=M)
def tube(node,m,pts,r,n=8,res=6):
    """a bent pipe or cable through points"""
    P=[Vector(p) for p in pts]; Q=[]
    ext=[2*P[0]-P[1]]+P+[2*P[-1]-P[-2]]
    for i in range(1,len(ext)-2):
        a,b,c,d=ext[i-1:i+3]
        for k in range(res):
            t=k/res; Q.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
    Q.append(P[-1]); bm=bmesh.new(); rings=[]; up=Vector((.13,.97,.21))
    for i,q in enumerate(Q):
        t=(Q[min(i+1,len(Q)-1)]-Q[max(i-1,0)]).normalized(); u=t.cross(up).normalized(); up=u.cross(t).normalized()
        rings.append([bm.verts.new(q+(u*math.cos(j*2*math.pi/n)+up*math.sin(j*2*math.pi/n))*r) for j in range(n)])
    for a,b in zip(rings,rings[1:]):
        for j in range(n): bm.faces.new((a[j],a[(j+1)%n],b[(j+1)%n],b[j]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1]); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    return finish(bm,m,node)
def bolt(node,x,y,z,ax='y',r=.008,m='steel',s=1):
    h=r*.9; o=(0,s*h/2,0) if ax=='y' else (0,0,s*h/2) if ax=='z' else (s*h/2,0,0)
    cyl(node,m,x+o[0],y+o[1],z+o[2],r,h,ax,n=8,b=.0015)
    h2=h*1.02; o=[v*2.02 for v in o]
    cyl(node,'black',x+o[0],y+o[1],z+o[2],r*.5,.0006,ax,n=6,b=0)
def quad(node,m,x,y,z,w,h,n='z',uv=(0,0,1,1),rot=None):
    bm=bmesh.new(); v=[bm.verts.new(p) for p in ((-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0))]; bm.faces.new(v)
    U=lambda f,c:(uv[0]+(uv[2]-uv[0])*(c.x/w+.5),uv[1]+(uv[3]-uv[1])*(c.y/h+.5))
    B={'z':Matrix.Identity(4),'-x':R('Y',-math.pi/2),'x':R('Y',math.pi/2),'y':R('X',-math.pi/2),'-z':R('Y',math.pi)}[n]
    lay=bm.loops.layers.uv.new('uv')
    for f in bm.faces:
        for l in f.loops: l[lay].uv=U(f,l.vert.co)
    keep=[[tuple(l[lay].uv) for l in f.loops] for f in bm.faces]; bm.loops.layers.uv.remove(lay)
    it=iter([u for k in keep for u in k]); return finish(bm,m,node,uv=lambda f,c:next(it),M=T((x,y,z))@(rot if rot is not None else Matrix.Identity(4))@B)
HAZ=(0,1-64/512,1,1); BOLTL=(0,.5,.1875,.875); HAND=(.1875,.5,.375,.875); PLATE=(.375,.5,.75,.875); WEAR=(.75,.5,1,.875); KEYS=(0,0,.5,.5); RULE=(.5,1-319/512,1,.5)
wx=lambda s: (lambda f,c:(c.x/s,-c.z/s))

# ================= the standing part =================
S='base'
for z in (-.80,.80):                                   # side beams
    s=1 if z>0 else -1
    box(S,'light',0,.62,z,3.56,.20,.12,.008,2)
    box(S,'steel',0,.728,z,3.50,.016,.075,.002)         # machined seat
    # profile rail: foot, waist and head
    box(S,'steel',0,.744,z,3.46,.016,.030,.002); box(S,'steel',0,.757,z,3.46,.012,.034,.003)
    for i in range(30): cyl(S,'black',-1.68+i*.1158,.7635,z,.0055,.001,n=8,b=0)
    box(S,'steel',0,.700,z+s*.072,3.46,.026,.024,.002)  # helical rack
    for i in range(20): bolt(S,-1.62+i*.17,.700,z+s*.084,'z',.006,s=s)
    for e in (-1,1):                                    # end caps, buffers
        box(S,'dark',e*1.784,.62,z,.010,.19,.11,.003); cyl(S,'rubber',e*1.735,.79,z,.022,.045,'x',n=16); box(S,'steel',e*1.752,.775,z,.012,.075,.07,.002)
        for a in (-.035,.035):
            for b in (-.07,.07): bolt(S,e*1.789,.62+b,z+a,'x',.006,s=e)
for x in (-1.42,-.02,1.38):                              # legs
    for z in (-.80,.80):
        box(S,'light',x,.285,z,.13,.47,.13,.007,2); box(S,'light',x,.045,z,.21,.016,.21,.003); box(S,'light',x,.512,z,.19,.014,.15,.003)
        for dx in (-.08,.08):
            for dz in (-.08,.08): cyl(S,'steel',x+dx,.043,z+dz,.0075,.062,n=8,b=.001); cyl(S,'steel',x+dx,.060,z+dz,.014,.012,n=6,b=.001)
        cyl(S,'rubber',x,.012,z,.06,.024,n=20,b=.004); cyl(S,'steel',x,.032,z,.018,.03,n=12)
        for a in (-1,1):                                  # gussets
            plate(S,'light',[(x+a*.065,.51),(x+a*.17,.51),(x+a*.065,.40)] if a>0 else [(x-.065,.51),(x-.065,.40),(x-.17,.51)],z,.010,0)
    box(S,'light',x,.13,0,.08,.08,1.48,.005)
for z in (-.80,.80): box(S,'light',-.72,.13,z,1.27,.08,.08,.005),box(S,'light',.68,.13,z,1.27,.08,.08,.005)
for i in range(6): box(S,'light',-1.25+i*.5,.665,0,.09,.11,1.49,.005)
# bed: aluminium plate, grooved vacuum top, T-slots
box(S,'alu',0,.752,0,2.76,.056,1.46,.003)
zs=[-.6+i*.2 for i in range(7)]
ed=[-.73]+[v for z in zs for v in (z-.021,z+.021)]+[.73]
for a,b in zip(ed[::2],ed[1::2]): box(S,'bed',0,.80,(a+b)/2,2.74,.04,b-a,.0015,uv=wx(.2))
for z in zs:
    for s in (-1,1): box(S,'alu',0,.8015,z+s*.0145,2.745,.037,.0125,.0012)
    box(S,'black',0,.783,z,2.73,.004,.02,0)
for i in range(5): cyl(S,'steel',-1.236,.835,-.5+i*.25,.011,.04,n=14); cyl(S,'brass',-1.236,.822,-.5+i*.25,.017,.004,n=14)     # locating pins
for i in range(4): cyl(S,'steel',-1.0+i*.62,.835,-.626,.011,.04,n=14)
quad(S,'decal',0,.7805,.7305,2.7,.022,'z',RULE)          # ruler on the front edge
# front skirt with warnings
quad(S,'decal',-1.30,.625,.8605,.11,.11,'z',HAND); quad(S,'decal',1.16,.625,.8605,.19,.095,'z',PLATE)
quad(S,'decal',-1.02,.625,.8605,.22,.11,'z',WEAR)
# cable-chain tray on the viewer's side
box(S,'grey',.0,.497,.965,3.30,.004,.10,0); box(S,'grey',.0,.512,1.014,3.30,.034,.003,0); box(S,'grey',.0,.512,.916,3.30,.034,.003,0)
for i in range(7): box(S,'grey',-1.5+i*.5,.488,.93,.035,.012,.17,.002); box(S,'grey',-1.5+i*.5,.53,.8635,.035,.09,.006,.001); bolt(S,-1.5+i*.5,.55,.8665,'z',.007)
# vacuum: header pipe, zone valves, pump
cyl(S,'pvc',-.1,.265,.66,.045,2.3,'x',n=20,b=.004)
for e in (-1.25,1.05): cyl(S,'pvc',e,.265,.66,.053,.05,'x',n=20)
for i in range(6):
    x=-1.12+i*.40; cyl(S,'pvc',x,.265,.66,.056,.09,'x',n=20)
    cyl(S,'pvc',x,.45,.66,.030,.34,n=16); cyl(S,'pvc',x,.352,.66,.038,.05,n=16); cyl(S,'pvc',x,.462,.66,.038,.05,n=16)
    cyl(S,'dark',x,.407,.66,.040,.066,n=16); cyl(S,'dark',x,.407,.705,.012,.05,'z',n=10); box(S,'red',x+.035,.407,.735,.115,.020,.012,.004)
px=.62                                                    # pump on its feet
box(S,'dark',.68,.180,.30,1.46,.018,.42,.003)
for i in range(15): cyl(S,'dark',px-.27+i*.021,.375,.30,.140,.007,'x',n=28,b=0)
cyl(S,'dark',px-.12,.375,.30,.126,.32,'x',n=28); cyl(S,'black',px-.30,.375,.30,.135,.05,'x',n=28,b=.012)
cyl(S,'navy',px+.17,.385,.30,.172,.17,'x',n=36,b=.014,seg=2); cyl(S,'navy',px+.27,.385,.30,.13,.05,'x',n=32,b=.01); cyl(S,'steel',px+.30,.385,.30,.05,.02,'x',n=20)
for k in range(8): bolt(S,px+.256,.385+.15*math.sin(k*math.pi/4+.2),.30+.15*math.cos(k*math.pi/4+.2),'x',.008)
box(S,'black',px-.1,.53,.30,.12,.07,.12,.008); cyl(S,'light',px+.36,.40,.12,.075,.24,n=24,b=.01); cyl(S,'dark',px+.36,.53,.12,.079,.02,n=24)
tube(S,'pvc',[(px+.17,.55,.30),(px+.17,.60,.36),(px+.17,.52,.52),(px+.17,.265,.66)],.036,12)
# air service unit on the front left leg
for i,(m,h) in enumerate((('light',.075),('light',.075))): 
    box(S,'light',-1.42+(-.028+i*.056),.39,.892,.05,.05,.05,.005); cyl(S,'navy',-1.42+(-.028+i*.056),.335,.892,.019,.07,n=14,b=.008); cyl(S,'black',-1.42+(-.028+i*.056),.43,.892,.016,.035,n=14)
cyl(S,'light',-1.448,.39,.922,.020,.012,'z',n=20); cyl(S,'black',-1.448,.39,.929,.0165,.002,'z',n=20,b=0)
tube(S,'navy',[(-1.37,.39,.892),(-1.30,.40,.90),(-1.27,.47,.90),(-1.1,.485,.905)],.005,6)
# tool magazine at the left end
box(S,'dark',-1.60,.79,0,.10,.05,1.40,.006,2)
for z in (-.62,.62): box(S,'light',-1.60,.74,z,.07,.10,.05,.004)
for i in range(9):
    z=-.6+i*.15
    for s in (-1,1): box(S,'black',-1.545,.835,z+s*.030,.075,.014,.012,.003)
    box(S,'black',-1.60,.835,z,.05,.014,.085,.003)
    if i==4: continue                                     # this one is in the spindle
    x=-1.535; lathe(S,'steel',x,.835,z,[(.0315,-.010),(.0315,-.004),(.0265,-.002),(.0265,.002),(.0315,.004),(.0315,.011),(.0222,.012),(.0125,.058),(.0125,.063),(.007,.066),(.0095,.074),(.0095,.082),(.004,.085)],n=20)
    lathe(S,'dark',x,.835,z,[(.0215,-.052),(.0245,-.048),(.0245,-.012),(.02,-.010)],n=16)
    cyl(S,('steel','brass')[i%2],x,.758,z,(.006,.009,.004)[i%3],.06,n=10,b=.001)
# electrical cabinet
cx,cz=1.42,-1.80
box(S,'dark',cx,.05,cz,.80,.10,.42,.004); box(S,'light',cx,.95,cz,.82,1.70,.44,.010,2)
box(S,'light',cx,.95,cz+.231,.77,1.63,.018,.007,2)
for y in (.42,1.45): cyl(S,'steel',cx-.40,y,cz+.236,.010,.10,n=10)
box(S,'black',cx+.33,.98,cz+.246,.034,.17,.014,.005,2); cyl(S,'steel',cx+.33,.94,cz+.255,.009,.008,'z',n=12)
for y in (.34,1.50):                                      # filter grilles
    box(S,'light',cx-.12,y,cz+.243,.26,.20,.012,.005)
    for k in range(9): box(S,'grey',cx-.12,y-.078+k*.0195,cz+.251,.215,.007,.012,.001,rot=R('X',.5))
box(S,'yellow',cx+.16,1.28,cz+.243,.085,.085,.006,.002); cyl(S,'red',cx+.16,1.28,cz+.256,.027,.022,'z',n=20,b=.004); box(S,'red',cx+.16,1.28,cz+.274,.014,.058,.018,.004)
quad(S,'decal',cx-.12,1.13,cz+.2412,.12,.12,'z',BOLTL); quad(S,'decal',cx-.12,.70,cz+.2412,.19,.095,'z',PLATE)
for i,m in enumerate(('lampG','lampY','red')): cyl(S,m,cx+.02+i*.06,1.29,cz+.250,.012,.018,'z',n=14,b=.004)
cyl(S,'steel',cx-.30,1.83,cz-.05,.010,.07,n=10); cyl(S,'black',cx-.30,1.875,cz-.05,.030,.02,n=20)
for i,m in enumerate(('lampG','lampY','lampR')): cyl(S,m,cx-.30,1.912+i*.058,cz-.05,.028,.052,n=20,b=.003); cyl(S,'black',cx-.30,1.941+i*.058,cz-.05,.029,.006,n=20,b=.001)
cyl(S,'black',cx-.30,2.09,cz-.05,.029,.012,n=20,b=.004)
for i in range(5): cyl(S,'black',cx-.41-.012,.25+i*.045,cz+.08,.013,.03,'x',n=10)
tube(S,'rubber',[(cx-.42,.25,cz+.08),(cx-.54,.20,cz+.12),(cx-.58,.05,cz+.24),(cx-.50,.022,cz+.55),(1.02,.022,-.95),(1.10,.022,-.5)],.014,8)
tube(S,'rubber',[(cx-.42,.295,cz+.08),(cx-.51,.26,cz+.13),(cx-.54,.05,cz+.28),(cx-.44,.020,cz+.58),(1.08,.020,-.95),(1.16,.020,-.5)],.011,8)
# operator's desk
dx,dz=2.14,.34; Q=T((dx,0,dz))@R('Y',-.42)
def desk(f,m,x,y,z,*a,rot=None,**k):
    r=Q.to_3x3().to_4x4(); p=Q@Vector((x,y,z)); return f('base',m,p.x,p.y,p.z,*a,rot=(r@rot if rot is not None else r),**k)
Z=Matrix.Identity(4)
desk(box,'dark',0,.02,0,.42,.04,.40,.006); desk(box,'light',0,.50,-.03,.14,.95,.11,.008,2)
lean=R('X',-.62); up=R('X',-.16)
desk(box,'light',0,1.01,.06,.52,.07,.30,.012,2,rot=R('X',.30))
kd=R('X',.30-math.pi/2)
p=Q@Vector((-.04,1.0465,.071)); quad(S,'decal',p.x,p.y,p.z,.36,.18,'z',KEYS,rot=Q.to_3x3().to_4x4()@kd)
desk(cyl,'yellow',.20,1.045,.075,.032,.014,rot=R('X',.30)@AX['y'],n=24); desk(cyl,'red',.20,1.066,.081,.024,.030,rot=R('X',.30)@AX['y'],n=24,b=.007,seg=2)
desk(box,'light',0,1.30,-.075,.50,.39,.085,.012,2,rot=up); desk(box,'black',0,1.302,-.0305,.45,.335,.006,.003,rot=up)
p=Q@Vector((0,1.3025,-.0262)); quad(S,'screen',p.x,p.y,p.z,.42,.305,'z',(0,0,1,1),rot=Q.to_3x3().to_4x4()@up)
desk(box,'dark',.285,1.02,.02,.012,.12,.05,.003); desk(box,'orange',.305,1.03,.03,.030,.15,.075,.010,2); desk(cyl,'black',.323,1.03,.03,.026,.012,rot=AX['x'],n=20)
p=Q@Vector((.305,.95,.03)); q=Q@Vector((.24,.62,.05)); w=Q@Vector((.07,.80,.0)); tube(S,'black',[tuple(p),tuple(q),tuple(w)],.006,6)
p=Q@Vector((0,.06,-.06)); tube(S,'rubber',[tuple(p),(2.08,.02,.0),(2.02,.02,-.8),(cx+.30,.03,cz+.24)],.012,8)
# fixed extraction pipe behind the machine
cyl(S,'steel',.35,.20,-1.42,.085,.40,n=28,b=.002); cyl(S,'steel',.35,.41,-1.42,.090,.03,n=28); lathe(S,'steel',.35,0,-1.42,[(.15,0),(.15,.012),(.09,.016),(.086,.06)],n=28)
# boards on a pallet
X0,Z0=-1.15,-2.15
for z in (-.55,0,.55): box(S,'pallet',X0,.055,Z0+z,2.4,.075,.10,.003)
for i in range(9): box(S,'pallet',X0-1.12+i*.28,.103,Z0,.12,.020,1.22,.002)
def eu(f,c): return ((c.x+c.z)/.5,.5+(c.y-yy)/.0185)
for i in range(17):
    yy=.1225+i*.0186; a,b=random.uniform(-.007,.007),random.uniform(-.006,.006)
    box(S,'edge',X0+a,yy,Z0+b,2.44,.0182,1.22,0,uv=eu)
quad(S,'ply',X0+.003,.1225+16*.0186+.0094,Z0,2.44,1.22,'y',(0,0,1,1))

# ================= the bridge, x = 0 at the cutter =================
G='bridge'; bx=.29                                        # centre of the beam
for z in (-1,1):
    s=z; zc=.80*s
    box(G,'steel',bx,.800,zc,.44,.026,.115,.003)           # carriage plate
    for dx in (-.15,.15): 
        box(G,'steel',bx+dx,.766,zc,.105,.036,.066,.003); box(G,'green',bx+dx-.055,.766,zc,.006,.034,.064,.001); box(G,'green',bx+dx+.055,.766,zc,.006,.034,.064,.001); cyl(G,'brass',bx+dx+.062,.772,zc,.004,.010,'x',n=8,b=0)
        for a in (-.035,.035):
            for b in (-.04,.04): bolt(G,bx+dx+a,.813,zc+b*.9,'y',.0065)
    y0=.813                                                # upright
    plate(G,'light',[(bx-.215,y0),(bx+.215,y0),(bx+.215,y0+.10),(bx+.135,1.12),(bx+.135,1.44),(bx-.125,1.44),(bx-.125,1.10),(bx-.215,y0+.10)],zc+s*.018,.075,.006,seg=2)
    plate(G,'dark',[(bx-.155,y0+.055),(bx+.155,y0+.055),(bx+.150,y0+.12),(bx+.088,1.10),(bx+.088,1.38),(bx-.080,1.38),(bx-.080,1.08),(bx-.150,y0+.115)],zc+s*.058,.012,.005)
    for (ax_,ay_) in ((-.13,.075),(.13,.075),(-.055,.54),(.062,.54)): bolt(G,bx+ax_,y0+ay_,zc+s*.0645,'z',.007,s=s)
    # drive: gearbox and motor on the outside, pinion on the rack
    zz=zc+s*.118; box(G,'steel',bx-.02,.862,zc+s*.085,.13,.12,.03,.003)
    cyl(G,'steel',bx-.02,.862,zz+s*.02,.043,.07,'z',n=24); box(G,'black',bx-.02,.862,zz+s*.10,.088,.088,.10,.008,2); box(G,'black',bx-.02,.862,zz+s*.163,.080,.080,.028,.010,2)
    for k in range(5): box(G,'black',bx-.02,.862,zz+s*(.066+k*.016),.094,.094,.005,.002)
    box(G,'dark',bx+.035,.918,zz+s*.12,.03,.035,.035,.004)
    cyl(G,'steel',bx-.02,.716,zc+s*.077,.018,.03,'z',n=16)
    # yellow and black bumpers
    for e in (-1,1): box(G,'rubber',bx+e*.232,.853,zc+s*.018,.030,.085,.085,.008,2); quad(G,'decal',bx+e*.2478,.853,zc+s*.018,.074,.070,'x' if e>0 else '-x',(0,1-62/512,.0625*1.06,1))
quad(G,'decal',bx,.90,.8886,.09,.09,'z',HAND)
# beam: painted steel, rails, rack, edges
box(G,'light',bx,1.27,0,.20,.28,1.60,.010,2)
f=bx-.10
for y in (1.175,1.365):
    box(G,'steel',f-.003,y,0,.008,.055,1.54,.001); box(G,'steel',f-.013,y,0,.014,.026,1.52,.002); box(G,'steel',f-.024,y,0,.010,.030,1.52,.0025)
    for i in range(18): cyl(G,'black',f-.0295,y,-.72+i*.0847,.0045,.0008,'x',n=8,b=0)
box(G,'steel',f-.010,1.27,0,.020,.024,1.52,.002)
for i in range(10): bolt(G,f-.020,1.27,-.68+i*.151,'x',.005,s=-1)
box(G,'navy',bx+.02,1.4165,0,.20,.012,1.50,.003)          # lid
for z in (-1,1):
    box(G,'navy',bx+.005,1.28,z*.905,.30,.36,.022,.010,2)
    for a in (-.125,.125):
        for b in (-.155,.155): bolt(G,bx+.005+a,1.28+b,z*.9158,'z',.006,s=z)
    for k in range(5): box(G,'black',bx-.045,1.19+k*.016,z*.9162,.13,.007,.002,0)
# tray and bracket for the head's cable chain, on top of the beam
box(G,'grey',bx+.045,1.432,.0,.10,.004,1.50,0); box(G,'grey',bx+.094,1.446,.0,.003,.032,1.50,0); box(G,'grey',bx-.004,1.446,.0,.003,.032,1.50,0)
# arm that carries the long chain at the viewer's side
box(G,'dark',bx+.05,.80,.935,.10,.012,.16,.003); box(G,'dark',bx+.05,.755,1.008,.10,.10,.010,.003); 
tube(G,'rubber',[(bx+.05,.745,.965),(bx+.10,.86,.965),(bx+.13,1.02,.955),(bx+.14,1.25,.945),(bx+.12,1.42,.90),(bx+.07,1.452,.78)],.013,8)
tube(G,'rubber',[(bx+.03,.745,.985),(bx+.08,.86,.985),(bx+.115,1.02,.972),(bx+.12,1.25,.955),(bx+.10,1.43,.90),(bx+.05,1.455,.78)],.009,8)
# lubricator and extraction pipe on the back
box(G,'light',bx+.145,1.22,.62,.09,.13,.10,.008,2); cyl(G,'clear',bx+.145,1.115,.62,.036,.08,n=18); box(G,'yellow',bx+.145,1.10,.62,.045,.04,.045,.01)
for z in (-.45,.35): box(G,'steel',bx+.115,1.36,z,.03,.02,.02,.002); 
cyl(G,'alu',bx+.175,1.40,-.40,.062,1.02,'z',n=28,b=.002)
for z in (-.86,-.50,.06): cyl(G,'steel',bx+.175,1.40,z,.0655,.018,'z',n=28)
for z in (-.45,.02): box(G,'dark',bx+.115,1.40,z,.05,.05,.03,.003)
cyl(G,'dark',bx+.175,1.40,.125,.066,.035,'z',n=28)
box(G,'yellow',f-.004,1.27,.79,.004,.10,.0,0) if False else None

# ================= the head, x = z = 0 at the cutter, y at the bed =================
K='head'
box(K,'steel',.149,1.27,0,.020,.30,.27,.004)               # carriage plate on the beam's rails
for y in (1.175,1.365):
    for z in (-.085,.085): box(K,'steel',.169,y,z,.026,.052,.085,.003); box(K,'green',.169,y,z-.045,.024,.050,.005,.001); box(K,'green',.169,y,z+.045,.024,.050,.005,.001)
K='tool'
box(K,'dark',.123,1.30,0,.032,.62,.235,.005,2)             # Z slide
for z in (-.085,.085): box(K,'steel',.103,1.30,z,.012,.60,.022,.002)
box(K,'steel',.088,1.17,0,.018,.40,.215,.004)              # spindle plate
for y in (1.02,1.10,1.20,1.32):
    for z in (-.09,.09): bolt(K,.079,y,z,'x',.007,s=-1)
K='head'
# hood over the slide: folded sheet, open in front
box(K,'navy',.130,1.505,0,.135,.29,.285,.014,2); box(K,'navy',.128,1.30,.137,.060,.20,.010,.004); box(K,'navy',.128,1.30,-.137,.060,.20,.010,.004)
quad(K,'decal',.0620,1.505,.0,.10,.10,'-x',HAND)
for z in (-.05,.05): pass
box(K,'black',.130,1.70,0,.092,.10,.092,.010,2); box(K,'black',.130,1.775,0,.084,.05,.084,.012,2); box(K,'dark',.165,1.735,.055,.03,.03,.03,.004)  # Z motor
for k in range(4): box(K,'black',.130,1.672+k*.018,0,.097,.005,.097,.002)
for z in (-.118,.118): cyl(K,'steel',.066,1.44,z,.0155,.22,n=16); cyl('tool','steel',.066,1.24,z,.006,.22,n=10,b=0); cyl(K,'black',.066,1.55,z,.017,.014,n=16)
K='tool'
# spindle: finned aluminium body, fan on top, steel nose
box(K,'alu',0,1.195,0,.128,.30,.146,.010,2)
for k in range(12):
    y=1.075+k*.0205
    for s in (-1,1): box(K,'dark',-.0005,y,s*.0735,.112,.0095,.004,0)
for k in range(5): box(K,'dark',-.0645,1.10+k*.043,0,.003,.012,.085,0)
quad(K,'decal',-.0668,1.315,.0,.085,.0425,'-x',PLATE)
box(K,'dark',0,1.365,0,.120,.045,.138,.008,2); lathe(K,'black',0,1.388,0,[(.058,0),(.060,.004),(.060,.060),(.054,.068),(.02,.070)],n=30)
for k in range(12): box(K,'dark',.0605*math.cos(k*math.pi/6),1.42,.0605*math.sin(k*math.pi/6),.003,.04,.012,0,rot=R('Y',-k*math.pi/6))
box(K,'black',.012,1.375,.088,.055,.05,.034,.006,2); cyl(K,'steel',.012,1.41,.088,.012,.026,n=12)
lathe(K,'steel',0,.94,0,[(.036,0),(.040,.004),(.040,.028),(.050,.034),(.050,.078),(.058,.084),(.058,.106)],n=32)
for k in range(6): bolt(K,.049*math.cos(k*1.047+.5),1.026,.049*math.sin(k*1.047+.5),'y',.004,s=-1)
lathe(K,'dark',0,.896,0,[(.017,0),(.021,.003),(.021,.028),(.025,.030),(.025,.044)],n=24)       # collet nut
# the cutter: two flutes, tip at the bed
bm=bmesh.new(); n=22; rows=[]
for i in range(n+1):
    y=-.0005+i*.045/n; a=i*.42; rows.append([bm.verts.new((r*math.cos(a+t),y,r*math.sin(a+t))) for r,t in ((.006,0),(.0033,.95),(.0033,2.2),(.006,math.pi),(.0033,math.pi+.95),(.0033,math.pi+2.2))])
for a,b in zip(rows,rows[1:]):
    for j in range(6): bm.faces.new((a[j],b[j],b[(j+1)%6],a[(j+1)%6]))
bm.faces.new(rows[0]); bm.faces.new(rows[-1][::-1]); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); finish(bm,'steel',K,flat=True,M=T((0,H,0)))
cyl(K,'steel',0,H+.063,0,.006,.04,n=12,b=0)
# extraction shoe: clear plate, clear skirt in front, brush all round
def ring(rx,rz,p,n): 
    o=[]
    for i in range(n):
        t=i*2*math.pi/n; c_,s_=math.cos(t),math.sin(t); o.append((rx*math.copysign(abs(c_)**p,c_),rz*math.copysign(abs(s_)**p,s_)))
    return o
def shell(m,out,inn,y0,y1,b=.0015,cx=.03):
    bm=bmesh.new(); n=len(out); L=[[bm.verts.new((x+cx,y,z)) for x,z in P] for P,y in ((out,y0),(out,y1),(inn,y1),(inn,y0))]
    for a in range(4):
        A,B=L[a],L[(a+1)%4]
        for i in range(n): bm.faces.new((A[i],B[i],B[(i+1)%n],A[(i+1)%n]))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); return finish(bm,m,K,flat=True)
o_=ring(.135,.145,.55,56)
shell('clear',o_,ring(.045,.045,1,56),.912,.920); shell('dark',ring(.138,.148,.55,56),ring(.128,.138,.55,56),.892,.914)
for q,off in ((.131,0),(.126,.37),(.121,.7)):
    bm=bmesh.new(); P=ring(q,q+.010,.55,56); n=56; A=[bm.verts.new((x+.03,.900,z)) for x,z in P]; B=[bm.verts.new((x*1.012+.03,.8425,z*1.012)) for x,z in P]
    lay=None
    for i in range(n): bm.faces.new((A[i],A[(i+1)%n],B[(i+1)%n],B[i]))
    idx={v:i for i,v in enumerate(A)}|{v:i for i,v in enumerate(B)}
    bm.verts.ensure_lookup_table(); bm.verts.index_update(); ia={v.index:(i,1) for i,v in enumerate(A)}|{v.index:(i,0) for i,v in enumerate(B)}
    fc={}
    def u(f,c,ia=ia,off=off):
        ids=[ia[v.index] for v in f.verts]; me=min(f.verts,key=lambda v:(v.co-c).length); i,t=ia[me.index]
        if i==0 and any(k==n-1 for k,_ in ids): i=n
        return (i/n*2+off,t)
    finish(bm,'brush',K,uv=u)
for a in (.06,.62,math.pi-.62,math.pi-.06): pass
for z in (-.075,.075): cyl(K,'steel',.10,.985,z*1.45,.006,.14,n=10,b=0); cyl(K,'black',.10,.928,z*1.45,.012,.016,n=12); box(K,'dark',.105,1.05,z*1.45,.05,.02,.03,.003)
lathe(K,'dark',.045,.918,-.092,[(.050,0),(.050,.012),(.043,.018),(.043,.075),(.046,.078),(.046,.086)],n=28)      # hose socket
K='tool'
# cables from the spindle to the beam
tube(K,'rubber',[(.012,1.42,.088),(.012,1.53,.11),(.05,1.66,.155),(.16,1.70,.165),(.26,1.67,.14),(.335,1.585,.07)],.011,8)
tube('head','rubber',[(.165,1.735,.07),(.20,1.76,.11),(.27,1.71,.12),(.335,1.585,.06)],.007,8)
tube(K,'navy',[(-.02,1.40,.06),(-.03,1.50,.10),(.05,1.60,.145),(.17,1.66,.15),(.335,1.585,.08)],.004,6)
K='head'
box(K,'dark',.262,1.578,.10,.17,.006,.09,.002); box(K,'dark',.335,1.566,.05,.075,.022,.05,.003); box(K,'dark',.190,1.53,.10,.012,.10,.09,.002)

# ================= one link of each cable chain, along +x, centred =================
for name,p,w,h in (('linkA',.056,.078,.046),('linkB',.040,.060,.034)):
    for s in (-1,1): box(name,'black',0,0,s*(w/2-.004),p*1.22,h,.007,.0035,1); box(name,'black',p*.5,0,s*(w/2-.0095),p*.55,h*.72,.004,.0015)
    for s in (-1,1): box(name,'black',0,s*(h/2-.003),0,p*.46,.005,w-.012,.0015)
    for s in (-1,1): cyl(name,'black',p*.5,0,s*(w/2+.0005),h*.17,.003,'z',n=10,b=.001)
# ================= the board and the floor =================
def bu(f,c): return ((c.x+c.z)/.5,.5+(c.y-(H+.009))/.018)
box('board','edge',0,H+.009,0,2.44,.018,1.22,0,uv=bu); quad('board','ply',0,H+.0183,0,2.44,1.22,'y')
quad('floor','floor',.3,0,-.4,10,7.6,'y',(0,0,2.5,1.9))
tri=0
for k,v in NODES.items():
    n=sum(len(p.vertices)-2 for o in v for p in o.data.polygons); tri+=n; print(k,len(v),n)
print('triangles',tri)
