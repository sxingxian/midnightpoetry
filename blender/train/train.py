"""Midnight Train: design 5 of the Midnight Poetry Studio 3D world. Built in Blender from code (the Zorix method).

A night train runs round a snowy valley on a closed loop. Its stations are the groups; at each, the apps stand on
lit plinths along the platform (the object kit from The Studio at Night). The track crosses a stone viaduct over a
frozen river that runs into a lake in the middle of the loop.

Writes:
  out/valley.glb   terrain (vertex colours), ice, track, viaduct, stations: one mesh per material
  out/train.glb    the vehicles, each a root named veh_<kind> (front = three.js +z, origin at rail height)
  out/derived.json the track as a sampled polyline, stations (arc length, frame), slots, trees, spots
Run: /tmp/bpyenv/bin/python train/blender/train.py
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
from mathutils import Vector  # noqa: E402

from bkit import export, join, mat, obj_from_bm, prim, reset, rgb  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "out", "train")
os.makedirs(OUT, exist_ok=True)
random.seed(5)
rng = np.random.default_rng(5)


def T(x, y, z):
    return (x, -z, y)


# ---------------------------------------------------------------- the track: a closed loop, counter-clockwise seen from above
def track_xyz(th):
    x = 70 * math.cos(th) + 10 * math.sin(2 * th)
    z = -46 * math.sin(th) + 7 * math.cos(3 * th)   # three.js z (towards the viewer): -sin so the loop runs anticlockwise from above
    y = 3.0 + 1.6 * math.sin(2 * th + 0.6)
    return np.array([x, y, z])


N = 1600
TH = np.linspace(0, 2 * math.pi, N, endpoint=False)
PTS = np.array([track_xyz(t) for t in TH])
SEG = np.linalg.norm(np.roll(PTS, -1, axis=0) - PTS, axis=1)
CUM = np.concatenate([[0], np.cumsum(SEG)[:-1]])
LEN = float(SEG.sum())


def at_theta(th):
    i = int(round((th % (2 * math.pi)) / (2 * math.pi) * N)) % N
    return i


def frame(i):
    p = PTS[i]
    t = PTS[(i + 1) % N] - PTS[(i - 1) % N]
    t[1] = 0
    t /= np.linalg.norm(t)
    out = np.cross([0, 1, 0], t)   # three.js: x = up × forward → the outward side of the anticlockwise loop
    return p, t, out


STATION_TH = {"read": 0.45, "interlude": 1.25, "home": 2.05, "work": 2.95, "money": 3.85, "also": 4.75}
STATIONS = {k: at_theta(v) for k, v in STATION_TH.items()}
LAKE = np.array([0.0, 0.0])
RIVER_I = STATIONS["interlude"]
RIVER_P = PTS[RIVER_I][[0, 2]]
RIVER_DIR = (RIVER_P - LAKE) / np.linalg.norm(RIVER_P - LAKE)


def river_dist(x, z):
    """Distance from (x, z) to the river: a line from the lake out past the viaduct to the valley edge."""
    p = np.stack([x, z], -1) - LAKE
    s = np.clip(p @ RIVER_DIR, 0, 150)
    q = LAKE + s[..., None] * RIVER_DIR
    return np.linalg.norm(np.stack([x, z], -1) - q, axis=-1)


def fbm(x, z):
    v = np.zeros_like(x)
    a, f = 1.0, 1 / 38
    for k in range(4):
        v += a * np.sin(x * f + k * 1.7) * np.cos(z * f * 1.13 - k * 0.9)
        a *= 0.5
        f *= 2.03
    return v


# ---------------------------------------------------------------- terrain
G, HALF = 2.5, 150


def ground(x, z):
    r = np.hypot(x / 1.15, z)
    h = 1.0 + 2.6 * fbm(x, z) + np.clip(r - 92, 0, None) ** 1.25 * 0.22
    lake = np.clip(1 - np.hypot(x - LAKE[0], z - LAKE[1]) / 22, 0, 1)
    h = h * (1 - lake) + (-1.2) * np.clip(lake * 3, 0, 1)
    rd = river_dist(x, z)
    gorge = np.clip(1 - (rd - 4) / 9, 0, 1)
    h = h * (1 - gorge) + (-1.4) * gorge
    return h


def build_terrain(M, coll):
    xs = np.arange(-HALF, HALF + G, G)
    X, Z = np.meshgrid(xs, xs)
    H = ground(X, Z)
    # flatten a bed along the track (not over the gorge: the viaduct crosses it)
    flat_pts = PTS[::4]
    d2 = ((X[..., None] - flat_pts[:, 0]) ** 2 + (Z[..., None] - flat_pts[:, 2]) ** 2)
    k = d2.argmin(-1)
    d = np.sqrt(d2.min(-1))
    bed = flat_pts[k, 1] - 0.35
    w = np.clip(1 - (d - 4.5) / 8, 0, 1)
    rd = river_dist(X, Z)
    w *= np.clip((rd - 7) / 5, 0, 1)
    # platforms: flatten a little wider at the stations
    H = H * (1 - w) + bed * w
    bm = bmesh.new()
    col = bm.loops.layers.color.new("Col")
    n = len(xs)
    vs = [[bm.verts.new(T(xs[i], H[j, i], xs[j])) for i in range(n)] for j in range(n)]
    snow, snow2, rock, ice = (Vector(rgb(h)[:3]) for h in ("#EEF2FA", "#D9E0EE", "#55596E", "#AFC6DC"))
    for j in range(n - 1):
        for i in range(n - 1):
            f = bm.faces.new((vs[j][i], vs[j + 1][i], vs[j + 1][i + 1], vs[j][i + 1]))
    bm.normal_update()
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    bm.normal_update()
    for f in bm.faces:
        for lp in f.loops:
            v = lp.vert
            steep = 1 - v.normal.z
            c = snow.lerp(snow2, 0.5 + 0.5 * math.sin(v.co.x * 0.05) * math.cos(v.co.y * 0.04))
            if steep > 0.22:
                c = rock
            lp[col] = (c.x, c.y, c.z, 1.0)
    obj_from_bm("terrain", bm, M["terrain"], coll, smooth=True)
    # ice: the lake and the river, a flat sheet just above the carved bed
    ib = bmesh.new()
    xs2 = np.arange(-HALF, HALF + 5, 5.0)
    X2, Z2 = np.meshgrid(xs2, xs2)
    inside = (np.hypot(X2 - LAKE[0], Z2 - LAKE[1]) < 23) | (river_dist(X2, Z2) < 7.5)
    vv = {}
    for j in range(len(xs2) - 1):
        for i in range(len(xs2) - 1):
            if inside[j, i] or inside[j + 1, i + 1]:
                quad = []
                for (jj, ii) in ((j, i), (j + 1, i), (j + 1, i + 1), (j, i + 1)):
                    if (jj, ii) not in vv:
                        vv[(jj, ii)] = ib.verts.new(T(xs2[ii], -0.55, xs2[jj]))
                    quad.append(vv[(jj, ii)])
                ib.faces.new(quad)
    bmesh.ops.recalc_face_normals(ib, faces=ib.faces)
    for f in ib.faces:
        if f.normal.z < 0:
            f.normal_flip()
    obj_from_bm("ice", ib, M["ice"], coll, smooth=False)
    return H, xs


def ground_at(H, xs, x, z):
    i = int(np.clip(round((x + HALF) / G), 0, len(xs) - 1))
    j = int(np.clip(round((z + HALF) / G), 0, len(xs) - 1))
    return float(H[j, i])


# ---------------------------------------------------------------- track, viaduct
def build_track(M, coll, H, xs):
    # ballast ribbon, sleepers, two rails
    bm, sl, rl = bmesh.new(), bmesh.new(), bmesh.new()
    prev, first = None, None
    for i in range(0, N, 2):
        p, t, o = frame(i)
        ring = [bm.verts.new(T(*(p + o * s + np.array([0, -0.12, 0])))) for s in (-1.6, 1.6)]
        if prev:
            bm.faces.new((prev[0], prev[1], ring[1], ring[0]))
        prev = ring
        first = first or ring
    bm.faces.new((prev[0], prev[1], first[1], first[0]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    obj_from_bm("ballast", bm, M["ballast"], coll, smooth=False)
    step = 0.75
    s = 0.0
    while s < LEN:
        i = int(np.searchsorted(CUM, s)) % N
        p, t, o = frame(i)
        ang = math.atan2(t[0], t[2])
        prim("cube", "sleeper", M["woodDark"], T(*(p + np.array([0, -0.02, 0]))), (2.4, 0.28, 0.12), rot=(0, 0, ang), coll=coll)
        s += step
    for side in (-0.72, 0.72):
        rings = []
        for i in range(0, N, 2):
            p, t, o = frame(i)
            c = p + o * side + np.array([0, 0.1, 0])
            rings.append([rl.verts.new(T(*(c + o * a + np.array([0, b, 0])))) for a, b in ((-0.04, -0.06), (0.04, -0.06), (0.04, 0.06), (-0.04, 0.06))])
        for k in range(len(rings)):
            a, b = rings[k], rings[(k + 1) % len(rings)]
            for q in range(4):
                rl.faces.new((a[q], a[(q + 1) % 4], b[(q + 1) % 4], b[q]))
    obj_from_bm("rails", rl, M["rail"], coll, smooth=False)
    # viaduct: deck, pillars and arches wherever the track runs over the gorge
    on = [i for i in range(N) if river_dist(np.array(PTS[i][0]), np.array(PTS[i][2])) < 11]
    i0, i1 = min(on), max(on)
    for i in range(i0, i1 + 1, 3):
        p, t, o = frame(i)
        prim("cube", "deck", M["stone"], T(*(p + np.array([0, -0.55, 0]))), (3.8, 1.6, 0.7), rot=(0, 0, math.atan2(t[0], t[2])), coll=coll)
    span = (i1 - i0) / 4
    for k in range(5):
        i = int(i0 + k * span)
        p, t, o = frame(i)
        g = ground_at(H, xs, p[0], p[2])
        top = p[1] - 0.9
        hgt = max(1.0, top - g + 1.5)
        prim("cube", "pier", M["stone"], T(p[0], top - hgt / 2, p[2]), (3.4, 1.4, hgt), rot=(0, 0, math.atan2(t[0], t[2])), coll=coll)
    for k in range(4):
        i = int(i0 + (k + 0.5) * span)
        p, t, o = frame(i)
        for side in (-1.6, 1.6):
            c = p + o * side
            prim("torus", "arch", M["stone"], T(c[0], p[1] - 1.6, c[2]), (1, 1, 1), rot=(math.pi / 2, 0, math.atan2(t[0], t[2]) + math.pi / 2), R=span * (LEN / N) / 2 - 0.4, r=0.45, s1=24, s2=6, coll=coll)
    # trim the arches' lower halves (keep them above the gorge floor)
    for o in [o for o in coll.objects if o.name.startswith("arch")]:
        bm2 = bmesh.new()
        bm2.from_mesh(o.data)
        cut = max(v.co.z for v in bm2.verts) - (max(v.co.z for v in bm2.verts) - min(v.co.z for v in bm2.verts)) / 2
        bmesh.ops.delete(bm2, geom=[v for v in bm2.verts if v.co.z < cut - 0.1], context="VERTS")
        bm2.to_mesh(o.data)
        bm2.free()
    return i0, i1


# ---------------------------------------------------------------- stations
def build_station(M, coll, key, n_plinths):
    i = STATIONS[key]
    p, t, o = frame(i)
    ang = math.atan2(t[0], t[2])
    top = p[1] + 0.9
    L = 23 if n_plinths > 4 else 11

    def at(a, b, h):  # a along the track, b outward from the centreline, h above rail height
        return p + t * a + o * b + np.array([0, h, 0])

    prim("cube", "platform", M["stone"], T(*at(0, 3.5, 0.45 - 0.5)), (3.6, L, 1.9), rot=(0, 0, ang), coll=coll)
    prim("cube", "pedge", M["plaster"], T(*at(0, 1.75, 0.88)), (0.3, L, 0.06), rot=(0, 0, ang), coll=coll)
    prim("cube", "pfront", M["plank"], T(*at(0, 5.25, 0.45)), (0.15, L, 0.9), rot=(0, 0, ang), coll=coll)
    slots = []
    xs = [((k - (n_plinths - 1) / 2) * (1.8 if n_plinths > 4 else 2.4)) for k in range(n_plinths)]
    for a in xs:
        prim("cube", "plinth", M["oak"], T(*at(a, 4.4, 0.9 + 0.48)), (0.72, 0.72, 0.96), rot=(0, 0, ang), coll=coll)
        prim("cube", "plinthtop", M["brass"], T(*at(a, 4.4, 0.9 + 0.98)), (0.8, 0.8, 0.05), rot=(0, 0, ang), coll=coll)
        q = at(a, 4.4, 0.9 + 1.0)
        slots.append({"x": round(float(q[0]), 3), "y": round(float(q[1]), 3), "z": round(float(q[2]), 3), "face": round(ang + math.pi / 2, 4), "s": 1.8})
    order = sorted(range(n_plinths), key=lambda k: abs(xs[k]) + (0.01 if xs[k] > 0 else 0))
    slots = [slots[k] for k in order]
    # canopy along the track side, lanterns hanging under it
    for a in np.linspace(-L / 2 + 1, L / 2 - 1, 5 if L > 12 else 3):
        prim("cyl", "cpost", M["woodDark"], T(*at(a, 2.3, 0.9 + 1.7)), (0.09, 0.09, 3.4), seg=8, coll=coll)
        prim("cube", "lantern", M["bulb"], T(*at(a, 2.65, 0.9 + 2.6)), (0.22, 0.22, 0.3), rot=(0, 0, ang), coll=coll)
    prim("cube", "canopy", M["roof"], T(*at(0, 2.9, 0.9 + 3.5)), (2.4, L + 1, 0.16), rot=(0.12, 0, ang), coll=coll)
    prim("cube", "canopysnow", M["snow"], T(*at(0, 2.9, 0.9 + 3.62)), (2.3, L + 0.9, 0.1), rot=(0.12, 0, ang), coll=coll)
    # a little station house at the far end, and a name board
    hx = L / 2 + 3.2
    prim("cube", "house", M["plaster"], T(*at(hx, 4.0, 0.9 + 1.4 - 0.9)), (3.6, 4.2, 2.8 + 0.0), rot=(0, 0, ang), coll=coll)
    prim("cyl", "hroof", M["roof"], T(*at(hx, 4.0, 0.9 + 2.9 - 0.9)), (2.6, 2.6, 2.1), seg=4, top=0.0, rot=(0, 0, ang + math.pi / 4), smooth=False, coll=coll)
    prim("cube", "hwin", M["window"], T(*at(hx - 2.1, 4.0, 0.9 + 1.1 - 0.9)), (1.2, 0.05, 0.9), rot=(0, 0, ang), coll=coll)
    for a in (-L / 2 - 0.4, ):
        prim("cube", "board", M["plank"], T(*at(a, 4.8, 0.9 + 1.9)), (0.1, 2.2, 0.55), rot=(0, 0, ang), coll=coll)
        for d in (-0.9, 0.9):
            prim("cyl", "bpost", M["woodDark"], T(*at(a, 4.8 + 0 * d, 0.9 + 0.9)), (0.05, 0.05, 1.8), seg=6, coll=coll)
    return slots, {"p": [round(float(v), 3) for v in p], "t": [round(float(v), 4) for v in t], "o": [round(float(v), 4) for v in o], "s": round(float(CUM[i]), 2), "top": round(float(top), 3)}


# ---------------------------------------------------------------- the train
def build_train(M):
    coll = bpy.data.collections.new("train")
    bpy.context.scene.collection.children.link(coll)
    roots = []

    def B(m, c, d, name="b"):
        return prim("cube", name, M[m], T(*c), (d[0], d[2], d[1]), coll=coll)

    def C(m, c, r, h, axis="z", seg=20, top=1.0, name="c"):
        rot = {"y": (0, 0, 0), "x": (0, math.pi / 2, 0), "z": (math.pi / 2, 0, 0)}[axis]
        return prim("cyl", name, M[m], T(*c), (r, r, h), rot=rot, seg=seg, top=top, coll=coll)

    def wheels(zs, r=0.42, m="wheel"):
        out = []
        for z in zs:
            for x in (-0.78, 0.78):
                out.append(C(m, (x, r, z), r, 0.14, axis="x", seg=18, name="wheel"))
        return out

    def finish(name, parts):
        r = bpy.data.objects.new("veh_" + name, None)
        bpy.context.scene.collection.objects.link(r)
        groups = {}
        for o in parts:
            groups.setdefault(o.data.materials[0].name, []).append(o)
        for k, v in groups.items():
            j = join(v, f"{name}_{k}")
            j.parent = r
        roots.append(r)

    # locomotive: 8.4 m, front at z = +4.2
    loco = [B("trainBody", (0, 0.95, 0), (2.2, 0.3, 8.2)), C("trainBody", (0, 2.0, 1.4), 0.9, 4.8, seg=24, name="boiler"),
            C("woodDark", (0, 2.0, 3.85), 0.95, 0.35, seg=24, name="smokebox"), C("woodDark", (0, 3.15, 3.2), 0.24, 0.9, axis="y", top=1.35, seg=14, name="chimney"),
            C("brass", (0, 3.0, 1.6), 0.3, 0.45, axis="y", seg=14, name="dome"), B("trainBody", (0, 2.2, -2.6), (2.4, 2.6, 2.6)),
            B("roof", (0, 3.6, -2.6), (2.7, 0.14, 3.0)), B("window", (1.21, 2.6, -2.6), (0.04, 0.8, 1.2)), B("window", (-1.21, 2.6, -2.6), (0.04, 0.8, 1.2)),
            C("headlamp", (0, 2.0, 4.06), 0.28, 0.12, seg=18, name="lamp"), B("brass", (0, 0.8, 4.3), (2.3, 0.2, 0.2), name="buffer")]
    for k in range(4):
        loco.append(C("brass", (0, 2.0, -0.6 + k * 1.3), 0.93, 0.08, seg=24, name="band"))
    loco += wheels((2.6, 1.2, -0.2, -1.8), r=0.62)
    finish("loco", loco)
    # tender: 5 m
    ten = [B("trainBody", (0, 1.55, 0), (2.3, 1.7, 4.8)), B("coal", (0, 2.5, 0.2), (2.0, 0.3, 4.0)), B("woodDark", (0, 0.65, 0), (2.0, 0.3, 4.6))]
    ten += wheels((1.5, -1.5))
    finish("tender", ten)
    # carriage: 10 m with a row of lit windows each side
    car = [B("carBody", (0, 1.95, 0), (2.6, 2.5, 9.8)), B("woodDark", (0, 0.6, 0), (2.3, 0.3, 9.4)),
           C("roof", (0, 3.15, 0), 1.45, 9.9, seg=24, name="croof"), B("brass", (0, 1.1, 0), (2.62, 0.08, 9.82), name="stripe")]
    for o in car[2:3]:  # flatten the roof cylinder into a gentle curve
        for v in o.data.vertices:
            v.co.z = 3.15 + (v.co.z - 3.15) * 0.28 if v.co.z > 3.15 else 3.15
    for k in range(6):
        z = -3.9 + k * 1.56
        for x in (1.31, -1.31):
            car.append(B("window", (x, 2.25, z), (0.04, 0.85, 1.05)))
    car += wheels((3.6, 2.6, -2.6, -3.6), r=0.4)
    finish("carriage", car)
    # observation car: 8 m, closed at the front, an open deck with a rail at the back (Zeno sits there)
    obs = [B("carBody", (0, 1.95, 1.2), (2.6, 2.5, 5.6)), B("woodDark", (0, 0.6, 0), (2.3, 0.3, 7.8)), B("oak", (0, 0.88, -2.7), (2.6, 0.12, 2.6), name="deckfloor"),
           C("roof", (0, 3.15, 0.2), 1.45, 7.6, seg=24, name="oroof")]
    for v in obs[3].data.vertices:
        v.co.z = 3.15 + (v.co.z - 3.15) * 0.28 if v.co.z > 3.15 else 3.15
    for k in range(3):
        z = -0.6 + k * 1.6
        for x in (1.31, -1.31):
            obs.append(B("window", (x, 2.25, z), (0.04, 0.85, 1.1)))
    for x in (-1.25, 1.25):
        obs.append(B("brass", (x, 1.5, -2.7), (0.05, 0.05, 2.6), name="rail"))
        for z in (-1.5, -2.7, -3.9):
            obs.append(B("brass", (x, 1.2, z), (0.05, 0.6, 0.05), name="baluster"))
    obs.append(B("brass", (0, 1.5, -3.98), (2.5, 0.05, 0.05), name="rail"))
    obs.append(C("headlamp", (0.9, 2.6, -1.55), 0.1, 0.06, seg=10, name="taillamp"))
    obs += wheels((2.6, -2.6), r=0.4)
    finish("observation", obs)
    return roots


def build():
    reset()
    M = dict(
        terrain=mat("terrainVC", "#FFFFFF", 0.9), ice=mat("ice", "#9FB8D6", 0.12, 0.1), ballast=mat("ballast", "#6E6A70", 0.95),
        rail=mat("rail", "#9AA0AE", 0.3, 0.9), stone=mat("stone", "#7A7E90", 0.92), plaster=mat("plaster", "#E3D7C3", 0.9),
        plank=mat("plank", "#4A3A32", 0.8), oak=mat("oak", "#6B4A36", 0.65), brass=mat("brass", "#B8893E", 0.35, 0.8),
        woodDark=mat("woodDark", "#3B2E2A", 0.7), roof=mat("roof", "#262C4A", 0.6), snow=mat("snow", "#E8EDF6", 0.85),
        bulb=mat("lampBulb", "#FFE7B5", 0.4, emit="#F2B661", strength=1.4), window=mat("trainWindow", "#FFE2A8", 0.5, emit="#F2B661", strength=0.55),
        trainBody=mat("trainBody", "#24305E", 0.45, 0.3), carBody=mat("carBody", "#5A2E36", 0.55, 0.1), coal=mat("coal", "#16151A", 0.95),
        wheel=mat("wheel", "#2A2730", 0.5, 0.6), headlamp=mat("headlamp", "#FFF3D0", 0.3, emit="#FFE6A8", strength=3.0),
    )
    coll = bpy.data.collections.new("valley")
    bpy.context.scene.collection.children.link(coll)
    H, xs = build_terrain(M, coll)
    i0, i1 = build_track(M, coll, H, xs)
    slots, stations = {}, {}
    for k in ("read", "home", "work", "money"):
        slots[k], stations[k] = build_station(M, coll, k, 12)
    slots["also"], stations["also"] = build_station(M, coll, "also", 4)
    p, t, o = frame(STATIONS["interlude"])
    stations["interlude"] = {"p": [round(float(v), 3) for v in p], "t": [round(float(v), 4) for v in t], "o": [round(float(v), 4) for v in o], "s": round(float(CUM[STATIONS["interlude"]]), 2), "top": round(float(p[1]), 3)}
    for o in list(bpy.context.scene.collection.objects):
        if o.type == "MESH":
            coll.objects.link(o)
            bpy.context.scene.collection.objects.unlink(o)
    groups = {}
    for o in [o for o in coll.objects if o.type == "MESH"]:
        groups.setdefault(o.data.materials[0].name, []).append(o)
    merged = [join(v, "valley_" + k) for k, v in groups.items()]
    export(os.path.join(OUT, "valley.glb"), merged)
    for o in merged:
        bpy.data.objects.remove(o)
    roots = build_train(M)
    export(os.path.join(OUT, "train.glb"), roots)
    # trees: away from the track, the lake, the river and the stations
    trees = []
    tries = 0
    while len(trees) < 520 and tries < 40000:
        tries += 1
        x, z = rng.uniform(-HALF + 5, HALF - 5, 2)
        if np.min((PTS[::8, 0] - x) ** 2 + (PTS[::8, 2] - z) ** 2) < 12 ** 2:
            continue
        if np.hypot(x - LAKE[0], z - LAKE[1]) < 26 or river_dist(np.array(x), np.array(z)) < 10:
            continue
        if any(np.hypot(x - s["p"][0], z - s["p"][2]) < 20 for s in stations.values()):
            continue
        trees.append([round(float(x), 2), round(ground_at(H, xs, x, z) - 0.1, 2), round(float(z), 2), round(float(rng.uniform(0, 6.28)), 2), round(float(rng.uniform(0.8, 1.5)), 2)])
    derived = {
        "track": [[round(float(v), 3) for v in PTS[i]] for i in range(0, N, 2)], "len": round(LEN, 2),
        "stations": stations, "slots": slots, "trees": trees, "viaduct": [round(float(CUM[i0]), 1), round(float(CUM[i1]), 1)],
        "lake": [float(LAKE[0]), -0.55, float(LAKE[1])], "cars": [["loco", 0, 8.4], ["tender", 9.2, 5.0], ["carriage", 15.4, 10.0], ["carriage", 26.2, 10.0], ["observation", 36.4, 8.0]],
    }
    json.dump(derived, open(os.path.join(OUT, "derived.json"), "w"), separators=(",", ":"))
    print("len", round(LEN), "stations", {k: v["s"] for k, v in stations.items()}, "trees", len(trees))


if __name__ == "__main__":
    build()
