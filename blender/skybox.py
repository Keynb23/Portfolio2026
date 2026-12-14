"""Build and render the 360° star skybox for the space site.

Run headless (Cycles on CPU; EEVEE can't render panoramic cameras):

    blender --factory-startup -b --python blender/skybox.py -- --out <png> --res 6144 [--debug]

--debug adds big labeled axis markers and outlines of the keep-clear zones.
Also saves blender/skybox.blend so the scene can be opened and tweaked.

Axes: Blender X = site X, Blender +Y = direction of flight (site -Z), +Z = up.
Everything is flat emission: Standard view transform + strength 1 means each
pixel comes out as the exact palette hex.
"""

import json
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
IS_DEBUG = "--debug" in ARGS
OUT = ARGS[ARGS.index("--out") + 1] if "--out" in ARGS else "//skybox.png"
RES = int(ARGS[ARGS.index("--res") + 1]) if "--res" in ARGS else 6144
HERE = os.path.dirname(os.path.abspath(__file__))

# Content is placed at a fixed seed so re-renders are identical.
rng = random.Random(2026)

PALETTE = {
    "ink": "#0a0a0a",
    "white": "#ffffff",
    "sand": "#f1eee7",
    "sage": "#9cbfa3",
    "gold": "#e8c07d",
    "forest": "#2f5d3a",
    "purple": "#5b3f8a",
}

FORWARD = Vector((0, 1, 0))
SUN = Vector((-110, -45, 55)).normalized()
HERO_CLEAR_DEG = 35  # only dim small dots inside this cone around forward
SUN_CLEAR_DEG = 40  # the site draws a live sun here

# The camera only ever looks forward-ish, except the intro, which starts on
# the sun and pans forward. Outside this region the sky stays plain ink.
SEEN_FORWARD_DEG = 100
SEEN_SUN_DEG = 75

PX_DEG = 360 / 6144  # one pixel of the 6k render, in degrees


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_linear(hex_color, level=1.0):
    """Hex → linear RGBA, optionally mixed toward ink (level 1 = full color)."""
    ink = [int(PALETTE["ink"][i : i + 2], 16) / 255 for i in (1, 3, 5)]
    rgb = [int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    # Mix in sRGB space so a "40%" star reads as 40% on screen.
    mixed = [k + (c - k) * level for c, k in zip(rgb, ink)]
    return (*[srgb_to_linear(c) for c in mixed], 1.0)


def angle_deg(a, b):
    return math.degrees(a.angle(b))


def is_seen(d):
    return angle_deg(d, FORWARD) <= SEEN_FORWARD_DEG or angle_deg(d, SUN) <= SEEN_SUN_DEG


def is_in_clear_zone(d, margin=0.0):
    return angle_deg(d, FORWARD) < HERO_CLEAR_DEG + margin or angle_deg(d, SUN) < SUN_CLEAR_DEG + margin


def random_direction():
    z = rng.uniform(-1, 1)
    a = rng.uniform(0, 2 * math.pi)
    r = math.sqrt(1 - z * z)
    return Vector((r * math.cos(a), r * math.sin(a), z))


def facing_basis(d):
    """Right/up axes of a sprite at direction d, facing the origin, upright."""
    up_hint = Vector((0, 0, 1)) if abs(d.z) < 0.95 else Vector((0, 1, 0))
    right = d.cross(up_hint).normalized()
    up = right.cross(d).normalized()
    return right, up


# ---------------------------------------------------------------- scene setup

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 16  # flat emission: samples only buy antialiasing
scene.cycles.use_adaptive_sampling = False
scene.cycles.use_denoising = False
scene.cycles.filter_width = 1.2  # a touch crisper than the 1.5 default
scene.cycles.max_bounces = 0
scene.cycles.transparent_max_bounces = 8
scene.render.resolution_x = RES
scene.render.resolution_y = RES // 2
scene.render.resolution_percentage = 100
# No dither: it adds ±1 noise when writing 8-bit, so flat ink would not be
# exactly #0a0a0a, black would not be #000000, and the noise costs file size.
scene.render.dither_intensity = 0
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.view_settings.exposure = 0
scene.view_settings.gamma = 1
scene.display_settings.display_device = "sRGB"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.color_depth = "8"
scene.render.filepath = OUT

world = bpy.data.worlds.new("Ink")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = hex_linear(PALETTE["ink"])
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
scene.world = world

cam_data = bpy.data.cameras.new("Pano")
cam_data.type = "PANO"
cam_data.panorama_type = "EQUIRECTANGULAR"
cam = bpy.data.objects.new("Pano", cam_data)
scene.collection.objects.link(cam)
cam.location = (0, 0, 0)
# Faces +X, not +Y: three.js (EquirectangularReflectionMapping) and Blender's
# Environment Texture both read the image center as +X. The debug pass
# confirmed it: rendered facing +Y, the site showed -X straight ahead.
cam.rotation_euler = (math.radians(90), 0, math.radians(-90))
scene.camera = cam

_materials = {}


def emission_material(name, color):
    if name in _materials:
        return _materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    em = nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = color
    em.inputs["Strength"].default_value = 1.0
    out = nodes.new("ShaderNodeOutputMaterial")
    mat.node_tree.links.new(em.outputs[0], out.inputs[0])
    _materials[name] = mat
    return mat


class MeshBuilder:
    """Collects many small flat shapes into one mesh (one object, not hundreds)."""

    def __init__(self, name, collection):
        self.name = name
        self.collection = collection
        self.verts, self.faces, self.face_mats = [], [], []
        self.mats = []

    def mat_index(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def add_outline(self, center, points, mat):
        """Triangle fan from center over a closed outline (star-shaped shapes)."""
        i0 = len(self.verts)
        self.verts.append(center)
        self.verts.extend(points)
        n = len(points)
        idx = self.mat_index(mat)
        for k in range(n):
            self.faces.append((i0, i0 + 1 + k, i0 + 1 + (k + 1) % n))
            self.face_mats.append(idx)

    def add_strip(self, inner, outer, mat):
        """Closed band between two outlines with equal point counts."""
        i0 = len(self.verts)
        self.verts.extend(inner)
        self.verts.extend(outer)
        n = len(inner)
        idx = self.mat_index(mat)
        for k in range(n):
            a, b = i0 + k, i0 + (k + 1) % n
            self.faces.append((a, b, b + n, a + n))
            self.face_mats.append(idx)

    def build(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.verts, [], self.faces)
        for mat in self.mats:
            mesh.materials.append(mat)
        for poly, idx in zip(mesh.polygons, self.face_mats):
            poly.material_index = idx
        obj = bpy.data.objects.new(self.name, mesh)
        self.collection.objects.link(obj)
        return obj


def sprite_points(d, radius_deg, dist, shape, segments, rotation=0.0):
    """Outline of a flat shape at direction d, `radius_deg` across (half-size)."""
    right, up = facing_basis(d)
    r = dist * math.tan(math.radians(radius_deg))
    center = d * dist
    pts = []
    for k in range(segments):
        t = 2 * math.pi * k / segments
        x, y = shape(t)
        xr = x * math.cos(rotation) - y * math.sin(rotation)
        yr = x * math.sin(rotation) + y * math.cos(rotation)
        pts.append(center + right * (xr * r) + up * (yr * r))
    return center, pts


def circle(t):
    return math.cos(t), math.sin(t)


def sparkle(t, power=2.6):
    # Astroid-like: concave sides, 4 sharp tips. power 3 is a true astroid;
    # a bit lower reads chunkier at small sizes.
    c, s = math.cos(t), math.sin(t)
    return math.copysign(abs(c) ** power, c), math.copysign(abs(s) ** power, s)


sky = bpy.data.collections.new("Sky")
scene.collection.children.link(sky)

# ---------------------------------------------------------------- stars

STAR_DIST = 100
STAR_COUNT = 420  # across the seen region; a few hundred visible at most in a view
STAR_COLORS = ["white"] * 40 + ["sand"] * 35 + ["sage"] * 18 + ["gold"] * 7
STAR_SIZES_PX = [0.9] * 50 + [1.3] * 30 + [1.9] * 15 + [2.6] * 5  # core radius
STAR_LEVELS = [1.0] * 35 + [0.7] * 35 + [0.45] * 30  # posterized brightness steps

stars = MeshBuilder("Stars", sky)
star_records = []  # exported for the outro, which grows a streak from each star
placed = 0
while placed < STAR_COUNT:
    d = random_direction()
    if not is_seen(d):
        continue
    color = rng.choice(STAR_COLORS)
    size_px = rng.choice(STAR_SIZES_PX)
    level = rng.choice(STAR_LEVELS)
    if is_in_clear_zone(d):
        size_px, level = 0.9, 0.45  # clean zones: only dim small dots
    core = emission_material(f"star_{color}_{level}", hex_linear(PALETTE[color], level))
    center, pts = sprite_points(d, size_px * PX_DEG, STAR_DIST, circle, 12)
    stars.add_outline(center, pts, core)
    # Tiny posterized falloff: one dimmer ring, hard-edged, on bigger stars.
    if size_px >= 1.3:
        halo = emission_material(f"halo_{color}_{level}", hex_linear(PALETTE[color], level * 0.3))
        _, outer = sprite_points(d, size_px * 2.0 * PX_DEG, STAR_DIST, circle, 12)
        stars.add_strip(pts, outer, halo)
    star_records.append({"dir": list(d), "size_px": size_px, "color": PALETTE[color], "level": level})
    placed += 1
stars.build()
with open(os.path.join(HERE, "skybox_stars.json"), "w") as f:
    json.dump(star_records, f)

# ---------------------------------------------------------------- sparkles

SPARKLE_COUNT = 15
SPARKLE_DIST = 90  # in front of stars
sparkles = MeshBuilder("Sparkles", sky)
sparkle_dirs = []
attempts = 0
while len(sparkle_dirs) < SPARKLE_COUNT:
    attempts += 1
    assert attempts < 100000, "couldn't place sparkles"
    d = random_direction()
    if not is_seen(d) or is_in_clear_zone(d, margin=4) or abs(d.z) > 0.85:
        continue
    if any(angle_deg(d, o) < 14 for o in sparkle_dirs):
        continue
    sparkle_dirs.append(d)
    color = rng.choice(["sand", "sand", "sage", "gold"])
    size_deg = rng.uniform(10, 20) * PX_DEG * 1.0  # tip radius 10–20 px at 6k
    rot = math.radians(rng.uniform(-12, 12))
    outer_mat = emission_material(f"sparkle_{color}", hex_linear(PALETTE[color]))
    inner_mat = emission_material("sparkle_core", hex_linear(PALETTE["white"]))
    c, pts = sprite_points(d, size_deg, SPARKLE_DIST, sparkle, 64, rot)
    sparkles.add_outline(c, pts, outer_mat)
    # Second band: smaller white core, a hair closer so it sits on top.
    c2, pts2 = sprite_points(d, size_deg * 0.42, SPARKLE_DIST - 0.05, sparkle, 64, rot)
    sparkles.add_outline(c2, pts2, inner_mat)
sparkles.build()

# ---------------------------------------------------------------- nebula wisps

NEBULA_DIST = 200  # behind everything


def nebula_material(name, outer_hex, inner_hex, seed):
    """Faint posterized wisp: noise × elliptical mask → 3 hard bands."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    n = nt.nodes
    tex = n.new("ShaderNodeTexCoord")
    # Elliptical mask from UV: 1 at center, 0 at the edge.
    sep = n.new("ShaderNodeSeparateXYZ")
    nt.links.new(tex.outputs["UV"], sep.inputs[0])
    sub_u = n.new("ShaderNodeMath"); sub_u.operation = "SUBTRACT"; sub_u.inputs[1].default_value = 0.5
    sub_v = n.new("ShaderNodeMath"); sub_v.operation = "SUBTRACT"; sub_v.inputs[1].default_value = 0.5
    nt.links.new(sep.outputs["X"], sub_u.inputs[0])
    nt.links.new(sep.outputs["Y"], sub_v.inputs[0])
    comb = n.new("ShaderNodeCombineXYZ")
    nt.links.new(sub_u.outputs[0], comb.inputs["X"])
    nt.links.new(sub_v.outputs[0], comb.inputs["Y"])
    length = n.new("ShaderNodeVectorMath"); length.operation = "LENGTH"
    nt.links.new(comb.outputs[0], length.inputs[0])
    mask = n.new("ShaderNodeMath"); mask.operation = "MULTIPLY_ADD"
    mask.inputs[1].default_value = -2.0
    mask.inputs[2].default_value = 1.0  # 1 - 2·r
    nt.links.new(length.outputs["Value"], mask.inputs[0])
    # Noise breaks the ellipse into wisps.
    noise = n.new("ShaderNodeTexNoise")
    noise.noise_dimensions = "4D"  # set first: the W input only exists in 4D
    noise.inputs["Scale"].default_value = 2.2
    noise.inputs["Detail"].default_value = 2.0
    noise.inputs["Roughness"].default_value = 0.5
    noise.inputs["Distortion"].default_value = 0.8
    noise.inputs["W"].default_value = seed
    nt.links.new(tex.outputs["UV"], noise.inputs["Vector"])
    shift = n.new("ShaderNodeMath"); shift.operation = "MULTIPLY_ADD"
    shift.inputs[1].default_value = 1.1
    shift.inputs[2].default_value = -0.55  # (noise - 0.5) · 1.1
    nt.links.new(noise.outputs["Fac"], shift.inputs[0])
    add = n.new("ShaderNodeMath"); add.operation = "ADD"
    nt.links.new(mask.outputs[0], add.inputs[0])
    nt.links.new(shift.outputs[0], add.inputs[1])
    # Hard bands: transparent → outer color → inner color. Alpha = visibility.
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    els = ramp.color_ramp.elements
    els[0].position = 0.0
    els[0].color = (0, 0, 0, 0)
    els[1].position = 0.32
    els[1].color = (*hex_linear(outer_hex)[:3], 0.07)
    third = els.new(0.55)
    third.color = (*hex_linear(inner_hex)[:3], 0.06)
    nt.links.new(add.outputs[0], ramp.inputs["Fac"])
    em = n.new("ShaderNodeEmission")
    nt.links.new(ramp.outputs["Color"], em.inputs["Color"])
    clear = n.new("ShaderNodeBsdfTransparent")
    mix = n.new("ShaderNodeMixShader")
    nt.links.new(ramp.outputs["Alpha"], mix.inputs["Fac"])
    nt.links.new(clear.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    out = n.new("ShaderNodeOutputMaterial")
    nt.links.new(mix.outputs[0], out.inputs[0])
    return mat


# (direction, width°, height°, in-plane tilt°, outer, inner) — sides only.
WISPS = [
    ((1.0, 0.15, 0.25), 34, 15, 18, "purple", "sage"),
    ((-0.8, 0.35, -0.6), 30, 13, -24, "forest", "sage"),
    ((0.9, 0.5, -0.45), 26, 11, -10, "forest", "sage"),
]
for i, (dv, w_deg, h_deg, tilt, outer, inner) in enumerate(WISPS):
    d = Vector(dv).normalized()
    half = max(w_deg, h_deg) / 2
    assert angle_deg(d, FORWARD) - half > HERO_CLEAR_DEG, f"wisp {i} too close to forward"
    assert angle_deg(d, SUN) - half > SUN_CLEAR_DEG, f"wisp {i} too close to the sun"
    right, up = facing_basis(d)
    t = math.radians(tilt)
    ax = right * math.cos(t) + up * math.sin(t)
    ay = -right * math.sin(t) + up * math.cos(t)
    hw = NEBULA_DIST * math.tan(math.radians(w_deg / 2))
    hh = NEBULA_DIST * math.tan(math.radians(h_deg / 2))
    c = d * NEBULA_DIST
    verts = [c - ax * hw - ay * hh, c + ax * hw - ay * hh, c + ax * hw + ay * hh, c - ax * hw + ay * hh]
    mesh = bpy.data.meshes.new(f"Wisp{i}")
    mesh.from_pydata(verts, [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new(name="UVMap")
    for loop, co in zip(uv.data, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        loop.uv = co
    mesh.materials.append(nebula_material(f"nebula_{i}", PALETTE[outer], PALETTE[inner], seed=i * 3.7))
    obj = bpy.data.objects.new(f"Wisp{i}", mesh)
    sky.objects.link(obj)

# ---------------------------------------------------------------- debug markers

debug = bpy.data.collections.new("DebugMarkers")
scene.collection.children.link(debug)

MARKERS = [
    ((1, 0, 0), "+X", "#ff3030"),
    ((-1, 0, 0), "-X", "#8b1a1a"),
    ((0, 1, 0), "+Y FWD", "#30d050"),
    ((0, -1, 0), "-Y BACK", "#1f6b2e"),
    ((0, 0, 1), "+Z UP", "#3070ff"),
    ((0, 0, -1), "-Z DOWN", "#1a2f8b"),
]
MARKER_DIST = 60
for dv, label, hex_color in MARKERS:
    d = Vector(dv)
    mat = emission_material(f"marker_{label}", hex_linear(hex_color))
    right, up = facing_basis(d)
    if abs(d.z) > 0.95:  # poles: keep text upright relative to forward
        right, up = Vector((1, 0, 0)), (Vector((0, 1, 0)) if d.z < 0 else Vector((0, -1, 0)))
    curve = bpy.data.curves.new(f"label_{label}", "FONT")
    curve.body = label
    curve.size = 9
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.materials.append(mat)
    text = bpy.data.objects.new(f"label_{label}", curve)
    normal = right.cross(up)  # points back at the camera
    rot = Matrix((right, up, normal)).transposed().to_4x4()
    text.matrix_world = Matrix.Translation(d * MARKER_DIST) @ rot
    debug.objects.link(text)
    # A ring around each label so the exact axis point is visible.
    ring = MeshBuilder(f"ring_{label}", debug)
    _, inner = sprite_points(d, 9.0, MARKER_DIST + 1, circle, 64)
    _, outer = sprite_points(d, 10.0, MARKER_DIST + 1, circle, 64)
    ring.add_strip(inner, outer, mat)
    _, dot = sprite_points(d, 0.6, MARKER_DIST + 1, circle, 16)
    ring.add_outline(d * (MARKER_DIST + 1), dot, mat)
    ring.build()

# Outlines of the keep-clear zones, to check them against the live site.
zone_mat = emission_material("zone_outline", hex_linear("#ffe14a"))
for axis, deg, name in ((FORWARD, HERO_CLEAR_DEG, "hero_zone"), (SUN, SUN_CLEAR_DEG, "sun_zone")):
    zone = MeshBuilder(name, debug)
    _, inner = sprite_points(axis, deg - 0.4, MARKER_DIST + 2, circle, 128)
    _, outer = sprite_points(axis, deg + 0.4, MARKER_DIST + 2, circle, 128)
    zone.add_strip(inner, outer, zone_mat)
    zone.build()
sun_label = bpy.data.curves.new("label_SUN", "FONT")
sun_label.body = "SUN"
sun_label.size = 6
sun_label.align_x = "CENTER"
sun_label.align_y = "CENTER"
sun_label.materials.append(zone_mat)
sun_obj = bpy.data.objects.new("label_SUN", sun_label)
r, u = facing_basis(SUN)
sun_obj.matrix_world = Matrix.Translation(SUN * MARKER_DIST) @ Matrix((r, u, r.cross(u))).transposed().to_4x4()
debug.objects.link(sun_obj)

debug.hide_render = not IS_DEBUG

# ---------------------------------------------------------------- save + render

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "skybox.blend"))
bpy.ops.render.render(write_still=True)
print("RENDERED", OUT, scene.render.resolution_x, scene.render.resolution_y)
