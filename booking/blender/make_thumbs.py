"""Smaller copies of the renders for the app's cards: renders/sm/*.jpg, 640 px wide.

    blender --background --python blender/make_thumbs.py
"""

import os

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "public", "venue", "renders")
OUT = os.path.join(SRC, "sm")
WIDTH = 640


def main():
    os.makedirs(OUT, exist_ok=True)
    scene = bpy.context.scene
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 78
    for name in sorted(os.listdir(SRC)):
        if not name.endswith(".jpg"):
            continue
        img = bpy.data.images.load(os.path.join(SRC, name))
        w, h = img.size
        img.scale(WIDTH, round(WIDTH * h / w))
        # Plain pixels: no view transform on the way out (the render already has it).
        img.filepath_raw = os.path.join(OUT, name)
        img.file_format = "JPEG"
        img.save(filepath=os.path.join(OUT, name), quality=78)
        bpy.data.images.remove(img)
        print("Wrote", os.path.join("renders", "sm", name))


main()
