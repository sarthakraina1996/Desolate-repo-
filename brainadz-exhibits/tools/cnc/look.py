import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from model import *; import light
out,yaw,pitch,Rr,tx,ty,tz,gx,hz,spp=sys.argv[1],*map(float,sys.argv[2:11])
W=int(sys.argv[11]) if len(sys.argv)>11 else 1120
light.lights(); light.cycles(int(spp)); light.view(None,yaw,pitch,Rr,(tx,ty,tz),W=W,Hh=int(W*.625))
for k,v in NODES.items():
    for o in v:
        if k=='bridge': o.location.x+=gx
        if k in('head','tool'): o.location.x+=gx; o.location.y-=hz
        if k.startswith('link'): o.location=(-1.3 if k=='linkA' else -1.15,-1.3,.9)
sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.2; sc.render.filepath=out; bpy.ops.render.render(write_still=True)
