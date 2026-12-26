# python3 pics.py <folder with the PNG files> <site folder>
import sys, glob, os
from PIL import Image
src, site = sys.argv[1:3]
for what, to, size in (('things', 'kit', (480, 336)), ('plans', 'plans', (640, 400))):
    for f in glob.glob(f'{src}/{what}-*.png'):
        im = Image.open(f).convert('RGBA')
        paper = f[:-4] + '.txt'
        ground = open(paper).read().strip() if os.path.exists(paper) else '#eef0f5'
        bg = Image.new('RGBA', im.size, '#eef0f5' if ground == '#fbfbf9' else ground)
        bg.alpha_composite(im)
        name = os.path.basename(f)[len(what) + 1:-4]
        bg.convert('RGB').resize(size, Image.LANCZOS).save(f'{site}/img/{to}/{name}.webp', quality=80, method=6)
