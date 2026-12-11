"""Renders BrainADZ Arena with Cycles: the whole bowl in each set-up and the
view from every area, for the app (public/venue/renders/*.jpg).

Run after build_arena.py:
  blender --background booking/blender/arena.blend --python booking/blender/render_views.py -- [samples] [names...]
or: python booking/blender/render_views.py -- 64            (with the bpy module)
"""

import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "public", "venue", "renders"))
A = 10.0

if not bpy.data.filepath:
    bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, "arena.blend"))

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SAMPLES = int(args[0]) if args else 64
ONLY = set(args[1:])
SCALE = float(os.environ.get("RENDER_SCALE", "1"))
with open(os.path.join(HERE, "..", "public", "venue", "venue.json")) as fh:
    import json

    VENUE = json.load(fh)


def suite_camera():
    """Inside a north-side suite, near the middle of its back wall."""
    s = min((s for s in VENUE["sections"] if s["tier"] == "suite" and s["centre"][1] > 0),
            key=lambda s: abs(s["centre"][0] + 8))
    x, y, _ = s["centre"]
    k = 100.3 / math.hypot(x, y) if abs(x) > A else 1.0
    k = 98.6 / math.hypot(x, y) if abs(x) > A else 1.0
    return (x, 98.6, 14.3) if abs(x) <= A else (x * k, y * k, 14.3)

scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = SAMPLES
scene.cycles.adaptive_threshold = 0.03
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
scene.cycles.caustics_reflective = False
scene.cycles.caustics_refractive = False
scene.render.use_persistent_data = True
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 84
scene.view_settings.view_transform = "AgX"
try:
    scene.view_settings.look = "AgX - Medium High Contrast"
except TypeError:
    pass


def point_u(u, r):
    u %= 5.0
    seg = min(int(u), 4)
    f = u - seg
    if seg == 0:
        th = f * math.pi / 2
        return A + r * math.cos(th), r * math.sin(th)
    if seg == 1:
        return A - f * 2 * A, r
    if seg == 2:
        th = math.pi / 2 + f * math.pi
        return -A + r * math.cos(th), r * math.sin(th)
    if seg == 3:
        return -A + f * 2 * A, -r
    th = 1.5 * math.pi + f * math.pi / 2
    return A + r * math.cos(th), r * math.sin(th)


def look_at(ob, target):
    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def link(ob):
    scene.collection.objects.link(ob)
    return ob


# --- Lights -----------------------------------------------------------------

LIGHTS = {"flood": [], "stands": [], "stage": [], "wash": []}


def spot(name, loc, target, energy, size_deg, color=(1, 1, 1), blend=0.4, radius=0.5):
    ld = bpy.data.lights.new(name, "SPOT")
    ld.energy = energy
    ld.color = color
    ld.spot_size = math.radians(size_deg)
    ld.spot_blend = blend
    ld.shadow_soft_size = radius
    ob = link(bpy.data.objects.new(name, ld))
    ob.location = loc
    look_at(ob, target)
    return ob


def area(name, loc, target, energy, size, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy = energy
    ld.color = color
    ld.size = size
    ob = link(bpy.data.objects.new(name, ld))
    ob.location = loc
    look_at(ob, target)
    return ob


def make_lights():
    # Floodlights on the roof ring: half aimed across the field, half at the stands.
    for k in range(36):
        u = 5.0 * k / 36
        x, y = point_u(u, 85.0)
        tx, ty = point_u(u + 2.5, 30.0 + 25.0 * (k % 3) / 2)
        LIGHTS["flood"].append(spot(f"Flood{k}", (x, y, 50.4), (tx, ty, 0), 26000, 70, (1, 0.97, 0.92), 0.6, 1.5))
    for k in range(24):
        u = 5.0 * (k + 0.5) / 24
        x, y = point_u(u, 84.0)
        tx, ty = point_u(u, 108.0)
        LIGHTS["stands"].append(spot(f"StandLight{k}", (x, y, 49.0), (tx, ty, 14.0), 22000, 75, (1, 0.95, 0.88), 0.7, 2.0))
    # Concert: coloured stage spots and washes over the crowd.
    cols = [(1.0, 0.15, 0.75), (0.25, 0.35, 1.0), (0.6, 0.2, 1.0), (0.1, 0.8, 1.0)]
    for k in range(10):
        y = -24 + k * 48 / 9
        c = cols[k % 4]
        LIGHTS["stage"].append(spot(f"StageSpot{k}", (-60.5, y, 24.6), (-20 + 30 * (k % 3), y * 2.2, 0), 60000, 22, c, 0.3, 0.2))
    for k in range(6):
        y = -20 + k * 8
        LIGHTS["stage"].append(spot(f"StageFront{k}", (-45, y * 1.5, 14), (-76, y * 0.5, 8), 30000, 35, (1, 0.6, 0.9), 0.5, 0.5))
    for k in range(12):
        u = 5.0 * (k + 0.25) / 12
        x, y = point_u(u, 90.0)
        tx, ty = point_u(u, 110.0)
        LIGHTS["wash"].append(spot(f"Wash{k}", (x, y, 48.0), (tx, ty, 18.0), 9000, 80,
                                   cols[k % 3], 0.8, 3.0))


def beams():
    """Visible light beams from the stage rig (concert only), as glowing cones."""
    m = bpy.data.materials.new("Beam")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    add = nt.nodes.new("ShaderNodeAddShader")
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (0.7, 0.35, 1.0, 1)
    em.inputs["Strength"].default_value = 0.12
    nt.links.new(tr.outputs[0], add.inputs[0])
    nt.links.new(em.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], out.inputs["Surface"])
    parent = bpy.data.objects.get("MODE_concert")
    for k in range(8):
        y = -21 + k * 6
        bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.2, radius2=4.0, depth=70, end_fill_type="NOTHING")
        ob = bpy.context.active_object
        ob.name = f"Beam{k}"
        base = Vector((-61.0, y, 25.0))
        d = Vector((0.55, y * 0.012, 0.75 if k % 2 else 0.45)).normalized()
        ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
        ob.location = base + d * 35
        ob.data.materials.append(m)
        ob.visible_shadow = False
        ob.parent = parent


def set_mode(mode):
    groups = {n: bpy.data.objects.get(f"MODE_{n}") for n in ("cricket", "football", "concert")}

    def top_group(ob):
        while ob.parent:
            ob = ob.parent
        return ob

    for ob in scene.objects:
        g = top_group(ob)
        for name, grp in groups.items():
            if g == grp:
                ob.hide_render = name != mode


def setup(mode, night):
    set_mode(mode)
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    sky = nt.nodes.new("ShaderNodeTexSky")
    sky.sky_type = "MULTIPLE_SCATTERING"
    sky.sun_elevation = math.radians(-6.0 if night else 1.0)
    sky.sun_rotation = math.radians(180.0)  # setting in the west, over the stage end
    sky.sun_disc = False
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.7 if night else 0.5
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(sky.outputs[0], bg.inputs[0])
    nt.links.new(bg.outputs[0], out.inputs[0])
    for ob in LIGHTS["flood"]:
        ob.data.energy = 9000 if night else 26000
    for ob in LIGHTS["stands"]:
        ob.data.energy = 9000 if night else 22000
    for ob in LIGHTS["stage"] + LIGHTS["wash"]:
        ob.hide_render = not night
    scene.view_settings.exposure = 0.0


def camera(loc, target, lens):
    cam = bpy.data.objects.get("RenderCam")
    if not cam:
        cam = link(bpy.data.objects.new("RenderCam", bpy.data.cameras.new("RenderCam")))
    cam.location = loc
    look_at(cam, target)
    cam.data.lens = lens
    cam.data.clip_start = 0.05
    cam.data.clip_end = 2000
    scene.camera = cam


STAGE = (-74.0, 0.0, 9.0)


def on_row(u, r0, depth, h0, rise, row, eye=1.2):
    r = r0 + row * depth
    x, y = point_u(u, r)
    return (x, y, h0 + row * rise + eye)


SHOTS = [
    # name, mode, night, camera, target, lens, size
    ("overview-cricket", "cricket", False, (106.0, -38.0, 27.0), (-30.0, 12.0, 2.0), 15, (1600, 900)),
    ("overview-football", "football", False, on_row(0.55, 111.425, 0.85, 32.0, 0.64, 5, 1.3), (-8.0, -6.0, 0.0), 16, (1600, 900)),
    ("overview-concert", "concert", True, (110.0, 0.0, 22.6), (-60.0, 0.0, 9.0), 17, (1600, 900)),
    ("view-lower", "concert", True, on_row(1.15, 75.0, 0.85, 2.0, 0.38, 5), STAGE, 20, (1280, 720)),
    ("view-club", "concert", True, on_row(1.45, 95.6, 0.88, 18.4, 0.52, 3), STAGE, 20, (1280, 720)),
    ("view-middle", "concert", True, on_row(0.6, 95.6, 0.88, 18.4, 0.52, 8), STAGE, 22, (1280, 720)),
    ("view-upper", "concert", True, on_row(3.6, 111.425, 0.85, 32.0, 0.64, 11), STAGE, 22, (1280, 720)),
    ("view-suite", "concert", True, suite_camera(), (-50.0, 10.0, 4.0), 16, (1280, 720)),
    ("view-floor", "concert", True, (-24.0, -27.0, 1.5), STAGE, 22, (1280, 720)),
    ("view-pit", "concert", True, (-45.0, -15.0, 1.75), (-74.0, 0.0, 10.0), 18, (1280, 720)),
]

# The same seats set up for sport: looking at the middle of the field.
FIELD = (0.0, 0.0, 0.0)
_BASE = list(SHOTS)
for _sport in ("cricket", "football"):
    for _name, _mode, _night, _loc, _target, _lens, _size in _BASE:
        if _name.startswith("view-") and _name not in ("view-floor", "view-pit"):
            SHOTS.append((f"{_name}-{_sport}", _sport, True, _loc, FIELD, _lens - 2, _size))


def main():
    os.makedirs(OUT, exist_ok=True)
    make_lights()
    beams()
    wl = bpy.data.materials.get("WarmLight")  # bright enough for the app, too hot for Cycles
    if wl and wl.use_nodes:
        for n in wl.node_tree.nodes:
            if n.type == "BSDF_PRINCIPLED":
                n.inputs["Emission Strength"].default_value = 2.0
    for name, mode, night, loc, target, lens, (w, h) in SHOTS:
        if ONLY and name not in ONLY:
            continue
        setup(mode, night)
        camera(loc, target, lens)
        scene.render.resolution_x = int(w * SCALE)
        scene.render.resolution_y = int(h * SCALE)
        scene.render.filepath = os.path.join(OUT, f"{name}.jpg")
        bpy.ops.render.render(write_still=True)
        print("Rendered", name, flush=True)


main()
