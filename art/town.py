"""The things in the five town levels: Moving Day, the Rooftops, the Laundromat, High Tide and the Block Party."""
import math

import bmesh
from mathutils import Vector

from kit import INK, Part, root


def ring(cx, y, cz, w, h, count=12):
    return [(cx, y, cz)] + [(cx + math.cos(2 * math.pi * k / count) * w, y, cz + math.sin(2 * math.pi * k / count) * h) for k in range(count)]


def cutout(part, outline, depth, color, y=0.0, puff=0.82):
    """A soft, cushion-like shape cut from an outline seen from the front. Points are (x, z), anticlockwise."""
    middle = Vector((sum(p[0] for p in outline) / len(outline), 0, sum(p[1] for p in outline) / len(outline)))
    layers = []
    for at, size in ((-depth / 2, puff), (-depth * 0.22, 1.0), (depth * 0.22, 1.0), (depth / 2, puff)):
        layers.append([part.bm.verts.new((middle.x + (x - middle.x) * size, y + at, middle.z + (z - middle.z) * size)) for x, z in outline])
    faces = [part.bm.faces.new(layers[0]), part.bm.faces.new(list(reversed(layers[-1])))]
    n = len(outline)
    for a, b in zip(layers, layers[1:]):
        for k in range(n):
            faces.append(part.bm.faces.new((a[k], b[k], b[(k + 1) % n], a[(k + 1) % n])))
    for f in faces[:2]:
        f.normal_update()
    bmesh.ops.triangulate(part.bm, faces=faces[:2], ngon_method="EAR_CLIP")
    faces = list({f for ring in layers for v in ring for f in v.link_faces})
    bmesh.ops.recalc_face_normals(part.bm, faces=faces)
    part._paint(faces, color)


def cart():
    """A delivery robot: a rounded van on fat wheels with a bossy face and a parcel rack."""
    p = Part("cart_mesh", root("cart"), (0, 0, 0), 0.035)
    p.box((0, 0.05, 0.72), (1.02, 1.95, 0.78), "ff8a5c", 0.14)
    p.box((0, 0.05, 0.42), (1.08, 2.02, 0.18), "3b2f6b", 0.05)
    p.box((0, 0.42, 1.24), (0.98, 1.12, 0.30), "fff4e0", 0.08)
    for x in (-0.52, 0.52):
        for y in (-0.62, 0.68):
            p.tube([(x - 0.10, y, 0.27), (x + 0.10, y, 0.27)], [0.27, 0.27], "3b2f6b", seg=12, normal=(0, 0, 1))
            s = 1 if x > 0 else -1
            p.tube([(x + s * 0.09, y, 0.27), (x + s * 0.14, y, 0.27)], [0.13, 0.11], "ffc93c", seg=8, normal=(0, 0, 1))
    y = -0.94
    p.box((0, y, 0.78), (0.84, 0.10, 0.44), INK, 0.05)
    for s in (-1, 1):
        p.decal([(v[0], y - 0.07, v[2]) for v in ring(s * 0.21, 0, 0.80, 0.105, 0.13)], "7ff3ff", True)
        p.box((s * 0.21, y - 0.08, 0.955), (0.26, 0.05, 0.06), "ff5a4d", 0.01)
        p.tube([(s * 0.43, y + 0.02, 0.44), (s * 0.43, y - 0.08, 0.44)], [0.10, 0.09], "ffe08a", seg=8, normal=(0, 0, 1))
    p.box((-0.05, 0.62, 1.52), (0.52, 0.5, 0.34), "d9a469", 0.02)
    p.box((-0.05, 0.62, 1.52), (0.10, 0.52, 0.36), "fff4e0", 0.005)
    p.box((0.18, 0.12, 1.47), (0.38, 0.36, 0.24), "c98a50", 0.02)
    p.tube([(0.40, 0.90, 1.35), (0.40, 0.90, 2.05)], [0.022, 0.018], "3b2f6b", seg=5)
    p.box((0.40, 1.02, 1.95), (0.03, 0.28, 0.18), "ff5a4d", 0.005)
    p.finish()


def carton():
    p = Part("carton_mesh", root("carton"), (0, 0, 0), 0.03)
    p.box((0, 0, 0.36), (0.92, 0.80, 0.70), "dba468", 0.02)
    p.box((0, 0, 0.36), (0.16, 0.83, 0.73), "fff1d8", 0.005)
    p.decal([(x, -0.42, z) for x, z in ((0.30, 0.24), (0.21, 0.24), (0.21, 0.34), (0.14, 0.34), (0.30, 0.50), (0.46, 0.34), (0.39, 0.34), (0.39, 0.24))], "7a4a3a")
    p.box((0, 0, 0.715), (0.94, 0.82, 0.03), "c98a50", 0.005)
    p.finish()


def van():
    """The crew's moving van, back doors open towards the road."""
    p = Part("van_mesh", root("van"), (0, 0, 0), 0.05)
    p.box((0, 0.55, 1.55), (2.5, 3.1, 2.1), "2fb4a8", 0.14)
    p.box((0, -1.00, 1.50), (2.10, 0.10, 1.70), "33265e", 0.02)
    p.box((0, 0.55, 1.34), (2.56, 3.14, 0.24), "fff4e0", 0.03)
    p.box((0, 2.75, 1.10), (2.3, 1.5, 1.2), "2fb4a8", 0.16)
    p.box((0, 2.55, 1.82), (2.1, 1.0, 0.62), "9ff0ff", 0.10, taper=0.88)
    p.box((0, 0.7, 0.44), (2.5, 5.0, 0.22), "33265e", 0.05)
    for x in (-1.12, 1.12):
        for y in (-0.35, 2.65):
            p.tube([(x - 0.13, y, 0.42), (x + 0.13, y, 0.42)], [0.42, 0.42], "33265e", seg=14, normal=(0, 0, 1))
            s = 1 if x > 0 else -1
            p.tube([(x + s * 0.12, y, 0.42), (x + s * 0.18, y, 0.42)], [0.20, 0.17], "ffc93c", seg=8, normal=(0, 0, 1))
        s = 1 if x > 0 else -1
        # Doors folded right back.
        p.box((s * 1.72, -0.98, 1.55), (0.98, 0.10, 1.90), "2fb4a8", 0.03)
        p.box((s * 1.72, -1.04, 1.55), (0.70, 0.03, 1.40), "fff4e0", 0.01)
        p.box((s * 0.95, -1.10, 0.62), (0.26, 0.08, 0.14), "ff5a4d", 0.02)
    # A ramp down to the pavement.
    p.tube([(0, -1.02, 0.52), (0, -1.95, 0.05)], [(0.85, 0.05), (0.85, 0.05)], "d9a469", seg=4, normal=(0, 0.4, 1), spin=0.5)
    p.box((0, 0.55, 2.72), (0.9, 1.6, 0.20), "ffc93c", 0.05)
    p.finish()


def tower():
    """The town's water tower: legs, a fat tank, a pointed hat and the crew's flag."""
    p = Part("tower_mesh", root("tower"), (0, 0, 0), 0.05)
    for x in (-1.15, 1.15):
        for y in (-0.9, 0.9):
            p.tube([(x, y, 0), (x * 0.82, y * 0.82, 3.0)], [0.13, 0.11], "8a5a45", seg=6)
    for z in (0.9, 2.0):
        for y in (-0.85, 0.85):
            p.tube([(-1.08, y, z - 0.45), (1.0, y, z + 0.45)], [0.06, 0.06], "a9744f", seg=5, normal=(0, 1, 0))
    p.tube([(0, 0, 2.9), (0, 0, 3.12)], [1.62, 1.62], "8a5a45", seg=14)
    p.tube([(0, 0, 3.1), (0, 0, 5.1)], [1.42, 1.42], "ff7a64", seg=14)
    for z in (3.45, 4.6):
        p.tube([(0, 0, z), (0, 0, z + 0.14)], [1.47, 1.47], "fff4e0", seg=14)
    p.tube([(0, 0, 5.05), (0, 0, 5.2), (0, 0, 6.3)], [1.66, 1.62, 0.08], "2fa99d", seg=14)
    p.tube([(0, 0, 6.2), (0, 0, 7.6)], [0.045, 0.04], "fff4e0", seg=6)
    p.box((0.52, 0, 7.2), (1.0, 0.05, 0.62), "ffc93c", 0.01)
    y = -1.47
    p.decal([(0, y, 4.25)] + [(x, y, 4.1 + z) for x, z in ((-0.36, -0.4), (-0.36, 0.1), (-0.26, 0.38), (0, 0.5), (0.26, 0.38), (0.36, 0.1), (0.36, -0.4), (0.18, -0.26), (0, -0.4), (-0.18, -0.26))], "fff4e0")
    for s in (-1, 1):
        p.decal([(v[0], y - 0.02, v[2]) for v in ring(s * 0.13, 0, 4.24, 0.06, 0.10, 8)], INK)
    p.finish()


def washer():
    p = Part("washer_mesh", root("washer"), (0, 0, 0), 0.035)
    p.box((0, 0, 0.95), (1.90, 1.3, 1.9), "fff7ea", 0.10)
    p.box((0, -0.62, 1.68), (1.74, 0.10, 0.34), "2fa99d", 0.03)
    for i, c in enumerate(("ff5a4d", "ffc93c", "7ff3ff")):
        p.tube([(-0.62 + i * 0.27, -0.66, 1.68), (-0.62 + i * 0.27, -0.72, 1.68)], [0.085, 0.075], c, seg=8, normal=(0, 0, 1))
    p.box((0.48, -0.68, 1.68), (0.50, 0.03, 0.16), INK, 0.01)
    p.tube([(0, -0.62, 0.84), (0, -0.74, 0.84)], [0.68, 0.62], "b9a7ee", seg=18, normal=(0, 0, 1))
    p.tube([(0, -0.72, 0.84), (0, -0.77, 0.84)], [0.50, 0.48], "2c8fc4", seg=18, normal=(0, 0, 1))
    p.decal([(x, -0.785, 0.84 + z) for x, z in ((-0.14, 0.18), (-0.30, 0.05), (-0.25, 0.26), (-0.04, 0.38), (-0.02, 0.30))], "bdf4ff", True)
    p.finish()


def fan():
    """One of the Landlord's giant fans. The blades are their own piece, so they can spin."""
    r = root("fan")
    p = Part("fan_body", r, (0, 0, 0), 0.04)
    p.box((0, 0, 0.14), (1.5, 1.0, 0.28), "33265e", 0.06)
    p.tube([(0, 0.1, 0.25), (0, 0.1, 1.2)], [0.16, 0.13], "7d70b8", seg=8)
    loop = [(math.cos(2 * math.pi * k / 18) * 1.35, 0, 2.05 + math.sin(2 * math.pi * k / 18) * 1.35) for k in range(19)]
    p.tube(loop, [0.13] * 19, "ffc02e", seg=6, normal=(0, 1, 0), caps=False)
    p.tube([(0, 0.35, 2.05), (0, 0.0, 2.05)], [0.34, 0.30], "7d70b8", seg=10, normal=(0, 0, 1))
    body = p.finish()
    b = Part("fan_blades", body, (0, -0.05, 2.05), 0.03)
    for k in range(4):
        a = 2 * math.pi * k / 4
        c, s = math.cos(a), math.sin(a)
        b.tube([(c * 0.15, -0.08, 2.05 + s * 0.15), (c * 0.7, -0.10, 2.05 + s * 0.7), (c * 1.12, -0.06, 2.05 + s * 1.12)], [(0.14, 0.03), (0.34, 0.04), (0.24, 0.03)], "fff4e0", seg=4, normal=(s * 0.4, -1, -c * 0.4))
    b.ball((0, -0.12, 2.05), 0.22, "ff5a4d")
    b.finish()


def clothes():
    """Every colour is also its own shape, so nobody has to tell red from green."""
    p = Part("shirt_mesh", root("shirt"), (0, 0, 0), 0.04)
    cutout(p, [(-0.36, -0.52), (0.36, -0.52), (0.36, 0.10), (0.52, -0.04), (0.74, 0.20), (0.40, 0.52), (0.16, 0.52), (0, 0.38), (-0.16, 0.52), (-0.40, 0.52), (-0.74, 0.20), (-0.52, -0.04), (-0.36, 0.10)], 0.30, "f2453d", puff=0.9)
    p.box((0, -0.165, -0.18), (0.62, 0.03, 0.14), "fff4e0", 0.005)
    p.finish()

    p = Part("jeans_mesh", root("jeans"), (0, 0, 0), 0.04)
    cutout(p, [(-0.44, -0.58), (-0.08, -0.58), (0, 0.06), (0.08, -0.58), (0.44, -0.58), (0.42, 0.54), (-0.42, 0.54)], 0.30, "2f7fe0", puff=0.9)
    p.box((0, -0.15, 0.42), (0.72, 0.05, 0.14), "1c4fa8", 0.01)
    for s in (-1, 1):
        p.box((s * 0.25, -0.155, -0.47), (0.30, 0.04, 0.10), "a9d4ff", 0.01)
    p.finish()

    p = Part("dress_mesh", root("dress"), (0, 0, 0), 0.04)
    cutout(p, [(-0.66, -0.52), (0.66, -0.52), (0.24, 0.12), (0.28, 0.56), (0.12, 0.56), (0, 0.36), (-0.12, 0.56), (-0.28, 0.56), (-0.24, 0.12)], 0.30, "ffc62e", puff=0.9)
    p.box((0, -0.16, 0.08), (0.44, 0.05, 0.11), "ff8a3c", 0.01)
    for x, z in ((-0.30, -0.33), (0.02, -0.20), (0.32, -0.35)):
        p.decal([(v[0], -0.158, v[2]) for v in ring(x, 0, z, 0.075, 0.075, 8)], "fff4e0")
    p.finish()

    p = Part("beanie_mesh", root("beanie"), (0, 0, 0), 0.04)
    cutout(p, [(-0.52, -0.34), (0.52, -0.34), (0.50, 0.02), (0.34, 0.32), (0.12, 0.44), (-0.12, 0.44), (-0.34, 0.32), (-0.50, 0.02)], 0.36, "2fae62", puff=0.88)
    p.box((0, 0, -0.34), (1.18, 0.40, 0.26), "c9f5b8", 0.08)
    p.ball((0, 0, 0.56), 0.17, "fff4e0")
    p.finish()

    p = Part("sock_mesh", root("sock"), (0, 0, 0), 0.04)
    cutout(p, [(-0.24, 0.56), (-0.24, -0.16), (-0.14, -0.46), (0.42, -0.50), (0.56, -0.30), (0.46, -0.12), (0.14, -0.06), (0.14, 0.56)], 0.28, "8f86a8", puff=0.88)
    for z in (0.12, 0.36):
        p.box((-0.05, 0, z), (0.40, 0.32, 0.10), "5a4f78", 0.01)
    p.finish()


def band():
    p = Part("drums_mesh", root("drums"), (0, 0, 0), 0.035)
    p.tube([(0, -0.45, 0.62), (0, 0.25, 0.62)], [0.60, 0.60], "ff5a4d", seg=16, normal=(0, 0, 1))
    p.tube([(0, -0.52, 0.62), (0, -0.44, 0.62)], [0.64, 0.64], "ffc93c", seg=16, normal=(0, 0, 1))
    p.decal([(v[0], -0.535, v[2]) for v in ring(0, 0, 0.62, 0.52, 0.52, 16)], "fff4e0")
    for s, r, z in ((-1, 0.34, 0.98), (1, 0.40, 0.86)):
        p.tube([(s * 0.92, 0, z - 0.36), (s * 0.92, 0, z)], [r, r], "2fb4cf", seg=12)
        p.tube([(s * 0.92, 0, z), (s * 0.92, 0, z + 0.05)], [r + 0.03, r + 0.03], "fff4e0", seg=12)
        p.tube([(s * 0.92, 0, 0), (s * 0.92, 0, z - 0.34)], [0.05, 0.05], "33265e", seg=5)
        p.tube([(s * 1.45, 0.2, 0), (s * 1.38, 0.1, 1.62)], [0.045, 0.035], "33265e", seg=5)
        p.tube([(s * 1.38, 0.1, 1.60), (s * 1.38, 0.1, 1.68)], [(0.46, 0.46), (0.10, 0.10)], "ffc93c", seg=14)
    p.finish()

    p = Part("bass_mesh", root("bass"), (0, 0, 0), 0.035)
    cutout(p, [(-0.44, 0.10), (-0.30, -0.08), (0.30, -0.08), (0.44, 0.10), (0.34, 0.42), (0.40, 0.72), (0.24, 0.96), (0.08, 0.80), (-0.08, 0.80), (-0.24, 0.96), (-0.44, 0.72), (-0.34, 0.42)], 0.22, "8b5cf0", puff=0.95)
    p.box((0, -0.12, 1.46), (0.14, 0.07, 1.6), "7a4a3a", 0.02)
    p.box((0, -0.12, 2.36), (0.26, 0.09, 0.32), "33265e", 0.03)
    p.box((0, -0.14, 0.34), (0.36, 0.05, 0.14), "ffc93c", 0.01)
    for x in (-0.045, 0, 0.045):
        p.box((x, -0.165, 1.25), (0.012, 0.01, 1.9), "fff4e0")
    p.box((0.98, 0.10, 0.52), (0.94, 0.5, 1.04), "33265e", 0.05)
    p.tube([(0.98, -0.14, 0.44), (0.98, -0.20, 0.44)], [0.32, 0.29], "8b5cf0", seg=14, normal=(0, 0, 1))
    p.finish()

    p = Part("keys_mesh", root("keys"), (0, 0, 0), 0.035)
    p.box((0, 0, 0.98), (2.0, 0.62, 0.22), "2fb4a8", 0.05)
    p.box((0, -0.10, 1.11), (1.84, 0.36, 0.05), "ffffff", 0.01)
    for i in range(10):
        if i not in (2, 6, 9):
            p.box((-0.74 + i * 0.184, -0.02, 1.15), (0.09, 0.20, 0.05), INK, 0.005)
    for s in (-1, 1):
        p.tube([(s * 0.8, 0.1, 0), (-s * 0.5, 0.1, 0.9)], [0.05, 0.05], "33265e", seg=5, normal=(0, 1, 0))
    p.finish()


TOWN = [cart, carton, van, tower, washer, fan, clothes, band]
