"""The valley's shape as plain maths, shared by every Blender build step (no bpy here).
three.js axes: x east, y up, z south. The journey runs north (summit, z<0) to south (sea, z>0)."""
import math

SEA = 0.0
PEAK = (0.0, -142.0)       # the observatory summit (x, z)
PLATEAU_R, PLATEAU_Y = 17.0, 40.0
HEADLAND = (50.0, 90.0)    # lighthouse


def river_x(z):
    """Centre line of the river, a lazy S from the waterfall's foot to the river mouth."""
    return 22.0 * math.sin((z + 120.0) / 55.0) - 6.0


def floor_y(z):
    """Valley floor along the river: high under the falls, down to the sea."""
    pts = [(-110, 15.5), (-80, 11.0), (-40, 7.0), (0, 4.6), (40, 2.6), (66, 1.0), (76, -0.8), (92, -6.0), (150, -12.0)]
    if z <= pts[0][0]:
        return pts[0][1]
    for (z0, y0), (z1, y1) in zip(pts, pts[1:]):
        if z <= z1:
            t = (z - z0) / (z1 - z0)
            t = t * t * (3 - 2 * t)
            return y0 + (y1 - y0) * t
    return pts[-1][1]


def _hash(ix, iz):
    n = math.sin(ix * 127.1 + iz * 311.7) * 43758.5453
    return n - math.floor(n)


def vnoise(x, z):
    ix, iz = math.floor(x), math.floor(z)
    fx, fz = x - ix, z - iz
    fx, fz = fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)
    a, b = _hash(ix, iz), _hash(ix + 1, iz)
    c, d = _hash(ix, iz + 1), _hash(ix + 1, iz + 1)
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz


def fbm(x, z, o=4):
    v, a = 0.0, 0.5
    for _ in range(o):
        v += a * vnoise(x, z)
        x, z, a = x * 2.03, z * 2.03, a * 0.5
    return v


def town_mask(x, z):
    """The east hillside where the market town's terraces are: gentler slopes."""
    cx = river_x(z) + 22
    return max(0.0, 1 - ((x - cx) / 22) ** 2 - ((z - 8) / 34) ** 2)


def height(x, z):
    fl = floor_y(z)
    d = abs(x - river_x(z))
    wall = max(0.0, d - 13.0)
    rough = fbm(x * 0.035, z * 0.035) - 0.5
    fade = 0.35 + 0.65 * (1 - min(1, max(0, (z - 50) / 70)))   # ridges run lower into the sea
    mount = (wall ** 1.55) * 0.085 * (1 + 0.9 * rough) * fade
    tm = town_mask(x, z)
    mount = mount * (1 - 0.72 * tm) + tm * wall * 0.32       # terraced hill for the town
    h = fl + mount + rough * 1.6 * min(1, wall / 10)
    h -= 1.4 * math.exp(-(d * d) / 14.0) * (1 if z < 76 else 0)   # river channel
    # the summit: a flat plateau, cliffs all round
    r = math.hypot(x - PEAK[0], z - PEAK[1])
    peak = PLATEAU_Y + 0.25 * (1 - min(1, r / PLATEAU_R)) if r < PLATEAU_R else PLATEAU_Y - ((r - PLATEAU_R) ** 1.25) * 1.25 + rough * 4
    h = max(h, peak)
    # the headland for the lighthouse, and the coast falling into the sea
    hr = math.hypot(x - HEADLAND[0], z - HEADLAND[1])
    h = max(h, 9.0 * math.exp(-(hr * hr) / 260.0) + (rough * 1.5 if hr < 20 else 0) - 0.5)
    return h
