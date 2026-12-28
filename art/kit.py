"""Small modelling kit for low-poly anime characters.

Blender space: z is up and characters face -y, which becomes +z in the game.
Every part is one mesh with vertex colours and a built-in ink outline
(a slightly larger, inside-out copy of the shape).
"""
import math
import bpy
import bmesh
from mathutils import Vector

INK = "231540"


def linear(hex_color):
    def channel(i):
        c = int(hex_color[i:i + 2], 16) / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (channel(0), channel(2), channel(4), 1.0)


class Part:
    """One movable piece. Points are given in character space; `pivot` is where it turns."""

    def __init__(self, name, parent=None, pivot=(0, 0, 0), outline=0.02):
        self.name, self.parent, self.outline = name, parent, outline
        self.pivot = Vector(pivot)
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new("Col")
        self.flat = self.bm.faces.layers.int.new("no_outline")
        self.glow = self.bm.faces.layers.int.new("glow")

    def _paint(self, faces, color, smooth=False, decal=False, glow=False):
        rgba = linear(color)
        for f in faces:
            f.smooth = smooth
            f[self.flat] = int(decal)
            f[self.glow] = int(glow)
            for loop in f.loops:
                loop[self.col] = rgba

    def tube(self, points, sizes, color, seg=8, normal=(0, -1, 0), smooth=False, caps=True, spin=0.0):
        """A shape swept along points. sizes are (width, thickness); `normal` is the thickness direction."""
        pts = [Vector(p) for p in points]
        n0 = Vector(normal).normalized()
        rings = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            side = d.cross(n0)
            side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
            up = side.cross(d).normalized()
            w, t = sizes[i] if isinstance(sizes[i], (tuple, list)) else (sizes[i], sizes[i])
            if max(w, t) < 1e-4:
                rings.append([self.bm.verts.new(p)])
                continue
            ring = []
            for k in range(seg):
                a = 2 * math.pi * (k + spin) / seg
                ring.append(self.bm.verts.new(p + side * math.cos(a) * w + up * math.sin(a) * t))
            rings.append(ring)
        faces = []
        for a, b in zip(rings, rings[1:]):
            if len(a) == 1 and len(b) == 1:
                continue
            for k in range(seg):
                j = (k + 1) % seg
                if len(a) == 1:
                    faces.append(self.bm.faces.new((a[0], b[j], b[k])))
                elif len(b) == 1:
                    faces.append(self.bm.faces.new((a[k], a[j], b[0])))
                else:
                    faces.append(self.bm.faces.new((a[k], a[j], b[j], b[k])))
        if caps:
            for ring in (rings[0], rings[-1]):
                if len(ring) > 2:
                    faces.append(self.bm.faces.new(ring))
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        self._paint(faces, color, smooth)
        return faces

    def lock(self, points, width, color, normal=(0, -1, 0), thick=0.45, root=0.6):
        """A pointed strand of anime hair."""
        n = len(points)
        sizes = []
        for i in range(n):
            t = i / (n - 1)
            w = width * (root + (1 - root) * min(1, t * 3)) * (1 - max(0, t - 0.35) / 0.65) if t > 0 else width * root
            sizes.append((w, w * thick))
        sizes[-1] = 0
        return self.tube(points, sizes, color, seg=4, normal=normal)

    def ball(self, center, radii, color, detail=1, smooth=False):
        out = bmesh.ops.create_icosphere(self.bm, subdivisions=detail, radius=1)
        r = radii if isinstance(radii, (tuple, list)) else (radii,) * 3
        for v in out["verts"]:
            v.co = Vector((v.co.x * r[0], v.co.y * r[1], v.co.z * r[2])) + Vector(center)
        faces = list({f for v in out["verts"] for f in v.link_faces})
        self._paint(faces, color, smooth)
        return faces

    def box(self, center, size, color, bevel=0.0, taper=1.0):
        out = bmesh.ops.create_cube(self.bm, size=1)
        verts = out["verts"]
        for v in verts:
            k = taper if v.co.z > 0 else 1
            v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1] * k, v.co.z * size[2])) + Vector(center)
        faces = list({f for v in verts for f in v.link_faces})
        if bevel:
            edges = list({e for v in verts for e in v.link_edges})
            result = bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=1, affect="EDGES")
            live = {f for f in faces if f.is_valid} | set(result["faces"])
            faces = list(live | {f for x in list(live) for v in x.verts for f in v.link_faces})
        self._paint(faces, color)
        return faces

    def band(self, loop, height, depth, color):
        """A closed strip, such as a headband, around a loop of points."""
        rings = []
        count = len(loop)
        middle = sum((Vector(p) for p in loop), Vector()) / count
        for p in loop:
            p = Vector(p)
            out = Vector((p.x - middle.x, p.y - middle.y, 0)).normalized() * depth
            up = Vector((0, 0, height / 2))
            rings.append([self.bm.verts.new(q) for q in (p - up, p - up + out, p + up + out, p + up)])
        faces = []
        for i in range(count):
            a, b = rings[i], rings[(i + 1) % count]
            for k in range(4):
                j = (k + 1) % 4
                faces.append(self.bm.faces.new((a[k], a[j], b[j], b[k])))
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        self._paint(faces, color)

    def decal(self, points, color, glow=False):
        """A flat painted shape with no outline, drawn as a fan around its middle."""
        pts = [Vector(p) for p in points]
        middle, rim = pts[0], pts[1:]
        turn = sum(a.x * b.z - b.x * a.z for a, b in zip(rim, rim[1:] + rim[:1]))
        if turn < 0:  # always face forwards, whichever way the points were listed
            rim.reverse()
        c = self.bm.verts.new(middle)
        vs = [self.bm.verts.new(p) for p in rim]
        faces = [self.bm.faces.new((c, vs[i], vs[(i + 1) % len(vs)])) for i in range(len(vs))]
        self._paint(faces, color, False, True, glow)
        return faces

    def sheet(self, rows, colors, ink=0.0, drop=0.02):
        """A thin leaf-like surface seen from both sides. rows are (left, middle, right) points along its length."""
        def build(rows, paint, z, glow):
            grid = [[self.bm.verts.new(Vector(p) + Vector((0, 0, z))) for p in row] for row in rows]
            for flip in (False, True):
                if flip:
                    grid = [[self.bm.verts.new(v.co) for v in row] for row in grid]
                for a, b in zip(grid, grid[1:]):
                    for k in (0, 1):
                        quad = [a[k], a[k + 1], b[k + 1], b[k]]
                        if len({tuple(v.co) for v in quad}) < 3:
                            continue
                        f = self.bm.faces.new(quad[::-1] if flip else quad)
                        self._paint([f], paint[k], False, True)
                        f[self.glow] = glow
        build(rows, colors, 0, 0)
        if ink:
            fat = []
            for i, (l, m, r) in enumerate(rows):
                l, m, r = Vector(l), Vector(m), Vector(r)
                out = (r - l).normalized() if (r - l).length > 1e-5 else Vector()
                along = Vector()
                if i in (0, len(rows) - 1):
                    other = Vector(rows[1 if i == 0 else i - 1][1])
                    along = (m - other).normalized() * ink
                fat.append((l - out * ink + along, m + along, r + out * ink + along))
            build(fat, (INK, INK), -drop, 2)

    def ribbon(self, lower, upper, color):
        """A curved painted stroke between two lines of points, such as an eyelash or a mouth."""
        faces = []
        a = [self.bm.verts.new(p) for p in lower]
        b = [self.bm.verts.new(p) for p in upper]
        for i in range(len(a) - 1):
            quad = [a[i], a[i + 1], b[i + 1], b[i]]
            if lower[-1][0] < lower[0][0]:
                quad.reverse()
            faces.append(self.bm.faces.new(quad))
        self._paint(faces, color, False, True)

    def finish(self):
        bm = self.bm
        bm.normal_update()
        source = [f for f in bm.faces if not f[self.flat]]
        verts = {v for f in source for v in f.verts}
        moved = {v: bm.verts.new(v.co + v.normal * self.outline) for v in verts}
        hull = [bm.faces.new([moved[v] for v in reversed(f.verts)]) for f in source]
        self._paint(hull, INK, True, True)
        for f in hull:
            f[self.glow] = 2
        for v in bm.verts:
            v.co -= self.pivot
        for f in bm.faces:
            f.material_index = f[self.glow]
        mesh = bpy.data.meshes.new(self.name)
        bm.to_mesh(mesh)
        bm.free()
        mesh.color_attributes.active_color = mesh.color_attributes["Col"]
        mesh.color_attributes.render_color_index = mesh.color_attributes.find("Col")
        for m in ("paint", "glow", "ink"):
            mesh.materials.append(material(m))
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        origin = Vector(self.pivot)
        if self.parent:
            obj.parent = self.parent
            origin -= Vector(self.parent.get("pivot", (0, 0, 0)))
        obj.location = origin
        obj["pivot"] = tuple(self.pivot)
        return obj


def material(name):
    """Cel shading for previews. The game replaces this with its own toon material."""
    found = bpy.data.materials.get(name)
    if found:
        return found
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    color = nodes.new("ShaderNodeVertexColor")
    color.layer_name = "Col"
    emit = nodes.new("ShaderNodeEmission")
    out = nodes.new("ShaderNodeOutputMaterial")
    links.new(emit.outputs[0], out.inputs[0])
    if name in ("glow", "ink"):
        links.new(color.outputs[0], emit.inputs[0])
        return m
    diffuse = nodes.new("ShaderNodeBsdfDiffuse")
    to_rgb = nodes.new("ShaderNodeShaderToRGB")
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    ramp.color_ramp.elements[0].color = (0.42, 0.34, 0.56, 1)
    ramp.color_ramp.elements[1].position = 0.45
    ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
    mix = nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs[0].default_value = 1
    links.new(diffuse.outputs[0], to_rgb.inputs[0])
    links.new(to_rgb.outputs[0], ramp.inputs[0])
    links.new(color.outputs[0], mix.inputs[6])
    links.new(ramp.outputs[0], mix.inputs[7])
    links.new(mix.outputs[2], emit.inputs[0])
    return m


def root(name):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj["pivot"] = (0, 0, 0)
    return obj


# --- Anime head -------------------------------------------------------------

# height above the chin, half width, half depth, centre y
HEAD = [(0.0, 0.05, 0.05, -0.13), (0.06, 0.15, 0.15, -0.075), (0.14, 0.235, 0.225, -0.03),
        (0.25, 0.29, 0.28, 0.0), (0.38, 0.305, 0.30, 0.012), (0.50, 0.265, 0.275, 0.02),
        (0.59, 0.17, 0.185, 0.025), (0.635, 0.0, 0.0, 0.025)]


def profile(h):
    for a, b in zip(HEAD, HEAD[1:]):
        if h <= b[0]:
            t = max(0, (h - a[0]) / (b[0] - a[0]))
            return [a[i] + (b[i] - a[i]) * t for i in (1, 2, 3)]
    return [0.01, 0.01, 0.025]


def on_face(x, h, chin, lift=0.0):
    rx, ry, cy = profile(h)
    k = math.sqrt(max(0.0, 1 - min(1, abs(x) / max(rx, 0.01)) ** 2))
    return (x, cy - ry * k - lift, chin + h)


def head_loop(h, chin, scale=1.0, seg=16, tilt=0.0):
    rx, ry, cy = profile(h)
    out = []
    for k in range(seg):
        a = 2 * math.pi * k / seg
        out.append((math.cos(a) * rx * scale, cy + math.sin(a) * ry * scale, chin + h + math.sin(a) * tilt))
    return out


def skull(part, chin, color):
    part.tube([(0, cy, chin + h) for h, _, _, cy in HEAD], [(rx, ry) if rx else 0 for _, rx, ry, _ in HEAD],
              color, seg=14, smooth=True)


def hair_cap(part, chin, color, front=0.44, back=0.08, scale=1.1):
    """A shell over the head, cut away around the face."""
    levels = [h for h in (back, 0.18, 0.28, front, 0.52, 0.6)]
    lift = lambda h: 0.075 * (h / 0.6) ** 2
    rings = [[(x, y, z + lift(h)) for x, y, z in head_loop(h, chin, scale, 14)] for h in levels]
    rings.append([(0, 0.025, chin + 0.735)])
    faces = []
    grid = [[part.bm.verts.new(p) for p in ring] for ring in rings]
    for level, (a, b) in enumerate(zip(grid, grid[1:])):
        for k in range(14):
            j = (k + 1) % 14
            y = math.sin(2 * math.pi * (k + 0.5) / 14)
            if y < 0.05 and levels[level] < front - 0.01:
                continue
            faces.append(part.bm.faces.new((a[k], a[j], b[j], b[k]) if len(b) > 1 else (a[k], a[j], b[0])))
    bmesh.ops.recalc_face_normals(part.bm, faces=faces)
    part._paint(faces, color)


def oval(cx, h, w, tall, count=12, top=1.0):
    out = [(cx, h)]
    for k in range(count):
        a = 2 * math.pi * k / count
        s = math.sin(a)
        out.append((cx + math.cos(a) * w, h + s * tall * (top if s > 0 else 1)))
    return out


def anime_face(part, chin, iris, iris_dark, brow, blush, fierce=0.0):
    def draw(shape, color, layer):
        part.decal([on_face(x, h, chin, 0.006 + layer * 0.004) for x, h in shape], color)
    def stroke(lower, upper, color, layer, cx=0.0, h=0.0, s=1):
        put = lambda line: [on_face(cx + s * x, h + z, chin, 0.008 + layer * 0.004) for x, z in line]
        part.ribbon(put(lower), put(upper), color)
    for s in (-1, 1):
        cx, h = s * 0.125, 0.235
        draw(oval(cx, h, 0.066, 0.088), "ffffff", 0)
        draw(oval(cx - s * 0.006, h - 0.004, 0.049, 0.080), iris_dark, 1)
        draw(oval(cx - s * 0.006, h - 0.028, 0.040, 0.050), iris, 2)
        draw(oval(cx - s * 0.006, h + 0.006, 0.020, 0.036), INK, 3)
        draw(oval(cx - s * 0.006 + 0.020, h + 0.036, 0.016, 0.020, 8), "ffffff", 4)
        draw(oval(cx - s * 0.006 - 0.018, h - 0.038, 0.009, 0.011, 6), "ffffff", 4)
        # Thick upper lash with a flick at the outer corner.
        stroke([(-0.074, 0.040), (-0.046, 0.070), (0, 0.084), (0.046, 0.068), (0.072, 0.034), (0.098, 0.058)],
               [(-0.076, 0.052), (-0.048, 0.094), (0, 0.112), (0.052, 0.098), (0.080, 0.074), (0.104, 0.082)], INK, 5, cx, h, s)
        stroke([(0.0, -0.096), (0.036, -0.086), (0.064, -0.052)], [(0.0, -0.087), (0.034, -0.077), (0.060, -0.046)], INK, 5, cx, h, s)
        lift = 0.03 * fierce
        stroke([(-0.064, 0.128 - lift), (0, 0.144), (0.070, 0.138 + lift)], [(-0.060, 0.150 - lift), (0, 0.166), (0.072, 0.146 + lift)], brow, 1, cx, h, s)
        draw(oval(s * 0.185, 0.130, 0.034, 0.014, 8), blush, 0)
    draw([(0, 0.138), (-0.008, 0.134), (0.0, 0.146), (0.010, 0.134)], "b9715c", 1)


def anime_mouth(part, chin, shape):
    """A mouth on its own piece, so the game can swap a smile for a frown."""
    def stroke(lower, upper, color, layer):
        put = lambda line: [on_face(x, z, chin, 0.008 + layer * 0.004) for x, z in line]
        part.ribbon(put(lower), put(upper), color)
    if shape == "grin":
        stroke([(-0.050, 0.082), (-0.022, 0.050), (0.016, 0.042), (0.050, 0.056), (0.070, 0.092)],
               [(-0.050, 0.086), (-0.022, 0.082), (0.016, 0.083), (0.050, 0.088), (0.070, 0.096)], "8a2140", 1)
        stroke([(-0.044, 0.080), (0.016, 0.070), (0.062, 0.088)], [(-0.044, 0.084), (0.016, 0.082), (0.062, 0.093)], "ffffff", 2)
    elif shape == "smile":
        stroke([(-0.040, 0.078), (-0.018, 0.064), (0.018, 0.064), (0.040, 0.078)], [(-0.042, 0.087), (-0.018, 0.074), (0.018, 0.074), (0.042, 0.087)], "8a2140", 1)
    else:
        stroke([(-0.046, 0.052), (-0.020, 0.071), (0.020, 0.071), (0.046, 0.052)], [(-0.050, 0.063), (-0.020, 0.084), (0.020, 0.084), (0.050, 0.063)], "8a2140", 1)
