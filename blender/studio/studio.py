"""The Studio at Night: iteration 3 of the Midnight Poetry Studio 3D world. Built in Blender from code (the Zorix method).

A cutaway of the studio (front wall and front of the roof taken away, like a doll's house):
  the library loft   (Read, reflect & create)  bookcase on the loft, round window, reading chair
  the window         (23:05)                   a tall arched window over the workbench; snow and the moon outside
  the hearth         (Home & family)           fireplace under the loft, mantel and a shelf; Zeno on a cushion
  the workbench      (Work & chats)            the long desk under the window, desk lamp, a shelf to the right
  the counter        (Money & plans)           a cabinet of drawers along the right wall, a shelf above
  by the door        (Also from the studio)    two framed pictures beside the open door; Zetes waits on the porch

Writes:
  out/room.glb      the room (one mesh per material) + the outside (snowy ground, hills, pines)
  out/room_ao.png   ambient occlusion baked in Cycles for the room meshes (one UV atlas), used as soft shadows
  out/derived.json  slots per place (position, facing, scale), named spots, camera hints
Run: /tmp/bpyenv/bin/python blender/studio.py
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

from bkit import export, join, mat, prim, reset, obj_from_bm  # noqa: E402

ROOT = os.path.dirname(HERE)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "out", "studio")
os.makedirs(OUT, exist_ok=True)
random.seed(7)

# three.js axes (x right, y up, z towards the viewer) -> Blender (x, -z, y)
def T(x, y, z):
    return (x, -z, y)


EAVE, PEAK_Y, HW, HD = 5.6, 9.2, 8.0, 4.5   # wall height, ridge height, half width, half depth
LOFT_Y, LOFT_X1, LOFT_Z1 = 3.0, -2.6, 2.4   # loft floor top, its right edge, its front edge
M = {}


def mats():
    M.update(
        plaster=mat("plaster", "#E3D7C3", 0.9), wood=mat("woodDark", "#3B2E2A", 0.7), oak=mat("oak", "#6B4A36", 0.65),
        floor=mat("floor", "#5E4434", 0.72), stone=mat("stone", "#6A6E80", 0.92), roof=mat("roof", "#262C4A", 0.6),
        snow=mat("snow", "#E8EDF6", 0.85), rug=mat("rug", "#2A3157", 0.95), rugB=mat("rugBorder", "#9C7A3E", 0.9),
        uph=mat("upholstery", "#4E5A7A", 0.95), brass=mat("brass", "#B8893E", 0.35, 0.8), soot=mat("soot", "#0E0C10", 1.0),
        ember=mat("ember", "#FF9A4D", 0.8, emit="#FF7A2E", strength=2.2), cushion=mat("cushion", "#7A4A48", 0.95),
        bulb=mat("lampBulb", "#FFE7B5", 0.4, emit="#F2B661", strength=1.8), paper=mat("paper", "#EFE6D4", 0.9),
        mug=mat("mug", "#D9D2C6", 0.4), leaf=mat("leaf", "#2E4A3E", 0.85), pot=mat("pot", "#A4664A", 0.85),
        b1=mat("spine1", "#7A3B3B", 0.8), b2=mat("spine2", "#2F4A5A", 0.8), b3=mat("spine3", "#4E5A3A", 0.8),
        b4=mat("spine4", "#8A6A3A", 0.8), b5=mat("spine5", "#3B3550", 0.8),
    )


def box(m, c, d, rot_y=0.0, name="b", coll=None):
    """An axis box in three.js coords: centre c, size d (x, y, z), turned rot_y about up."""
    return prim("cube", name, M[m], T(*c), (d[0], d[2], d[1]), rot=(0, 0, rot_y), coll=coll)


def cyl(m, c, r, h, seg=16, top=1.0, name="c", coll=None, axis="y", smooth=True):
    rot = {"y": (0, 0, 0), "x": (0, math.pi / 2, 0), "z": (math.pi / 2, 0, 0)}[axis]
    return prim("cyl", name, M[m], T(*c), (r, r, h), rot=rot, seg=seg, top=top, coll=coll, smooth=smooth)


def slab_from_outline(name, m, pts, z0, z1, coll):
    """Extrude an (x, y) outline in three.js between z0 and z1 (a wall seen from the front)."""
    bm = bmesh.new()
    vs = [bm.verts.new(T(x, y, z0)) for x, y in pts]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    nv = [e for e in r["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=nv, vec=Vector(T(0, 0, z1)) - Vector(T(0, 0, z0)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bm(name, bm, M[m], coll, smooth=False)


def cut(target, cutter):
    mod = target.modifiers.new("cut", "BOOLEAN")
    mod.operation, mod.solver, mod.object = "DIFFERENCE", "EXACT", cutter
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter)


# ---------------------------------------------------------------- the shell
WIN = (2.0, 1.0, 4.4, 5.0)   # window: centre x, sill y, width, top of the straight part


def shell(coll):
    # floor slab and stone footing (the cut front shows them, like a doll's house)
    box("floor", (0, -0.25, 0.05), (2 * HW + 0.6, 0.5, 2 * HD + 0.3), name="floor", coll=coll)
    box("stone", (0, -0.85, 0.05), (2 * HW + 0.9, 0.7, 2 * HD + 0.6), name="footing", coll=coll)
    # back wall: a gable, with the arched window and a round window over the loft
    back = slab_from_outline("back", "plaster", [(-HW - 0.3, 0), (HW + 0.3, 0), (HW + 0.3, EAVE), (0, PEAK_Y), (-HW - 0.3, EAVE)], -HD - 0.3, -HD, coll)
    cx, sy, w, ty = WIN
    c1 = box("plaster", (cx, (sy + ty) / 2, -HD), (w, ty - sy, 1.2), name="cutter")
    c2 = cyl("plaster", (cx, ty, -HD), w / 2, 1.2, seg=40, axis="z", name="cutter2")
    cut(back, c1)
    cut(back, c2)
    cut(back, cyl("plaster", (-4.8, 6.35, -HD), 0.45, 1.2, seg=28, axis="z", name="cutter3"))
    # side walls; the right one has the door
    box("plaster", (-HW - 0.15, EAVE / 2, 0.0), (0.3, EAVE, 2 * HD), name="left", coll=coll)
    right = box("plaster", (HW + 0.15, EAVE / 2, 0.0), (0.3, EAVE, 2 * HD), name="right", coll=coll)
    cut(right, box("plaster", (HW + 0.15, 1.35, 1.9), (1.2, 2.7, 1.6), name="doorcut"))
    # skirting and a dado rail: quiet lines that make the walls read as a room
    for z0, z1, x in ((-HD, HD, -HW + 0.02), (-HD, HD, HW - 0.02)):
        box("woodDark" if False else "wood", (x, 0.09, 0), (0.06, 0.18, 2 * HD), name="skirt", coll=coll)
    box("wood", (0, 0.09, -HD + 0.03), (2 * HW, 0.18, 0.06), name="skirtB", coll=coll)
    # roof: two slabs from the eaves to the ridge, snow on top, rafters under
    run = math.hypot(HW + 0.6, PEAK_Y - EAVE + 0.27)
    ang = math.atan2(PEAK_Y - EAVE, HW)
    for s in (-1, 1):
        mx, my = s * (HW + 0.6) / 2, (EAVE - 0.27 + PEAK_Y) / 2 + 0.12
        prim("cube", "roof", M["roof"], T(mx, my, -0.1), (run, 2 * HD + 0.8, 0.26), rot=(0, s * ang, 0), coll=coll)
        prim("cube", "roofsnow", M["snow"], T(mx, my + 0.2, -0.1), (run - 0.2, 2 * HD + 0.7, 0.14), rot=(0, s * ang, 0), coll=coll)
        for k in range(7):
            z = -HD + 0.35 + k * 1.45
            prim("cube", "rafter", M["wood"], T(s * HW / 2, (EAVE + PEAK_Y) / 2 - 0.22, z), (math.hypot(HW, PEAK_Y - EAVE), 0.16, 0.24), rot=(0, s * ang, 0), coll=coll)
    for k in range(4):  # tie beams across the room
        z = -HD + 0.35 + k * 2.9
        box("wood", (0, EAVE + 0.1, z), (2 * HW, 0.24, 0.2), name="tie", coll=coll)
    box("wood", (0, PEAK_Y - 0.35, -0.1), (0.24, 0.3, 2 * HD + 0.4), name="ridge", coll=coll)
    box("wood", (-HW + 0.1, EAVE - 0.1, 0), (0.24, 0.24, 2 * HD), name="plateL", coll=coll)
    box("wood", (HW - 0.1, EAVE - 0.1, 0), (0.24, 0.24, 2 * HD), name="plateR", coll=coll)


def window(coll):
    cx, sy, w, ty = WIN
    z = -HD - 0.15
    fr = "wood"
    box(fr, (cx, sy - 0.05, -HD + 0.12), (w + 0.5, 0.1, 0.6), name="sill", coll=coll)
    for x in (cx - w / 2, cx + w / 2):
        box(fr, (x, (sy + ty) / 2, z), (0.14, ty - sy, 0.36), name="jamb", coll=coll)
    for x in (cx - w / 4, cx + w / 4):
        box(fr, (x, (sy + ty) / 2, z), (0.06, ty - sy, 0.08), name="mullion", coll=coll)
    box(fr, (cx, (sy + ty + w / 2) / 2, z), (0.06, ty - sy + w / 2, 0.08), name="mullion", coll=coll)
    for y in (sy + 1.4, sy + 2.8, ty):
        box(fr, (cx, y, z), (w, 0.06, 0.08), name="transom", coll=coll)
    prim("torus", "arch", M[fr], T(cx, ty, z), (1, 1, 2.2), rot=(math.pi / 2, 0, 0), R=w / 2, r=0.08, s1=48, s2=6, coll=coll)
    prim("torus", "archIn", M[fr], T(cx, ty, z), (1, 1, 1), rot=(math.pi / 2, 0, 0), R=w / 4, r=0.035, s1=32, s2=4, coll=coll)
    # trim the lower half of the torus rings that sits below the straight part (keep the arch only)
    for o in list(coll.objects):
        if o.name.startswith("arch"):
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < ty - 0.02], context="VERTS")
            bm.to_mesh(o.data)
            bm.free()
    prim("torus", "round", M[fr], T(-4.8, 6.35, z), (1, 1, 2.0), rot=(math.pi / 2, 0, 0), R=0.45, r=0.07, s1=32, s2=6, coll=coll)
    box(fr, (-4.8, 6.35, z), (0.9, 0.05, 0.06), name="roundbar", coll=coll)
    box(fr, (-4.8, 6.35, z), (0.05, 0.9, 0.06), name="roundbar2", coll=coll)


def loft(coll):
    x0, x1 = -HW, LOFT_X1
    z0, z1 = -HD, LOFT_Z1
    box("oak", ((x0 + x1) / 2, LOFT_Y - 0.12, (z0 + z1) / 2), (x1 - x0, 0.24, z1 - z0), name="loft", coll=coll)
    for x in (-6.4, -4.9, -3.4):  # joists under the loft (none over the hearth shelf)
        box("wood", (x, LOFT_Y - 0.36, (z0 + z1) / 2), (0.16, 0.24, z1 - z0), name="joist", coll=coll)
    for z in (z1 - 0.12, -0.9):  # posts
        box("wood", (x1 - 0.1, (LOFT_Y - 0.24) / 2, z), (0.2, LOFT_Y - 0.24, 0.2), name="post", coll=coll)
    # railing along the front edge and the right edge (open at the top of the stairs)
    rail_y = LOFT_Y + 0.95
    box("wood", ((x0 + x1) / 2, rail_y, z1 - 0.05), (x1 - x0, 0.08, 0.08), name="rail", coll=coll)
    box("wood", (x1 - 0.05, rail_y, (-1.4 + z1) / 2), (0.08, 0.08, z1 + 1.4), name="rail2", coll=coll)
    x = x0 + 0.2
    while x < x1:
        box("wood", (x, LOFT_Y + 0.47, z1 - 0.05), (0.05, 0.95, 0.05), name="baluster", coll=coll)
        x += 0.32
    z = -1.3
    while z < z1:
        box("wood", (x1 - 0.05, LOFT_Y + 0.47, z), (0.05, 0.95, 0.05), name="baluster", coll=coll)
        z += 0.32
    # stairs up the right side of the loft, rising towards the back
    for i in range(9):
        top = (i + 1) * LOFT_Y / 9
        box("oak", (x1 + 0.45, top / 2, 1.75 - i * 0.5), (0.9, top, 0.5), name="step", coll=coll)
        box("wood", (x1 + 0.45, top - 0.02, 1.75 - i * 0.5 + 0.23), (0.92, 0.05, 0.06), name="nosing", coll=coll)
    # bookcase on the loft, against the back wall
    bx0, bx1, bz = -7.4, -2.9, -HD + 0.02
    for x in (bx0, bx1, (bx0 + bx1) / 2):
        box("oak", (x, LOFT_Y + 1.3, bz + 0.24), (0.08, 2.6, 0.48), name="side", coll=coll)
    for y in (LOFT_Y + 0.05, LOFT_Y + 0.95, LOFT_Y + 1.85, LOFT_Y + 2.6):
        box("oak", ((bx0 + bx1) / 2, y, bz + 0.24), (bx1 - bx0 + 0.08, 0.06, 0.48), name="shelf", coll=coll)
    box("wood", ((bx0 + bx1) / 2, LOFT_Y + 1.3, bz + 0.01), (bx1 - bx0, 2.6, 0.02), name="back", coll=coll)
    # the bottom shelf is the studio's own books (not products), spines out
    x = bx0 + 0.08
    while x < bx1 - 0.12:
        if abs(x - (bx0 + bx1) / 2) < 0.08:
            x += 0.1
            continue
        t, h = 0.05 + random.random() * 0.06, 0.55 + random.random() * 0.28
        lean = 0.0 if random.random() > 0.12 else 0.12
        box(random.choice(["b1", "b2", "b3", "b4", "b5"]), (x + t / 2, LOFT_Y + 0.08 + h / 2, bz + 0.26), (t, h, 0.36), rot_y=0, name="book", coll=coll).rotation_euler[1] = lean
        x += t + 0.008
    # a reading chair, a floor lamp and a small telescope at the round window
    armchair(coll, -6.3, LOFT_Y, 0.6, 0.6)
    cyl("brass", (-7.3, LOFT_Y + 0.02, -1.2), 0.2, 0.04, seg=16, name="lampbase", coll=coll)
    cyl("brass", (-7.3, LOFT_Y + 0.8, -1.2), 0.025, 1.6, seg=8, name="lamppole", coll=coll)
    cyl("paper", (-7.3, LOFT_Y + 1.62, -1.2), 0.26, 0.34, seg=20, top=0.7, name="lampshade", coll=coll)
    for a in (0.0, 2.1, 4.2):  # a telescope at the railing, pointing out at the sky
        prim("cyl", "leg", M["wood"], T(-7.2 + math.cos(a) * 0.3, LOFT_Y + 0.5, 1.6 + math.sin(a) * 0.3), (0.025, 0.025, 1.05), rot=(math.sin(a) * 0.28, -math.cos(a) * 0.28, 0), seg=6, coll=coll)
    prim("cyl", "scope", M["brass"], T(-7.2, LOFT_Y + 1.25, 1.95), (0.08, 0.08, 1.0), rot=(math.radians(-58), 0, 0), seg=14, top=0.7, coll=coll)
    rug(coll, -5.0, LOFT_Y, -0.6, 3.2, 2.4)
    # a brass picture light over the bookcase
    box("brass", (-5.15, LOFT_Y + 2.78, -HD + 0.2), (2.6, 0.06, 0.1), name="plight", coll=coll)
    box("bulb", (-5.15, LOFT_Y + 2.74, -HD + 0.24), (2.4, 0.02, 0.05), name="plightbulb", coll=coll)
    for x in (-6.2, -4.1):
        box("brass", (x, LOFT_Y + 2.7, -HD + 0.1), (0.03, 0.14, 0.2), name="plarm", coll=coll)


def armchair(coll, x, y, z, face):
    def at(lx, ly, lz):
        c, s = math.cos(face), math.sin(face)
        return (x + lx * c + lz * s, y + ly, z - lx * s + lz * c)
    for lx, ly, lz, d in ((0, 0.28, 0, (0.95, 0.36, 0.85)), (0, 0.72, -0.36, (0.95, 0.9, 0.18)), (-0.47, 0.5, 0, (0.16, 0.5, 0.85)), (0.47, 0.5, 0, (0.16, 0.5, 0.85))):
        box("uph", at(lx, ly, lz), d, rot_y=face, name="chair", coll=coll)
    box("cushion", at(0, 0.5, 0.06), (0.74, 0.1, 0.66), rot_y=face, name="seat", coll=coll)
    for lx, lz in ((-0.42, -0.36), (0.42, -0.36), (-0.42, 0.36), (0.42, 0.36)):
        box("wood", at(lx, 0.05, lz), (0.07, 0.1, 0.07), rot_y=face, name="foot", coll=coll)


def rug(coll, x, y, z, w, d):
    box("rugB", (x, y + 0.01, z), (w, 0.02, d), name="rug", coll=coll)
    box("rug", (x, y + 0.02, z), (w - 0.24, 0.02, d - 0.24), name="rugIn", coll=coll)


def hearth(coll):
    x = -HW
    box("stone", (x + 0.3, (LOFT_Y - 0.24) / 2, -0.3), (0.6, LOFT_Y - 0.24, 2.6), name="breast", coll=coll)
    box("soot", (x + 0.61, 0.55, -0.3), (0.04, 0.95, 1.2), name="firebox", coll=coll)
    box("stone", (x + 0.66, 1.07, -0.3), (0.12, 0.12, 1.46), name="lintel", coll=coll)
    for z in (-0.95, 0.35):
        box("stone", (x + 0.66, 0.53, z), (0.12, 1.06, 0.14), name="jambs", coll=coll)
    box("stone", (x + 0.95, 0.03, -0.3), (0.9, 0.06, 2.2), name="apron", coll=coll)
    # logs and embers in the fire
    for i, (dz, a) in enumerate(((-0.25, 0.3), (0.05, -0.25), (-0.1, 1.4))):
        prim("cyl", "log", M["oak"], T(x + 0.45, 0.16 + (i == 2) * 0.12, -0.3 + dz), (0.07, 0.07, 0.7), rot=(math.pi / 2, 0, a), seg=8, coll=coll)
    for k in range(7):
        prim("sphere", "ember", M["ember"], T(x + 0.42 + random.random() * 0.12, 0.12, -0.6 + k * 0.1), (0.05, 0.05, 0.03), u=8, v=5, coll=coll)
    box("oak", (x + 0.78, 1.42, -0.3), (0.56, 0.1, 2.9), name="mantel", coll=coll)
    box("oak", (x + 0.7, 2.22, -0.3), (0.3, 0.06, 2.4), name="hshelf", coll=coll)
    for z in (-1.35, 0.75):
        box("wood", (x + 0.66, 2.12, z), (0.06, 0.16, 0.04), name="bracket", coll=coll)
    rug(coll, x + 2.4, 0, 0.3, 2.6, 3.4)
    armchair(coll, -5.3, 0, -2.6, -1.1)
    box("oak", (-4.45, 0.3, -3.5), (0.5, 0.6, 0.5), name="sidetable", coll=coll)
    cyl("mug", (-4.4, 0.66, -3.45), 0.055, 0.11, seg=12, name="cup", coll=coll)
    prim("sphere", "cushionZ", M["cushion"], T(-5.95, 0.1, 0.45), (0.42, 0.42, 0.12), u=20, v=10, coll=coll)


def workbench(coll):
    cx, sy, w, _ = WIN
    x0, x1, z0, z1 = cx - w / 2 - 0.25, cx + w / 2 + 0.25, -HD + 0.05, -HD + 1.0
    box("oak", ((x0 + x1) / 2, 0.85, (z0 + z1) / 2), (x1 - x0, 0.07, z1 - z0), name="desk", coll=coll)
    box("oak", ((x0 + x1) / 2, 0.74, z1 - 0.05), (x1 - x0 - 0.1, 0.16, 0.04), name="apron", coll=coll)
    for x in (x0 + 0.08, x1 - 0.08):
        for z in (z0 + 0.08, z1 - 0.08):
            box("wood", (x, 0.41, z), (0.08, 0.82, 0.08), name="dleg", coll=coll)
    # desk lamp: clamped at the back left, its arm reaching over the bench
    base = Vector((x0 + 0.25, 0.89, z0 + 0.25))
    elbow = base + Vector((0.15, 0.75, 0.25))
    head = elbow + Vector((0.45, 0.05, 0.3))
    for a, b in ((base, elbow), (elbow, head)):
        d = b - a
        o = prim("cyl", "arm", M["brass"], (0, 0, 0), (0.018, 0.018, d.length), seg=6)
        q = Vector((0, 0, 1)).rotation_difference(Vector(T(*d)).normalized())
        for v in o.data.vertices:
            v.co = Vector(T(*((a + b) / 2))) + q @ v.co
    cyl("brass", (base.x, base.y + 0.02, base.z), 0.1, 0.04, seg=14, name="lbase", coll=coll)
    sh = prim("cyl", "shade", M["brass"], T(head.x, head.y - 0.05, head.z), (0.13, 0.13, 0.2), rot=(0, 0, 0), seg=18, top=0.35, coll=coll)
    for v in sh.data.vertices:  # open the shade downward: flip so the wide end faces down
        v.co.z = 2 * (head.y - 0.05) - v.co.z
    prim("sphere", "bulb", M["bulb"], T(head.x, head.y - 0.14, head.z), (0.06, 0.06, 0.05), u=10, v=6, coll=coll)
    # a mug with tea on the sill, and a stool pushed aside
    cyl("mug", (cx - w / 2 + 0.25, sy + 0.08, -HD + 0.2), 0.06, 0.13, seg=14, name="mug", coll=coll)
    cyl("oak", (x1 + 0.7, 0.62, -2.9), 0.24, 0.06, seg=18, name="stooltop", coll=coll)
    for a in (0.4, 2.5, 4.6):
        box("wood", (x1 + 0.7 + math.cos(a) * 0.15, 0.3, -2.9 + math.sin(a) * 0.15), (0.05, 0.6, 0.05), name="sleg", coll=coll)
    # a shelf on the wall to the right of the window
    box("oak", (x1 + 1.25, 2.05, -HD + 0.18), (2.1, 0.06, 0.34), name="wshelf", coll=coll)
    for x in (x1 + 0.35, x1 + 2.15):
        box("wood", (x, 1.95, -HD + 0.1), (0.05, 0.16, 0.18), name="wbracket", coll=coll)
    # a pendant lamp over the middle of the room
    box("wood", (2.6, (EAVE + 4.25) / 2, -0.4), (0.02, EAVE - 4.25, 0.02), name="cord", coll=coll)
    cyl("brass", (2.6, 4.2, -0.4), 0.32, 0.2, seg=24, top=0.25, name="pendant", coll=coll)
    prim("sphere", "pbulb", M["bulb"], T(2.6, 4.08, -0.4), (0.09, 0.09, 0.07), u=10, v=6, coll=coll)


def counter(coll):
    x0, x1, z0, z1 = HW - 0.82, HW - 0.02, -HD + 0.35, 0.35
    box("oak", ((x0 + x1) / 2, 0.47, (z0 + z1) / 2), (x1 - x0, 0.94, z1 - z0), name="cab", coll=coll)
    box("oak", ((x0 + x1) / 2 - 0.05, 0.99, (z0 + z1) / 2), (x1 - x0 + 0.12, 0.08, z1 - z0 + 0.1), name="top", coll=coll)
    n = 6
    for i in range(n):  # drawers with brass pulls
        z = z0 + (i + 0.5) * (z1 - z0) / n
        for y in (0.28, 0.7):
            box("wood", (x0 - 0.01, y, z), (0.03, 0.34, (z1 - z0) / n - 0.06), name="drawer", coll=coll)
            box("brass", (x0 - 0.04, y, z), (0.03, 0.03, 0.16), name="pull", coll=coll)
    box("oak", (HW - 0.17, 2.05, (z0 + z1) / 2), (0.34, 0.06, z1 - z0 - 0.4), name="cshelf", coll=coll)
    for z in (z0 + 0.4, z1 - 0.4):
        box("wood", (HW - 0.08, 1.95, z), (0.16, 0.16, 0.05), name="cbracket", coll=coll)
    # a wall sconce over the counter
    box("brass", (HW - 0.03, 2.85, (z0 + z1) / 2), (0.04, 0.3, 0.16), name="sconceplate", coll=coll)
    box("brass", (HW - 0.14, 2.85, (z0 + z1) / 2), (0.22, 0.03, 0.03), name="sconcearm", coll=coll)
    cyl("paper", (HW - 0.26, 2.85, (z0 + z1) / 2), 0.11, 0.2, seg=16, top=0.75, name="sconceshade", coll=coll)
    prim("sphere", "sbulb", M["bulb"], T(HW - 0.26, 2.8, (z0 + z1) / 2), (0.05, 0.05, 0.05), u=8, v=6, coll=coll)


def door_and_porch(coll):
    # door frame and two leaves swung open onto the porch
    for z in (1.08, 2.72):
        box("wood", (HW + 0.15, 1.38, z), (0.38, 2.76, 0.1), name="dframe", coll=coll)
    box("wood", (HW + 0.15, 2.76, 1.9), (0.38, 0.12, 1.76), name="dhead", coll=coll)
    for s, z in ((-1, 1.15), (1, 2.65)):
        box("oak", (HW + 0.7, 1.32, z + s * 0.02), (0.75, 2.56, 0.06), rot_y=0, name="leaf", coll=coll).rotation_euler[2] = s * 0.25
    # porch deck, steps and a lantern post
    box("oak", (HW + 1.95, -0.08, 1.95), (3.3, 0.16, 4.9), name="deck", coll=coll)
    for z in (-0.4, 4.3):
        for x in (HW + 0.6, HW + 3.4):
            box("wood", (x, -0.45, z), (0.16, 0.7, 0.16), name="pile", coll=coll)
    for i in range(3):
        box("oak", (HW + 3.75 + i * 0.32, -0.24 - i * 0.16, 1.95), (0.34, 0.1, 1.6), name="pstep", coll=coll)
    cyl("wood", (HW + 3.3, 0.9, 0.0), 0.06, 1.8, seg=8, name="lpost", coll=coll)
    box("bulb", (HW + 3.3, 1.92, 0.0), (0.2, 0.28, 0.2), name="plantern", coll=coll)
    box("roof", (HW + 3.3, 2.12, 0.0), (0.28, 0.08, 0.28), name="plcap", coll=coll)


def decor(coll):
    # a tall plant by the door, and a coat hook rail
    cyl("pot", (HW - 0.6, 0.3, 0.75), 0.28, 0.6, seg=16, top=0.8, name="bigpot", coll=coll)
    for k in range(9):
        a = k * 2.4
        prim("sphere", "leafb", M["leaf"], T(HW - 0.6 + math.cos(a) * 0.25, 1.0 + k * 0.12, 0.75 + math.sin(a) * 0.25), (0.28, 0.12, 0.2), rot=(0.4, 0.3, a), u=10, v=6, coll=coll)
    cyl("wood", (HW - 0.6, 0.85, 0.75), 0.03, 1.1, seg=6, name="stem", coll=coll)


def outside(coll):
    """Snowy ground with soft hills and pines. Not part of the baked room."""
    bm = bmesh.new()
    S, R = 4.0, 30
    vs = {}
    for j in range(-R, R + 1):
        for i in range(-R, R + 1):
            x, z = i * S, j * S
            d = max(0.0, math.hypot(x * 0.8, z - 10 if z < 0 else z * 0.45) - 22)
            h = -0.62 + (d ** 1.35) * 0.06 * (0.7 + 0.6 * math.sin(x * 0.05 + 1) * math.cos(z * 0.04))
            vs[(i, j)] = bm.verts.new(T(x, min(h, 26), z))
    for j in range(-R, R):
        for i in range(-R, R):
            bm.faces.new((vs[(i, j)], vs[(i, j + 1)], vs[(i + 1, j + 1)], vs[(i + 1, j)]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    obj_from_bm("ground", bm, M["snow"], coll, smooth=True)
    green, snowm, bark = mat("pine", "#24403D", 0.9), M["snow"], M["oak"]
    n = 0
    while n < 70:
        x, z = random.uniform(-90, 90), random.uniform(-110, 40)
        if abs(x) < 16 and -12 < z < 14:
            continue
        if z > 14 and abs(x) < 50:  # keep the view in front of the house open
            continue
        s = 1.4 + random.random() * 1.6
        d = max(0.0, math.hypot(x * 0.8, z - 10 if z < 0 else z * 0.45) - 22)
        y = -0.62 + (d ** 1.35) * 0.06 * (0.7 + 0.6 * math.sin(x * 0.05 + 1) * math.cos(z * 0.04)) - 0.1
        prim("cyl", "trunk", bark, T(x, y + 0.35 * s, z), (0.12 * s, 0.12 * s, 0.7 * s), seg=6, coll=coll)
        for rr, hh, z0 in ((1.0, 1.4, 0.5), (0.78, 1.2, 1.25), (0.52, 1.0, 1.95)):
            prim("cyl", "tier", green, T(x, y + (z0 + hh / 2) * s, z), (rr * s, rr * s, hh * s), seg=7, top=0.0, smooth=False, coll=coll)
            prim("cyl", "cap", snowm, T(x, y + (z0 + hh * 0.72) * s, z), (rr * 0.5 * s, rr * 0.5 * s, hh * 0.45 * s), seg=7, top=0.0, smooth=False, coll=coll)
        n += 1


# ---------------------------------------------------------------- slots per place
def slots():
    S = {}
    bx0, bx1 = -7.4, -2.9
    mid = (bx0 + bx1) / 2
    xs = [bx0 + 0.42 + k * 0.7 for k in range(3)] + [mid + 0.42 + k * 0.7 for k in range(3)]
    rows = [LOFT_Y + 1.85 + 0.03, LOFT_Y + 0.95 + 0.03]
    read = [(x, rows[0]) for x in xs] + [(x, rows[1]) for x in xs]
    order = [1, 4, 2, 3, 0, 5, 7, 10, 8, 9, 6, 11]  # fill from the middle outwards, top row first
    S["read"] = [{"x": round(read[i][0], 3), "y": round(read[i][1], 3), "z": -HD + 0.3, "face": 0.0, "s": 1.15} for i in order]
    x = -HW + 0.78
    mantel = [{"x": x, "y": 1.47, "z": round(-1.6 + k * 0.52, 3), "face": round(math.pi / 2, 4), "s": 0.85} for k in range(6)]
    shelf = [{"x": -HW + 0.7, "y": 2.25, "z": round(-1.25 + k * 0.48, 3), "face": round(math.pi / 2, 4), "s": 0.7} for k in range(5)]
    S["home"] = [mantel[i] for i in (2, 3, 1, 4, 0, 5)] + [shelf[2], shelf[1], shelf[3], shelf[0], shelf[4]]
    cx, sy, w, _ = WIN
    desk = [{"x": round(cx - w / 2 + 0.5 + k * 0.58, 3), "y": 0.885, "z": -HD + 0.55, "face": 0.0, "s": 1.0} for k in range(8)]
    wsh = [{"x": round(cx + w / 2 + 0.6 + k * 0.62, 3), "y": 2.08, "z": -HD + 0.2, "face": 0.0, "s": 0.8} for k in range(3)]
    S["work"] = [desk[i] for i in (3, 4, 2, 5, 1, 6, 0, 7)] + wsh
    cz0, cz1 = -HD + 0.35, 0.35
    ctr = [{"x": HW - 0.42, "y": 1.03, "z": round(cz0 + 0.35 + k * 0.56, 3), "face": round(-math.pi / 2, 4), "s": 1.0} for k in range(8)]
    csh = [{"x": HW - 0.2, "y": 2.08, "z": round(cz0 + 0.9 + k * 0.85, 3), "face": round(-math.pi / 2, 4), "s": 0.8} for k in range(4)]
    S["money"] = [ctr[i] for i in (3, 4, 2, 5, 1, 6, 0, 7)] + csh
    S["also"] = [{"x": HW - 0.05, "y": y, "z": z, "face": round(-math.pi / 2, 4), "s": 1.0, "wall": True} for y, z in ((1.95, 3.25), (1.95, 4.05), (1.05, 3.25), (1.05, 4.05))]
    return S


def build():
    reset()
    mats()
    room = bpy.data.collections.new("room")
    bpy.context.scene.collection.children.link(room)
    shell(room)
    window(room)
    loft(room)
    hearth(room)
    workbench(room)
    counter(room)
    door_and_porch(room)
    decor(room)
    # stray objects created in the scene collection go into the room
    for o in list(bpy.context.scene.collection.objects):
        if o.type == "MESH":
            room.objects.link(o)
            bpy.context.scene.collection.objects.unlink(o)
    roomobj = bake_ao(room)
    outer = bpy.data.collections.new("outside")
    bpy.context.scene.collection.children.link(outer)
    outside(outer)
    merged = split_by_material(roomobj, "room") + merge_outside(outer)
    export(os.path.join(OUT, "room.glb"), merged)
    cx, sy, w, ty = WIN
    derived = {
        "slots": slots(),
        "spots": {
            "zeno": [-5.95, 0.2, 0.45], "zetesPorch": [HW + 4.5, -0.62, 3.7], "shelfLight": [-5.15, LOFT_Y + 2.55, -HD + 0.6], "sconce": [HW - 0.3, 2.72, -1.9], "hearth": [-HW + 0.5, 0.4, -0.3],
            "desklamp": [cx - w / 2 + 0.6, 1.65, -HD + 0.85], "pendant": [2.6, 3.95, -0.4], "window": [cx, 3.2, -HD],
            "porchLantern": [HW + 3.3, 1.92, 0.0], "loftLamp": [-7.3, LOFT_Y + 1.6, -1.2], "door": [HW, 1.3, 1.9],
        },
        "places": {
            "read": {"name": "The library loft", "group": "Read, reflect & create", "object": "book", "at": [-5.15, LOFT_Y + 1.7, -HD + 0.3]},
            "home": {"name": "The hearth", "group": "Home & family", "object": "clock", "at": [-HW + 0.8, 1.6, -0.3]},
            "work": {"name": "The workbench", "group": "Work & chats", "object": "radio", "at": [cx, 1.1, -HD + 0.55]},
            "money": {"name": "The counter", "group": "Money & plans", "object": "lamp", "at": [HW - 0.42, 1.2, -1.75]},
        },
        "room": {"hw": HW, "hd": HD, "eave": EAVE, "peak": PEAK_Y, "loft": LOFT_Y},
    }
    json.dump(derived, open(os.path.join(OUT, "derived.json"), "w"), separators=(",", ":"))
    print("slots", {k: len(v) for k, v in derived["slots"].items()})


def bake_ao(coll):
    """Join the room, give it one UV atlas, and bake ambient occlusion into it (soft contact shadows)."""
    objs = [o for o in coll.objects if o.type == "MESH"]
    for o in objs:
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
    room = join(objs, "room")
    bpy.ops.object.select_all(action="DESELECT")
    room.select_set(True)
    bpy.context.view_layer.objects.active = room
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 40
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.light_settings.distance = 1.1
    img = bpy.data.images.new("room_ao", 1024, 1024, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color"
    for m in room.data.materials:
        nt = m.node_tree
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = img
        nt.nodes.active = n
    bpy.ops.object.bake(type="AO", margin=6, use_clear=True)
    img.filepath_raw = os.path.join(OUT, "room_ao.png")
    img.file_format = "PNG"
    img.save()
    for m in room.data.materials:  # take the bake node out again, so the exporter doesn't embed the image
        nt = m.node_tree
        for n in [n for n in nt.nodes if n.type == "TEX_IMAGE"]:
            nt.nodes.remove(n)
    print("baked AO, faces", len(room.data.polygons))
    return room


def split_by_material(o, prefix):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.separate(type="MATERIAL")
    bpy.ops.object.mode_set(mode="OBJECT")
    out = []
    for p in [x for x in bpy.data.objects if x.type == "MESH" and (x == o or x.name.startswith(o.name + "."))]:
        used = {pp.material_index for pp in p.data.polygons}
        keep = [p.data.materials[i] for i in sorted(used)]
        p.data.materials.clear()
        for m in keep:
            p.data.materials.append(m)
        for pp in p.data.polygons:
            pp.material_index = 0
        p.name = p.data.name = f"{prefix}_{keep[0].name}"
        out.append(p)
    return out


def merge_outside(coll):
    groups = {}
    for o in [o for o in coll.objects if o.type == "MESH"]:
        groups.setdefault(o.data.materials[0].name, []).append(o)
    return [join(os_, f"out_{m}") for m, os_ in groups.items()]


if __name__ == "__main__":
    build()
