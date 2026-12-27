"""Renders the whole farm of the mod with Blender: the animals, what they carry and the scenery.

Uso: blender --background --factory-startup --python-exit-code 1 --python herdr/tools/render3d.py \
       -- <carpeta-mod> [--solo dog,pig,granero,productos] [--muestra]

The frames of each motion (FRAMES) must match the mod's SHEET and MOTIONS. `--muestra` renders a few big pictures of each animal for a contact sheet, into <carpeta-mod> itself.
"""
import math
import os
import sys
import tempfile

import bpy
import numpy

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "granja3d"))
sys.dont_write_bytecode = True

from mathutils import Vector
import lib  # noqa: E402
from hojas import NO_CHEER, PERCHED, pack  # noqa: E402
from animales import ANIMALS, FILL, loads  # noqa: E402

SIZE = 144
FRAMES = {"walk": ("", 12), "work": ("w", 12), "cheer": ("c", 6)}
SAMPLES = 64
# Empty rows under the lowest point of an animal.
BOTTOM = 3 / 144
SAMPLE_POSES = (("walk", 0), ("walk", 2 / 8), ("work", 2 / 8), ("cheer", 2 / 6), ("sleep", 0))


def motions_of(ends):
    """The motions of the two sheets, or only the ones of the main sheet."""
    return FRAMES if ends else {pose: FRAMES[pose] for pose in ("walk", "work")}


# What only the farmers do, in the garden: rendered with the framing of the rest.
GARDEN = {"sow": ("s", 6), "water": ("g", 6), "harvest": ("h", 6), "carry": ("l", 12)}


def framing(animal, ends=True):
    """Centre, bottom and width of the picture, wide enough for every pose of the animal."""
    view = lib.view_vector()
    boxes = [lib.extent(animal(pose, index / count), view) for pose, (_, count) in motions_of(ends).items()
             for index in range(count)]
    if ends:
        boxes.append(lib.extent(animal("sleep", 0), view))
    half = max(max(abs(box[0]), abs(box[1])) for box in boxes)
    centre = (min(box[0] for box in boxes) + max(box[1] for box in boxes)) / 2
    low, high = min(box[2] for box in boxes), max(box[3] for box in boxes)
    wide = max(box[1] for box in boxes) - min(box[0] for box in boxes)
    # The picture starts BOTTOM under the lowest point: a tall animal needs that room on top too.
    return centre, low, max(wide, (high - low) / (1 - BOTTOM)) * 1.01, half


def shoot(items, path, size, centre, low, scale):
    objects = lib.build(items)
    lib.aim(lib.view_vector(), centre, low + scale * (0.5 - BOTTOM), scale)
    lib.render(path, size, size)
    lib.clear(objects)


def shoot_in_bed(items, path, size):
    """A sleeper as the camera of the house sees it, the middle of its mattress in the middle."""
    view = lib.view_vector(0.0, lib.BED_ELEVATION)
    up = view.to_track_quat("Z", "Y") @ Vector((0, 1, 0))
    objects = lib.build(items)
    lib.aim(view, 0.0, up.z * 0.12, lib.BED_PICTURE)
    lib.render(path, size, size)
    lib.clear(objects)


def render_animal(name, folder, sample):
    animal = ANIMALS[name]
    ends = name not in NO_CHEER
    centre, low, scale, _ = framing(animal, ends)
    scale /= FILL[name]
    if sample:
        for index, (pose, t) in enumerate(SAMPLE_POSES if ends else (*SAMPLE_POSES[:3], SAMPLE_POSES[-1])):
            path = os.path.join(folder, f"{name}-{index}.png")
            if pose == "sleep" and not ends:
                shoot_in_bed(animal(pose, t), path, SIZE * 2)
            else:
                shoot(animal(pose, t), path, SIZE * 2, centre, low, scale)
        return
    with tempfile.TemporaryDirectory() as frames:
        for pose, (prefix, count) in motions_of(ends).items():
            for index in range(count):
                base = os.path.join(frames, f"{name}-{prefix}{index:02d}")
                shoot(animal(pose, index / count), f"{base}.png", SIZE, centre, low, scale)
                lib.write_pixels(f"{base}r.png", lib.read_pixels(f"{base}.png")[:, ::-1, :])
        for pose, (prefix, count) in ({} if ends else GARDEN).items():
            for index in range(count):
                base = os.path.join(frames, f"{name}-{prefix}{index:02d}")
                shoot(animal(pose, index / count), f"{base}.png", SIZE, centre, low, scale)
                lib.write_pixels(f"{base}r.png", lib.read_pixels(f"{base}.png")[:, ::-1, :])
        sleeping = os.path.join(frames, f"{name}-zz.png")
        if ends:
            shoot(animal("sleep", 0), sleeping, SIZE, centre, low, scale)
        else:
            shoot_in_bed(animal("sleep", 0), sleeping, SIZE)
        if name in PERCHED:
            path = os.path.join(frames, f"{name}-q.png")
            shoot(animal("perch", 0), path, SIZE, centre, low, scale)
            lib.write_pixels(os.path.join(frames, f"{name}-qr.png"), lib.read_pixels(path)[:, ::-1, :])
        pack(frames, name, folder)


def render_loads(folder):
    view = lib.view_vector()
    for name, items in loads().items():
        box = lib.extent(items, view)
        scale = max(box[1] - box[0], box[3] - box[2]) * 1.06
        objects = lib.build(items)
        lib.aim(view, (box[0] + box[1]) / 2, (box[2] + box[3]) / 2, scale)
        lib.render(os.path.join(folder, f"carga-{name}.png"), 48, 48)
        lib.clear(objects)


def main(argv):
    folder = os.path.abspath(argv[0])
    only = argv[argv.index("--solo") + 1].split(",") if "--solo" in argv else None
    sample = "--muestra" in argv
    animals = [name for name in ANIMALS if only is None or name in only]
    target = folder if sample else os.path.join(folder, "animales3d")
    os.makedirs(target, exist_ok=True)
    if animals:
        lib.setup(SAMPLES)
        for name in animals:
            render_animal(name, target, sample)
            print("animal", name, flush=True)
    if sample:
        return
    if only is None or "cargas" in only:
        lib.setup(SAMPLES)
        render_loads(target)
    import escenario
    escenario.render_all(os.path.join(folder, "granja3d"), only)
    if only is None or "productos" in only:
        import productos
        productos.render_all(os.path.join(folder, "granja3d"))


if __name__ == "__main__":
    arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if not arguments:
        sys.exit("Uso: blender ... --python herdr/tools/render3d.py -- <carpeta-mod> [--solo ids] [--muestra]")
    main(arguments)
