"""Zetes and Zeno for Lantern Valley, iteration 2: closer to the round 11 Zetes and the Zeno mascot sheet,
each one skinned mesh on an armature with animation clips the page plays and cross-fades.

Bodies are metaballs (smooth unions of balls, capsules and ellipsoids) turned into meshes; face, mane, tail,
wings and lantern are separate shapes joined in with rigid weights. Body weights come from distance to each
bone's segment (two nearest bones, smooth falloff), which is predictable and needs no UI.

Zetes clips: idle, walk, fly, hello, doze.   Zeno clips: soak, sleep, wake, wave.
Front faces Blender -y (three.js +z).
Run: /tmp/bpyenv/bin/python blender/mascots.py
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Vector, Euler  # noqa: E402

from bkit import export, join, mat, prim, reset  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "out", "shared")
FPS = 24


# ---------------------------------------------------------------- metaball bodies
def meta_body(name, elements, material, res=0.045, threshold=0.6):
    mb = bpy.data.metaballs.new(name)
    mb.resolution = mb.render_resolution = res
    mb.threshold = threshold
    o = bpy.data.objects.new(name + "_mb", mb)
    bpy.context.scene.collection.objects.link(o)
    for el in elements:
        kind = el[0]
        e = mb.elements.new()
        e.stiffness = 2.0
        if kind == "ball":
            _, c, r = el[:3]
            e.type, e.co, e.radius = "BALL", c, r
        elif kind == "cap":
            _, a, b, r = el[:4]
            a, b = Vector(a), Vector(b)
            e.type, e.co, e.radius = "CAPSULE", (a + b) / 2, r
            e.size_x = (b - a).length / 2
            e.rotation = Vector((1, 0, 0)).rotation_difference((b - a).normalized())
        elif kind == "ell":
            _, c, size, r = el[:4]
            e.type, e.co, e.radius = "ELLIPSOID", c, r
            e.size_x, e.size_y, e.size_z = size
            if len(el) > 5:
                e.rotation = Euler(el[5]).to_quaternion()
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bpy.data.objects.remove(o)
    body = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(body)
    me.materials.append(material)
    # tidy: merge close verts, one smoothing pass, smooth shading
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
    bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    return body


def lock(name, pts, r0, r1, material, flat=0.4):
    """A flattened, tapering lock of hair along a polyline (a curve with an elliptical bevel)."""
    prof = bpy.data.curves.new(name + "_p", "CURVE")
    sp = prof.splines.new("POLY")
    n = 10
    sp.points.add(n - 1)
    for i in range(n):
        a = i / n * math.tau
        sp.points[i].co = (math.cos(a), math.sin(a) * flat, 0, 1)
    sp.use_cyclic_u = True
    po = bpy.data.objects.new(name + "_p", prof)
    bpy.context.scene.collection.objects.link(po)
    cd = bpy.data.curves.new(name, "CURVE")
    cd.dimensions = "3D"
    cd.bevel_mode = "OBJECT"
    cd.bevel_object = po
    cd.use_fill_caps = True
    s = cd.splines.new("POLY")
    s.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        t = i / (len(pts) - 1)
        s.points[i].co = (*p, 1)
        s.points[i].radius = r0 + (r1 - r0) * t
    co = bpy.data.objects.new(name, cd)
    bpy.context.scene.collection.objects.link(co)
    cd.materials.append(material)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(co.evaluated_get(dg))
    bpy.data.objects.remove(co)
    bpy.data.objects.remove(po)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    me.materials.append(material)
    me.shade_smooth()
    return o


def curve_pts(a, ctrl, b, n=7):
    a, ctrl, b = Vector(a), Vector(ctrl), Vector(b)
    return [tuple(a * (1 - t) ** 2 + ctrl * 2 * (1 - t) * t + b * t * t) for t in (i / (n - 1) for i in range(n))]


# ---------------------------------------------------------------- rigging
def make_armature(name, bones):
    """bones: list of (name, head, tail, parent or None). Roll 0."""
    arm = bpy.data.armatures.new(name)
    ao = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(ao)
    bpy.context.view_layer.objects.active = ao
    bpy.ops.object.select_all(action="DESELECT")
    ao.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for bn, h, t, par in bones:
        eb = arm.edit_bones.new(bn)
        eb.head, eb.tail = h, t
        eb.roll = 0
        if par:
            eb.parent = arm.edit_bones[par]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    return ao


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length


def weight_by_distance(obj, ao, names, k=2, power=4.0):
    segs = {bn: (ao.data.bones[bn].head_local.copy(), ao.data.bones[bn].tail_local.copy()) for bn in names}
    groups = {bn: obj.vertex_groups.get(bn) or obj.vertex_groups.new(name=bn) for bn in names}
    for v in obj.data.vertices:
        p = obj.matrix_world @ v.co
        ds = sorted(((seg_dist(p, *segs[bn]), bn) for bn in names))[:k]
        ws = [1 / max(d, 0.01) ** power for d, _ in ds]
        tot = sum(ws)
        for (d, bn), w in zip(ds, ws):
            groups[bn].add([v.index], w / tot, "REPLACE")


def weight_rigid(obj, bone):
    g = obj.vertex_groups.get(bone) or obj.vertex_groups.new(name=bone)
    g.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")


def bind(mesh, ao):
    mesh.parent = ao
    m = mesh.modifiers.new("arm", "ARMATURE")
    m.object = ao


# ---------------------------------------------------------------- clips
def clip(ao, name, length, keys):
    """keys: {bone: [(frame, (rx, ry, rz) degrees)], '@loc': {bone: [(frame, (x, y, z))]}}. Loops: last key = first."""
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    ao.animation_data_create()
    ao.animation_data.action = act
    for pb in ao.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)
    for bn, ks in keys.items():
        if bn == "@loc":
            continue
        pb = ao.pose.bones[bn]
        for f, r in ks:
            pb.rotation_euler = tuple(math.radians(v) for v in r)
            pb.keyframe_insert("rotation_euler", frame=f)
    for bn, ks in keys.get("@loc", {}).items():
        pb = ao.pose.bones[bn]
        for f, l in ks:
            pb.location = l
            pb.keyframe_insert("location", frame=f)
    act.frame_range = (0, length)
    ao.animation_data.action = None
    return act


def cyc(n, f, amp, phase=0.0, axis=0, base=(0, 0, 0)):
    """Keys for a sine on one axis over n frames, sampled every f frames."""
    out = []
    for fr in range(0, n + 1, f):
        v = list(base)
        v[axis] += amp * math.sin((fr / n + phase) * math.tau)
        out.append((fr, tuple(v)))
    return out


# ---------------------------------------------------------------- Zetes
# Metaball sizes are given as the radius you SEE: a ball of influence r shows at about 0.574 r, an ellipsoid
# at about 0.553 r times its size (measured). These helpers take visible sizes.
def BALL(c, R):
    return ("ball", c, R / 0.574)


def CAP(a, b, R):
    return ("cap", a, b, R / 0.574)


def ELL(c, half):
    return ("ell", c, half, 1 / 0.553)


def surface(bvh, origin, target):
    """First hit on the body from origin toward target: (point, normal)."""
    o, t = Vector(origin), Vector(target)
    hit = bvh.ray_cast(o, (t - o).normalized(), 10)
    if hit[0] is None:
        return t, (o - t).normalized()
    return hit[0], hit[1]


def oriented(kind, name, material, at, normal, half, along=None, sink=0.0, **kw):
    """A primitive whose thin (local y) axis lies along the surface normal, sunk a little into the body."""
    n = Vector(normal).normalized()
    o = prim(kind, name, material, (0, 0, 0), (half[0], half[1], half[2]), **kw)
    q = Vector((0, -1, 0)).rotation_difference(n)
    c = Vector(at) - n * sink
    for v in o.data.vertices:
        v.co = c + q @ v.co
    return o


def build_zetes():
    from mathutils.bvhtree import BVHTree
    reset()
    coat, mane = mat("coat", "#EEF0F6", 0.7), mat("mane", "#AFC2E4", 0.55)
    hoof, pink = mat("hoof", "#8E9BB8", 0.35), mat("innerEar", "#F2BFCB", 0.7)
    eye, glint, blush = mat("eye", "#10111F", 0.06), mat("glint", "#FFFFFF", 0.2, emit="#FFFFFF", strength=2.5), mat("blush", "#F6C4CE", 0.7)
    brass, glass = mat("brass", "#C89A45", 0.3, 0.85), mat("lanternGlass", "#FFE9B8", 0.3, emit="#F2B661", strength=2.4)
    feather, tip = mat("feather", "#F7F8FC", 0.7), mat("featherTip", "#C6D3EE", 0.65)

    E = [ELL((0, 0.02, 1.18), (0.29, 0.58, 0.31)), BALL((0, -0.47, 1.21), 0.35), BALL((0, 0.54, 1.24), 0.33),
         CAP((0, -0.6, 1.4), (0, -0.86, 1.9), 0.2), CAP((0, -0.86, 1.9), (0, -0.97, 2.12), 0.17),
         # a big, cute head (round 11): round cranium, full cheeks, soft wide muzzle, set forward and a little low
         BALL((0, -1.06, 2.22), 0.27), BALL((0.12, -1.13, 2.1), 0.17), BALL((-0.12, -1.13, 2.1), 0.17),
         ELL((0, -1.33, 2.03), (0.165, 0.17, 0.145)), BALL((0, -1.2, 1.99), 0.16)]
    for s in (1, -1):
        E += [CAP((s * 0.19, -0.54, 1.05), (s * 0.2, -0.6, 0.6), 0.1), BALL((s * 0.2, -0.6, 0.6), 0.082),
              CAP((s * 0.2, -0.6, 0.6), (s * 0.205, -0.62, 0.15), 0.064), BALL((s * 0.205, -0.62, 0.17), 0.074),
              ELL((s * 0.17, 0.55, 0.98), (0.14, 0.24, 0.3)), CAP((s * 0.2, 0.64, 0.78), (s * 0.205, 0.76, 0.53), 0.088),
              BALL((s * 0.205, 0.76, 0.53), 0.078), CAP((s * 0.205, 0.76, 0.53), (s * 0.205, 0.68, 0.15), 0.06),
              BALL((s * 0.205, 0.68, 0.17), 0.072)]
    b = meta_body("zetes_body", E, coat, res=0.03)
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(b, dg)
    parts = []
    for x in (0.205, -0.205):
        for y in (-0.62, 0.68):
            name = ("F" if y < 0 else "H") + ("L" if x > 0 else "R") + "_hoof"
            parts.append((prim("cyl", "hoof", hoof, (x, y, 0.065), (0.092, 0.098, 0.13), seg=18, top=0.86), name))
    # face, placed ON the surface by casting rays at the head
    for s in (1, -1):
        p, n = surface(bvh, (s * 0.55, -1.75, 2.3), (s * 0.13, -1.08, 2.2))
        parts.append((oriented("sphere", "eye", eye, p, n, (0.07, 0.04, 0.088), sink=0.012, u=20, v=14), "head"))
        for off, r in (((0.022, 0.03), 0.018), ((-0.012, -0.03), 0.009)):
            g = p + n * 0.03 + Vector((s * off[0], 0, off[1]))
            parts.append((prim("sphere", "glint", glint, g, (r, r * 0.6, r)), "head"))
        p2, n2 = surface(bvh, (s * 0.7, -1.7, 2.0), (s * 0.12, -1.2, 2.05))
        parts.append((oriented("sphere", "blush", blush, p2, n2, (0.055, 0.012, 0.035), sink=0.003), "head"))
        p3, n3 = surface(bvh, (s * 0.2, -1.4, 3.0), (s * 0.12, -1.0, 2.3))
        ear = prim("cyl", "ear", coat, p3 + Vector((0, 0, 0.1)), (0.075, 0.048, 0.22), rot=(0.25, s * 0.32, 0), seg=12, top=0.06)
        earin = prim("cyl", "earIn", pink, p3 + Vector((s * -0.005, -0.03, 0.1)), (0.045, 0.02, 0.16), rot=(0.25, s * 0.32, 0), seg=10, top=0.06)
        parts += [(ear, "head"), (earin, "head")]
        p4, n4 = surface(bvh, (s * 0.15, -2.0, 2.1), (s * 0.07, -1.3, 2.05))
        parts.append((oriented("sphere", "nostril", eye, p4, n4, (0.016, 0.01, 0.011), sink=0.004), "head"))
    p5, n5 = surface(bvh, (0.08, -2.0, 1.88), (0.03, -1.3, 1.97))
    parts.append((oriented("torus", "smile", eye, p5, n5, (1, 1, 0.5), sink=0.002, R=0.04, r=0.008, s1=12, s2=4), "head"))
    # mane: locks rooted on the crest (found by casting down onto the neck), draping to the right
    for i in range(11):
        t = i / 10
        cx, cy, cz = 0.0, -0.98 + t * 0.44, 2.35 - t * 0.78
        p, n = surface(bvh, (cx, cy - 0.05, cz + 0.6), (cx, cy, cz - 0.2))
        side = 1 if i % 4 else -0.35
        a = p - n * 0.03
        ctrl = a + Vector((0.15 * side, 0.08, 0.07))
        end = a + Vector((0.27 * side, 0.15 + t * 0.06, -0.34 - t * 0.1))
        parts.append((lock("mane%d" % i, curve_pts(a, ctrl, end), 0.1, 0.03, mane, 0.42), "neck2" if t < 0.5 else "neck1"))
    p, n = surface(bvh, (0, -1.05, 2.9), (0, -1.06, 2.2))
    for dx, ln in ((-0.03, 1.0), (0.05, 0.75)):
        a = p + Vector((dx, 0, -0.02))
        parts.append((lock("forelock", curve_pts(a, a + Vector((dx * 2 - 0.04, -0.2, 0.02)), a + Vector((-0.13 * ln, -0.27, -0.16 * ln))), 0.09, 0.025, mane, 0.5), "head"))
    tails = []
    p, n = surface(bvh, (0, 1.4, 1.42), (0, 0.6, 1.3))
    for i, dx in enumerate((-0.06, 0.0, 0.06, -0.025, 0.035)):
        a = p + Vector((dx * 0.5, -0.04, 0))
        ctrl = a + Vector((dx, 0.36, -0.02 - i * 0.03))
        end = a + Vector((dx * 1.8, 0.48 + (i % 2) * 0.06, -0.92 + i * 0.05))
        tails.append(lock("tail%d" % i, curve_pts(a, ctrl, end, 9), 0.1, 0.035, mane, 0.55))
    # lantern on a chest strap
    parts += [(prim("torus", "strap", brass, (0, -0.73, 1.47), (1, 1.12, 1), rot=(1.0, 0, 0), R=0.3, r=0.022, s1=36, s2=6), "chest"),
              (prim("cyl", "lcap", brass, (0, -0.97, 1.08), (0.072, 0.072, 0.07), seg=6, top=0.3), "chest"),
              (prim("cyl", "lglass", glass, (0, -0.97, 0.965), (0.062, 0.062, 0.16), seg=6), "chest"),
              (prim("cyl", "lbase", brass, (0, -0.97, 0.87), (0.078, 0.078, 0.04), seg=6), "chest")]
    # wings: an arm rising up and out from the shoulder; long primaries hang from its outer half and sweep
    # back, overlapping; secondaries along the inner half; two rows of shorter coverts on top. Cloud-blue tips.
    wing_parts = []
    for s, side in ((1, "R"), (-1, "L")):
        sh = Vector((s * 0.22, -0.3, 1.6))
        arm = lambda t: sh + Vector((s * 0.78 * t, 0.12 * t, 0.62 * t + 0.12 * math.sin(math.pi * t)))  # noqa: E731
        for row, (n, t0, l0, l1, w, lift) in enumerate(((14, 0.08, 0.38, 0.78, 0.075, 0.0), (11, 0.1, 0.26, 0.42, 0.072, 0.03), (8, 0.12, 0.16, 0.24, 0.07, 0.055))):
            for i in range(n):
                t = t0 + (1 - t0) * i / (n - 1)
                a = arm(t)
                ad = (arm(min(1, t + 0.02)) - arm(max(0, t - 0.02))).normalized()
                back = Vector((s * 0.15 * t, 1.0, -0.55 + 0.25 * t)).normalized()
                ln = l0 + (l1 - l0) * (t ** 1.6)
                nrm = ad.cross(back).normalized()
                c = a + back * ln * 0.48 + nrm * lift * (1 if s > 0 else -1)
                o = prim("sphere", "feather", tip if (row == 0 and t > 0.55) else feather, (0, 0, 0), (w, ln * 0.5, 0.016), u=10, v=6)
                # local y -> back, local x -> along the arm, local z -> the wing's normal
                from mathutils import Matrix
                Mx = Matrix((ad, back, ad.cross(back).normalized())).transposed()
                for v in o.data.vertices:
                    v.co = c + Mx @ v.co
                wing_parts.append((o, ("wing%s1" if t < 0.5 else "wing%s2") % side))
        for t0, t1 in ((0.0, 0.5), (0.5, 1.0)):
            a, bb = arm(t0), arm(t1)
            wing_parts.append((lock("warm", [tuple(arm(t0 + (t1 - t0) * k / 5)) for k in range(6)], 0.06 if t0 == 0 else 0.045, 0.045 if t0 == 0 else 0.03, feather, 0.7),
                               "wing%s1" % side if t0 == 0 else "wing%s2" % side))

    bones = [("root", (0, 0, 0), (0, 0.4, 0), None), ("hips", (0, 0.55, 1.22), (0, -0.25, 1.25), "root"),
             ("chest", (0, -0.25, 1.25), (0, -0.7, 1.45), "hips"), ("neck1", (0, -0.7, 1.45), (0, -0.84, 1.78), "chest"),
             ("neck2", (0, -0.84, 1.78), (0, -0.97, 2.08), "neck1"), ("head", (0, -0.97, 2.08), (0, -1.45, 2.0), "neck2"),
             ("tail1", (0, 0.9, 1.32), (0, 1.15, 1.15), "hips"), ("tail2", (0, 1.15, 1.15), (0, 1.27, 0.82), "tail1"),
             ("tail3", (0, 1.27, 0.82), (0, 1.33, 0.42), "tail2")]
    for s, side in ((1, "R"), (-1, "L")):
        fx, hx = "F" + ("L" if s > 0 else "R"), "H" + ("L" if s > 0 else "R")
        bones += [(fx + "_upper", (s * 0.19, -0.54, 1.08), (s * 0.2, -0.6, 0.6), "chest"), (fx + "_lower", (s * 0.2, -0.6, 0.6), (s * 0.205, -0.62, 0.17), fx + "_upper"),
                  (fx + "_hoof", (s * 0.205, -0.62, 0.17), (s * 0.205, -0.66, 0.0), fx + "_lower"),
                  (hx + "_upper", (s * 0.18, 0.56, 1.1), (s * 0.205, 0.76, 0.53), "hips"), (hx + "_lower", (s * 0.205, 0.76, 0.53), (s * 0.205, 0.68, 0.17), hx + "_upper"),
                  (hx + "_hoof", (s * 0.205, 0.68, 0.17), (s * 0.205, 0.64, 0.0), hx + "_lower"),
                  ("wing%s1" % side, (s * 0.22, -0.3, 1.6), (s * 0.61, -0.24, 2.03), "chest"), ("wing%s2" % side, (s * 0.61, -0.24, 2.03), (s * 1.0, -0.18, 2.22), "wing%s1" % side)]
    ao = make_armature("Zetes", bones)
    weight_by_distance(b, ao, ["hips", "chest", "neck1", "neck2", "head"] + [bn for bn, *_ in bones if bn[:2] in ("FL", "FR", "HL", "HR")])
    for t in tails:
        weight_by_distance(t, ao, ["tail1", "tail2", "tail3"])
    for o, bn in parts + wing_parts:
        weight_rigid(o, bn)
    mesh = join([b] + tails + [o for o, _ in parts + wing_parts], "zetes")
    bind(mesh, ao)
    zetes_clips(ao)
    root = bpy.data.objects.new("ZetesRoot", None)
    bpy.context.scene.collection.objects.link(root)
    ao.parent = root
    export(os.path.join(OUT, "zetes.glb"), [root], anim=True)
    return ao


def zetes_clips(ao):
    n = 48
    clip(ao, "idle", n, {"neck1": cyc(n, 6, 2.5), "head": cyc(n, 6, 3, 0.25), "tail1": cyc(n, 6, 7, 0.1, 2), "tail2": cyc(n, 6, 9, 0.3, 2),
                          "wingL1": cyc(n, 12, 3, 0.0, 0), "wingR1": cyc(n, 12, 3, 0.0, 0), "chest": cyc(n, 12, 1.0)})
    n = 24
    gait = {}
    for bn, ph in (("HL", 0.0), ("FL", 0.25), ("HR", 0.5), ("FR", 0.75)):
        gait[bn + "_upper"] = cyc(n, 3, 20, ph)
        gait[bn + "_lower"] = [(f, (max(0, math.sin((f / n + ph + 0.25) * math.tau)) * (35 if bn[0] == "F" else -30), 0, 0)) for f in range(0, n + 1, 3)]
    gait.update({"neck1": cyc(n, 3, 3), "head": cyc(n, 3, -4), "tail1": cyc(n, 6, 6, 0, 2),
                 "@loc": {"root": [(f, (0, 0, 0.03 * abs(math.sin(f / n * 2 * math.tau)))) for f in range(0, n + 1, 3)]}})
    clip(ao, "walk", n, gait)
    n = 16
    hold = lambda v: [(0, v), (n, v)]  # noqa: E731
    clip(ao, "fly", n, {"FL_upper": hold((-70, 0, 0)), "FR_upper": hold((-70, 0, 0)), "FL_lower": hold((110, 0, 0)), "FR_lower": hold((110, 0, 0)),
                         "HL_upper": hold((35, 0, 0)), "HR_upper": hold((35, 0, 0)), "HL_lower": hold((-35, 0, 0)), "HR_lower": hold((-35, 0, 0)),
                         "neck1": hold((-12, 0, 0)), "head": cyc(n, 4, 2, 0, 0, (14, 0, 0)),
                         "tail1": cyc(n, 4, 4, 0.2, 0, (-35, 0, 0)), "tail2": cyc(n, 4, 6, 0.4, 0, (-10, 0, 0)),
                         "wingL1": cyc(n, 2, 42, 0.0, 0, (8, 0, 0)), "wingR1": cyc(n, 2, 42, 0.0, 0, (8, 0, 0)),
                         "wingL2": cyc(n, 2, 24, -0.12, 0), "wingR2": cyc(n, 2, 24, -0.12, 0),
                         "@loc": {"root": cyc(n, 2, 0.06, 0.25, 2)}})
    n = 36
    clip(ao, "hello", n, {"FR_upper": [(0, (0, 0, 0)), (8, (-55, 0, 0)), (14, (-48, 0, 0)), (20, (-55, 0, 0)), (28, (0, 0, 0)), (n, (0, 0, 0))],
                           "FR_lower": [(0, (0, 0, 0)), (8, (85, 0, 0)), (28, (0, 0, 0)), (n, (0, 0, 0))],
                           "neck1": [(0, (0, 0, 0)), (10, (-8, 0, 0)), (18, (4, 0, 0)), (26, (-6, 0, 0)), (n, (0, 0, 0))],
                           "head": [(0, (0, 0, 0)), (10, (8, 0, 6)), (18, (-4, 0, -4)), (26, (6, 0, 4)), (n, (0, 0, 0))],
                           "wingL1": [(0, (0, 0, 0)), (12, (25, 0, 0)), (18, (-5, 0, 0)), (24, (20, 0, 0)), (n, (0, 0, 0))],
                           "wingR1": [(0, (0, 0, 0)), (12, (25, 0, 0)), (18, (-5, 0, 0)), (24, (20, 0, 0)), (n, (0, 0, 0))]})
    n = 48
    clip(ao, "doze", n, {"neck1": cyc(n, 12, 2, 0, 0, (22, 0, 0)), "neck2": hold((16, 0, 0)) if False else [(0, (16, 0, 0)), (n, (16, 0, 0))],
                          "head": [(0, (12, 0, 0)), (n, (12, 0, 0))],
                          "wingL1": [(0, (-35, 0, 0)), (n, (-35, 0, 0))], "wingR1": [(0, (-35, 0, 0)), (n, (-35, 0, 0))],
                          "tail1": [(0, (10, 0, 0)), (n, (10, 0, 0))]})


# ---------------------------------------------------------------- Zeno
def build_zeno():
    """The mascot sheet's snow monkey (no towel on the studio site): big egg-shaped head, heart-shaped pink face,
    small dark eyes with a glint, open smile, blush, pale belly, pink paws, shaded feet, curled tail, slim build.
    Built sitting (the onsen pose); about 0.9 m tall. Same raycast placement as Zetes for the face."""
    from mathutils.bvhtree import BVHTree
    reset()
    fur, shade, belly = mat("fur", "#DCD3C6", 0.95), mat("furShade", "#C7BCAD", 0.95), mat("belly", "#E9E2D7", 0.95)
    face, ear, paw = mat("face", "#F0C1B9", 0.7), mat("ear", "#EDB3AC", 0.7), mat("paw", "#E9B8B0", 0.75)
    eye, glint, blush = mat("eye", "#16141A", 0.15), mat("glint", "#FFFFFF", 0.2, emit="#FFFFFF", strength=2), mat("blush", "#E99A95", 0.7)
    mouth = mat("mouth", "#8C3B3B", 0.6)
    E = [ELL((0, 0, 0.33), (0.155, 0.135, 0.2)), BALL((0, -0.035, 0.25), 0.155), CAP((0, 0, 0.46), (0, -0.01, 0.54), 0.08)]
    for s in (1, -1):
        E += [CAP((s * 0.09, -0.02, 0.16), (s * 0.12, -0.18, 0.15), 0.068), CAP((s * 0.12, -0.18, 0.15), (s * 0.12, -0.22, 0.04), 0.058)]
    b = meta_body("zeno_body", E, fur, res=0.016)
    # arms are their own meshes, so raising them doesn't drag the body's skin
    arms = {side: meta_body("zeno_arm" + side, [BALL((s * 0.14, 0, 0.45), 0.052), CAP((s * 0.14, 0, 0.45), (s * 0.21, -0.05, 0.32), 0.05),
                                                 CAP((s * 0.21, -0.05, 0.32), (s * 0.16, -0.17, 0.21), 0.046)], fur, res=0.014)
            for s, side in ((1, "R"), (-1, "L"))}
    head = meta_body("zeno_head", [ELL((0, -0.02, 0.73), (0.2, 0.185, 0.225)), BALL((0, -0.02, 0.66), 0.17)], fur, res=0.016)
    tail = meta_body("zeno_tail", [CAP((0, 0.12, 0.16), (0.03, 0.26, 0.15), 0.035), CAP((0.03, 0.26, 0.15), (0.1, 0.31, 0.24), 0.032),
                                    CAP((0.1, 0.31, 0.24), (0.07, 0.27, 0.32), 0.03)], fur, res=0.012)
    dg = bpy.context.evaluated_depsgraph_get()
    hb = BVHTree.FromObject(head, dg)
    bb = BVHTree.FromObject(b, dg)
    parts = []
    # the heart-shaped face: two upper lobes round the eyes and a rounder chin, pressed onto the head
    for s in (1, -1):
        p, n = surface(hb, (s * 0.2, -0.9, 0.85), (s * 0.05, -0.02, 0.74))
        parts.append((oriented("sphere", "lobe", face, p, n, (0.1, 0.028, 0.095), sink=0.02), "head"))
    p, n = surface(hb, (0, -0.9, 0.6), (0, -0.02, 0.66))
    parts.append((oriented("sphere", "chin", face, p, n, (0.125, 0.032, 0.1), sink=0.02), "head"))
    for s in (1, -1):
        p, n = surface(hb, (s * 0.25, -0.9, 0.84), (s * 0.06, -0.02, 0.74))
        parts.append((oriented("sphere", "eye", eye, p + n * 0.012, n, (0.022, 0.012, 0.028)), "head"))
        parts.append((prim("sphere", "glint", glint, p + n * 0.024 + Vector((s * 0.006, 0, 0.01)), (0.007, 0.005, 0.007)), "head"))
        p2, n2 = surface(hb, (s * 0.5, -0.8, 0.62), (s * 0.1, -0.02, 0.68))
        parts.append((oriented("sphere", "blush", blush, p2 + n2 * 0.01, n2, (0.03, 0.008, 0.018)), "head"))
        p3, n3 = surface(hb, (s * 1.0, 0.0, 0.75), (0, -0.01, 0.74))
        parts.append((oriented("sphere", "ear", ear, p3, n3, (0.048, 0.02, 0.058), sink=0.005), "head"))
    p, n = surface(hb, (0, -0.9, 0.5), (0, -0.02, 0.62))
    parts.append((oriented("sphere", "mouth", mouth, p + n * 0.018, n, (0.034, 0.008, 0.014)), "head"))
    for s in (1, -1):
        p, n = surface(hb, (s * 0.03, -0.9, 0.7), (s * 0.015, -0.02, 0.69))
        parts.append((prim("sphere", "nostril", eye, p + n * 0.016, (0.007, 0.005, 0.006)), "head"))
    p, n = surface(bb, (0, -0.8, 0.28), (0, 0, 0.3))
    parts.append((oriented("sphere", "belly", belly, p, n, (0.12, 0.03, 0.15), sink=0.01), "hips"))
    for s, side in ((1, "R"), (-1, "L")):
        parts.append((prim("sphere", "hand", paw, (s * 0.16, -0.19, 0.2), (0.048, 0.052, 0.042)), "arm%s2" % side))
        parts.append((prim("sphere", "foot", paw, (s * 0.12, -0.25, 0.03), (0.052, 0.075, 0.035)), "leg%s2" % side))
    parts.append((prim("sphere", "seat", shade, (0, 0.02, 0.1), (0.17, 0.15, 0.08)), "hips"))
    bones = [("root", (0, 0, 0), (0, 0.15, 0), None), ("hips", (0, 0, 0.12), (0, 0, 0.36), "root"),
             ("chest", (0, 0, 0.36), (0, -0.01, 0.5), "hips"), ("head", (0, -0.01, 0.5), (0, -0.02, 0.96), "chest"),
             ("tail1", (0, 0.12, 0.16), (0.03, 0.26, 0.15), "hips"), ("tail2", (0.03, 0.26, 0.15), (0.1, 0.31, 0.24), "tail1"), ("tail3", (0.1, 0.31, 0.24), (0.07, 0.27, 0.33), "tail2")]
    for s, side in ((1, "R"), (-1, "L")):
        bones += [("arm%s1" % side, (s * 0.14, 0, 0.45), (s * 0.21, -0.05, 0.32), "chest"), ("arm%s2" % side, (s * 0.21, -0.05, 0.32), (s * 0.16, -0.19, 0.2), "arm%s1" % side),
                  ("leg%s1" % side, (s * 0.09, -0.02, 0.16), (s * 0.12, -0.18, 0.15), "hips"), ("leg%s2" % side, (s * 0.12, -0.18, 0.15), (s * 0.12, -0.24, 0.02), "leg%s1" % side)]
    ao = make_armature("Zeno", bones)
    weight_by_distance(b, ao, ["hips", "chest"] + [bn for bn, *_ in bones if bn.startswith("leg")])
    weight_rigid(head, "head")
    weight_by_distance(tail, ao, ["tail1", "tail2", "tail3"])
    for side, o in arms.items():
        weight_by_distance(o, ao, ["arm%s1" % side, "arm%s2" % side])
    for o, bn in parts:
        weight_rigid(o, bn)
    mesh = join([b, head, tail] + list(arms.values()) + [o for o, _ in parts], "zeno")
    bind(mesh, ao)
    n = 48
    hold = lambda v, m=n: [(0, v), (m, v)]  # noqa: E731
    clip(ao, "soak", n, {"head": cyc(n, 6, 5, 0, 2), "chest": cyc(n, 6, 2, 0.25), "tail3": cyc(n, 6, 14, 0, 2),
                         "armL1": hold((0, 0, 35)), "armR1": hold((0, 0, -35))})
    clip(ao, "sleep", n, {"head": cyc(n, 12, 2, 0, 0, (18, 0, 10)), "chest": cyc(n, 12, 2, 0, 0, (6, 0, 0)),
                          "armL1": hold((0, 0, 35)), "armR1": hold((0, 0, -35))})
    n = 36
    clip(ao, "wake", n, {"armL1": [(0, (0, 0, 35)), (14, (0, 0, 150)), (24, (0, 0, 150)), (n, (0, 0, 35))],
                         "armR1": [(0, (0, 0, -35)), (14, (0, 0, -150)), (24, (0, 0, -150)), (n, (0, 0, -35))],
                         "head": [(0, (18, 0, 0)), (14, (-14, 0, 0)), (24, (-14, 0, 0)), (n, (0, 0, 0))],
                         "chest": [(0, (6, 0, 0)), (14, (-8, 0, 0)), (n, (0, 0, 0))]})
    n = 24
    clip(ao, "wave", n, {"armR1": hold((-50, 0, -115), n), "armR2": cyc(n, 3, 30, 0, 2), "armL1": hold((0, 0, 35), n), "head": cyc(n, 6, 6, 0, 2)})
    root = bpy.data.objects.new("ZenoRoot", None)
    bpy.context.scene.collection.objects.link(root)
    ao.parent = root
    export(os.path.join(OUT, "zeno.glb"), [root], anim=True)
    return ao


def render_poses(ao, clips, prefix, cam_loc, cam_rot, lens=50, size=(420, 420)):
    """Quick Cycles stills of each clip at a few frames, for checking poses (not shipped)."""
    sc = bpy.context.scene
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.location, cam.rotation_euler, cam.data.lens = cam_loc, cam_rot, lens
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (0.9, 0.3, -0.5)
    sc.collection.objects.link(sun)
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.32, 0.36, 0.5, 1)
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 10
    sc.render.resolution_x, sc.render.resolution_y = size
    for name, frame in clips:
        ao.animation_data_create()
        ao.animation_data.action = bpy.data.actions[name]
        sc.frame_set(frame)
        sc.render.filepath = os.path.join(os.path.dirname(OUT), "shots", "%s_%s_%d.png" % (prefix, name, frame))
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    want = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["zetes", "zeno"]
    preview = "preview" in want
    if "zetes" in want:
        ao = build_zetes()
        if preview:
            render_poses(ao, [("idle", 0), ("walk", 6), ("fly", 0), ("fly", 8), ("hello", 12), ("doze", 0)], "zetes", (3.4, -4.2, 2.3), (math.radians(78), 0, math.radians(40)), 40)
            render_poses(ao, [("fly", 4), ("fly", 12)], "zetesF", (0, -5.5, 1.6), (math.radians(88), 0, 0), 40)
            render_poses(ao, [("idle", 0)], "zetesB", (-3.0, 4.0, 3.2), (math.radians(68), 0, math.radians(-143)), 40)
    if "zeno" in want:
        ao = build_zeno()
        if preview:
            render_poses(ao, [("soak", 0), ("sleep", 0), ("wake", 18), ("wave", 6)], "zeno", (0.7, -2.2, 0.75), (math.radians(84), 0, math.radians(17)), 50, (300, 380))
