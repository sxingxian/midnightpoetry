"""Tiny Planet: design 4 of the Midnight Poetry Studio 3D world. Built in Blender from code (the Zorix method).

A small snowy planet (radius 16 m) you circle through the night. Each group has its own side:
  read   the observatory hill  (lat 55, lon 10)    observatory dome and telescope
  home   the hot spring        (lat 15, lon -60)   a steaming pool; Zeno soaks in it
  work   the market square     (lat 5, lon -150)   a clock tower and festoon lights
  money  the harbour           (lat 12, lon 140)   a pier into a small sea, two boats
  also   the lighthouse        (lat -8, lon 75)    on a rock at the edge of the sea
Apps are the Lantern Valley buildings (8 styles), placed on a plaza per side, facing the camera's side.

Writes out/planet.glb (terrain with vertex colours, sea, landmarks: one mesh per material) and out/derived.json
(R, the sides with their frames, slots as position + quaternion, tree spots, named spots).
Run: /tmp/bpyenv/bin/python planet/blender/planet.py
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
from mathutils import Matrix, Vector, noise  # noqa: E402

from bkit import export, join, mat, obj_from_bm, prim, reset, rgb  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "out", "planet")
os.makedirs(OUT, exist_ok=True)
random.seed(11)
R = 16.0


def T(v):  # three.js -> Blender
    return Vector((v[0], -v[2], v[1]))


def dir_ll(lat, lon):
    la, lo = math.radians(lat), math.radians(lon)
    return Vector((math.cos(la) * math.sin(lo), math.sin(la), math.cos(la) * math.cos(lo)))


SIDES = {
    "read": dir_ll(55, 10), "home": dir_ll(15, -60), "work": dir_ll(5, -150), "money": dir_ll(12, 140), "also": dir_ll(-20, 104),
}
SEA = dir_ll(-26, 140)  # just behind the harbour, with the lighthouse on its western shore


def frame_at(c, toward=None):
    """A tangent frame at unit direction c: (right, up, fwd), fwd towards the camera side (towards +y, or 'toward')."""
    up = c.normalized()
    ref = toward if toward is not None else Vector((0, 1, 0))
    fwd = (ref - up * ref.dot(up))
    if fwd.length < 1e-3:
        fwd = Vector((0, 0, 1)) - up * up.z
    fwd.normalize()
    # on the upper half the camera looks down from above the 'north' side; elsewhere from the equator side
    right = up.cross(fwd).normalized()
    return right, up, fwd


def camside(c):
    """Which way the camera sits from a side's centre: north of it (looking down), or south of the high observatory."""
    return frame_at(c.normalized(), Vector((0, -1, 0)) if c.y > 0.5 else Vector((0, 1, 0)))


def quat3(right, up, fwd):
    """three.js quaternion [x, y, z, w] for local axes x=right, y=up, z=fwd."""
    m = Matrix((right, up, fwd)).transposed()
    q = m.to_quaternion()
    return [round(q.x, 5), round(q.y, 5), round(q.z, 5), round(q.w, 5)]


def surface_point(c, a, b, frame):
    right, up, fwd = frame
    return (c * R + right * a + fwd * b).normalized() * R


def arc(u, v):
    return math.acos(max(-1.0, min(1.0, u.normalized().dot(v.normalized())))) * R


def height(d):
    """Terrain height above R for unit direction d."""
    n = noise.fractal(d * 3.2, 0.6, 2.0, 4, noise_basis="PERLIN_ORIGINAL")
    ridge = 1 - abs(noise.noise(d * 5.5 + Vector((3, 1, 2))))
    h = 0.32 * n + 0.42 * ridge ** 3
    flat = 1.0
    for k, c in SIDES.items():
        a = arc(d, c)
        rad = 4.5 if k == "also" else 7.2
        flat = min(flat, max(0.0, min(1.0, (a - rad) / 3.0)))
    h *= flat
    s = arc(d, SEA)
    if s < 7.0:  # the sea basin, shelving to the shore
        k = max(0.0, min(1.0, (7.0 - s) / 2.2))
        h = h * (1 - k) - 1.3 * k
    if arc(d, SIDES["read"]) < 3.0:  # the observatory sits on a low hill
        h += 0.9 * (1 - arc(d, SIDES["read"]) / 3.0) ** 2
    if arc(d, SIDES["also"]) < 4.6:  # the lighthouse rock stands out of the sea
        h = max(h, 0.35 + 0.5 * (1 - arc(d, SIDES["also"]) / 4.6))
    return h


M = {}


def mats():
    M.update(
        terrain=mat("terrainVC", "#FFFFFF", 0.9), sea=mat("sea", "#1B2D52", 0.25, 0.1),
        plaster=mat("plaster", "#E3D7C3", 0.9), dome=mat("dome", "#B9C4D8", 0.45, 0.5), wood=mat("woodDark", "#3B2E2A", 0.7),
        oak=mat("oak", "#6B4A36", 0.65), stone=mat("stone", "#6A6E80", 0.92), roof=mat("roof", "#262C4A", 0.6),
        brass=mat("brass", "#B8893E", 0.35, 0.8), water=mat("spring", "#7FB8C8", 0.15, emit="#5FA8C0", strength=0.5),
        bulb=mat("lampBulb", "#FFE7B5", 0.4, emit="#F2B661", strength=2.4), red=mat("stripe", "#B5473F", 0.7),
        beacon=mat("beacon", "#FFF3D0", 0.3, emit="#FFE6A8", strength=1.6), snow=mat("snow", "#E8EDF6", 0.85), clockface=mat("clockface", "#F4EBD8", 0.5, emit="#F2D9A0", strength=0.8),
        hull=mat("hull", "#2F3E5C", 0.6), sail=mat("paper", "#EFE6D4", 0.9),
    )


def terrain(coll):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1.0)
    col = bm.loops.layers.color.new("Col")
    snow, rock, shingle, path = (Vector(rgb(h)[:3]) for h in ("#EEF2FA", "#55596E", "#8E8A86", "#D2D6E2"))
    for v in bm.verts:
        d3 = Vector((v.co.x, v.co.z, -v.co.y)).normalized()  # Blender -> three
        h = height(d3)
        v.co = v.co.normalized() * (R + h)
    hs = {v.index: (v.co.length - R) for v in bm.verts}
    bm.normal_update()
    for f in bm.faces:
        for lp in f.loops:
            v = lp.vert
            h = hs[v.index]
            steep = 1 - abs(v.normal.normalized().dot(v.co.normalized()))
            d3 = Vector((v.co.x, v.co.z, -v.co.y)).normalized()
            c = snow
            if steep > 0.16:
                c = rock
            if h < -0.15:
                c = shingle
            for k, sc in SIDES.items():
                if k != "also" and arc(d3, sc) < 6.3:
                    c = path.lerp(snow, max(0.0, min(1.0, (arc(d3, sc) - 4.8) / 1.5)))
            lp[col] = (c.x, c.y, c.z, 1.0)
    obj_from_bm("terrain", bm, M["terrain"], coll, smooth=True)
    sea = bmesh.new()
    bmesh.ops.create_icosphere(sea, subdivisions=4, radius=R - 0.3)
    obj_from_bm("sea", sea, M["sea"], coll, smooth=True)


def srgb_lin(v):
    return v ** 2.2


def placed(objs, c, frame, a=0.0, b=0.0, lift=0.0):
    """Move objects built around the origin (Blender: Z up, -Y towards the camera) onto the planet at side c."""
    right, up, fwd = frame
    p = surface_point(c, a, b, frame)
    up = p.normalized()
    fwd = (fwd - up * fwd.dot(up)).normalized()
    right = up.cross(fwd).normalized()
    Mx = Matrix.Identity(4)
    Mx.col[0][:3] = T(right)
    Mx.col[1][:3] = T(-fwd)
    Mx.col[2][:3] = T(up)
    Mx.col[3][:3] = T(p + up * lift)
    for o in objs:
        for v in o.data.vertices:
            v.co = Mx @ v.co
    return objs


def observatory(coll, c, fr):
    o = [prim("cyl", "obs", M["plaster"], (0, 0, 0.8), (1.25, 1.25, 1.6), seg=24, coll=coll),
         prim("sphere", "obsdome", M["dome"], (0, 0, 1.6), (1.32, 1.32, 1.32), u=28, v=14, coll=coll),
         prim("cube", "slit", M["wood"], (0, -0.9, 2.3), (0.32, 0.9, 1.0), rot=(0.6, 0, 0), coll=coll),
         prim("cyl", "scope", M["brass"], (0, -0.95, 2.5), (0.13, 0.13, 1.4), rot=(0.75, 0, 0), seg=12, coll=coll),
         prim("cube", "door", M["wood"], (0, -1.24, 0.55), (0.5, 0.05, 1.1), coll=coll),
         prim("sphere", "obslamp", M["bulb"], (0.55, -1.27, 1.25), (0.09, 0.09, 0.09), u=8, v=6, coll=coll)]
    for k in range(12):  # a ring of stones round the hill
        a = k / 12 * math.tau
        o.append(prim("sphere", "stone", M["stone"], (math.cos(a) * 2.2, math.sin(a) * 2.2, 0.1), (0.25, 0.22, 0.2), u=8, v=6, coll=coll))
    placed(o, c, fr, 0, -5.8, lift=0.85)


def onsen(coll, c, fr):
    o = [prim("cyl", "pool", M["water"], (0, 0, -0.06), (1.55, 1.55, 0.12), seg=32, coll=coll)]
    for k in range(18):
        a = k / 18 * math.tau
        o.append(prim("sphere", "rock", M["stone"], (math.cos(a) * 1.75, math.sin(a) * 1.75, 0.08), (0.32, 0.28, 0.22), rot=(0, 0, a), u=10, v=6, coll=coll))
    o += [prim("cyl", "lpost", M["wood"], (1.9, -1.2, 0.6), (0.06, 0.06, 1.2), seg=8, coll=coll),
          prim("cube", "llamp", M["bulb"], (1.9, -1.2, 1.3), (0.22, 0.22, 0.28), coll=coll),
          prim("cube", "lcap", M["roof"], (1.9, -1.2, 1.5), (0.34, 0.34, 0.08), coll=coll)]
    placed(o, c, fr, 0, -5.6)


def market(coll, c, fr):
    o = [prim("cube", "tower", M["plaster"], (0, 0, 2.0), (0.95, 0.95, 4.0), coll=coll),
         prim("cyl", "spire", M["roof"], (0, 0, 4.6), (0.85, 0.85, 1.2), seg=4, top=0.0, rot=(0, 0, math.pi / 4), smooth=False, coll=coll),
         prim("cyl", "face", M["clockface"], (0, -0.49, 3.3), (0.32, 0.32, 0.04), rot=(math.pi / 2, 0, 0), seg=24, coll=coll),
         prim("cube", "tdoor", M["wood"], (0, -0.48, 0.55), (0.42, 0.05, 1.1), coll=coll)]
    posts = [(-5.2, 1.6), (5.2, 1.6), (-5.2, 4.2), (5.2, 4.2)]
    for x, y in posts:
        o.append(prim("cyl", "fpost", M["wood"], (x, y, 1.3), (0.06, 0.06, 2.6), seg=8, coll=coll))
    for (x0, y0), (x1, y1) in (((-5.2, 1.6), (0, 0.0)), ((0, 0.0), (5.2, 1.6)), ((-5.2, 4.2), (0, 0.0)), ((0, 0.0), (5.2, 4.2))):
        z0, z1 = 2.55, 3.6
        for k in range(1, 12):
            t = k / 12
            x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            z = z0 + (z1 - z0) * t - math.sin(t * math.pi) * 0.5
            o.append(prim("sphere", "bulb", M["bulb"], (x, y, z), (0.07, 0.07, 0.07), u=6, v=4, coll=coll))
    placed(o, c, fr, 0, -5.9)


def harbour(coll, c, fr):
    # the pier runs from the back of the plaza into the sea, towards SEA
    right, up, fwd = fr
    to_sea = (SEA - up * SEA.dot(up)).normalized()
    fr2 = (up.cross(-to_sea).normalized(), up, -to_sea)
    o = [prim("cube", "pier", M["oak"], (0, 3.6, 0.05), (1.3, 6.5, 0.12), coll=coll)]
    for y in range(1, 7):
        for x in (-0.6, 0.6):
            o.append(prim("cyl", "pile", M["wood"], (x, y * 1.1, -0.5), (0.08, 0.08, 1.2), seg=6, coll=coll))
    o.append(prim("cyl", "plamp", M["wood"], (0.55, 6.6, 0.6), (0.05, 0.05, 1.1), seg=6, coll=coll))
    o.append(prim("sphere", "plampb", M["bulb"], (0.55, 6.6, 1.2), (0.12, 0.12, 0.12), u=8, v=6, coll=coll))
    placed(o, c, fr2, 0, -6.0, lift=-0.05)
    for k, (a, b) in enumerate(((2.4, -9.6), (-2.6, -11.2))):
        boat = [prim("sphere", "hull", M["hull"], (0, 0, 0.0), (0.55, 1.5, 0.35), u=16, v=8, coll=coll),
                prim("cube", "deck", M["oak"], (0, 0, 0.18), (0.8, 2.2, 0.06), coll=coll),
                prim("cyl", "mast", M["wood"], (0, 0.2, 1.0), (0.04, 0.04, 1.8), seg=6, coll=coll),
                prim("cyl", "sail", M["sail"], (0.0, -0.25, 1.1), (0.02, 0.6, 1.2), seg=3, top=0.0, rot=(0, 0, math.pi / 2), smooth=False, coll=coll)]
        for ob in boat:  # drop the bottom of the hull below the water
            for v in ob.data.vertices:
                if ob.name.startswith("hull") and v.co.z > 0.0:
                    v.co.z = 0.0
        placed(boat, c, fr2, a, b, lift=-0.55 + 0.25)


def lighthouse(coll, c, fr):
    o = []
    for k in range(6):
        z0 = k * 0.75
        r0, r1 = 0.75 - k * 0.04, 0.75 - (k + 1) * 0.04
        o.append(prim("cyl", "lh", M["plaster"] if k % 2 == 0 else M["red"], (0, 0, z0 + 0.375), (r0, r0, 0.75), top=r1 / r0, seg=24, coll=coll))
    o += [prim("cyl", "gallery", M["woodDark"] if "woodDark" in M else M["wood"], (0, 0, 4.55), (0.75, 0.75, 0.1), seg=24, coll=coll),
          prim("cyl", "lamp", M["beacon"], (0, 0, 4.95), (0.38, 0.38, 0.7), seg=16, coll=coll),
          prim("cyl", "cap", M["roof"], (0, 0, 5.55), (0.5, 0.5, 0.5), top=0.1, seg=16, coll=coll),
          prim("cube", "lhdoor", M["wood"], (0, -0.74, 0.5), (0.4, 0.05, 0.9), coll=coll)]
    placed(o, c, fr, 0, -2.3, lift=0.55)


def slots(sides_frames):
    S = {}
    cols, rows = (-1.35, 1.35, -4.05, 4.05), (0.9, -1.9, 3.6)
    order = [(c, r) for r in rows for c in cols]
    for k in ("read", "home", "work", "money"):
        c, fr = SIDES[k], sides_frames[k]
        out = []
        for a, b in order:
            p = surface_point(c, a, b, fr)
            up = p.normalized()
            fwd = (fr[2] - up * fr[2].dot(up)).normalized()
            right = up.cross(fwd).normalized()
            out.append({"x": round(p.x, 3), "y": round(p.y, 3), "z": round(p.z, 3), "q": quat3(right, up, fwd), "s": 0.5})
        S[k] = out
    c, fr = SIDES["also"], sides_frames["also"]
    S["also"] = []
    for a, b in ((-1.7, 0.6), (1.7, 0.6), (-1.2, 2.6), (1.2, 2.6)):
        p0 = surface_point(c, a, b, fr)
        p = p0.normalized() * (R + height(p0.normalized()))
        up = p.normalized()
        fwd = (fr[2] - up * fr[2].dot(up)).normalized()
        S["also"].append({"x": round(p.x, 3), "y": round(p.y, 3), "z": round(p.z, 3), "q": quat3(up.cross(fwd).normalized(), up, fwd), "s": 0.42})
    return S


def trees():
    out = []
    tries = 0
    while len(out) < 300 and tries < 20000:
        tries += 1
        d = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized()
        if any(arc(d, c) < (6.0 if k == "also" else 9.6) for k, c in SIDES.items()) or arc(d, SEA) < 8.0:
            continue
        h = height(d)
        p = d * (R + h - 0.05)
        right, up, fwd = frame_at(d, Vector((random.random() - 0.5, 1, random.random() - 0.5)))
        out.append([round(p.x, 2), round(p.y, 2), round(p.z, 2)] + quat3(right, up, fwd) + [round(0.45 + random.random() * 0.4, 2)])
    return out


def build():
    reset()
    mats()
    coll = bpy.data.collections.new("planet")
    bpy.context.scene.collection.children.link(coll)
    frames = {k: camside(c) for k, c in SIDES.items()}
    terrain(coll)
    observatory(coll, SIDES["read"], frames["read"])
    onsen(coll, SIDES["home"], frames["home"])
    market(coll, SIDES["work"], frames["work"])
    harbour(coll, SIDES["money"], frames["money"])
    lighthouse(coll, SIDES["also"], frames["also"])
    groups = {}
    for o in [o for o in coll.objects if o.type == "MESH"]:
        groups.setdefault(o.data.materials[0].name, []).append(o)
    merged = [join(v, "planet_" + k) for k, v in groups.items()]
    export(os.path.join(OUT, "planet.glb"), merged)

    def spot_on(k, a, b, lift=0.0):
        c, fr = SIDES[k], frames[k]
        p = surface_point(c, a, b, fr)
        p = p.normalized() * (R + max(0.0, height(p.normalized())) + lift)
        up = p.normalized()
        fwd = (fr[2] - up * fr[2].dot(up)).normalized()
        return {"p": [round(p.x, 3), round(p.y, 3), round(p.z, 3)], "q": quat3(up.cross(fwd).normalized(), up, fwd)}

    derived = {
        "R": R,
        "sides": {k: {"c": [round(x, 4) for x in c], "fwd": [round(x, 4) for x in frames[k][2]], "right": [round(x, 4) for x in frames[k][0]]} for k, c in SIDES.items()},
        "slots": slots(frames),
        "trees": trees(),
        "spots": {
            "zeno": spot_on("home", 0, -5.6, -0.34), "zetesPerch": spot_on("also", 0.0, -0.4, 0.05),
            "beacon": spot_on("also", 0, -2.3, 5.5)["p"], "onsenLamp": spot_on("home", 1.9, -4.4, 1.3)["p"],
            "clock": spot_on("work", 0, -5.9, 3.3)["p"], "sea": [round(x * R, 3) for x in SEA],
        },
    }
    json.dump(derived, open(os.path.join(OUT, "derived.json"), "w"), separators=(",", ":"))
    print("slots", {k: len(v) for k, v in derived["slots"].items()}, "trees", len(derived["trees"]))


if __name__ == "__main__":
    build()
