"""Builds a JLN-style concert stadium in Blender and exports it for the booking app.

Outputs (all in booking/public/venue/):
  stadium.glb   the 3D model the app shows (bowl, roof, stage, screens, chair models)
  venue.json    every bookable section, row and seat, laid out on the same geometry
and booking/blender/jln_stadium.blend, to open and edit in Blender.

Run with Blender:   blender --background --python booking/blender/build_stadium.py
or with the bpy module (pip install bpy):   python booking/blender/build_stadium.py

The layout follows a big Indian athletics stadium in concert mode (modelled on
JLN Stadium, New Delhi, but simplified): a 400 m track round the field, a lower
tier, a ring of corporate lounges, an upper tier and a membrane roof. The stage
stands at the west end; the stands right behind it are not sold.

Coordinates are Blender's: metres, Z up, field centre at the origin, stage
towards -X. The glTF export turns them to Y up: (x, y, z) -> (x, z, -y).
"""

import json
import math
import os

import bpy  # noqa: I001  (bpy must load before bmesh)
import bmesh

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.normpath(os.path.join(HERE, "..", "public", "venue"))

# ---------------------------------------------------------------------------
# The stadium outline: a "discorectangle" (two straights joined by half
# circles), the shape of a 400 m running track. Every ring of the stadium is
# the same shape with a bigger radius, so one function places anything.
# ---------------------------------------------------------------------------

A = 42.195  # half the length of a straight (straights are 84.39 m)
TRACK_IN, TRACK_OUT = 36.5, 46.0

# The loop is split into 5 segments; u in [0, 5) walks it anticlockwise from
# the east end (the end facing the stage):
#   0: east arc, upper quarter   1: north straight (east to west)
#   2: west arc (behind stage)   3: south straight (west to east)
#   4: east arc, lower quarter


def seg_lengths(r):
    return [math.pi * r / 2, 2 * A, math.pi * r, 2 * A, math.pi * r / 2]


def point_u(u, r):
    """Point on the ring of radius r at loop position u, and its outward normal."""
    u %= 5.0
    seg = min(int(u), 4)
    f = u - seg
    if seg == 0:
        th = f * math.pi / 2
        return (A + r * math.cos(th), r * math.sin(th)), (math.cos(th), math.sin(th))
    if seg == 1:
        return (A - f * 2 * A, r), (0.0, 1.0)
    if seg == 2:
        th = math.pi / 2 + f * math.pi
        return (-A + r * math.cos(th), r * math.sin(th)), (math.cos(th), math.sin(th))
    if seg == 3:
        return (-A + f * 2 * A, -r), (0.0, -1.0)
    th = 1.5 * math.pi + f * math.pi / 2
    return (A + r * math.cos(th), r * math.sin(th)), (math.cos(th), math.sin(th))


def s_of_u(u, r):
    """Distance along the ring of radius r from the start of the loop to u."""
    lens = seg_lengths(r)
    seg = min(int(u), 4)
    return sum(lens[:seg]) + (u - seg) * lens[seg]


def u_samples(per_quarter=24, closed=False):
    """Loop positions to build ring meshes from: many on arcs, ends only on straights."""
    us = [i / per_quarter for i in range(per_quarter)]
    us += [1.0]
    us += [2 + i / (2 * per_quarter) for i in range(2 * per_quarter)]
    us += [3.0]
    us += [4 + i / per_quarter for i in range(per_quarter)]
    if closed:
        us.append(5.0)
    return us


# ---------------------------------------------------------------------------
# Materials
# ---------------------------------------------------------------------------

MATS = {}


def mat(name, color, rough=0.8, metal=0.0, emit=None, strength=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        try:
            m.surface_render_method = "BLENDED"
        except AttributeError:
            m.blend_method = "BLEND"
    m.use_backface_culling = False
    MATS[name] = m
    return m


def setup_materials():
    mat("Concrete", (0.42, 0.41, 0.40), 0.9)
    mat("ConcreteDark", (0.16, 0.16, 0.17), 0.9)
    mat("Facade", (0.30, 0.30, 0.32), 0.85)
    mat("Ground", (0.05, 0.05, 0.06), 1.0)
    mat("GrassA", (0.08, 0.22, 0.07), 0.95)
    mat("GrassB", (0.06, 0.18, 0.05), 0.95)
    mat("Track", (0.45, 0.12, 0.07), 0.9)
    mat("Line", (0.85, 0.85, 0.85), 0.8)
    mat("FloorCover", (0.07, 0.07, 0.08), 0.7)
    mat("StageBlack", (0.02, 0.02, 0.025), 0.35)
    mat("Truss", (0.35, 0.35, 0.38), 0.4, metal=0.8)
    mat("Barrier", (0.03, 0.03, 0.03), 0.6)
    mat("Membrane", (0.92, 0.92, 0.95), 0.6, alpha=0.88)
    mat("Glass", (0.45, 0.6, 0.75), 0.1, alpha=0.3)
    mat("Steel", (0.75, 0.76, 0.8), 0.3, metal=1.0)
    mat("Floodlight", (1, 1, 1), 0.5, emit=(1.0, 0.95, 0.85), strength=8.0)
    mat("RigLight", (1, 1, 1), 0.5, emit=(1.0, 0.5, 0.9), strength=10.0)
    # The app swaps these three for live textures showing the event's name.
    mat("LED_Main", (0.1, 0.05, 0.2), 0.3, emit=(0.9, 0.3, 0.6), strength=3.0)
    mat("LED_Side", (0.1, 0.05, 0.2), 0.3, emit=(0.9, 0.3, 0.6), strength=3.0)
    mat("LED_Ribbon", (0.1, 0.05, 0.2), 0.3, emit=(0.8, 0.2, 0.7), strength=3.0)
    # Chairs are white; the app tints each seat (free, sold, chosen).
    mat("SeatBase", (1, 1, 1), 0.7)
    mat("LoungeLeather", (0.85, 0.35, 0.12), 0.45)


# ---------------------------------------------------------------------------
# Mesh helpers
# ---------------------------------------------------------------------------


def make_object(name, verts, faces, material, uvs=None, collection=None):
    """Create a mesh object. uvs, if given, holds one (u, v) per vertex."""
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    if uvs is not None:
        layer = me.uv_layers.new(name="UVMap")
        for poly in me.polygons:
            for li in poly.loop_indices:
                layer.data[li].uv = uvs[me.loops[li].vertex_index]
    me.update()
    if isinstance(material, (list, tuple)):
        for m in material:
            me.materials.append(MATS[m])
    else:
        me.materials.append(MATS[material])
    ob = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(ob)
    return ob


def sweep(name, profile, material, per_quarter=24):
    """Sweep a cross-section of (radius, height) points right round the loop.

    The profile runs from the field outwards; faces point up and towards the
    field, which is what a stand needs.
    """
    us = u_samples(per_quarter)
    verts, faces = [], []
    n = len(profile)
    for u in us:
        for r, z in profile:
            (x, y), _ = point_u(u, r)
            verts.append((x, y, z))
    m = len(us)
    for i in range(m):
        i2 = (i + 1) % m
        for j in range(n - 1):
            a, b = i * n + j, i * n + j + 1
            c, d = i2 * n + j + 1, i2 * n + j
            faces.append((a, b, c, d))
    return make_object(name, verts, faces, material)


def ribbon(name, r, z0, z1, material, metres_per_tile=24.0):
    """An inward-facing band (LED advertising strip) right round the loop, with UVs."""
    us = u_samples(32, closed=True)
    L = s_of_u(5.0, r)
    verts, faces, uvs = [], [], []
    for u in us:
        (x, y), _ = point_u(u, r)
        s = s_of_u(u, r) if u < 5.0 else L
        verts += [(x, y, z0), (x, y, z1)]
        uvs += [(s / metres_per_tile, 0.0), (s / metres_per_tile, 1.0)]
    for i in range(len(us) - 1):
        a, b, c, d = 2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2
        faces.append((a, b, c, d))
    return make_object(name, verts, faces, material, uvs)


def disc(name, r, z, material):
    """The flat inside of a ring (the infield)."""
    us = u_samples(24)
    verts = [point_u(u, r)[0] + (z,) for u in us]
    return make_object(name, verts, [tuple(range(len(verts)))], material)


def annulus(name, r0, r1, z, material):
    us = u_samples(24)
    verts, faces = [], []
    for u in us:
        verts.append(point_u(u, r0)[0] + (z,))
        verts.append(point_u(u, r1)[0] + (z,))
    m = len(us)
    for i in range(m):
        i2 = (i + 1) % m
        faces.append((2 * i, 2 * i + 1, 2 * i2 + 1, 2 * i2))
    return make_object(name, verts, faces, material)


class Builder:
    """Collects boxes and cylinders into one mesh, so the export stays small."""

    def __init__(self):
        self.verts, self.faces, self.mats = [], [], []

    def box(self, x0, x1, y0, y1, z0, z1, mat_index=0, bottom=False, shear_x=0.0):
        b = len(self.verts)
        for z in (z0, z1):
            dx = shear_x if z == z1 else 0.0
            self.verts += [(x0 + dx, y0, z), (x1 + dx, y0, z), (x1 + dx, y1, z), (x0 + dx, y1, z)]
        quads = [
            (4, 5, 6, 7),  # top
            (0, 1, 5, 4),
            (1, 2, 6, 5),
            (2, 3, 7, 6),
            (3, 0, 4, 7),
        ]
        if bottom:
            quads.append((3, 2, 1, 0))
        for q in quads:
            self.faces.append(tuple(b + i for i in q))
            self.mats.append(mat_index)

    def cylinder(self, p0, p1, radius, segs=8, mat_index=0):
        ax = [p1[i] - p0[i] for i in range(3)]
        length = math.sqrt(sum(c * c for c in ax))
        w = [c / length for c in ax]
        helper = (0, 0, 1) if abs(w[2]) < 0.9 else (1, 0, 0)
        u = cross(helper, w)
        u = norm(u)
        v = cross(w, u)
        b = len(self.verts)
        for p in (p0, p1):
            for k in range(segs):
                a = 2 * math.pi * k / segs
                ca, sa = math.cos(a) * radius, math.sin(a) * radius
                self.verts.append(tuple(p[i] + u[i] * ca + v[i] * sa for i in range(3)))
        for k in range(segs):
            k2 = (k + 1) % segs
            self.faces.append((b + k, b + k2, b + segs + k2, b + segs + k))
            self.mats.append(mat_index)

    def build(self, name, materials):
        ob = make_object(name, self.verts, self.faces, materials)
        for poly, mi in zip(ob.data.polygons, self.mats):
            poly.material_index = mi
        return ob


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def norm(a):
    length = math.sqrt(sum(c * c for c in a))
    return tuple(c / length for c in a)


# ---------------------------------------------------------------------------
# Seating plan
# ---------------------------------------------------------------------------

LOWER = dict(r0=50.0, depth=0.9, h0=1.6, rise=0.42, rows=18)
SUITE_ROWS = [(69.0, 11.3), (70.2, 11.8)]  # (radius, tread height) of the lounge rows
UPPER = dict(r0=74.1, depth=0.9, h0=15.2, rise=0.6, rows=22)
SEAT_PITCH = 0.55  # centre-to-centre seat width
LOUNGE_PITCH = 0.95
AISLE = 0.6  # half an aisle at each end of a row
ROW_LETTERS = [c for c in "ABCDEFGHJKLMNPQRSTUVWXYZ"] + ["AA", "BB", "CC", "DD", "EE", "FF"]

# 24 sections per tier, numbered anticlockwise from the east end.
SECTION_BOUNDS = (
    [(k / 3, (k + 1) / 3) for k in range(3)]  # east arc (upper quarter)
    + [(1 + k / 6, 1 + (k + 1) / 6) for k in range(6)]  # north straight
    + [(2 + k / 6, 2 + (k + 1) / 6) for k in range(6)]  # west arc, behind the stage
    + [(3 + k / 6, 3 + (k + 1) / 6) for k in range(6)]  # south straight
    + [(4 + k / 3, 4 + (k + 1) / 3) for k in range(3)]  # east arc (lower quarter)
)
CLOSED = "closed"
LOWER_CATS = (
    ["gold"] * 3 + ["gold"] * 3 + ["platinum"] * 3
    + ["silver"] + [CLOSED] * 4 + ["silver"]
    + ["platinum"] * 3 + ["gold"] * 3 + ["gold"] * 3
)
UPPER_CATS = (
    ["bronze"] * 3 + ["silver"] * 6
    + ["bronze"] + [CLOSED] * 4 + ["bronze"]
    + ["silver"] * 6 + ["bronze"] * 3
)
STAND_NAMES = {0: "East", 1: "North", 2: "West", 3: "South", 4: "East"}


def r3(v):
    return round(v, 3)


def bowl_row(r, h, u0, u1, pitch):
    """One row of a section: seats spread evenly between the aisles."""
    s0, s1 = s_of_u(u0, r), s_of_u(u1, r)
    usable = (s1 - s0) - 2 * AISLE
    n = max(0, int(usable // pitch) + 1)
    start = (s0 + s1) / 2 - (n - 1) * pitch / 2
    return dict(r=r3(r), h=r3(h), s=r3(start), p=pitch, n=n)


def outline_bowl(u0, u1, r_front, r_back, steps=12):
    pts = []
    for k in range(steps + 1):
        pts.append(point_u(u0 + (u1 - u0) * k / steps, r_front)[0])
    for k in range(steps, -1, -1):
        pts.append(point_u(u0 + (u1 - u0) * k / steps, r_back)[0])
    return [[r3(x), r3(y)] for x, y in pts]


def section_centre(u0, u1, r, h):
    (x, y), (nx, ny) = point_u((u0 + u1) / 2, r)
    return [r3(x), r3(y), r3(h)], [r3(nx), r3(ny)]


def plan_sections():
    sections = []
    for tier, cfg, cats, base in (("lower", LOWER, LOWER_CATS, 101), ("upper", UPPER, UPPER_CATS, 201)):
        for idx, (u0, u1) in enumerate(SECTION_BOUNDS):
            rows = []
            for i in range(cfg["rows"]):
                r = cfg["r0"] + i * cfg["depth"]
                h = cfg["h0"] + i * cfg["rise"]
                row = bowl_row(r, h, u0, u1, SEAT_PITCH)
                row["label"] = ROW_LETTERS[i]
                rows.append(row)
            r_mid = cfg["r0"] + cfg["depth"] * cfg["rows"] / 2
            h_mid = cfg["h0"] + cfg["rise"] * cfg["rows"] / 2
            centre, normal = section_centre(u0, u1, r_mid, h_mid)
            sections.append(
                dict(
                    id=str(base + idx),
                    name=f"{'Lower' if tier == 'lower' else 'Upper'} {base + idx}",
                    stand=STAND_NAMES[int(u0)],
                    tier=tier,
                    kind="bowl",
                    chair="stadium",
                    cat=cats[idx],
                    closed=cats[idx] == CLOSED,
                    rows=rows,
                    outline=outline_bowl(
                        u0,
                        u1,
                        cfg["r0"] - cfg["depth"] / 2,
                        cfg["r0"] + cfg["depth"] * (cfg["rows"] - 0.5),
                    ),
                    centre=centre,
                    normal=normal,
                )
            )
    # Corporate lounges between the tiers, only along the two straights.
    for side, seg, label in ((0, 1, "N"), (1, 3, "S")):
        for k in range(6):
            u0, u1 = seg + k / 6, seg + (k + 1) / 6
            rows = []
            for i, (r, h) in enumerate(SUITE_ROWS):
                row = bowl_row(r, h, u0, u1, LOUNGE_PITCH)
                row["label"] = ROW_LETTERS[i]
                rows.append(row)
            centre, normal = section_centre(u0, u1, 69.6, 12.0)
            sections.append(
                dict(
                    id=f"L{label}{k + 1}",
                    name=f"Lounge {label}{k + 1}",
                    stand="North" if label == "N" else "South",
                    tier="lounge",
                    kind="bowl",
                    chair="lounge",
                    cat="lounge",
                    closed=False,
                    rows=rows,
                    outline=outline_bowl(u0, u1, 68.4, 70.8),
                    centre=centre,
                    normal=normal,
                )
            )
    # Seated floor blocks on the field, facing the stage (-X).
    for name, y0, y1 in (("FL-A", -29.0, -11.5), ("FL-B", -9.5, 9.5), ("FL-C", 11.5, 29.0)):
        rows = []
        x = -40.5
        i = 0
        while x <= -12.4:
            usable = (y1 - y0) - 0.4
            n = int(usable // SEAT_PITCH) + 1
            yc = (y0 + y1) / 2
            ys = yc - (n - 1) * SEAT_PITCH / 2
            rows.append(dict(label=ROW_LETTERS[i] if i < len(ROW_LETTERS) else f"R{i + 1}",
                             x=r3(x), y=r3(ys), dy=SEAT_PITCH, h=0.05, n=n))
            x += 1.0
            i += 1
        sections.append(
            dict(
                id=name,
                name=f"VIP Floor {name[-1]}",
                stand="Floor",
                tier="floor",
                kind="floor",
                chair="floor",
                cat="vip",
                closed=False,
                face=[-1, 0],
                rows=rows,
                outline=[[-41.0, y0], [-12.0, y0], [-12.0, y1], [-41.0, y1]],
                centre=[-26.5, r3((y0 + y1) / 2), 0.0],
                normal=[1, 0],
            )
        )
    # Standing fan pit in front of the stage: tickets without seat numbers.
    sections.append(
        dict(
            id="PIT",
            name="Fan Pit (standing)",
            stand="Floor",
            tier="floor",
            kind="ga",
            cat="pit",
            closed=False,
            capacity=2500,
            outline=[[-69.5, -30.0], [-44.0, -30.0], [-44.0, 30.0], [-69.5, 30.0]],
            centre=[-56.0, 14.0, 0.0],
            normal=[1, 0],
        )
    )
    return sections


# ---------------------------------------------------------------------------
# Building the model
# ---------------------------------------------------------------------------


def build_field():
    make_object(
        "Ground",
        [(-260, -260, -0.05), (260, -260, -0.05), (260, 260, -0.05), (-260, 260, -0.05)],
        [(0, 1, 2, 3)],
        "Ground",
    )
    disc("Infield", TRACK_IN, 0.0, "GrassB")
    # Mowing stripes on the pitch.
    b = Builder()
    for k in range(12):
        x0 = -52.5 + k * 105 / 12
        if k % 2 == 0:
            b.box(x0, x0 + 105 / 12, -34, 34, 0.0, 0.01, 0)
    b.build("PitchStripes", ["GrassA"])
    annulus("Track", TRACK_IN, TRACK_OUT, 0.01, "Track")
    for k in range(9):
        r = TRACK_IN + k * (TRACK_OUT - TRACK_IN) / 8
        annulus(f"Lane{k}", r - 0.03, r + 0.03, 0.02, "Line")
    # Protective floor over the field where the crowd goes.
    b = Builder()
    b.box(-72.0, 6.0, -31.5, 31.5, 0.0, 0.04, 0)
    b.build("FloorCover", ["FloorCover"])


def build_bowl():
    L, U = LOWER, UPPER
    prof = [(TRACK_OUT, 0.0), (48.6, 0.0), (48.6, 1.15), (L["r0"] - L["depth"] / 2, 1.15)]
    for i in range(L["rows"]):
        r = L["r0"] + i * L["depth"]
        h = L["h0"] + i * L["rise"]
        prof += [(r - L["depth"] / 2, h), (r + L["depth"] / 2, h)]
    r_back = prof[-1][0]
    # Concourse, then the two lounge rows.
    prof += [(r_back, 10.9), (68.4, 10.9)]
    prof += [(68.4, 11.3), (69.6, 11.3), (69.6, 11.8), (70.8, 11.8)]
    # Lounge back wall, then the upper tier.
    prof += [(70.8, 14.6), (U["r0"] - U["depth"] / 2, 14.6)]
    for i in range(U["rows"]):
        r = U["r0"] + i * U["depth"]
        h = U["h0"] + i * U["rise"]
        prof += [(r - U["depth"] / 2, h), (r + U["depth"] / 2, h)]
    r_top = prof[-1][0]
    prof += [(r_top, 30.0), (97.0, 30.0), (97.0, 0.0)]
    sweep("Bowl", prof, "Concrete")

    # Glass front of the lounges and the railing on top of the lower tier's back wall.
    sweep("LoungeGlass", [(68.3, 10.9), (68.3, 12.0)], "Glass")
    sweep("UpperRail", [(73.55, 14.6), (73.55, 15.6)], "Glass")
    # Lounge partitions, only along the straights.
    b = Builder()
    for seg in (1, 3):
        for k in range(7):
            u = seg + k / 6
            (x0, y0), (nx, ny) = point_u(u, 68.4)
            (x1, y1), _ = point_u(u, 70.8)
            b.cylinder((x0, y0, 11.0), (x0, y0, 14.5), 0.06, 4, 0)
            b.box(min(x0, x1) - 0.06, max(x0, x1) + 0.06, min(y0, y1), max(y0, y1), 11.0, 14.5, 1)
    b.build("LoungePartitions", ["Steel", "Glass"])

    # LED advertising bands: lower tier front wall and the lounge level.
    ribbon("LED_LowerBand", 48.55, 0.15, 1.05, "LED_Ribbon")
    ribbon("LED_LoungeBand", 70.75, 13.0, 14.4, "LED_Ribbon")


def build_roof():
    # Membrane canopy covering the stands, resting on a ring and masts outside.
    canopy = [(63.0, 36.5), (72.0, 38.0), (82.0, 39.4), (92.0, 40.4), (100.5, 41.0)]
    sweep("Roof", canopy, "Membrane", per_quarter=32)
    sweep("RoofRim", [(62.6, 36.0), (62.6, 36.6), (63.2, 36.7)], "Steel", per_quarter=32)
    sweep("RoofLights", [(62.55, 35.75), (62.55, 36.05)], "Floodlight", per_quarter=32)
    b = Builder()
    n = 28
    total = s_of_u(5.0, 103.0)
    for k in range(n):
        s = total * k / n
        # Find u for this distance along the outer ring.
        u = u_at_s(s, 103.0)
        (x, y), (nx, ny) = point_u(u, 103.0)
        top = (x, y, 49.0)
        b.cylinder((x, y, 0.0), top, 0.7, 10, 0)
        (cx, cy), _ = point_u(u, 80.0)
        b.cylinder(top, (cx, cy, 39.3), 0.09, 4, 0)
        (ix, iy), _ = point_u(u, 63.0)
        b.cylinder(top, (ix, iy, 36.6), 0.07, 4, 0)
        (bx, by), _ = point_u(u, 97.2)
        b.cylinder(top, (bx, by, 30.0), 0.09, 4, 0)
    b.build("RoofMasts", ["Steel"])


def u_at_s(s, r):
    lens = seg_lengths(r)
    for seg, length in enumerate(lens):
        if s <= length or seg == 4:
            return seg + min(1.0, s / length)
        s -= length
    return 0.0


def plane_x(name, x, y0, y1, z0, z1, material):
    """A screen facing +X (towards the crowd), UV mapped left to right."""
    verts = [(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)]
    return make_object(name, verts, [(0, 1, 2, 3)], material, [(0, 0), (1, 0), (1, 1), (0, 1)])


def build_stage():
    b = Builder()
    # Deck, catwalk and B-stage.
    b.box(-92.0, -70.0, -26.0, 26.0, 0.0, 2.2, 0)
    b.box(-70.0, -52.0, -2.5, 2.5, 0.0, 1.6, 0)
    b.build("Stage", ["StageBlack"])
    bstage = bpy.data.meshes.new("BStage")
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=5.0, radius2=5.0, depth=1.6)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(-49.0, 0.0, 0.8))
    bm.to_mesh(bstage)
    bm.free()
    bstage.materials.append(MATS["StageBlack"])
    ob = bpy.data.objects.new("BStage", bstage)
    bpy.context.scene.collection.objects.link(ob)

    # Roof structure: four towers and a truss frame with lights.
    t = Builder()
    for x in (-91.0, -71.0):
        for y in (-25.5, 25.5):
            t.box(x - 0.6, x + 0.6, y - 0.6, y + 0.6, 2.2, 26.5, 0)
    t.box(-91.6, -70.4, -26.1, -24.9, 25.2, 26.5, 0)
    t.box(-91.6, -70.4, 24.9, 26.1, 25.2, 26.5, 0)
    t.box(-91.6, -90.4, -26.1, 26.1, 25.2, 26.5, 0)
    t.box(-71.6, -70.4, -26.1, 26.1, 25.2, 26.5, 0)
    t.box(-81.6, -80.4, -26.1, 26.1, 25.2, 26.5, 0)
    # Hanging speaker arrays and a back wall.
    for y in (-28.5, 28.5):
        t.box(-74.0, -72.0, y - 1.0, y + 1.0, 10.0, 21.0, 1)
    t.box(-92.0, -91.0, -26.0, 26.0, 2.2, 25.0, 1)
    # Rig lights along the front truss.
    for k in range(18):
        y = -24.0 + k * 48.0 / 17
        t.box(-71.2, -70.6, y - 0.3, y + 0.3, 24.4, 25.1, 2)
    t.build("StageRig", ["Truss", "StageBlack", "RigLight"])

    plane_x("LED_MainScreen", -88.5, -20.0, 20.0, 4.0, 20.0, "LED_Main")
    plane_x("LED_SideLeft", -80.0, -38.0, -28.0, 6.0, 18.0, "LED_Side")
    plane_x("LED_SideRight", -80.0, 28.0, 38.0, 6.0, 18.0, "LED_Side")
    s = Builder()
    for y0, y1 in ((-38.6, -27.4), (27.4, 38.6)):
        s.box(-80.6, -80.05, y0, y1, 5.4, 18.6, 0)
        s.box(-80.6, -80.1, (y0 + y1) / 2 - 0.3, (y0 + y1) / 2 + 0.3, 0.0, 5.4, 0)
    s.build("SideScreenFrames", ["StageBlack"])

    # Crowd barriers round the fan pit and the sound desk (FOH) in the middle.
    f = Builder()
    f.box(-69.5, -44.0, -30.1, -29.9, 0.0, 1.2, 0)
    f.box(-69.5, -44.0, 29.9, 30.1, 0.0, 1.2, 0)
    f.box(-44.1, -43.9, -30.0, 30.0, 0.0, 1.2, 0)
    f.box(-70.0, -69.4, -26.0, 26.0, 0.0, 1.2, 0)
    f.box(-6.0, 2.0, -5.0, 5.0, 0.0, 3.2, 0)
    f.box(-6.4, 2.4, -5.4, 5.4, 3.2, 3.5, 0)
    f.build("Barriers", ["Barrier"])


def build_chair_templates():
    """Chair models the app copies onto every seat. Each faces +X, sits at the origin."""
    c = Builder()
    c.box(-0.08, 0.08, -0.06, 0.06, 0.0, 0.38, 0)  # pedestal
    c.box(-0.18, 0.22, -0.23, 0.23, 0.36, 0.45, 0, bottom=True)  # seat pan
    c.box(-0.27, -0.19, -0.23, 0.23, 0.42, 0.92, 0, shear_x=-0.06)  # back
    t = c.build("TPL_Stadium", ["SeatBase"])
    t.location = (0, 0, -500)

    l = Builder()
    l.box(-0.32, 0.32, -0.36, 0.36, 0.0, 0.46, 0)
    l.box(-0.42, -0.24, -0.36, 0.36, 0.46, 1.05, 0, shear_x=-0.08)
    l.box(-0.32, 0.30, -0.4, -0.3, 0.46, 0.66, 0)
    l.box(-0.32, 0.30, 0.3, 0.4, 0.46, 0.66, 0)
    t = l.build("TPL_Lounge", ["SeatBase"])
    t.location = (0, 0, -500)

    f = Builder()
    f.box(-0.2, 0.2, -0.21, 0.21, 0.43, 0.47, 0, bottom=True)
    f.box(-0.23, -0.2, -0.21, 0.21, 0.6, 0.9, 0)
    for x in (-0.19, 0.17):
        for y in (-0.19, 0.17):
            f.box(x, x + 0.025, y, y + 0.025, 0.0, 0.43, 0)
    f.box(-0.23, -0.2, -0.21, -0.18, 0.43, 0.6, 0)
    f.box(-0.23, -0.2, 0.18, 0.21, 0.43, 0.6, 0)
    t = f.build("TPL_Floor", ["SeatBase"])
    t.location = (0, 0, -500)


# ---------------------------------------------------------------------------
# Chairs in the .blend (not in the web model, which places its own)
# ---------------------------------------------------------------------------

CAT_COLORS = {
    "pit": "#ff3d8b", "vip": "#ff7a45", "lounge": "#ffb020", "platinum": "#a970ff",
    "gold": "#e8c04a", "silver": "#4fc3f7", "bronze": "#c98a5a", CLOSED: "#17171d",
}


def srgb_to_linear(hex_color):
    def ch(v):
        v = int(v, 16) / 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4

    return (ch(hex_color[1:3]), ch(hex_color[3:5]), ch(hex_color[5:7]), 1.0)


def chair_node_group(template):
    """Geometry Nodes: put the template chair on every point, turned by its 'yaw'."""
    ng = bpy.data.node_groups.new(f"Chairs_{template}", "GeometryNodeTree")
    ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    n = ng.nodes
    gin, gout = n.new("NodeGroupInput"), n.new("NodeGroupOutput")
    inst = n.new("GeometryNodeInstanceOnPoints")
    info = n.new("GeometryNodeObjectInfo")
    info.inputs["Object"].default_value = bpy.data.objects[template]
    yaw = n.new("GeometryNodeInputNamedAttribute")
    yaw.data_type = "FLOAT"
    yaw.inputs["Name"].default_value = "yaw"
    xyz = n.new("ShaderNodeCombineXYZ")
    rot = n.new("FunctionNodeEulerToRotation")
    link = ng.links.new
    link(gin.outputs["Geometry"], inst.inputs["Points"])
    link(info.outputs["Geometry"], inst.inputs["Instance"])
    link(yaw.outputs["Attribute"], xyz.inputs["Z"])
    link(xyz.outputs["Vector"], rot.inputs["Euler"])
    link(rot.outputs["Rotation"], inst.inputs["Rotation"])
    link(inst.outputs["Instances"], gout.inputs["Geometry"])
    return ng


def add_chairs(sections):
    """One point cloud per chair model; each point is a seat, tinted by category."""
    import random

    rnd = random.Random(7)
    points = {"stadium": [], "lounge": [], "floor": []}
    for sec in sections:
        if sec["kind"] == "ga":
            continue
        for row in sec["rows"]:
            for k in range(row["n"]):
                if sec["kind"] == "bowl":
                    s = row["s"] + k * row["p"]
                    (x, y), (nx, ny) = point_u(u_at_s(s, row["r"]), row["r"])
                    yaw = math.atan2(-ny, -nx)
                else:
                    x, y = row["x"], row["y"] + k * row["dy"]
                    yaw = math.atan2(sec["face"][1], sec["face"][0])
                cat = sec["cat"]
                sold = not sec["closed"] and rnd.random() < 0.45
                color = srgb_to_linear("#3a3a46" if sold else CAT_COLORS[cat])
                points[sec["chair"]].append(((x, y, row["h"]), yaw, color))
    for chair, pts in points.items():
        me = bpy.data.meshes.new(f"SeatPoints_{chair}")
        me.from_pydata([p[0] for p in pts], [], [])
        yaw = me.attributes.new("yaw", "FLOAT", "POINT")
        yaw.data.foreach_set("value", [p[1] for p in pts])
        col = me.attributes.new("seat_color", "FLOAT_COLOR", "POINT")
        col.data.foreach_set("color", [c for p in pts for c in p[2]])
        ob = bpy.data.objects.new(f"Seats_{chair}", me)
        bpy.context.scene.collection.objects.link(ob)
        mod = ob.modifiers.new("Chairs", "NODES")
        mod.node_group = chair_node_group(CHAIR_MODEL_NAMES[chair])
    for name in CHAIR_MODEL_NAMES.values():
        bpy.data.objects[name].hide_render = True
    # The chairs' material reads each seat's colour from its point.
    m = MATS["SeatBase"]
    attr = m.node_tree.nodes.new("ShaderNodeAttribute")
    attr.attribute_type = "INSTANCER"
    attr.attribute_name = "seat_color"
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    m.node_tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])


CHAIR_MODEL_NAMES = {"stadium": "TPL_Stadium", "lounge": "TPL_Lounge", "floor": "TPL_Floor"}


def place_scene_extras():
    # A camera and lights so the .blend renders a nice view when opened.
    cam_data = bpy.data.cameras.new("Camera")
    cam_data.lens = 24
    cam = bpy.data.objects.new("Camera", cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = (115.0, -70.0, 62.0)
    look_at(cam, (-30.0, 0.0, 8.0))
    bpy.context.scene.camera = cam
    sun_data = bpy.data.lights.new("Moon", "SUN")
    sun_data.energy = 1.2
    sun_data.color = (0.7, 0.75, 1.0)
    sun = bpy.data.objects.new("Moon", sun_data)
    sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    bpy.context.scene.collection.objects.link(sun)
    for k, (y, col) in enumerate(((-15, (1, 0.3, 0.8)), (0, (0.4, 0.6, 1)), (15, (1, 0.3, 0.8)))):
        ld = bpy.data.lights.new(f"StageSpot{k}", "SPOT")
        ld.energy = 300000
        ld.color = col
        ld.spot_size = math.radians(60)
        lo = bpy.data.objects.new(f"StageSpot{k}", ld)
        lo.location = (-60.0, y, 30.0)
        look_at(lo, (-82.0, y * 0.6, 4.0))
        bpy.context.scene.collection.objects.link(lo)
    world = bpy.data.worlds.new("Night") if not bpy.context.scene.world else bpy.context.scene.world
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.02, 0.01, 0.04, 1)
        bg.inputs["Strength"].default_value = 1.0


def look_at(ob, target):
    from mathutils import Vector

    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def main():
    # Start from an empty scene.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_materials()
    sections = plan_sections()
    build_field()
    build_bowl()
    build_roof()
    build_stage()
    build_chair_templates()

    os.makedirs(OUT_DIR, exist_ok=True)
    # Export the model without the camera and lights (the app brings its own).
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT_DIR, "stadium.glb"),
        export_format="GLB",
        export_cameras=False,
        export_lights=False,
        export_apply=True,
        export_yup=True,
    )

    def ring(r):
        return [[r3(x), r3(y)] for x, y in (point_u(u, r)[0] for u in u_samples(12))]

    decor = dict(
        bowlOuter=ring(97.0),
        bowlInner=ring(48.6),
        trackOuter=ring(TRACK_OUT),
        trackInner=ring(TRACK_IN),
        stage=[[-92.0, -26.0], [-70.0, -26.0], [-70.0, 26.0], [-92.0, 26.0]],
        catwalk=[[-70.0, -2.5], [-52.0, -2.5], [-52.0, 2.5], [-70.0, 2.5]],
        bstage=dict(c=[-49.0, 0.0], r=5.0),
        foh=[[-6.0, -5.0], [2.0, -5.0], [2.0, 5.0], [-6.0, 5.0]],
        screen=[[-89.0, -20.0], [-88.0, -20.0], [-88.0, 20.0], [-89.0, 20.0]],
    )
    seats = sum(sum(r["n"] for r in s["rows"]) for s in sections if s["kind"] != "ga")
    venue = dict(
        name="JLN Stadium (concert layout)",
        city="New Delhi",
        note="Demo layout modelled on Jawaharlal Nehru Stadium in concert mode. Not to scale in every detail.",
        units="metres; x east, y north, z up (Blender). In three.js: (x, z, -y).",
        straightHalf=A,
        stageFocus=[-82.0, 0.0, 11.0],
        seatedCapacity=seats,
        decor=decor,
        sections=sections,
    )
    with open(os.path.join(OUT_DIR, "venue.json"), "w") as fh:
        json.dump(venue, fh, separators=(",", ":"))

    add_chairs(sections)
    place_scene_extras()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "jln_stadium.blend"), compress=True)
    print(f"Built stadium: {len(sections)} sections, {seats} numbered seats -> {OUT_DIR}")


if __name__ == "__main__":
    main()
