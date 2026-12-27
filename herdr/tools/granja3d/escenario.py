"""The farm itself, day and night, seen with the same camera and light as the animals.

Every prop is built in a frame aligned with the picture: x to the right, d away from the viewer, z up.
"""
import math
import os
import random

import bpy
import numpy
from mathutils import Quaternion, Vector

import lib
from lib import YAW, Blob, Box, Cone, Prism, Solid, ball, curve, limb, turn

VIEW = lib.view_vector()
ALIGN = turn((0, 0, 1), -math.degrees(YAW))
RIGHT = ALIGN @ Vector((1, 0, 0))
AWAY = ALIGN @ Vector((0, 1, 0))
SLOPE = math.sin(lib.ELEVATION)

WOOD, WOOD_DARK, WOOD_LIGHT = "#b0793f", "#7c5128", "#d9a766"
STRAW, STRAW_DARK = "#eec252", "#c9952f"
LEAF, LEAF_LIGHT, PINE, PINE_DARK = "#4fa03f", "#73bd4c", "#2f7d4c", "#24653f"


class Place:
    """A spot of the prop, turned `yaw` degrees to show a side."""

    def __init__(self, x=0.0, d=0.0, z=0.0, yaw=0.0):
        self.origin = RIGHT * x + AWAY * d + Vector((0, 0, z))
        self.turn = ALIGN @ turn((0, 0, 1), yaw)

    def __call__(self, x, d, z):
        return self.origin + self.turn @ Vector((x, d, z))


HOME = Place()


def box(place, center, size, color, spin=None, **options):
    return Box(place(*center), size, color, place.turn @ spin if spin else place.turn, **options)


def oval(place, center, radii, color, spin=None, **options):
    return Solid(ball(place(*center), radii, color, place.turn @ spin if spin else place.turn), **options)


def rod(points, radius, color, voxel=0.02, **options):
    return Blob([limb(points, radius, color)], voxel=voxel, smooth=2, **options)


def prism(place, outline, d0, d1, color, **options):
    shape = Prism(outline, d0, d1, color, **options)
    shape.corners = lambda: [place(x, d, z) for d in (d0, d1) for x, z in outline]
    return shape


# ---------------------------------------------------------------- props

def granero(night):
    place = Place(yaw=26)
    red, red_dark, roof, white = "#cf3f33", "#a92f28", "#55424a", "#f6efe0"
    light = {"emit": 2.2} if night else {}
    pane = "#ffd66b" if night else "#4a3a3a"
    items = [prism(place, [(-1.3, 0), (1.3, 0), (1.3, 1.35), (0.85, 2.05), (0, 2.4), (-0.85, 2.05), (-1.3, 1.35)], -0.9, 0.9, red)]
    for x0, z0, x1, z1 in ((-1.55, 1.2, -0.92, 2.14), (-0.92, 2.14, 0.0, 2.52), (0.0, 2.52, 0.92, 2.14), (0.92, 2.14, 1.55, 1.2)):
        length = math.hypot(x1 - x0, z1 - z0)
        angle = -math.degrees(math.atan2(z1 - z0, x1 - x0))
        items.append(box(place, ((x0 + x1) / 2, 0, (z0 + z1) / 2), (length + 0.08, 2.12, 0.15), roof, turn((0, 1, 0), angle), bevel=0.04))
        items.append(box(place, ((x0 + x1) / 2, -1.06, (z0 + z1) / 2), (length + 0.1, 0.07, 0.2), white, turn((0, 1, 0), angle), bevel=0.02))
    front = -0.93
    for x in (-1.3, 1.3):
        items.append(box(place, (x, front, 0.68), (0.13, 0.08, 1.38), white))
    for x in (-0.36, 0.36):
        items.append(box(place, (x, front, 0.57), (0.68, 0.07, 1.12), red_dark))
        for z in (0.06, 0.57, 1.1):
            items.append(box(place, (x, front - 0.05, z), (0.7, 0.05, 0.08), white, bevel=0.012))
        for edge in (-0.31, 0.31):
            items.append(box(place, (x + edge, front - 0.05, 0.57), (0.08, 0.05, 1.1), white, bevel=0.012))
        for angle in (57, -57):
            items.append(box(place, (x, front - 0.055, 0.83 if angle > 0 else 0.32), (0.74, 0.035, 0.055), white, turn((0, 1, 0), angle * 0.66), bevel=0.01))
    items.append(box(place, (0, front, 1.72), (0.62, 0.06, 0.55), white))
    items.append(box(place, (0, front - 0.04, 1.72), (0.48, 0.04, 0.42), pane, bevel=0.01, **light))
    items.append(box(place, (0, front - 0.07, 1.72), (0.05, 0.03, 0.44), white, bevel=0.008))
    items.append(box(place, (0, front - 0.07, 1.72), (0.5, 0.03, 0.05), white, bevel=0.008))
    for d in (-0.35, 0.4):
        items.append(box(place, (-1.33, d, 0.78), (0.06, 0.46, 0.42), white))
        items.append(box(place, (-1.37, d, 0.78), (0.04, 0.34, 0.3), pane, bevel=0.01, **light))
    for z in (0.25, 0.5, 0.75, 1.0, 1.25):
        for x in (-1.0, 1.0):
            items.append(box(place, (x, -0.905, z), (0.56, 0.015, 0.018), red_dark, bevel=0))
    # A weathercock on the ridge.
    items.append(rod([place(0, 0, 2.55), place(0, 0, 2.92)], 0.025, "#3a3038", voxel=0.012))
    items.append(oval(place, (0.06, 0, 3.0), (0.16, 0.035, 0.1), "#e8b23a"))
    items.append(oval(place, (-0.1, 0, 3.1), (0.07, 0.035, 0.07), "#e8b23a"))
    return items


def canopy(balls, color, voxel=0.045):
    return Blob([ball(center, radius, color) for center, radius in balls], voxel=voxel, smooth=3, bump=0.9, rough=0.85)


def arbol(night):
    place = HOME
    trunk = [place(0, 0, 0), place(0.04, 0, 0.6), place(-0.02, 0, 1.3)]
    items = [rod(trunk, [0.24, 0.17, 0.14], WOOD_DARK, voxel=0.03, bump=0.8),
             rod([place(0, 0, 0.9), place(-0.45, 0, 1.45)], 0.08, WOOD_DARK), rod([place(0, 0, 1.0), place(0.45, 0, 1.55)], 0.08, WOOD_DARK)]
    for x in (-0.22, 0.2):
        items.append(rod([place(0, 0, 0.2), place(x * 1.6, -0.1, 0.02)], [0.13, 0.06], WOOD_DARK))
    items.append(canopy([(place(0, 0, 2.15), 0.78), (place(-0.68, 0, 1.78), 0.55), (place(0.68, -0.05, 1.8), 0.56),
                         (place(-0.4, 0.1, 2.45), 0.5), (place(0.42, 0.1, 2.5), 0.52)], LEAF))
    items.append(canopy([(place(0.05, -0.45, 2.45), 0.45), (place(-0.5, -0.4, 1.95), 0.38), (place(0.52, -0.42, 2.0), 0.36),
                         (place(0.02, -0.55, 1.78), 0.36)], LEAF_LIGHT, voxel=0.035))
    return items


def manzana(night):
    items = [ball_of(0, 0, 0.3, 0.3, "#e3302a")]
    items.append(rod([HOME(0, 0, 0.55), HOME(0.04, 0, 0.74)], 0.04, WOOD_DARK, voxel=0.01))
    items.append(oval(HOME, (0.17, -0.03, 0.66), (0.15, 0.06, 0.08), "#7fd14f"))
    items.append(oval(HOME, (-0.11, -0.27, 0.41), (0.065, 0.03, 0.085), "#ff9d8f", rough=0.3))
    return items


def ball_of(x, d, z, radius, color):
    return oval(HOME, (x, d, z), (radius, radius, radius * 0.94), color, rough=0.3)


def abrevadero(level):
    """A wooden trough with an open front, so the water shows from the side: `level` from 0 to 4 quarters."""
    wood, deep, iron = "#c9894a", "#8a5a30", "#5c6370"
    items = [box(HOME, (0, 0.34, 0.5), (2.2, 0.1, 0.72), "#6b4426", bevel=0.02),
             box(HOME, (0, 0, 0.2), (2.2, 0.8, 0.14), deep, bevel=0.025)]
    for x in (-1.14, 1.14):
        items.append(box(HOME, (x, 0, 0.52), (0.16, 0.84, 0.84), wood, bevel=0.035))
        items.append(box(HOME, (x, -0.01, 0.74), (0.19, 0.88, 0.09), iron, bevel=0.01))
    for x in (-0.82, 0.82):
        items.append(box(HOME, (x, 0, 0.07), (0.22, 0.86, 0.14), deep, bevel=0.02))
    items.append(box(HOME, (0, -0.37, 0.31), (2.2, 0.09, 0.12), wood, bevel=0.02))
    if level:
        height = 0.15 * level
        items.append(box(HOME, (0, -0.02, 0.27 + height / 2), (2.13, 0.64, height), "#1f8fe0", bevel=0.012, rough=0.25))
        items.append(box(HOME, (0, -0.02, 0.27 + height), (2.13, 0.64, 0.045), "#bfeaff", bevel=0.008, rough=0.2))
    return items


def pine(x, d, size, color):
    place = Place(x, d)
    items = [Cone(place(0, 0, 0), 0.13 * size, 0.1 * size, 0.4 * size, WOOD_DARK)]
    for index, (radius, z, height) in enumerate(((0.68, 0.3, 0.72), (0.55, 0.72, 0.66), (0.42, 1.12, 0.6), (0.29, 1.48, 0.56))):
        items.append(Cone(place(0, 0, z * size), radius * size, 0.02, height * size, color if index % 2 == 0 else PINE_DARK,
                          bevel=0.07 * size))
    return items


def bosque(night):
    return pine(-0.72, 0.25, 0.9, PINE) + pine(0.75, 0.35, 0.95, PINE) + pine(0.05, -0.05, 1.2, "#378a52") + [
        canopy([(HOME(x, -0.5, 0.1), r)], LEAF, voxel=0.02) for x, r in ((-0.5, 0.2), (0.45, 0.17), (1.0, 0.13))]


def colmena(night):
    place = HOME
    items = [box(place, (0, 0, 0.42), (1.15, 0.8, 0.12), WOOD)]
    for x in (-0.45, 0.45):
        for d in (-0.28, 0.28):
            items.append(box(place, (x, d, 0.18), (0.1, 0.1, 0.38), WOOD_DARK))
    for index, radius in enumerate((0.55, 0.57, 0.52, 0.43, 0.3, 0.16)):
        z = 0.6 + index * 0.17
        items.append(oval(place, (0, 0, z), (radius, radius * 0.9, 0.13), STRAW if index % 2 == 0 else "#e3ad3c", rough=0.8))
    items.append(oval(place, (0, 0, 1.58), (0.08, 0.08, 0.09), STRAW_DARK))
    items.append(oval(place, (-0.06, -0.5, 0.72), (0.15, 0.08, 0.17), "#4a2c12", emit=0))
    items.append(box(place, (-0.06, -0.53, 0.56), (0.42, 0.18, 0.05), WOOD_LIGHT))
    return items


def caballete(night):
    place = Place(yaw=-12)
    items = [rod([place(-0.55, 0, 0), place(-0.08, 0.05, 1.75)], 0.045, WOOD_DARK),
             rod([place(0.55, 0, 0), place(0.08, 0.05, 1.75)], 0.045, WOOD_DARK),
             rod([place(0, 0.6, 0), place(0, 0.08, 1.6)], 0.045, WOOD_DARK),
             box(place, (0, -0.08, 0.6), (1.05, 0.16, 0.08), WOOD),
             box(place, (0, -0.07, 1.12), (1.0, 0.07, 0.94), "#fdfaf2", bevel=0.02)]
    # The canvas is blank: what a designer paints on it comes in the `lienzo` pictures.
    items.append(oval(place, (0.62, -0.28, 0.06), (0.26, 0.19, 0.035), WOOD_LIGHT))
    for index, color in enumerate(("#e0342f", "#2a6fd6", "#ffd23a", "#31a354", "#ffffff")):
        angle = index * 1.25
        items.append(oval(place, (0.62 + 0.15 * math.cos(angle), -0.28 + 0.1 * math.sin(angle), 0.1), (0.045, 0.045, 0.03), color, rough=0.25))
    items.append(Cone(place(-0.62, -0.2, 0), 0.14, 0.17, 0.26, "#5b8fd9"))
    for x, color in ((-0.68, "#e0342f"), (-0.6, "#ffd23a"), (-0.54, "#31a354")):
        items.append(rod([place(x, -0.2, 0.15), place(x + (x + 0.61) * 1.6, -0.2, 0.52)], 0.018, WOOD, voxel=0.01))
        items.append(oval(place, (x + (x + 0.61) * 1.7, -0.2, 0.55), (0.035, 0.035, 0.06), color))
    return items


def caseta(night):
    place = Place(yaw=30)
    wall, roof, trim = "#e2a55c", "#c0453a", "#fbf0da"
    items = [prism(place, [(-0.7, 0), (0.7, 0), (0.7, 0.85), (0, 1.42), (-0.7, 0.85)], -0.62, 0.62, wall)]
    for side in (-1, 1):
        angle = math.degrees(math.atan2(0.62, 0.82)) * side
        items.append(box(place, (0.42 * side, -0.03, 1.18), (1.08, 1.45, 0.11), roof, turn((0, 1, 0), angle), bevel=0.035))
        items.append(box(place, (0.42 * side, -0.77, 1.18), (1.1, 0.05, 0.14), trim, turn((0, 1, 0), angle), bevel=0.015))
    items.append(oval(place, (0, -0.63, 0.5), (0.34, 0.035, 0.36), "#4a2616"))
    items.append(box(place, (0, -0.63, 0.25), (0.68, 0.06, 0.5), "#4a2616", bevel=0.01, emit=0.6 if night else 0))
    for z in (0.22, 0.44, 0.66):
        items.append(box(place, (-0.705, 0, z), (0.015, 1.2, 0.016), WOOD_DARK, bevel=0))
    bone = Place(0.82, -0.75, yaw=-20)
    items.append(rod([bone(-0.2, 0, 0.08), bone(0.2, 0, 0.08)], 0.05, "#fffaf0", voxel=0.012))
    for x in (-0.22, 0.22):
        for d in (-0.055, 0.055):
            items.append(oval(bone, (x, d, 0.08), (0.075, 0.07, 0.07), "#fffaf0"))
    return items


# The four beds of the house, in two rows: the middle of each on the floor.
BEDS = ((-1.4, 0.85), (1.4, 0.85), (-1.4, -0.8), (1.4, -0.8))
# Where its door is, on the right wall.
DOOR = (2.95, -0.8)


def casa(night):
    """The house of the farmers, with no roof: four beds seen from above and a door on the right."""
    wall, trim, plank, seam = "#e9c58a", "#fbf0da", "#c98f55", "#a8713d"
    items = [Box((0, 0, 0.04), (5.9, 3.6, 0.08), plank, bevel=0.015)]
    for index in range(-7, 8):
        items.append(Box((index * 0.38, 0, 0.083), (0.02, 3.55, 0.008), seam, bevel=0))
    # The back and left walls stand tall; the front one is low, so nothing inside is hidden.
    for centre, size in (((0, 1.82, 0.55), (6.1, 0.16, 1.1)), ((-3.0, 0, 0.45), (0.16, 3.8, 0.9)),
                         ((0, -1.82, 0.14), (6.1, 0.16, 0.28)), ((3.0, 0.65, 0.3), (0.16, 2.3, 0.6)),
                         ((3.0, -1.6, 0.14), (0.16, 0.4, 0.28))):
        items.append(Box(centre, size, wall, bevel=0.025))
        items.append(Box((centre[0], centre[1], centre[2] + size[2] / 2), (size[0] + 0.04, size[1] + 0.04, 0.07), trim, bevel=0.02))
    pane = "#ffd66b" if night else "#8fc3e8"
    for x in (-1.4, 1.4):
        items.append(Box((x, 1.72, 0.72), (0.7, 0.05, 0.42), trim, bevel=0.015))
        items.append(Box((x, 1.69, 0.72), (0.58, 0.03, 0.32), pane, bevel=0.01, **({"emit": 2.4} if night else {})))
        items.append(Box((x, 1.66, 0.72), (0.05, 0.02, 0.34), trim, bevel=0.006))
    for x, y in BEDS:
        items.append(Box((x, y, 0.2), (2.34, 1.16, 0.2), WOOD_DARK, bevel=0.035))
        items.append(Box((x + 0.02, y, 0.34), (2.2, 1.04, 0.16), "#f6f1e6", bevel=0.06))
        items.append(Box((x - 1.19, y, 0.45), (0.12, 1.2, 0.62), WOOD, bevel=0.035))
        items.append(Box((x + 1.19, y, 0.3), (0.1, 1.2, 0.34), WOOD, bevel=0.03))
        items.append(Solid(ball((x - 0.76, y, 0.45), (0.3, 0.42, 0.09), "#ffffff"), rough=0.8))
        items.append(Box((x + 0.48, y, 0.43), (1.2, 1.07, 0.06), "#9db4d6", bevel=0.03))
    items.append(Box((0, 0.02, 0.095), (0.44, 2.2, 0.02), "#b8463d", bevel=0.01))
    items.append(Box((0, 1.5, 0.3), (0.42, 0.4, 0.42), WOOD, bevel=0.02))
    items.append(Solid(ball((0, 1.5, 0.64), (0.14, 0.14, 0.12), "#ffd66b"), rough=0.5, **({"emit": 3.0} if night else {})))
    return items


def house_picture(path, night, width=640):
    """The house from the camera of the beds. It says, in shares of the picture, where each mattress
    and the door fall and how wide the picture of a sleeper is: the mod draws them there."""
    view = lib.view_vector(0.0, lib.BED_ELEVATION)
    facing = view.to_track_quat("Z", "Y")
    right, up = facing @ Vector((1, 0, 0)), facing @ Vector((0, 1, 0))
    items = casa(night)
    lib.build(items)
    shadow_catcher(60)
    left, far, low, high = lib.extent(items, view)
    span, rise = far - left, high - low
    pad = 0.98
    height = round(width * rise / span)
    scale = span / pad
    centre = ((left + far) / 2, (low + high) / 2)
    lib.aim(view, centre[0], centre[1], scale)
    lib.render(path, width, height)
    clear_scene()
    soften_shadow(path)

    def share(point):
        tall = scale * height / width

        return (round(0.5 + (point.dot(right) - centre[0]) / scale, 3),
                round(0.5 - (point.dot(up) - centre[1]) / tall, 3))

    spots = [share(Vector((x, y, lib.MATTRESS + 0.12))) for x, y in BEDS]
    print("casa", "ratio", round(width / height, 3), "beds", spots,
          "door", share(Vector((DOOR[0] + 0.35, DOOR[1], 0))), "side", round(lib.BED_PICTURE / scale, 3), flush=True)


def huerto(night, stage):
    """A plot of the garden: tilled soil with room for whoever works it on the left, and on the right
    the carrot, from seeds (1) to ripe (4)."""
    # At night the ripe carrots keep a little light of their own, or they read as brown.
    glow = 0.3 if night else 0
    soil, ridge, wood = "#7a4f2e", "#8f5f38", "#a9743f"
    items = [box(HOME, (0, 0.0, 0.05), (3.6, 2.5, 0.1), soil) ]
    for d in (-0.85, -0.28, 0.28, 0.85):
        items.append(rod([HOME(-1.65, d, 0.11), HOME(1.65, d, 0.11)], 0.11, ridge))
    for d in (-1.32, 1.32):
        items.append(box(HOME, (0, d, 0.09), (3.84, 0.14, 0.18), wood))
    for x in (-1.85, 1.85):
        items.append(box(HOME, (x, 0, 0.09), (0.14, 2.5, 0.18), wood))
    cx = 0.75
    if stage == 1:
        items += [oval(HOME, (cx + dx, dd, 0.22), (0.09, 0.09, 0.07), "#f3d676")
                  for dx, dd in ((-0.45, -0.2), (-0.1, 0.15), (0.3, -0.1), (0.6, 0.25))]
    leaf = "#4f9a3a"
    if stage >= 2:
        reach = {2: 0.35, 3: 0.75, 4: 1.0}[stage]
        for dx in (-0.55, -0.18, 0.18, 0.55):
            tall = reach * (1.0 if stage < 4 else 0.85)
            items.append(rod([HOME(cx + dx, 0, 0.15), HOME(cx + dx * 1.15, -0.02, 0.15 + 0.95 * tall)], 0.07 * reach + 0.02, leaf))
            items.append(rod([HOME(cx + dx, 0, 0.15), HOME(cx + dx - 0.2 * reach, 0.05, 0.15 + 0.72 * tall)], 0.05 * reach + 0.015, "#63b348"))
    if stage == 3:
        items.append(oval(HOME, (cx, -0.3, 0.2), (0.2, 0.2, 0.14), "#f08a24", emit=glow))
    if stage == 4:
        for dx in (-0.45, 0.05, 0.55):
            items.append(oval(HOME, (cx + dx, -0.4, 0.3), (0.23, 0.23, 0.3), "#f08a24", emit=glow))
    return items


def bale(x, d, z, yaw, seed):
    place = Place(x, d, z, yaw)
    items = [box(place, (0, 0, 0.27), (1.0, 0.62, 0.54), STRAW, bevel=0.13, rough=0.95)]
    for offset in (-0.25, 0.25):
        items.append(box(place, (offset, 0, 0.27), (0.07, 0.655, 0.575), "#a4572f", bevel=0.04))
    rng = random.Random(seed)
    for _ in range(46):
        px, pz = rng.uniform(-0.46, 0.46), rng.uniform(0.06, 0.5)
        items.append(oval(place, (px, -0.313, pz), (0.075, 0.008, 0.008), STRAW_DARK if rng.random() < 0.6 else "#f8db85",
                          turn((0, 1, 0), rng.uniform(-35, 35))))
        items.append(oval(place, (px, rng.uniform(-0.25, 0.25), 0.545), (0.075, 0.008, 0.008), "#f8db85",
                          turn((0, 0, 1), rng.uniform(-90, 90))))
    return items


def paja(night):
    items = bale(-0.58, 0, 0, 14, 1) + bale(0.55, 0.05, 0, -10, 2) + bale(-0.03, 0.08, 0.55, 4, 3)
    rng = random.Random(4)
    for _ in range(40):
        items.append(oval(HOME, (rng.uniform(-1.15, 1.15), rng.uniform(-0.75, -0.4), 0.02), (0.13, 0.012, 0.012), STRAW,
                          turn((0, 0, 1), rng.uniform(-70, 70))))
    # A pitchfork leaning on the stack.
    items.append(rod([HOME(1.3, -0.2, 0), HOME(0.82, 0.05, 1.35)], 0.032, WOOD))
    for offset in (-0.1, 0, 0.1):
        items.append(rod([HOME(0.82 + offset, 0.05, 1.33), HOME(0.74 + offset * 1.1, 0.07, 1.65)], 0.02, "#9aa4b2", voxel=0.01))
    items.append(rod([HOME(0.71, 0.05, 1.34), HOME(0.93, 0.05, 1.34)], 0.025, "#9aa4b2", voxel=0.01))
    return items


def papeles(night):
    place = Place(yaw=8)
    items = []
    # The blackboard behind the table.
    board = Place(-0.3, 0.55, yaw=14)
    for x in (-0.72, 0.72):
        items.append(box(board, (x, 0, 0.75), (0.09, 0.09, 1.5), WOOD_DARK))
    items.append(box(board, (0, -0.02, 1.18), (1.55, 0.08, 0.98), WOOD))
    items.append(box(board, (0, -0.07, 1.18), (1.4, 0.03, 0.84), "#2f5a48", bevel=0.005))
    chalk = "#f2f4ee"
    for x, z, width in ((-0.3, 1.45, 0.55), (-0.38, 1.28, 0.4), (-0.34, 1.11, 0.48)):
        items.append(box(board, (x, -0.09, z), (width, 0.012, 0.035), chalk, bevel=0.004, emit=0.25))
    for angle in (45, -45):
        items.append(box(board, (0.38, -0.09, 1.3), (0.28, 0.012, 0.04), "#ffd96b", turn((0, 1, 0), angle), bevel=0.004, emit=0.25))
    items.append(box(place, (0.15, -0.2, 0.62), (1.35, 0.78, 0.11), WOOD_LIGHT))
    for x in (-0.43, 0.73):
        for d in (-0.5, 0.1):
            items.append(box(place, (x, d, 0.29), (0.11, 0.11, 0.58), WOOD_DARK))
    for index in range(6):
        items.append(box(place, (-0.2 + 0.012 * (index % 2), -0.18, 0.7 + index * 0.045), (0.4, 0.48, 0.035), "#fdfaf2",
                         turn((0, 0, 1), 7 * (index % 3) - 7), bevel=0.006))
    items.append(box(place, (0.3, -0.3, 0.685), (0.34, 0.45, 0.015), "#fdfaf2", turn((0, 0, 1), -18), bevel=0.003))
    for d in (-0.4, -0.32, -0.24):
        items.append(box(place, (0.3, d, 0.697), (0.23, 0.022, 0.004), "#5b6b8c", turn((0, 0, 1), -18), bevel=0))
    items.append(Cone(place(0.62, -0.1, 0.675), 0.085, 0.095, 0.18, "#2a6fd6"))
    for x, color in ((0.59, "#ffd23a"), (0.66, "#e0342f")):
        items.append(rod([place(x, -0.1, 0.8), place(x + (x - 0.62) * 2, -0.1, 1.08)], 0.018, color, voxel=0.01))
    return items


def flores(night):
    rng = random.Random(11)
    items = []
    colors = ["#ff6f9c", "#ffd23a", "#ffffff", "#b07cf0", "#ff8a3a"]
    spots = [(-1.2, 0.1), (-0.85, -0.35), (-0.5, 0.25), (-0.15, -0.2), (0.2, 0.3), (0.5, -0.35), (0.85, 0.1), (1.2, -0.2), (-0.35, -0.55), (0.75, 0.5)]
    for index, (x, d) in enumerate(spots):
        height = rng.uniform(0.28, 0.46)
        color = colors[index % len(colors)]
        top = HOME(x, d, height)
        items.append(rod([HOME(x, d, 0), top], 0.022, "#3f8f3a", voxel=0.011))
        for angle in range(0, 360, 72):
            a = math.radians(angle)
            items.append(Solid(ball(top + RIGHT * 0.085 * math.cos(a) + AWAY * 0.085 * math.sin(a), (0.08, 0.08, 0.035), color,
                                    ALIGN), rough=0.5, emit=0.12 if night else 0))
        items.append(Solid(ball(top + Vector((0, 0, 0.035)), 0.052, "#f29b23" if color != "#ffd23a" else "#8a4b1c")))
        for side in (-1, 1):
            items.append(oval(HOME, (x + 0.09 * side, d, 0.08), (0.11, 0.05, 0.02), LEAF, turn((0, 1, 0), -28 * side)))
    return items


def huellas(night):
    items = []
    color = "#6e4f30"
    for index, (x, d) in enumerate(((-1.5, -0.3), (-0.85, 0.25), (-0.15, -0.2), (0.55, 0.35), (1.25, -0.1))):
        place = Place(x, d, yaw=-70 + (index % 2) * 8)
        items.append(oval(place, (0, -0.06, 0), (0.17, 0.15, 0.02), color, rough=1))
        for px, pd in ((-0.17, 0.1), (-0.06, 0.19), (0.07, 0.19), (0.18, 0.1)):
            items.append(oval(place, (px, pd, 0), (0.058, 0.075, 0.02), color, rough=1))
    return items


def agujero(night):
    """A freshly dug hole: dark mouth, rim of earth and the pile thrown to one side."""
    rng = random.Random(7)
    items = [oval(HOME, (0, 0, 0), (0.62, 0.46, 0.025), "#3a2416", rough=1)]
    for index in range(16):
        angle = math.tau * index / 16
        size = rng.uniform(0.13, 0.18)
        items.append(oval(HOME, (0.66 * math.cos(angle), 0.5 * math.sin(angle), 0.03), (size, size, size * 0.6), "#8a5a34", rough=0.95))
    items.append(Cone(HOME(0.98, 0.12, 0), 0.5, 0.06, 0.48, "#94633a"))
    for x, d, size in ((0.8, -0.35, 0.14), (1.3, -0.15, 0.12), (1.45, 0.3, 0.09), (-0.9, -0.3, 0.09)):
        items.append(oval(HOME, (x, d, size * 0.5), (size, size, size * 0.7), "#7a4d2c", rough=0.95))
    return items


def hueso(night):
    color = "#efe3c4"
    place = Place(yaw=-28)
    items = [rod([place(-0.55, 0, 0.22), place(0.55, 0, 0.22)], 0.19, color)]
    for x in (-0.62, 0.62):
        for d in (-0.23, 0.23):
            items.append(oval(place, (x, d, 0.24), (0.27, 0.25, 0.24), color, rough=0.5))
    return items


POND_X, POND_Z = 3.8, 2.0 / SLOPE


def estanque(night):
    """Sized like the zones of the mod: water at 0.45 x 0.42 of the picture, shore at its edge."""
    water = "#2f86c8" if not night else "#24508c"
    rng = random.Random(3)
    squash = (1.0, POND_Z / POND_X)
    items = [Cone(HOME(0, 0, -0.02), POND_X * 0.985, POND_X * 0.97, 0.05, "#d9bd84", squash, ALIGN, rough=0.95, sides=96),
             Cone(HOME(0, 0, 0.02), POND_X * 0.9, POND_X * 0.89, 0.035, "#7fd2e8" if not night else "#4a7fb8", squash, ALIGN, rough=0.3, sides=96),
             Cone(HOME(0, 0, 0.045), POND_X * 0.86, POND_X * 0.855, 0.02, water, squash, ALIGN, rough=0.12, sides=96)]
    for index in range(30):
        angle = math.tau * index / 30 + rng.uniform(-0.05, 0.05)
        if 3.6 < angle < 5.9 and index % 2:
            continue
        size = rng.uniform(0.11, 0.23)
        color = ("#a9a9ae", "#c4bfb5", "#8f929c")[index % 3]
        items.append(Solid(ball(HOME(POND_X * 0.92 * math.cos(angle), POND_Z * 0.92 * math.sin(angle), 0.03),
                                (size * 1.2, size, size * 0.62), color, ALIGN), rough=0.8))
    for x, d, spin in ((-2.2, -1.6, 20), (2.4, 0.9, 150), (0.6, -3.2, 70)):
        items.append(Cone(HOME(x, d, 0.075), 0.34, 0.33, 0.025, "#4fa83f", (1, 1.3), ALIGN, sides=24))
    for angle in range(0, 360, 60):
        a = math.radians(angle)
        items.append(oval(HOME, (2.4 + 0.1 * math.cos(a), 0.9 + 0.1 * math.sin(a), 0.16), (0.12, 0.12, 0.05), "#ff9ec2"))
    items.append(oval(HOME, (2.4, 0.9, 0.2), (0.07, 0.07, 0.05), "#ffd23a"))
    for x, d, length in ((-1.4, 1.6, 0.8), (1.3, -1.3, 0.55), (-0.3, -2.2, 0.45), (1.9, 2.4, 0.6), (-2.6, 0.5, 0.4)):
        items.append(oval(HOME, (x, d, 0.072), (length / 2.6, 0.04, 0.006), "#bfe6fa", emit=0.15 if not night else 0.15))
    for base_x, base_d in ((-3.3, 1.7), (-2.85, 2.4), (3.25, 1.8)):
        for _ in range(5):
            x, d = base_x + rng.uniform(-0.3, 0.3), base_d + rng.uniform(-0.4, 0.4)
            height = rng.uniform(0.55, 0.95)
            items.append(rod([HOME(x, d, 0), HOME(x + rng.uniform(-0.1, 0.1), d, height)], 0.026, "#4f9a3a", voxel=0.013))
            if rng.random() < 0.55:
                items.append(oval(HOME, (x, d, height * 0.92), (0.065, 0.065, 0.17), "#8a552e"))
    return items


def fence_piece(x, place_d=0.0, post=True):
    place = Place(x, place_d)
    items = []
    if post:
        items.append(box(place, (0, 0, 0.42), (0.2, 0.2, 0.84), WOOD, bevel=0.05))
        items.append(oval(place, (0, 0, 0.86), (0.13, 0.13, 0.08), WOOD_LIGHT))
    return items


def valla(night):
    """A tile that repeats: 9.6 by 1, posts evenly apart and rails running past both ends."""
    items = []
    for index in range(-1, 10):
        items += fence_piece(-4.8 + 0.6 + index * 1.2)
    for z in (0.3, 0.62):
        items.append(box(HOME, (0, 0.02, z), (13.0, 0.09, 0.13), WOOD_LIGHT, bevel=0.03))
    return items


def puerta(night, is_open):
    items = fence_piece(-1.75) + fence_piece(1.75)
    for x in (-1.75, 1.75):
        items.append(box(HOME, (x, 0, 0.6), (0.24, 0.24, 1.2), WOOD_DARK, bevel=0.06))
        items.append(oval(HOME, (x, 0, 1.24), (0.17, 0.17, 0.1), WOOD_LIGHT))
    place = Place(1.66, -0.02, yaw=-68 if is_open else 0) if is_open else Place(1.66, -0.02)
    place = Place(1.66, -0.02, yaw=68 if is_open else 0)
    for z in (0.22, 0.52, 0.82):
        items.append(box(place, (-1.66, 0, z), (3.18, 0.09, 0.14), "#c98d4c", bevel=0.03))
    for x in (-3.18, -1.66, -0.14):
        items.append(box(place, (x, -0.02, 0.52), (0.14, 0.1, 0.84), "#c98d4c", bevel=0.03))
    items.append(box(place, (-1.66, -0.07, 0.52), (3.1, 0.05, 0.11), WOOD_DARK, turn((0, 1, 0), 11), bevel=0.015))
    return items


def poste(night):
    items = [box(HOME, (0, 0, 0.45), (0.22, 0.22, 0.9), WOOD, bevel=0.05), oval(HOME, (0, 0, 0.93), (0.15, 0.15, 0.09), WOOD_LIGHT)]
    for z in (0.34, 0.66):
        items.append(box(HOME, (0.0, 0.5, z), (0.09, 1.3, 0.12), WOOD_LIGHT, bevel=0.025))
    return items


def astro(night):
    if night:
        return [Blob([ball(HOME(0, 0, 1), 0.9, "#f4f1d0")], voxel=0.04, emit=0.75),
                [oval(HOME, (x, -0.86 + abs(x) * 0.25, z), (r, 0.06, r), "#d8d4ac", emit=0.6)
                 for x, z, r in ((-0.3, 1.3, 0.18), (0.28, 0.78, 0.13), (-0.12, 0.55, 0.09))]]
    rays = []
    for angle in range(0, 360, 45):
        a = math.radians(angle)
        rays.append(Solid(ball(HOME(1.18 * math.cos(a), 0, 1 + 1.18 * math.sin(a)), (0.26, 0.09, 0.09), "#ffd23a",
                               ALIGN @ turn((0, 1, 0), -angle)), emit=0.55))
    return [Solid(ball(HOME(0, 0, 1), 0.78, "#ffd83f"), emit=0.6), rays]


def nube(night):
    if night:
        items = []
        for x, z, r in ((-1.6, 0.7, 0.11), (-0.5, 1.2, 0.07), (0.4, 0.35, 0.09), (1.2, 1.0, 0.12), (1.9, 0.2, 0.06), (-1.0, 0.1, 0.05)):
            for spin in (0, 90):
                items.append(oval(HOME, (x, 0, z), (r * 1.5, r * 0.3, r * 0.3), "#fff6c8", turn((0, 1, 0), spin), emit=1.6))
        return items
    return [Blob([ball(HOME(x, 0, z), r, "#ffffff") for x, z, r in
                  ((-1.1, 0.45, 0.45), (-0.45, 0.72, 0.65), (0.35, 0.65, 0.58), (1.05, 0.45, 0.42), (0, 0.4, 0.5))], voxel=0.05, emit=0.18)]


def shadow_catcher(size):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, -0.002))
    plane = bpy.context.object
    plane.is_shadow_catcher = True
    return plane


def clear_scene():
    for item in list(bpy.context.scene.collection.objects):
        if item.type == "MESH":
            mesh = item.data
            bpy.data.objects.remove(item)
            bpy.data.meshes.remove(mesh)


def fitted(items, path, width, height, grounded=True, pad=0.97):
    """The prop as large as the picture allows, standing on its lower edge."""
    lib.build(items)
    if grounded:
        shadow_catcher(60)
    left, right, low, high = lib.extent(items, VIEW)
    per_unit = min(width * pad / (right - left), height * pad / (high - low))
    lib.aim(VIEW, (left + right) / 2, low + (height / per_unit) * 0.5 - (1 - pad) * (height / per_unit) * 0.5,
            max(width, height) / per_unit)
    lib.render(path, width, height)
    clear_scene()
    if grounded:
        soften_shadow(path)


def soften_shadow(path):
    """The catcher also greys the whole picture a little: drop that and keep only the shadow itself."""
    pixels = lib.read_pixels(path)
    alpha = pixels[..., 3]
    veil = max(float(numpy.percentile(alpha[[0, -1], :], 98)), float(numpy.percentile(alpha[:, [0, -1]], 98))) + 0.02
    shadow = (pixels[..., :3].max(axis=2) < 0.06) & (alpha < 0.9)
    pixels[..., 3] = numpy.where(shadow, numpy.clip((alpha - veil) / (1 - veil), 0, 1) * 0.85, alpha)
    lib.write_pixels(path, pixels)


def framed(items, path, width, height, across, low):
    """A tile: exactly `across` units wide, its lower edge at `low` on the picture plane."""
    lib.build(items)
    per_unit = width / across
    lib.aim(VIEW, 0, low + height / per_unit / 2, max(width, height) / per_unit)
    lib.render(path, width, height)
    clear_scene()


# name: (model, width, height) with the proportions of its box in the mod
PROPS = {
    "granero": (granero, 432, 360), "arbol": (arbol, 320, 400), "colmena": (colmena, 187, 220),
    "caballete": (caballete, 176, 220), "caseta": (caseta, 242, 220), "bosque": (bosque, 286, 220),
    "paja": (paja, 308, 220), "papeles": (papeles, 242, 220), "flores": (flores, 256, 128), "huellas": (huellas, 384, 128),
    "astro": (astro, 128, 128), "nube": (nube, 256, 128), "poste": (poste, 40, 80),
    "agujero": (agujero, 128, 80), "hueso": (hueso, 64, 40), "manzana": (manzana, 64, 64),
}
FLOATING = {"astro", "nube"}


def ground(path, night):
    """Grass that repeats in both directions: everything near an edge is drawn again on the opposite one."""
    # A big tile, so that few copies meet on screen.
    width, height = 1024, 768
    across = width / 38.4
    deep = height / 38.4 / SLOPE
    share = width * height / (384 * 384)
    rng = random.Random(21)
    items = [Box(HOME(0, 0, -0.5), (60, 140, 1), "#6aa33c", ALIGN, bevel=0)]

    def wrapped(x, d, make):
        for dx in (-across, 0, across):
            for dd in (-deep, 0, deep):
                if abs(x + dx) < across / 2 + 1.8 and abs(d + dd) < deep / 2 + 2.6:
                    make(x + dx, d + dd)

    def spot():
        return rng.uniform(-across / 2, across / 2), rng.uniform(-deep / 2, deep / 2)

    for index in range(round(46 * share)):
        x, d = spot()
        rx, rd = rng.uniform(0.6, 1.5), rng.uniform(0.9, 2.0)
        color = "#70aa40" if index % 2 else "#639a37"
        wrapped(x, d, lambda px, pd: items.append(Solid(ball(HOME(px, pd, -0.028 - 0.0001 * index), (rx, rd, 0.034), color, ALIGN), rough=1)))
    for _ in range(round(230 * share)):
        x, d = spot()
        blades = [(rng.uniform(-0.09, 0.09), rng.uniform(-0.09, 0.09), rng.uniform(0.11, 0.24)) for _ in range(4)]
        color = rng.choice(("#4f8a2c", "#5b9933", "#7fb94a"))
        wrapped(x, d, lambda px, pd: items.extend(
            Cone(HOME(px + a, pd + b, -0.01), 0.045, 0.002, h, color, turn=turn((0, 1, 0), a * 220), sides=6, bevel=0, rough=1)
            for a, b, h in blades))
    for index in range(round(30 * share)):
        x, d = spot()
        color = ("#ffffff", "#ffe066", "#ffb0cf")[index % 3]

        def daisy(px, pd):
            for angle in range(0, 360, 72):
                a = math.radians(angle)
                items.append(Solid(ball(HOME(px + 0.07 * math.cos(a), pd + 0.11 * math.sin(a), 0.06), (0.06, 0.085, 0.02), color, ALIGN), rough=1))
            items.append(Solid(ball(HOME(px, pd, 0.075), (0.045, 0.06, 0.03), "#f2a51e", ALIGN), rough=1))

        wrapped(x, d, daisy)
    for _ in range(round(18 * share)):
        x, d = spot()
        size = rng.uniform(0.07, 0.15)
        wrapped(x, d, lambda px, pd: items.append(Solid(ball(HOME(px, pd, 0.0), (size, size * 1.2, size * 0.6), "#b9bcae", ALIGN), rough=0.9)))
    scene = bpy.context.scene
    scene.render.film_transparent = False
    framed(items, path, width, height, across, -height / 38.4 / 2)
    scene.render.film_transparent = True


def hills(path, night):
    """Far hills with small trees, repeating sideways; the sky behind is left transparent."""
    across = 24.0
    rng = random.Random(5)
    items = []
    for layer, (color, d, base, count, width, height) in enumerate((
            ("#80b475", 6.0, 0.0, 5, 5.0, 1.85), ("#5b9641", 2.0, -0.3, 6, 3.6, 1.45))):
        for index in range(count):
            x = -across / 2 + across * (index + 0.5 * layer + rng.uniform(-0.15, 0.15)) / count
            rx, rz = width * rng.uniform(0.75, 1.1), height * rng.uniform(0.7, 1.05)
            trees = [(rng.uniform(-rx * 0.6, rx * 0.6), rng.uniform(0.3, 0.55)) for _ in range(3)] if layer else []
            for shift in (-across, 0, across):
                if abs(x + shift) - rx > across / 2:
                    continue
                items.append(Solid(ball(HOME(x + shift, d + index * 0.01, base), (rx, 1.0, rz), color, ALIGN), rough=1))
                for offset, size in trees:
                    top = base + rz * math.sqrt(max(0, 1 - (offset / rx) ** 2))
                    items.append(Cone(HOME(x + shift + offset, d - 1.0, top - 0.25), size * 0.6, 0.02, size * 1.9, "#2f6e3c", sides=16))
    framed(items, path, 1024, 192, across, -0.25 + 6.0 * 0.0)


def oval_picture(path, width, height, color, ring, strength):
    """A soft oval painted directly: the shadow under an animal and the water around a swimmer."""
    y, x = numpy.mgrid[0:height, 0:width].astype(numpy.float32)
    reach = numpy.hypot((x + 0.5) / width * 2 - 1, (y + 0.5) / height * 2 - 1)
    edge = 2.5 / height
    pixels = numpy.zeros((height, width, 4), dtype=numpy.float32)
    pixels[..., :3] = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    if ring is None:
        pixels[..., 3] = numpy.clip(1 - reach, 0, 1) ** 0.7 * strength
    else:
        # Water at the bottom, fading towards the top where it meets the animal, with a ring of foam.
        lower = numpy.clip(y / height * 2.2 - 0.6, 0, 1)
        pixels[..., 3] = numpy.clip((1 - reach) / (edge * 4), 0, 1) * lower * strength
        foam = numpy.clip(1 - numpy.abs(reach - 0.88) / 0.1, 0, 1) * (0.25 + 0.75 * lower)
        mix = foam[..., None]
        pixels[..., :3] = pixels[..., :3] * (1 - mix) + numpy.array([int(ring[i:i + 2], 16) / 255 for i in (1, 3, 5)]) * mix
        pixels[..., 3] = numpy.maximum(pixels[..., 3], foam * 0.85)
    lib.write_pixels(path, pixels)


def render_all(folder, only=None):
    os.makedirs(folder, exist_ok=True)

    def wanted(name):
        return only is None or name in only

    for night, suffix in ((False, "dia"), (True, "noche")):
        lib.setup(64, night)

        def path(name):
            return os.path.join(folder, f"{name}-{suffix}.png")

        for name, (model, width, height) in PROPS.items():
            if wanted(name):
                fitted(model(night), path(name), width, height, grounded=name not in FLOATING)
                if name in ("agujero", "hueso"):
                    clear_border(path(name))
                if name == "agujero":
                    # Its pile of earth goes on the side away from the digger: one picture for each way it faces.
                    lib.write_pixels(path("agujero-izq"), lib.read_pixels(path(name))[:, ::-1, :])
                print("prop", name, suffix, flush=True)
        if wanted("huerto"):
            for stage in range(5):
                fitted(huerto(night, stage), os.path.join(folder, f"huerto-{stage}-{'noche' if night else 'dia'}.png"),
                       240, 96)
        if wanted("casa"):
            house_picture(path("casa"), night)
        if wanted("abrevadero"):
            troughs(path, night)
        if wanted("sombra"):
            oval_picture(path("sombra"), 96, 24, "#000000", None, 0.42)
        if wanted("onda"):
            oval_picture(path("onda"), 160, 48, "#2c4a8c" if night else "#62aee8", "#9cb8e8" if night else "#f0fbff", 0.95)
        if wanted("estanque"):
            framed_pond(path("estanque"), night)
        if wanted("valla"):
            framed(valla(night), path("valla"), 576, 60, 9.6, -0.1)
        for name, is_open in (("puerta-cerrada", False), ("puerta-abierta", True)):
            if wanted("puerta"):
                fitted(puerta(night, is_open), path(name), 192, 112, pad=0.98)
        if wanted("suelo"):
            ground(path("suelo"), night)
        if wanted("lomas"):
            hills(path("lomas"), night)


def troughs(path, night):
    """The five levels of the trough, framed alike: the full one is the tallest."""
    width, height = 192, 112
    lib.build(abrevadero(4))
    left, right, low, high = lib.extent(abrevadero(4), VIEW)
    clear_scene()
    per_unit = min(width * 0.95 / (right - left), height * 0.95 / (high - low))
    tall = height / per_unit
    for level in range(5):
        lib.build(abrevadero(level))
        shadow_catcher(60)
        lib.aim(VIEW, (left + right) / 2, low + tall * 0.475, max(width, height) / per_unit)
        lib.render(path(f"abrevadero-{level}"), width, height)
        clear_scene()
        soften_shadow(path(f"abrevadero-{level}"))


def clear_border(path):
    """Herdr samples a little past the edge of a picture: an empty frame of two pixels avoids faint lines."""
    pixels = lib.read_pixels(path)
    pixels[[0, 1, -2, -1], :, 3] = 0
    pixels[:, [0, 1, -2, -1], 3] = 0
    lib.write_pixels(path, pixels)


def framed_pond(path, night):
    """The picture is the shore ellipse of the mod: 7.6 units wide, 4 tall; reeds stay inside."""
    framed(estanque(night), path, 608, 320, POND_X * 2, -2.0)
    clear_border(path)
