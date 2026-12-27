"""What each animal piles up with its work, in three sizes, and the silo with the total.

Every level of a product is framed like its third one, so the pile grows on screen. The painting of the
peacock is framed like the easel: drawn in the same box as `caballete`, it covers its canvas.
"""
import math
import os
import random

import lib
from lib import Blob, Box, Cone, Solid, ball, limb

import escenario
from escenario import HOME, Place, box, oval, prism, rod

WOOD, WOOD_DARK = "#c9894a", "#8a5a30"
LEVELS = (1, 2, 3)
SIZE = 96


def cylinder(x, d, z, radius, height, color, top=None, **options):
    top = radius if top is None else top
    return Cone(HOME(x, d, z), radius, top, height, color, **options)


# Positions of a pile of one, three or six, each piece resting on the ones under it.
PILES = {
    1: ((0, 0, 0),),
    3: ((-0.31, 0.05, 0), (0.31, 0.05, 0), (0, 0.04, 1)),
    6: ((-0.62, 0.05, 0), (0.62, 0.05, 0), (0, 0, 0), (-0.31, 0.05, 1), (0.31, 0.05, 1), (0, 0.05, 2)),
}
# How much bigger than at level 3 the small piles may be drawn, so they read at 36 px.
ZOOM = {1: 2.0, 2: 1.4, 3: 1.0}


def heap(piece, count, step=1.0, rise=0.62):
    items = []
    for index, (x, d, floor) in enumerate(PILES[count]):
        items += piece(x * step, d - index * 0.002, floor * rise, index)
    return items


def jar(x, d, z, index):
    return [cylinder(x, d, z, 0.27, 0.46, "#f6a91c", rough=0.18),
            cylinder(x, d, z + 0.46, 0.21, 0.07, "#ffd566", rough=0.2),
            cylinder(x, d, z + 0.52, 0.24, 0.1, "#d8473b"),
            box(HOME, (x, d - 0.26, z + 0.22), (0.26, 0.05, 0.2), "#fff6e0")]


def bone(x, d, z, index):
    place = Place(x, d, yaw=(-14, 12, -6, 18, -20, 4)[index])
    items = [rod([place(-0.24, 0, z + 0.13), place(0.24, 0, z + 0.13)], 0.1, "#efe3c4")]
    for end in (-0.28, 0.28):
        for side in (-0.1, 0.1):
            items.append(oval(place, (end, side, z + 0.14), (0.13, 0.12, 0.12), "#efe3c4", rough=0.5))
    return items


def acorn(x, d, z, index):
    return [oval(HOME, (x, d, z + 0.24), (0.22, 0.21, 0.26), "#c98a3c", rough=0.35),
            oval(HOME, (x, d, z + 0.43), (0.26, 0.25, 0.13), "#6b431f", rough=0.9),
            rod([HOME(x, d, z + 0.52), HOME(x + 0.05, d, z + 0.66)], 0.04, "#6b431f", voxel=0.01)]


def shell(x, d, z, index):
    color, deep = ("#ffd9b8", "#e99a78") if index % 2 == 0 else ("#ffc4cc", "#e07f92")
    items = [oval(HOME, (x, d, z + 0.08), (0.14, 0.12, 0.09), deep)]
    for rib in range(7):
        angle = math.radians(30 + rib * 20)
        items.append(rod([HOME(x, d - 0.03, z + 0.08), HOME(x + 0.3 * math.cos(angle), d, z + 0.08 + 0.4 * math.sin(angle))],
                         0.062, color if rib % 2 else deep, voxel=0.012))
    return items


def parchment(x, d, z):
    """An open parchment standing: rolled at both ends, written, with its wax seal."""
    paper, roll, ink, wax = "#f3dfae", "#d3ad6c", "#5a3a22", "#c4282c"
    items = [box(HOME, (x, d, z + 0.46), (0.56, 0.035, 0.66), paper, bevel=0.008)]
    for height in (0.1, 0.82):
        items.append(rod([HOME(x - 0.34, d - 0.03, z + height), HOME(x + 0.34, d - 0.03, z + height)], 0.092, roll, voxel=0.012))
        for side in (-0.36, 0.36):
            items.append(oval(HOME, (x + side, d - 0.03, z + height), (0.03, 0.055, 0.055), ink))
    for line, width in enumerate((0.38, 0.42, 0.3)):
        items.append(box(HOME, (x - (0.42 - width) / 2, d - 0.03, z + 0.65 - line * 0.13), (width, 0.012, 0.05), ink, bevel=0.003))
    for lean in (-0.07, 0.07):
        items.append(rod([HOME(x + 0.13, d - 0.055, z + 0.29), HOME(x + 0.13 + lean, d - 0.06, z + 0.13)], 0.03, wax, voxel=0.008))
    items.append(oval(HOME, (x + 0.13, d - 0.065, z + 0.29), (0.11, 0.04, 0.11), wax, rough=0.3))
    return items


def scrolls(level):
    places = {
        1: ((0, 0, 0),),
        2: ((-0.46, 0.3, 0.42), (0.46, 0.3, 0.42), (0, -0.1, 0)),
        3: ((-0.78, 0.62, 0.58), (0, 0.66, 0.92), (0.78, 0.62, 0.58), (-0.42, 0, 0), (0.42, -0.02, 0)),
    }[level]
    return [item for place in places for item in parchment(*place)]


def books(count):
    rng = random.Random(5)
    colors = ("#d8473b", "#2a6fd6", "#31a354", "#f29b23", "#8b5fc4", "#1f9fb0")
    items = []
    for index in range(count):
        column = 0 if count < 4 else (-0.42 if index < 3 else 0.42)
        floor = index % 3 if count >= 4 else index
        place = Place(column + rng.uniform(-0.04, 0.04), 0, yaw=rng.uniform(-9, 9))
        z = 0.1 + floor * 0.2
        items.append(box(place, (0, 0, z), (0.72, 0.5, 0.18), colors[index], bevel=0.02))
        items.append(box(place, (0.03, -0.012, z), (0.7, 0.5, 0.11), "#fbf6e6", bevel=0.008))
    return items


def basket(x, d, filled):
    items = [cylinder(x, d, 0, 0.36, 0.4, "#b9773a", top=0.48)]
    for z in (0.1, 0.23, 0.36):
        radius = 0.38 + z * 0.3
        items.append(Blob([limb([HOME(x + radius * math.cos(math.tau * i / 14), d + radius * math.sin(math.tau * i / 14), z)
                                 for i in range(15)], 0.028, WOOD_DARK)], voxel=0.012, smooth=1))
    vegetables = (("#e0342f", -0.22, 0.02), ("#59b13c", 0.2, 0.08), ("#f28a1c", 0.02, -0.18), ("#8b5fc4", -0.04, 0.2),
                  ("#ffd23a", 0.26, -0.12), ("#e0342f", -0.2, -0.16), ("#59b13c", -0.06, 0.0), ("#f28a1c", 0.14, -0.02))
    for index, (color, f, side) in enumerate(vegetables[:filled]):
        items.append(oval(HOME, (x + f, d + side, 0.47 + (0.14 if index > 5 else 0)), (0.17, 0.16, 0.15), color, rough=0.45))
    return items


def vegetables(level):
    if level == 1:
        return basket(0, 0, 2)
    if level == 2:
        return basket(0, 0, 6)
    return basket(-0.4, 0.1, 8) + basket(0.55, -0.15, 8)


def fence(level):
    """A panel of fence that gets stronger: more rails, then iron braces, stone footing and a shield."""
    items = []
    for x in (-0.62, 0, 0.62):
        items.append(cylinder(x, 0, 0, 0.1, 0.9, WOOD_DARK))
        items.append(oval(HOME, (x, 0, 0.92), (0.11, 0.11, 0.08), WOOD))
    for z in (0.36, 0.7)[:1 if level == 1 else 2]:
        items.append(box(HOME, (0, -0.1, z), (1.5, 0.08, 0.14), WOOD, bevel=0.015))
    if level == 3:
        for x in (-0.66, -0.33, 0, 0.33, 0.66):
            items.append(oval(HOME, (x, -0.2, 0.1), (0.19, 0.14, 0.13), "#9aa0ab", rough=0.9))
        for a, b in ((-0.6, -0.03), (0.6, 0.03)):
            items.append(rod([HOME(a, -0.16, 0.36), HOME(b, -0.16, 0.7)], 0.04, "#5c6370", voxel=0.01))
        items.append(prism(HOME, [(-0.25, 0.86), (0.25, 0.86), (0.25, 0.55), (0, 0.3), (-0.25, 0.55)], -0.27, -0.2, "#2a6fd6"))
        items.append(oval(HOME, (0, -0.28, 0.65), (0.09, 0.02, 0.09), "#ffd23a"))
    return items


def bale(x, d, z, index):
    place = Place(x, d, yaw=(-6, 7, 4, -4, 8, -8)[index])
    items = [box(place, (0, 0, z * 0.68 + 0.22), (0.58, 0.46, 0.42), "#e9b93f", bevel=0.05)]
    for side in (-0.14, 0.14):
        items.append(box(place, (side, 0, z * 0.68 + 0.22), (0.05, 0.48, 0.44), "#a5622a", bevel=0.006))
    return items


def carrots(count):
    rng = random.Random(11)
    items = []
    spots = ((0, 0), (-0.3, 0), (0.3, 0), (-0.15, 1), (-0.55, 0), (0.55, 0), (0.15, 1), (0, 2))
    for index, (x, floor) in enumerate(spots[:count]):
        z = 0.12 + floor * 0.19
        lean = rng.uniform(-0.05, 0.05)
        items.append(Blob([limb([HOME(x + lean, -0.36, z), HOME(x - lean, 0.2, z)], [0.03, 0.14], "#f28a1c")],
                          voxel=0.014, smooth=1))
        for spread in (-0.1, 0, 0.1):
            items.append(Blob([limb([HOME(x - lean, 0.2, z), HOME(x + spread, 0.34, z + 0.26)], [0.05, 0.02], "#4ea336")],
                              voxel=0.012, smooth=1))
    return items


def sack(x, d):
    return [oval(HOME, (x, d, 0.3), (0.3, 0.26, 0.32), "#d9bd86", rough=0.95),
            cylinder(x, d, 0.56, 0.17, 0.16, "#d9bd86", top=0.21),
            cylinder(x, d, 0.56, 0.19, 0.06, "#8a5a30"),
            oval(HOME, (x, d, 0.72), (0.18, 0.17, 0.08), "#ffcf3f", rough=0.9)]


def grain(level):
    rng = random.Random(2)
    items = []
    if level == 1:
        centres = ((0.0, -0.1, 0.42, 0.24),)
    else:
        centres = ((0.28, -0.25, 0.34, 0.2),)
        items += sack(-0.2, 0.05)
    if level == 3:
        items += sack(0.4, 0.2) + sack(-0.68, -0.1)
        centres = ((0.0, -0.36, 0.5, 0.27),)
    for x, d, radius, height in centres:
        items.append(Cone(HOME(x, d, 0), radius, 0.04, height, "#f6c02e", rough=0.9))
        for _ in range(26):
            angle, share = rng.uniform(0, math.tau), rng.random()
            items.append(oval(HOME, (x + radius * share * math.cos(angle), d + radius * share * math.sin(angle),
                                     height * (1 - share) + 0.03), (0.05, 0.045, 0.04), "#ffd95a", rough=0.7))
    return items


def fish(x, d, z, tilt, color):
    nose = HOME(x - 0.3, d, z - 0.08 * tilt)
    tail = HOME(x + 0.22, d, z + 0.1 * tilt)
    middle = nose.lerp(tail, 0.45)
    return [Blob([limb([nose, middle, tail], [0.07, 0.17, 0.04], color)], voxel=0.014, smooth=2),
            Blob([limb([tail, HOME(x + 0.42, d, z + 0.1 * tilt + 0.16)], [0.03, 0.09], color)], voxel=0.012, smooth=1),
            Blob([limb([tail, HOME(x + 0.42, d, z + 0.1 * tilt - 0.16)], [0.03, 0.09], color)], voxel=0.012, smooth=1),
            oval(HOME, (x - 0.19, d - 0.13, z + 0.03 - 0.06 * tilt), (0.04, 0.03, 0.04), "#1c2733")]


def fishes(level):
    if level == 1:
        return fish(0, 0, 0.2, 0, "#7fb8e8")
    if level == 2:
        return fish(-0.2, -0.1, 0.18, 0, "#7fb8e8") + fish(0.2, 0.1, 0.38, 0.6, "#f29b6b") + fish(0.0, 0.2, 0.58, -0.5, "#8fd0c0")
    items = [cylinder(0, 0, 0, 0.4, 0.55, "#5b8fd9", top=0.5), cylinder(0, 0, 0.45, 0.52, 0.07, "#3f6db5")]
    for x, d, tilt, color in ((-0.2, -0.1, 2.6, "#7fb8e8"), (0.14, 0.04, -2.4, "#f29b6b"), (0.02, 0.2, 1.4, "#8fd0c0")):
        items += fish(x, d, 0.76, tilt, color)
    return items + fish(0.55, -0.45, 0.14, 0, "#f29b6b")


def silo(fill):
    """`fill` from 0 to 3 thirds, seen through the window of its front."""
    wall, band, roof = "#d9dde6", "#8d94a5", "#c4483c"
    items = [cylinder(0, 0, 0, 0.62, 2.2, wall, rough=0.4), cylinder(0, 0, 2.2, 0.7, 0.14, band),
             cylinder(0, 0, 2.34, 0.66, 0.5, roof, top=0.1), oval(HOME, (0, 0, 2.86), (0.12, 0.12, 0.1), "#ffd23a")]
    for z in (0.06, 1.12):
        items.append(cylinder(0, 0, z, 0.645, 0.09, band))
    items.append(box(HOME, (0, -0.63, 1.14), (0.5, 0.06, 1.86), "#3b3f4a", bevel=0.02))
    if fill:
        height = 1.74 * fill / 3
        items.append(box(HOME, (0, -0.665, 0.27 + height / 2), (0.38, 0.05, height), "#ffc21f", bevel=0.008))
    for third in (1, 2):
        items.append(box(HOME, (0, -0.695, 0.27 + 1.74 * third / 3), (0.5, 0.03, 0.05), "#ffffff", bevel=0.004))
    for side in (-0.28, 0.28):
        items.append(box(HOME, (side, -0.66, 1.14), (0.07, 0.07, 1.98), "#ffffff", bevel=0.01))
    return items


def painting(level):
    """What is on the canvas of `caballete`: a sketch, half a picture and the finished one."""
    place = Place(yaw=-12)
    front = -0.135
    items = [box(place, (0, -0.11, 1.12), (0.94, 0.03, 0.88), "#fdfaf2", bevel=0.008)]
    if level == 1:
        for a, b, color in (((-0.3, 0.95), (0.05, 1.1), "#3f8f4a"), ((-0.12, 1.34), (0.18, 1.3), "#2a6fd6")):
            items.append(rod([place(a[0], front, a[1]), place(b[0], front, b[1])], 0.045, color, voxel=0.01))
        return items
    items.append(box(place, (0, front, 0.89), (0.86, 0.02, 0.36), "#7ec04f", bevel=0))
    if level == 2:
        items.append(box(place, (-0.2, front, 1.3), (0.46, 0.02, 0.46), "#8fd0f5", bevel=0))
        items.append(oval(place, (-0.2, front - 0.015, 1.05), (0.26, 0.012, 0.13), "#3f8f4a"))
        return items
    items.append(box(place, (0, front, 1.3), (0.86, 0.02, 0.46), "#8fd0f5", bevel=0))
    items.append(oval(place, (0.22, front - 0.015, 1.38), (0.11, 0.015, 0.11), "#ffd23a"))
    items.append(oval(place, (-0.2, front - 0.02, 1.05), (0.26, 0.012, 0.13), "#3f8f4a"))
    items.append(box(place, (0.12, front - 0.03, 1.02), (0.22, 0.012, 0.18), "#d8473b", bevel=0.004))
    items.append(prism(place, [(-0.04, 1.11), (0.28, 1.11), (0.12, 1.25)], front - 0.045, front - 0.035, "#6b3b30"))
    for x, z, w, h in ((0, 1.6, 1.04, 0.07), (0, 0.66, 1.04, 0.07), (-0.49, 1.13, 0.07, 0.95), (0.49, 1.13, 0.07, 0.95)):
        items.append(box(place, (x, front - 0.02, z), (w, 0.05, h), "#f2b632", bevel=0.012))
    return items


# Name of the pictures: what the animal of that job brings, level 1 to 3.
PRODUCTS = {
    "miel": lambda level: heap(jar, (1, 3, 6)[level - 1], 0.95, 0.66),
    "huesos": lambda level: heap(bone, (1, 3, 6)[level - 1], 1.05, 0.26),
    "bellotas": lambda level: heap(acorn, (1, 3, 6)[level - 1], 0.85, 0.45),
    "conchas": lambda level: heap(shell, (1, 3, 6)[level - 1], 1.0, 0.36),
    "pergaminos": scrolls,
    "libros": lambda level: books((1, 3, 6)[level - 1]),
    "cesta": vegetables,
    "refuerzo": fence,
    "heno": lambda level: heap(bale, (1, 3, 6)[level - 1], 1.0, 0.62),
    "zanahorias": lambda level: carrots((1, 4, 8)[level - 1]),
    "grano": grain,
    "peces": fishes,
}
SILO_SIZE = (128, 256)


def framing(items, width, height, pad=0.95, cap=math.inf):
    objects = lib.build(items)
    left, right, low, high = lib.extent(items, escenario.VIEW)
    lib.clear(objects)
    per_unit = min(width * pad / (right - left), height * pad / (high - low), cap)
    tall = height / per_unit
    return (left + right) / 2, low + tall * 0.5 - (1 - pad) * tall * 0.5, max(width, height) / per_unit


def shoot(items, path, width, height, frame):
    lib.build(items)
    escenario.shadow_catcher(60)
    lib.aim(escenario.VIEW, *frame)
    lib.render(path, width, height)
    escenario.clear_scene()
    escenario.soften_shadow(path)
    # Now and then the catcher comes out as a dark veil over the whole picture: then the shadow goes.
    pixels = lib.read_pixels(path)
    if pixels[[0, -1], :, 3].max() > 0.2:
        pixels[pixels[..., :3].max(axis=2) < 0.06, 3] = 0
        lib.write_pixels(path, pixels)


def render_all(folder):
    os.makedirs(folder, exist_ok=True)
    for night, suffix in ((False, "dia"), (True, "noche")):
        lib.setup(64, night)

        def path(name):
            return os.path.join(folder, f"{name}-{suffix}.png")

        for name, model in PRODUCTS.items():
            full = SIZE / framing(model(3), SIZE, SIZE)[2]
            for level in LEVELS:
                frame = framing(model(level), SIZE, SIZE, cap=full * ZOOM[level])
                shoot(model(level), path(f"{name}-{level}"), SIZE, SIZE, frame)
        frame = framing(silo(3), *SILO_SIZE)
        for fill in range(4):
            shoot(silo(fill), path(f"silo-{fill}"), *SILO_SIZE, frame)
        # Framed as the easel itself (see `fitted`), without shadow: it goes over its picture.
        easel = escenario.PROPS["caballete"]
        frame = framing(easel[0](night), easel[1], easel[2], pad=0.97)
        for level in LEVELS:
            lib.build(painting(level))
            lib.aim(escenario.VIEW, *frame)
            lib.render(path(f"lienzo-{level}"), easel[1], easel[2])
            escenario.clear_scene()
        print("productos", suffix, flush=True)
