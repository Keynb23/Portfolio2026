"""Build and render the black-hole outro (EEVEE) for one aspect ratio.

    blender --factory-startup -b --python blender/outro.py -- --w 1920 --h 1080 --out <dir>/f_ [--frames 1-150 | 1,40,80]

Writes PNG frames; encode them with blender/encode_outro.sh. Also saves
blender/outro.blend (for the last size rendered) so the shot can be opened.

Frame 1 must match the live site exactly, so the world is the shipped
skybox_6k.webp and the camera is the site's outro pose: origin, facing +Y,
+Z up, vertical FOV 60°. Everything else starts invisible:
  - star tails: one tapered streak per skybox star (from skybox_stars.json),
    zero length at first, grown outward from the center by a shape key
  - speed lines: comet spikes in a tube around the camera, rushing past
  - screen rings: camera-locked planes drawing the hard-banded vignette and
    the event horizon (black disc + hot ring), which close to pure black
Timing (24 fps, 150 frames = 6.25 s, same as the intro):
  1–8 hold · 8–60 gentle stretch · 30–118 speed lines, FOV 60→100 ·
  60–124 vignette + horizon close · 125–150 pure black
"""

import json
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def arg(name, default):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default


W = int(arg("--w", 1920))
H = int(arg("--h", 1080))
OUT = arg("--out", "//frames/f_")
FRAMES_ARG = arg("--frames", "1-150")  # "a-b" or "1,40,80"
if "-" in FRAMES_ARG:
    _a, _b = (int(x) for x in FRAMES_ARG.split("-"))
    FRAMES = list(range(_a, _b + 1))
else:
    FRAMES = [int(x) for x in FRAMES_ARG.split(",")]
HERE = os.path.dirname(os.path.abspath(__file__))
SKYBOX = os.path.join(HERE, "..", "FRONTEND", "public", "space", "skybox_6k.webp")
ASPECT = W / H
FPS = 24
LAST = 150
BLACK_FROM = 125

rng = random.Random(7)
FORWARD = Vector((0, 1, 0))


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_linear(hex_color, level=1.0):
    ink = [0x0A / 255] * 3
    rgb = [int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    mixed = [k + (c - k) * level for c, k in zip(rgb, ink)]
    return (*[srgb_to_linear(c) for c in mixed], 1.0)


def clamp01(x):
    return max(0.0, min(1.0, x))


def smoothstep(a, b, x):
    t = clamp01((x - a) / (b - a))
    return t * t * (3 - 2 * t)


def ease_in(a, b, x, power):
    return clamp01((x - a) / (b - a)) ** power


# ---------------------------------------------------------------- curves
# Every animated value is a plain function of the frame, keyed on every
# frame, so the timing lives here in one readable place.


def fov_deg(f):
    return 60 + 40 * smoothstep(8, 112, f)


def stretch(f):  # shape-key value of the star tails
    return 1.8 * ease_in(8, 118, f, 2.0)


def speed_offset(f):  # how far the speed-line tube has moved toward the camera
    return -820 * ease_in(10, 122, f, 2.2)


def swirl(f):  # radians, around the flight axis
    return 0.9 * ease_in(10, 122, f, 1.5)


CORNER = math.hypot(ASPECT, 1)  # screen radius of the corners (1 = top edge)
BAND = 0.12  # width of each vignette band


def vignette_radius(f):
    start = CORNER + 2 * BAND + 0.05  # all bands off-screen
    return start - (start + 0.1) * ease_in(60, 124, f, 1.6)


def horizon_radius(f):
    if f < 70:
        return -1.0  # not there yet
    grow = 0.32 * smoothstep(70, 108, f)
    swallow = (CORNER + 0.3) * ease_in(108, 124, f, 2.0)
    return grow + swallow


# ---------------------------------------------------------------- scene

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.eevee.taa_render_samples = 16
scene.render.filter_size = 1.0
scene.render.resolution_x = W
scene.render.resolution_y = H
scene.render.resolution_percentage = 100
# No dither: it adds ±1 noise when writing 8-bit, so flat ink would not be
# exactly #0a0a0a, black would not be #000000, and the noise costs file size.
scene.render.dither_intensity = 0
scene.render.fps = FPS
scene.frame_start = 1
scene.frame_end = LAST
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.view_settings.exposure = 0
scene.view_settings.gamma = 1
scene.display_settings.display_device = "sRGB"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.color_depth = "8"

# World: the shipped skybox, unmodified. Blender's Environment Texture and
# three.js read an equirect the same way (image center = +X), so no mapping.
world = bpy.data.worlds.new("Skybox")
world.use_nodes = True
wn = world.node_tree.nodes
env = wn.new("ShaderNodeTexEnvironment")
env.image = bpy.data.images.load(os.path.abspath(SKYBOX))
env.interpolation = "Linear"
env.projection = "EQUIRECTANGULAR"
bg = wn["Background"]
bg.inputs["Strength"].default_value = 1.0
world.node_tree.links.new(env.outputs["Color"], bg.inputs["Color"])
scene.world = world

cam_data = bpy.data.cameras.new("Cam")
cam_data.type = "PERSP"
cam_data.sensor_fit = "VERTICAL"
cam_data.sensor_height = 24
cam_data.clip_start = 0.01
# Speed lines farther than this would bunch into a noisy knot at the center;
# clipping makes them appear only once they're readable. (The world is
# unaffected, and the star tails sit at 100.)
cam_data.clip_end = 160
cam = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam)
cam.rotation_euler = (math.radians(90), 0, 0)  # facing +Y, +Z up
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
    out = nodes.new("ShaderNodeOutputMaterial")
    mat.node_tree.links.new(em.outputs[0], out.inputs[0])
    _materials[name] = mat
    return mat


def mesh_object(name, verts, faces, face_mats, mats):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for m in mats:
        mesh.materials.append(m)
    for poly, idx in zip(mesh.polygons, face_mats):
        poly.material_index = idx
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    return obj


def rotate_about(v, axis, angle):
    return Matrix.Rotation(angle, 3, axis) @ v


# ---------------------------------------------------------------- star tails

STAR_DIST = 100
PX_DEG = 360 / 6144
TAIL_GAIN = 0.5  # tail angle at stretch 1, as a fraction of the star's angle from center

with open(os.path.join(HERE, "skybox_stars.json")) as f:
    stars = json.load(f)

verts, faces, face_mats, mats = [], [], [], []
basis_tips, stretched_tips = [], []
for s in stars:
    d = Vector(s["dir"])
    theta = d.angle(FORWARD)
    if theta > math.radians(150) or theta < math.radians(0.5):
        continue  # never on screen / exactly at the vanishing point
    axis = FORWARD.cross(d).normalized()  # rotating about this moves away from center
    half_w = STAR_DIST * math.tan(math.radians(s["size_px"] * PX_DEG)) * 0.9
    head = d * STAR_DIST
    left, right = head + axis * half_w, head - axis * half_w
    tail_angle = min(theta * TAIL_GAIN, math.radians(175) - theta)
    tip = rotate_about(d, axis, tail_angle) * STAR_DIST
    i = len(verts)
    verts += [left, right, head]  # basis tip = head: a zero-area triangle
    stretched_tips.append((i + 2, tip))
    faces.append((i, i + 1, i + 2))
    mat = emission_material(f"tail_{s['color']}_{s['level']}", hex_linear(s["color"], s["level"]))
    if mat not in mats:
        mats.append(mat)
    face_mats.append(mats.index(mat))

tails = mesh_object("StarTails", verts, faces, face_mats, mats)
tails.shape_key_add(name="Basis")
key = tails.shape_key_add(name="Stretch")
key.slider_max = 3.0
for vi, tip in stretched_tips:
    key.data[vi].co = tip

# ---------------------------------------------------------------- speed lines

SPIKES = 120
SPIKE_COLORS = ["white"] * 35 + ["sage"] * 30 + ["sand"] * 30 + ["hot"] * 5
SPIKE_HEX = {"white": "#ffffff", "sage": "#9cbfa3", "sand": "#f1eee7", "hot": "#ff7a2f"}
verts, faces, face_mats, mats = [], [], [], []
for _ in range(SPIKES):
    phi = rng.uniform(0, 2 * math.pi)
    rho = rng.uniform(3.5, 8.0)  # closer than ~3.5 they fill half the screen
    y0 = rng.uniform(45, 880)
    length = rng.uniform(12, 45)
    w = rng.uniform(0.05, 0.16)
    radial = Vector((math.cos(phi), 0, math.sin(phi)))
    tangent = Vector((-math.sin(phi), 0, math.cos(phi)))  # flat face toward the axis
    base = radial * rho
    front = base + Vector((0, y0 - 2.5 * w, 0))
    left = base + tangent * w + Vector((0, y0, 0))
    right = base - tangent * w + Vector((0, y0, 0))
    tail = base + Vector((0, y0 + length, 0))
    i = len(verts)
    verts += [front, left, tail, right]
    faces.append((i, i + 1, i + 2, i + 3))
    c = rng.choice(SPIKE_COLORS)
    mat = emission_material(f"spike_{c}", hex_linear(SPIKE_HEX[c]))
    if mat not in mats:
        mats.append(mat)
    face_mats.append(mats.index(mat))
spikes = mesh_object("SpeedLines", verts, faces, face_mats, mats)

# ---------------------------------------------------------------- screen rings


def annulus_material(name, hex_color, alpha):
    """Draws color where r0 ≤ r < r1, r = screen radius (1 = top edge)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.surface_render_method = "BLENDED"
    mat.use_backface_culling = False
    nt = mat.node_tree
    n = nt.nodes
    n.clear()
    tc = n.new("ShaderNodeTexCoord")
    sep = n.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Window"], sep.inputs[0])
    # (window - 0.5) · 2, x scaled by aspect so rings stay round
    x = n.new("ShaderNodeMath"); x.operation = "MULTIPLY_ADD"
    x.inputs[1].default_value = 2 * ASPECT
    x.inputs[2].default_value = -ASPECT
    y = n.new("ShaderNodeMath"); y.operation = "MULTIPLY_ADD"
    y.inputs[1].default_value = 2
    y.inputs[2].default_value = -1
    nt.links.new(sep.outputs["X"], x.inputs[0])
    nt.links.new(sep.outputs["Y"], y.inputs[0])
    comb = n.new("ShaderNodeCombineXYZ")
    nt.links.new(x.outputs[0], comb.inputs["X"])
    nt.links.new(y.outputs[0], comb.inputs["Y"])
    r = n.new("ShaderNodeVectorMath"); r.operation = "LENGTH"
    nt.links.new(comb.outputs[0], r.inputs[0])
    r0 = n.new("ShaderNodeValue"); r0.name = "r0"
    r1 = n.new("ShaderNodeValue"); r1.name = "r1"
    above = n.new("ShaderNodeMath"); above.operation = "GREATER_THAN"  # r > r0
    below = n.new("ShaderNodeMath"); below.operation = "LESS_THAN"  # r < r1
    nt.links.new(r.outputs["Value"], above.inputs[0])
    nt.links.new(r0.outputs[0], above.inputs[1])
    nt.links.new(r.outputs["Value"], below.inputs[0])
    nt.links.new(r1.outputs[0], below.inputs[1])
    inside = n.new("ShaderNodeMath"); inside.operation = "MULTIPLY"
    nt.links.new(above.outputs[0], inside.inputs[0])
    nt.links.new(below.outputs[0], inside.inputs[1])
    fac = n.new("ShaderNodeMath"); fac.operation = "MULTIPLY"
    fac.inputs[1].default_value = alpha
    nt.links.new(inside.outputs[0], fac.inputs[0])
    em = n.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = hex_linear(hex_color) if hex_color != "#000000" else (0, 0, 0, 1)
    clear = n.new("ShaderNodeBsdfTransparent")
    mix = n.new("ShaderNodeMixShader")
    nt.links.new(fac.outputs[0], mix.inputs["Fac"])
    nt.links.new(clear.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    out = n.new("ShaderNodeOutputMaterial")
    nt.links.new(mix.outputs[0], out.inputs[0])
    return mat


# (name, color, alpha, radius function f → (r0, r1)); outermost first.
# Hard-edged toon bands: each band is a flat step, never a gradient.
HOT_W, GOLD_W, GLOW_W = 0.018, 0.026, 0.05
RINGS = [
    ("vig_solid", "#000000", 1.0, lambda f: (vignette_radius(f), 99)),
    ("vig_band2", "#000000", 0.66, lambda f: (vignette_radius(f) - BAND, vignette_radius(f))),
    ("vig_band1", "#000000", 0.33, lambda f: (vignette_radius(f) - 2 * BAND, vignette_radius(f) - BAND)),
    ("hole", "#000000", 1.0, lambda f: (-1, horizon_radius(f))),
    ("ring_hot", "#ff7a2f", 1.0, lambda f: (horizon_radius(f), horizon_radius(f) + HOT_W)),
    ("ring_gold", "#e8c07d", 1.0, lambda f: (horizon_radius(f) + HOT_W, horizon_radius(f) + HOT_W + GOLD_W)),
    ("ring_glow", "#e8c07d", 0.3,
     lambda f: (horizon_radius(f) + HOT_W + GOLD_W, horizon_radius(f) + HOT_W + GOLD_W + GLOW_W)),
]
ring_layers = []
for k, (name, hex_color, alpha, radii) in enumerate(RINGS):
    mat = annulus_material(name, hex_color, alpha)
    # A plane right in front of the lens, big enough for a 100° FOV at any aspect.
    plane = mesh_object(name, [(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [(0, 1, 2, 3)], [0], [mat])
    plane.parent = cam
    plane.location = (0, 0, -0.05 - 0.001 * k)
    ring_layers.append((mat, radii))

# ---------------------------------------------------------------- keyframes


def key_hidden(obj, hidden_frames):
    for f in range(1, LAST + 1):
        obj.hide_render = f in hidden_frames
        obj.keyframe_insert("hide_render", frame=f)


for f in range(1, LAST + 1):
    cam_data.lens = cam_data.sensor_height / (2 * math.tan(math.radians(fov_deg(f)) / 2))
    cam_data.keyframe_insert("lens", frame=f)
    key.value = stretch(f)
    key.keyframe_insert("value", frame=f)
    spikes.location = (0, speed_offset(f), 0)
    spikes.rotation_euler = (0, swirl(f), 0)
    spikes.keyframe_insert("location", frame=f)
    spikes.keyframe_insert("rotation_euler", frame=f)
    for mat, radii in ring_layers:
        r0, r1 = radii(f)
        nodes = mat.node_tree.nodes
        nodes["r0"].outputs[0].default_value = r0
        nodes["r1"].outputs[0].default_value = r1
        nodes["r0"].outputs[0].keyframe_insert("default_value", frame=f)
        nodes["r1"].outputs[0].keyframe_insert("default_value", frame=f)
    # Belt and braces for the black tail: no sky at all once it's black.
    bg.inputs["Strength"].default_value = 0.0 if f >= BLACK_FROM else 1.0
    bg.inputs["Strength"].keyframe_insert("default_value", frame=f)

# Frame 1–8 must be the bare skybox: nothing else may render there.
key_hidden(spikes, set(range(1, 11)) | set(range(BLACK_FROM, LAST + 1)))
key_hidden(tails, set(range(1, 9)) | set(range(BLACK_FROM, LAST + 1)))

scene.frame_set(FRAMES[0])
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "outro.blend"))
for f in FRAMES:
    scene.frame_set(f)
    scene.render.filepath = f"{OUT}{f:04d}"
    bpy.ops.render.render(write_still=True)
print("RENDERED", W, H, len(FRAMES), "frames")
