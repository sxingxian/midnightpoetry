"""Lantern Isles: the studio's 3D world, built in Blender from code (the Zorix method).

Builds four GLB files from web/world-layout.json, which the landing page also reads to place pavilions:
  out/world.glb   the fixed scenery (hub, four district islands, "also" islet, bridges, trees, lamps, onsen),
                  merged into one mesh per material, so the whole world is ~15 draw calls.
  out/kit.glb     pieces the page repeats per product: pavilion (with 'accent' and 'sign' materials the page
                  recolours and puts the product's logo on), an unlit lantern for an empty plot, a terrace islet
                  for a district that outgrows its eight plots.
  out/zeno.glb    Zeno, the snow monkey, from the mascot sheet (no towel), sitting.
  out/zetes.glb   Zetes, the winged Boread horse (round 8/11 look), with wings as separate nodes so the page
                  can beat them; lantern on a chest strap.

Run (no window):  /tmp/bpyenv/bin/python blender/world_kit.py
Axes: the layout is three.js (x east, y up, z south). Blender is z-up, so a layout point (x, y, z) is
Blender (x, -z, y). The glTF exporter turns it back to y-up.
No lights are exported: lamps glow (emissive) and the page lights the scene, as in Zorix.
"""
import json
import math
import os
import random


import bpy
import bmesh
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
L = json.load(open(os.path.join(HERE, "world-layout.json")))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "out", "isles")
os.makedirs(OUT, exist_ok=True)
random.seed(7)


def B(x, y, z):
    """Layout (three.js) point to Blender."""
    return Vector((x, -z, y))


# ---------------------------------------------------------------- materials
def srgb(v):
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def rgb(h):
    return tuple(srgb(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)) + (1.0,)


MATS = {}


def mat(name, color, rough=0.8, metal=0.0, emit=None, strength=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = rgb(color)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = rgb(emit)
        p.inputs["Emission Strength"].default_value = strength
    MATS[name] = m
    return m


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()


# ---------------------------------------------------------------- mesh helpers
def obj_from_bm(name, bm, material, coll=None, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        me.shade_smooth()
    o = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(o)
    if material:
        me.materials.append(material)
    return o


def prim(kind, name, material, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), coll=None, smooth=True, **kw):
    bm = bmesh.new()
    if kind == "sphere":
        bmesh.ops.create_uvsphere(bm, u_segments=kw.get("u", 20), v_segments=kw.get("v", 12), radius=1)
    elif kind == "ico":
        bmesh.ops.create_icosphere(bm, subdivisions=kw.get("sub", 1), radius=1)
    elif kind == "cyl":
        bmesh.ops.create_cone(bm, cap_ends=True, segments=kw.get("seg", 16), radius1=1, radius2=kw.get("top", 1), depth=1)
    elif kind == "cube":
        bmesh.ops.create_cube(bm, size=1)
    elif kind == "torus":
        R, r, s1, s2 = kw.get("R", 1), kw.get("r", .1), kw.get("s1", 24), kw.get("s2", 8)
        verts = []
        for i in range(s1):
            a = 2 * math.pi * i / s1
            ring = []
            for j in range(s2):
                b = 2 * math.pi * j / s2
                ring.append(bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b))))
            verts.append(ring)
        for i in range(s1):
            for j in range(s2):
                bm.faces.new((verts[i][j], verts[(i + 1) % s1][j], verts[(i + 1) % s1][(j + 1) % s2], verts[i][(j + 1) % s2]))
    M = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Diagonal((*scale, 1))
    bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    return obj_from_bm(name, bm, material, coll, smooth)


def apply_all(o):
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def join(objs, name):
    objs = [o for o in objs if o]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    return o


def merge_by_material(coll, prefix):
    """Zorix-style static batching at build time: one mesh per material."""
    objs = [o for o in coll.objects if o.type == "MESH"]
    groups = {}
    for o in objs:
        groups.setdefault(o.data.materials[0].name, []).append(o)
    out = []
    for mname, os_ in groups.items():
        out.append(join(os_, f"{prefix}_{mname}"))
    return out


def export(path, objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
        for c in o.children_recursive:
            c.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True,
                              export_yup=True, export_draco_mesh_compression_enable=False,
                              export_lights=False, export_cameras=False)
    print("wrote", os.path.relpath(path, ROOT), os.path.getsize(path) // 1024, "KB")


# ---------------------------------------------------------------- world pieces
def island(name, c, top, r, depth, seed, coll):
    """A floating snow island: a gently domed snow top, a lip, and a jagged rock root tapering below."""
    bm = bmesh.new()
    N = 56
    rings = []  # (radius factor, height, is_snow)
    for k in (0.0, 0.3, 0.55, 0.78, 0.92, 1.0):
        rings.append((k, 0.35 * (1 - k * k) + 0.05, True))
    rings.append((1.02, -0.25, True))  # snow lip
    for k, d in ((0.97, 0.12), (0.86, 0.3), (0.68, 0.52), (0.48, 0.72), (0.28, 0.88), (0.1, 0.97)):
        rings.append((k, -d * depth, False))
    vs, mats = [], []
    for ri, (k, h, snow) in enumerate(rings):
        row = []
        for i in range(N):
            a = 2 * math.pi * i / N
            wob = 1 + 0.08 * noise.noise(Vector((math.cos(a) * 1.7 + seed, math.sin(a) * 1.7, ri * 0.2)))
            rr = r * k * (wob if k > 0.5 else 1)
            hh = h
            if not snow:
                hh += depth * 0.12 * noise.noise(Vector((math.cos(a) * 3 + seed, math.sin(a) * 3, ri)))
                rr *= 1 + 0.18 * noise.noise(Vector((math.cos(a) * 4 - seed, math.sin(a) * 4, ri * 0.7)))
            else:
                hh += 0.18 * noise.noise(Vector((math.cos(a) * rr * 0.25 + seed, math.sin(a) * rr * 0.25, 3.1)))
            row.append(bm.verts.new((c.x + math.cos(a) * rr, c.y + math.sin(a) * rr, top + hh)))
        vs.append(row)
    tip = bm.verts.new((c.x, c.y, top - depth * 1.05))
    snow_m, rock_m = mat("snow", "#E8EDF6", 0.85), mat("rock", "#343A52", 0.95)
    for ri in range(len(rings) - 1):
        for i in range(N):
            f = bm.faces.new((vs[ri][i], vs[ri][(i + 1) % N], vs[ri + 1][(i + 1) % N], vs[ri + 1][i]))
            f.material_index = 0 if rings[ri + 1][2] else 1
    for i in range(N):
        f = bm.faces.new((vs[-1][(i + 1) % N], vs[-1][i], tip))
        f.material_index = 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(snow_m)
    me.materials.append(rock_m)
    me.shade_smooth()
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    # split so merge_by_material sees one material per object
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.separate(type="MATERIAL")
    bpy.ops.object.mode_set(mode="OBJECT")
    for p in [x for x in coll.objects if x.name.startswith(name)]:
        used = {pp.material_index for pp in p.data.polygons}
        keep = [p.data.materials[i] for i in sorted(used)]
        p.data.materials.clear()
        for m in keep:
            p.data.materials.append(m)
        for pp in p.data.polygons:
            pp.material_index = 0


def height_at(c, top, r, x, y):
    k = min(1, math.hypot(x - c.x, y - c.y) / r)
    return top + 0.35 * (1 - k * k) + 0.05


def pine(coll, at, s=1.0):
    green, snow, bark = mat("pine", "#24403D", 0.9), mat("snow", "#E8EDF6", 0.85), mat("wood", "#5B4232", 0.8)
    out = [prim("cyl", "trunk", bark, (at.x, at.y, at.z + 0.35 * s), (0.12 * s, 0.12 * s, 0.7 * s), coll=coll, seg=8)]
    for i, (rr, hh, z0) in enumerate(((1.0, 1.4, 0.5), (0.78, 1.2, 1.25), (0.52, 1.0, 1.95))):
        out.append(prim("cyl", "tier", green, (at.x, at.y, at.z + (z0 + hh / 2) * s), (rr * s, rr * s, hh * s), coll=coll, seg=9, top=0.0, smooth=False))
        out.append(prim("cyl", "cap", snow, (at.x, at.y, at.z + (z0 + hh * 0.72) * s), (rr * 0.5 * s, rr * 0.5 * s, hh * 0.45 * s), coll=coll, seg=9, top=0.0, smooth=False))
    return out


def lamp_post(coll, at, glow="lamp", h=2.1):
    wood, brass = mat("woodDark", "#3B2E2A", 0.7), mat("brass", "#B8893E", 0.35, 0.8)
    g = mat(glow, "#FFE2A8", 0.4, emit="#F2B661", strength=1.8)
    prim("cyl", "post", wood, (at.x, at.y, at.z + h / 2), (0.06, 0.06, h), coll=coll, seg=8)
    prim("cube", "arm", wood, (at.x + 0.18, at.y, at.z + h - 0.05), (0.42, 0.05, 0.05), coll=coll)
    prim("cube", "glass", g, (at.x + 0.36, at.y, at.z + h - 0.32), (0.2, 0.2, 0.28), coll=coll, smooth=False)
    prim("cyl", "cap", brass, (at.x + 0.36, at.y, at.z + h - 0.13), (0.16, 0.16, 0.1), coll=coll, seg=4, top=0.2, smooth=False)


def bridge(coll, a, b, sag=1.6):
    plank, rope, wood = mat("plank", "#7A5A42", 0.85), mat("rope", "#C9B28E", 0.9), mat("woodDark", "#3B2E2A", 0.7)
    d = b - a
    flat = Vector((d.x, d.y, 0))
    n = max(6, int(flat.length / 0.42))
    yaw = math.atan2(flat.y, flat.x)
    side = Vector((-math.sin(yaw), math.cos(yaw), 0))
    pts = []
    for i in range(n + 1):
        t = i / n
        p = a.lerp(b, t)
        p.z -= sag * 4 * t * (1 - t)
        pts.append(p)
    for i in range(n):
        p = (pts[i] + pts[i + 1]) / 2
        q = pts[i + 1] - pts[i]
        pitch = math.atan2(q.z, Vector((q.x, q.y)).length)
        prim("cube", "plank", plank, p, (0.36, 1.5, 0.07), rot=(0, -pitch, yaw), coll=coll)
    rails = []
    for s in (-0.78, 0.78):
        rail = [pts[i] + side * s + Vector((0, 0, 0.85)) for i in range(0, n + 1, 1)]
        for i in range(0, n + 1, 5):
            prim("cyl", "bpost", wood, pts[i] + side * s + Vector((0, 0, 0.45)), (0.05, 0.05, 0.9), coll=coll, seg=6)
        rails.append(rail)
    for rail in rails:
        cd = bpy.data.curves.new("rope", "CURVE")
        cd.dimensions = "3D"
        cd.bevel_depth = 0.025
        cd.bevel_resolution = 1
        sp = cd.splines.new("POLY")
        sp.points.add(len(rail) - 1)
        for i, p in enumerate(rail):
            sp.points[i].co = (p.x, p.y, p.z, 1)
        co = bpy.data.objects.new("rope", cd)
        coll.objects.link(co)
        cd.materials.append(rope)
        bpy.context.view_layer.update()
        bpy.ops.object.select_all(action="DESELECT")
        co.select_set(True)
        bpy.context.view_layer.objects.active = co
        bpy.ops.object.convert(target="MESH")
    # a lantern post at each end, on the left
    for p, f in ((pts[1], 1), (pts[-2], -1)):
        lamp_post(coll, p + side * 1.05 - Vector((0, 0, 0.05)))


def rock(coll, at, s):
    o = prim("ico", "rock", mat("rock", "#343A52", 0.95), at, (s, s * 0.9, s * 0.7), rot=(0, 0, random.random() * 6), coll=coll, sub=1, smooth=False)
    for v in o.data.vertices:
        v.co *= 1 + 0.18 * (random.random() - 0.5)
    return o


def tower(coll, at):
    stone, roof, wood = mat("stone", "#5A6078", 0.9), mat("roof", "#262C4A", 0.6), mat("woodDark", "#3B2E2A", 0.7)
    big = mat("lampBig", "#FFE7B5", 0.3, emit="#F2B661", strength=2.6)
    prim("cyl", "tbase", stone, at + Vector((0, 0, 0.6)), (2.6, 2.6, 1.2), coll=coll, seg=8, smooth=False)
    prim("cyl", "tshaft", stone, at + Vector((0, 0, 4.4)), (1.7, 1.7, 6.4), coll=coll, seg=8, top=0.78, smooth=False)
    prim("cyl", "tbalc", wood, at + Vector((0, 0, 7.7)), (2.0, 2.0, 0.25), coll=coll, seg=8, smooth=False)
    prim("cyl", "tlamp", big, at + Vector((0, 0, 8.65)), (1.05, 1.05, 1.6), coll=coll, seg=8, smooth=False)
    for i in range(8):
        a = i * math.pi / 4 + math.pi / 8
        prim("cube", "mull", wood, at + Vector((math.cos(a) * 1.04, math.sin(a) * 1.04, 8.65)), (0.09, 0.09, 1.6), rot=(0, 0, a), coll=coll)
    prim("cyl", "troof", roof, at + Vector((0, 0, 10.05)), (1.55, 1.55, 1.25), coll=coll, seg=8, top=0.0, smooth=False)
    prim("cyl", "tsnow", mat("snow", "#E8EDF6", 0.85), at + Vector((0, 0, 10.32)), (1.05, 1.05, 0.72), coll=coll, seg=8, top=0.0, smooth=False)
    prim("cube", "tdoor", mat("lamp", "#FFE2A8", 0.4, emit="#F2B661", strength=1.8), at + Vector((0, -2.36, 1.55)), (0.8, 0.12, 1.3), coll=coll)
    for k in range(4):  # windows up the shaft
        a = -math.pi / 2 + (k % 2) * 0.5
        rad = 1.62 - k * 0.1
        prim("cube", "twin", mat("lamp", "#FFE2A8", 0.4, emit="#F2B661", strength=1.8), at + Vector((math.cos(a) * rad, math.sin(a) * rad, 2.6 + k * 1.3)), (0.3, 0.08, 0.5), rot=(0, 0, a + math.pi / 2), coll=coll)


def onsen(coll, at):
    water = mat("water", "#1E4C66", 0.08, emit="#3E8FB0", strength=0.4)
    prim("cyl", "pool", water, at + Vector((0, 0, 0.12)), (2.2, 1.6, 0.1), coll=coll, seg=28)
    for i in range(18):
        a = 2 * math.pi * i / 18
        rock(coll, at + Vector((math.cos(a) * 2.45, math.sin(a) * 1.85, 0.2)), 0.42 + random.random() * 0.2)


def pad(coll, at):
    # top of the pad sits 0.15 above the snow line at its centre (the page stands pavilions there)
    prim("cyl", "pad", mat("trodden", "#C9D0E4", 0.9), at + Vector((0, 0, 0.0)), (2.1, 2.1, 0.3), coll=coll, seg=24)
    prim("torus", "padring", mat("brass", "#B8893E", 0.35, 0.8), at + Vector((0, 0, 0.15)), coll=coll, R=2.02, r=0.035, s1=28, s2=4)


def build_world():
    reset()
    coll = bpy.data.collections.new("world")
    bpy.context.scene.collection.children.link(coll)
    hub = L["hub"]
    hc = B(hub["c"][0], 0, hub["c"][1])
    island("hub", hc, hub["y"], hub["r"], 16, 0.3, coll)
    tower(coll, B(*[hub["tower"][0], height_at(hc, 0, hub["r"], hub["tower"][0], -hub["tower"][1]) - 0.2, hub["tower"][1]]))
    on = B(hub["onsen"][0], 0, hub["onsen"][1])
    on.z = height_at(hc, 0, hub["r"], on.x, on.y) - 0.15
    onsen(coll, on)
    # poem lamps: six posts on a loop round the hub, one per stanza
    for i in range(6):
        a = math.radians(i * 60 + 20)
        p = Vector((math.cos(a) * 11.2, math.sin(a) * 11.2, 0))
        p.z = height_at(hc, 0, hub["r"], p.x, p.y) - 0.1
        lamp_post(coll, p, h=2.4)
    for i in range(10):
        a = random.random() * 6.28
        rr = 6 + random.random() * 6.5
        p = Vector((math.cos(a) * rr, math.sin(a) * rr, 0))
        if (p - Vector((0, 3, 0))).length < 4.5 or (p - on).length < 4.2:
            continue
        if p.y < 0 and p.x > -11 and p.x < 9:  # keep the hero view (south, towards the camera) clear
            continue
        p.z = height_at(hc, 0, hub["r"], p.x, p.y) - 0.1
        pine(coll, p, 0.8 + random.random() * 0.5)
    for d in L["districts"]:
        c = B(d["c"][0], 0, d["c"][1])
        island(d["id"], c, d["y"], d["r"], 13 + random.random() * 4, L["districts"].index(d) * 2.3 + 1, coll)
        for s in d["slots"]:
            p = B(s["x"], 0, s["z"])
            p.z = height_at(c, d["y"], d["r"], p.x, p.y)
            pad(coll, p)
        # the district's own big lamp in its square, in its tint
        g = mat("glow_" + d["id"], "#202020", 0.4, emit=d["tint"], strength=1.1)
        z = height_at(c, d["y"], d["r"], c.x, c.y)
        prim("cyl", "dl_post", mat("woodDark", "#3B2E2A", 0.7), c + Vector((0, 0, z + 1.6)), (0.12, 0.12, 3.2), coll=coll, seg=8)
        prim("sphere", "dl_orb", g, c + Vector((0, 0, z + 3.6)), (0.55, 0.55, 0.55), coll=coll)
        prim("cyl", "dl_cap", mat("brass", "#B8893E", 0.35, 0.8), c + Vector((0, 0, z + 4.15)), (0.4, 0.4, 0.25), coll=coll, seg=12, top=0.1)
        for i in range(9):  # trees on the rim between plots
            a = random.random() * 6.28
            rr = d["r"] * (0.8 + random.random() * 0.15)
            p = c + Vector((math.cos(a) * rr, math.sin(a) * rr, 0))
            if min((p - B(s["x"], 0, s["z"])).length for s in d["slots"]) < 3.2:
                continue
            ang_to_hub = math.atan2(-c.y, -c.x)
            if abs((a - ang_to_hub + math.pi) % (2 * math.pi) - math.pi) < 0.5:
                continue  # keep the bridge landing clear
            p.z = height_at(c, d["y"], d["r"], p.x, p.y) - 0.1
            pine(coll, p, 0.7 + random.random() * 0.5)
        # bridge from the hub to this island
        dirv = (c - hc).normalized()
        a = hc + dirv * (hub["r"] - 1.2)
        a.z = height_at(hc, 0, hub["r"], a.x, a.y) - 0.05
        b = c - dirv * (d["r"] - 1.2)
        b.z = height_at(c, d["y"], d["r"], b.x, b.y) - 0.05
        bridge(coll, a, b)
    al = L["also"]
    ac = B(al["c"][0], 0, al["c"][1])
    island("also", ac, al["y"], al["r"], 9, 4.2, coll)
    for s in al["slots"]:
        p = B(s["x"], 0, s["z"])
        p.z = height_at(ac, al["y"], al["r"], p.x, p.y)
        pad(coll, p)
    for i in range(5):
        a = random.random() * 6.28
        p = ac + Vector((math.cos(a) * 6.5, math.sin(a) * 6.5, 0))
        p.z = height_at(ac, al["y"], al["r"], p.x, p.y) - 0.1
        pine(coll, p, 0.7)
    objs = merge_by_material(coll, "world")
    export(os.path.join(OUT, "world.glb"), objs)


# ---------------------------------------------------------------- the kit
def build_kit():
    reset()
    root = bpy.data.objects.new("pavilion", None)
    bpy.context.scene.collection.objects.link(root)
    plaster, roofm, wood = mat("plaster", "#E6DCCB", 0.85), mat("roof", "#262C4A", 0.6), mat("woodDark", "#3B2E2A", 0.7)
    snow, stone = mat("snow", "#E8EDF6", 0.85), mat("stone", "#5A6078", 0.9)
    accent = mat("accent", "#FFFFFF", 0.4, emit="#F2B661", strength=1.6)
    sign = mat("sign", "#FFFFFF", 0.6)
    parts = []
    parts.append(prim("cube", "pav_body", plaster, (0, 0, 1.15), (2.6, 2.2, 1.9)))
    for x in (-1.25, 1.25):  # corner beams
        for y in (-1.05, 1.05):
            parts.append(prim("cube", "beam", wood, (x, y, 1.15), (0.14, 0.14, 1.95)))
    # gable roof: two slabs, ridge along x
    for s in (-1, 1):
        parts.append(prim("cube", "pav_roof", roofm, (0, s * 0.74, 2.48), (3.2, 1.75, 0.14), rot=(s * 0.62, 0, 0)))
        parts.append(prim("cube", "pav_snow", snow, (0, s * 0.7, 2.6), (3.0, 1.45, 0.1), rot=(s * 0.62, 0, 0)))
    gable = bmesh.new()  # the two triangular gable ends
    for x in (-1.3, 1.3):
        v = [gable.verts.new((x, -1.1, 2.1)), gable.verts.new((x, 1.1, 2.1)), gable.verts.new((x, 0, 2.85))]
        gable.faces.new(v if x > 0 else v[::-1])
    parts.append(obj_from_bm("gable", gable, plaster, smooth=False))
    parts.append(prim("cube", "chimney", stone, (0.8, 0.55, 2.95), (0.32, 0.32, 0.8)))
    # windows and door on the front (-y), glowing in the product's accent
    win = [prim("cube", "door", accent, (0, -1.11, 0.85), (0.62, 0.06, 1.15))]
    for x in (-0.82, 0.82):
        win.append(prim("cube", "win", accent, (x, -1.11, 1.35), (0.46, 0.06, 0.52)))
    for y in (-0.45, 0.45):
        win.append(prim("cube", "win", accent, (1.31, y, 1.35), (0.06, 0.42, 0.5)))
        win.append(prim("cube", "win", accent, (-1.31, y, 1.35), (0.06, 0.42, 0.5)))
    win.append(prim("cube", "lamp", accent, (0.48, -1.3, 1.95), (0.14, 0.14, 0.2)))
    # sign board on a post at the front right: its face carries the product logo (UV 0..1)
    parts.append(prim("cyl", "spost", wood, (1.75, -1.9, 0.95), (0.07, 0.07, 1.9), seg=8))
    parts.append(prim("cube", "sback", wood, (1.75, -1.88, 1.85), (1.24, 0.08, 1.24)))
    sb = bmesh.new()
    uv = sb.loops.layers.uv.new("UVMap")
    v = [sb.verts.new(p) for p in ((1.2, -1.93, 1.3), (2.3, -1.93, 1.3), (2.3, -1.93, 2.4), (1.2, -1.93, 2.4))]
    f = sb.faces.new(v)
    for loop, co in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uv].uv = co
    signface = obj_from_bm("pav_sign", sb, sign, smooth=False)
    body = join(parts, "pav_shell")
    # shell has several materials now; split so the page can tell them apart by name
    glow = join(win, "pav_accent")
    for o in (body, glow, signface):
        o.parent = root
    # empty plot: an unlit lantern on a short post with a ribbon of rope
    lroot = bpy.data.objects.new("plot_empty", None)
    bpy.context.scene.collection.objects.link(lroot)
    unlit = mat("unlit", "#3A3550", 0.5)
    ps = [prim("cyl", "lp", wood, (0, 0, 0.6), (0.07, 0.07, 1.2), seg=8),
          prim("cube", "lg", unlit, (0, 0, 1.32), (0.32, 0.32, 0.42), smooth=False),
          prim("cyl", "lc", mat("brass", "#B8893E", 0.35, 0.8), (0, 0, 1.6), (0.26, 0.26, 0.14), seg=4, top=0.2, smooth=False)]
    lp = join(ps, "plot_lantern")
    lp.parent = lroot
    # terrace islet for a district that outgrows its eight plots
    tcoll = bpy.data.collections.new("terrace")
    bpy.context.scene.collection.children.link(tcoll)
    island("terrace", Vector((0, 0, 0)), 0, 6.5, 6, 1.7, tcoll)
    troot = bpy.data.objects.new("terrace_isle", None)
    bpy.context.scene.collection.objects.link(troot)
    for o in list(tcoll.objects):
        o.parent = troot
    export(os.path.join(OUT, "kit.glb"), [root, lroot, troot])


# ---------------------------------------------------------------- characters
def skin_body(name, verts, edges, radii, material, sub=2):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, edges, [])
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.modifiers.new("skin", "SKIN")
    sv = me.skin_vertices[0].data
    for i, r in enumerate(radii):
        sv[i].radius = r if isinstance(r, tuple) else (r, r)
    sv[0].use_root = True
    sm = o.modifiers.new("sub", "SUBSURF")
    sm.levels = sub
    sm.render_levels = sub
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    apply_all(o)
    me.materials.append(material)
    o.data.shade_smooth()
    return o


def build_zeno():
    """Zeno from the mascot sheet: white snow monkey, egg head, heart-shaped pink face, pink paws, curled tail.
    Sitting, facing the viewer (Blender -y). About 1.1 m tall. No towel on the studio site."""
    reset()
    fur, shade, belly = mat("fur", "#DCD3C6", 0.95), mat("furShade", "#C7BCAD", 0.95), mat("belly", "#E9E2D7", 0.95)
    face, ear, paw = mat("face", "#F0C1B9", 0.7), mat("ear", "#EDB3AC", 0.7), mat("paw", "#E9B8B0", 0.75)
    eye, glint, blush = mat("eye", "#16141A", 0.15), mat("glint", "#FFFFFF", 0.2, emit="#FFFFFF", strength=2), mat("blush", "#E99A95", 0.7)
    V = [(0, 0, 0.36), (0, -0.02, 0.62), (0, -0.02, 0.76),  # 0 hip 1 chest 2 neck
         (0.17, -0.22, 0.3), (0.19, -0.42, 0.12), (-0.17, -0.22, 0.3), (-0.19, -0.42, 0.12),  # legs
         (0.2, 0, 0.66), (0.3, -0.1, 0.48), (0.22, -0.3, 0.34), (-0.2, 0, 0.66), (-0.3, -0.1, 0.48), (-0.22, -0.3, 0.34),  # arms
         (0, 0.24, 0.3), (0.05, 0.42, 0.3), (0.14, 0.5, 0.44), (0.08, 0.44, 0.56)]  # tail
    E = [(0, 1), (1, 2), (0, 3), (3, 4), (0, 5), (5, 6), (1, 7), (7, 8), (8, 9), (1, 10), (10, 11), (11, 12), (0, 13), (13, 14), (14, 15), (15, 16)]
    R = [(0.3, 0.27), (0.24, 0.22), 0.13, 0.12, 0.1, 0.12, 0.1, 0.09, 0.075, 0.07, 0.09, 0.075, 0.07, 0.06, 0.05, 0.045, 0.035]
    parts = [skin_body("zeno_body", V, E, R, fur)]
    parts.append(prim("sphere", "head", fur, (0, -0.02, 1.0), (0.27, 0.25, 0.29), u=28, v=18))
    parts.append(prim("sphere", "belly", belly, (0, -0.2, 0.5), (0.19, 0.06, 0.2)))
    # heart face: two upper lobes and a muzzle, flattened onto the head's front
    for x in (-0.075, 0.075):
        parts.append(prim("sphere", "lobe", face, (x, -0.205, 1.04), (0.105, 0.06, 0.1)))
    parts.append(prim("sphere", "muzzle", face, (0, -0.215, 0.935), (0.12, 0.07, 0.085)))
    for x in (-0.072, 0.072):
        parts.append(prim("sphere", "eye", eye, (x, -0.262, 1.045), (0.026, 0.02, 0.03)))
        parts.append(prim("sphere", "glint", glint, (x + 0.009, -0.28, 1.056), (0.008, 0.006, 0.008)))
        parts.append(prim("sphere", "blush", blush, (x * 1.65, -0.24, 0.97), (0.035, 0.01, 0.02)))
    parts.append(prim("torus", "smile", eye, (0, -0.285, 0.93), (1, 1, 0.7), rot=(math.pi / 2, 0, 0), R=0.03, r=0.006, s1=16, s2=4))
    for x in (-0.27, 0.27):
        parts.append(prim("sphere", "ear", ear, (x, -0.01, 1.02), (0.035, 0.06, 0.07)))
    for p in ((0.22, -0.32, 0.33), (-0.22, -0.32, 0.33), (0.19, -0.48, 0.1), (-0.19, -0.48, 0.1)):
        parts.append(prim("sphere", "paw", paw, p, (0.075, 0.08, 0.06)))
    parts.append(prim("sphere", "seat", shade, (0, 0.02, 0.16), (0.28, 0.24, 0.14)))
    z = join(parts, "zeno")
    root = bpy.data.objects.new("Zeno", None)
    bpy.context.scene.collection.objects.link(root)
    z.parent = root
    export(os.path.join(OUT, "zeno.glb"), [root])


def build_zetes():
    """Zetes, the studio's lead mascot: young horse as a Boread. Silver-white coat #EDEFF5, cloud-blue mane and
    tail #B9C9E4, feathered wings with cloud-blue tips, big glossy eyes, brass lantern on a chest strap.
    Faces Blender -y. Wings are separate nodes (wingL, wingR) pivoting at the shoulder, so the page beats them."""
    reset()
    coat, mane = mat("coat", "#EDEFF5", 0.75), mat("mane", "#B9C9E4", 0.6)
    hoof, pink = mat("hoof", "#8E9BB8", 0.4), mat("innerEar", "#F2BFCB", 0.7)
    eye, glint, blush = mat("eye", "#141526", 0.08), mat("glint", "#FFFFFF", 0.2, emit="#FFFFFF", strength=2.5), mat("blush", "#F4C6CF", 0.7)
    brass, glass = mat("brass", "#C89A45", 0.3, 0.85), mat("lanternGlass", "#FFE9B8", 0.3, emit="#F2B661", strength=2.4)
    feather, tip = mat("feather", "#F6F7FB", 0.7), mat("featherTip", "#C9D6EE", 0.7)
    V = [(0, 0.62, 1.2), (0, 0.05, 1.22), (0, -0.5, 1.25), (0, -0.7, 1.5), (0, -0.82, 1.82), (0, -0.92, 2.08),  # 0..5 spine to poll
         (0, -1.1, 2.12), (0, -1.36, 1.98),  # 6 forehead 7 muzzle
         (0.2, -0.52, 1.0), (0.21, -0.58, 0.55), (0.21, -0.6, 0.2), (0.21, -0.61, 0.06),  # 8-11 front R
         (-0.2, -0.52, 1.0), (-0.21, -0.58, 0.55), (-0.21, -0.6, 0.2), (-0.21, -0.61, 0.06),  # 12-15 front L
         (0.2, 0.6, 1.0), (0.21, 0.74, 0.58), (0.21, 0.66, 0.2), (0.21, 0.65, 0.06),  # 16-19 hind R
         (-0.2, 0.6, 1.0), (-0.21, 0.74, 0.58), (-0.21, 0.66, 0.2), (-0.21, 0.65, 0.06)]  # 20-23 hind L
    E = [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 6), (6, 7), (2, 8), (8, 9), (9, 10), (10, 11), (2, 12), (12, 13), (13, 14), (14, 15),
         (0, 16), (16, 17), (17, 18), (18, 19), (0, 20), (20, 21), (21, 22), (22, 23)]
    R = [(0.36, 0.4), (0.38, 0.4), (0.36, 0.42), (0.24, 0.26), 0.19, 0.17, (0.23, 0.22), (0.17, 0.15),
         0.15, 0.08, 0.065, 0.075, 0.15, 0.08, 0.065, 0.075, 0.18, 0.09, 0.065, 0.075, 0.18, 0.09, 0.065, 0.075]
    parts = [skin_body("zetes_body", V, E, R, coat)]
    for x in (0.21, -0.21):
        for y in (-0.61, 0.65):
            parts.append(prim("cyl", "hoof", hoof, (x, y, 0.06), (0.095, 0.1, 0.12), seg=14, top=0.82))
    # eyes: big and glossy, two catchlights; blush; ears with pink insides
    for s in (1, -1):
        parts.append(prim("sphere", "eye", eye, (s * 0.165, -1.18, 2.14), (0.05, 0.06, 0.072)))
        parts.append(prim("sphere", "glint", glint, (s * 0.19, -1.215, 2.17), (0.012, 0.01, 0.014)))
        parts.append(prim("sphere", "glint2", glint, (s * 0.178, -1.225, 2.115), (0.006, 0.005, 0.007)))
        parts.append(prim("sphere", "blush", blush, (s * 0.17, -1.3, 2.02), (0.04, 0.03, 0.025)))
        parts.append(prim("cyl", "ear", coat, (s * 0.11, -0.95, 2.33), (0.07, 0.05, 0.2), rot=(0.25, s * 0.25, 0), seg=10, top=0.05))
        parts.append(prim("cyl", "earIn", pink, (s * 0.11, -0.985, 2.33), (0.04, 0.02, 0.15), rot=(0.25, s * 0.25, 0), seg=8, top=0.05))
    parts.append(prim("torus", "smile", eye, (0.0, -1.5, 1.9), (1, 1, 0.5), rot=(math.pi / 2, 0, 0.0), R=0.04, r=0.008, s1=12, s2=4))
    # mane: draped locks along the crest, a forelock, and a full tail
    locks = []
    for i in range(9):
        t = i / 8
        p = Vector((0.04, -0.93 + t * 0.4, 2.12 - t * 0.66))
        locks.append(prim("sphere", "lock", mane, p + Vector((0.07, 0, -0.06)), (0.07, 0.13, 0.24), rot=(0.55 - t * 0.3, 0.35, 0)))
    locks.append(prim("sphere", "forelock", mane, (0.0, -1.04, 2.24), (0.09, 0.1, 0.14), rot=(-0.5, 0, 0)))
    tail = skin_body("tail", [(0, 0.85, 1.28), (0, 1.12, 1.18), (0, 1.3, 0.85), (0.02, 1.3, 0.5), (0.04, 1.22, 0.3)],
                     [(0, 1), (1, 2), (2, 3), (3, 4)], [(0.08, 0.08), (0.13, 0.11), (0.15, 0.1), (0.14, 0.08), (0.07, 0.05)], mane)
    parts += locks + [tail]
    # lantern: strap round the chest, lantern hanging below the throat
    parts.append(prim("torus", "strap", brass, (0, -0.72, 1.42), (1, 1, 1), rot=(1.05, 0, 0), R=0.3, r=0.022, s1=32, s2=6))
    parts.append(prim("cyl", "lcap", brass, (0, -0.98, 1.02), (0.07, 0.07, 0.06), seg=6, top=0.3))
    parts.append(prim("cyl", "lglass", glass, (0, -0.98, 0.92), (0.06, 0.06, 0.15), seg=6))
    parts.append(prim("cyl", "lbase", brass, (0, -0.98, 0.83), (0.075, 0.075, 0.035), seg=6))
    body = join(parts, "zetes")
    root = bpy.data.objects.new("Zetes", None)
    bpy.context.scene.collection.objects.link(root)
    body.parent = root
    # wings: a bird's wing seen from above. Feathers root along a short arm from the shoulder and sweep back
    # toward the tail, longest at the tip, overlapping; a row of shorter coverts on top. The page beats each wing
    # about the body's long axis, so they stay separate nodes pivoting at the shoulder.
    for s, nm in ((1, "wingR"), (-1, "wingL")):
        piv = bpy.data.objects.new(nm, None)
        bpy.context.scene.collection.objects.link(piv)
        piv.location = (s * 0.24, -0.32, 1.6)
        piv.parent = root
        fs = []
        n = 11
        for i in range(n):
            t = i / (n - 1)
            base = Vector((s * (0.04 + t * 0.95), 0.02 + t * 0.12, 0.1 + math.sin(t * math.pi) * 0.12 - t * 0.04))
            ln = 0.42 + t * t * 0.55
            out = math.radians(8 + t * 38)  # tip feathers fan outward
            d = Vector((s * math.sin(out), math.cos(out), -0.08)).normalized()
            m = tip if i >= n - 4 else feather
            yaw = math.atan2(d.x, d.y)
            fs.append(prim("sphere", "primary", m, base + d * ln * 0.5, (0.075, ln * 0.5, 0.018), rot=(0, 0, -yaw), u=12, v=6))
        for i in range(8):
            t = i / 7
            base = Vector((s * (0.04 + t * 0.75), 0.0 + t * 0.08, 0.14 + math.sin(t * math.pi) * 0.12))
            ln = 0.3 + t * 0.12
            out = math.radians(5 + t * 25)
            d = Vector((s * math.sin(out), math.cos(out), -0.05)).normalized()
            yaw = math.atan2(d.x, d.y)
            fs.append(prim("sphere", "covert", feather, base + d * ln * 0.5 + Vector((0, 0, 0.025)), (0.085, ln * 0.5, 0.022), rot=(0, 0, -yaw), u=12, v=6))
        fs.append(prim("sphere", "arm", feather, (s * 0.45, 0.03, 0.2), (0.5, 0.09, 0.06), u=16, v=8))
        w = join(fs, nm + "_mesh")
        w.parent = piv
        w.location = (0, 0, 0)
        piv.rotation_euler = (0, s * -0.45, 0)  # raised a little at rest
    export(os.path.join(OUT, "zetes.glb"), [root])


if __name__ == "__main__":
    build_world()
    build_kit()
    build_zeno()
    build_zetes()
