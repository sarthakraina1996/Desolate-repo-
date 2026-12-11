# BrainADZ Live Tickets: 3D stadium seat booking

A concert ticket booking app with a 3D stadium you can fly through. Pick an event, say how many tickets you
need, then tap a seat: the camera glides down to that seat and shows the stage from there, and the price for
all your tickets appears at the bottom. A flat 2D seat map does the same job on a plan view.

The demo venue is **Jawaharlal Nehru (JLN) Stadium, New Delhi** in concert mode, modelled in **Blender**:
a 400 m track round the field, a lower tier, a ring of glass-fronted lounges, an upper tier and a membrane
roof on masts. The stage stands at the west end, with a catwalk and B-stage into the fan pit.

| | |
|---|---|
| Numbered seats | 46,738 in 63 blocks (lower 101–124, upper 201–224, 12 lounges, 3 VIP floor blocks) |
| Standing | Fan pit, 2,500 |
| Not on sale | 8 blocks directly behind the stage |
| Prices | Fan Pit, VIP Floor, Lounge, Platinum, Gold, Silver, Bronze; each event scales them |

## How booking works

1. **Event list** → **event page** (date, line-up, prices by category with how many are left, the venue
   rendered in Blender) → **Book tickets** → **how many tickets?** (1 to 10).
2. **3D view**: the stadium flies in. Drag to turn, scroll or pinch to zoom. Hover a block for its price
   and seats left; **tap a block** to glide in to it. Tap a price category to glide to the block of that
   category with the most seats left. Any glide can be cut short by grabbing the view.
3. **Tap a seat** in the block: it and the seats beside it are chosen (as many as your tickets), the camera
   glides to the **view from that seat** and the total shows at the bottom. From a seat:
   - drag to look around, scroll or pinch to zoom in on the stage;
   - step to the next seat or row with the ◀ ▶ ▲ ▼ pad (or the arrow keys): the camera slides across and
     keeps looking the same way; the banner shows that seat's price and whether it is free, with
     **Choose this seat**;
   - Esc goes back: seat → block → stadium.
   The seats round you are the detailed Blender chairs in their real colours (red lower tier, blue upper
   tier), lit by the floodlights with shadows on desktop. Tap a chosen seat to drop it; tap another to
   choose again. Tap the fan pit for standing tickets.
4. **2D view**: the whole stadium as a plan with every block coloured by price; tap a block to see its rows
   and seats. "View from seat in 3D" jumps to the 3D seat view.
5. **Checkout**: tickets by category, booking fee and GST on the fee, total; name and email; **Confirm**.
6. **Ticket** with a QR code, the gate for your stand, and "See the view from your seat".

Sold seats are generated per event (sold in small groups, front rows first, busier for bigger events).
Bookings you make are kept in the browser, and their seats show as sold next time. **No payment is taken:
this is a demo.** All artists and events are fictional.

## Run it

```bash
cd booking
npm install
npm run dev
```

Open the address Vite prints (usually http://localhost:5173). `npm run build` writes a static site to
`booking/dist/`, which any static host can serve (it uses relative paths, so a sub-folder works).
Some hosts refuse `.glb` files: `npm run build:portable` also writes the model as base64 text
(`dist/venue/stadium.glb.txt`), which the app loads when `stadium.glb` is missing.

## The Blender model

`blender/build_stadium.py` builds the whole stadium from code and writes:

- `public/venue/stadium.glb`: the model the app shows (stands, roof, track, stage, screens, LED bands, and
  the chair models the app copies onto each seat: a detailed moulded seat on a steel pedestal, a padded
  lounge armchair and a folding floor chair, each with a dozen-face version for far away; their UVs carry
  a metal mask and baked shading, so they need no textures).
- `public/venue/venue.json`: every block, row and seat count, laid out on the same geometry, plus the
  outlines the 2D map draws.
- `blender/jln_stadium.blend`: the scene to open in Blender, with every chair placed by Geometry Nodes and
  coloured by price category, a camera and lights.

`blender/render_preview.py` renders `public/venue/stadium-render.jpg` (the venue picture on event pages)
with Cycles.

To change the stadium (rows, blocks, prices by block, stage size), edit the settings at the top of
`build_stadium.py` and rebuild:

```bash
blender --background --python booking/blender/build_stadium.py
blender --background booking/blender/jln_stadium.blend --python booking/blender/render_preview.py
```

Without the Blender app, the `bpy` module does the same (`pip install bpy`, Python 3.13), then
`python booking/blender/build_stadium.py`.

## Code map

| File | What it does |
|---|---|
| `src/three/StadiumScene.js` | three.js scene: loads the model, one instanced mesh of chairs per block, seat colours, camera glides (overview, block, seat), picking, light beams, bloom |
| `src/three/screens.js` | Live textures for the stage screens and LED bands, showing the chosen event |
| `src/lib/venue.js` | Seat positions from `venue.json`, categories and prices, sold seats, choosing seats side by side |
| `src/components/SeatMap2D.jsx` | The 2D plan and a block's seat grid |
| `src/pages/BookingPage.jsx` | The booking screen: 3D/2D switch, categories, seat view banner, total |
| `src/data/events.js` | The demo events |
| `src/lib/store.js` | Bookings (localStorage) and the booking in progress (sessionStorage) |

Prices, fees and events are plain data in `src/lib/venue.js` and `src/data/events.js`. To sell real
tickets this needs a server that holds seats while someone pays and confirms them after payment.
