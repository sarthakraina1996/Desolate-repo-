"""Builds BrainADZ Arena, a multi-event stadium, in Blender and exports it for the booking app.

Outputs (in booking/public/venue/):
  stadium.glb   the model the app shows: bowl, suites, roof, screens, and the
                cricket, football and concert set-ups (one node each, MODE_*)
  venue.json    every bookable block, row and seat, laid out on the same geometry
and booking/blender/arena.blend (chairs placed by Geometry Nodes, lights, cameras),
which blender/render_views.py renders into public/venue/renders/.

Run with Blender:   blender --background --python booking/blender/build_arena.py
or with the bpy module (pip install bpy):   python booking/blender/build_arena.py

The arena: an oval bowl round a cricket-sized field, three tiers (lower L,
middle M, upper U), a ring of glass-fronted premium suites under the middle
tier, club seats at the front of the middle tier along the sides, a steel
truss roof with an open oculus and a ring of floodlights, three hanging
screens and LED ribbons between the tiers. For concerts the stage stands at
the west end, the field gets seated floor blocks and a standing fan pit, and
the blocks behind the stage are closed.

Coordinates are Blender's: metres, Z up, field centre at the origin, west
(the stage end) towards -X. The glTF export turns them to Y up: (x, y, z) -> (x, z, -y).
"""

import json
import math
import os

import bpy  # noqa: I001  (bpy must load before bmesh)
import bmesh

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.normpath(os.path.join(HERE, "..", "public", "venue"))

# The bowl is a "discorectangle": two short straights joined by half circles.
A = 10.0  # half the length of a straight
FIELD_R = 70.0  # edge of the grass
BOUNDARY_R = 63.0  # cricket boundary rope
FLOOR_TOP = 0.22  # top of the crowd floor laid over the field for concerts

# The loop is split into 5 segments; u in [0, 5) walks it anticlockwise from
# the east end: 0 east arc (upper quarter), 1 north straight, 2 west arc
# (stage end), 3 south straight, 4 east arc (lower quarter).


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
    if PARENT[0] is not None:
        ob.parent = PARENT[0]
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



def u_at_s(s, r):
    lens = seg_lengths(r)
    for seg, length in enumerate(lens):
        if s <= length or seg == 4:
            return seg + min(1.0, s / length)
        s -= length
    return 0.0



class ChairMesh:
    """Chair geometry with a UV per vertex: u = metal (1) or seat shell (0),
    v = baked ambient occlusion (1 open, lower in creases and underneath).
    The app reads both from the UVs to shade each chair without textures."""

    def __init__(self):
        self.verts, self.faces, self.uvs, self.smooth = [], [], [], []

    def add(self, verts, faces, metal, ao, smooth=True):
        b = len(self.verts)
        self.verts += verts
        aos = ao if isinstance(ao, list) else [ao] * len(verts)
        self.uvs += [(float(metal), a) for a in aos]
        for f in faces:
            self.faces.append(tuple(b + i for i in f))
            self.smooth.append(smooth)

    def box(self, x0, x1, y0, y1, z0, z1, metal=0, ao=1.0, shear_x=0.0, bevel=0.0):
        """A box; with bevel, every edge is rounded off (padded cushions)."""
        bm = bmesh.new()
        vs = []
        for z in (z0, z1):
            dx = shear_x if z == z1 else 0.0
            for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
                vs.append(bm.verts.new((x + dx, y, z)))
        for q in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            bm.faces.new([vs[i] for i in q])
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2,
                            profile=0.5, affect="EDGES")
        bm.verts.index_update()
        verts = [tuple(v.co) for v in bm.verts]
        # Darker towards the bottom of the box: light comes from above.
        aos = [ao * (0.72 + 0.28 * (v[2] - z0) / max(1e-6, z1 - z0)) for v in verts]
        faces = [tuple(v.index for v in f.verts) for f in bm.faces]
        bm.free()
        self.add(verts, faces, metal, aos, smooth=bool(bevel))

    def tube(self, p0, p1, radius, segs=8, metal=1, ao=1.0, r1=None):
        r1 = radius if r1 is None else r1
        ax = [p1[i] - p0[i] for i in range(3)]
        w = norm(ax)
        helper = (0, 0, 1) if abs(w[2]) < 0.9 else (1, 0, 0)
        u = norm(cross(helper, w))
        v = cross(w, u)
        verts, faces = [], []
        for p, r in ((p0, radius), (p1, r1)):
            for k in range(segs):
                t = 2 * math.pi * k / segs
                ca, sa = math.cos(t) * r, math.sin(t) * r
                verts.append(tuple(p[i] + u[i] * ca + v[i] * sa for i in range(3)))
        for k in range(segs):
            k2 = (k + 1) % segs
            faces.append((k, k2, segs + k2, segs + k))
        faces.append(tuple(range(2 * segs - 1, segs - 1, -1)))  # cap at p1
        self.add(verts, faces, metal, ao)

    def shell(self, profile, half_width, cup, thick, nu=7, ao_of=None):
        """A moulded plastic bucket seat.

        profile: (x, z) points from the front lip of the seat, back along the
        pan and up the backrest. half_width(i) gives the width at each point;
        the sides curl towards the sitter by cup(i) * |u|^2.
        """
        nv = len(profile)
        # Normals of the profile, pointing to the sitter (up on the pan,
        # forward on the backrest).
        normals = []
        for i in range(nv):
            a = profile[max(0, i - 1)]
            b = profile[min(nv - 1, i + 1)]
            tx, tz = b[0] - a[0], b[1] - a[1]
            ln = math.hypot(tx, tz)
            normals.append((tz / ln, -tx / ln))  # the tangent turned to face the sitter
        top, bottom, aos_t, aos_b = [], [], [], []
        for i, (x, z) in enumerate(profile):
            nx, nz = normals[i]
            for j in range(nu):
                uu = -1 + 2 * j / (nu - 1)
                lift = cup(i) * abs(uu) ** 2.2
                px, pz = x + nx * lift, z + nz * lift
                y = uu * half_width(i)
                top.append((px, y, pz))
                bottom.append((px - nx * thick, y, pz - nz * thick))
                a = ao_of(i) if ao_of else 1.0
                aos_t.append(a * (1 - 0.12 * abs(uu) ** 4))
                aos_b.append(a * 0.55)
        n = nv * nu
        faces = []
        idx = lambda i, j: i * nu + j  # noqa: E731
        for i in range(nv - 1):
            for j in range(nu - 1):
                faces.append((idx(i, j), idx(i, j + 1), idx(i + 1, j + 1), idx(i + 1, j)))
                faces.append(
                    (n + idx(i, j), n + idx(i + 1, j), n + idx(i + 1, j + 1), n + idx(i, j + 1))
                )
        # Rim joining the top and bottom surfaces.
        rim = [idx(0, j) for j in range(nu)]
        rim += [idx(i, nu - 1) for i in range(1, nv)]
        rim += [idx(nv - 1, j) for j in range(nu - 2, -1, -1)]
        rim += [idx(i, 0) for i in range(nv - 2, 0, -1)]
        for k in range(len(rim)):
            a, b = rim[k], rim[(k + 1) % len(rim)]
            faces.append((a, n + a, n + b, b))
        self.add(top + bottom, faces, 0, aos_t + aos_b)

    def build(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.verts, [], self.faces)
        layer = me.uv_layers.new(name="UVMap")
        for poly in me.polygons:
            poly.use_smooth = self.smooth[poly.index]
            for li in poly.loop_indices:
                layer.data[li].uv = self.uvs[me.loops[li].vertex_index]
        me.validate()
        me.update()
        me.materials.append(MATS["SeatBase"])
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = (0, 0, -500)
        return ob



def stadium_chair_hi():
    c = ChairMesh()
    # Side profile of the moulded seat: front lip, pan, the curve into the
    # backrest, then up to a rolled top edge.
    prof = [
        (0.235, 0.405), (0.225, 0.438), (0.17, 0.448), (0.08, 0.446), (-0.02, 0.438),
        (-0.11, 0.43), (-0.17, 0.445), (-0.205, 0.49), (-0.222, 0.56), (-0.236, 0.65),
        (-0.249, 0.74), (-0.26, 0.82), (-0.262, 0.865), (-0.25, 0.89),
    ]
    widths = [0.215, 0.222, 0.225, 0.225, 0.224, 0.222, 0.218, 0.214, 0.208,
              0.204, 0.2, 0.196, 0.192, 0.186]
    cups = [0.004, 0.012, 0.028, 0.034, 0.036, 0.038, 0.04, 0.042, 0.042,
            0.04, 0.036, 0.03, 0.022, 0.012]
    crease = [1.0, 1.0, 0.97, 0.94, 0.9, 0.84, 0.74, 0.7, 0.76, 0.86, 0.94, 1.0, 1.0, 1.0]
    c.shell(prof, lambda i: widths[i], lambda i: cups[i], 0.016, nu=7,
            ao_of=lambda i: crease[i])
    # Steel: a tapered pedestal on a foot plate, an arm under the pan and a
    # spine behind the backrest.
    c.box(-0.07, 0.07, -0.055, 0.055, 0.0, 0.012, metal=1, ao=0.55)
    c.tube((-0.01, 0, 0.01), (-0.035, 0, 0.395), 0.032, segs=8, ao=0.62, r1=0.024)
    c.box(-0.16, 0.12, -0.03, 0.03, 0.375, 0.405, metal=1, ao=0.5)
    c.box(-0.255, -0.232, -0.025, 0.025, 0.46, 0.72, metal=1, ao=0.6, shear_x=-0.03)
    return c.build("TPL_StadiumHi")


def lounge_chair_hi():
    c = ChairMesh()
    c.box(-0.3, 0.3, -0.3, 0.3, 0.06, 0.4, ao=0.75, bevel=0.035)  # base
    c.box(-0.26, 0.32, -0.27, 0.27, 0.4, 0.5, ao=1.0, bevel=0.04)  # seat cushion
    c.box(-0.42, -0.25, -0.34, 0.34, 0.12, 1.02, ao=0.95, shear_x=-0.07, bevel=0.05)  # back
    for y0, y1 in ((-0.4, -0.28), (0.28, 0.4)):  # arms
        c.box(-0.36, 0.33, y0, y1, 0.12, 0.66, ao=0.92, bevel=0.04)
    for x in (-0.33, 0.27):  # short metal feet
        for y in (-0.33, 0.27):
            c.box(x, x + 0.05, y, y + 0.05, 0.0, 0.07, metal=1, ao=0.5)
    return c.build("TPL_LoungeHi")


def floor_chair_hi():
    c = ChairMesh()
    c.box(-0.2, 0.2, -0.205, 0.205, 0.43, 0.47, ao=1.0, bevel=0.012)  # seat
    c.box(-0.25, -0.215, -0.205, 0.205, 0.6, 0.88, ao=0.95, shear_x=-0.02, bevel=0.012)
    for y in (-0.19, 0.19):
        c.tube((0.17, y, 0.0), (-0.12, y, 0.45), 0.011, segs=6, ao=0.7)  # crossed legs
        c.tube((-0.17, y, 0.0), (0.12, y, 0.45), 0.011, segs=6, ao=0.7)
        c.tube((-0.21, y, 0.45), (-0.24, y, 0.86), 0.011, segs=6, ao=0.85)  # back posts
    c.tube((0.17, -0.19, 0.02), (0.17, 0.19, 0.02), 0.009, segs=6, ao=0.5)
    c.tube((-0.17, -0.19, 0.02), (-0.17, 0.19, 0.02), 0.009, segs=6, ao=0.5)
    return c.build("TPL_FloorHi")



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



def look_at(ob, target):
    from mathutils import Vector

    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()



# ---------------------------------------------------------------------------
# Objects can be grouped under an empty (one per event set-up) so the app can
# show or hide a whole set-up at once.
# ---------------------------------------------------------------------------

PARENT = [None]


def group(name):
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    return ob


class under:
    def __init__(self, parent):
        self.parent = parent

    def __enter__(self):
        self.prev = PARENT[0]
        PARENT[0] = self.parent

    def __exit__(self, *a):
        PARENT[0] = self.prev


def obox(b, cx, cy, tx, ty, ht, hn, z0, z1, mat_index=0, bottom=False):
    """A box turned to follow the ring: (tx, ty) along it, ht and hn half sizes."""
    nx, ny = ty, -tx
    base = len(b.verts)
    for z in (z0, z1):
        for st, sn in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            b.verts.append((cx + tx * ht * st + nx * hn * sn, cy + ty * ht * st + ny * hn * sn, z))
    quads = [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    if bottom:
        quads.append((3, 2, 1, 0))
    for q in quads:
        b.faces.append(tuple(base + i for i in q))
        b.mats.append(mat_index)


def ring_at(u, r):
    """Point and frame on the ring: (x, y), tangent (anticlockwise), outward normal."""
    (x, y), (nx, ny) = point_u(u, r)
    return (x, y), (-ny, nx), (nx, ny)


def band(name, r, z0, z1, material, tile=24.0, per_quarter=48):
    """An upright band right round the loop (glass, LED ribbons, walls), with UVs."""
    us = u_samples(per_quarter, closed=True)
    L = s_of_u(5.0, r)
    verts, faces, uvs = [], [], []
    for u in us:
        (x, y), _ = point_u(u, r)
        s = s_of_u(u, r) if u < 5.0 else L
        verts += [(x, y, z0), (x, y, z1)]
        uvs += [(s / tile, 0.0), (s / tile, 1.0)]
    for i in range(len(us) - 1):
        faces.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
    return make_object(name, verts, faces, material, uvs)


def flat_ring(name, r0, r1, z, material, per_quarter=48):
    us = u_samples(per_quarter)
    verts, faces = [], []
    for u in us:
        verts.append(point_u(u, r0)[0] + (z,))
        verts.append(point_u(u, r1)[0] + (z,))
    m = len(us)
    for i in range(m):
        i2 = (i + 1) % m
        faces.append((2 * i, 2 * i + 1, 2 * i2 + 1, 2 * i2))
    return make_object(name, verts, faces, material)


def square_ring(name, r, z, half, material, per_quarter=48):
    """A steel ring of square section (rails, roof rings)."""
    prof = [(r - half, z - half), (r + half, z - half), (r + half, z + half),
            (r - half, z + half), (r - half, z - half)]
    return sweep(name, prof, material, per_quarter)


def plane(name, c, right, up, w, h, material, uv=True):
    """A flat rectangle centred at c spanning right (w) and up (h); UV 0..1."""
    hw, hh = w / 2, h / 2
    verts = [
        tuple(c[i] - right[i] * hw - up[i] * hh for i in range(3)),
        tuple(c[i] + right[i] * hw - up[i] * hh for i in range(3)),
        tuple(c[i] + right[i] * hw + up[i] * hh for i in range(3)),
        tuple(c[i] - right[i] * hw + up[i] * hh for i in range(3)),
    ]
    return make_object(name, verts, [(0, 1, 2, 3)], material,
                       [(0, 0), (1, 0), (1, 1), (0, 1)] if uv else None)


# ---------------------------------------------------------------------------
# Materials (the app swaps some of these by name for its own)
# ---------------------------------------------------------------------------

MATS = {}


def mat(name, color, rough=0.8, metal=0.0, emit=None, strength=0.0, alpha=1.0, transmission=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if transmission:
        bsdf.inputs["Transmission Weight"].default_value = transmission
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
    mat("Concrete", (0.5, 0.5, 0.51), 0.85)
    mat("ConcreteDark", (0.2, 0.2, 0.22), 0.9)
    mat("Plaza", (0.16, 0.16, 0.17), 0.9)
    mat("Facade", (0.12, 0.13, 0.16), 0.4, metal=0.6)
    mat("Grass", (0.07, 0.25, 0.05), 0.95)
    mat("PitchClay", (0.62, 0.52, 0.36), 0.9)
    mat("Line", (0.9, 0.9, 0.9), 0.7)
    mat("FloorCover", (0.09, 0.09, 0.1), 0.6)
    mat("StageBlack", (0.02, 0.02, 0.025), 0.35)
    mat("Truss", (0.55, 0.56, 0.6), 0.35, metal=0.9)
    mat("Steel", (0.72, 0.73, 0.76), 0.3, metal=1.0)
    mat("Barrier", (0.03, 0.03, 0.03), 0.6)
    mat("Membrane", (0.92, 0.93, 0.96), 0.45, alpha=0.9, transmission=0.35)
    mat("Glass", (0.75, 0.85, 0.95), 0.04, alpha=0.25, transmission=1.0)
    mat("Wood", (0.32, 0.18, 0.09), 0.5)
    mat("PortalDark", (0.015, 0.015, 0.02), 0.9)
    mat("SignPanel", (0.03, 0.035, 0.05), 0.4)
    mat("Net", (0.95, 0.95, 0.95), 0.8, alpha=0.35)
    mat("Floodlight", (1, 1, 1), 0.5, emit=(1.0, 0.97, 0.92), strength=40.0)
    mat("WarmLight", (1, 1, 1), 0.5, emit=(1.0, 0.72, 0.42), strength=8.0)
    mat("StepLight", (1, 1, 1), 0.5, emit=(1.0, 0.7, 0.38), strength=6.0)
    mat("AccentBlue", (0.1, 0.2, 1.0), 0.5, emit=(0.18, 0.32, 1.0), strength=14.0)
    mat("RigLight", (1, 1, 1), 0.5, emit=(1.0, 0.5, 0.9), strength=20.0)
    # The app draws live pictures on these (event name, scores, ticker).
    mat("LED_Main", (0.05, 0.05, 0.15), 0.3, emit=(0.25, 0.2, 0.9), strength=4.0)
    mat("LED_Side", (0.05, 0.05, 0.15), 0.3, emit=(0.25, 0.2, 0.9), strength=4.0)
    mat("LED_Ribbon", (0.05, 0.05, 0.15), 0.3, emit=(0.5, 0.2, 1.0), strength=5.0)
    mat("LED_Board", (0.05, 0.05, 0.15), 0.3, emit=(0.3, 0.25, 1.0), strength=4.0)
    mat("LED_Stage", (0.05, 0.05, 0.15), 0.3, emit=(0.9, 0.3, 0.8), strength=5.0)
    mat("LED_StageSide", (0.05, 0.05, 0.15), 0.3, emit=(0.9, 0.3, 0.8), strength=5.0)
    # Chairs are white; the app tints each seat.
    mat("SeatBase", (1, 1, 1), 0.5)


# ---------------------------------------------------------------------------
# Seating plan
# ---------------------------------------------------------------------------

LOWER = dict(r0=75.0, depth=0.85, h0=2.0, rise=0.38, rows=20)
SUITE_ROWS = [(95.0, 12.5), (96.1, 12.95)]  # (radius, tread height) of the suite balconies
MIDDLE = dict(r0=95.6, depth=0.88, h0=18.4, rise=0.52, rows=14)
UPPER = dict(r0=111.425, depth=0.85, h0=32.0, rise=0.64, rows=16)
SEAT_PITCH = 0.55
CLUB_PITCH = 0.66
SUITE_PITCH = 0.95
CLUB_ROWS = 3
AISLE = 0.6  # half an aisle at each end of a row
ROW_LETTERS = [c for c in "ABCDEFGHJKLMNPQRSTUVWXYZ"] + ["AA", "BB", "CC", "DD", "EE", "FF"]
TIER_SECTIONS = {"lower": 44, "middle": 48, "upper": 40}


def r3(v):
    return round(v, 3)


def tier_back(cfg):
    return cfg["r0"] + cfg["depth"] * (cfg["rows"] - 0.5)


def tier_top(cfg):
    return cfg["h0"] + cfg["rise"] * (cfg["rows"] - 1)


def tier_bounds(n, r_mid):
    """n block boundaries (loop positions u) of equal length at radius r_mid,
    starting at the east end; the aisles run straight out from the field."""
    L = s_of_u(5.0, r_mid)
    return [u_at_s(k * L / n, r_mid) if k < n else 5.0 for k in range(n + 1)]


def bowl_row(r, h, u0, u1, pitch):
    s0, s1 = s_of_u(u0, r), s_of_u(u1, r)
    usable = (s1 - s0) - 2 * AISLE
    n = max(0, int(usable // pitch) + 1)
    start = (s0 + s1) / 2 - (n - 1) * pitch / 2
    return dict(r=r3(r), h=r3(h), s=r3(start), p=pitch, n=n)


def outline_bowl(u0, u1, r_front, r_back, steps=8):
    pts = [point_u(u0 + (u1 - u0) * k / steps, r_front)[0] for k in range(steps + 1)]
    pts += [point_u(u0 + (u1 - u0) * k / steps, r_back)[0] for k in range(steps, -1, -1)]
    return [[r3(x), r3(y)] for x, y in pts]


def stand_of(nx, ny):
    if abs(nx) >= abs(ny):
        return "East Stand" if nx > 0 else "West Stand"
    return "North Stand" if ny > 0 else "South Stand"


def plan_sections():
    sections = []
    bounds = {}
    for tier, cfg, letter in (("lower", LOWER, "L"), ("middle", MIDDLE, "M"), ("upper", UPPER, "U")):
        n = TIER_SECTIONS[tier]
        r_mid = cfg["r0"] + cfg["depth"] * cfg["rows"] / 2
        ub = tier_bounds(n, r_mid)
        bounds[tier] = ub
        for k in range(n):
            u0, u1 = ub[k], ub[k + 1]
            (cx, cy), (nx, ny) = point_u((u0 + u1) / 2, r_mid)
            behind_stage = nx < -0.72  # the west end, behind a concert stage
            club = tier == "middle" and abs(ny) > 0.8
            rows, club_rows = [], []
            for i in range(cfg["rows"]):
                r = cfg["r0"] + i * cfg["depth"]
                h = cfg["h0"] + i * cfg["rise"]
                if club and i < CLUB_ROWS:
                    row = bowl_row(r, h, u0, u1, CLUB_PITCH)
                    row["label"] = ROW_LETTERS[i]
                    club_rows.append(row)
                else:
                    row = bowl_row(r, h, u0, u1, SEAT_PITCH)
                    row["label"] = ROW_LETTERS[i]
                    rows.append(row)
            num = k + 1
            common = dict(
                stand=stand_of(nx, ny),
                kind="bowl",
                closedIn=["concert"] if behind_stage else [],
                normal=[r3(nx), r3(ny)],
            )
            h_mid = cfg["h0"] + cfg["rise"] * cfg["rows"] / 2
            first = cfg["r0"] - cfg["depth"] / 2
            sections.append(dict(
                id=f"{letter}{num}",
                name={"lower": "Lower", "middle": "Middle", "upper": "Upper"}[tier] + f" {letter}{num}",
                tier=tier,
                chair="stadium",
                cat=tier,
                rows=rows,
                outline=outline_bowl(u0, u1, first + (cfg["depth"] * CLUB_ROWS if club else 0),
                                     tier_back(cfg)),
                centre=[r3(cx), r3(cy), r3(h_mid)],
                **common,
            ))
            if club_rows:
                (ccx, ccy), _ = point_u((u0 + u1) / 2, cfg["r0"] + cfg["depth"])
                sections.append(dict(
                    id=f"C{num}",
                    name=f"Club C{num}",
                    tier="club",
                    chair="club",
                    cat="club",
                    rows=club_rows,
                    outline=outline_bowl(u0, u1, first, first + cfg["depth"] * CLUB_ROWS),
                    centre=[r3(ccx), r3(ccy), r3(cfg["h0"] + cfg["rise"])],
                    **common,
                ))
    # Premium suites: one glass box with a two-row balcony per middle block.
    ub = bounds["middle"]
    for k in range(TIER_SECTIONS["middle"]):
        u0, u1 = ub[k], ub[k + 1]
        rows = []
        for i, (r, h) in enumerate(SUITE_ROWS):
            row = bowl_row(r, h, u0, u1, SUITE_PITCH)
            row["label"] = ROW_LETTERS[i]
            rows.append(row)
        (cx, cy), (nx, ny) = point_u((u0 + u1) / 2, 95.5)
        sections.append(dict(
            id=f"S{k + 1}",
            name=f"Premium Suite S{k + 1}",
            stand=stand_of(nx, ny),
            tier="suite",
            kind="bowl",
            chair="lounge",
            cat="suite",
            closedIn=["concert"] if nx < -0.72 else [],
            rows=rows,
            outline=outline_bowl(u0, u1, 94.45, 96.7),
            centre=[r3(cx), r3(cy), 13.0],
            normal=[r3(nx), r3(ny)],
        ))
    # Concert floor: seated blocks facing the stage (-X), and the standing pit.
    blocks = [("F-A", -40.0, -16.0, -41.0, -13.0), ("F-B", -12.0, 12.0, -41.0, -13.0),
              ("F-C", 16.0, 40.0, -41.0, -13.0), ("F-D", -40.0, -16.0, 7.0, 29.0),
              ("F-E", -12.0, 12.0, 7.0, 29.0), ("F-F", 16.0, 40.0, 7.0, 29.0)]
    for name, y0, y1, x0, x1 in blocks:
        rows = []
        x, i = x0, 0
        while x <= x1 + 1e-6:
            n = int(((y1 - y0) - 0.4) // SEAT_PITCH) + 1
            ys = (y0 + y1) / 2 - (n - 1) * SEAT_PITCH / 2
            rows.append(dict(label=ROW_LETTERS[i] if i < len(ROW_LETTERS) else f"R{i + 1}",
                             x=r3(x), y=r3(ys), dy=SEAT_PITCH, h=FLOOR_TOP, n=n))
            x += 1.0
            i += 1
        sections.append(dict(
            id=name, name=f"Event Floor {name[-1]}", stand="Event Floor", tier="floor",
            kind="floor", chair="floor", cat="floor", modes=["concert"], closedIn=[],
            face=[-1, 0], rows=rows,
            outline=[[x0 - 0.5, y0], [x1 + 0.5, y0], [x1 + 0.5, y1], [x0 - 0.5, y1]],
            centre=[(x0 + x1) / 2, (y0 + y1) / 2, 0.0], normal=[1, 0],
        ))
    sections.append(dict(
        id="PIT", name="Fan Pit (standing)", stand="Event Floor", tier="floor", kind="ga",
        cat="pit", modes=["concert"], closedIn=[], capacity=3500,
        outline=[[-57.0, -30.0], [-44.0, -30.0], [-44.0, 30.0], [-57.0, 30.0]],
        centre=[-50.5, 14.0, 0.0], normal=[1, 0],
    ))
    return sections, bounds


# ---------------------------------------------------------------------------
# The bowl
# ---------------------------------------------------------------------------

LB, LT = tier_back(LOWER), tier_top(LOWER)
MB, MT = tier_back(MIDDLE), tier_top(MIDDLE)
UB, UT = tier_back(UPPER), tier_top(UPPER)
WALL_L = 93.6  # back wall of the lower tier (the gates), front of the suite balconies
SUITE_GLASS, SUITE_BACK = 96.7, 101.0
FASCIA_U = 108.4  # front of the upper tier overhang
ROOF_OUT, ROOF_IN = 129.0, 86.0


def tier_profile(cfg):
    pts = []
    for i in range(cfg["rows"]):
        r = cfg["r0"] + i * cfg["depth"]
        h = cfg["h0"] + i * cfg["rise"]
        pts += [(r - cfg["depth"] / 2, h), (r + cfg["depth"] / 2, h)]
    return pts


def build_bowl():
    prof = [(FIELD_R, 0.0), (73.4, 0.0), (73.4, LOWER["h0"])]
    prof += tier_profile(LOWER)
    # Cross aisle behind the lower tier, the gate wall, the suite balconies,
    # the suites themselves and the ceiling over them.
    prof += [(LB, LT + 0.35), (WALL_L, LT + 0.35), (WALL_L, 12.5), (95.55, 12.5), (95.55, 12.95),
             (SUITE_BACK, 12.95), (SUITE_BACK, 15.8), (WALL_L, 16.1), (WALL_L, 17.6),
             (MIDDLE["r0"] - MIDDLE["depth"] / 2, 17.6)]
    prof += tier_profile(MIDDLE)
    prof += [(MB, MT + 0.35), (109.2, MT + 0.35), (109.2, 28.7), (FASCIA_U, 28.9),
             (FASCIA_U, 30.9), (UPPER["r0"] - UPPER["depth"] / 2, 30.9)]
    prof += tier_profile(UPPER)
    prof += [(UB, UT + 0.35), (126.0, UT + 0.35), (126.0, 46.2), (130.0, 46.2), (130.0, 0.0)]
    sweep("Bowl", prof, "Concrete", per_quarter=32)

    # Glass balustrades with a steel handrail on top.
    for name, r, z0, z1 in (("LowerFront", 73.45, LOWER["h0"], LOWER["h0"] + 1.05),
                            ("SuiteFront", WALL_L + 0.05, 12.5, 13.55),
                            ("MiddleFront", MIDDLE["r0"] - MIDDLE["depth"] / 2 + 0.04, 18.4, 19.45),
                            ("UpperFront", UPPER["r0"] - UPPER["depth"] / 2 + 0.04, 32.0, 33.0)):
        band(f"Glass_{name}", r, z0, z1, "Glass")
        square_ring(f"Rail_{name}", r, z1 + 0.03, 0.03, "Steel")
    # Suites: glass fronts, timber back walls, warm ceiling lights.
    band("Glass_Suites", SUITE_GLASS, 12.95, 15.8, "Glass")
    band("SuiteBackWall", SUITE_BACK - 0.05, 12.95, 15.8, "Wood")
    flat_ring("SuiteCeilingLights", 97.4, 100.4, 15.74, "WarmLight")
    flat_ring("BalconyLights", 94.2, 96.4, 16.05, "WarmLight")
    # LED ribbons on the fascias, and boards round the field.
    band("LED_RibbonSuites", WALL_L - 0.05, 16.2, 17.5, "LED_Ribbon", tile=32.0)
    band("LED_RibbonUpper", FASCIA_U - 0.05, 29.1, 30.7, "LED_Ribbon", tile=32.0)
    band("LED_PerimeterBoards", 71.2, 0.0, 0.95, "LED_Board", tile=48.0)
    band("BoardBacks", 71.3, 0.0, 0.95, "StageBlack")
    # Blue glow along the top of the outside wall.
    band("FacadeGlow", 130.15, 43.6, 44.2, "AccentBlue")
    make_object("Plaza", [(-360, -360, -0.3), (360, -360, -0.3), (360, 360, -0.3), (-360, 360, -0.3)],
                [(0, 1, 2, 3)], "Plaza")
    # Facade fins.
    f = Builder()
    L = s_of_u(5.0, 130.6)
    for k in range(int(L // 6)):
        (x, y), t, n = ring_at(u_at_s(k * 6.0, 130.6), 130.6)
        obox(f, x, y, t[0], t[1], 0.18, 0.6, 0.0, 47.0)
    f.build("FacadeFins", ["Facade"])


def build_suites(bounds):
    """Partitions between the suites, bar counters, and the gates under them."""
    b = Builder()
    ub = bounds["middle"]
    for k in range(len(ub) - 1):
        u = ub[k]
        (x, y), t, n = ring_at(u, (SUITE_GLASS + SUITE_BACK) / 2)
        obox(b, x, y, t[0], t[1], 0.08, (SUITE_BACK - SUITE_GLASS) / 2, 12.95, 15.8, 0)
        (x, y), t, n = ring_at(u, (WALL_L + SUITE_GLASS) / 2)
        obox(b, x, y, t[0], t[1], 0.03, (SUITE_GLASS - WALL_L) / 2, 12.5, 13.6, 1)
        (x, y), t, n = ring_at((ub[k] + ub[k + 1]) / 2, 100.4)
        obox(b, x, y, t[0], t[1], 1.6, 0.3, 12.95, 14.0, 2)
    b.build("SuiteFitout", ["Wood", "Glass", "Wood"])


def build_gates(bounds):
    """Tunnels (gates) through the wall behind the lower tier, each with a sign."""
    signs = []
    b = Builder()
    ub = bounds["lower"]
    g = 0
    for k in range(1, len(ub) - 1, 4):
        g += 1
        u = (ub[k] + ub[k + 1]) / 2
        (x, y), t, n = ring_at(u, WALL_L + 0.7)
        obox(b, x, y, t[0], t[1], 1.6, 0.72, LT + 0.35, LT + 2.6, 0)
        (x, y), t, n = ring_at(u, WALL_L - 0.04)
        obox(b, x, y, t[0], t[1], 1.25, 0.03, LT + 2.75, LT + 3.15, 1)
        signs.append(dict(kind="gate", text=f"GATE {g}", pos=[r3(x - n[0] * 0.04), r3(y - n[1] * 0.04),
                     r3(LT + 2.95)], normal=[r3(-n[0]), r3(-n[1])], w=2.5, h=0.4))
    b.build("Gates", ["PortalDark", "SignPanel"])
    return signs


def build_aisles(bounds, sections):
    """Steps with lit noses up every aisle, a centre handrail, and block signs."""
    steps, lights, rails = Builder(), Builder(), Builder()
    for tier, cfg in (("lower", LOWER), ("middle", MIDDLE), ("upper", UPPER)):
        d, rise = cfg["depth"], cfg["rise"]
        for u in bounds[tier][:-1]:
            prev = None
            for i in range(cfg["rows"]):
                r = cfg["r0"] + i * d
                h = cfg["h0"] + i * rise
                (x, y), t, n = ring_at(u, r)
                if i < cfg["rows"] - 1:
                    (sx, sy), _, _ = ring_at(u, r + d / 4)
                    obox(steps, sx, sy, t[0], t[1], 0.5, d / 4, h, h + rise / 2)
                    # A lit strip on the nose of the step (one quad facing the field).
                    (lx, ly), _, _ = ring_at(u, r - 0.01)
                    top = h + rise / 2
                    base = len(lights.verts)
                    for st, z in ((-1, top - 0.035), (1, top - 0.035), (1, top - 0.01), (-1, top - 0.01)):
                        lights.verts.append((lx + t[0] * 0.42 * st, ly + t[1] * 0.42 * st, z))
                    lights.faces.append((base, base + 1, base + 2, base + 3))
                    lights.mats.append(0)
                top = (x, y, h + 1.0)
                if prev and tier != "middle":
                    rails.cylinder(prev, top, 0.025, segs=4)
                if tier != "middle" and i % 4 == 0:
                    rails.cylinder((x, y, h), (x, y, h + 1.0), 0.025, segs=4)
                prev = top
    steps.build("AisleSteps", ["Concrete"])
    lights.build("StepLights", ["StepLight"])
    rails.build("AisleRails", ["Steel"])
    # Block signs on the front wall of the lower tier, like "L12 · Rows A–T".
    signs = []
    pb = Builder()
    for sec in sections:
        if sec.get("tier") != "lower":
            continue
        u0 = u_at_s(sec["rows"][0]["s"], sec["rows"][0]["r"])
        u1 = u_at_s(sec["rows"][0]["s"] + sec["rows"][0]["p"] * (sec["rows"][0]["n"] - 1),
                    sec["rows"][0]["r"])
        (x, y), t, n = ring_at((u0 + u1) / 2, 73.36)
        obox(pb, x, y, t[0], t[1], 0.75, 0.03, 0.55, 1.65)
        last = sec["rows"][-1]
        signs.append(dict(
            kind="block", text=sec["id"],
            sub=f"Rows {sec['rows'][0]['label']}–{last['label']} · Seats 1–{max(r['n'] for r in sec['rows'])}",
            pos=[r3(x - n[0] * 0.04), r3(y - n[1] * 0.04), 1.1], normal=[r3(-n[0]), r3(-n[1])],
            w=1.5, h=1.1))
    pb.build("BlockSigns", ["SignPanel"])
    return signs


def roof_z(r):
    """Height of the roof membrane at radius r (rising gently towards the oculus)."""
    f = (r - ROOF_IN) / (ROOF_OUT - ROOF_IN)
    return 55.4 - 6.6 * f - 0.8 * math.sin(math.pi * f)


def build_roof():
    radii = [ROOF_IN + (ROOF_OUT - ROOF_IN) * k / 8 for k in range(9)]
    sweep("RoofMembrane", [(r, roof_z(r)) for r in radii], "Membrane", per_quarter=48)
    square_ring("RoofOuterRing", ROOF_OUT, roof_z(ROOF_OUT) - 1.2, 1.1, "Steel")
    square_ring("InnerRingTop", ROOF_IN, roof_z(ROOF_IN) - 0.4, 0.55, "Truss")
    square_ring("InnerRingBottom", ROOF_IN, roof_z(ROOF_IN) - 4.2, 0.55, "Truss")
    t, glow, lamps = Builder(), Builder(), Builder()
    # Radial trusses.
    L = s_of_u(5.0, 100.0)
    n_truss = 72
    for k in range(n_truss):
        u = u_at_s(k * L / n_truss, 100.0)
        pts_top, pts_bot = [], []
        for j, r in enumerate(radii):
            (x, y), _ = point_u(u, r)
            depth = 3.8 - 2.2 * j / 8
            pts_top.append((x, y, roof_z(r) - 0.35))
            pts_bot.append((x, y, roof_z(r) - 0.35 - depth))
        for j in range(8):
            t.cylinder(pts_top[j], pts_top[j + 1], 0.16, segs=4)
            t.cylinder(pts_bot[j], pts_bot[j + 1], 0.16, segs=4)
            t.cylinder(pts_top[j], pts_bot[j + 1] if j % 2 == 0 else pts_bot[j], 0.08, segs=4)
            t.cylinder(pts_top[j + 1], pts_bot[j + 1], 0.08, segs=4)
            a, b2 = pts_bot[j], pts_bot[j + 1]
            glow.cylinder((a[0], a[1], a[2] - 0.3), (b2[0], b2[1], b2[2] - 0.3), 0.07, segs=4)
    # Lattice of the inner ring, with clusters of floodlights below it.
    L_in = s_of_u(5.0, ROOF_IN)
    n_post = 120
    for k in range(n_post):
        u = u_at_s(k * L_in / n_post, ROOF_IN)
        u2 = u_at_s((k + 1) * L_in / n_post, ROOF_IN)
        (x, y), _ = point_u(u, ROOF_IN)
        (x2, y2), _ = point_u(u2, ROOF_IN)
        zt, zb = roof_z(ROOF_IN) - 0.4, roof_z(ROOF_IN) - 4.2
        t.cylinder((x, y, zb), (x, y, zt), 0.1, segs=5)
        t.cylinder((x, y, zb), (x2, y2, zt), 0.07, segs=5)
    for k in range(66):
        u = u_at_s((k + 0.5) * L_in / 66, ROOF_IN - 0.6)
        for j in (-1, 0, 1):
            (x, y), tt, n = ring_at(u, ROOF_IN - 0.6)
            cx, cy = x + tt[0] * j * 1.3, y + tt[1] * j * 1.3
            obox(lamps, cx, cy, tt[0], tt[1], 0.55, 0.35, zb - 0.9, zb - 0.45, 0, bottom=True)
            obox(lamps, cx - n[0] * 0.05, cy - n[1] * 0.05, tt[0], tt[1], 0.6, 0.42, zb - 0.45, zb - 0.1, 1)
    t.build("RoofTrusses", ["Truss"])
    glow.build("RoofGlow", ["AccentBlue"])
    lamps.build("Floodlights", ["Floodlight", "StageBlack"])
    # Speaker clusters hanging from the inner ring.
    s = Builder()
    for k in range(8):
        u = u_at_s((k + 0.25) * L_in / 8, ROOF_IN - 2.0)
        (x, y), tt, n = ring_at(u, ROOF_IN - 2.0)
        obox(s, x, y, tt[0], tt[1], 0.7, 0.6, 42.0, 49.0, 0, bottom=True)
        s.cylinder((x, y, 49.0), (x, y, roof_z(ROOF_IN) - 4.2), 0.05, segs=4, mat_index=1)
    s.build("RoofSpeakers", ["StageBlack", "Steel"])


def hanging_screen(name, u, r, w, h, zc, material, frame):
    (x, y), (nx, ny) = point_u(u, r)
    right = (ny, -nx, 0.0)
    up = (0.0, 0.0, 1.0)
    c = (x - nx * 0.35, y - ny * 0.35, zc)
    plane(name, c, right, up, w, h, material)
    obox(frame, x, y, -ny, nx, w / 2 + 0.4, 0.3, zc - h / 2 - 0.4, zc + h / 2 + 0.4, 0, bottom=True)
    top = roof_z(r) - 0.35 - (3.8 - 2.2 * (r - ROOF_IN) / (ROOF_OUT - ROOF_IN))
    for s in (-0.35, 0.35):
        hx, hy = x + right[0] * w * s, y + right[1] * w * s
        frame.cylinder((hx, hy, zc + h / 2 + 0.4), (hx, hy, top), 0.06, segs=5, mat_index=1)
    return dict(c=[r3(c[0]), r3(c[1]), r3(zc)], normal=[r3(-nx), r3(-ny)], w=w, h=h)


def build_screens():
    frame = Builder()
    screens = [
        hanging_screen("LED_ScreenWest", 2.5, 100.0, 30.0, 12.0, 41.0, "LED_Main", frame),
        hanging_screen("LED_ScreenEast", 0.0, 100.0, 30.0, 12.0, 41.0, "LED_Main", frame),
        hanging_screen("LED_ScreenNW", 2.22, 100.0, 18.0, 10.0, 41.5, "LED_Side", frame),
        hanging_screen("LED_ScreenSW", 2.78, 100.0, 18.0, 10.0, 41.5, "LED_Side", frame),
    ]
    frame.build("ScreenFrames", ["StageBlack", "Steel"])
    return screens


def build_field():
    us = u_samples(32)
    verts = [point_u(u, FIELD_R)[0] + (0.0,) for u in us]
    uvs = [(v[0] / 160 + 0.5, v[1] / 160 + 0.5) for v in verts]
    make_object("Field", verts, [tuple(range(len(verts)))], "Grass", uvs)


def circle_ring(b, cx, cy, r, w, z, a0=0.0, a1=2 * math.pi, segs=64, mat_index=0):
    for k in range(segs):
        t0 = a0 + (a1 - a0) * k / segs
        t1 = a0 + (a1 - a0) * (k + 1) / segs
        ps = []
        for t, rr in ((t0, r - w / 2), (t0, r + w / 2), (t1, r + w / 2), (t1, r - w / 2)):
            ps.append((cx + rr * math.cos(t), cy + rr * math.sin(t), z))
        base = len(b.verts)
        b.verts += ps
        b.faces.append((base, base + 1, base + 2, base + 3))
        b.mats.append(mat_index)


def line(b, x0, y0, x1, y1, w=0.12, z=0.012, mat_index=0):
    b.box(min(x0, x1) - (w / 2 if x0 == x1 else 0), max(x0, x1) + (w / 2 if x0 == x1 else 0),
          min(y0, y1) - (w / 2 if y0 == y1 else 0), max(y0, y1) + (w / 2 if y0 == y1 else 0),
          0.0, z, mat_index)


def build_cricket():
    b = Builder()
    b.box(-10.06, 10.06, -1.525, 1.525, 0.0, 0.03, 1)  # the pitch
    for sx in (-1, 1):
        for x, half in ((10.06, 1.32), (8.84, 1.83)):
            b.box(sx * x - 0.04, sx * x + 0.04, -half, half, 0.03, 0.036, 0)
        for y in (-0.115, 0.0, 0.115):
            b.cylinder((sx * 10.06, y, 0.03), (sx * 10.06, y, 0.74), 0.018, segs=6)
        b.box(sx * 78.0 - 0.3, sx * 78.0 + 0.3, -9.0, 9.0, 0.0, 7.5, 0)  # sight screens
    # 30-yard circle, dashed.
    L = s_of_u(5.0, 27.4)
    for k in range(int(L // 2.2)):
        (x, y), t, n = ring_at(u_at_s(k * 2.2, 27.4), 27.4)
        obox(b, x, y, t[0], t[1], 0.4, 0.06, 0.0, 0.014)
    b.build("CricketMarkings", ["Line", "PitchClay"])
    square_ring("BoundaryRope", BOUNDARY_R, 0.1, 0.1, "Line", per_quarter=48)


def build_football():
    b = Builder()
    X, Y = 52.5, 34.0
    for x0, y0, x1, y1 in ((-X, -Y, X, -Y), (-X, Y, X, Y), (-X, -Y, -X, Y), (X, -Y, X, Y),
                           (0, -Y, 0, Y)):
        line(b, x0, y0, x1, y1)
    for s in (-1, 1):
        for depth, half in ((16.5, 20.16), (5.5, 9.16)):
            line(b, s * X, -half, s * (X - depth), -half)
            line(b, s * X, half, s * (X - depth), half)
            line(b, s * (X - depth), -half, s * (X - depth), half)
        b.box(s * 41.5 - 0.15, s * 41.5 + 0.15, -0.15, 0.15, 0.0, 0.012, 0)
        a = math.acos(5.5 / 9.15)
        if s > 0:
            circle_ring(b, 41.5, 0.0, 9.15, 0.12, 0.012, math.pi - a, math.pi + a, 20)
        else:
            circle_ring(b, -41.5, 0.0, 9.15, 0.12, 0.012, -a, a, 20)
        # Goals with nets.
        gx = s * X
        for y in (-3.66, 3.66):
            b.cylinder((gx, y, 0), (gx, y, 2.44), 0.06, segs=8)
            b.cylinder((gx, y, 2.44), (gx + s * 2.0, y, 1.5), 0.03, segs=5)
        b.cylinder((gx, -3.66, 2.44), (gx, 3.66, 2.44), 0.06, segs=8)
        for y in (-Y, Y):  # corner flags
            b.cylinder((gx, y, 0), (gx, y, 1.5), 0.02, segs=4)
    circle_ring(b, 0.0, 0.0, 9.15, 0.12, 0.012)
    b.build("FootballMarkings", ["Line"])
    n = Builder()
    for s in (-1, 1):
        gx = s * 52.5
        base = len(n.verts)
        n.verts += [(gx + s * 2.0, -3.66, 0), (gx + s * 2.0, 3.66, 0), (gx + s * 2.0, 3.66, 1.5),
                    (gx + s * 2.0, -3.66, 1.5), (gx, -3.66, 2.44), (gx, 3.66, 2.44)]
        n.faces += [(base, base + 1, base + 2, base + 3), (base + 3, base + 2, base + 5, base + 4)]
        n.mats += [0, 0]
    n.build("GoalNets", ["Net"])


def build_concert():
    b = Builder()
    b.box(-58.0, 32.0, -46.0, 46.0, 0.0, FLOOR_TOP, 0)  # floor over the grass
    b.box(-79.0, -58.0, -28.0, 28.0, 0.0, 2.4, 1)  # stage deck
    b.box(-58.0, -44.5, -2.2, 2.2, 0.0, 1.8, 1)  # catwalk
    b.build("ConcertFloor", ["FloorCover", "StageBlack"])
    t = Builder()
    for x in (-78.0, -60.0):
        for y in (-27.0, 27.0):
            t.box(x - 0.6, x + 0.6, y - 0.6, y + 0.6, 2.4, 26.5, 0)
    for y0, y1 in ((-27.6, -26.4), (26.4, 27.6)):
        t.box(-78.6, -59.4, y0, y1, 25.2, 26.5, 0)
    for x0 in (-78.6, -69.6, -60.6):
        t.box(x0, x0 + 1.2, -27.6, 27.6, 25.2, 26.5, 0)
    for y in (-30.0, 30.0):  # line arrays
        t.box(-61.0, -59.0, y - 1.0, y + 1.0, 9.0, 21.0, 1)
    t.box(-79.5, -78.6, -28.0, 28.0, 2.4, 25.0, 1)  # back wall
    for k in range(20):
        y = -25.0 + k * 50.0 / 19
        t.box(-60.6, -59.9, y - 0.3, y + 0.3, 24.4, 25.1, 2)
    t.build("StageRig", ["Truss", "StageBlack", "RigLight"])
    plane("LED_StageMain", (-78.4, 0.0, 13.0), (0, 1, 0), (0, 0, 1), 30.0, 15.0, "LED_Stage")
    plane("LED_StageLeft", (-78.3, -21.5, 13.0), (0, 1, 0), (0, 0, 1), 7.0, 14.0, "LED_StageSide")
    plane("LED_StageRight", (-78.3, 21.5, 13.0), (0, 1, 0), (0, 0, 1), 7.0, 14.0, "LED_StageSide")
    f = Builder()
    for x0, x1, y0, y1 in ((-57.5, -44.0, -30.1, -29.9), (-57.5, -44.0, 29.9, 30.1),
                           (-44.1, -43.9, -30.0, -2.2), (-44.1, -43.9, 2.2, 30.0)):
        f.box(x0, x1, y0, y1, FLOOR_TOP, 1.4, 0)
    f.box(-3.0, 3.0, -4.0, 4.0, FLOOR_TOP, 3.4, 0)  # sound desk tower
    f.box(-3.4, 3.4, -4.4, 4.4, 3.4, 3.7, 0)
    f.build("Barriers", ["Barrier"])


# ---------------------------------------------------------------------------
# Chairs: detailed models (near the camera, and in the Blender renders) and
# plain ones of a couple of dozen faces for the far seats. All face +X.
# ---------------------------------------------------------------------------


def club_chair_hi():
    c = ChairMesh()
    c.box(-0.2, 0.16, -0.22, 0.22, 0.0, 0.34, metal=1, ao=0.5)  # upholstered plinth
    c.box(-0.2, 0.27, -0.25, 0.25, 0.34, 0.5, ao=1.0, bevel=0.045)  # seat cushion
    c.box(-0.34, -0.16, -0.25, 0.25, 0.38, 1.08, ao=0.95, shear_x=-0.1, bevel=0.06)  # back
    for y in (-0.3, 0.3):
        c.box(-0.28, 0.24, y - 0.045, y + 0.045, 0.3, 0.68, ao=0.9, bevel=0.025)  # arms
        c.tube((0.19, y, 0.6), (0.19, y, 0.69), 0.042, segs=10, metal=1, ao=0.8)  # cupholder
    return c.build("TPL_ClubHi")


def build_chair_templates():
    c = ChairMesh()
    c.box(-0.18, 0.23, -0.225, 0.225, 0.36, 0.45, ao=0.95)
    c.box(-0.27, -0.2, -0.21, 0.21, 0.44, 0.89, ao=1.0, shear_x=-0.05)
    c.build("TPL_Stadium")
    c = ChairMesh()
    c.box(-0.2, 0.27, -0.25, 0.25, 0.0, 0.5, ao=0.9)
    c.box(-0.34, -0.16, -0.25, 0.25, 0.4, 1.08, ao=1.0, shear_x=-0.1)
    for y in (-0.3, 0.3):
        c.box(-0.28, 0.24, y - 0.045, y + 0.045, 0.3, 0.68, ao=0.9)
    c.build("TPL_Club")
    c = ChairMesh()
    c.box(-0.32, 0.32, -0.36, 0.36, 0.0, 0.48, ao=0.9)
    c.box(-0.42, -0.24, -0.36, 0.36, 0.46, 1.02, ao=1.0, shear_x=-0.08)
    c.box(-0.34, 0.32, -0.4, -0.28, 0.12, 0.66, ao=0.92)
    c.box(-0.34, 0.32, 0.28, 0.4, 0.12, 0.66, ao=0.92)
    c.build("TPL_Lounge")
    c = ChairMesh()
    c.box(-0.2, 0.2, -0.205, 0.205, 0.43, 0.47, ao=1.0)
    c.box(-0.25, -0.215, -0.205, 0.205, 0.6, 0.88, ao=0.95)
    for y in (-0.19, 0.17):
        c.box(-0.17, 0.17, y, y + 0.02, 0.0, 0.43, metal=1, ao=0.7)
    c.build("TPL_Floor")
    stadium_chair_hi()
    club_chair_hi()
    lounge_chair_hi()
    floor_chair_hi()


CHAIR_MODEL_NAMES = {"stadium": "TPL_StadiumHi", "club": "TPL_ClubHi",
                     "lounge": "TPL_LoungeHi", "floor": "TPL_FloorHi"}
# What the seats look like: navy shells with a pattern of light grey ones,
# navy leather club seats, tan suite armchairs, black folding chairs.
REAL = {"stadium": "#1c2c68", "accent": "#cfd4de", "club": "#1b2350",
        "lounge": "#b0845a", "floor": "#19191d"}


def accent_seat(k, i):
    """The light grey seats that make the diagonal pattern in the stands
    (the app uses the same rule)."""
    return (k + 2 * i) % 13 < 2


def seat_points(sections):
    for sec in sections:
        if sec["kind"] == "ga":
            continue
        for i, row in enumerate(sec["rows"]):
            for k in range(row["n"]):
                if sec["kind"] == "bowl":
                    s = row["s"] + k * row["p"]
                    (x, y), (nx, ny) = point_u(u_at_s(s, row["r"]), row["r"])
                    yaw = math.atan2(-ny, -nx)
                else:
                    x, y = row["x"], row["y"] + k * row["dy"]
                    yaw = math.atan2(sec["face"][1], sec["face"][0])
                yield sec, i, k, (x, y, row["h"]), yaw


def add_chairs(sections, modes):
    import random

    rnd = random.Random(7)
    points = {}
    for sec, i, k, p, yaw in seat_points(sections):
        key = (sec["chair"], "concert" if sec.get("modes") else None)
        colour = REAL[sec["chair"]]
        if sec["chair"] == "stadium" and accent_seat(k, i):
            colour = REAL["accent"]
        c = srgb_to_linear(colour)
        f = 0.9 + 0.2 * rnd.random()
        points.setdefault(key, []).append((p, yaw, (c[0] * f, c[1] * f, c[2] * f, 1.0)))
    for (chair, mode), pts in points.items():
        me = bpy.data.meshes.new(f"SeatPoints_{chair}")
        me.from_pydata([q[0] for q in pts], [], [])
        a = me.attributes.new("yaw", "FLOAT", "POINT")
        a.data.foreach_set("value", [q[1] for q in pts])
        col = me.attributes.new("seat_color", "FLOAT_COLOR", "POINT")
        col.data.foreach_set("color", [v for q in pts for v in q[2]])
        ob = bpy.data.objects.new(f"Seats_{chair}", me)
        bpy.context.scene.collection.objects.link(ob)
        if mode:
            ob.parent = modes[mode]
        mod = ob.modifiers.new("Chairs", "NODES")
        mod.node_group = chair_node_group(CHAIR_MODEL_NAMES[chair])
    for ob in bpy.data.objects:
        if ob.name.startswith("TPL_"):
            ob.hide_render = True
    # The chair material: each seat's colour from its point, darkened by the
    # occlusion baked in UV v, steel where UV u is 1.
    m = MATS["SeatBase"]
    nodes, links = m.node_tree.nodes, m.node_tree.links
    attr = nodes.new("ShaderNodeAttribute")
    attr.attribute_type = "INSTANCER"
    attr.attribute_name = "seat_color"
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(nodes.new("ShaderNodeUVMap").outputs["UV"], sep.inputs["Vector"])
    shade = nodes.new("ShaderNodeMix")
    shade.data_type = "RGBA"
    shade.blend_type = "MULTIPLY"
    shade.inputs["Factor"].default_value = 1.0
    links.new(attr.outputs["Color"], shade.inputs["A"])
    links.new(sep.outputs["Y"], shade.inputs["B"])
    steel = nodes.new("ShaderNodeMix")
    steel.data_type = "RGBA"
    links.new(sep.outputs["X"], steel.inputs["Factor"])
    links.new(shade.outputs["Result"], steel.inputs["A"])
    steel.inputs["B"].default_value = (0.16, 0.16, 0.18, 1.0)
    bsdf = nodes.get("Principled BSDF")
    links.new(steel.outputs["Result"], bsdf.inputs["Base Color"])
    links.new(sep.outputs["X"], bsdf.inputs["Metallic"])
    bsdf.inputs["Roughness"].default_value = 0.42


# ---------------------------------------------------------------------------
# Only in the .blend (the app draws these itself): text on the screens and
# signs, richer shaders for the grass, LED and concrete.
# ---------------------------------------------------------------------------


def text(name, body, loc, normal, size, material, parent=None):
    from mathutils import Matrix, Vector

    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    cu.size = size
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.materials.append(MATS[material])
    ob = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(ob)
    z = Vector((normal[0], normal[1], 0.0)).normalized()
    x = Vector((-normal[1], normal[0], 0.0)).normalized()
    y = z.cross(x)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = Vector(loc)
    ob.matrix_world = m
    if parent:
        ob.parent = parent
        ob.matrix_parent_inverse = parent.matrix_world.inverted()
    return ob


def emissive_gradient(m, c0, c1, scale, strength, direction="X"):
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    tc = nodes.new("ShaderNodeTexCoord")
    wave = nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = direction
    wave.inputs["Scale"].default_value = scale
    wave.inputs["Distortion"].default_value = 2.0
    links.new(tc.outputs["UV"], wave.inputs["Vector"])
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*c0, 1)
    ramp.color_ramp.elements[1].color = (*c1, 1)
    links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = strength


def render_extras(signs, screens, modes):
    mat("SignText", (1, 1, 1), 0.5, emit=(1, 1, 1), strength=3.0)
    mat("ScreenText", (1, 1, 1), 0.5, emit=(1, 1, 1), strength=9.0)
    for sg in signs:
        x, y, z = sg["pos"]
        nx, ny = sg["normal"]
        if sg["kind"] == "gate":
            text(f"T_{sg['text']}", sg["text"], (x + nx * 0.02, y + ny * 0.02, z), sg["normal"],
                 0.28, "SignText")
        else:
            text(f"T_{sg['text']}", sg["text"], (x + nx * 0.02, y + ny * 0.02, z + 0.2), sg["normal"],
                 0.42, "SignText")
            text(f"T_{sg['text']}_sub", sg["sub"], (x + nx * 0.02, y + ny * 0.02, z - 0.22),
                 sg["normal"], 0.11, "SignText")
    for sc in screens:
        x, y, z = sc["c"]
        nx, ny = sc["normal"]
        if sc["w"] > 20:
            text("T_ScreenBrand", "BrainADZ", (x + nx * 0.05, y + ny * 0.05, z + 1.0), sc["normal"],
                 4.6, "ScreenText")
            text("T_ScreenArena", "A R E N A", (x + nx * 0.05, y + ny * 0.05, z - 2.8), sc["normal"],
                 1.8, "ScreenText")
        else:
            text("T_ScreenLive", "LIVE", (x + nx * 0.05, y + ny * 0.05, z), sc["normal"],
                 2.6, "ScreenText")
    emissive_gradient(MATS["LED_Main"], (0.05, 0.02, 0.35), (0.45, 0.12, 0.8), 1.2, 3.0)
    emissive_gradient(MATS["LED_Side"], (0.02, 0.05, 0.4), (0.2, 0.45, 1.0), 1.5, 5.0)
    emissive_gradient(MATS["LED_Ribbon"], (0.35, 0.05, 0.9), (0.05, 0.25, 1.0), 6.0, 6.0)
    emissive_gradient(MATS["LED_Board"], (0.1, 0.1, 0.6), (0.6, 0.1, 0.9), 9.0, 4.0)
    emissive_gradient(MATS["LED_Stage"], (0.35, 0.02, 0.4), (0.05, 0.1, 0.6), 1.2, 2.2, "Y")
    emissive_gradient(MATS["LED_StageSide"], (0.35, 0.02, 0.4), (0.05, 0.1, 0.6), 1.2, 2.2, "Y")
    concert = modes["concert"]
    text("T_StageLive", "BrainADZ LIVE", (-78.2, 0.0, 14.2), (1, 0), 3.6, "ScreenText", concert)
    text("T_StageSub", "ARENA TOUR", (-78.2, 0.0, 9.6), (1, 0), 1.5, "ScreenText", concert)
    for y in (-21.5, 21.5):
        text(f"T_StageSide{y}", "LIVE", (-78.1, y, 13.0), (1, 0), 1.6, "ScreenText", concert)
    # Mowing stripes and a little colour noise on the grass.
    m = MATS["Grass"]
    nodes, links = m.node_tree.nodes, m.node_tree.links
    tc = nodes.new("ShaderNodeTexCoord")
    wave = nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.wave_profile = "SAW"
    wave.inputs["Scale"].default_value = 0.0625
    links.new(tc.outputs["Object"], wave.inputs["Vector"])
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 0.6
    links.new(tc.outputs["Object"], noise.inputs["Vector"])
    step = nodes.new("ShaderNodeMath")
    step.operation = "GREATER_THAN"
    step.inputs[1].default_value = 0.5
    links.new(wave.outputs["Fac"], step.inputs[0])
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    links.new(step.outputs["Value"], mix.inputs["Factor"])
    mix.inputs["A"].default_value = (0.05, 0.2, 0.035, 1)
    mix.inputs["B"].default_value = (0.09, 0.32, 0.06, 1)
    mix2 = nodes.new("ShaderNodeMix")
    mix2.data_type = "RGBA"
    mix2.blend_type = "MULTIPLY"
    mix2.inputs["Factor"].default_value = 0.35
    links.new(mix.outputs["Result"], mix2.inputs["A"])
    links.new(noise.outputs["Color"], mix2.inputs["B"])
    links.new(mix2.outputs["Result"], nodes.get("Principled BSDF").inputs["Base Color"])
    # Concrete: a little grain.
    for name in ("Concrete",):
        m = MATS[name]
        nodes, links = m.node_tree.nodes, m.node_tree.links
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 18.0
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.08
        links.new(noise.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], nodes.get("Principled BSDF").inputs["Normal"])


# ---------------------------------------------------------------------------


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_materials()
    sections, bounds = plan_sections()
    build_field()
    build_bowl()
    build_suites(bounds)
    signs = build_gates(bounds)
    signs += build_aisles(bounds, sections)
    build_roof()
    screens = build_screens()
    modes = {m: group(f"MODE_{m}") for m in ("cricket", "football", "concert")}
    with under(modes["cricket"]):
        build_cricket()
    with under(modes["football"]):
        build_football()
    with under(modes["concert"]):
        build_concert()
    build_chair_templates()

    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT_DIR, "stadium.glb"),
        export_format="GLB",
        export_cameras=False,
        export_lights=False,
        export_apply=True,
        export_yup=True,
    )

    def ring(r, n=10):
        return [[r3(x), r3(y)] for x, y in (point_u(u, r)[0] for u in u_samples(n))]

    def seated(mode):
        return sum(sum(r["n"] for r in s["rows"]) for s in sections if s["kind"] != "ga"
                   and (not s.get("modes") or mode in s["modes"]) and mode not in s["closedIn"])

    venue = dict(
        name="BrainADZ Arena",
        city="New Delhi",
        note="A fictional multi-event stadium for this demo.",
        units="metres; x east, y north, z up (Blender). In three.js: (x, z, -y).",
        straightHalf=A,
        fieldR=FIELD_R,
        boundaryR=BOUNDARY_R,
        modes=dict(
            cricket=dict(label="Cricket", focus=[0.0, 0.0, 0.5], capacity=seated("cricket")),
            football=dict(label="Football", focus=[0.0, 0.0, 0.5], capacity=seated("football")),
            concert=dict(label="Concert", focus=[-74.0, 0.0, 12.0],
                         capacity=seated("concert") + 3500),
        ),
        decor=dict(
            field=ring(FIELD_R),
            bowlOuter=ring(130.0),
            lowerFront=ring(73.4),
            boundary=ring(BOUNDARY_R),
            stage=[[-79.0, -28.0], [-58.0, -28.0], [-58.0, 28.0], [-79.0, 28.0]],
            catwalk=[[-58.0, -2.2], [-44.5, -2.2], [-44.5, 2.2], [-58.0, 2.2]],
            foh=[[-3.0, -4.0], [3.0, -4.0], [3.0, 4.0], [-3.0, 4.0]],
            pitch=[[-10.06, -1.525], [10.06, -1.525], [10.06, 1.525], [-10.06, 1.525]],
            football=[[-52.5, -34.0], [52.5, -34.0], [52.5, 34.0], [-52.5, 34.0]],
        ),
        screens=screens,
        signs=signs,
        sections=sections,
    )
    with open(os.path.join(OUT_DIR, "venue.json"), "w") as fh:
        json.dump(venue, fh, separators=(",", ":"))

    add_chairs(sections, modes)
    render_extras(signs, screens, modes)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "arena.blend"), compress=True)
    caps = {k: v["capacity"] for k, v in venue["modes"].items()}
    print(f"Built BrainADZ Arena: {len(sections)} blocks, capacity {caps} -> {OUT_DIR}")


if __name__ == "__main__":
    main()
