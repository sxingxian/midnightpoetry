"""Pop-up Storybook: design 6 of the Midnight Poetry Studio 3D world. Built in Blender from code (the Zorix method).

A big book lies open on a writing desk by candlelight. Scrolling turns its pages; each spread is a stop of the
night, and paper pop-ups stand up as a page opens and fold flat as it turns.

Writes:
  out/desk.glb     the desk, the book's covers and page blocks, candle, ink pot, quill, a stack of books, a lamp
  out/popups.glb   paper cut-outs (pop_<name>): scenery, and the four app styles (card, banner, lantern, star) with
                   *_accent (glows in the app's colour) and *_sign (the logo, UVs 0..1). Each stands on y = 0,
                   facing three.js +z, so the page can fold it flat about its base.
  out/derived.json page size, slots per group page, scenery per spread, spots
Run: /tmp/bpyenv/bin/python book/blender/book.py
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

from bkit import export, join, mat, obj_from_bm, prim, reset  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "out", "book")
os.makedirs(OUT, exist_ok=True)
random.seed(3)
PW, PH = 0.95, 1.3      # page width (spine to edge) and height
BASE = 0.075            # height of the open pages above the desk
M = {}


def T(x, y, z):
    return (x, -z, y)


def mats():
    M.update(
        desk=mat("desk", "#4A3226", 0.55), deskEdge=mat("woodDark", "#2E211B", 0.6), cover=mat("cover", "#2A3157", 0.55),
        coverEdge=mat("brass", "#B8893E", 0.35, 0.8), pages=mat("pageBlock", "#EFE6D4", 0.9), wax=mat("wax", "#F3EDE2", 0.6),
        flame=mat("flame", "#FFD9A0", 0.3, emit="#FFB25C", strength=4.0), ink=mat("ink", "#141A2E", 0.15, 0.2), quill=mat("quill", "#EDE6DA", 0.8),
        b1=mat("spine1", "#7A3B3B", 0.8), b2=mat("spine2", "#2F4A5A", 0.8), b3=mat("spine3", "#4E5A3A", 0.8), b4=mat("spine4", "#8A6A3A", 0.8),
        bulb=mat("lampBulb", "#FFE7B5", 0.4, emit="#F2B661", strength=2.2), shade=mat("paper", "#EFE6D4", 0.9),
        # paper colours for the pop-ups
        pCream=mat("paperCream", "#F3EBDD", 0.95), pIndigo=mat("paperIndigo", "#4655A0", 0.95), pNight=mat("paperNight", "#1D2447", 0.95),
        pTeal=mat("paperTeal", "#4F9895", 0.95), pPine=mat("paperPine", "#3F7560", 0.95), pSnow=mat("paperSnow", "#FBF9F5", 0.95),
        pRose=mat("paperRose", "#C9867A", 0.95), pGold=mat("paperGold", "#D8A85A", 0.7, 0.2), pSky=mat("paperSky", "#93A8DA", 0.95),
        pRed=mat("paperRed", "#B5473F", 0.95), pWood=mat("paperWood", "#8A5E44", 0.95),
        win=mat("paperWindow", "#FFE2A8", 0.6, emit="#F2B661", strength=1.4), moonGlow=mat("paperMoon", "#F6F2E6", 0.8, emit="#F1ECDD", strength=0.6),
        accent=mat("accent", "#FFFFFF", 0.5, emit="#F2B661", strength=1.4), sign=mat("sign", "#FFFFFF", 0.7),
    )


# ---------------------------------------------------------------- the desk and the book's shell
def desk_scene():
    objs = []
    objs.append(prim("cube", "desk", M["desk"], T(0, -0.05, 0), (5.2, 3.0, 0.1)))
    objs.append(prim("cube", "deskedge", M["deskEdge"], T(0, -0.11, 0), (5.25, 3.05, 0.03)))
    # covers (a little proud of the pages), spine, page blocks
    for s in (-1, 1):
        objs.append(prim("cube", "cover", M["cover"], T(s * (PW / 2 + 0.02), 0.012, 0), (PW + 0.06, PH + 0.06, 0.024)))
        objs.append(prim("cube", "corner", M["coverEdge"], T(s * (PW + 0.03), 0.013, PH / 2 + 0.01), (0.06, 0.06, 0.026)))
        objs.append(prim("cube", "corner", M["coverEdge"], T(s * (PW + 0.03), 0.013, -PH / 2 - 0.01), (0.06, 0.06, 0.026)))
        bm = bmesh.new()  # a page block that swells towards the spine
        n = 16
        top = []
        for i in range(n + 1):
            x = s * (0.005 + (PW - 0.01) * i / n)
            h = 0.024 + (BASE - 0.026) * (1 - (i / n) ** 2.2) + 0.012
            top.append((x, h))
        verts = []
        for z in (-PH / 2 + 0.01, PH / 2 - 0.01):
            row = [bm.verts.new(T(x, 0.024, z)) for x, h in top] + [bm.verts.new(T(x, h, z)) for x, h in reversed(top)]
            verts.append(row)
        for row in verts:
            bm.faces.new(row)
        for i in range(len(verts[0])):
            bm.faces.new((verts[0][i], verts[0][(i + 1) % len(verts[0])], verts[1][(i + 1) % len(verts[1])], verts[1][i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        objs.append(obj_from_bm("block", bm, M["pages"], smooth=False))
    objs.append(prim("cyl", "spine", M["cover"], T(0, 0.0, 0), (0.035, 0.035, PH + 0.06), rot=(math.pi / 2, 0, 0), seg=12))
    # candle on a brass dish
    cx, cz = 1.45, -0.55
    objs.append(prim("cyl", "dish", M["coverEdge"], T(cx, 0.01, cz), (0.14, 0.14, 0.02), seg=24))
    objs.append(prim("cyl", "candle", M["wax"], T(cx, 0.13, cz), (0.045, 0.045, 0.24), seg=16))
    objs.append(prim("sphere", "flame", M["flame"], T(cx, 0.29, cz), (0.016, 0.016, 0.04), u=10, v=8))
    # ink pot and quill
    objs.append(prim("cyl", "inkpot", M["ink"], T(-1.38, 0.05, 0.35), (0.07, 0.07, 0.1), seg=18))
    objs.append(prim("cyl", "inkneck", M["ink"], T(-1.38, 0.11, 0.35), (0.035, 0.035, 0.03), seg=14))
    objs.append(prim("cube", "quill", M["quill"], T(-1.3, 0.2, 0.33), (0.025, 0.004, 0.42), rot=(0.0, -0.9, 0.5)))
    # a stack of books at the back left
    y = 0
    for k, m in enumerate(("b1", "b2", "b4", "b3")):
        h = 0.05 + 0.015 * (k % 2)
        objs.append(prim("cube", "stack", M[m], T(-1.6 + k * 0.02, y + h / 2, -0.75 + (k % 2) * 0.03), (0.55, 0.75, h), rot=(0, 0, 0.1 * (k - 1.5))))
        y += h
    # a brass reading lamp at the back right
    objs.append(prim("cyl", "lbase", M["coverEdge"], T(1.25, 0.015, -0.95), (0.12, 0.12, 0.03), seg=20))
    objs.append(prim("cyl", "lstem", M["coverEdge"], T(1.25, 0.32, -0.95), (0.012, 0.012, 0.6), seg=8))
    objs.append(prim("cyl", "lshade", M["shade"], T(1.25, 0.66, -0.95), (0.17, 0.17, 0.16), seg=20, top=0.65))
    objs.append(prim("sphere", "lbulb", M["bulb"], T(1.25, 0.6, -0.95), (0.05, 0.05, 0.05), u=8, v=6))
    groups = {}
    for o in objs:
        groups.setdefault(o.data.materials[0].name, []).append(o)
    return [join(v, "desk_" + k) for k, v in groups.items()]


# ---------------------------------------------------------------- paper cut-outs
DEPTH = 0.004


def cutout(name, pts, m, depth=DEPTH, z=0.0):
    """Extrude an (x, y) outline (three.js: x right, y up) by depth, centred at z. Facing +z."""
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new(T(x, y, z + depth / 2)) for x, y in pts])
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    nv = [e for e in r["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=nv, vec=Vector(T(0, 0, -depth)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    return obj_from_bm(name, bm, M[m], smooth=False)


def circle(cx, cy, r, n=28, a0=0.0, a1=math.tau):
    return [(cx + math.cos(a0 + (a1 - a0) * i / n) * r, cy + math.sin(a0 + (a1 - a0) * i / n) * r) for i in range(n + (0 if a1 - a0 >= math.tau - 1e-6 else 1))]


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


def group(name, parts, accent=None, sign=None):
    r = bpy.data.objects.new("pop_" + name, None)
    bpy.context.scene.collection.objects.link(r)
    by = {}
    for o in parts:
        by.setdefault(o.data.materials[0].name, []).append(o)
    for k, v in by.items():
        j = join(v, f"{name}_{'shell' if k not in ('accent', 'sign') else k}_{k}")
        j.parent = r
    if accent:
        a = join(accent, f"{name}_accent")
        a.parent = r
    if sign:
        sign.name = f"{name}_sign"
        sign.parent = r
    return r


def pine(h=0.32):
    pts = [(0, h), (0.07 * h / 0.32, h * 0.72), (0.035, h * 0.72), (0.11 * h / 0.32, h * 0.42), (0.05, h * 0.42), (0.14 * h / 0.32, h * 0.1), (0.02, h * 0.1), (0.02, 0), (-0.02, 0), (-0.02, h * 0.1), (-0.14 * h / 0.32, h * 0.1), (-0.05, h * 0.42), (-0.11 * h / 0.32, h * 0.42), (-0.035, h * 0.72), (-0.07 * h / 0.32, h * 0.72)]
    return [cutout("pine", list(reversed(pts)), "pPine")]


def kit():
    roots = []
    roots.append(group("pine", pine()))
    roots.append(group("pineSnow", pine(0.24) + [cutout("cap", [(0, 0.24), (0.04, 0.19), (-0.04, 0.19)], "pSnow", z=0.003)]))
    hill = [(-0.5, 0)] + [(-0.5 + i / 20, 0.08 + 0.06 * math.sin(i / 20 * math.pi * 1.6) + 0.04 * math.sin(i / 20 * 7)) for i in range(21)] + [(0.5, 0)]
    roots.append(group("hill", [cutout("hill", hill, "pSnow")]))
    roots.append(group("hillFar", [cutout("hill", [(x, y * 1.6 + 0.02) for x, y in hill], "pSky")]))
    roots.append(group("moon", [cutout("moon", circle(0, 0.0, 0.11), "moonGlow"), cutout("stick", [(-0.006, -0.3), (0.006, -0.3), (0.006, -0.1), (-0.006, -0.1)], "pCream")]))
    sun = circle(0, 0, 0.1, 24) ; rays = []
    for k in range(12):
        a = k / 12 * math.tau
        rays += [(math.cos(a - 0.12) * 0.11, math.sin(a - 0.12) * 0.11), (math.cos(a) * 0.17, math.sin(a) * 0.17), (math.cos(a + 0.12) * 0.11, math.sin(a + 0.12) * 0.11)]
    roots.append(group("sun", [cutout("sun", rays, "pGold"), cutout("stick", [(-0.006, -0.32), (0.006, -0.32), (0.006, -0.12), (-0.006, -0.12)], "pCream")]))
    cloud = []
    for cx, cy, r, a0, a1 in ((-0.1, 0.05, 0.06, math.pi * 0.9, math.pi * 0.5), (0.0, 0.09, 0.08, math.pi * 0.95, math.pi * 0.15), (0.11, 0.05, 0.06, math.pi * 0.6, -math.pi * 0.1)):
        cloud += circle(cx, cy, r, 10, a0, a1 + (0 if a1 > a0 else 0))
    cloud = [(-0.17, 0.0)] + [p for p in cloud] + [(0.17, 0.0)]
    roots.append(group("cloud", [cutout("cloud", list(reversed(cloud)), "pCream")]))
    star = []
    for k in range(10):
        a = math.pi / 2 + k / 10 * math.tau
        r = 0.05 if k % 2 == 0 else 0.022
        star.append((math.cos(a) * r, math.sin(a) * r + 0.25))
    roots.append(group("starDeco", [cutout("star", star, "pGold"), cutout("stick", [(-0.003, 0), (0.003, 0), (0.003, 0.2), (-0.003, 0.2)], "pGold")]))
    # cottage with a lit window, observatory, lighthouse, market stall, boat, waves, lamp post
    roots.append(group("cottage", [cutout("house", [(-0.12, 0), (0.12, 0), (0.12, 0.14), (0.0, 0.24), (-0.12, 0.14)], "pCream"),
                                   cutout("roof", [(-0.15, 0.13), (0.0, 0.26), (0.15, 0.13), (0.15, 0.15), (0.0, 0.28), (-0.15, 0.15)][::-1], "pIndigo", z=0.003),
                                   cutout("win", [(-0.05, 0.05), (-0.01, 0.05), (-0.01, 0.1), (-0.05, 0.1)], "win", z=0.004),
                                   cutout("door", [(0.03, 0), (0.07, 0), (0.07, 0.09), (0.03, 0.09)], "pWood", z=0.004)]))
    roots.append(group("observatory", [cutout("obs", [(-0.12, 0), (0.12, 0), (0.12, 0.14)] + circle(0, 0.14, 0.12, 16, 0, math.pi)[1:-1] + [(-0.12, 0.14)], "pCream"),
                                       cutout("dome", circle(0, 0.14, 0.12, 16, 0, math.pi), "pSky", z=0.003),
                                       cutout("slit", [(-0.015, 0.15), (0.015, 0.15), (0.015, 0.25), (-0.015, 0.25)], "pNight", z=0.005),
                                       cutout("scope", [(0.0, 0.2), (0.17, 0.3), (0.16, 0.32), (-0.01, 0.22)], "pGold", z=0.006)]))
    lh = []
    for k in range(5):
        y0, y1 = k * 0.08, (k + 1) * 0.08
        w0, w1 = 0.06 - k * 0.006, 0.06 - (k + 1) * 0.006
        lh.append(cutout("band", [(-w0, y0), (w0, y0), (w1, y1), (-w1, y1)], "pCream" if k % 2 == 0 else "pRed"))
    lh += [cutout("lamp", [(-0.035, 0.4), (0.035, 0.4), (0.035, 0.46), (-0.035, 0.46)], "win"), cutout("cap", [(-0.045, 0.46), (0.045, 0.46), (0.0, 0.52)], "pIndigo")]
    roots.append(group("lighthouse", lh))
    roots.append(group("stall", [cutout("counter", [(-0.12, 0), (0.12, 0), (0.12, 0.09), (-0.12, 0.09)], "pWood"),
                                 cutout("posts", [(-0.12, 0.09), (-0.11, 0.09), (-0.11, 0.2), (-0.12, 0.2)], "pWood"), cutout("posts2", [(0.11, 0.09), (0.12, 0.09), (0.12, 0.2), (0.11, 0.2)], "pWood"),
                                 cutout("awning", [(-0.15, 0.2)] + [(-0.15 + i * 0.05, 0.17 if i % 2 else 0.2) for i in range(1, 7)] + [(0.15, 0.27), (-0.15, 0.27)], "pRose", z=0.003),
                                 cutout("goods", [(-0.08, 0.09), (-0.04, 0.09), (-0.04, 0.13), (-0.08, 0.13)], "win", z=0.004)]))
    roots.append(group("boat", [cutout("hull", [(-0.14, 0.03), (0.14, 0.03), (0.1, -0.02), (-0.1, -0.02)][::-1], "pIndigo"),
                                cutout("mast", [(-0.004, 0.03), (0.004, 0.03), (0.004, 0.26), (-0.004, 0.26)], "pWood"),
                                cutout("sail", [(0.008, 0.06), (0.11, 0.06), (0.008, 0.25)], "pCream", z=0.002)]))
    wave = [(-0.45, -0.02)] + [(-0.45 + i / 36 * 0.9, 0.035 + 0.025 * math.sin(i / 36 * math.pi * 6)) for i in range(37)] + [(0.45, -0.02)]
    roots.append(group("waves", [cutout("wave", wave, "pTeal")]))
    roots.append(group("lamppost", [cutout("pole", [(-0.006, 0), (0.006, 0), (0.006, 0.3), (-0.006, 0.3)], "pIndigo"), cutout("lamp", [(-0.025, 0.3), (0.025, 0.3), (0.02, 0.35), (-0.02, 0.35)], "win")]))
    fest = [cutout("string", [(-0.35, 0.3), (0.35, 0.3), (0.35, 0.305), (-0.35, 0.305)], "pIndigo")] + [cutout("pole", [(x - 0.005, 0), (x + 0.005, 0), (x + 0.005, 0.31), (x - 0.005, 0.31)], "pWood") for x in (-0.35, 0.35)]
    bulbs = [cutout("bulb", circle(-0.3 + k * 0.06, 0.29 - 0.03 * math.sin((k + 0.5) / 11 * math.pi), 0.012, 8), "win", z=0.003) for k in range(11)]
    roots.append(group("festoon", fest + bulbs))
    roots.append(group("spring", [cutout("rocks", [(-0.2, 0)] + [(-0.2 + i * 0.04, 0.03 + 0.02 * (i % 2)) for i in range(11)] + [(0.2, 0)], "pIndigo"),
                                  cutout("water", [(-0.15, 0.0), (0.15, 0.0), (0.15, 0.035), (-0.15, 0.035)], "pTeal", z=0.004)]))
    # the app styles: each has an accent and a sign (the logo)
    card = [cutout("card", [(-0.1, 0), (0.1, 0), (0.1, 0.2), (-0.1, 0.2)], "pCream"), cutout("tent", [(-0.1, 0), (0.1, 0), (0.1, 0.2), (-0.1, 0.2)], "pCream", z=-0.05)]
    for v in card[1].data.vertices:  # lean the back half of the tent card backwards
        v.co.y += (v.co.z) * 0.35
    roots.append(group("card", card, accent=[cutout("band", [(-0.1, 0.2), (0.1, 0.2), (0.1, 0.225), (-0.1, 0.225)], "accent")], sign=sign_quad(0, 0.1, 0.15, 0.15, DEPTH / 2 + 0.002)))
    roots.append(group("banner", [cutout("pole", [(-0.11, 0), (-0.1, 0), (-0.1, 0.36), (-0.11, 0.36)], "pWood"),
                                  cutout("flag", [(-0.1, 0.12), (0.1, 0.12), (0.12, 0.23), (0.1, 0.34), (-0.1, 0.34)], "pCream")],
                       accent=[cutout("knob", circle(-0.105, 0.37, 0.016, 10), "accent")], sign=sign_quad(0.0, 0.23, 0.15, 0.15, DEPTH / 2 + 0.002)))
    lant = [(-0.06, 0.06), (0.06, 0.06), (0.1, 0.14), (0.1, 0.24), (0.06, 0.32), (-0.06, 0.32), (-0.1, 0.24), (-0.1, 0.14)]
    roots.append(group("lantern", [cutout("string", [(-0.004, 0.32), (0.004, 0.32), (0.004, 0.4), (-0.004, 0.4)], "pIndigo"), cutout("cap", [(-0.05, 0.32), (0.05, 0.32), (0.04, 0.35), (-0.04, 0.35)], "pIndigo", z=0.002),
                                   cutout("stand", [(-0.004, 0), (0.004, 0), (0.004, 0.06), (-0.004, 0.06)], "pIndigo")],
                       accent=[cutout("glow", lant, "accent")], sign=sign_quad(0, 0.19, 0.12, 0.12, DEPTH / 2 + 0.002)))
    star = []
    for k in range(10):
        a = math.pi / 2 + k / 10 * math.tau
        r = 0.15 if k % 2 == 0 else 0.07
        star.append((math.cos(a) * r, math.sin(a) * r + 0.2))
    roots.append(group("star", [cutout("stick", [(-0.004, 0), (0.004, 0), (0.004, 0.08), (-0.004, 0.08)], "pGold")],
                       accent=[cutout("star", star, "accent")], sign=sign_quad(0, 0.2, 0.1, 0.1, DEPTH / 2 + 0.002)))
    roots.append(group("empty", [cutout("dot", circle(0, 0.004, 0.02, 12), "pGold")]))
    return roots


def slots():
    """App places on a group's right page, in page coordinates: x from the spine (0..PW), z down the page."""
    S = {}
    rows = [(0.36, [0.2, 0.42, 0.64, 0.86]), (0.12, [0.2, 0.42, 0.64, 0.86]), (0.56, [0.3, 0.53, 0.76])]
    flat = [(x, z) for z, xs in rows for x in xs]
    order = [1, 2, 5, 6, 0, 3, 4, 7, 8, 9, 10]
    for k in ("read", "home", "work", "money"):
        S[k] = [{"x": flat[i][0], "y": 0, "z": flat[i][1], "s": 1.0} for i in order]
    S["also"] = [{"x": x, "y": 0, "z": 0.28, "s": 1.25} for x in (0.4, 0.68)] + [{"x": x, "y": 0, "z": 0.05, "s": 1.0} for x in (0.4, 0.68)]
    return S


def build():
    reset()
    mats()
    export(os.path.join(OUT, "desk.glb"), desk_scene())
    reset()
    mats()
    export(os.path.join(OUT, "popups.glb"), kit())
    derived = {"page": [PW, PH], "base": BASE, "slots": slots(), "spots": {"candle": [1.45, 0.29, -0.55], "lamp": [1.25, 0.6, -0.95], "zeno": [1.42, 0.0, 0.3], "zetesPerch": [-1.45, 0.0, -0.25]}}
    json.dump(derived, open(os.path.join(OUT, "derived.json"), "w"), separators=(",", ":"))
    print("ok")


if __name__ == "__main__":
    build()
