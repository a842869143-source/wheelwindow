"""Render WheelWindow’s eight-part emblem in Blender 5.2. See CONTRIBUTING.md."""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

options = sys.argv[sys.argv.index("--") + 1 :]
out = Path(options[0]).resolve()
width = int(options[1]) if len(options) > 1 else 1440
samples = int(options[2]) if len(options) > 2 else 72
tau = math.tau
sin, cos = math.sin, math.cos

if not bpy.app.background:
    raise RuntimeError("Run this renderer in a new Blender background session")
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 10
scene.cycles.transmission_bounces = 7
scene.cycles.glossy_bounces = 5
scene.cycles.transparent_max_bounces = 6
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.018
scene.cycles.seed = 27
try:
    cycles = bpy.context.preferences.addons["cycles"].preferences
    cycles.compute_device_type = "OPTIX"
    cycles.get_devices()
    for device in cycles.devices:
        device.use = device.type == "OPTIX"
    if any(d.use for d in cycles.devices):
        scene.cycles.device = "GPU"
except (TypeError, ValueError):
    pass

scene.render.resolution_x = width
scene.render.resolution_y = width
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.color_depth = "8"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - High Contrast"
scene.view_settings.exposure = -0.3
scene.render.filepath = str(out)
scene.world = bpy.data.worlds.new("Studio")
sky = scene.world.node_tree.nodes.get("Background")
sky.inputs[0].default_value = (0.57, 0.63, 0.91, 1)
sky.inputs[1].default_value = 0.49


def color(rgb):
    channels = (int(rgb[i : i + 2], 16) / 255 for i in (0, 2, 4))
    return tuple(((v + 0.055) / 1.055) ** 2.4 for v in channels) + (1,)


def enamel(name, rgb, metal=0, rough=0.2, coat=0.3, glass=0, light=0):
    mat = bpy.data.materials.new(name)
    sh = mat.node_tree.nodes.get("Principled BSDF")
    params = {
        "Base Color": color(rgb),
        "Roughness": rough,
        "Metallic": metal,
        "Coat Weight": coat,
        "Coat Roughness": 0.1,
        "Transmission Weight": glass,
        "IOR": 1.48,
        "Emission Color": color(rgb),
        "Emission Strength": light,
    }
    for key, value in params.items():
        sh.inputs[key].default_value = value
    return mat


indigo = enamel("Anodized violet", "4F1DA7", 0.38, 0.23, 0.36)
iris = enamel("Ceramic enamel", "9246FC", 0.27, 0.215, 0.46)
amethyst = enamel("Violet", "8A51FD", 0.24, 0.215, 0.43)
navy = enamel("Shadow", "241066", 0.54, 0.175)
edge = enamel("Chamfer", "B0A1FF", 0.72, 0.175)
titanium = enamel("Titanium", "C9D2F1", 0.85, 0.225)
backing = enamel("Graphite", "33324F", 0.78, 0.21)
smoke = enamel("Optical acrylic", "8778FF", 0.12, 0.095, 0.45, 0.62)
jade = enamel("Mint ceramic", "02E1A3", 0.31, 0.172, 0.52, light=0.032)
pine = enamel("Mint shadow", "0B9885", 0.26, 0.22, 0.34)
chalk = enamel("Porcelain", "F8F8FF", 0.08, 0.185, 0.3)
pale = enamel("Printed lines", "DBDEFF", 0.14, 0.28, 0.3, light=0.03)
turq = enamel("Mint edge", "58FFD3", 0.1, 0.18, 0.34, light=0.5)


def mesh(name, vertices, polys, surfaces, bevel=0, face_ids=None, lip=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], polys)
    data.update()
    for material in surfaces:
        data.materials.append(material)
    for i, p in enumerate(data.polygons):
        p.use_smooth = True
        if face_ids:
            p.material_index = face_ids[i]
    ob = bpy.data.objects.new(name, data)
    scene.collection.objects.link(ob)
    if bevel:
        mod = ob.modifiers.new("Chamfer", "BEVEL")
        mod.width = bevel
        mod.segments = 5 if bevel > 0.021 else 3
        mod.limit_method = "ANGLE"
        mod.angle_limit = 0.25
        mod.harden_normals = True
        if lip:
            mod.material = len(surfaces) - 1
    normals = ob.modifiers.new("Weighted corner normals", "WEIGHTED_NORMAL")
    normals.keep_sharp = True
    normals.weight = 65
    return ob


def ring(
    name,
    outer,
    inner,
    z,
    thick,
    face,
    bevel=0.015,
    side=None,
    lip=None,
    angle=0,
    span=tau,
    shift=(0, 0, 0),
):
    n = max(10, round(span * 48))
    loop = span > tau - 0.0001
    vertices = []
    for i in range(n if loop else n + 1):
        a = angle + span * (i / n - 0.5)
        for radius, height in ((outer, z), (outer, z + thick), (inner, z + thick), (inner, z)):
            vertices.append(
                (radius * cos(a) + shift[0], radius * sin(a) + shift[1], height + shift[2])
            )
    polys, ids = [], []
    for i in range(n):
        p = i * 4
        q = ((i + 1) % n if loop else i + 1) * 4
        for j in range(4):
            polys.append((p + j, q + j, q + (j + 1) % 4, p + (j + 1) % 4))
            ids.append(int(j != 1 and side is not None))
    if not loop:
        polys.extend(((0, 1, 2, 3), (4 * n + 3, 4 * n + 2, 4 * n + 1, 4 * n)))
        ids.extend([int(side is not None)] * 2)
    surfaces = [s for s in (face, side, lip) if s]
    return mesh(name, vertices, polys, surfaces, bevel, ids, lip is not None)


def cylinder(name, r, z, depth, mat, bevel=0.01, offset=(0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=160, radius=r, depth=depth, location=(*offset, z + 0.5 * depth)
    )
    ob = bpy.context.object
    ob.name = name
    ob.data.materials.append(mat)
    for p in ob.data.polygons:
        p.use_smooth = True
    mod = ob.modifiers.new("Radius", "BEVEL")
    mod.width = bevel
    mod.segments = 5
    mod.harden_normals = True
    ob.modifiers.new("Normals", "WEIGHTED_NORMAL")
    return ob


def etch(name, coords, material, radius=0.008):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.use_fill_caps = True
    curve.bevel_resolution = 2
    spl = curve.splines.new("POLY")
    spl.points.add(len(coords) - 1)
    for p, co in zip(spl.points, coords, strict=True):
        p.co = (*co, 1)
    curve.materials.append(material)
    ob = bpy.data.objects.new(name, curve)
    scene.collection.objects.link(ob)


def light(name, loc, aim, watts, hue, length, breadth):
    obj = bpy.data.lights.new(name, "AREA")
    obj.energy = watts
    obj.shape = "RECTANGLE"
    obj.size = length
    obj.size_y = breadth
    obj.color = color(hue)[:3]
    lamp = bpy.data.objects.new(name, obj)
    scene.collection.objects.link(lamp)
    lamp.location = loc
    lamp.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


light("North window", (-3.8, -3.8, 6.4), (0.1, 0.1, 0.1), 464, "FFFDFF", 4.2, 3.4)
light("Opal", (0.7, 4.8, 1.3), (0, 0, 0.1), 258, "D7DCFF", 4.2, 0.95)
light("Side strip", (3.5, -0.4, 1.8), (0, 0, 0.1), 185, "DAE4FF", 0.8, 3.3)
light("Edge", (-3.5, 0.8, 0.6), (0, 0, 0.1), 120, "BDCBFF", 0.65, 3)
light("Near", (1, -4.6, -0.65), (0, 0, 0), 75, "C3BCFF", 2.8, 0.45)
light("Glow", (-2, 1, -2), (0, 0, 0), 120, "8B90FF", 3, 1)

camera = bpy.data.cameras.new("Portrait")
cam = bpy.data.objects.new("Portrait", camera)
scene.collection.objects.link(cam)
scene.camera = cam
camera.type = "ORTHO"
camera.ortho_scale = 4.35
target = Vector((0.219, 0.12, 0.265))
look = Vector((0, -10.0, 8.05))
roll = -0.18
cam.location = target + look
orientation = Quaternion(look.normalized(), roll) @ (-look).to_track_quat("-Z", "Y")
cam.rotation_euler = orientation.to_euler()

# Layer the glass, metal and engraved scale under the eight ceramic keys.
ring("Foot", 1.34, 0.61, -0.49, 0.115, indigo, 0.043, navy, edge)
ring("Exposed rim", 1.45, 0.582, -0.398, 0.175, smoke, 0.035)
ring("Polished band", 1.458, 0.57, -0.302, 0.016, edge, 0.005)
ring("Base", 1.421, 0.56, -0.232, 0.086, indigo, 0.022, navy)
ring("Inlay", 1.404, 0.575, -0.161, 0.031, navy, 0.009)
ring("Spacer", 1.315, 0.59, -0.112, 0.141, indigo, 0.026, navy)
ring("Upper rim", 1.458, 0.54, -0.016, 0.147, smoke, 0.024)
ring("Top trim", 1.449, 0.54, 0.124, 0.027, edge, 0.009)
ring("Seat", 1.396, 0.52, 0.15, 0.064, indigo, 0.017)
for k in range(144):
    a = tau * (k / 144)
    long = k % 6 == 0
    x, y = 1.423 * cos(a), 1.423 * sin(a)
    tip = -0.196 + (0.033 if long else 0)
    etch("Etched scale", [(x, y, -0.22), (x, y, tip)], pale, 0.006 if long else 0.0035)

cylinder("Spindle", 0.542, -0.417, 0.653, backing, 0.025)
cylinder("Well", 0.551, 0.236, 0.045, navy, 0.014)
ring("Socket", 0.51, 0.431, 0.279, 0.085, titanium, 0.012, navy)
cylinder("Core", 0.423, 0.27, 0.208, smoke, 0.04)
cylinder("Center", 0.395, 0.471, 0.088, navy, 0.036)
ring("Index", 0.343, 0.337, 0.558, 0.002, edge, 0.0005)


# Lift a single key above its socket to reveal the missing segment.
def make_key(i):
    a = i * tau / 8 + 0.181
    lifted = i == 0
    off = (0.671 * cos(a), 0.671 * sin(a), 0.825) if lifted else (0.0, 0.0, 0.0)
    dx, dy, dz = off

    def point(r, ang, z):
        return (dx + r * cos(ang), dy + r * sin(ang), dz + z)

    face = jade if lifted else (amethyst if i % 4 == 2 else iris)
    outline = turq if lifted else edge
    ring("Pad", 1.362, 0.586, 0.208, 0.065, navy, 0.013, angle=a, span=tau / 8 - 0.067)
    ring(
        "Key",
        1.455,
        0.565,
        0.277,
        0.301,
        face,
        0.034,
        pine if lifted else indigo,
        lip=outline,
        angle=a,
        span=tau / 8 - 0.047,
        shift=off,
    )
    ring(
        "Face engraving",
        1.36,
        1.351,
        0.5778,
        0.0015,
        outline,
        0.0003,
        angle=a,
        span=tau / 8 - 0.154,
        shift=off,
    )
    for j in range(-4, 5):
        theta = a + j * 0.065
        start = point(1.273 if j == 0 else 1.303, theta, 0.577)
        end = point(1.344, theta, 0.577)
        etch("Scale", [start, end], pale, 0.009 if j == 0 else 0.005)
    if lifted:
        points = [
            (dx + 0.808, dy + 0.143, dz + 0.58),
            (dx + 0.89, dy - 0.002, dz + 0.58),
            (dx + 1.116, dy + 0.319, dz + 0.58),
        ]
        etch("Check", points, chalk, 0.046)
    else:
        cylinder("Locator", 0.027, 0.577, 0.004, pale, 0.001, (cos(a) * 0.809, sin(a) * 0.809))


for i in range(8):
    make_key(i)

# No font files are needed for the embossed extension on the central cap.
bpy.ops.object.text_add(location=(0.005, 0.006, 0.559))
stamp = bpy.context.object
stamp.data.align_x = "CENTER"
stamp.data.align_y = "CENTER"
stamp.data.body = ".whl"
stamp.data.size = 0.286
stamp.data.offset = 0.0045
stamp.data.extrude = 0.001
stamp.data.materials.append(chalk)
bpy.ops.render.render(write_still=True)
