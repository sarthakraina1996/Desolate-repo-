# BrainADZ Live website

An interactive 3D site for the BrainADZ Live displays, LED walls and software. No build step and no outside services: upload this folder to any web host.

- `index.html`: the page. `css/site.css`: the styling.
- `js/data.js`: products, specifications, industries, software and clients. **Start here to change facts.**
- `js/content.js`: the artwork that plays on every screen. `js/apps.js`: the touch apps (ordering, showroom, wayfinding, teaching board).
- `js/models.js`: the 3D displays and their inside parts.
- `js/story.js`, `touch.js`, `range.js`, `led.js`, `cms.js`, `systems.js`: one file per section.
- `js/ui.js`: the B remote and the quote form, which opens WhatsApp or email with the list filled in.
- `img/lineup.webp`, `img/share.jpg`: rendered in Blender from the same 3D models.

Run it locally from this folder, then open http://localhost:8000:

```bash
python3 -m http.server 8000
```

Make a one-file copy that opens with a double click (needs `npm i esbuild` somewhere; point `ESBUILD_FROM` at that folder):

```bash
ESBUILD_FROM=/path/to/folder/ node tools/single-file.mjs brainadz-live.html
```

The café, menu, stock, customers and orders are samples. LED module and cabinet sizes in `js/led.js` are typical industry sizes, not from the booklet.
