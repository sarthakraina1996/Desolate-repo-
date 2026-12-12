# EventBook: event tickets with a 3D arena seat view

A playful ticket booking app in a warm, simple style: cream, white cards and flat tomato and sunshine colours. Browse events, pick an area and how many
tickets, then choose your seats in a 3D model of the arena: tap a seat and the camera glides down to it and
shows the view from there, with the price. A flat 2D seat map does the same job on a plan.

Every event is at the **BrainADZ Arena** (fictional, New Delhi), built and rendered in **Blender**: an oval
bowl with three tiers of blue seats (with a pattern of light grey accent seats), padded club seats, 48 glass
suites with leather lounge chairs, a steel truss roof with an open oculus and 66 floodlight clusters, four
hanging LED screens, LED ribbons between the tiers, lit aisle steps, glass balustrades and signed gates.
The same model is set up three ways:

| Layout | Seats | Areas on sale |
|---|---|---|
| Concert | 53,826 numbered + 3,500 standing | Fan Pit, Event Floor (6 blocks), Premium Suites, Club Seats, Lower, Middle, Upper (blocks behind the stage are not sold) |
| Cricket | 57,648 | Premium Suites, Club Seats, Lower L1–L44, Middle M1–M48, Upper U1–U40 |
| Football | 57,648 | as cricket |

## The app

1. **Welcome**: Get Started, or Log In with just a first name (a demo, there is no password).
2. **Home**: a greeting, search, categories (Music, Sports, Comedy, Arts, Business), trending events,
   a tour of the arena, and what's coming up. Tabs: Home, Explore, Bookings, Profile.
3. **Event**: the arena rendered in the event's layout, date and time, venue, About, highlights, the
   rendered view from every area with its price, and **Book Now**.
4. **Book Tickets**: each area with its view, price and seats left, and a − / + stepper; the order summary
   with the convenience fee and GST on it. Then **Pick seats in 3D**, or **Best available** to get seats
   side by side in the best spot of that area straight away.
5. **3D seats**: the arena flies in, then glides to the best block in your area. Tap a block to glide to
   it, tap a seat to choose it and the seats beside it (as many as your tickets) and see the view from it.
   From a seat: drag to look around, pinch or scroll to zoom, step along the row or a row forward or back
   with the ◀ ▶ ▲ ▼ pad (or the arrow keys). Esc goes back: seat → block → arena. The 2D tab shows the plan
   and each block's seat grid.
6. **Checkout**: your tickets, name and email, a (pretend) choice of UPI, card or wallet, **Pay**.
7. **Booking confirmed**: confetti, the ticket with its QR code and the gate nearest your block,
   **View my seats in 3D** and **Add to Calendar** (an .ics file).
8. **Bookings**, **Profile** (name, saved events, reset) and **The Arena** (the three layouts and the
   view from every area, rendered in Cycles).

Sold seats are generated per event (in small groups, front rows first, busier for bigger events). Bookings
are kept in the browser and their seats show as sold next time. **No payment is taken: this is a demo.**
All artists, teams and events are fictional.

## Run it

```bash
cd booking
npm install
npm run dev
```

Open the address Vite prints (usually http://localhost:5173). `npm run build` writes a static site to
`booking/dist/` (relative paths, so a sub-folder works). Some hosts refuse `.glb` files:
`npm run build:portable` also writes the model as base64 text (`dist/venue/stadium.glb.txt`), which the
app loads when `stadium.glb` is missing.

## The Blender model

`blender/build_arena.py` builds the whole arena from code and writes:

- `public/venue/stadium.glb`: the model the app shows (bowl, suites, roof, screens, signs, the three
  layouts under `MODE_concert`, `MODE_cricket` and `MODE_football`, and the chair models the app copies
  onto each seat: moulded stadium seat, padded club seat with armrests and cupholders, leather lounge chair
  and folding floor chair, each with a low-detail version for far away). It is compressed with meshopt
  (6.4 MB to 1.5 MB).
- `public/venue/venue.json`: every block, row and seat, the gate and block signs, the screens, and the
  outlines the 2D map draws.
- `blender/arena.blend`: the scene to open in Blender, with every chair placed by Geometry Nodes in its
  real colour, the sign and screen text, and the shaders the renders use.

`blender/render_views.py` renders `public/venue/renders/`: the three layouts from above, and the view from
the lower, club, middle and upper tiers, a suite, the event floor and the fan pit (concert at night), plus
the stand views again for cricket and football. `renders/sm/` holds smaller copies for the app's cards.

```bash
cd booking
npm run stadium          # Blender: build the arena, then compress the model
npm run stadium:render   # Blender: render the views (Cycles; a few minutes each on a CPU)
```

Without the Blender app, the `bpy` module does the same (`pip install bpy`, Python 3.13):
`python blender/build_arena.py`, then `npx gltf-transform meshopt public/venue/stadium.glb
public/venue/stadium.glb`, and `python blender/render_views.py -- 64` (`RENDER_SCALE=0.3` for quick tests;
names after the sample count render only those views).

## Code map

| File | What it does |
|---|---|
| `src/three/StadiumScene.js` | three.js scene: loads the model, shows the event's layout, one instanced mesh of chairs per block (detailed chairs near the camera), seat colours, camera glides, picking, signs, light beams, bloom |
| `src/three/screens.js` | Live textures for the stage and arena screens, LED ribbons and boards, grass and signs |
| `src/lib/venue.js` | Seats from `venue.json` for a layout, areas and prices, sold seats, best available, choosing seats side by side |
| `src/components/SeatMap2D.jsx` | The 2D plan and a block's seat grid |
| `src/components/common.jsx` | Icons, the app shell and tab bar, event cards, stepper, sheets, confetti |
| `src/pages/` | Welcome, Home, Explore, Event, Tickets, BookingPage (3D / 2D), Checkout, Confirmation, MyBookings, Profile, Arena |
| `src/data/events.js` | The demo events |
| `src/lib/store.js` | Bookings, profile and saved events (localStorage), the booking in progress (sessionStorage) |

Prices, fees and events are plain data in `src/lib/venue.js` and `src/data/events.js`. To sell real
tickets this needs a server that holds seats while someone pays and confirms them after payment.
