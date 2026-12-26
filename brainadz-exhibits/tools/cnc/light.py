# workshop light: five long lamps, a window wall, pale walls
import bpy, math
from mathutils import Vector
def lights():
    sc=bpy.context.scene; w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.80,.86,.95,1); w.node_tree.nodes['Background'].inputs[1].default_value=.42
    def area(x,y,z,sx,sy,e,col,to):
        l=bpy.data.lights.new('l','AREA'); l.shape='RECTANGLE'; l.size=sx; l.size_y=sy; l.energy=e; l.color=col; o=bpy.data.objects.new('l',l); sc.collection.objects.link(o)
        o.location=(x,-z,y); o.rotation_euler=(Vector((to[0],-to[2],to[1]))-o.location).to_track_quat('-Z','Y').to_euler()
    for z in (-3.4,-1.2,1.0,3.2): area(.2,5.2,z,7.5,.28,150,(1,.965,.90),(.2,0,z))
    area(-6.5,3.2,3.6,4.5,3.0,330,(.88,.94,1),(0,.8,0))
    area(5.5,3.0,5.0,2.5,2.5,70,(1,.96,.9),(0,.8,0))
def view(p,yaw,pitch,R,t,fov=26,W=1120,Hh=700):
    sc=bpy.context.scene; c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); sc.collection.objects.link(o); sc.camera=o
    e=Vector((t[0]+R*math.sin(yaw)*math.cos(pitch),t[1]+R*math.sin(pitch),t[2]+R*math.cos(yaw)*math.cos(pitch)))
    b=lambda v:Vector((v[0],-v[2],v[1])); o.location=b(e); o.rotation_euler=(b(t)-b(e)).to_track_quat('-Z','Y').to_euler()
    c.sensor_fit='VERTICAL'; c.angle=math.radians(fov); sc.render.resolution_x=W; sc.render.resolution_y=Hh
def cycles(spp):
    sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=spp; sc.cycles.use_denoising=True; sc.cycles.denoiser='OPENIMAGEDENOISE'; sc.cycles.max_bounces=6; sc.cycles.transparent_max_bounces=16; sc.cycles.caustics_reflective=sc.cycles.caustics_refractive=False; sc.cycles.sample_clamp_indirect=5
