# BrainADZ Exhibits website

An interactive version of brainadzexhibits.com, the sister of `brainadz-live`: a stall goes from design to reality as you scroll. No build step and no outside services: upload this folder to any web host.

- `index.html`: the page and its wording. `css/site.css`: the styling.
- `js/data.js`: numbers, services, case studies, client words, questions, people and offices. **Start here to change facts.**
- `js/projects-data.js`: 512 stalls with client, show, city, size and year, taken from the photo gallery on brainadzexhibits.com (649 there, 512 with a size). A photo name at the end of a row points to `img/p/`.
- `js/stall.js`: the 3D stall. One set of rules builds every size and type, as a line drawing, in bare plywood and finished. The opening picture, the scroll story and the planner all use it.
- `js/hero.js`: the opening picture with the line you drag. The visitor's name and colour are drawn into the picture live. `js/names.js`: where the name stands.
- `js/story.js`: the ten steps, their timing (`STEPS`) and the camera. `js/pace.js`: how much scrolling each step gets and how fast it may play; after a change, set the height of `.story` in `css/site.css` to `SCREENS` plus one, times 100vh. `js/scenery.js`: plot and hall. `js/truck.js`: the delivery truck. `js/router.js`: the machine that cuts the letters. `js/letters.js`: turns the name into outlines for cutting and for 3D letters.
- `js/planner.js`, `js/projects.js`, `js/match.js`, `js/enquiry.js`: one file per section. The enquiry opens WhatsApp or email with everything filled in; nothing is stored on a server.
- `js/stage.js`: camera, light and the drawing loop, which lowers the resolution on slow machines and rests when nothing moves. `js/studio.js`: what makes the planner's picture look real: shade in corners and under furniture, floors that mirror, the glow of lamps. Slow devices give this up step by step.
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

## The cutting machine

The CNC router in the story is modelled in Blender, with Blender's light baked onto it, and moves live so that it cuts the visitor's own name. `js/router.js` moves it. `js/cnc-mesh.js` (shapes) and `img/cnc/` (light and materials) are made by the scripts in `tools/cnc`: `model.py` holds every part with its size in metres.

To make them again after a change, run these from this folder. They need the `bpy` Python package and take about ten minutes; working files go to `/tmp/cnc`.

```bash
python3 tools/cnc/tex.py
```

```bash
for j in "board 200" "floor 64" "sh0 64" "shA 64" "shB 64" "bridge 80" "head 100" "tool 80" "base 40"; do python tools/cnc/bake.py $j; done
```

```bash
python3 tools/cnc/pack.py .
```

For a quick picture without baking: `python tools/cnc/look.py /tmp/cnc/look.png -.5 .4 9.5 .35 .9 .1 -.1 .1 24`.

## The truck

The delivery truck is modelled and lit in Blender in the same way. `js/truck.js` loads the crates, draws the curtain shut, turns the wheels and draws what is printed on it (curtain, door, crates, number plate). `js/truck-mesh.js` (shapes) and `img/truck/` (light) are made by `tools/truck`: `model.py` holds every part with its size in metres. It needs `bpy`; working files go to `/tmp/truck`.

```bash
for j in "wheels 1" "ground 160" "cab 72" "wing 100" "load 64" "body 56"; do python tools/truck/bake.py $j; done
```

```bash
python3 tools/truck/pack.py .
```

For a quick picture without baking: `python tools/truck/look.py /tmp/truck/look.png .42 .1 17 .9 1.75 0 16 1300`.

## The planner

| File | What is in it |
| --- | --- |
| `js/kit.js` | Everything a visitor can put on a stall. Add new things at the end of the list, because plan codes count from the top. The same goes for `LIGHT_KEYS` in `js/lights.js`. |
| `js/plans.js` | The ready-made stalls to start from. |
| `js/layout.js` | The rules for what fits where, for lining things up while they are moved, and for Tidy up. |
| `js/lights.js` | Warm, white and dim light: colours, strength, where the spotlights aim, and the words about what each light does. |
| `js/planner.js` | The controls, the 3D view, undo, saving and plan codes. |
| `js/pieces-mesh.js` | The shapes modelled in Blender: chairs, sofas, plants, lamps, products, the machine, the coffee maker. `js/pieces.js` puts them on the stall, `js/inflate.js` unpacks them. |

Things come in two kinds. Large ones (counters, rooms, walls) line up with the stall and keep a way past them. Single items are marked `free` in `js/kit.js` and go anywhere there is room: on the floor, or on any top (`tops`) of a desk, table or plinth, and they move along with it. Single lights are items too. The ones that hang (`hang`) light whatever is below them. The picture shows the light of the first 8 lamps; the plan keeps them all.

A visitor's plan reaches you as text with a plan code (it starts with `BX1`). Paste that code under Start, then Open, to see the same stall. A logo the visitor adds stays in their browser and is not sent.

To change a Blender shape, edit `tools/kit/things.py` (sizes in metres), then run these from this folder. They need the `bpy` Python package. The first two take the names of the shapes to make again; the last one packs everything in the work folder, so make every shape once first (leave the names out in the first command and list them all in the second).

```bash
mkdir -p /tmp/kit && python tools/kit/things.py /tmp/kit chair sofa
```

```bash
python tools/kit/pack.py shade /tmp/kit chair sofa
```

```bash
python tools/kit/pack.py pack /tmp/kit js/pieces-mesh.js
```

The surfaces in `img/look` (oak, slate, terrazzo, carpet, cloth, moss, concrete) are drawn by `tools/look/tex.py`.

The small pictures in `img/kit` and `img/plans` are photographed from the 3D pieces. After changing a piece or a plan, serve this folder and run these again. To take only some, add the first number, how many, and for things a list of names: `things 0 9 sofa,cafe`.

```bash
mkdir -p /tmp/pics && node tools/planner/pics.cjs http://127.0.0.1:8000 /tmp/pics things
```

```bash
node tools/planner/pics.cjs http://127.0.0.1:8000 /tmp/pics plans
```

```bash
python3 tools/planner/pics.py /tmp/pics .
```

## Check before going live

- The old site gives different totals on different pages. This site uses the ones from its home page: 19+ years, 4,400+ projects, 1,950+ clients, 57+ venues, 100,000 m², 87% repeat clients.
- The amounts in the costing step are measured from the sample 9 × 6 m stall. They are not a price list.
- The old site publishes no lead times, so none are given.
