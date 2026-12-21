"""The Studio at Night: the objects the page places per app, built once in Blender.

Every object is an empty named obj_<style> with children:
  *_shell   the object itself (several materials)
  *_accent  the part that glows in the app's colour at night (gilt band, lit globe, orb, dial, lampshade...)
  *_sign    a square (or disc) with UVs 0..1: the page puts the app's logo on it
  *_cloth   (book, frame) a part painted in the app's colour, no glow
  *_glass   (jar) see-through glass
Front faces three.js +z (Blender -y). Base at y = 0, about 0.45 m wide and at most 0.55 m tall, so any object
fits any slot. Also: slot_empty (an unlit tealight for an open slot).
Run: /tmp/bpyenv/bin/python blender/objects_kit.py
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "shared"))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

from bkit import export, join, mat, obj_from_bm, prim, reset  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "out", "shared")
M = {}


def T(x, y, z):
    return (x, -z, y)


def mats():
    M.update(accent=mat("accent", "#FFFFFF", 0.4, emit="#F2B661", strength=1.6), sign=mat("sign", "#FFFFFF", 0.6),
             cloth=mat("accentCloth", "#FFFFFF", 0.75), brass=mat("brass", "#B8893E", 0.35, 0.8), oak=mat("oak", "#6B4A36", 0.65),
             wood=mat("woodDark", "#3B2E2A", 0.7), paper=mat("paper", "#EFE6D4", 0.9), glass=mat("glass", "#CFE0EA", 0.08),
             pot=mat("pot", "#A4664A", 0.85), leaf=mat("leaf", "#2E4A3E", 0.85), wax=mat("wax", "#F3EDE2", 0.6), wick=mat("wick", "#1A1716", 0.9))


def box(m, c, d, name="b"):
    return prim("cube", name, M[m], T(*c), (d[0], d[2], d[1]))


def cyl(m, c, r, h, seg=20, top=1.0, axis="y", name="c", smooth=True):
    rot = {"y": (0, 0, 0), "x": (0, math.pi / 2, 0), "z": (math.pi / 2, 0, 0)}[axis]
    return prim("cyl", name, M[m], T(*c), (r, r, h), rot=rot, seg=seg, top=top, smooth=smooth)


def sphere(m, c, r, name="s", u=20, v=12):
    rr = r if isinstance(r, tuple) else (r, r, r)
    return prim("sphere", name, M[m], T(*c), (rr[0], rr[2], rr[1]), u=u, v=v)


def sign(c, w, h, disc=False):
    """A logo surface facing +z with UVs 0..1 (square, or a disc whose UVs map the square onto it)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    if disc:
        n = 32
        ctr = bm.verts.new(T(*c))
        ring = [bm.verts.new(T(c[0] + math.cos(a) * w / 2, c[1] + math.sin(a) * h / 2, c[2])) for a in (2 * math.pi * i / n for i in range(n))]
        for i in range(n):
            f = bm.faces.new((ctr, ring[i], ring[(i + 1) % n]))
            for lp in f.loops:
                p = lp.vert.co
                lp[uv].uv = ((p.x - c[0]) / w + 0.5, (p.z - c[1]) / h + 0.5)
    else:
        v = [bm.verts.new(T(c[0] + dx * w / 2, c[1] + dy * h / 2, c[2])) for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        f = bm.faces.new(v)
        for lp, co in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
            lp[uv].uv = co
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.y > 0:  # face Blender -y (three +z)
            f.normal_flip()
    return obj_from_bm("sign", bm, M["sign"], smooth=False)


def tilt(objs, deg, pivot=(0, 0, 0)):
    """Lean objects back by deg about the x axis through pivot (three coords)."""
    R = Matrix.Translation(Vector(T(*pivot))) @ Matrix.Rotation(math.radians(-deg), 4, "X") @ Matrix.Translation(-Vector(T(*pivot)))
    for o in objs:
        for v in o.data.vertices:
            v.co = R @ v.co


def finish(name, shell, accent, sgn, cloth=None, glass=None):
    r = bpy.data.objects.new("obj_" + name, None)
    bpy.context.scene.collection.objects.link(r)
    out = [join(shell, name + "_shell"), join(accent, name + "_accent")]
    sgn.name = name + "_sign"
    out.append(sgn)
    if cloth:
        out.append(join(cloth, name + "_cloth"))
    if glass:
        out.append(join(glass, name + "_glass"))
    for o in out:
        o.parent = r
    return r


def stand_card(x, y, z, w):
    """A small card leaning on a brass foot, with the logo: for objects too round for a label."""
    card = [box("woodDark" if False else "wood", (x, y + w / 2 + 0.02, z - 0.012), (w + 0.03, w + 0.03, 0.016), "card"),
            box("brass", (x, 0.012, z + 0.02), (w * 0.8, 0.024, 0.06), "foot")]
    s = sign((x, y + w / 2 + 0.02, z), w, w)
    tilt(card[:1] + [s], 14, (x, 0.02, z))
    return card, s


def book():
    cw, ch, d = 0.36, 0.48, 0.055
    cover = [box("cloth", (0, ch / 2 + 0.03, 0.0), (cw, ch, d), "cover")]
    shell = [box("paper", (0.005, ch / 2 + 0.03, -0.03), (cw - 0.03, ch - 0.03, 0.05), "pages"),
             box("wood", (-cw / 2 + 0.012, ch / 2 + 0.03, -0.012), (0.03, ch + 0.004, d + 0.03), "spine")]
    acc = [box("accent", (0, 0.03 + ch - 0.045, d / 2 + 0.002), (cw - 0.06, 0.012, 0.004), "gilt"),
           box("accent", (0, 0.03 + 0.045, d / 2 + 0.002), (cw - 0.06, 0.012, 0.004), "gilt2")]
    s = sign((0.0, 0.03 + ch * 0.55, d / 2 + 0.004), 0.24, 0.24)
    tilt(cover + shell + acc + [s], 12, (0, 0.03, 0))
    shell += [box("oak", (0, 0.015, 0.06), (0.42, 0.03, 0.2), "standbase"), box("oak", (0, 0.05, 0.135), (0.42, 0.05, 0.02), "lip")]
    return finish("book", shell, acc, s, cloth=cover)


def globe():
    shell = [cyl("wood", (0, 0.02, 0), 0.12, 0.04, seg=24, name="gbase"), cyl("brass", (0, 0.08, 0), 0.018, 0.1, seg=8, name="gstem")]
    ring = prim("torus", "meridian", M["brass"], T(0, 0.31, 0), (1, 1, 1), rot=(0, math.radians(23), 0), R=0.19, r=0.008, s1=40, s2=5)
    shell.append(ring)
    acc = [sphere("accent", (0, 0.31, 0), 0.17, "globe", 28, 16)]
    card, s = stand_card(0.0, 0.0, 0.19, 0.15)
    tilt(card + [s], 0)
    return finish("globe", shell + card, acc, s)


def jar():
    glass = [cyl("glass", (0, 0.17, 0), 0.13, 0.3, seg=28, name="jar")]
    shell = [cyl("brass", (0, 0.335, 0), 0.118, 0.04, seg=28, name="lid"), cyl("brass", (0, 0.365, 0), 0.03, 0.03, seg=10, name="knob"),
             cyl("wood", (0, 0.012, 0), 0.14, 0.024, seg=28, name="jbase")]
    acc = [sphere("accent", (0, 0.17, 0), 0.075, "orb", 20, 12)]
    for a in range(5):  # a few sparks floating round the orb
        acc.append(sphere("accent", (math.cos(a * 1.3) * 0.08, 0.1 + a * 0.035, math.sin(a * 1.3) * 0.08), 0.012, "spark", 8, 5))
    shell.append(box("paper", (0, 0.13, 0.129), (0.17, 0.17, 0.004), "label"))
    s = sign((0, 0.13, 0.133), 0.15, 0.15)
    return finish("jar", shell, acc, s, glass=glass)


def radio():
    w, h, d = 0.46, 0.28, 0.2
    shell = [box("oak", (0, h / 2 + 0.03, 0), (w, h, d), "rbody"), box("wood", (0, h + 0.04, 0), (w + 0.02, 0.025, d + 0.02), "rtop"),
             box("wood", (0, 0.035, 0), (w + 0.02, 0.02, d + 0.02), "rbot")]
    for x in (-0.19, 0.19):
        shell.append(box("wood", (x, 0.012, 0.06), (0.05, 0.024, 0.05), "foot"))
    shell.append(box("wood", (-0.07, 0.17, d / 2 + 0.002), (0.23, 0.23, 0.006), "grillframe"))
    s = sign((-0.07, 0.17, d / 2 + 0.006), 0.2, 0.2)
    acc = [box("accent", (0.15, 0.24, d / 2 + 0.003), (0.13, 0.045, 0.006), "dial")]
    for y in (0.15, 0.08):
        shell.append(cyl("brass", (0.15, y, d / 2 + 0.015), 0.024, 0.03, seg=14, axis="z", name="knob"))
    return finish("radio", shell, acc, s)


def clock():
    w, h, d = 0.32, 0.3, 0.16
    shell = [box("wood", (0, h / 2 + 0.03, 0), (w, h, d), "case"), cyl("wood", (0, h + 0.03, 0), w / 2, d, seg=32, axis="z", name="arch"),
             box("oak", (0, 0.015, 0), (w + 0.06, 0.03, d + 0.04), "plinth")]
    for v in shell[1].data.vertices:  # keep the top half of the arch
        if v.co.z < h + 0.03:
            v.co.z = h + 0.03
    shell.append(prim("torus", "bezel", M["brass"], T(0, 0.27, d / 2 + 0.006), (1, 1, 1), rot=(math.pi / 2, 0, 0), R=0.118, r=0.01, s1=36, s2=5))
    shell.append(cyl("paper", (0, 0.27, d / 2 + 0.001), 0.115, 0.004, seg=32, axis="z", name="faceback"))
    s = sign((0, 0.27, d / 2 + 0.005), 0.21, 0.21, disc=True)
    acc = [box("accent", (0, 0.09, d / 2 + 0.002), (0.1, 0.07, 0.004), "pendwin")]
    return finish("clock", shell, acc, s)


def plant():
    shell = [cyl("pot", (0, 0.1, 0), 0.115, 0.2, seg=24, top=1.18, name="pot"), cyl("wood", (0, 0.205, 0), 0.125, 0.015, seg=24, name="soil")]
    for k in range(8):
        a = k * 2.39996
        r = 0.05 + (k % 3) * 0.03
        lf = sphere("leaf", (math.cos(a) * r, 0.3 + (k % 4) * 0.05, math.sin(a) * r * 0.7 - 0.01), (0.09, 0.025, 0.05), "leaf", 12, 6)
        R = Matrix.Translation(Vector(T(math.cos(a) * r, 0.3 + (k % 4) * 0.05, math.sin(a) * r * 0.7 - 0.01))) @ Matrix.Rotation(-a, 4, "Z") @ Matrix.Rotation(0.5, 4, "Y") @ Matrix.Translation(-Vector(T(math.cos(a) * r, 0.3 + (k % 4) * 0.05, math.sin(a) * r * 0.7 - 0.01)))
        for v in lf.data.vertices:
            v.co = R @ v.co
        shell.append(lf)
    shell.append(cyl("leaf", (0, 0.26, 0), 0.008, 0.12, seg=6, name="stem"))
    acc = [sphere("accent", (math.cos(k * 1.9) * 0.1, 0.36 + (k % 3) * 0.05, math.sin(k * 1.9) * 0.07), 0.022, "bud", 10, 6) for k in range(5)]
    shell.append(box("paper", (0, 0.1, 0.128), (0.13, 0.12, 0.004), "label"))
    s = sign((0, 0.1, 0.132), 0.105, 0.105)
    return finish("plant", shell, acc, s)


def frame():
    W = 0.42
    shell = [box("wood", (0, W / 2 + 0.03, 0), (W, W, 0.035), "frame"), box("wood", (0, 0.2, -0.12), (0.03, 0.4, 0.03), "easel")]
    tilt(shell[1:], 25, (0, 0.0, -0.12))
    cloth = [box("cloth", (0, W / 2 + 0.03, 0.019), (W - 0.06, W - 0.06, 0.004), "mat")]
    s = sign((0, W / 2 + 0.03, 0.023), 0.27, 0.27)
    shell += [box("brass", (0, W + 0.06, 0.03), (0.02, 0.06, 0.06), "lightarm")]
    acc = [box("accent", (0, W + 0.09, 0.07), (0.24, 0.025, 0.035), "picturelight")]
    tilt(shell[:1] + cloth + [s] + shell[2:] + acc, 6, (0, 0.03, 0))
    return finish("frame", shell, acc, s, cloth=cloth)


def lamp():
    shell = [cyl("oak", (0, 0.025, 0), 0.1, 0.05, seg=24, name="lbase"), cyl("brass", (0, 0.18, 0), 0.014, 0.26, seg=8, name="lstem")]
    acc = [cyl("accent", (0, 0.38, 0), 0.17, 0.17, seg=28, top=0.62, name="shade")]
    card, s = stand_card(0.0, 0.0, 0.14, 0.13)
    return finish("lamp", shell + card, acc, s)


def empty_slot():
    r = bpy.data.objects.new("slot_empty", None)
    bpy.context.scene.collection.objects.link(r)
    o = join([cyl("glass", (0, 0.035, 0), 0.045, 0.07, seg=16, name="cup"), cyl("wax", (0, 0.03, 0), 0.038, 0.05, seg=16, name="wax"),
              cyl("wick", (0, 0.065, 0), 0.004, 0.02, seg=4, name="wick")], "slot_tealight")
    o.parent = r
    return r


def build():
    reset()
    mats()
    roots = [book(), globe(), jar(), radio(), clock(), plant(), frame(), lamp(), empty_slot()]
    export(os.path.join(OUT, "objects.glb"), roots)


if __name__ == "__main__":
    build()
