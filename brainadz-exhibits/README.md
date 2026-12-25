# BrainADZ Exhibits website

An interactive version of brainadzexhibits.com, the sister of `brainadz-live`: a stall goes from design to reality as you scroll. No build step and no outside services: upload this folder to any web host.

- `index.html`: the page and its wording. `css/site.css`: the styling.
- `js/data.js`: numbers, services, case studies, client words, questions, people and offices. **Start here to change facts.**
- `js/projects-data.js`: 512 stalls with client, show, city, size and year, taken from the photo gallery on brainadzexhibits.com (649 there, 512 with a size). A photo name at the end of a row points to `img/p/`.
- `js/stall.js`: the 3D stall. One set of rules builds every size and type, as a line drawing, in bare plywood and finished. The opening picture, the scroll story and the planner all use it.
- `js/hero.js`: the opening picture with the line you drag. The visitor's name and colour are drawn into the picture live. `js/names.js`: where the name stands.
- `js/story.js`: the ten steps, their timing (`STEPS`) and the camera. `js/scenery.js`: plot, cutting machine, truck and hall. `js/letters.js`: turns the name into outlines for cutting and for 3D letters.
- `js/planner.js`, `js/projects.js`, `js/match.js`, `js/enquiry.js`: one file per section. The enquiry opens WhatsApp or email with everything filled in; nothing is stored on a server.
- `js/stage.js`: camera, light and the drawing loop, which lowers the resolution on slow machines and rests when nothing moves.
- Without WebGL the steps become a plain list and the rest of the page still works. With reduced motion switched on, scenes change without sliding.

Run it locally from this folder, then open http://localhost:8000:

```bash
python3 -m http.server 8000
```

## Pictures

`img/hero-real.webp` is rendered in Blender from the same 3D stall, so it lines up with the drawing. Everything else in `img/` is from brainadzexhibits.com: project photos, team, crew, award, logos, and the design and photo of the Tadano stand.

To render the opening picture again, serve this folder, export the stalls, then render (Playwright and the `bpy` Python package are needed):

```bash
node tools/hero/export.cjs http://127.0.0.1:8000
```

```bash
python tools/hero/hall.py -- 2560 1440 90 real.png
```

Add `mask` at the end for the picture that marks which parts take the brand colour. The camera is in `tools/hero/cam.json` and must match `CAM` in `js/hero.js`.

## Check before going live

- The old site gives different totals on different pages. This site uses the ones from its home page: 19+ years, 4,400+ projects, 1,950+ clients, 57+ venues, 100,000 m², 87% repeat clients.
- The amounts in the costing step are measured from the sample 9 × 6 m stall. They are not a price list.
- The old site publishes no lead times, so none are given.
