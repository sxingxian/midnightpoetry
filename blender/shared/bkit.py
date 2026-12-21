"""Shared Blender helpers for the Lantern Valley build (materials, primitives, joins, export, skin bodies)."""
import math
import os
import random

import bpy
import bmesh
from mathutils import Matrix, Vector, noise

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


def export(path, objs, anim=False):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
        for c in o.children_recursive:
            c.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True,
                              export_yup=True, export_draco_mesh_compression_enable=False, export_animations=anim, export_animation_mode="ACTIONS", export_vertex_color="ACTIVE",
                              export_lights=False, export_cameras=False)
    print("wrote", os.path.basename(path), os.path.getsize(path) // 1024, "KB")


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
    for p in [x for x in coll.objects if x.name.startswith(name) and x.type == "MESH"]:
        used = {pp.material_index for pp in p.data.polygons}
        keep = [p.data.materials[i] for i in sorted(used)]
        p.data.materials.clear()
        for m in keep:
            p.data.materials.append(m)
        for pp in p.data.polygons:
            pp.material_index = 0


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


