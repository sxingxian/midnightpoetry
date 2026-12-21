"""Lantern Valley kit: the pieces the page places per product, built once in Blender.

Every building style is an empty named style_<name> with children:
  *_shell   the building (several materials)
  *_accent  windows, door and lamp: the page gives it the product's accent and makes it glow at night
  *_sign    a square with UVs 0..1: the page puts the product's logo on it
  *_cloth   (shop, teahouse) awnings and banners: the page tints them with the accent, no glow
Front faces Blender -y (three.js +z). Footprint about 3.5 x 3.5 m, so any style fits any plot.
Also: pad (a plot's ring), plot_empty (an unlit lantern), stone (a floating islet for the summit plots),
pine and river_lantern (single-mesh, single-material, for InstancedMesh).
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Vector  # noqa: E402

from bkit import export, join, mat, obj_from_bm, prim, reset, rgb, island  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "out", "shared")
M = {}


def mats():
    M.update(plaster=mat("plaster", "#E6DCCB", 0.85), wood=mat("woodDark", "#3B2E2A", 0.7), roof=mat("roof", "#262C4A", 0.6),
             snow=mat("snow", "#E8EDF6", 0.85), stone=mat("stone", "#5A6078", 0.9), brass=mat("brass", "#B8893E", 0.35, 0.8),
             accent=mat("accent", "#FFFFFF", 0.4, emit="#F2B661", strength=1.6), sign=mat("sign", "#FFFFFF", 0.6),
             cloth=mat("accentCloth", "#FFFFFF", 0.8), dome=mat("dome", "#C9CEDC", 0.35, 0.6),
             glass=mat("glassHouse", "#BFD8E8", 0.15), plank=mat("plank", "#7A5A42", 0.85), brick=mat("brick", "#7B5A52", 0.9))


def root(name):
    r = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(r)
    return r


def sign_quad(x, y, z, w, h, facing_y=-1):
    sb = bmesh.new()
    uv = sb.loops.layers.uv.new("UVMap")
    v = [sb.verts.new(p) for p in ((x - w / 2, y, z - h / 2), (x + w / 2, y, z - h / 2), (x + w / 2, y, z + h / 2), (x - w / 2, y, z + h / 2))]
    f = sb.faces.new(v)
    for loop, co in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uv].uv = co
    return obj_from_bm("sign", sb, M["sign"], smooth=False)


def post_sign(parts):
    """The standard sign: a post at the front right with a square board."""
    parts.append(prim("cyl", "spost", M["wood"], (1.85, -2.0, 0.95), (0.07, 0.07, 1.9), seg=8))
    parts.append(prim("cube", "sback", M["wood"], (1.85, -1.98, 1.85), (1.14, 0.08, 1.14)))
    return sign_quad(1.85, -2.03, 1.85, 1.0, 1.0)


def gable(parts, w, d, h0, rise, over=0.2):
    for s in (-1, 1):
        ang = math.atan2(rise, d / 2)
        ln = math.hypot(rise, d / 2) + over
        parts.append(prim("cube", "roof", M["roof"], (0, s * d / 4, h0 + rise / 2), (w + 2 * over, ln, 0.14), rot=(-s * ang, 0, 0)))
        parts.append(prim("cube", "snow", M["snow"], (0, s * d / 4 - s * 0.02, h0 + rise / 2 + 0.1), (w + over, ln * 0.85, 0.09), rot=(-s * ang, 0, 0)))
    g = bmesh.new()
    for x in (-w / 2, w / 2):
        v = [g.verts.new((x, -d / 2, h0)), g.verts.new((x, d / 2, h0)), g.verts.new((x, 0, h0 + rise))]
        g.faces.new(v if x > 0 else v[::-1])
    parts.append(obj_from_bm("gable", g, M["plaster"], smooth=False))


def pyramid(parts, r, h, z, snow=True, rot=math.pi / 4):
    parts.append(prim("cyl", "pyr", M["roof"], (0, 0, z + h / 2), (r, r, h), seg=4, top=0.0, smooth=False, rot=(0, 0, rot)))
    if snow:
        parts.append(prim("cyl", "pyrsnow", M["snow"], (0, 0, z + h * 0.62), (r * 0.62, r * 0.62, h * 0.62), seg=4, top=0.0, smooth=False, rot=(0, 0, rot)))


def finish(name, shell, accent, sign, cloth=None):
    r = root("style_" + name)
    out = [join(shell, name + "_shell"), join(accent, name + "_accent"), sign]
    out[2].name = name + "_sign"
    if cloth:
        out.append(join(cloth, name + "_cloth"))
    for o in out:
        o.parent = r
    return r


def win(x, y, z, w, h, side=False):
    return prim("cube", "win", M["accent"], (x, y, z), (0.06, w, h) if side else (w, 0.06, h))


def cottage():
    s = [prim("cube", "body", M["plaster"], (0, 0, 1.15), (2.6, 2.2, 1.9))]
    for x in (-1.25, 1.25):
        for y in (-1.05, 1.05):
            s.append(prim("cube", "beam", M["wood"], (x, y, 1.15), (0.14, 0.14, 1.95)))
    gable(s, 2.6, 2.2, 2.1, 0.8)
    s.append(prim("cube", "chimney", M["stone"], (0.8, 0.55, 2.95), (0.32, 0.32, 0.8)))
    a = [win(0, -1.11, 0.85, 0.62, 1.15), win(-0.82, -1.11, 1.35, 0.46, 0.52), win(0.82, -1.11, 1.35, 0.46, 0.52),
         win(1.31, 0, 1.35, 0.5, 0.5, True), win(-1.31, 0, 1.35, 0.5, 0.5, True)]
    return finish("cottage", s, a, post_sign(s))


def tower():
    s = [prim("cube", "base", M["stone"], (0, 0, 0.3), (2.6, 2.6, 0.6)),
         prim("cube", "shaft", M["plaster"], (0, 0, 2.7), (2.0, 2.0, 4.4)),
         prim("cube", "gallery", M["wood"], (0, 0, 4.95), (2.5, 2.5, 0.16))]
    for x in (-1, 1):
        for y in (-1, 1):
            s.append(prim("cube", "pillar", M["wood"], (x * 0.85, y * 0.85, 5.55), (0.12, 0.12, 1.1)))
    pyramid(s, 1.75, 1.6, 6.1)
    a = [prim("cube", "lantern", M["accent"], (0, 0, 5.55), (1.45, 1.45, 1.0)), win(0, -1.01, 0.95, 0.7, 1.3),
         win(0, -1.01, 2.6, 0.45, 0.6), win(0, -1.01, 3.8, 0.45, 0.6), win(1.01, 0, 3.2, 0.45, 0.6, True)]
    return finish("tower", s, a, post_sign(s))


def dome():
    s = [prim("cyl", "plinth", M["stone"], (0, 0, 0.2), (1.9, 1.9, 0.4), seg=20),
         prim("cyl", "drum", M["plaster"], (0, 0, 1.3), (1.6, 1.6, 1.9), seg=24)]
    d = prim("sphere", "dome", M["dome"], (0, 0, 2.25), (1.7, 1.7, 1.5), u=28, v=14)
    for v in d.data.vertices:
        v.co.z = max(v.co.z, 2.25)
    s.append(d)
    s.append(prim("cube", "slit", M["roof"], (0, -0.5, 3.1), (0.42, 1.4, 1.1), rot=(0.6, 0, 0)))
    s.append(prim("cyl", "scope", M["brass"], (0, -0.9, 3.35), (0.15, 0.15, 1.3), rot=(1.0, 0, 0), seg=10, top=0.7))
    a = [win(0, -1.6, 0.95, 0.6, 1.1)]
    for k in range(6):
        ang = k / 6 * math.tau + 0.5
        a.append(prim("cube", "band", M["accent"], (math.sin(ang) * 1.61, -math.cos(ang) * 1.61, 1.75), (0.42, 0.06, 0.4), rot=(0, 0, ang)))
    return finish("dome", s, a, post_sign(s))


def shop():
    s = [prim("cube", "body", M["plaster"], (0, 0, 1.75), (3.0, 2.4, 3.3)),
         prim("cube", "floor2", M["wood"], (0, -1.22, 1.85), (3.04, 0.08, 0.12))]
    gable(s, 3.0, 2.4, 3.4, 0.9)
    a = [win(-0.55, -1.22, 0.95, 1.5, 1.1), win(0.95, -1.22, 0.85, 0.62, 1.3), win(-0.7, -1.22, 2.55, 0.5, 0.6), win(0.7, -1.22, 2.55, 0.5, 0.6),
         win(1.51, 0, 2.55, 0.5, 0.55, True), win(-1.51, 0, 2.55, 0.5, 0.55, True)]
    cl = []
    for i in range(6):  # striped awning: alternate stripes are cloth (accent tint) and plaster
        x = -1.25 + i * 0.5
        o = prim("cube", "stripe", M["cloth"] if i % 2 == 0 else M["plaster"], (x, -1.62, 1.72), (0.5, 1.0, 0.05), rot=(-0.75, 0, 0))
        (cl if i % 2 == 0 else s).append(o)
    s.append(prim("cube", "bracket", M["wood"], (1.5, -1.6, 2.7), (0.06, 0.9, 0.06)))
    sg = sign_quad(1.5, -2.02, 2.2, 0.8, 0.8)
    s.append(prim("cube", "sback", M["wood"], (1.5, -2.0, 2.2), (0.9, 0.05, 0.9)))
    return finish("shop", s, a, sg, cl)


def workshop():
    s = [prim("cube", "body", M["brick"], (0, 0, 1.2), (3.4, 2.6, 2.4)),
         prim("cube", "lintel", M["wood"], (0, -1.32, 1.95), (3.44, 0.1, 0.16))]
    for k in range(3):  # saw-tooth roof
        x = -1.13 + k * 1.13
        s.append(prim("cube", "tooth", M["roof"], (x, 0, 2.75), (1.15, 2.8, 0.12), rot=(0, 0.5, 0)))
        s.append(prim("cube", "toothsnow", M["snow"], (x - 0.05, 0, 2.86), (0.9, 2.6, 0.07), rot=(0, 0.5, 0)))
    s.append(prim("cyl", "stack", M["brick"], (1.25, 0.7, 3.4), (0.22, 0.22, 1.6), seg=10))
    a = [win(-0.6, -1.31, 0.95, 1.8, 1.3), win(1.05, -1.31, 0.9, 0.7, 1.5)]
    for k in range(3):
        a.append(prim("cube", "skylight", M["accent"], (-1.13 + k * 1.13 + 0.38, 0, 2.95), (0.06, 2.3, 0.35), rot=(0, 0.5, 0)))
    s.append(prim("cube", "sback", M["wood"], (0, -1.33, 2.32), (1.0, 0.05, 0.6)))
    sg = sign_quad(0, -1.36, 2.32, 0.55, 0.55)
    return finish("workshop", s, a, sg)


def teahouse():
    s = [prim("cube", "deck", M["plank"], (0, 0, 0.2), (3.2, 3.2, 0.4)),
         prim("cube", "body", M["wood"], (0, 0, 1.3), (2.4, 2.4, 1.8)),
         prim("cube", "upper", M["wood"], (0, 0, 2.95), (1.5, 1.5, 0.9))]
    pyramid(s, 2.4, 0.9, 2.2, rot=math.pi / 4)
    pyramid(s, 1.55, 1.2, 3.4, rot=math.pi / 4)
    a = [win(0, -1.21, 1.2, 1.7, 1.3), win(1.21, 0, 1.2, 1.7, 1.3, True), win(-1.21, 0, 1.2, 1.7, 1.3, True), win(0, -0.76, 2.95, 0.9, 0.6)]
    for x in (-1.5, 1.5):  # paper lanterns at the eaves
        a.append(prim("sphere", "plantern", M["accent"], (x, -1.5, 1.95), (0.16, 0.16, 0.22), u=10, v=8))
    cl = [prim("cube", "noren", M["cloth"], (0, -1.26, 1.85), (1.0, 0.03, 0.5))]
    return finish("teahouse", s, a, post_sign(s), cl)


def boathouse():
    s = [prim("cube", "deck", M["plank"], (0, -0.4, 0.75), (3.6, 4.0, 0.15))]
    for x in (-1.6, 1.6):
        for y in (-2.2, 0, 1.4):
            s.append(prim("cyl", "stilt", M["wood"], (x, y, 0.1), (0.12, 0.12, 1.6), seg=6))
    s.append(prim("cube", "body", M["plank"], (0, 0.3, 1.95), (3.0, 2.6, 2.3)))
    gable(s, 3.0, 2.6, 3.1, 1.1)
    a = [win(0, -1.01, 1.75, 1.5, 1.7), win(1.51, 0.3, 2.2, 0.6, 0.55, True), win(-1.51, 0.3, 2.2, 0.6, 0.55, True),
         prim("cube", "lamp", M["accent"], (-1.25, -2.2, 1.55), (0.2, 0.2, 0.28))]
    s.append(prim("cyl", "lpost", M["wood"], (-1.25, -2.2, 1.15), (0.05, 0.05, 0.75), seg=6))
    s.append(prim("cube", "sback", M["wood"], (0, -1.02, 3.35), (0.9, 0.05, 0.9)))
    sg = sign_quad(0, -1.06, 3.35, 0.78, 0.78)
    return finish("boathouse", s, a, sg)


def greenhouse():
    s = [prim("cube", "base", M["brick"], (0, 0, 0.25), (3.4, 2.6, 0.5)),
         prim("cube", "ridge", M["wood"], (0, 0, 2.55), (3.4, 0.08, 0.08))]
    for x in (-1.65, -0.55, 0.55, 1.65):
        s.append(prim("cube", "rib", M["wood"], (x, 0, 1.4), (0.06, 2.6, 1.8)))
    g = prim("cube", "glassbox", M["glass"], (0, 0, 1.45), (3.3, 2.5, 1.9))
    roofg = prim("cyl", "glassroof", M["glass"], (0, 0, 2.4), (1.7, 1.27, 3.3), rot=(0, math.pi / 2, 0), seg=16)
    for v in roofg.data.vertices:
        v.co.z = max(v.co.z, 2.4)
    s += [g, roofg]
    a = [prim("cube", "inner", M["accent"], (0, 0, 1.0), (2.6, 1.8, 0.9))]  # grow lights glow through the glass
    for x in (-1.0, 0, 1.0):
        a.append(prim("sphere", "bulb", M["accent"], (x, 0, 2.2), (0.12, 0.12, 0.12), u=8, v=6))
    return finish("greenhouse", s, a, post_sign(s))


def extras():
    r = root("pad")
    o = join([prim("cyl", "pad", mat("trodden", "#E2E7F2", 0.9), (0, 0, -0.35), (2.2, 2.2, 0.8), seg=28),
              prim("torus", "ring", M["brass"], (0, 0, 0.06), R=2.12, r=0.035, s1=32, s2=4)], "pad_mesh")
    o.parent = r
    r2 = root("plot_empty")
    o = join([prim("cyl", "lp", M["wood"], (0, 0, 0.6), (0.07, 0.07, 1.2), seg=8),
              prim("cube", "lg", mat("unlit", "#3A3550", 0.5), (0, 0, 1.32), (0.32, 0.32, 0.42), smooth=False),
              prim("cyl", "lc", M["brass"], (0, 0, 1.6), (0.26, 0.26, 0.14), seg=4, top=0.2, smooth=False)], "plot_lantern")
    o.parent = r2
    r3 = root("stone_isle")
    coll = bpy.context.scene.collection
    before = set(coll.objects)
    island("stone", Vector((0, 0, 0)), -0.1, 3.6, 4.5, 2.2, coll)
    for o in set(coll.objects) - before:
        if o.type == "MESH":
            o.parent = r3
    return [r, r2, r3]


def vc_single(name, parts):
    """Join parts into one mesh with vertex colours from each part's base colour (for InstancedMesh)."""
    o = join(parts, name)
    me = o.data
    attr = me.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
    for poly in me.polygons:
        c = me.materials[poly.material_index].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value
        e = me.materials[poly.material_index].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value
        for li in poly.loop_indices:
            attr.data[li].color = (c[0], c[1], c[2], 1.0)
    keep = mat(name + "VC", "#FFFFFF", 0.85)
    me.materials.clear()
    me.materials.append(keep)
    return o


def instanced():
    green, snowm, bark = mat("pineG", "#24403D", 0.9), mat("pineS", "#E8EDF6", 0.85), mat("pineB", "#5B4232", 0.8)
    p = [prim("cyl", "trunk", bark, (0, 0, 0.35), (0.12, 0.12, 0.7), seg=6)]
    for rr, hh, z0 in ((1.0, 1.4, 0.5), (0.78, 1.2, 1.25), (0.52, 1.0, 1.95)):
        p.append(prim("cyl", "tier", green, (0, 0, z0 + hh / 2), (rr, rr, hh), seg=7, top=0.0, smooth=False))
        p.append(prim("cyl", "cap", snowm, (0, 0, z0 + hh * 0.72), (rr * 0.5, rr * 0.5, hh * 0.45), seg=7, top=0.0, smooth=False))
    t = vc_single("pine", p)
    r = root("pine_root")
    t.parent = r
    # a floating paper lantern on a little raft, for the river of lanterns
    paper = mat("riverLantern", "#FFE6B8", 0.5, emit="#F2A24E", strength=1.3)
    l = join([prim("cube", "raft", paper, (0, 0, 0.03), (0.5, 0.5, 0.06)), prim("cube", "paper", paper, (0, 0, 0.26), (0.3, 0.3, 0.4))], "river_lantern")
    r2 = root("river_lantern_root")
    l.parent = r2
    return [r, r2]


def build():
    reset()
    mats()
    roots = [cottage(), tower(), dome(), shop(), workshop(), teahouse(), boathouse(), greenhouse()]
    roots += extras() + instanced()
    export(os.path.join(OUT, "kit.glb"), roots)


if __name__ == "__main__":
    build()
