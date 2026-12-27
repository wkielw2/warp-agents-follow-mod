"""Contact sheet of the animals, over day and night grass, at a given size.

Uso: blender --background --factory-startup --python-exit-code 1 --python herdr/tools/granja3d/hoja.py \
       -- <salida.png> <celda> <fila1: a.png,b.png,...> [<fila2> ...]
"""
import sys

import bpy
import numpy

GRASS = ((140, 200, 99), (47, 90, 59))


def load(path):
    picture = bpy.data.images.load(path)
    width, height = picture.size
    pixels = numpy.empty(width * height * 4, dtype=numpy.float32)
    picture.pixels.foreach_get(pixels)
    bpy.data.images.remove(picture)
    return pixels.reshape(height, width, 4)[::-1]


def shrink(pixels, size):
    """Area average down (or up) to size x size, keeping edges clean."""
    height = pixels.shape[0]
    source = pixels.copy()
    source[..., :3] *= source[..., 3:]
    edges = numpy.linspace(0, height, size + 1)
    for axis in (0, 1):
        total = numpy.cumsum(source, axis=axis, dtype=numpy.float64)
        total = numpy.insert(total, 0, 0, axis=axis)
        low = numpy.floor(edges).astype(int).clip(0, height - 1)
        part = (edges - low).reshape([-1 if i == axis else 1 for i in range(3)])
        summed = total.take(low, axis=axis) + source.take(low, axis=axis) * part
        source = (numpy.diff(summed, axis=axis) * (size / height)).astype(numpy.float32)
    source[..., :3] /= numpy.maximum(source[..., 3:], 1e-6)
    return source


def main(out, cell, rows):
    columns = max(len(row) for row in rows)
    sheet = numpy.ones((cell * len(rows), cell * columns, 4), dtype=numpy.float32)
    for y, row in enumerate(rows):
        sheet[y * cell:(y + 1) * cell, :, :3] = numpy.array(GRASS[y % 2 if len(rows) > 1 else 0]) / 255
        for x, path in enumerate(row):
            picture = shrink(load(path), cell)
            alpha = picture[..., 3:]
            area = sheet[y * cell:(y + 1) * cell, x * cell:(x + 1) * cell]
            area[..., :3] = picture[..., :3] * alpha + area[..., :3] * (1 - alpha)
    image = bpy.data.images.new("sheet", cell * columns, cell * len(rows), alpha=True)
    image.pixels.foreach_set(numpy.ascontiguousarray(sheet[::-1], dtype=numpy.float32).ravel())
    image.filepath_raw, image.file_format = out, "PNG"
    image.save()


arguments = sys.argv[sys.argv.index("--") + 1:]
main(arguments[0], int(arguments[1]), [row.split(",") for row in arguments[2:]])
