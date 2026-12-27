"""Packs the frames of an animal into its sheet (see SHEET and spriteFor in animales.js)."""
import os

import numpy

import lib

FRAME = 144
# Clear pixels around each frame: Herdr samples a little past the edge of what it draws.
CELL = FRAME + 4
# Sheet suffix: columns, rows, row and frames of each motion, cell of the sleeping picture.
SHEETS = {
    "": (12, 4, {"": (0, 12), "w": (2, 12)}, None),
    "-end": (8, 2, {"c": (0, 6)}, (6, 0)),
}
# The sheet of the garden, only of the farmers: see GARDEN_ROWS in animales.js.
GARDEN_SHEET = (12, 8, {"s": (0, 6), "g": (2, 6), "h": (4, 6), "l": (6, 12)}, None)
# Land animals stand on their lowest paw: clear rows kept under it when walking and working.
GROUNDED = ("pig", "dog", "horse", "monkey", "peacock", "squirrel", "rabbit", "chick", "chickb",
            "farmer", "farmerb", "farmerc", "farmerd")
BASELINE = 3
# Who has no celebration: its sheet of endings only holds the sleeping picture.
NO_CHEER = ("farmer", "farmerb", "farmerc", "farmerd")
# Who has a picture of its own at rest, and its column of the end sheet (both rows, one each way).
PERCHED = ("owl",)
PERCH_COLUMN = 7


def cells(name, motions, sleep):
    """Frame file of each used cell of a sheet, as (file, column, row)."""
    for prefix, (row, count) in motions.items():
        for index in range(count):
            for offset, mirror in enumerate(("", "r")):
                yield f"{name}-{prefix}{index:02d}{mirror}.png", index, row + offset
    if sleep:
        yield (f"{name}-zz.png", *sleep)
        if name in PERCHED:
            yield f"{name}-q.png", PERCH_COLUMN, 0
            yield f"{name}-qr.png", PERCH_COLUMN, 1


def grounded(picture):
    """The picture moved down until its lowest solid row (row 0 is the bottom) sits on the baseline."""
    solid = numpy.flatnonzero((picture[..., 3] > 0.5).any(axis=1))
    drop = int(solid[0]) - BASELINE if solid.size else 0
    if drop <= 0:
        return picture
    moved = numpy.zeros_like(picture)
    moved[:-drop] = picture[drop:]
    return moved


def pack(frames, name, target):
    margin = (CELL - FRAME) // 2
    sheets = dict(SHEETS, **({"-huerto": GARDEN_SHEET} if name in NO_CHEER else {}))
    for suffix, (columns, rows, motions, sleep) in sheets.items():
        if suffix == "-end" and name in NO_CHEER:
            motions = {}
        sheet = numpy.zeros((rows * CELL, columns * CELL, 4), dtype=numpy.float32)
        for file, column, row in cells(name, motions, sleep):
            # Blender counts rows from the bottom.
            bottom = (rows - 1 - row) * CELL + margin
            left = column * CELL + margin
            picture = lib.read_pixels(os.path.join(frames, file))
            if suffix != "-end" and name in GROUNDED:
                picture = grounded(picture)
            sheet[bottom:bottom + FRAME, left:left + FRAME] = picture
        lib.write_pixels(os.path.join(target, f"{name}{suffix}.png"), sheet)
