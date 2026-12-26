# a quick picture of the truck without baking: look.py out.png yaw pitch radius x y z samples [width] [nodes]
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scene import *
out, yaw, pitch, rad, x, y, z, spp = sys.argv[1], *map(float, sys.argv[2:9]); W = int(sys.argv[9]) if len(sys.argv) > 9 else 1100
names = sys.argv[10].split(',') if len(sys.argv) > 10 else ['cab', 'wing', 'body', 'front', 'rear'] + [f'c{i}' for i in range(7)]
build(names); daylight(); cycles(int(spp), True); view(yaw, pitch, rad, (x, y, z), W, int(W * .6)); sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.render.filepath = out; bpy.ops.render.render(write_still=True)
