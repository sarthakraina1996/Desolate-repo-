"""Renders a still of the stadium with Cycles (used as the event page backdrop).

Run after build_stadium.py:
  blender --background booking/blender/jln_stadium.blend --python booking/blender/render_preview.py
or: python booking/blender/render_preview.py   (with the bpy module)
"""

import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "public", "venue", "stadium-render.jpg"))

if not bpy.data.filepath:
    bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, "jln_stadium.blend"))

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
samples = int(args[0]) if args else 48

scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.render.resolution_x = 1600
scene.render.resolution_y = 900
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 82
scene.view_settings.view_transform = "AgX"
scene.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print("Rendered", OUT)
