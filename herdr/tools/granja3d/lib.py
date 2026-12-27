"""Shared pieces of the farm renders: soft shapes, materials, camera and light.

A model is plain data: a list of items (`Blob` or `Solid`) in world coordinates, so the frame of the
camera can be worked out over every pose before anything is built.
"""
import math

import bpy
import numpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

YAW = math.radians(38)
ELEVATION = math.radians(20)
# The house has no roof: it and whoever lies in it are seen straight ahead and from higher up.
BED_ELEVATION = math.radians(42)
# Width, in units, of the picture of a sleeper in its bed, and the height of its middle.
BED_PICTURE = 2.5
MATTRESS = 0.42


def view_vector(yaw=YAW, elevation=ELEVATION):
    """From the subject to the camera: front-left, a little above."""
    flat = Vector((-math.sin(yaw), -math.cos(yaw), 0.0))
    return (flat * math.cos(elevation) + Vector((0, 0, math.sin(elevation)))).normalized()


def linear(color):
    def channel(value):
        value /= 255
        return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4

    return tuple(channel(int(color[index:index + 2], 16)) for index in (1, 3, 5))


def at(f, s, z):
    """A point of an animal: forward, towards the near side, up. Animals face -X."""
    return Vector((-f, -s, z))


class Ball:
    """An ellipsoid: `axes` are its radii, `turn` a rotation."""

    def __init__(self, center, radii, color, turn=None):
        self.center = Vector(center)
        self.radii = Vector((radii,) * 3 if isinstance(radii, (int, float)) else radii)
        self.color = color
        self.turn = turn or Quaternion()

    def moved(self, offset):
        return Ball(self.center + offset, self.radii, self.color, self.turn)

    def distance(self, points):
        rotation = numpy.array(self.turn.to_matrix(), dtype=numpy.float32)
        local = (points - numpy.array(self.center, dtype=numpy.float32)) @ rotation
        radii = numpy.array(self.radii, dtype=numpy.float32)
        k0 = numpy.linalg.norm(local / radii, axis=1)
        k1 = numpy.linalg.norm(local / (radii * radii), axis=1)
        return k0 * (k0 - 1.0) / numpy.maximum(k1, 1e-6)


def ball(center, radii, color, turn=None):
    return Ball(center, radii, color, turn)


def limb(points, radii, color, step=0.45):
    """A rounded tube through the points, thick as given at each one."""
    points = [Vector(point) for point in points]
    if isinstance(radii, (int, float)):
        radii = [radii] * len(points)
    balls = [Ball(points[0], radii[0], color)]
    for index in range(len(points) - 1):
        a, b, ra, rb = points[index], points[index + 1], radii[index], radii[index + 1]
        count = max(1, math.ceil((b - a).length / (step * max(min(ra, rb), 0.015))))
        for part in range(1, count + 1):
            share = part / count
            balls.append(Ball(a.lerp(b, share), ra + (rb - ra) * share, color))
    return balls


def curve(a, b, c, steps=8):
    """Points of a quadratic curve."""
    a, b, c = Vector(a), Vector(b), Vector(c)
    return [a.lerp(b, i / steps).lerp(b.lerp(c, i / steps), i / steps) for i in range(steps + 1)]


class Blob:
    """Parts melted into one soft surface; `paints` colour regions of it without changing its shape."""

    def __init__(self, parts, paints=(), voxel=0.03, smooth=6, rough=0.6, blend=0.018, bump=0.0, emit=0.0):
        self.parts = list(flatten(parts))
        self.paints = list(flatten(paints))
        self.voxel, self.smooth, self.rough, self.blend = voxel, smooth, rough, blend
        self.bump, self.emit = bump, emit

    def balls(self):
        return self.parts


class Solid:
    """One smooth ellipsoid kept apart: eyes, ears, wings, feathers, anything thin or crisp."""

    def __init__(self, shape, rough=0.5, emit=0.0, alpha=1.0, metal=0.0):
        self.shape, self.rough, self.emit, self.alpha, self.metal = shape, rough, emit, alpha, metal

    def balls(self):
        return [self.shape]


class Box:
    """A block with rounded edges, for the things of the farm."""

    def __init__(self, center, size, color, turn=None, bevel=0.04, rough=0.7, emit=0.0):
        self.center, self.size = Vector(center), Vector(size)
        self.color, self.turn = color, turn or Quaternion()
        self.bevel, self.rough, self.emit = bevel, rough, emit

    def corners(self):
        half = self.size / 2
        return [self.center + self.turn @ Vector((x * half.x, y * half.y, z * half.z))
                for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]


class Prism:
    """A polygon on the XZ plane drawn out along Y: roofs and gables."""

    def __init__(self, outline, y0, y1, color, bevel=0.02, rough=0.7):
        self.outline, self.y0, self.y1 = outline, y0, y1
        self.color, self.bevel, self.rough = color, bevel, rough

    def corners(self):
        return [Vector((x, y, z)) for y in (self.y0, self.y1) for x, z in self.outline]


def turn(axis, degrees):
    return Quaternion(Vector(axis), math.radians(degrees))


def along(direction):
    """Rotation that lays the local Z axis on `direction`."""
    return Vector(direction).normalized().to_track_quat("Z", "Y")


def eye(center, radius, gaze, closed=False, happy=False, iris="#1b1418", white="#ffffff", lid="#2a1c1c",
        iris_size=0.72, ring=None):
    """A big cartoon eye looking along `gaze`; closed it is a soft arc, happy an inverted one."""
    center, gaze = Vector(center), Vector(gaze).normalized()
    side = gaze.cross(Vector((0, 0, 1))).normalized()
    up = side.cross(gaze).normalized()
    facing = gaze.to_track_quat("Y", "Z")
    if closed or happy:
        bend = 0.45 if happy else -0.35
        points = [center + gaze * radius * 0.8 + side * radius * x + up * radius * bend * (1 - x * x)
                  for x in (-0.95, -0.55, 0, 0.55, 0.95)]
        return [Blob([limb(points, radius * 0.2, lid)], voxel=radius * 0.1, smooth=2)]
    items = []
    if ring:
        items.append(Solid(ball(center - gaze * radius * 0.12, (radius * 1.22, radius * 0.72, radius * 1.22), ring, facing)))
    items.append(Solid(ball(center, (radius, radius * 0.7, radius), white, facing), rough=0.25, emit=0.12))
    front = center + gaze * radius * 0.5
    items.append(Solid(ball(front, (radius * iris_size, radius * 0.36, radius * iris_size * 1.06), iris, facing), rough=0.15))
    shine = front + gaze * radius * 0.36 + up * radius * 0.3 - side * radius * 0.22
    items.append(Solid(ball(shine, radius * 0.22, "#ffffff"), rough=0.2, emit=1.4))
    small = front + gaze * radius * 0.34 - up * radius * 0.28 + side * radius * 0.24
    items.append(Solid(ball(small, radius * 0.1, "#ffffff"), rough=0.2, emit=1.0))
    return items


# ---------------------------------------------------------------- Blender side

MATERIALS = {}


def material(rough, emit=0.0, alpha=1.0, bump=0.0, metal=0.0):
    key = (rough, emit, alpha, bump, metal)
    if key in MATERIALS:
        return MATERIALS[key]
    result = bpy.data.materials.new("soft")
    result.use_nodes = True
    tree = result.node_tree
    shader = tree.nodes["Principled BSDF"]
    color = tree.nodes.new("ShaderNodeAttribute")
    color.attribute_name = "tint"
    tree.links.new(color.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Specular IOR Level"].default_value = 0.35
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Alpha"].default_value = alpha
    if emit:
        tree.links.new(color.outputs["Color"], shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value = emit
    if bump:
        coords = tree.nodes.new("ShaderNodeNewGeometry")
        noise = tree.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 26
        tree.links.new(coords.outputs["Position"], noise.inputs["Vector"])
        relief = tree.nodes.new("ShaderNodeBump")
        relief.inputs["Strength"].default_value = bump
        relief.inputs["Distance"].default_value = 0.05
        tree.links.new(noise.outputs["Fac"], relief.inputs["Height"])
        tree.links.new(relief.outputs["Normal"], shader.inputs["Normal"])
    MATERIALS[key] = result
    return result


UNIT = {}


def unit_sphere(level):
    if level not in UNIT:
        import bmesh
        mesh = bmesh.new()
        bmesh.ops.create_icosphere(mesh, subdivisions=level, radius=1.0)
        mesh.verts.ensure_lookup_table()
        points = numpy.array([v.co[:] for v in mesh.verts], dtype=numpy.float32)
        faces = [[v.index for v in face.verts] for face in mesh.faces]
        mesh.free()
        UNIT[level] = (points, faces)
    return UNIT[level]


def shell(shape, level):
    points, faces = unit_sphere(level)
    rotation = numpy.array(shape.turn.to_matrix(), dtype=numpy.float32)
    placed = (points * numpy.array(shape.radii, dtype=numpy.float32)) @ rotation.T
    return placed + numpy.array(shape.center, dtype=numpy.float32), faces


def new_object(name, points, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(map(float, p)) for p in points], [], faces)
    mesh.update()
    item = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(item)
    return item


def paint(mesh, colors):
    attribute = mesh.attributes.new("tint", "FLOAT_COLOR", "POINT")
    rgba = numpy.ones((len(mesh.vertices), 4), dtype=numpy.float32)
    rgba[:, :3] = colors
    attribute.data.foreach_set("color", rgba.ravel())


def smooth_shade(mesh):
    mesh.polygons.foreach_set("use_smooth", numpy.ones(len(mesh.polygons), dtype=bool))


def build_blob(blob):
    points, faces, offset = [], [], 0
    for shape in blob.parts:
        size = max(shape.radii)
        level = 2 if size < 0.09 else 3
        placed, shell_faces = shell(shape, level)
        points.append(placed)
        faces.extend([[index + offset for index in face] for face in shell_faces])
        offset += len(placed)
    item = new_object("blob", numpy.concatenate(points), faces)
    remesh = item.modifiers.new("remesh", "REMESH")
    remesh.mode, remesh.voxel_size = "VOXEL", blob.voxel
    if blob.smooth:
        smoother = item.modifiers.new("smooth", "SMOOTH")
        smoother.iterations, smoother.factor = blob.smooth, 0.6
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(item.evaluated_get(graph))
    old = item.data
    item.modifiers.clear()
    item.data = mesh
    bpy.data.meshes.remove(old)

    vertices = numpy.empty(len(mesh.vertices) * 3, dtype=numpy.float32)
    mesh.vertices.foreach_get("co", vertices)
    vertices = vertices.reshape(-1, 3)
    distances = numpy.stack([shape.distance(vertices) for shape in blob.parts])
    nearest = distances.min(axis=0)
    weights = numpy.exp(-(distances - nearest) / blob.blend)
    tints = numpy.array([linear(shape.color) for shape in blob.parts], dtype=numpy.float32)
    colors = (weights.T @ tints) / weights.sum(axis=0)[:, None]
    for region in blob.paints:
        inside = numpy.clip(0.5 - region.distance(vertices) / (blob.voxel * 1.3), 0, 1)[:, None]
        colors = colors * (1 - inside) + numpy.array(linear(region.color), dtype=numpy.float32) * inside
    paint(mesh, colors)
    smooth_shade(mesh)
    mesh.materials.append(material(blob.rough, blob.emit, bump=blob.bump))
    return item


def build_solid(solid):
    shape = solid.shape
    points, faces = shell(shape, 4 if max(shape.radii) > 0.12 else 3)
    item = new_object("solid", points, faces)
    paint(item.data, numpy.array(linear(shape.color), dtype=numpy.float32))
    smooth_shade(item.data)
    item.data.materials.append(material(solid.rough, solid.emit, solid.alpha, metal=solid.metal))
    return item


def beveled(item, width):
    if width:
        modifier = item.modifiers.new("bevel", "BEVEL")
        modifier.width, modifier.segments = width, 3
        modifier.limit_method = "ANGLE"
    smooth_shade(item.data)
    item.data.set_sharp_from_angle(angle=math.radians(50))


def build_box(box):
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    item = new_object("box", box.corners(), faces)
    paint(item.data, numpy.array(linear(box.color), dtype=numpy.float32))
    item.data.materials.append(material(box.rough, box.emit))
    beveled(item, min(box.bevel, min(box.size) * 0.45))
    return item


def build_prism(prism):
    n = len(prism.outline)
    faces = [list(range(n)), [n + i for i in reversed(range(n))]]
    faces += [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)]
    item = new_object("prism", prism.corners(), faces)
    import bmesh
    mesh = bmesh.new()
    mesh.from_mesh(item.data)
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    mesh.to_mesh(item.data)
    mesh.free()
    paint(item.data, numpy.array(linear(prism.color), dtype=numpy.float32))
    item.data.materials.append(material(prism.rough))
    beveled(item, prism.bevel)
    return item


class Cone:
    """A truncated cone standing on `base`, stretched by `squash` to make ovals: pines, poles, water."""

    def __init__(self, base, bottom, top, height, color, squash=(1, 1), turn=None, rough=0.7, sides=48,
                 bevel=0.02, emit=0.0):
        self.base, self.bottom, self.top, self.height = Vector(base), bottom, top, height
        self.color, self.squash, self.turn = color, squash, turn or Quaternion()
        self.rough, self.sides, self.bevel, self.emit = rough, sides, bevel, emit

    def corners(self):
        points = []
        for radius, z in ((self.bottom, 0), (max(self.top, 1e-3), self.height)):
            for index in range(self.sides):
                angle = math.tau * index / self.sides
                local = Vector((radius * math.cos(angle) * self.squash[0], radius * math.sin(angle) * self.squash[1], z))
                points.append(self.base + self.turn @ local)
        return points


def build_cone(cone):
    n = cone.sides
    faces = [list(reversed(range(n))), [n + i for i in range(n)]]
    faces += [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    item = new_object("cone", cone.corners(), faces)
    paint(item.data, numpy.array(linear(cone.color), dtype=numpy.float32))
    item.data.materials.append(material(cone.rough, cone.emit))
    beveled(item, cone.bevel)
    return item


BUILDERS = {Cone: build_cone, Blob: build_blob, Solid: build_solid, Box: build_box, Prism: build_prism}


def flatten(items):
    for item in items:
        if isinstance(item, list):
            yield from flatten(item)
        elif item is not None:
            yield item


def build(items):
    return [BUILDERS[type(item)](item) for item in flatten(items)]


def clear(objects):
    for item in objects:
        mesh = item.data
        bpy.data.objects.remove(item)
        bpy.data.meshes.remove(mesh)


def extent(items, view):
    """Box of the items on the plane of the picture: (left, right, low, high)."""
    facing = view.to_track_quat("Z", "Y")
    right, up = facing @ Vector((1, 0, 0)), facing @ Vector((0, 1, 0))
    box = [1e9, -1e9, 1e9, -1e9]

    def add(u, v, ru, rv):
        box[0], box[1] = min(box[0], u - ru), max(box[1], u + ru)
        box[2], box[3] = min(box[2], v - rv), max(box[3], v + rv)

    for item in flatten(items):
        if isinstance(item, (Box, Prism, Cone)):
            for corner in item.corners():
                add(corner.dot(right), corner.dot(up), 0, 0)
            continue
        for shape in item.balls():
            rotation = shape.turn.to_matrix()
            reach = []
            for axis in (right, up):
                local = rotation.transposed() @ axis
                reach.append(math.sqrt(sum((local[i] * shape.radii[i]) ** 2 for i in range(3))))
            add(shape.center.dot(right), shape.center.dot(up), *reach)
    return box


def add_sun(direction, energy, angle, color):
    light = bpy.data.lights.new("sun", "SUN")
    light.energy, light.angle, light.color = energy, math.radians(angle), color
    item = bpy.data.objects.new("sun", light)
    item.rotation_euler = Vector(direction).normalized().to_track_quat("Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(item)


def setup(samples=64, night=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATERIALS.clear()
    scene = bpy.context.scene
    camera = bpy.data.cameras.new("camera")
    camera.type = "ORTHO"
    item = bpy.data.objects.new("camera", camera)
    scene.collection.objects.link(item)
    scene.camera = item

    # One soft studio: high key close to the camera, so a mirrored picture does not contradict it.
    if night:
        add_sun((-0.25, -0.7, 0.9), 1.15, 35, (0.62, 0.72, 1.0))
        add_sun((0.9, -0.3, 0.25), 0.35, 60, (0.45, 0.55, 1.0))
        add_sun((0.2, 0.8, 0.7), 1.2, 20, (0.55, 0.68, 1.0))
        ambient, strength = (0.30, 0.38, 0.75, 1.0), 0.42
    else:
        add_sun((-0.35, -0.7, 0.85), 2.7, 45, (1.0, 0.95, 0.87))
        add_sun((0.85, -0.45, 0.2), 0.8, 70, (0.84, 0.9, 1.0))
        add_sun((0.45, 0.75, 0.7), 2.2, 20, (1.0, 0.92, 0.8))
        ambient, strength = (0.86, 0.9, 1.0, 1.0), 0.55
    world = bpy.data.worlds.new("world")
    scene.world = world
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = ambient
    background.inputs["Strength"].default_value = strength

    scene.render.engine = "CYCLES"
    preferences = bpy.context.preferences.addons["cycles"].preferences
    try:
        preferences.compute_device_type = "METAL"
        preferences.get_devices()
        for device in preferences.devices:
            device.use = True
        scene.cycles.device = "GPU"
    except TypeError:
        pass
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.cycles.seed = 0
    scene.render.use_persistent_data = True
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 100
    # AgX, the default, washes the colors out.
    scene.view_settings.view_transform = "Standard"
    return scene


def aim(view, u, v, scale):
    """Centres the orthographic camera on the point (u, v) of the picture plane."""
    facing = view.to_track_quat("Z", "Y")
    camera = bpy.context.scene.camera
    camera.rotation_euler = facing.to_euler()
    camera.data.ortho_scale = scale
    camera.location = facing @ Vector((u, v, 0)) + view * 40


def render(path, width, height):
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def read_pixels(path):
    picture = bpy.data.images.load(path)
    width, height = picture.size
    pixels = numpy.empty(width * height * 4, dtype=numpy.float32)
    picture.pixels.foreach_get(pixels)
    bpy.data.images.remove(picture)
    return pixels.reshape(height, width, 4)


def write_pixels(path, pixels):
    height, width = pixels.shape[:2]
    picture = bpy.data.images.new("out", width, height, alpha=True)
    picture.pixels.foreach_set(numpy.ascontiguousarray(pixels, dtype=numpy.float32).ravel())
    picture.filepath_raw, picture.file_format = path, "PNG"
    picture.save()
    bpy.data.images.remove(picture)
