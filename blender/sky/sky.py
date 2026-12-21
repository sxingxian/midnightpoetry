"""Night Sky Map: design 7 of the Midnight Poetry Studio 3D world. Built in Blender from code (the Zorix method).

You stand on a snowy hilltop. Each group is a constellation in the sky, and every app is a star you can tap: an orb,
a sky lantern, a kite or a comet, glowing in the app's colour with its logo. Zeno sits on the bench by the telescope;
Zetes flies the constellation lines.

Writes:
  out/hill.glb     the hilltop, the valley and the far mountains (vertex colours), bench, telescope, lantern, rocks
  out/stars.glb    the star objects: sky_<style> with *_accent (glow) and *_sign (logo, UVs 0..1); sky_empty
  out/derived.json the viewpoint, each constellation (direction, centre, edges), slots (position + quaternion facing
                   the hill), trees and spots
Run: /tmp/bpyenv/bin/python sky/blender/sky.py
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
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

from bkit import export, join, mat, obj_from_bm, prim, reset, rgb  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "out", "sky")
os.makedirs(OUT, exist_ok=True)
random.seed(9)
rng = np.random.default_rng(9)
EYE = Vector((0.0, 8.6, 4.0))   # where you stand (three.js coords)
RS = 46.0                      # distance from the eye to the constellations
M = {}


def T(x, y, z):
    return (x, -z, y)


def sky_dir(az, el):
    """az: degrees from straight ahead (-z), positive to the right; el: degrees above the horizon."""
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e), math.sin(e), -math.cos(a) * math.cos(e)))


GROUPS = {"read": (-46, 34), "home": (-14, 22), "work": (18, 36), "money": (50, 22), "also": (78, 12)}
PATTERNS = {
    "read": ([(-14, -2), (-9, 0), (-4, 1), (0, -1), (1, -7), (7, -8), (8, -2), (12, 4), (-11, 6), (-3, 8), (5, 9), (14, -5)],
             [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 6), (6, 3), (6, 7), (0, 8), (2, 9), (9, 10), (5, 11)]),
    "home": ([(0, 9), (-5, 4), (0, -1), (5, 4), (0, -6), (-8, -4), (8, -4), (-10, 6), (10, 6), (-3, -10), (3, -10), (0, 13)],
             [(0, 1), (1, 2), (2, 3), (3, 0), (2, 4), (1, 5), (3, 6), (5, 7), (6, 8), (4, 9), (4, 10), (0, 11)]),
    "work": ([(-14, 2), (-7, -3), (0, 2), (7, -3), (14, 2), (-10, 8), (10, 8), (0, -8), (-4, 10), (4, 10), (-16, -6), (16, -6)],
             [(0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (4, 6), (2, 7), (5, 8), (6, 9), (0, 10), (4, 11), (8, 9)]),
    "money": ([(-12, -4), (-6, -6), (0, -6), (6, -6), (12, -4), (0, 0), (0, 6), (4, 2), (-8, 4), (9, 7), (-14, 6), (14, -10)],
              [(0, 1), (1, 2), (2, 3), (3, 4), (2, 5), (5, 6), (6, 7), (5, 7), (0, 8), (6, 9), (8, 10), (4, 11)]),
    "also": ([(-3, 0), (3, 0), (-6, -5), (6, -5)], [(0, 1), (0, 2), (1, 3)]),
}


def quat_facing(p, target):
    fwd = (target - p).normalized()
    up = Vector((0, 1, 0))
    up = (up - fwd * up.dot(fwd)).normalized()
    right = up.cross(fwd).normalized()
    q = Matrix((right, up, fwd)).transposed().to_quaternion()
    return [round(q.x, 5), round(q.y, 5), round(q.z, 5), round(q.w, 5)]


def constellations():
    out, slots = {}, {}
    for k, (az, el) in GROUPS.items():
        pts, edges = PATTERNS[k]
        sl = []
        for dx, dy in pts:
            e = el + dy * 0.9
            a = az + dx * 0.9 / max(0.35, math.cos(math.radians(e)))
            p = EYE + sky_dir(a, e) * RS
            sl.append({"x": round(p.x, 3), "y": round(p.y, 3), "z": round(p.z, 3), "q": quat_facing(p, EYE), "s": 3.2 if k != "also" else 4.0})
        c = EYE + sky_dir(az, el) * RS
        slots[k] = sl
        out[k] = {"dir": [round(v, 4) for v in sky_dir(az, el)], "c": [round(c.x, 2), round(c.y, 2), round(c.z, 2)], "edges": edges}
    return out, slots


# ---------------------------------------------------------------- the land
def height(x, z):
    r = np.hypot(x, z * 1.1)
    hill = 7.6 * np.exp(-(r / 17.0) ** 2)            # the hilltop you stand on
    valley = -6.0 * np.clip(1 - np.abs(r - 60) / 45, 0, 1)
    far = np.clip(r - 120, 0, None) ** 1.1 * 0.08     # low mountains far away (they stay under the moon and the stars)
    ridges = 2.0 * np.sin(np.arctan2(z, x) * 7 + 1) * np.clip((r - 120) / 40, 0, 1)
    wob = 0.6 * np.sin(x * 0.08) * np.cos(z * 0.07)
    return hill + valley + far + ridges + wob


def land(coll):
    # a polar grid: fine near the hilltop, coarse far away
    rings = np.concatenate([np.linspace(0, 30, 31), np.linspace(32, 120, 30), np.linspace(126, 330, 26)])
    seg = 96
    bm = bmesh.new()
    col = bm.loops.layers.color.new("Col")
    grid = []
    for r in rings:
        row = []
        for s in range(seg):
            a = s / seg * math.tau
            x, z = math.cos(a) * r, math.sin(a) * r
            row.append(bm.verts.new(T(x, float(height(np.array(x), np.array(z))), z)))
        grid.append(row)
        if r == 0:
            grid[-1] = [row[0]] * seg
            for v in row[1:]:
                bm.verts.remove(v)
    for i in range(len(grid) - 1):
        for s in range(seg):
            a, b, c, d = grid[i][s], grid[i][(s + 1) % seg], grid[i + 1][(s + 1) % seg], grid[i + 1][s]
            if a == b:
                bm.faces.new((a, c, d))
            else:
                bm.faces.new((a, b, c, d))
    bm.normal_update()
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    bm.normal_update()
    snow, snow2, rock, far = (Vector(rgb(h)[:3]) for h in ("#EEF2FA", "#D3DAE8", "#55596E", "#AEB8D0"))
    for f in bm.faces:
        for lp in f.loops:
            v = lp.vert
            r = math.hypot(v.co.x, v.co.y)
            c = snow.lerp(snow2, 0.5 + 0.5 * math.sin(v.co.x * 0.09) * math.cos(v.co.y * 0.07))
            if 1 - v.normal.z > 0.3:
                c = rock
            if r > 140:
                c = c.lerp(far, min(1.0, (r - 140) / 80))
            lp[col] = (c.x, c.y, c.z, 1.0)
    obj_from_bm("land", bm, M["terrain"], coll, smooth=True)


def props(coll):
    top = float(height(np.array(0.0), np.array(0.0)))
    # the bench, facing out over the valley (towards -z)
    bx, bz = 0.9, 1.6
    by = float(height(np.array(bx), np.array(bz)))
    for dx in (-0.7, 0.7):
        prim("cube", "bleg", M["woodDark"], T(bx + dx, by + 0.22, bz), (0.08, 0.44, 0.4), coll=coll)
    prim("cube", "bseat", M["oak"], T(bx, by + 0.46, bz), (1.7, 0.06, 0.46), coll=coll)
    prim("cube", "bback", M["oak"], T(bx, by + 0.78, bz + 0.21), (1.7, 0.42, 0.05), coll=coll)
    # the telescope on its tripod, pointing up at the sky
    tx, tz = -1.4, 0.6
    ty = float(height(np.array(tx), np.array(tz)))
    for a in (0.3, 2.4, 4.5):
        prim("cyl", "tleg", M["woodDark"], T(tx + math.cos(a) * 0.3, ty + 0.55, tz + math.sin(a) * 0.3), (0.025, 0.025, 1.15), rot=(math.sin(a) * 0.26, -math.cos(a) * 0.26, 0), seg=6, coll=coll)
    prim("cyl", "tube", M["brass"], T(tx, ty + 1.35, tz - 0.25), (0.09, 0.09, 1.2), rot=(math.radians(55), 0, 0), seg=16, top=0.75, coll=coll)
    # a lantern on a post, and a ring of stones
    lx, lz = 3.4, 5.4  # behind you, so it lights the bench without glaring into the sky views
    ly = float(height(np.array(lx), np.array(lz)))
    prim("cyl", "lpost", M["woodDark"], T(lx, ly + 0.8, lz), (0.05, 0.05, 1.6), seg=8, coll=coll)
    prim("cube", "lamp", M["bulb"], T(lx, ly + 1.72, lz), (0.2, 0.26, 0.2), coll=coll)
    prim("cube", "lcap", M["roof"], T(lx, ly + 1.9, lz), (0.3, 0.06, 0.3), coll=coll)
    for k in range(14):
        a = k / 14 * math.tau
        x, z = math.cos(a) * 5.2, math.sin(a) * 5.2 + 1.0
        prim("sphere", "stone", M["stone"], T(x, float(height(np.array(x), np.array(z))) + 0.1, z), (0.35, 0.3, 0.25), rot=(0, 0, a), u=10, v=6, coll=coll)
    return {"bench": [bx - 0.35, by + 0.49, bz - 0.02], "perch": [-2.8, float(height(np.array(-2.8), np.array(1.8))), 1.8], "lamp": [lx, ly + 1.72, lz], "top": top, "tele": [tx, ty + 1.8, tz - 0.6]}


# ---------------------------------------------------------------- star objects (each faces the hill along +z)
def sign_quad(cx, cy, w, h, z):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    v = [bm.verts.new(T(cx + dx * w / 2, cy + dy * h / 2, z)) for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = bm.faces.new(v)
    for lp, co in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        lp[uv].uv = co
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.y > 0:
            f.normal_flip()
    return obj_from_bm("sign", bm, M["sign"], smooth=False)


def star_group(name, shell, accent, sign):
    r = bpy.data.objects.new("sky_" + name, None)
    bpy.context.scene.collection.objects.link(r)
    for k, objs in (("shell", shell), ("accent", accent)):
        if objs:
            j = join(objs, f"{name}_{k}")
            j.parent = r
    if sign:
        sign.name = f"{name}_sign"
        sign.parent = r
    return r


def star_kit():
    roots = []
    # orb: a glowing ball in a thin brass ring, the logo on a card beneath
    roots.append(star_group("orb", [prim("torus", "ring", M["brass"], T(0, 0.3, 0), (1, 1, 1), rot=(math.pi / 2 - 0.35, 0, 0.3), R=0.3, r=0.012, s1=40, s2=5),
                                    prim("cube", "card", M["woodDark"], T(0, -0.12, 0.0), (0.3, 0.3, 0.02))],
                            [prim("sphere", "orb", M["accent"], T(0, 0.3, 0), (0.17, 0.17, 0.17), u=24, v=14)], sign_quad(0, -0.12, 0.26, 0.26, 0.012)))
    # sky lantern: a paper lantern glowing from inside, the logo on its front
    lant = prim("cyl", "lantern", M["accent"], T(0, 0.2, 0), (0.2, 0.2, 0.42), seg=20, top=1.25)
    roots.append(star_group("lantern", [prim("cyl", "rim", M["brass"], T(0, -0.02, 0), (0.205, 0.205, 0.02), seg=20), prim("cyl", "flame", M["bulb"], T(0, 0.02, 0), (0.05, 0.05, 0.05), seg=8)],
                            [lant], sign_quad(0, 0.2, 0.22, 0.22, 0.215)))
    # kite: a diamond with a tail of bows
    kite = []
    bm = bmesh.new()
    vs = [bm.verts.new(T(x, y, 0)) for x, y in ((0, 0.55), (0.3, 0.2), (0, -0.3), (-0.3, 0.2))]
    bm.faces.new(vs)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    kite.append(obj_from_bm("kite", bm, M["accent"], smooth=False))
    tail = [prim("cube", "bow", M["paper"], T(math.sin(k) * 0.05, -0.38 - k * 0.12, -0.01), (0.07, 0.03, 0.01), rot=(0, 0, 0.4 * (-1) ** k)) for k in range(5)]
    roots.append(star_group("kite", tail + [prim("cube", "spar", M["woodDark"], T(0, 0.12, -0.01), (0.012, 0.85, 0.012))], kite, sign_quad(0, 0.15, 0.24, 0.24, 0.006)))
    # comet: a bright head with a tapering tail
    head = prim("sphere", "head", M["accent"], T(0, 0.25, 0), (0.15, 0.15, 0.15), u=20, v=12)
    tailc = prim("cyl", "tail", M["accent"], T(0.32, 0.42, -0.05), (0.13, 0.13, 0.7), rot=(0, math.radians(90 + 28), 0), seg=16, top=0.05)
    roots.append(star_group("comet", [prim("cube", "card", M["woodDark"], T(0, -0.12, 0.0), (0.3, 0.3, 0.02))], [head, tailc], sign_quad(0, -0.12, 0.26, 0.26, 0.012)))
    # an empty place: a small faint star
    roots.append(star_group("empty", [prim("sphere", "dot", M["faint"], T(0, 0.3, 0), (0.06, 0.06, 0.06), u=10, v=6)], None, None))
    return roots


def build():
    reset()
    M.update(terrain=mat("terrainVC", "#FFFFFF", 0.9), woodDark=mat("woodDark", "#3B2E2A", 0.7), oak=mat("oak", "#6B4A36", 0.65),
             brass=mat("brass", "#B8893E", 0.35, 0.8), stone=mat("stone", "#6A6E80", 0.92), roof=mat("roof", "#262C4A", 0.6),
             bulb=mat("lampBulb", "#FFE7B5", 0.4, emit="#F2B661", strength=2.2), accent=mat("accent", "#FFFFFF", 0.4, emit="#F2B661", strength=1.6),
             sign=mat("sign", "#FFFFFF", 0.6), paper=mat("paper", "#EFE6D4", 0.9), faint=mat("faintStar", "#DDE6FF", 0.5, emit="#C9D6FF", strength=1.2))
    coll = bpy.data.collections.new("hill")
    bpy.context.scene.collection.children.link(coll)
    land(coll)
    spots = props(coll)
    groups = {}
    for o in [o for o in coll.objects if o.type == "MESH"]:
        groups.setdefault(o.data.materials[0].name, []).append(o)
    export(os.path.join(OUT, "hill.glb"), [join(v, "hill_" + k) for k, v in groups.items()])
    reset()
    M.update(terrain=mat("terrainVC", "#FFFFFF", 0.9), woodDark=mat("woodDark", "#3B2E2A", 0.7), brass=mat("brass", "#B8893E", 0.35, 0.8),
             bulb=mat("lampBulb", "#FFE7B5", 0.4, emit="#F2B661", strength=2.2), accent=mat("accent", "#FFFFFF", 0.4, emit="#F2B661", strength=1.6),
             sign=mat("sign", "#FFFFFF", 0.6), paper=mat("paper", "#EFE6D4", 0.9), faint=mat("faintStar", "#DDE6FF", 0.5, emit="#C9D6FF", strength=1.2))
    export(os.path.join(OUT, "stars.glb"), star_kit())
    cons, slots = constellations()
    trees = []
    while len(trees) < 260:
        x, z = rng.uniform(-110, 110, 2)
        r = math.hypot(x, z * 1.1)
        if r < 9 or (z < 0 and abs(x) < 0.9 * -z and r < 60):  # keep the view from the bench open
            continue
        trees.append([round(float(x), 2), round(float(height(np.array(x), np.array(z))) - 0.1, 2), round(float(z), 2), round(float(rng.uniform(0, 6.28)), 2), round(float(rng.uniform(0.8, 1.6)), 2)])
    derived = {"eye": [EYE.x, EYE.y, EYE.z], "rs": RS, "groups": cons, "slots": slots, "trees": trees, "spots": spots}
    json.dump(derived, open(os.path.join(OUT, "derived.json"), "w"), separators=(",", ":"))
    print("ok", {k: len(v) for k, v in slots.items()}, "top", round(spots["top"], 2))


if __name__ == "__main__":
    build()
