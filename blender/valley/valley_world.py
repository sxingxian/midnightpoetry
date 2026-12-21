"""Lantern Valley: the studio's 3D world, iteration 2. Built in Blender from code (the Zorix method).

One valley flown through the night, north to south:
  Sky Observatory (Read, reflect & create)  the studio's observatory on the summit; apps on floating stones
  Lantern Valley  (Home & family)           a waterfall into a snowy village on a river of lanterns; Zeno's onsen
  Night Market Town (Work & chats)          lantern-strung terraces on the east hillside
  Moonlit Harbour (Money & plans)           boathouses on the quay; the studio lighthouse on the headland ("Also")

Writes:
  out/world.glb    terrain (vertex-coloured), river, falls, landmarks; one mesh per material
  out/derived.json plots per zone (position, height, facing, default style), tree instances, the river line,
                   the falls, named spots (Zetes's perches, Zeno's onsen) for the page
Run: /tmp/bpyenv/bin/python blender/valley_world.py
"""
import json
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "shared"))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Vector  # noqa: E402

from bkit import export, join, mat, merge_by_material, prim, reset, rgb, island, obj_from_bm  # noqa: E402
from valley import PEAK, PLATEAU_Y, HEADLAND, floor_y, height, river_x, fbm  # noqa: E402

ROOT = os.path.dirname(HERE)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "out", "valley")
os.makedirs(OUT, exist_ok=True)
random.seed(11)


def B(x, y, z):
    return Vector((x, -z, y))


def slope(x, z, e=1.0):
    return math.hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)) / (2 * e)


# ---------------------------------------------------------------- terrain
def terrain(coll):
    X0, X1, Z0, Z1, S = -150, 150, -200, 150, 2.0
    nx, nz = int((X1 - X0) / S) + 1, int((Z1 - Z0) / S) + 1
    bm = bmesh.new()
    col = bm.loops.layers.color.new("Color")
    vs = []
    hs = []
    for j in range(nz):
        row = []
        for i in range(nx):
            x, z = X0 + i * S, Z0 + j * S
            h = height(x, z)
            hs.append(h)
            row.append(bm.verts.new(B(x, h, z)))
        vs.append(row)
    snow, snow2, rock, rock2, sand = (Vector(rgb(c)[:3]) for c in ("#EEF2FA", "#D9E0EE", "#3A4058", "#55596E", "#8E8A86"))
    for j in range(nz - 1):
        for i in range(nx - 1):
            f = bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
            for lp in f.loops:
                co = lp.vert.co
                x, z, h = co.x, -co.y, co.z
                s = slope(x, z)
                n = fbm(x * 0.15, z * 0.15)
                if h < 0.6:
                    c = sand.lerp(rock, 0.4)
                elif s > 1.15 + n * 0.5:
                    c = rock.lerp(rock2, n)
                else:
                    c = snow.lerp(snow2, min(1, n * 0.9 + max(0, s - 0.6)))
                lp[col] = (*c, 1.0)
    me = bpy.data.meshes.new("terrain")
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    m = mat("terrain", "#FFFFFF", 0.92)
    me.materials.append(m)
    o = bpy.data.objects.new("terrain", me)
    coll.objects.link(o)
    return o


# ---------------------------------------------------------------- water
def river_line():
    pts = []
    z = -110.0
    while z <= 80:
        x = river_x(z)
        pts.append((round(x, 2), round(min(floor_y(z) - 0.95, height(x, z) + 0.12) if z < 74 else -0.02, 2), round(z, 2)))
        z += 2.0
    return pts


def ribbon(name, pts, width, material, coll, up=None):
    """A flat strip along a polyline; UV v runs along it (for the page's flowing-water shader)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    left, right = [], []
    for i, p in enumerate(pts):
        a = Vector(pts[max(0, i - 1)])
        b = Vector(pts[min(len(pts) - 1, i + 1)])
        d = (b - a)
        side = Vector((d.z, 0, -d.x)).normalized() if up is None else up
        w = width(i / (len(pts) - 1)) if callable(width) else width
        pv = Vector(p)
        left.append(bm.verts.new(B(*(pv + side * w / 2))))
        right.append(bm.verts.new(B(*(pv - side * w / 2))))
    acc = 0.0
    for i in range(len(pts) - 1):
        f = bm.faces.new((left[i], right[i], right[i + 1], left[i + 1]))
        seg = (Vector(pts[i + 1]) - Vector(pts[i])).length
        for lp, (u, v) in zip(f.loops, ((0, acc), (1, acc), (1, acc + seg), (0, acc + seg))):
            lp[uv].uv = (u, v / 8)
        acc += seg
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:  # face up
        if f.normal.z < 0 and up is None:
            f.normal_flip()
    return obj_from_bm(name, bm, material, coll, smooth=True)


def falls_line():
    top = Vector((river_x(-112), PLATEAU_Y + 0.15, -125.2))
    pts = []
    for k in range(17):
        t = k / 16
        z = -125.2 + t * 14.5
        x = river_x(-112) + math.sin(t * 3) * 0.6
        y = max(floor_y(z) - 0.9, PLATEAU_Y + 0.15 - (t ** 1.6) * (PLATEAU_Y - floor_y(-110) + 0.9))
        pts.append((round(x, 2), round(y, 2), round(z, 2)))
    return pts, top


# ---------------------------------------------------------------- landmarks
def lamp_post(coll, x, z, h=2.3, glow="lamp"):
    y = height(x, z)
    wood, brass = mat("woodDark", "#3B2E2A", 0.7), mat("brass", "#B8893E", 0.35, 0.8)
    g = mat(glow, "#FFE2A8", 0.4, emit="#F2B661", strength=1.8)
    prim("cyl", "post", wood, B(x, y + h / 2, z), (0.06, 0.06, h), coll=coll, seg=6)
    prim("cube", "glass", g, B(x, y + h + 0.12, z), (0.22, 0.22, 0.3), coll=coll, smooth=False)
    prim("cyl", "cap", brass, B(x, y + h + 0.33, z), (0.18, 0.18, 0.12), coll=coll, seg=4, top=0.2, smooth=False)


def observatory(coll):
    cx, cz = PEAK[0], PEAK[1] - 4
    y = PLATEAU_Y + 0.2
    stone, dome, wood = mat("stone", "#5A6078", 0.9), mat("dome", "#C9CEDC", 0.35, 0.6), mat("woodDark", "#3B2E2A", 0.7)
    glow = mat("lampBig", "#FFE7B5", 0.3, emit="#F2B661", strength=2.4)
    prim("cyl", "obase", stone, B(cx, y + 0.6, cz), (8.5, 8.5, 1.2), coll=coll, seg=24, smooth=False)
    prim("cyl", "odrum", mat("plaster", "#E6DCCB", 0.85), B(cx, y + 3.4, cz), (6.2, 6.2, 4.6), coll=coll, seg=32)
    d = prim("sphere", "odome", dome, B(cx, y + 5.7, cz), (6.5, 6.5, 5.4), coll=coll, u=40, v=20)
    for v in d.data.vertices:  # keep the top half
        if v.co.z < y + 5.7 - 0.01:
            v.co.z = y + 5.7
    prim("cube", "oslit", mat("slit", "#0B0E1E", 0.4), B(cx, y + 9.0, cz + 2.2), (1.3, 5.0, 4.6), rot=(0.55, 0, 0), coll=coll)
    prim("cyl", "oscope", mat("brass", "#B8893E", 0.35, 0.8), B(cx, y + 9.6, cz + 3.2), (0.45, 0.45, 4.2), rot=(1.0, 0, 0), coll=coll, seg=14, top=0.7)
    for k in range(10):  # ring of windows, lit
        a = k / 10 * math.tau + 0.3
        prim("cube", "owin", glow, B(cx + math.sin(a) * 6.22, y + 3.5, cz + math.cos(a) * 6.22), (0.9, 0.08, 1.4), rot=(0, 0, -a), coll=coll)
    prim("cube", "odoor", glow, B(cx, y + 2.4, cz + 6.25), (1.5, 0.12, 2.6), coll=coll)
    # a path of lamps from the door to the cliff edge where Zetes waits
    for k in range(5):
        z = cz + 9 + k * 3.2
        for s in (-1, 1):
            lamp_post(coll, cx + s * 2.4, z, 1.9)
    # the spring that becomes the falls
    prim("cyl", "spring", mat("water", "#1E4C66", 0.08, emit="#3E8FB0", strength=0.4), B(river_x(-112), PLATEAU_Y + 0.05, -128.5), (2.6, 2.0, 0.2), coll=coll, seg=24)


def rock(coll, x, y, z, s):
    o = prim("ico", "rock", mat("rock", "#343A52", 0.95), B(x, y, z), (s, s * 0.9, s * 0.7), rot=(0, 0, random.random() * 6), coll=coll, sub=1, smooth=False)
    for v in o.data.vertices:
        v.co = v.co + (v.co - B(x, y, z)) * 0.18 * (random.random() - 0.5)


def onsen(coll, x, z):
    y = height(x, z)
    prim("cyl", "pool", mat("water", "#1E4C66", 0.08, emit="#3E8FB0", strength=0.4), B(x, y + 0.08, z), (2.6, 2.0, 0.12), coll=coll, seg=28)
    for i in range(20):
        a = math.tau * i / 20
        rock(coll, x + math.cos(a) * 2.9, y + 0.15, z + math.sin(a) * 2.3, 0.45 + random.random() * 0.2)
    lamp_post(coll, x + 3.6, z - 1.5, 1.8)


def footbridge(coll, z):
    x = river_x(z)
    y = height(x - 6, z)
    plank, wood = mat("plank", "#7A5A42", 0.85), mat("woodDark", "#3B2E2A", 0.7)
    n = 14
    for i in range(n + 1):
        t = i / n
        xx = x - 6 + 12 * t
        yy = y + 0.35 + math.sin(t * math.pi) * 1.1
        prim("cube", "bplank", plank, B(xx, yy, z), (0.8, 2.0, 0.1), rot=(0, -math.cos(t * math.pi) * 0.33, 0), coll=coll)
        if i % 3 == 0:
            for s in (-1, 1):
                prim("cyl", "bpost", wood, B(xx, yy + 0.5, z + s * 0.95), (0.05, 0.05, 1.0), coll=coll, seg=6)


def lantern_string(coll, a, b, n=9):
    rope, g = mat("rope", "#C9B28E", 0.9), mat("festoon", "#FFD9A0", 0.4, emit="#F2A24E", strength=2.0)
    pts = []
    for i in range(n + 1):
        t = i / n
        p = a.lerp(b, t)
        p.y -= math.sin(t * math.pi) * 0.9
        pts.append(p)
    cd = bpy.data.curves.new("str", "CURVE")
    cd.dimensions, cd.bevel_depth = "3D", 0.018
    sp = cd.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (*B(p.x, p.y, p.z), 1)
    co = bpy.data.objects.new("str", cd)
    coll.objects.link(co)
    cd.materials.append(rope)
    bpy.ops.object.select_all(action="DESELECT")
    co.select_set(True)
    bpy.context.view_layer.objects.active = co
    bpy.ops.object.convert(target="MESH")
    for p in pts[1:-1]:
        prim("sphere", "bulb", g, B(p.x, p.y - 0.18, p.z), (0.14, 0.14, 0.18), coll=coll, u=8, v=6)


def clock_tower(coll, x, z):
    y = height(x, z)
    stone, roof = mat("stone", "#5A6078", 0.9), mat("roof", "#262C4A", 0.6)
    face = mat("clockFace", "#FFF1D6", 0.5, emit="#F7D9A0", strength=1.6)
    prim("cube", "ct", stone, B(x, y + 5, z), (2.6, 2.6, 10), coll=coll)
    for a in range(4):
        r = a * math.pi / 2
        prim("cyl", "cface", face, B(x + math.sin(r) * 1.32, y + 8.2, z + math.cos(r) * 1.32), (0.8, 0.8, 0.06), rot=(math.pi / 2, 0, -r), coll=coll, seg=20)
    prim("cyl", "ctroof", roof, B(x, y + 11.2, z), (2.2, 2.2, 2.4), coll=coll, seg=4, top=0.0, smooth=False, rot=(0, 0, math.pi / 4))
    prim("cyl", "ctsnow", mat("snow", "#E8EDF6", 0.85), B(x, y + 11.6, z), (1.4, 1.4, 1.5), coll=coll, seg=4, top=0.0, smooth=False, rot=(0, 0, math.pi / 4))


def quay_and_pier(coll):
    stone, plank, wood = mat("stone", "#5A6078", 0.9), mat("plank", "#7A5A42", 0.85), mat("woodDark", "#3B2E2A", 0.7)
    # a stone quay along the river mouth, both banks, at the coast
    for s in (-1, 1):
        for k in range(14):
            x = river_x(68) + s * (6 + k * 2.6)
            z = 70 + abs(math.sin(k * 0.7)) * 0.5
            prim("cube", "quay", stone, B(x, 0.55, z), (2.6, 3.2, 1.3), coll=coll)
    # a pier out into the bay with lamps at the end
    px = river_x(68) - 16
    for k in range(18):
        z = 72.5 + k * 1.0
        prim("cube", "pplank", plank, B(px, 0.95, z), (2.4, 0.9, 0.12), coll=coll)
        if k % 3 == 0:
            for s in (-1, 1):
                prim("cyl", "pile", wood, B(px + s * 1.1, 0.2, z), (0.12, 0.12, 2.2), coll=coll, seg=6)
    for s in (-1, 1):
        x, z = px + s * 1.0, 89.5
        wood_y = 0.95
        prim("cyl", "ppost", wood, B(x, wood_y + 1.0, z), (0.06, 0.06, 2.0), coll=coll, seg=6)
        prim("cube", "pglass", mat("lamp", "#FFE2A8", 0.4, emit="#F2B661", strength=1.8), B(x, wood_y + 2.15, z), (0.22, 0.22, 0.3), coll=coll)
    # moored boats
    for i, (x, z, a) in enumerate(((px + 3.5, 78, 0.2), (px - 3.6, 83, -0.3), (river_x(70) + 9, 75, 1.2))):
        hull = prim("sphere", "hull", mat("boat", "#6B3E2E", 0.7), B(x, 0.15, z), (0.9, 2.6, 0.5), rot=(0, 0, a), coll=coll, u=16, v=8)
        for v in hull.data.vertices:
            if v.co.z > 0.15:
                v.co.z = 0.15 + (v.co.z - 0.15) * 0.25
        prim("cyl", "mast", wood, B(x, 1.6, z), (0.05, 0.05, 3.0), coll=coll, seg=6)


def lighthouse(coll):
    x, z = HEADLAND
    y = height(x, z) - 0.2
    white, red, roof = mat("plaster", "#E6DCCB", 0.85), mat("band", "#A9483E", 0.7), mat("roof", "#262C4A", 0.6)
    lampm = mat("beacon", "#FFF0C8", 0.3, emit="#FFD27A", strength=1.7)
    prim("cyl", "lbase", mat("stone", "#5A6078", 0.9), B(x, y + 0.5, z), (3.0, 3.0, 1.0), coll=coll, seg=12, smooth=False)
    prim("cyl", "ltower", white, B(x, y + 6.5, z), (1.9, 1.9, 11), coll=coll, seg=20, top=0.7)
    for k in range(3):
        prim("cyl", "lband", red, B(x, y + 3 + k * 3.4, z), (1.85 - k * 0.19, 1.85 - k * 0.19, 1.0), coll=coll, seg=20)
    prim("cyl", "lgal", mat("woodDark", "#3B2E2A", 0.7), B(x, y + 12.2, z), (1.9, 1.9, 0.2), coll=coll, seg=20)
    prim("cyl", "llamp", lampm, B(x, y + 13.1, z), (0.95, 0.95, 1.6), coll=coll, seg=12)
    prim("cyl", "lroof", roof, B(x, y + 14.4, z), (1.25, 1.25, 1.1), coll=coll, seg=12, top=0.05)
    return (x, y + 12.35, z)


def pine(coll, x, y, z, s):
    green, snowm, bark = mat("pine", "#24403D", 0.9), mat("snow", "#E8EDF6", 0.85), mat("wood", "#5B4232", 0.8)
    out = [prim("cyl", "trunk", bark, (x, -z, y + 0.35 * s), (0.12 * s, 0.12 * s, 0.7 * s), coll=coll, seg=6)]
    for rr, hh, z0 in ((1.0, 1.4, 0.5), (0.78, 1.2, 1.25), (0.52, 1.0, 1.95)):
        out.append(prim("cyl", "tier", green, (x, -z, y + (z0 + hh / 2) * s), (rr * s, rr * s, hh * s), coll=coll, seg=7, top=0.0, smooth=False))
        out.append(prim("cyl", "cap", snowm, (x, -z, y + (z0 + hh * 0.72) * s), (rr * 0.5 * s, rr * 0.5 * s, hh * 0.45 * s), coll=coll, seg=7, top=0.0, smooth=False))
    return out


def house(coll, x, z, face, w=2.4, d=2.0, h=1.7, lit=True):
    """A generic house (not a product): plaster walls, dark roof with snow, a few lit windows."""
    y = height(x, z) - 0.2
    plaster, roof, snowm = mat("plaster", "#E6DCCB", 0.85), mat("roof", "#262C4A", 0.6), mat("snow", "#E8EDF6", 0.85)
    win = mat("lamp", "#FFE2A8", 0.4, emit="#F2B661", strength=1.8) if lit else mat("woodDark", "#3B2E2A", 0.7)
    c, sn = math.cos(face), math.sin(face)
    def at(lx, ly, lz):  # local (x right, y up, z front) to world
        return B(x + lx * c + lz * sn, y + ly, z - lx * sn + lz * c)
    rz = face
    prim("cube", "hbody", plaster, at(0, h / 2, 0), (w, d, h), rot=(0, 0, rz), coll=coll)
    for s in (-1, 1):
        prim("cube", "hroof", roof, at(0, h + 0.38, s * d / 4), (w + 0.4, d / 2 + 0.35, 0.12), rot=(-s * 0.62, 0, rz), coll=coll)
        prim("cube", "hsnow", snowm, at(0, h + 0.47, s * d / 4), (w + 0.3, d / 2 + 0.2, 0.07), rot=(-s * 0.62, 0, rz), coll=coll)
    g = bmesh.new()
    for lx in (-w / 2, w / 2):
        v = [g.verts.new(at(lx, h, -d / 2)), g.verts.new(at(lx, h, d / 2)), g.verts.new(at(lx, h + 0.75, 0))]
        g.faces.new(v if lx > 0 else v[::-1])
    obj_from_bm("hgable", g, plaster, coll, smooth=False)
    for lx in (-w * 0.25, w * 0.25):
        prim("cube", "hwin", win, at(lx, h * 0.55, d / 2 + 0.03), (0.38, 0.05, 0.42), rot=(0, 0, rz), coll=coll)


HOUSES = []


def background_houses(coll, P):
    """Houses that aren't products, so the village, the town and the harbour feel lived in."""
    taken = [(p["x"], p["z"]) for zone in P.values() for p in zone] + [ONSEN, TOWN_SQ]
    spots = []
    for k in range(16):  # village: a second row behind the plots on both banks
        z = -100 + k * 4.4
        s_ = 1 if k % 2 else -1
        spots.append((river_x(z) + s_ * (20 + (k % 3) * 2.5), z, math.atan2(-s_, 0)))
    for k in range(9):  # town: a top terrace and houses down by the river
        z = -18 + k * 6.5
        spots.append((river_x(z) + 37 + (k % 2) * 2, z, -math.pi / 2))
        spots.append((river_x(z) + 9.5, z + 3, -math.pi / 2))
    for k, dx in enumerate((-16, 16, -24, 24, -32, 32, -40, 40, -8, 8)):  # harbour: a row behind the quay
        x = river_x(60) + dx
        spots.append((x, 57.5 - abs(dx) * 0.08, 0.0))
    n = 0
    for x, z, face in spots:
        if any(math.hypot(x - tx, z - tz) < 6.2 for tx, tz in taken) or slope(x, z) > 0.75 or height(x, z) < 0.8:
            continue
        house(coll, x, z, face, 2.2 + (n % 3) * 0.4, 1.9 + (n % 2) * 0.4, 1.5 + (n % 4) * 0.25, lit=(n % 4 != 3))
        taken.append((x, z))
        HOUSES.append((x, z))
        n += 1
    return n


def hmap():
    X0, Z0, S, NX, NZ = -150, -200, 4, 76, 89
    return {"x0": X0, "z0": Z0, "step": S, "nx": NX, "nz": NZ,
            "h": [round(max(height(X0 + i * S, Z0 + j * S), -1), 1) for j in range(NZ) for i in range(NX)]}


# ---------------------------------------------------------------- plots
def face_to(x, z, tx, tz):
    return round(math.atan2(tx - x, tz - z), 3)


def plots():
    P = {}
    # Read: floating stones round the summit (the page floats pavilions on them, scaled 0.8)
    read = []
    angs = [62, -62, 88, -88, 114, -114, 140, -140, 36, -36, 166, -166]
    for i, a in enumerate(angs):
        r = math.radians(a)
        x, z = PEAK[0] + math.sin(r) * 29, PEAK[1] + math.cos(r) * 29
        y = PLATEAU_Y + 2.5 + (i % 3) * 2.2
        read.append({"x": round(x, 2), "y": round(y, 2), "z": round(z, 2), "face": face_to(x, z, PEAK[0], PEAK[1] + 6), "stone": True})
    P["read"] = read
    # Home: the village, alternating banks downstream of the falls
    home = []
    for k in range(12):
        z = -98 + k * 4.9
        s = -1 if k % 2 else 1
        x = river_x(z) + s * 12.5
        if math.hypot(x - ONSEN[0], z - ONSEN[1]) < 7.5:
            x += s * 6
        home.append({"x": round(x, 2), "y": round(height(x, z), 2), "z": round(z, 2), "face": face_to(x, z, river_x(z), z + 2)})
    P["home"] = home
    # Work: two terraces of shops on the east hillside, facing the valley
    work = []
    for k in range(6):
        z = -16 + k * 9.5
        for off in (17, 27):
            x = river_x(z) + off
            work.append({"x": round(x, 2), "y": round(height(x, z), 2), "z": round(z, 2), "face": face_to(x, z, river_x(z), z)})
    P["work"] = sorted(work, key=lambda p: (p["x"] - river_x(p["z"]) > 22, p["z"]))
    # Money: boathouses and stalls along the quay, facing the bay
    money = []
    for k, dx in enumerate((-12, 12, -20, 20, -28, 28, -36, 36, -44, 44, -52, 52)):
        x = river_x(66) + dx
        z = 64.0
        while height(x, z + 1) > 1.4 and z < 80:
            z += 1
        money.append({"x": round(x, 2), "y": round(max(1.2, height(x, z)), 2), "z": round(z, 2), "face": face_to(x, z, x * 0.9, z + 10)})
    P["money"] = money
    # Also from the studio: two cottages by the lighthouse
    hx, hz = HEADLAND
    P["also"] = [{"x": hx - 7, "y": round(height(hx - 7, hz - 4), 2), "z": hz - 4, "face": face_to(hx - 7, hz - 4, hx - 7, hz + 10)},
                 {"x": hx + 6, "y": round(height(hx + 6, hz - 6), 2), "z": hz - 6, "face": face_to(hx + 6, hz - 6, hx + 6, hz + 10)}]
    return P


ONSEN = (river_x(-70) - 11.0, -70.0)
TOWN_SQ = (river_x(10) + 22, 10.0)


def scatter_trees(P):
    taken = [(p["x"], p["z"]) for zone in P.values() for p in zone] + [ONSEN, TOWN_SQ, (PEAK[0], PEAK[1])] + HOUSES
    out = []
    tries = 0
    while len(out) < 1400 and tries < 60000:
        tries += 1
        x, z = random.uniform(-140, 140), random.uniform(-190, 135)
        h = height(x, z)
        if h < 1.5 or h > 34 or slope(x, z) > 0.95:
            continue
        if abs(x - river_x(z)) < 6.5 and z < 76:
            continue
        if math.hypot(x - PEAK[0], z - PEAK[1]) < 22:
            continue
        if any(math.hypot(x - tx, z - tz) < 5.2 for tx, tz in taken):
            continue
        if math.hypot(x - TOWN_SQ[0], z - TOWN_SQ[1]) < 20 and random.random() < 0.85:
            continue
        if fbm(x * 0.05 + 3, z * 0.05) < 0.42:  # forests in clumps, open snow between
            continue
        out.append([round(x, 1), round(h - 0.15, 2), round(z, 1), round(0.7 + random.random() * 0.8, 2), round(random.random() * 6.28, 2)])
    return out


def build():
    reset()
    coll = bpy.data.collections.new("world")
    bpy.context.scene.collection.children.link(coll)
    terrain(coll)
    rl = river_line()
    ribbon("river", rl, lambda t: 5.5 + t * 7, mat("river", "#1E4C66", 0.1), coll)
    fl, top = falls_line()
    ribbon("falls", fl, 3.6, mat("falls", "#CFE3F4", 0.2), coll)
    observatory(coll)
    onsen(coll, *ONSEN)
    for z in (-86.0, -57.0):
        footbridge(coll, z)
    clock_tower(coll, *TOWN_SQ)
    # festoons along the terraces of the town
    for k in range(5):
        z = -16 + k * 9.5 + 4.7
        a = Vector((river_x(z) + 14, height(river_x(z) + 14, z) + 3.4, z))
        b = Vector((river_x(z) + 30, height(river_x(z) + 30, z) + 3.4, z))
        lantern_string(coll, a, b)
    a = Vector((TOWN_SQ[0] - 8, height(TOWN_SQ[0] - 8, TOWN_SQ[1]) + 3.6, TOWN_SQ[1] - 6))
    lantern_string(coll, a, Vector((TOWN_SQ[0], height(*TOWN_SQ) + 9, TOWN_SQ[1])), 7)
    # lamps along the river path every 14 m, alternating banks
    for k, z in enumerate(range(-100, 66, 14)):
        x = river_x(z) + (5.5 if k % 2 else -5.5)
        lamp_post(coll, x, z)
    quay_and_pier(coll)
    beacon = lighthouse(coll)
    P = plots()
    nh = background_houses(coll, P)
    trees = scatter_trees(P)
    merged = merge_by_material(coll, "world")
    export(os.path.join(OUT, "world.glb"), merged)
    spots = {
        "zetesCliff": [round(river_x(-112) + 8.5, 2), PLATEAU_Y + 0.25, -127.5],
        "zetesLighthouse": [beacon[0] - 3.4, round(height(beacon[0] - 3.4, beacon[2] - 4.5) + 0.05, 2), beacon[2] - 4.5],
        "zenoOnsen": [round(ONSEN[0], 2), round(height(*ONSEN), 2), ONSEN[1]],
        "observatory": [PEAK[0], PLATEAU_Y, PEAK[1] - 4],
        "townSquare": [round(TOWN_SQ[0], 2), round(height(*TOWN_SQ), 2), TOWN_SQ[1]],
        "lighthouse": [beacon[0], round(beacon[1], 2), beacon[2]],
        "fallsTop": [round(top.x, 2), round(top.y, 2), round(top.z, 2)],
        "fallsFoot": list(fl[-1]),
    }
    derived = {"plots": P, "trees": trees, "river": rl, "falls": fl, "spots": spots, "hmap": hmap(),
               "zones": {
                   "read": {"name": "Sky Observatory", "group": "Read, reflect & create", "tint": "#8CB2FF", "style": "dome", "at": spots["observatory"]},
                   "home": {"name": "Lantern Valley", "group": "Home & family", "tint": "#7FD3C3", "style": "cottage", "at": [round(river_x(-75), 2), round(height(river_x(-75), -75), 2), -75]},
                   "work": {"name": "Night Market Town", "group": "Work & chats", "tint": "#A5B0FF", "style": "shop", "at": spots["townSquare"]},
                   "money": {"name": "Moonlit Harbour", "group": "Money & plans", "tint": "#F0A684", "style": "boathouse", "at": [round(river_x(66), 2), 1.2, 68]},
               }}
    json.dump(derived, open(os.path.join(OUT, "derived.json"), "w"), separators=(",", ":"))
    print("plots", {k: len(v) for k, v in P.items()}, "trees", len(trees), "houses", nh)


if __name__ == "__main__":
    build()
