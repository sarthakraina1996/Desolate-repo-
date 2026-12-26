# BrainADZ Live website

The interactive version of the brainadzlive.com home page: same menu, wording, colours and product names, with live displays built in. No build step and no outside services: upload this folder to any web host.

- `index.html`: the home page. `software.html`: the software page. `about.html`: About us. `guides.html`: the Blog, six short buying guides. `privacy-policy.html`, `terms-and-conditions.html`, `return-policy.html`: the policies. `css/site.css`: the styling, `css/software.css` and `css/pages.css`: extra styling for the other pages. The top bar and footer are repeated in all seven pages: change them together.
- `js/data.js`: products, specifications, industries, software and clients. **Start here to change facts.**
- `js/content.js`: the artwork that plays on every screen. `js/apps.js`: the touch apps (ordering, showroom, wayfinding, Bright Board). `js/meet.js`: the meeting screen on the digital board.
- `js/models.js`: the 3D displays and their inside parts, shaped after the product photos in the booklet. The standees can stand on wheels: `mounts` in `js/data.js` says which ones offer it, `castor` in `js/models.js` is the wheel. `js/solid.js`: the rounded metal and glass shapes they are made of. `js/studio.js`: the light around them: a photo studio with lamps, soft shadows, the floor's reflection and fine surface detail. `js/stage.js`: draws them only while they can be seen, and drops detail on slow machines.
- `js/hero.js`: the opening picture and its four places. `js/software.js`: the software page demos (Bluetooth beacons, kitchen, office check-in). `js/services.js`: the custom software list. `js/menu.js`: the top bar, used by every page.
- `js/story.js`, `touch.js`, `range.js`, `led.js`, `cms.js`, `systems.js`: one file per section.
- `js/industries.js`: the industries section, with `js/signs.js` for what plays on its screens. `js/plan.js`: the four-question planner; its rules are at the top of the file. `js/work.js`: photos of installed displays, listed in `js/data.js`. `js/clients.js`: the client wall; names, kinds and photos are in `CLIENTS` in `js/data.js`. To add a client's photo, add the picture to `ACTION` and put its name in that client's line. `js/guides.js`: the interactive parts of the guides.
- `js/boards.js`: the digital board section, with its meeting room and classroom. `js/about.js`: About us, with the six project stages, the numbers and the offices.
- `js/rooms.js`: the "Which standee fits your space" section. `js/photo.js`: puts live screens into the rendered rooms. `js/scenes.js`: where the screens sit in each picture.
- `js/ui.js`: the B remote and the enquiry form, which opens WhatsApp or email with the list filled in.
- `img/rooms/`: store, restaurant, reception, event, charging and menu board pictures are frames from the videos and pictures on brainadzlive.com. `img/soft/`: our own software with sample names. The café, meeting room, classroom, hall, reception desk, A-frame, table, size line-up and `img/food/` are rendered in Blender from the same 3D models, with CC0 furniture and textures from Poly Haven. `img/surface/oak.webp`: CC0 oak from Poly Haven. `img/ads/`: pictures for the sample adverts, from brainadzlive.com and BrainADZ Live's own product picture; the water bottle is rendered in Blender. `img/soft/board-*` are Bright Board screens with a sample lesson written on them. `img/team/`, `img/board/` (screens of the Bright Board app), the digital board, LED and LFD pictures in `img/products/` and `img/about.webp` are from brainadzlive.com. The standees and kiosks in `img/products/` are pictures of our 3D models.
- The three policies carry the wording of brainadzlive.com unchanged; only links were added. The file names match the old addresses (`/privacy-policy` and so on), so ask the web host to serve pages without `.html` and old links keep working. `js/policy.js`: the list beside the text.

Run it locally from this folder, then open http://localhost:8000:

```bash
python3 -m http.server 8000
```

Make a one-file copy that opens with a double click (needs `npm i esbuild` somewhere; point `ESBUILD_FROM` at that folder):

```bash
ESBUILD_FROM=/path/to/folder/ node tools/single-file.mjs brainadz-live.html
```

The café, menu, stock, customers, orders, the meeting on the digital board and everything on the screens in the industries section are samples. LED module and cabinet sizes in `js/led.js` are typical industry sizes, not from the booklet. LED viewing distance follows the usual rule: 1 metre for each millimetre of pitch, and about 3.4 times that before no dot can be seen. `img/map.svg` is drawn from Natural Earth (public domain) and shows land only, no borders.
