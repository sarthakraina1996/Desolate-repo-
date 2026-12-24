# BrainADZ Live website

The interactive version of the brainadzlive.com home page: same menu, wording, colours and product names, with live displays built in. No build step and no outside services: upload this folder to any web host.

- `index.html`: the page. `css/site.css`: the styling.
- `js/data.js`: products, specifications, industries, software and clients. **Start here to change facts.**
- `js/content.js`: the artwork that plays on every screen. `js/apps.js`: the touch apps (ordering, showroom, wayfinding, teaching board).
- `js/models.js`: the 3D displays and their inside parts.
- `js/story.js`, `touch.js`, `range.js`, `led.js`, `cms.js`, `systems.js`: one file per section.
- `js/rooms.js`: the "Which standee fits your space" section. `js/photo.js`: puts live screens into the rendered rooms. `js/scenes.js`: where the screens sit in each picture.
- `js/ui.js`: the B remote and the enquiry form, which opens WhatsApp or email with the list filled in.
- `img/rooms/`, `img/food/`: rendered in Blender from the same 3D models, with CC0 furniture and textures from Poly Haven. `img/products/` and `img/about.webp` are from brainadzlive.com.
- Menu links to About, Blog, Case Studies and the rest go to the pages already on brainadzlive.com.

Run it locally from this folder, then open http://localhost:8000:

```bash
python3 -m http.server 8000
```

Make a one-file copy that opens with a double click (needs `npm i esbuild` somewhere; point `ESBUILD_FROM` at that folder):

```bash
ESBUILD_FROM=/path/to/folder/ node tools/single-file.mjs brainadz-live.html
```

The café, menu, stock, customers and orders are samples. LED module and cabinet sizes in `js/led.js` are typical industry sizes, not from the booklet.
