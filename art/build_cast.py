"""Builds every model and exports public/models/cast.glb.

Run:  npm run art            (add  -- --preview <folder>  to render pictures too)
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from kit import INK, Part, anime_face, anime_mouth, hair_cap, head_loop, profile, root, skull  # noqa: E402
from pack import pack  # noqa: E402
from town import TOWN  # noqa: E402

bpy.ops.wm.read_factory_settings(use_empty=True)
CHIN = 1.06


def legs(name, body, shorts, skin, boot, sole, tall_boot):
    for side, x in (("L", 0.115), ("R", -0.115)):
        p = Part(f"{name}_leg{side}", body, (x, 0, 0.56))
        p.tube([(x, 0, 0.60), (x, 0, 0.50), (x * 1.08, 0, 0.39)], [0.115, 0.13, 0.135], shorts, seg=8)
        p.tube([(x, 0, 0.42), (x, 0.01, 0.15)], [0.078, 0.062], skin, seg=8, smooth=True)
        p.tube([(x, 0.01, tall_boot), (x, 0.01, tall_boot - 0.05), (x, 0.0, 0.05)], [0.098, 0.092, 0.095], boot, seg=8)
        p.box((x, -0.055, 0.075), (0.19, 0.33, 0.12), boot, 0.035)
        p.box((x, -0.055, 0.022), (0.21, 0.36, 0.05), sole, 0.012)
        p.finish()


def held(g, left, right, sizes, sleeve, cuff, skin, hand):
    """Two arms around a stick held up beside the shoulder. Gives back a function: how far along the stick, to a point."""
    low, way = Vector((-0.25, -0.17, 0.72)), Vector((-0.16, -0.62, 0.77)).normalized()
    at = lambda d: low + way * d
    for pts in ([right, (right[0] * 1.45, 0.02, 0.80), at(0)], [*left, at(0.30)]):
        g.tube(pts, sizes, sleeve, seg=7, normal=(0, 0, 1))
        end, before = Vector(pts[2]), Vector(pts[1])
        d = (end - before).normalized()
        g.tube([end - d * 0.10, end - d * 0.04], [sizes[2] * 1.08, sizes[2] * 1.05], cuff, seg=7, normal=(0, 0, 1))
        g.ball(end, hand, skin, 1, True)
    return at


def juno():
    r = root("juno")
    skin, orange, cream, coral, plum, hair = "9c6244", "ff9d1f", "fff0d6", "ff5a4d", "3a2a63", "4a2236"
    b = Part("juno_body", r, (0, 0, 0.56))
    b.tube([(0, 0, 0.52), (0, 0, 0.60), (0, 0, 0.70)], [(0.20, 0.145), (0.205, 0.15), (0.165, 0.12)], plum, seg=10)
    b.tube([(0, 0, 0.66), (0, 0, 0.78)], [(0.155, 0.112), (0.165, 0.12)], skin, seg=10, smooth=True)
    # Cropped bomber jacket with a chunky hem and collar.
    b.tube([(0, 0, 0.735), (0, 0, 0.79)], [(0.205, 0.155), (0.21, 0.16)], cream, seg=10)
    b.tube([(0, 0, 0.785), (0, 0, 0.88), (0, 0, 0.98), (0, 0, 1.04)],
           [(0.225, 0.175), (0.25, 0.185), (0.235, 0.17), (0.12, 0.11)], orange, seg=10)
    b.box((0, -0.178, 0.885), (0.045, 0.03, 0.2), cream)
    b.tube([(0, 0.01, 1.0), (0, 0.01, 1.075)], [(0.145, 0.135), (0.165, 0.155)], cream, seg=10)
    b.tube([(0, -0.02, 1.0), (0, -0.03, 1.12)], [0.07, 0.07], skin, seg=8, smooth=True)
    body = b.finish()
    legs("juno", body, plum, skin, coral, cream, 0.27)

    h = Part("juno_head", body, (0, 0, CHIN))
    skull(h, CHIN, skin)
    for s in (-1, 1):
        h.ball((s * 0.30, 0.01, CHIN + 0.22), (0.035, 0.05, 0.065), skin)
        h.tube([(s * 0.325, -0.01, CHIN + 0.13), (s * 0.325, -0.01, CHIN + 0.08)], [0.035, 0.035], "ffc93c", seg=6)
    anime_face(h, CHIN, "ffb02e", "b4551a", hair, "c9604a", 0.7)
    hair_cap(h, CHIN, hair, front=0.46, back=0.10)
    # Two big curly puffs: clusters of round clumps.
    for s in (-1, 1):
        c = Vector((s * 0.315, 0.10, CHIN + 0.62))
        h.ball(c, 0.215, hair, 2)
        for i in range(11):
            a, up = i * 2.399, 1 - 2 * (i + 0.5) / 11
            ring = math.sqrt(1 - up * up)
            d = Vector((math.cos(a) * ring, math.sin(a) * ring, up))
            h.ball(c + d * 0.165, 0.098 + 0.014 * (i % 3), hair if i % 3 else "5e2c42")
        h.tube([c + Vector((-s * 0.17, -0.02, -0.12)), c + Vector((-s * 0.11, -0.02, -0.08))], [0.115, 0.115], coral, seg=8,
               normal=(0, 1, 0))
    for i, x in enumerate((-0.22, -0.13, -0.03, 0.08, 0.17, 0.25)):
        rx, ry, cy = profile(0.46)
        y = cy - ry * math.sqrt(max(0, 1 - (x / rx) ** 2)) if abs(x) < rx else cy
        h.ball((x, y - 0.015, CHIN + 0.53 - (0.03 if i in (0, 5) else 0)), (0.07, 0.055, 0.062), "5e2c42" if i % 2 else hair)
    h.band(head_loop(0.435, CHIN, 1.08, 16, 0.02), 0.07, 0.03, coral)
    head = h.finish()
    for name, shape in (("mouth", "grin"), ("frown", "frown")):
        m = Part(f"juno_{name}", head, (0, 0, CHIN))
        anime_mouth(m, CHIN, shape)
        m.finish()

    g = Part("juno_arms", body, (0, 0, 0.92))
    for pts in ([(-0.21, 0.0, 0.95), (-0.30, -0.07, 0.83), (-0.21, -0.27, 0.79)], [(0.21, 0.0, 0.95), (0.29, -0.16, 0.84), (0.10, -0.42, 0.80)]):
        g.tube(pts, [0.098, 0.105, 0.088], orange, seg=7, normal=(0, 0, 1))
        end, before = Vector(pts[2]), Vector(pts[1])
        d = (end - before).normalized()
        g.tube([end - d * 0.02, end + d * 0.04], [0.095, 0.092], cream, seg=7, normal=(0, 0, 1))
        g.ball(end + d * 0.085, 0.066, skin, 1, True)
    # The boom cannon.
    gx, gz = -0.06, 0.80
    g.tube([(gx, y, gz) for y in (-0.12, -0.20, -0.44, -0.60, -0.74, -0.84)], [0.075, 0.105, 0.105, 0.125, 0.185, 0.205], plum,
           seg=10, normal=(0, 0, 1))
    g.tube([(gx, y, gz) for y in (-0.80, -0.87)], [0.222, 0.222], coral, seg=10, normal=(0, 0, 1))
    g.tube([(gx, y, gz) for y in (-0.46, -0.53)], [0.135, 0.135], "ffc93c", seg=10, normal=(0, 0, 1))
    g.tube([(gx, y, gz) for y in (-0.862, -0.90)], [0.15, 0.13], INK, seg=10, normal=(0, 0, 1))
    g.box((gx, -0.05, gz - 0.02), (0.09, 0.2, 0.14), coral, 0.025)
    g.finish()
    # A second pair of arms, for the Showdown.
    g = Part("juno_mop", body, (0, 0, 0.92))
    at = held(g, [(0.21, 0.0, 0.95), (0.20, -0.26, 0.93)], (-0.21, 0.0, 0.95), (0.098, 0.105, 0.088), orange, cream, skin, 0.066)
    # Her mop: a coral stick, a gold clamp and a big mop head of thick wet strings.
    g.tube([at(-0.34), at(0.92)], [0.036, 0.036], coral, seg=8, normal=(1, 0, 0))
    g.tube([at(-0.36), at(-0.28)], [0.05, 0.05], "ffc93c", seg=8, normal=(1, 0, 0))
    g.tube([at(0.84), at(0.90), at(0.99)], [0.06, 0.115, 0.125], "ffc93c", seg=8, normal=(1, 0, 0))
    g.ball(at(1.02), (0.17, 0.16, 0.13), "fff8ea", 1)
    for i in range(12):
        a = 2 * math.pi * i / 12
        out = Vector((math.cos(a), math.sin(a), 0))
        top, far = at(1.04), 0.25 + 0.035 * (i % 3)
        g.lock([top + out * 0.03, top + out * far * 0.75 + Vector((0, 0, 0.03)), top + out * far + Vector((0, 0, -0.13)),
                top + out * (far + 0.02) + Vector((0, 0, -0.30 - 0.05 * (i % 2)))], 0.075, "fff8ea" if i % 2 else "cfeaf2", normal=tuple(out), thick=0.75, root=0.8)
    g.finish()


def mika():
    r = root("mika")
    skin, teal, white, navy, hair, shade, coral = "ffd3b0", "17bfae", "f7f7ff", "27305e", "fbf3ff", "d9c8f5", "ff6b57"
    b = Part("mika_body", r, (0, 0, 0.56))
    b.tube([(0, 0, 0.52), (0, 0, 0.60), (0, 0, 0.70)], [(0.18, 0.135), (0.185, 0.14), (0.145, 0.11)], navy, seg=10)
    # Loose windbreaker with a hood.
    b.tube([(0, 0, 0.62), (0, 0, 0.68), (0, 0, 0.82), (0, 0, 0.96), (0, 0, 1.03)],
           [(0.215, 0.165), (0.20, 0.155), (0.205, 0.155), (0.205, 0.15), (0.11, 0.10)], teal, seg=10)
    b.tube([(0, 0, 0.605), (0, 0, 0.645)], [(0.20, 0.155), (0.215, 0.165)], white, seg=10)
    b.box((0, -0.155, 0.83), (0.035, 0.03, 0.34), white)
    b.tube([(0, 0.13, 0.86), (0, 0.17, 0.96), (0, 0.10, 1.05)], [(0.10, 0.05), (0.18, 0.09), (0.16, 0.07)], "0f8f86", seg=8, normal=(0, 1, 0))
    b.tube([(0, -0.02, 0.99), (0, -0.03, 1.12)], [0.062, 0.062], skin, seg=8, smooth=True)
    body = b.finish()
    legs("mika", body, navy, skin, white, coral, 0.19)

    h = Part("mika_head", body, (0, 0, CHIN))
    skull(h, CHIN, skin)
    for s in (-1, 1):
        h.ball((s * 0.30, 0.01, CHIN + 0.22), (0.03, 0.045, 0.06), skin)
    anime_face(h, CHIN, "3fe0cf", "0f6f8f", "a58fd0", "ffab95", 0.3)
    hair_cap(h, CHIN, hair, front=0.45, back=0.06, scale=1.11)
    # Pointed fringe, parted off-centre, and long strands beside the face.
    top = CHIN + 0.63
    for i, (x0, x1, drop, w) in enumerate([(-0.10, -0.27, 0.23, 0.085), (-0.07, -0.175, 0.31, 0.085), (-0.04, -0.07, 0.30, 0.08),
                                          (0.0, 0.035, 0.33, 0.075), (0.06, 0.15, 0.30, 0.09), (0.09, 0.26, 0.23, 0.085)]):
        h.lock([(x0, -0.10, top), (x0 + (x1 - x0) * 0.6, -0.27, CHIN + 0.55), (x1, -0.335 + abs(x1) * 0.35, CHIN + 0.44),
                (x1 * 1.06, -0.335 + abs(x1) * 0.42, CHIN + drop)], w, shade if i in (1, 4) else hair, normal=(x1 * 1.5, -1, 0.3), thick=0.3)
    for s in (-1, 1):
        h.lock([(s * 0.26, -0.10, CHIN + 0.48), (s * 0.335, -0.13, CHIN + 0.30), (s * 0.325, -0.14, CHIN + 0.10), (s * 0.27, -0.16, CHIN - 0.09)],
               0.07, hair, normal=(s, -0.4, 0), thick=0.4)
    for i, (x, y, z) in enumerate([(-0.24, 0.24, 0.02), (0.24, 0.24, 0.02), (-0.1, 0.33, -0.02), (0.1, 0.33, -0.02)]):
        h.lock([(x * 0.8, y * 0.85, CHIN + 0.3), (x * 1.1, y, CHIN + 0.16), (x * 1.15, y * 1.05, CHIN + z - 0.05)], 0.11, shade if i > 1 else hair,
               normal=(x, y, 0), thick=0.35)
    # Racing goggles pushed up on her head.
    h.band(head_loop(0.47, CHIN, 1.13, 16, -0.035), 0.05, 0.02, navy)
    for s in (-1, 1):
        a = Vector((s * 0.105, -0.30, CHIN + 0.525))
        d = Vector((s * 0.18, -1, 0.35)).normalized()
        h.tube([a - d * 0.02, a + d * 0.06], [0.095, 0.088], navy, seg=8, normal=(0, 0, 1))
        h.tube([a + d * 0.055, a + d * 0.075], [0.066, 0.06], "ffb02e", seg=8, normal=(0, 0, 1))
    h.tube([(-0.03, -0.335, CHIN + 0.535), (0.03, -0.335, CHIN + 0.535)], [0.025, 0.025], navy, seg=6)
    head = h.finish()
    for name, shape in (("mouth", "smile"), ("frown", "frown")):
        m = Part(f"mika_{name}", head, (0, 0, CHIN))
        anime_mouth(m, CHIN, shape)
        m.finish()

    t = Part("mika_tail", head, (0, 0.27, CHIN + 0.52))
    t.tube([(0, 0.24, CHIN + 0.51), (0, 0.32, CHIN + 0.55)], [0.085, 0.09], coral, seg=8, normal=(0, 0, 1))
    t.lock([(0, 0.30, CHIN + 0.54), (0, 0.46, CHIN + 0.60), (0, 0.66, CHIN + 0.44), (0.02, 0.80, CHIN + 0.12), (0.0, 0.84, CHIN - 0.22)], 0.15, hair,
           normal=(0, 0.6, 1), thick=0.75)
    for s in (-1, 1):
        t.lock([(s * 0.03, 0.30, CHIN + 0.53), (s * 0.11, 0.45, CHIN + 0.54), (s * 0.15, 0.60, CHIN + 0.34), (s * 0.15, 0.70, CHIN + 0.06)], 0.10, shade,
               normal=(s, 0.6, 1), thick=0.7)
    t.finish()

    g = Part("mika_arms", body, (0, 0, 0.92))
    for pts in ([(-0.19, 0.0, 0.95), (-0.27, -0.06, 0.82), (-0.17, -0.24, 0.80)], [(0.19, 0.0, 0.95), (0.25, -0.18, 0.84), (0.05, -0.48, 0.80)]):
        g.tube(pts, [0.082, 0.085, 0.072], teal, seg=7, normal=(0, 0, 1))
        end, before = Vector(pts[2]), Vector(pts[1])
        d = (end - before).normalized()
        g.tube([end - d * 0.02, end + d * 0.03], [0.08, 0.078], white, seg=7, normal=(0, 0, 1))
        g.ball(end + d * 0.07, 0.056, skin, 1, True)
    gx, gz = -0.06, 0.82
    g.box((gx, -0.30, gz), (0.085, 0.46, 0.12), white, 0.025)
    g.box((gx, -0.04, gz - 0.03), (0.07, 0.18, 0.15), navy, 0.02)
    g.tube([(gx, -0.50, gz), (gx, -1.12, gz)], [0.036, 0.032], navy, seg=8, normal=(0, 0, 1))
    g.tube([(gx, -1.08, gz), (gx, -1.20, gz)], [0.055, 0.055], coral, seg=8, normal=(0, 0, 1))
    g.tube([(gx, -0.22, gz + 0.115), (gx, -0.46, gz + 0.115)], [0.045, 0.052], navy, seg=8, normal=(0, 0, 1))
    g.tube([(gx, -0.45, gz + 0.115), (gx, -0.475, gz + 0.115)], [0.038, 0.034], "3fe0cf", seg=8, normal=(0, 0, 1))
    g.box((gx, -0.36, gz), (0.095, 0.16, 0.05), teal)
    g.finish()
    # A second pair of arms, for the Showdown.
    g = Part("mika_mop", body, (0, 0, 0.92))
    at = held(g, [(0.19, 0.0, 0.95), (0.18, -0.26, 0.93)], (-0.19, 0.0, 0.95), (0.082, 0.085, 0.072), teal, white, skin, 0.056)
    # Her broom: a long wooden stick and a flared bundle of straw, tied twice.
    straw, dark_straw = "ffc94d", "d9922e"
    g.tube([at(-0.42), at(0.84)], [0.032, 0.032], "a8683f", seg=8, normal=(1, 0, 0))
    g.ball(at(-0.42), 0.045, coral, 1)
    g.tube([at(0.76), at(0.84), at(0.94), at(1.22), at(1.28)], [0.05, 0.10, 0.125, 0.215, 0.20], straw, seg=9, normal=(1, 0, 0))
    for d, w in ((0.825, 0.108), (0.935, 0.138)):
        g.tube([at(d - 0.022), at(d + 0.022)], [w, w], coral, seg=9, normal=(1, 0, 0))
    # Loose straws make the end ragged instead of round like a pipe.
    along = (at(1) - at(0)).normalized()
    side = along.cross(Vector((1, 0, 0))).normalized()
    for i in range(9):
        a = 2 * math.pi * i / 9
        out = Vector((1, 0, 0)) * math.cos(a) + side * math.sin(a)
        g.lock([at(0.98) + out * 0.12, at(1.16) + out * 0.19, at(1.34 + 0.05 * (i % 3)) + out * 0.235], 0.075, dark_straw if i % 2 else straw,
               normal=tuple(out), thick=0.6, root=1)
    g.lock([at(1.16), at(1.30), at(1.42)], 0.17, straw, normal=tuple(side), thick=0.8, root=1)
    g.finish()


def flat_oval(cx, y, cz, w, h, count=10):
    return [(cx, y, cz)] + [(cx + math.cos(2 * math.pi * k / count) * w, y, cz + math.sin(2 * math.pi * k / count) * h) for k in range(count)]


def roller():
    r = root("roller")
    violet, dark, gold = "8b76c9", "43346f", "ffc93c"
    p = Part("roller_body", r, (0, 0, 0.52), 0.028)
    p.ball((0, 0, 0.52), 0.42, violet, 2)
    for s in (-1, 1):
        p.tube([(s * 0.30, 0, 0.52), (s * 0.44, 0, 0.52)], [0.36, 0.27], dark, seg=10, normal=(0, 0, 1))
        p.tube([(s * 0.43, 0, 0.52), (s * 0.49, 0, 0.52)], [0.14, 0.10], gold, seg=8, normal=(0, 0, 1))
        p.lock([(s * 0.16, 0.0, 0.86), (s * 0.24, 0.0, 1.04), (s * 0.20, -0.06, 1.18)], 0.10, dark, thick=0.9, root=1)
    p.tube([(0, -0.34, 0.60), (0, -0.44, 0.61)], [0.235, 0.215], "f7f3ff", seg=12, normal=(0, 0, 1))
    p.decal(flat_oval(0, -0.446, 0.60, 0.135, 0.135), "ff2f55", True)
    p.decal(flat_oval(0, -0.452, 0.60, 0.05, 0.10, 8), INK)
    p.decal(flat_oval(0.05, -0.458, 0.655, 0.03, 0.03, 6), "ffffff", True)
    p.box((0.0, -0.44, 0.755), (0.50, 0.10, 0.11), dark, 0.02)
    p.finish()


def popper():
    r = root("popper")
    red, dark, cream, gold = "7a86d8", "3b2f6b", "f7f3ff", "ffc93c"
    p = Part("popper_body", r, (0, 0, 0.6), 0.028)
    # An angry letterbox that posts cannonballs.
    p.tube([(0, 0, 0.36), (0, 0, 0.44), (0, 0, 0.92)], [(0.36, 0.33), (0.40, 0.36), (0.40, 0.36)], red, seg=8, spin=0.5)
    p.tube([(0, 0, 0.90), (0, 0, 0.98), (0, 0, 1.16), (0, 0, 1.22)], [(0.46, 0.42), (0.46, 0.42), (0.28, 0.25), 0], dark, seg=8, spin=0.5)
    for a in (90, 210, 330):
        x, y = math.cos(math.radians(a)), math.sin(math.radians(a))
        p.tube([(x * 0.2, y * 0.2, 0.40), (x * 0.36, y * 0.36, 0.22), (x * 0.38, y * 0.38, 0.0)], [0.07, 0.06, 0.09], dark, seg=6, normal=(-y, x, 0))
    p.tube([(0, -0.26, 0.56), (0, -0.56, 0.56), (0, -0.64, 0.56)], [0.15, 0.15, 0.19], dark, seg=10, normal=(0, 0, 1))
    p.tube([(0, -0.62, 0.56), (0, -0.67, 0.56)], [0.13, 0.12], INK, seg=10, normal=(0, 0, 1))
    for s in (-1, 1):
        p.decal([(s * 0.15, -0.372, 0.80), (s * 0.05, -0.372, 0.78), (s * 0.07, -0.372, 0.74), (s * 0.24, -0.372, 0.75), (s * 0.27, -0.372, 0.86)], "ff2f55", True)
    p.tube([(0.36, 0.05, 0.72), (0.50, 0.05, 0.74), (0.50, 0.05, 1.12)], [0.035, 0.035, 0.03], gold, seg=6, normal=(0, 1, 0))
    p.box((0.50, -0.07, 1.10), (0.04, 0.22, 0.14), "ff5a4d", 0.01)
    p.finish()


def boss():
    r = root("boss")
    steel, dark, gold, cream, red = "7d70b8", "33265e", "ffc02e", "fff4e0", "e8344e"
    p = Part("boss_body", r, (0, 0, 0.6), 0.055)
    p.box((0, 0, 1.45), (2.45, 1.85, 2.0), steel, 0.16)
    p.box((0, 0, 0.62), (2.60, 2.0, 0.26), gold, 0.06)
    p.box((0, 0, 2.36), (2.60, 2.0, 0.22), gold, 0.06)
    for x in (-1.08, 1.08):
        for z in (0.95, 1.95):
            p.tube([(x, -0.92, z), (x, -0.98, z)], [0.085, 0.07], gold, seg=6, normal=(0, 0, 1))
    for x in (-0.65, 0.65):
        p.tube([(x, 0, 0.55), (x, 0, 0.18), (x, 0, 0.0)], [0.30, 0.34, 0.46], dark, seg=8)
    # Furious eyes, a monocle and a magnificent moustache.
    y = -0.94
    for s in (-1, 1):
        p.decal([(s * 0.48, y - 0.01, 1.98), (s * 0.13, y - 0.01, 1.86), (s * 0.20, y - 0.01, 1.74), (s * 0.55, y - 0.01, 1.70), (s * 0.82, y - 0.01, 1.84),
                 (s * 0.84, y - 0.01, 2.14)], cream, True)
        p.decal([(v[0], y - 0.02, v[2]) for v in flat_oval(s * 0.46, 0, 1.87, 0.12, 0.13, 8)], "ff2f55", True)
        p.decal([(v[0], y - 0.03, v[2]) for v in flat_oval(s * 0.46, 0, 1.87, 0.05, 0.09, 6)], INK)
        p.lock([(s * 0.06, y - 0.06, 1.95), (s * 0.45, y - 0.12, 2.13), (s * 0.80, y - 0.10, 2.30), (s * 1.05, y - 0.04, 2.34)], 0.12, dark, thick=0.7, root=0.9)
        p.lock([(0, y - 0.12, 1.52), (s * 0.35, y - 0.20, 1.40), (s * 0.78, y - 0.18, 1.44), (s * 1.08, y - 0.12, 1.72)], 0.21, dark, thick=0.6, root=0.75)
    count = 14
    loop = [(0.48 + math.cos(2 * math.pi * k / count) * 0.36, y - 0.06, 1.90 + math.sin(2 * math.pi * k / count) * 0.30) for k in range(count + 1)]
    p.tube(loop, [0.035] * (count + 1), gold, seg=5, normal=(0, -1, 0), caps=False)
    for s in (-1, 1):
        p.tube([(s * 0.05, y - 0.10, 0.98), (s * 0.46, y - 0.12, 0.98)], [(0.09, 0.07), (0.25, 0.09)], red, seg=4, normal=(0, -1, 0), spin=0.5)
    p.ball((0, y - 0.13, 0.98), 0.11, gold)
    # From behind: a crimson coat with tails, brass hinges and a wind-up key, so he is never a blank box.
    b = 0.94
    p.box((0, b + 0.02, 1.50), (1.95, 0.10, 1.55), "b3283f", 0.05)
    for s in (-1, 1):
        p.box((s * 0.52, b + 0.08, 0.50), (0.86, 0.12, 0.95), "b3283f", 0.05, taper=0.82)
        p.box((s * 0.52, b + 0.15, 0.12), (0.80, 0.05, 0.10), gold, 0.02)
        p.ball((s * 0.30, b + 0.12, 0.98), 0.09, gold)
        for z in (1.02, 1.98):
            p.box((s * 1.12, b + 0.03, z), (0.26, 0.16, 0.34), gold, 0.04)
    p.tube([(0, b + 0.05, 1.62), (0, b + 0.52, 1.62)], [0.11, 0.09], dark, seg=8, normal=(0, 0, 1))
    for s in (-1, 1):
        ring = [(s * 0.30 + math.cos(2 * math.pi * k / 10) * 0.24, b + 0.54, 1.62 + math.sin(2 * math.pi * k / 10) * 0.27) for k in range(11)]
        p.tube(ring, [0.085] * 11, gold, seg=6, normal=(0, 1, 0), caps=False)
    body = p.finish()

    h = Part("boss_hat", body, (0, 0, 2.46), 0.055)
    h.tube([(0, 0, 2.48), (0, 0, 2.60)], [(1.22, 1.08), (1.26, 1.12)], dark, seg=14)
    h.tube([(0, 0, 2.58), (0, 0, 3.05), (0, 0, 3.55), (0, 0, 3.62)], [(0.74, 0.70), (0.70, 0.66), (0.82, 0.78), (0.76, 0.72)], dark, seg=12)
    h.tube([(0, 0, 2.60), (0, 0, 2.82)], [(0.78, 0.74), (0.765, 0.725)], red, seg=12)
    h.tube([(0.25, -0.72, 2.72), (0.25, -0.80, 2.72)], [0.16, 0.14], gold, seg=8, normal=(0, 0, 1))
    h.finish()

    for side, s in (("L", 1), ("R", -1)):
        f = Part(f"boss_fist{side}", body, (s * 1.62, -0.35, 1.15), 0.05)
        c = Vector((s * 1.62, -0.42, 1.10))
        f.box(c, (0.62, 0.62, 0.56), cream, 0.12)
        for i in range(4):
            f.box(c + Vector(((i - 1.5) * 0.155, -0.30, 0.02)), (0.15, 0.22, 0.40), cream, 0.04)
        f.box(c + Vector((-s * 0.30, -0.16, 0.14)), (0.18, 0.36, 0.18), cream, 0.05)
        f.tube([c + Vector((0, 0.28, 0)), c + Vector((0, 0.44, 0))], [0.30, 0.34], gold, seg=8, normal=(0, 0, 1))
        f.finish()


def guard():
    """The night watch: a pompous little boiler in a peaked cap, rolling on one wheel behind a torch."""
    r = root("guard")
    steel, dark, gold, cream, navy = "a9b4f2", "33265e", "ffc02e", "fff4e0", "5f74e0"
    w = Part("guard_wheel", r, (0, 0, 0.30), 0.03)
    w.tube([(-0.16, 0, 0.30), (0.16, 0, 0.30)], [0.30, 0.30], dark, seg=12, normal=(0, 0, 1))
    for s in (-1, 1):
        w.tube([(s * 0.15, 0, 0.30), (s * 0.20, 0, 0.30)], [0.17, 0.13], gold, seg=6, normal=(0, 0, 1))
        for a in (0, 120, 240):
            x, y = math.cos(math.radians(a)) * 0.22, math.sin(math.radians(a)) * 0.22
            w.ball((s * 0.165, x, 0.30 + y), 0.035, gold)
    w.finish()

    p = Part("guard_body", r, (0, 0, 0.55), 0.032)
    # Coat, belt and a big round belly.
    p.tube([(0, 0, 0.42), (0, 0, 0.52), (0, 0, 0.86), (0, 0, 1.22), (0, 0, 1.36)], [(0.40, 0.37), (0.53, 0.48), (0.57, 0.52), (0.45, 0.41), (0.30, 0.28)], navy, seg=10, spin=0.5)
    p.tube([(0, 0, 0.66), (0, 0, 0.78)], [(0.585, 0.535), (0.60, 0.55)], dark, seg=10, spin=0.5)
    p.box((0, -0.56, 0.72), (0.22, 0.08, 0.17), gold, 0.02)
    for z in (0.94, 1.12):
        for s in (-1, 1):
            p.ball((s * 0.13, -0.50 + (z - 0.94) * 0.36, z), 0.048, gold)
    # Shoulder boards, and a ring of keys that never helps him.
    for s in (-1, 1):
        p.box((s * 0.42, 0, 1.26), (0.30, 0.34, 0.09), gold, 0.03)
    ring = [(-0.60, math.cos(2 * math.pi * k / 10) * 0.11 - 0.12, 0.56 + math.sin(2 * math.pi * k / 10) * 0.11) for k in range(11)]
    p.tube(ring, [0.026] * 11, gold, seg=5, normal=(1, 0, 0), caps=False)
    p.box((-0.61, -0.16, 0.38), (0.04, 0.07, 0.18), gold, 0.01)
    p.box((-0.61, -0.06, 0.40), (0.04, 0.06, 0.15), cream, 0.01)
    # A back panel with a wind-up key, so he reads from behind too.
    p.box((0, 0.50, 0.98), (0.44, 0.08, 0.36), steel, 0.03)
    p.tube([(0, 0.50, 1.0), (0, 0.72, 1.0)], [0.05, 0.05], dark, seg=6, normal=(0, 0, 1))
    for s in (-1, 1):
        loop = [(s * 0.14 + math.cos(2 * math.pi * k / 8) * 0.11, 0.74, 1.0 + math.sin(2 * math.pi * k / 8) * 0.13) for k in range(9)]
        p.tube(loop, [0.04] * 9, gold, seg=5, normal=(0, 1, 0), caps=False)
    # One arm behind him, one holding the torch out in front.
    p.tube([(-0.52, 0, 1.16), (-0.68, 0.12, 0.92), (-0.46, 0.44, 0.80)], [0.12, 0.11, 0.10], navy, seg=7, normal=(0, 0, 1))
    p.tube([(0.50, 0, 1.16), (0.68, -0.16, 0.98), (0.50, -0.48, 0.98)], [0.12, 0.115, 0.10], navy, seg=7, normal=(0, 0, 1))
    p.ball((0.48, -0.56, 0.98), 0.125, cream)
    p.tube([(0.48, -0.44, 1.0), (0.48, -0.86, 0.98), (0.48, -0.90, 0.98), (0.48, -1.06, 0.97)], [0.072, 0.072, 0.13, 0.16], dark, seg=9, normal=(0, 0, 1))
    p.tube([(0.48, -1.05, 0.97), (0.48, -1.075, 0.97)], [0.135, 0.13], "fff3b0", seg=9, normal=(0, 0, 1))
    p.decal(flat_oval(0.48, -1.085, 0.97, 0.12, 0.12), "fff9d8", True)
    p.finish()

    h = Part("guard_head", r, (0, 0, 1.36), 0.032)
    h.box((0, 0, 1.62), (0.74, 0.62, 0.56), steel, 0.13)
    for s in (-1, 1):
        h.tube([(s * 0.36, 0.02, 1.62), (s * 0.44, 0.02, 1.62)], [0.13, 0.10], gold, seg=8, normal=(0, 0, 1))
        # The Landlord makes all his staff wear the moustache.
        h.lock([(0, -0.35, 1.50), (s * 0.13, -0.40, 1.46), (s * 0.28, -0.39, 1.48), (s * 0.40, -0.35, 1.60)], 0.09, dark, thick=0.6, root=0.8)
    h.box((0, -0.315, 1.665), (0.62, 0.03, 0.24), cream, 0.04)
    # Peaked cap.
    h.tube([(0, 0, 1.86), (0, 0, 1.98)], [(0.41, 0.36), (0.42, 0.37)], dark, seg=12)
    h.tube([(0, 0.0, 1.96), (0, 0.02, 2.12), (0, 0.04, 2.20)], [(0.43, 0.38), (0.50, 0.46), (0.36, 0.33)], navy, seg=12)
    h.sheet([((-0.34, -0.26, 1.90), (0, -0.33, 1.90), (0.34, -0.26, 1.90)), ((-0.30, -0.42, 1.86), (0, -0.50, 1.86), (0.30, -0.42, 1.86))], (INK, dark), ink=0.02)
    h.tube([(0, -0.38, 2.06), (0, -0.48, 2.05)], [0.11, 0.09], gold, seg=6, normal=(0, 0, 1))
    head = h.finish()

    y = -0.337
    calm = Part("guard_calm", head, (0, 0, 1.66), 0)
    wide = Part("guard_wide", head, (0, 0, 1.66), 0)
    for s in (-1, 1):
        # Half-shut on an ordinary night, saucers when there is a ghost.
        calm.decal([(s * 0.15, y, 1.635)] + [(s * 0.15 + math.cos(math.pi + math.pi * k / 6) * 0.075, y, 1.66 + math.sin(math.pi + math.pi * k / 6) * 0.075) for k in range(7)], INK)
        calm.ribbon([(s * 0.05, y, 1.655), (s * 0.25, y, 1.665)], [(s * 0.05, y, 1.685), (s * 0.25, y, 1.70)], INK)
        wide.decal([(x, y, z) for x, _, z in flat_oval(s * 0.155, 0, 1.665, 0.105, 0.105, 12)], INK)
        wide.decal([(x, y - 0.006, z) for x, _, z in flat_oval(s * 0.155, 0, 1.665, 0.08, 0.08, 12)], "ffffff", True)
        wide.decal([(x, y - 0.012, z) for x, _, z in flat_oval(s * 0.155, 0, 1.665, 0.028, 0.032, 8)], INK)
    calm.finish()
    wide.finish()


def frond(part, base, direction, reach, width, lift, droop, colors, teeth=9, ink=0.03):
    """A palm frond: a V-shaped blade with a toothed edge that arches up, then hangs."""
    d = Vector((direction[0], direction[1], 0)).normalized()
    side = Vector((-d.y, d.x, 0))
    rows = []
    n = teeth * 2
    for i in range(n + 1):
        t = i / n
        rib = Vector(base) + d * reach * (t - 0.13 * t ** 3) + Vector((0, 0, lift * math.sin(t * math.pi * 0.62) - droop * t ** 2.4))
        w = width * math.sin(min(1, t * 1.15 + 0.10) * math.pi * 0.93) ** 0.7 * (1.0 if i % 2 else 0.62)
        if i == n:
            w = 0
        sag = Vector((0, 0, -w * 0.42))
        sweep = d * w * 0.35 if i % 2 else Vector()
        rows.append((rib - side * w + sag + sweep, rib, rib + side * w + sag + sweep))
    part.sheet(rows, colors, ink, 0.035)


def palm():
    r = root("palm")
    p = Part("palm_trunk", r, (0, 0, 0), 0.04)
    trunk = []
    n = 13
    for i in range(n + 1):
        t = i / n
        trunk.append((0.95 * t ** 1.7, 0.1 * math.sin(t * 3), 4.0 * t))
    points, sizes = [], []
    for i, q in enumerate(trunk[:-1]):
        base = 0.24 - 0.10 * i / n + (0.12 if i == 0 else 0)
        a, b2 = Vector(q), Vector(trunk[i + 1])
        points += [a, a.lerp(b2, 0.9)]
        sizes += [base * 0.86, base * 1.12]
    p.tube(points, sizes, "a9744f", seg=8)
    for i in range(0, n, 2):
        a = Vector(trunk[i]).lerp(Vector(trunk[i + 1]), 0.9)
        p.tube([a - Vector((0, 0, 0.05)), a + Vector((0, 0, 0.03))], [(0.24 - 0.10 * i / n) * 1.13] * 2, "7f5138", seg=8)
    p.finish()
    top = Vector(trunk[-1])
    c = Part("palm_crown", r, tuple(top), 0.035)
    greens = [("2f9e63", "57c776"), ("23875b", "43b56d"), ("3aa95f", "86d977")]
    for i in range(9):
        a = 2 * math.pi * i / 9 + 0.25 * math.sin(i * 5.1)
        frond(c, top + Vector((0, 0, 0.05)), (math.cos(a), math.sin(a)), 2.45 + 0.3 * math.sin(i * 2.3), 0.52, 0.75 + 0.2 * math.sin(i * 3.7), 1.75, greens[i % 3])
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.5
        frond(c, top + Vector((0, 0, 0.12)), (math.cos(a), math.sin(a)), 1.55, 0.30, 1.05, 0.75, greens[2 - i % 2], 7)
    for a in (0.4, 2.2, 3.7, 5.2):
        c.ball(top + Vector((math.cos(a) * 0.22, math.sin(a) * 0.22, -0.16)), 0.16, "6d4030", 1)
    c.finish()


def rock_shape(part, center, size, seed, color, top_color):
    import random
    rnd = random.Random(seed)
    faces = part.ball(center, size, color, 2)
    verts = {v for f in faces for v in f.verts}
    cuts = [(Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.1, 1))).normalized(), rnd.uniform(0.62, 0.86)) for _ in range(11)]
    c, s = Vector(center), Vector(size)
    for v in verts:
        q = Vector(((v.co.x - c.x) / s.x, (v.co.y - c.y) / s.y, (v.co.z - c.z) / s.z))
        for normal, d in cuts:  # slice flat facets off the ball, like chipped stone
            over = q.dot(normal) - d
            if over > 0:
                q -= normal * over
        v.co = Vector((q.x * s.x, q.y * s.y, q.z * s.z)) + c
    part.bm.normal_update()
    part._paint([f for f in faces if f.normal.z > 0.62], top_color)
    part._paint([f for f in faces if -0.2 < f.normal.z <= 0.62 and f.normal.x > 0.3], "8d7fa0")


def rocks():
    for name, stones in {
        "rockA": [((0, 0, 0.45), (1.25, 0.95, 1.05), 3), ((1.25, -0.35, 0.18), (0.62, 0.55, 0.5), 8), ((-0.95, -0.65, 0.1), (0.45, 0.42, 0.36), 5)],
        "rockB": [((0, 0, 0.9), (0.95, 0.85, 1.75), 12), ((0.95, 0.2, 0.4), (0.75, 0.7, 0.95), 21), ((-0.5, -0.8, 0.15), (0.6, 0.45, 0.42), 9)],
        "rockC": [((0, 0, 0.16), (0.55, 0.45, 0.36), 31), ((0.55, 0.15, 0.08), (0.28, 0.26, 0.2), 33)],
    }.items():
        p = Part(name + "_mesh", root(name), (0, 0, 0), 0.04)
        for center, size, seed in stones:
            rock_shape(p, center, size, seed, "a797b4", "d9cbd0")
        p.finish()


def plants():
    p = Part("fern_mesh", root("fern"), (0, 0, 0), 0.03)
    for i in range(11):
        a = 2.399 * i
        inner = i > 6
        frond(p, (0, 0, 0.02), (math.cos(a), math.sin(a)), 0.75 if inner else 1.15, 0.20, 0.95 if inner else 0.62, 0.15 if inner else 0.6,
              (("1f8a5c", "3fb56c"), ("2c9c60", "6fd07a"))[i % 2], 6, 0.025)
    p.finish()
    p = Part("bloom_mesh", root("bloom"), (0, 0, 0), 0.025)
    for i in range(9):
        a = 2.399 * i
        frond(p, (0, 0, 0.02), (math.cos(a), math.sin(a)), 0.7, 0.24, 0.5, 0.25, ("23875b", "4fbe70"), 2, 0.025)
    for x, y, z, c in ((0.25, -0.3, 0.62, "ff5f8f"), (-0.32, -0.12, 0.72, "ff8a5c"), (0.05, 0.28, 0.80, "ff5f8f"), (0.42, 0.2, 0.55, "ffd15c")):
        for k in range(5):
            a = 2 * math.pi * k / 5
            tip = Vector((x + math.cos(a) * 0.20, y + math.sin(a) * 0.20, z + 0.05))
            p.lock([(x, y, z), Vector((x, y, z)).lerp(tip, 0.6) + Vector((0, 0, 0.04)), tip], 0.085, c, normal=(0, 0, 1), thick=0.3, root=0.5)
        p.ball((x, y, z + 0.05), 0.05, "ffe27a")
    p.finish()


def beach_things():
    p = Part("crate_mesh", root("crate"), (0, 0, 0), 0.03)
    p.box((0, 0, 0.45), (0.86, 0.86, 0.86), "b9814f", 0.02)
    for z in (0.08, 0.82):
        p.box((0, 0, z), (0.98, 0.98, 0.13), "d9a469", 0.015)
    for x in (-0.43, 0.43):
        for y in (-0.43, 0.43):
            p.box((x, y, 0.45), (0.13, 0.13, 0.70), "d9a469", 0.01)
    p.finish()

    p = Part("barrel_mesh", root("barrel"), (0, 0, 0), 0.03)
    p.tube([(0, 0, 0), (0, 0, 0.3), (0, 0, 0.62), (0, 0, 0.95)], [0.34, 0.43, 0.43, 0.34], "9c5f3f", seg=10)
    for z in (0.16, 0.76):
        p.tube([(0, 0, z), (0, 0, z + 0.09)], [0.42, 0.43], "4a4468", seg=10)
    p.tube([(0, 0, 0.94), (0, 0, 0.97)], [0.28, 0.27], "c98a5c", seg=10)
    p.finish()

    p = Part("lounger_mesh", root("lounger"), (0, 0, 0), 0.025)
    for i in range(7):
        p.box((0, -0.75 + i * 0.2, 0.36), (0.72, 0.15, 0.06), "fff4e0" if i % 2 else "35b8c4", 0.01)
    for i in range(5):
        p.box((0, 0.68 + i * 0.11, 0.42 + i * 0.16), (0.72, 0.09, 0.15), "35b8c4" if i % 2 else "fff4e0", 0.01)
    for x in (-0.33, 0.33):
        p.tube([(x, -0.8, 0.32), (x, 0.62, 0.32), (x, 1.18, 1.1)], [0.045] * 3, "b9814f", seg=6)
        for y in (-0.6, 0.5):
            p.tube([(x, y, 0.32), (x, y, 0)], [0.04, 0.04], "b9814f", seg=6)
    p.finish()

    p = Part("towel_mesh", root("towel"), (0, 0, 0), 0.02)
    for i in range(8):
        p.box((0, -0.84 + i * 0.24, 0.03 + 0.012 * math.sin(i * 1.8)), (1.0, 0.24, 0.05), "ff6b7d" if i % 2 else "fff1d8")
    p.finish()

    p = Part("ball_mesh", root("ball"), (0, 0, 0), 0.025)
    faces = p.ball((0, 0, 0.34), 0.34, "fff4e0", 2)
    for f in faces:
        c = f.calc_center_median()
        k = int((math.atan2(c.y, c.x) + math.pi) / (2 * math.pi) * 6) % 6
        p._paint([f], ("ff5a4d", "fff4e0", "2fb4cf", "fff4e0", "ffc93c", "fff4e0")[k])
    p.finish()

    p = Part("cooler_mesh", root("cooler"), (0, 0, 0), 0.025)
    p.box((0, 0, 0.26), (0.85, 0.5, 0.5), "2f7fd0", 0.03)
    p.box((0, 0, 0.55), (0.92, 0.56, 0.12), "fff4e0", 0.03)
    p.tube([(-0.40, 0, 0.45), (-0.36, 0, 0.78), (0.36, 0, 0.78), (0.40, 0, 0.45)], [0.03] * 4, "fff4e0", seg=5, normal=(0, 1, 0))
    p.finish()

    p = Part("star_mesh", root("star"), (0, 0, 0), 0.02)
    for k in range(5):
        a = 2 * math.pi * k / 5
        p.lock([(0, 0, 0.05), (math.cos(a) * 0.13, math.sin(a) * 0.13, 0.05), (math.cos(a) * 0.3, math.sin(a) * 0.3, 0.02)], 0.1, "ff7a52", normal=(0, 0, 1), thick=0.5, root=0.9)
    p.finish()

    p = Part("castle_mesh", root("castle"), (0, 0, 0), 0.025)
    p.box((0, 0, 0.16), (1.0, 1.0, 0.32), "eec07c", 0.03)
    for x in (-0.42, 0.42):
        for y in (-0.42, 0.42):
            p.tube([(x, y, 0), (x, y, 0.55)], [0.2, 0.15], "f5cd8c", seg=8)
            p.tube([(x, y, 0.55), (x, y, 0.8)], [0.19, 0], "e8b36c", seg=8)
    p.tube([(0, 0, 0.3), (0, 0, 0.85)], [0.24, 0.18], "f5cd8c", seg=8)
    p.tube([(0, 0, 0.85), (0, 0, 1.2)], [0.23, 0], "e8b36c", seg=8)
    p.tube([(0, 0, 1.15), (0, 0, 1.5)], [0.015, 0.015], "7f5138", seg=5)
    p.box((0.12, 0, 1.42), (0.24, 0.02, 0.15), "ff5a4d")
    p.finish()


def sea_things():
    p = Part("boat_mesh", root("boat"), (0, 0, 0), 0.05)
    stations = [(-1.7, 0.42, 0.5), (-1.0, 0.72, 0.38), (0.0, 0.80, 0.34), (1.0, 0.58, 0.42), (1.9, 0.0, 0.7)]
    rings = []
    for x, w, top in stations:
        rings.append([p.bm.verts.new(q) for q in ((x, -w, top), (x, -w * 0.62, -0.25), (x, w * 0.62, -0.25), (x, w, top))])
    faces = []
    for a, c in zip(rings, rings[1:]):
        for k in range(3):
            quad = [a[k], a[k + 1], c[k + 1], c[k]]
            faces.append(p.bm.faces.new(quad))
        faces.append(p.bm.faces.new([a[3], a[0], c[0], c[3]]))
    faces.append(p.bm.faces.new(rings[0]))
    bmesh.ops.remove_doubles(p.bm, verts=list({v for f in faces for v in f.verts}), dist=1e-4)
    faces = [f for f in p.bm.faces if f.is_valid]
    bmesh.ops.recalc_face_normals(p.bm, faces=faces)
    p._paint(faces, "ff6b57")
    p._paint([f for f in faces if f.normal.z > 0.6], "f6dcb4")
    p.tube([(0.2, 0, 0.3), (0.2, 0, 3.4)], [0.06, 0.045], "a9744f", seg=6)
    for sail, c in (([(0.30, 0, 0.75), (0.30, 0, 3.25), (1.75, 0, 0.85)], "fff4e0"), ([(0.10, 0, 0.75), (0.10, 0, 2.95), (-1.35, 0, 0.75)], "ffc93c")):
        for lift, order in ((-0.09, sail), (0.09, sail[::-1])):
            m = sum((Vector(q) for q in sail), Vector()) / 3 + Vector((0, lift, 0))
            vs = [p.bm.verts.new(q) for q in order]
            mid = p.bm.verts.new(m)
            f = [p.bm.faces.new((mid, vs[i], vs[(i + 1) % 3])) for i in range(3)]
            p._paint(f, c)
    p.finish()

    p = Part("buoy_mesh", root("buoy"), (0, 0, 0), 0.04)
    p.tube([(0, 0, -0.2), (0, 0, 0.18), (0, 0, 0.3)], [0.4, 0.45, 0.3], "ff5a4d", seg=10)
    p.tube([(0, 0, 0.3), (0, 0, 0.62), (0, 0, 0.95)], [0.24, 0.17, 0.12], "fff4e0", seg=8)
    p.ball((0, 0, 1.05), 0.13, "ffc93c")
    p.finish()

    g = root("gull")
    b = Part("gull_body", g, (0, 0, 0), 0.03)
    b.tube([(0, -0.42, 0.06), (0, -0.25, 0.04), (0, 0.1, 0), (0, 0.42, 0.02)], [0.02, 0.10, 0.13, (0.12, 0.02)], "fffaf0", seg=7, normal=(0, 0, 1))
    b.lock([(0, -0.40, 0.06), (0, -0.48, 0.05), (0, -0.56, 0.01)], 0.05, "ffb02e", normal=(0, 0, 1), thick=0.8, root=1)
    body = b.finish()
    for side, s in (("L", 1), ("R", -1)):
        w = Part(f"gull_wing{side}", body, (s * 0.08, 0, 0.05), 0.025)
        w.sheet([((s * 0.08, -0.16, 0.05), (s * 0.08, 0.0, 0.07), (s * 0.08, 0.16, 0.05)), ((s * 0.5, -0.20, 0.17), (s * 0.5, -0.04, 0.19), (s * 0.5, 0.12, 0.17)),
                 ((s * 0.98, 0.02, 0.10), (s * 0.98, 0.08, 0.11), (s * 0.98, 0.14, 0.10))], ("fffaf0", "c9c4de"), 0.02, 0.02)
        w.finish()


def deck_parts():
    p = Part("post_mesh", root("post"), (0, 0, 0), 0.03)
    p.box((0, 0, -0.3), (0.34, 0.34, 1.7), "8a5a45", 0.03)
    p.box((0, 0, 0.58), (0.44, 0.44, 0.12), "ff6b57", 0.03)
    p.tube([(0, 0, 0.64), (0, 0, 0.74)], [0.12, 0.08], "ffc93c", seg=8)
    p.finish()

    p = Part("lamp_mesh", root("lamp"), (0, 0, 0), 0.03)
    p.box((0, 0, 1.0), (0.2, 0.2, 4.4), "8a5a45", 0.03)
    p.tube([(0, 0, 3.0), (0, -0.55, 3.12)], [0.05, 0.05], "4a4468", seg=6)
    p.tube([(0, -0.55, 3.1), (0, -0.55, 2.98), (0, -0.55, 2.62), (0, -0.55, 2.55)], [0.12, 0.22, 0.18, 0.1], "4a4468", seg=8)
    for f in p.ball((0, -0.55, 2.78), (0.20, 0.20, 0.16), "ffe08a", 1):
        f[p.glow] = 1
    p.finish()

    p = Part("speaker_mesh", root("speaker"), (0, 0, 0), 0.03)
    p.box((0, 0, 0.75), (1.0, 0.75, 1.5), "3a2f63", 0.05)
    for z, rad in ((0.48, 0.34), (1.1, 0.2)):
        p.tube([(0, -0.36, z), (0, -0.42, z)], [rad + 0.05, rad], "ff6b57", seg=12, normal=(0, 0, 1))
        p.tube([(0, -0.41, z), (0, -0.43, z)], [rad * 0.72, rad * 0.35], "211738", seg=12, normal=(0, 0, 1))
        p.ball((0, -0.41, z), rad * 0.3, "ffc93c")
    p.finish()


def hull(part, stations, side, deck, trim):
    """A boat from front to back. stations are (y, half width, deck height, keel height)."""
    rings = []
    for y, w, top, keel in stations:
        rings.append([part.bm.verts.new(q) for q in ((-w, y, top), (-w * 1.06, y, top - 0.10), (-w * 0.55, y, keel), (w * 0.55, y, keel), (w * 1.06, y, top - 0.10), (w, y, top))])
    skins = {deck: [], trim: [], side: []}
    for a, c in zip(rings, rings[1:]):
        for k, color in enumerate((trim, side, side, side, trim)):
            skins[color].append(part.bm.faces.new([a[k], a[k + 1], c[k + 1], c[k]]))
        skins[deck].append(part.bm.faces.new([a[5], a[0], c[0], c[5]]))
    skins[side] += [part.bm.faces.new(rings[0]), part.bm.faces.new(rings[-1][::-1])]
    every = [f for faces in skins.values() for f in faces]
    bmesh.ops.recalc_face_normals(part.bm, faces=every)
    for color, faces in skins.items():
        part._paint(faces, color)


def chase_boats():
    """Everything in the Getaway floats at height 0 and points along -y, like the cast."""
    cream, coral, dark, gold, violet = "fff4e0", "ff6b57", "33265e", "ffc02e", "8b76c9"
    p = Part("ski_hull", root("ski"), (0, 0, 0), 0.045)
    hull(p, [(-1.65, 0.06, 0.62, 0.42), (-1.25, 0.34, 0.56, 0.10), (-0.55, 0.56, 0.46, -0.12), (0.55, 0.60, 0.36, -0.14), (1.25, 0.52, 0.34, -0.04)], coral, cream, dark)
    p.tube([(0, -0.42, 0.50), (0, 0.30, 0.50), (0, 1.02, 0.44)], [(0.24, 0.12), (0.27, 0.12), (0.20, 0.09)], dark, seg=8, normal=(0, 0, 1))
    for s in (-1, 1):
        p.box((s * 0.40, 0.55, 0.40), (0.10, 1.10, 0.05), "ffc02e", 0.01)
    p.tube([(0, -1.30, 0.55), (0, -0.95, 0.78), (0, -0.62, 0.70)], [(0.10, 0.06), (0.30, 0.16), (0.22, 0.10)], dark, seg=7, normal=(0, 0, 1))
    p.tube([(0, -0.78, 0.74), (0, -0.62, 1.10)], [0.06, 0.05], dark, seg=6, normal=(1, 0, 0))
    p.tube([(-0.40, -0.58, 1.14), (0.40, -0.58, 1.14)], [0.055, 0.055], dark, seg=6, normal=(0, 0, 1))
    for s in (-1, 1):
        p.tube([(s * 0.34, -0.58, 1.14), (s * 0.52, -0.56, 1.13)], [0.075, 0.075], gold, seg=6, normal=(0, 0, 1))
        p.box((s * 0.30, 1.28, 0.16), (0.16, 0.16, 0.16), gold, 0.03)
    p.finish()

    # A rented pedal swan, in the Landlord's colours and his temper.
    p = Part("swan_hull", root("swan"), (0, 0, 0), 0.045)
    hull(p, [(-1.15, 0.30, 0.42, 0.10), (-0.70, 0.70, 0.52, -0.10), (0.20, 0.82, 0.55, -0.14), (0.95, 0.56, 0.72, 0.00), (1.40, 0.10, 1.05, 0.62)], "fffaf5", "e4daff", "a48be0")
    p.tube([(0, -0.92, 0.35), (0, -1.10, 0.85), (0, -0.92, 1.35), (0, -0.98, 1.72), (0, -1.16, 1.84)], [0.24, 0.18, 0.15, 0.17, 0.20], "fffaf5", seg=8, normal=(1, 0, 0))
    p.ball((0, -1.18, 1.88), (0.25, 0.30, 0.24), "fffaf5", 1)
    p.tube([(0, -1.40, 1.86), (0, -1.60, 1.80), (0, -1.82, 1.72)], [(0.17, 0.12), (0.16, 0.09), (0.05, 0.04)], "ff9a2e", seg=6, normal=(0, 0, 1))
    for s in (-1, 1):
        p.lock([(s * 0.12, -1.42, 2.02), (s * 0.22, -1.34, 2.06), (s * 0.28, -1.18, 2.14)], 0.07, dark, thick=0.7, root=1)
        p.ball((s * 0.20, -1.33, 1.93), 0.055, INK)
        p.lock([(s * 0.78, -0.40, 0.52), (s * 1.02, 0.35, 0.72), (s * 0.80, 1.20, 1.02)], 0.34, "fffaf5", normal=(s, 0, 0), thick=0.35, root=0.8)
    p.finish()

    p = Part("tug_hull", root("tug"), (0, 0, 0), 0.05)
    hull(p, [(-1.65, 0.16, 0.86, 0.35), (-1.10, 0.78, 0.70, -0.05), (0.10, 0.98, 0.58, -0.16), (1.35, 0.86, 0.60, -0.10)], "7a86d8", "f6dcb4", dark)
    for y, w in ((-1.05, 0.82), (-0.1, 1.02), (0.85, 0.96)):
        for s in (-1, 1):
            ring = [(s * w, y + math.cos(2 * math.pi * k / 8) * 0.17, 0.34 + math.sin(2 * math.pi * k / 8) * 0.17) for k in range(9)]
            p.tube(ring, [0.075] * 9, INK, seg=5, normal=(1, 0, 0), caps=False)
    p.tube([(0, -0.55, 0.55), (0, -0.55, 1.35), (0, -0.55, 1.50)], [0.22, 0.20, 0.26], coral, seg=9)
    p.tube([(0, -0.55, 1.20), (0, -0.55, 1.32)], [0.215, 0.215], cream, seg=9)
    p.finish()

    p = Part("speedboat_hull", root("speedboat"), (0, 0, 0), 0.06)
    hull(p, [(-3.3, 0.10, 1.10, 0.70), (-2.3, 0.86, 1.02, 0.16), (-0.8, 1.42, 0.88, -0.18), (0.9, 1.55, 0.78, -0.22), (2.3, 1.40, 0.80, -0.12)], "5b4a9e", "d9b98a", gold)
    p.sheet([((-1.05, -1.05, 0.95), (0, -1.45, 0.98), (1.05, -1.05, 0.95)), ((-0.92, -0.80, 1.45), (0, -1.12, 1.52), (0.92, -0.80, 1.45))], ("bfeaff", "9fdcff"), 0.05)
    for s in (-1, 1):
        p.box((s * 0.55, 2.42, 0.62), (0.50, 0.42, 0.72), dark, 0.08)
        p.box((s * 0.55, 2.42, 1.02), (0.54, 0.46, 0.12), gold, 0.04)
        p.tube([(s * 1.50, 1.7, 0.80), (s * 1.62, 2.1, 1.28), (s * 1.62, 2.6, 1.36)], [0.10, 0.14, 0.05], gold, seg=6, normal=(1, 0, 0))
    p.tube([(1.28, 2.15, 0.8), (1.28, 2.25, 2.7)], [0.05, 0.04], gold, seg=6, normal=(1, 0, 0))
    p.box((1.28, 2.62, 2.42), (0.04, 0.78, 0.48), "ff3b4e", 0.01)
    p.finish()


def island():
    for name, scale in (("islandA", 1.0), ("islandB", 0.72)):
        p = Part(name + "_mesh", root(name), (0, 0, 0), 0.0)
        rock_shape(p, (0, 0, 0.5), (7.5 * scale, 4, 5.5), 40 if scale == 1 else 47, "7d86bd", "6fb58f")
        rock_shape(p, (5.2 * scale, 0.5, 0), (4.2, 3, 2.9), 44, "8790c6", "78bf96")
        rock_shape(p, (-5.8 * scale, -0.4, 0), (3.6, 3, 2.2), 45, "8790c6", "78bf96")
        p.finish()


def parasol():
    r = root("parasol")
    p = Part("parasol_mesh", r, (0, 0, 0), 0.04)
    p.tube([(0, 0, 0), (0, 0, 2.5)], [0.05, 0.05], "fff4e0", seg=6)
    n = 10
    for i in range(n):
        a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        pts = [(0, 0, 2.95), (math.cos(a) * 0.95, math.sin(a) * 0.95, 2.72), (math.cos(b) * 0.95, math.sin(b) * 0.95, 2.72),
               (math.cos(b) * 1.55, math.sin(b) * 1.55, 2.25), (math.cos(a) * 1.55, math.sin(a) * 1.55, 2.25)]
        v = [p.bm.verts.new(q) for q in pts]
        shade = [p.bm.faces.new((v[0], v[1], v[2])), p.bm.faces.new((v[1], v[4], v[3], v[2]))]
        p._paint(shade, "ff5a4d" if i % 2 else "fff4e0")
    p.ball((0, 0, 2.99), 0.09, "ffc93c")
    p.finish()


def hut():
    r = root("hut")
    p = Part("hut_mesh", r, (0, 0, 0), 0.045)
    for i in range(14):
        p.box((-1.755 + i * 0.27, -0.55, 0.6), (0.26, 0.12, 1.2), ("d99a5e", "c98a50", "e0a76c")[i % 3], 0.012)
    p.box((0, -0.62, 0.16), (3.9, 0.12, 0.2), "2bb7a8", 0.02)
    p.box((0, -0.62, 1.0), (3.9, 0.12, 0.2), "2bb7a8", 0.02)
    p.box((0, -0.66, 1.26), (4.2, 0.75, 0.13), "fff0d2", 0.04)
    p.box((0, 0.9, 1.5), (3.7, 0.1, 3.0), "7a4a3a")
    for z in (1.55, 2.2):
        p.box((0, 0.72, z), (3.2, 0.3, 0.07), "d9a469")
        for i in range(9):
            c = ("ff5a4d", "2fb4cf", "ffc93c", "5fc277", "c77dff")[(i * 3 + int(z)) % 5]
            x = -1.4 + i * 0.35
            p.tube([(x, 0.70, z + 0.03), (x, 0.70, z + 0.26), (x, 0.70, z + 0.32), (x, 0.70, z + 0.45)], [0.085, 0.085, 0.04, 0.04], c, seg=6)
    for x in (-1.9, 1.9):
        for y in (-0.75, 0.85):
            p.tube([(x, y, 0), (x, y, 3.0)], [0.10, 0.085], "a9744f", seg=7)
    # Two shaggy layers of thatch.
    for layer, (z, w, d, h) in enumerate(((2.75, 2.75, 1.75, 0.75), (3.30, 1.95, 1.15, 0.75))):
        top = [(-w * 0.62, 0, z + h), (w * 0.62, 0, z + h)]
        n = 15
        for side in (-1, 1):
            for i in range(n):
                t0, t1 = i / n, (i + 1) / n
                mid = (t0 + t1) / 2
                hang = 0.16 + 0.10 * ((i * 7 + layer * 3) % 3)
                p.lock([(top[0][0] + (top[1][0] - top[0][0]) * mid, 0, z + h), (-w + 2 * w * mid, side * d * 0.75, z + h * 0.32),
                        (-w * 1.04 + 2.08 * w * mid, side * d, z - hang)], 2.7 * w / n, ("e9b95f", "d79f49", "f3cd7d")[(i + layer) % 3], normal=(0, side, 1.6), thick=0.22, root=0.55)
        for side in (-1, 1):
            for i in range(7):
                y = d * (-0.85 + 1.7 * i / 6)
                p.lock([(side * w * 0.60, 0, z + h), (side * w * 0.95, y * 0.7, z + h * 0.35), (side * w * 1.10, y, z - 0.2)], 0.42, ("d79f49", "e9b95f")[i % 2],
                       normal=(side, 0, 1.4), thick=0.25, root=0.4)
    p.tube([(-1.3, 0, 4.06), (1.3, 0, 4.06)], [0.13, 0.13], "a9744f", seg=7, normal=(0, 0, 1))
    for i, c in enumerate(("ff5a4d", "ffc93c", "c77dff")):
        x = -1.2 + i * 1.05
        p.tube([(x, -0.72, 1.32), (x, -0.72, 1.62)], [0.10, 0.15], c, seg=7)
        p.tube([(x + 0.04, -0.72, 1.6), (x + 0.12, -0.72, 1.86)], [0.018, 0.018], "fff4e0", seg=4)
    for x in (-1.3, 0, 1.3):
        p.tube([(x, -1.45, 0), (x, -1.45, 0.72)], [0.06, 0.06], "a9744f", seg=6)
        p.tube([(x, -1.45, 0.70), (x, -1.45, 0.84)], [0.26, 0.28], "ff6b57", seg=9)
    for x, c, stripe in ((2.62, "ff5a4d", "fff4e0"), (3.12, "2fb4cf", "ffc93c")):
        p.tube([(x, 0.2, 0), (x, 0.24, 0.6), (x, 0.32, 1.6), (x, 0.42, 2.5), (x, 0.46, 2.8)], [(0.12, 0.05), (0.27, 0.06), (0.28, 0.06), (0.15, 0.05), 0], c, seg=10)
        p.tube([(x, 0.13, 0.25), (x, 0.23, 1.6), (x, 0.36, 2.5)], [(0.05, 0.02), (0.06, 0.02), (0.03, 0.02)], stripe, seg=4)
    p.finish()


BUILDERS = [juno, mika, roller, popper, boss, guard, palm, parasol, hut, rocks, plants, beach_things, sea_things, chase_boats, deck_parts, island, *TOWN]
for build in BUILDERS:
    build()

out = os.path.join(HERE, "..", "public", "models", "cast.glb")
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True, export_animations=False,
                          export_vertex_color="NAME", export_vertex_color_name="Col", export_all_vertex_colors=False)
pack(out)
triangles = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for p in o.data.polygons)
print(f"EXPORTED {os.path.getsize(out) // 1024} KB, {triangles} triangles including outlines")

if "--preview" in sys.argv:
    folder = sys.argv[sys.argv.index("--preview") + 1]
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.95, 0.72, 0.55, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.4
    sun.rotation_euler = (0.75, -0.25, -0.5)
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam

    def snap(name, at, look, lens, size=(900, 900)):
        cam.location = at
        cam.rotation_euler = (Vector(look) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        scene.render.resolution_x, scene.render.resolution_y = size
        scene.render.filepath = os.path.join(folder, name + ".png")
        bpy.ops.render.render(write_still=True)

    spots = {"juno": 0, "mika": 1.7, "roller": 40, "popper": 41.6, "boss": 45, "guard": 60}
    for name, x in spots.items():
        bpy.data.objects[name].location.x = x
    snap("crew", (0.0, -5.6, 1.9), (0.85, 0, 1.0), 62, (1200, 900))
    snap("faces", (0.6, -3.6, 1.5), (0.85, 0, 1.38), 62, (1200, 600))
    snap("above", (0.85, -3.4, 5.2), (0.85, 0, 0.8), 60, (1000, 800))
    snap("back", (2.6, 5.0, 2.4), (0.85, 0, 1.0), 60, (1000, 800))
    snap("robots", (42.8, -10, 5.2), (43.0, 0, 1.4), 50, (1200, 800))
    snap("guard", (62.2, -5.6, 3.0), (60, 0, 1.15), 62, (900, 900))
    snap("guard_back", (58.0, 5.2, 3.6), (60, 0, 1.1), 62, (900, 900))
    for i, name in enumerate(("ski", "swan", "tug", "speedboat")):
        bpy.data.objects[name].location = (200 + i * 4.6, 0, 0)
    snap("boats", (205.5, -19, 9.5), (207, 0, 0.8), 38, (1800, 800))
    snap("boats_back", (209, 19, 9.5), (207, 0, 0.8), 38, (1800, 800))
    names = ["palm", "parasol", "hut", "rockA", "rockB", "rockC", "fern", "bloom", "crate", "barrel", "lounger", "towel", "ball", "cooler", "star", "castle", "boat",
             "buoy", "gull", "post", "lamp", "speaker"]
    for i, name in enumerate(names):
        bpy.data.objects[name].location = (100 + (i % 8) * 4.6, 100 + (i // 8) * 6.5, 0)
    snap("beach", (116, 82, 15), (116, 106, 1.5), 42, (1800, 1100))
    snap("palm", (100, 91, 6), (100.4, 100, 3.0), 45, (900, 900))
    snap("hut", (106.5, 91, 5.5), (109.4, 100, 1.9), 50, (1000, 900))
    names = ["cart", "carton", "van", "tower", "washer", "fan", "shirt", "jeans", "dress", "beanie", "sock", "drums", "bass", "keys"]
    for i, name in enumerate(names):
        bpy.data.objects[name].location = (300 + (i % 7) * 3.6 + (i // 7), 100 + (i // 7) * 7, 1.0 if 6 <= i <= 10 else 0)
    snap("town", (312, 72, 16), (312, 103.5, 2), 46, (1800, 1000))
