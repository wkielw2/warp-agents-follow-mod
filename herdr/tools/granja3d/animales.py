"""The thirteen animals of the farm. Each one is `animal(pose, t) -> items`, with `t` in [0, 1).

Poses: `walk` (walking, flying or swimming; t = 0 is the neutral stance), `work`, `cheer` and `sleep`.
Units are arbitrary: every animal is framed on its own. Coordinates: f forward, s near side, z up.
"""
import math

from mathutils import Matrix, Quaternion, Vector

from lib import Ball, Blob, Box, Solid, along, at, ball, curve, eye, limb, turn

TAU = math.tau


def wave(t, offset=0.0):
    return math.sin(TAU * (t + offset))


def bump(t, offset=0.0):
    """Lift of a foot: up half of the cycle, never at the neutral stance."""
    return max(0.0, math.cos(TAU * (t + offset)))


def jump(t, height):
    return height * max(0.0, math.sin(TAU * t)) ** 0.8


class Frame:
    """A local frame: yaw turns the nose towards the near side, pitch lifts it."""

    def __init__(self, origin, yaw=0.0, pitch=0.0, roll=0.0):
        self.origin = Vector(origin)
        self.rotation = turn((0, 0, 1), yaw) @ turn((0, 1, 0), pitch) @ turn((1, 0, 0), roll)

    def __call__(self, f, s, z):
        return self.origin + self.rotation @ at(f, s, z)

    def turn(self, extra=None):
        return self.rotation @ extra if extra else self.rotation

    def direction(self, f, s, z):
        return (self.rotation @ at(f, s, z)).normalized()


def eyes(head, pose, f, s, z, radius, spread=0.55, **options):
    """The pair of eyes of a head, looking forward and a little outwards."""
    items = []
    for side in (1, -1):
        items.extend(eye(head(f, s * side, z), radius, head.direction(1, spread * side, 0.06),
                         closed=pose == "sleep", happy=pose == "cheer", **options))
    return items


def leaf(head, base, tip, width, thick, color, facing=None, rough=0.55):
    """A flat pointed-round piece (ear, wing, fin) from `base` to `tip`, given in the head frame."""
    a, b = head(*base), head(*tip)
    axis = b - a
    look = facing or head.direction(0.5, 1, 0.1)
    z = axis.normalized()
    y = (look - z * look.dot(z)).normalized()
    x = y.cross(z)
    rotation = Matrix((x, y, z)).transposed().to_quaternion()
    return Solid(ball((a + b) / 2, (width, thick, axis.length / 2), color, rotation), rough=rough)


def cheeks(head, f, s, z, radius, color):
    return [Solid(ball(head(f, s * side, z), (radius * 0.5, radius, radius * 0.7), color,
                       head.turn(turn((0, 0, 1), 40 * side))), rough=0.8) for side in (1, -1)]


def leg(hip, foot_f, foot_s, lift, thick, color, foot=None, knee=0.0, foot_radii=None):
    """A leg from the hip down to a foot on the ground, lifted while it steps."""
    end = at(foot_f, foot_s, thick * 0.85 + lift)
    middle = hip.lerp(end, 0.5) + at(knee, 0, 0)
    parts = limb([hip, middle, end], [thick * 1.15, thick, thick * 0.9], color)
    hoof = None
    if foot:
        radii = foot_radii or (thick * 1.25, thick * 1.1, thick * 0.75)
        hoof = Solid(ball(at(foot_f + thick * 0.25, foot_s, radii[2] + lift), radii, foot), rough=0.45)
    return parts, hoof


def gait(t, hips, stride, height, thick, color, foot=None, knees=None, moving=True, **options):
    """Four legs walking in diagonal pairs. `hips` are (f, s, z, phase)."""
    parts, feet = [], []
    for index, (f, s, z, phase) in enumerate(hips):
        swing = stride * wave(t, phase + 0.25) if moving else 0.0
        step = height * bump(t, phase + 0.25) if moving else 0.0
        part, hoof = leg(at(f, s, z), f + swing, s, step, thick, color, foot,
                         knee=knees[index] if knees else 0.0, **options)
        parts += part
        feet.append(hoof)
    return parts, feet


DIAGONAL = (0.0, 0.5, 0.5, 0.0)


def folded(hips, thick, color, foot, reach=0.28):
    """Legs tucked under a lying body."""
    parts, feet = [], []
    for f, s, _, _ in hips:
        ahead = f + (reach if f > 0 else -reach * 0.3)
        parts += limb([at(f, s, thick * 1.4), at(ahead, s * 1.12, thick * 0.9)], thick, color)
        if foot:
            feet.append(Solid(ball(at(ahead + thick * 0.8, s * 1.12, thick * 0.85),
                                   (thick * 0.95, thick * 1.02, thick * 0.85), foot), rough=0.45))
    return parts, feet


# ------------------------------------------------------------------ land

def horse(pose, t):
    coat, dark, pale, hoof = "#b8692f", "#4a2a1c", "#f3dcc0", "#3b2b25"
    asleep = pose == "sleep"
    up = jump(t, 0.22) if pose == "cheer" else (0.035 * abs(wave(t * 2)) if pose == "walk" else 0)
    rear = 16 * max(0, wave(t)) if pose == "cheer" else 0
    base = 0.46 if asleep else 0.98 + up
    body = Frame(at(0, 0, base), pitch=rear)
    hips = [(0.42, 0.24, base - 0.08, 0), (0.42, -0.24, base - 0.08, 0.5),
            (-0.5, 0.26, base - 0.04, 0.5), (-0.5, -0.26, base - 0.04, 0)]
    if asleep:
        legs, hooves = folded(hips, 0.12, coat, hoof, 0.3)
    else:
        legs, hooves = gait(t, hips, 0.2, 0.17, 0.115, coat, hoof, moving=pose == "walk")
        if pose == "cheer":
            legs, hooves = [], []
            for f, s, z, _ in hips:
                front = f > 0
                hip = at(f, s, z + (0.14 if front else -0.03))
                part, shoe = leg(hip, f + (0.3 if front else -0.05), s,
                                 up + (0.45 * max(0, wave(t)) if front else 0), 0.115, coat, hoof, knee=0.18 if front else 0)
                legs += part
                hooves.append(shoe)

    nod = 0
    if pose == "work":
        nod = -30 * (0.5 - 0.5 * math.cos(TAU * t)) - 6
    elif pose == "walk":
        nod = 5 * wave(t * 2)
    neck_base = body(0.48, 0, 0.14)
    if asleep:
        head = Frame(at(1.0, 0.1, 0.56), yaw=26, pitch=-18)
    else:
        lean = max(0, -nod) / 36
        head = Frame(at(0.86 + 0.24 * lean, 0.02, base + 0.82 - 0.62 * lean), yaw=24, pitch=-8 + nod * 0.6)
    neck = limb([neck_base, neck_base.lerp(head(-0.12, 0, -0.05), 0.55), head(-0.1, 0, -0.02)], [0.3, 0.22, 0.2], coat)
    tail_sway = 0.16 * wave(t) if pose != "sleep" else 0
    tail_root = body(-0.66, 0, 0.14)
    tail_end = at(-0.9, 0.45, 0.16) if asleep else body(-1.06, tail_sway, -0.42 + (0.35 if pose == "cheer" else 0))
    tail = Blob([limb(curve(tail_root, body(-1.08, tail_sway * 0.5, 0.25), tail_end),
                      [0.09, 0.13, 0.16, 0.17, 0.16, 0.14, 0.11, 0.08, 0.04], dark)], voxel=0.025, smooth=4)
    main = Blob([
        ball(body(0.05, 0, 0), (0.66, 0.4, 0.42), coat, body.rotation),
        ball(body(-0.42, 0, 0.05), (0.42, 0.42, 0.42), coat),
        ball(body(0.4, 0, 0.03), (0.34, 0.36, 0.4), coat),
        neck, legs,
        ball(head(0, 0, 0.02), (0.3, 0.29, 0.29), coat, head.rotation),
        ball(head(0.26, 0, -0.14), (0.25, 0.21, 0.2), coat, head.rotation),
    ], paints=[ball(head(0.46, 0, -0.17), (0.2, 0.3, 0.21), pale, head.rotation),
               ball(head(0.22, 0, 0.14), (0.3, 0.07, 0.26), pale, head.turn(turn((0, 1, 0), -30)))], voxel=0.028)
    mane_points = [head(0.04, 0, 0.3), head(-0.2, 0, 0.22), neck_base.lerp(head(-0.12, 0, 0), 0.55) + at(-0.16, 0, 0.14),
                   neck_base + at(-0.14, 0, 0.3)]
    mane = Blob([limb(mane_points, [0.1, 0.13, 0.13, 0.08], dark),
                 limb([head(0.08, 0.02, 0.3), head(0.3, 0.1, 0.17)], [0.09, 0.04], dark)], voxel=0.025, smooth=4)
    items = [main, mane, tail, hooves]
    for side in (1, -1):
        items.append(leaf(head, (-0.08, 0.16 * side, 0.2), (-0.12, 0.25 * side, 0.55), 0.09, 0.05, coat))
        items.append(leaf(head, (-0.04, 0.17 * side, 0.24), (-0.09, 0.24 * side, 0.47), 0.045, 0.045, "#e9a58a"))
        items.append(Solid(ball(head(0.485, 0.085 * side, -0.12), 0.034, dark)))
    items += eyes(head, pose, 0.21, 0.19, 0.075, 0.105, spread=0.45)
    if pose != "sleep":
        items.append(Blob([limb([head(0.33, -0.1, -0.29), head(0.45, 0, -0.3), head(0.33, 0.1, -0.29)], 0.018, dark)],
                          voxel=0.012, smooth=1))
    if pose == "work":
        hay = body(-0.14, 0, 0.5)
        items.append(Box(hay, (0.55, 0.5, 0.3), "#e9bf4d", bevel=0.09, rough=0.95))
        for offset in (-0.13, 0.13):
            items.append(Box(hay + at(offset, 0, 0), (0.05, 0.53, 0.33), "#a4572f", bevel=0.02))
    return items


def dog(pose, t):
    coat, pale, dark, ear = "#d98d3f", "#fbeedb", "#2b1d1a", "#a85c2c"
    asleep = pose == "sleep"
    up = jump(t, 0.3) if pose == "cheer" else (0.04 * abs(wave(t * 2)) if pose == "walk" else 0)
    base = 0.33 if asleep else 0.66 + up
    sniff = 1.0 if pose == "work" else 0.0
    body = Frame(at(0, 0, base - 0.08 * sniff), pitch=-20 * sniff)
    hips = [(0.34, 0.21, base - 0.06, 0), (0.34, -0.21, base - 0.06, 0.5),
            (-0.36, 0.22, base - 0.04, 0.5), (-0.36, -0.22, base - 0.04, 0)]
    if asleep:
        legs, paws = folded(hips, 0.11, coat, pale)
    else:
        legs, paws = gait(t, hips, 0.17, 0.14, 0.105, coat, pale, moving=pose == "walk")
        if pose == "cheer":
            legs, paws = [], []
            for f, s, z, _ in hips:
                part, paw = leg(at(f, s, z), f + (0.16 if f > 0 else -0.14), s, up * 0.9 + (0.12 if f > 0 else 0),
                                0.105, coat, pale)
                legs += part
                paws.append(paw)
        elif pose == "work":
            legs, paws = [], []
            for f, side, z, _ in hips:
                reach, lift, spread = f, 0.0, side
                if f > 0:
                    turn_of = t * 2 + (0 if side > 0 else 0.5)
                    reach = 0.66 + 0.26 * math.cos(TAU * turn_of)
                    lift = 0.22 * max(0.0, -math.sin(TAU * turn_of))
                    spread = side * 1.25
                part, paw = leg(at(f, side, z - (0.16 if f > 0 else 0)), reach, spread, lift, 0.105, coat, pale)
                legs += part
                paws.append(paw)
    if asleep:
        head = Frame(at(0.66, 0.08, 0.37), yaw=28, pitch=-6)
    elif pose == "work":
        head = Frame(at(0.72, 0.03 * wave(t), 0.62 + 0.05 * abs(wave(t * 2))), yaw=30, pitch=-24)
    else:
        head = Frame(at(0.56, 0.02, base + 0.52 + (0.02 * wave(t * 2) if t else 0)), yaw=26, pitch=2 if pose != "cheer" else 14)
    wag = 0.22 * wave(t * (1 if pose == "walk" else 2))
    tail_root = body(-0.55, 0, 0.14)
    tail = limb(curve(tail_root, body(-0.95, wag * 0.5, 0.35), body(-0.72, wag, 0.66)),
                [0.11, 0.12, 0.12, 0.12, 0.11, 0.1, 0.09, 0.075, 0.06], coat)
    if asleep:
        tail = limb(curve(tail_root, at(-0.85, 0.3, 0.2), at(-0.35, 0.52, 0.11)), 0.1, coat)
    main = Blob([
        ball(body(0, 0, 0), (0.54, 0.33, 0.33), coat, body.rotation),
        ball(body(0.3, 0, 0.03), (0.32, 0.33, 0.35), coat),
        ball(body(-0.32, 0, 0.02), (0.33, 0.34, 0.33), coat),
        limb([body(0.36, 0, 0.1), head(-0.08, 0, -0.1)], [0.25, 0.2], coat), legs, tail,
        ball(head(0, 0, 0.03), (0.34, 0.36, 0.32), coat, head.rotation),
        ball(head(0.28, 0, -0.09), (0.22, 0.17, 0.14), pale, head.rotation),
        ball(head(0.1, 0.17, -0.11), (0.15, 0.16, 0.14), pale), ball(head(0.1, -0.17, -0.11), (0.15, 0.16, 0.14), pale),
    ], paints=[ball(body(0.62, 0, -0.14), (0.3, 0.3, 0.32), pale), ball(body(0.05, 0, -0.33), (0.6, 0.3, 0.2), pale),
               ball(head(0.3, 0.14, 0.2), 0.065, pale), ball(head(0.3, -0.14, 0.2), 0.065, pale),
               ball(body(-0.72, wag, 0.66), 0.16, pale)])
    items = [main, paws, Solid(ball(head(0.49, 0, -0.03), (0.075, 0.085, 0.062), dark, head.rotation), rough=0.25)]
    for side in (1, -1):
        flap = 0.06 * wave(t * 2) if pose in ("walk", "cheer") else 0
        items.append(Blob([limb(curve(head(-0.04, 0.24 * side, 0.26), head(-0.12, 0.5 * side, 0.3),
                                      head(-0.02, 0.46 * side, -0.14 + flap)),
                                [0.07, 0.09, 0.11, 0.12, 0.125, 0.12, 0.11, 0.095, 0.07], ear)], voxel=0.022, smooth=4))
    items += eyes(head, pose, 0.28, 0.145, 0.09, 0.098, spread=0.45)
    if pose in ("walk", "cheer"):
        items.append(Solid(ball(head(0.33, 0.03, -0.24), (0.075, 0.07, 0.03), "#ee6f7d",
                                head.turn(turn((0, 1, 0), -18))), rough=0.35))
    if not asleep:
        items.append(Blob([limb([head(0.4, -0.1, -0.15), head(0.46, 0, -0.18), head(0.4, 0.1, -0.15)], 0.014, dark)],
                          voxel=0.01, smooth=1))
    if pose == "work":
        for index in range(10):
            share = (t * 2 + index * 0.37) % 1
            side = (1 if index % 2 else -1) * (0.46 + 0.36 * share + 0.03 * (index % 3))
            clod = at(0.82 - 0.42 * share, side, 0.06 + (0.3 + 0.05 * (index % 4)) * math.sin(math.pi * share))
            size = 0.08 - 0.008 * (index % 3)
            items.append(Solid(ball(clod, (size, size, size * 0.85), "#8a5a34" if index % 3 else "#6b4126"), rough=0.95))
        for f, side, size in ((0.86, 0.34, 0.13), (0.95, -0.28, 0.11), (0.74, 0.46, 0.09)):
            items.append(Solid(ball(at(f, side, 0.04), (size, size, size * 0.55), "#7a4d2c"), rough=0.95))
    return items


def pig(pose, t):
    skin, deep, hoof, dark = "#f6a5ae", "#e77f90", "#a8535f", "#4a2730"
    asleep = pose == "sleep"
    up = jump(t, 0.28) if pose == "cheer" else 0
    sniff = pose == "work"
    squash = 1 + (0.07 * wave(t * 2) if pose == "walk" and t else 0)
    base = 0.42 if asleep else 0.66 + up
    body = Frame(at(0, 0, base - (0.06 if sniff else 0)), pitch=-16 if sniff else 0)
    hips = [(0.3, 0.25, base - 0.2, 0), (0.3, -0.25, base - 0.2, 0.5),
            (-0.32, 0.27, base - 0.18, 0.5), (-0.32, -0.27, base - 0.18, 0)]
    if asleep:
        legs, hooves = folded(hips, 0.11, skin, hoof, 0.22)
    elif pose == "walk":
        legs, hooves = gait(t, hips, 0.15, 0.14, 0.11, skin, hoof)
    else:
        legs, hooves = [], []
        for f, s, z, _ in hips:
            part, shoe = leg(at(f, s, z), f * (1 + 0.5 * up), s, up * 0.8, 0.11, skin, hoof)
            legs += part
            hooves.append(shoe)
    if asleep:
        head = Frame(at(0.57, 0.06, 0.47), yaw=30, pitch=-10)
    else:
        head = Frame(at(0.5, 0, base + 0.22), yaw=28, pitch=3)
        if sniff:
            head = Frame(at(0.62 + 0.09 * wave(t), 0.1 * wave(t, 0.25), 0.47 + 0.05 * abs(wave(t * 2))), yaw=28, pitch=-42)
    main = Blob([
        ball(body(0, 0, 0), (0.62 / squash, 0.46, 0.44 * squash), skin, body.rotation),
        ball(body(-0.26, 0, 0.02), (0.42, 0.47, 0.43 * squash), skin), legs,
        ball(head(0, 0, 0), (0.38, 0.41, 0.37), skin, head.rotation),
        ball(head(0.22, 0.16, -0.12), 0.17, skin), ball(head(0.22, -0.16, -0.12), 0.17, skin),
    ])
    snout = Blob([limb([head(0.3, 0, -0.07), head(0.45, 0, -0.07)], [0.17, 0.155], deep)], voxel=0.02, smooth=3)
    items = [main, snout, hooves]
    for side in (1, -1):
        items.append(Solid(ball(head(0.6, 0.065 * side, -0.065), (0.03, 0.036, 0.05), dark, head.rotation)))
        flap = 0.08 * wave(t * 2) if pose in ("walk", "cheer", "work") else 0
        items.append(leaf(head, (-0.02, 0.2 * side, 0.26), (0.14, 0.4 * side, 0.55 + flap), 0.14, 0.05, skin,
                          head.direction(1, 0.4 * side, 0)))
        items.append(leaf(head, (0.02, 0.21 * side, 0.3), (0.135, 0.37 * side, 0.49 + flap), 0.08, 0.05, deep,
                          head.direction(1, 0.4 * side, 0)))
    items += eyes(head, pose, 0.3, 0.175, 0.1, 0.092)
    items += cheeks(head, 0.27, 0.29, -0.09, 0.07, "#ee7286")
    coil = [body(-0.62 - 0.028 * i, 0.1 * math.cos(i * 0.9 + TAU * t), 0.1 + 0.1 * math.sin(i * 0.9 + TAU * t))
            for i in range(10)]
    items.append(Blob([limb(coil, 0.035, deep)], voxel=0.015, smooth=2))
    if not asleep:
        items.append(Blob([limb([head(0.33, -0.1, -0.24), head(0.37, 0, -0.27), head(0.33, 0.1, -0.24)], 0.016, dark)],
                          voxel=0.01, smooth=1))
    if sniff:
        for index, (f, side) in enumerate(((1.12, 0.22), (1.18, -0.12), (0.98, 0.42), (1.02, -0.34))):
            hop = bump(t * 2, index / 4)
            items.append(Solid(ball(at(f, side, 0.05 + 0.28 * hop), (0.07, 0.065, 0.055), "#8a5a34"), rough=0.95))
    return items


def monkey(pose, t):
    fur, skin, dark = "#8a5232", "#f4cfa4", "#38201a"
    asleep = pose == "sleep"
    up = jump(t, 0.3) if pose == "cheer" else (0.045 * abs(wave(t)) if pose == "walk" and t else 0)
    read = 0.5 - 0.5 * math.cos(TAU * t) if pose == "work" else 0
    base = 0.34 if asleep else 0.66 + up
    body = Frame(at(0, 0, base), yaw=18, pitch=0)
    head = Frame(at(0.1, 0.02, base + 0.62), yaw=36, pitch=-16 + 16 * read if pose == "work" else 2)
    if asleep:
        body = Frame(at(0, 0, base), yaw=20)
        head = Frame(at(0.22, 0.08, 0.72), yaw=42, pitch=-14, roll=14)
    parts, pads = [], []
    for side, phase in ((1, 0), (-1, 0.5)):
        swing = 0.24 * wave(t, phase + 0.25) if pose == "walk" else 0
        lift = 0.14 * bump(t, phase + 0.25) if pose == "walk" else up
        if asleep:
            parts += limb([body(-0.05, 0.2 * side, -0.14), body(0.34, 0.34 * side, -0.22)], 0.1, fur)
            foot = body(0.42, 0.34 * side, -0.23)
        else:
            parts += limb([body(0, 0.17 * side, -0.16), at(swing * 0.5 + 0.09, 0.2 * side, 0.27 + lift),
                           at(swing, 0.21 * side, 0.1 + lift)], [0.12, 0.09, 0.085], fur)
            foot = at(swing + 0.07, 0.21 * side, 0.075 + lift)
        pads.append(Solid(ball(foot, (0.15, 0.11, 0.075), skin), rough=0.7))
        shoulder = body(0.02, 0.28 * side, 0.2)
        if asleep:
            hand = body(0.32, 0.1 * side, -0.12)
            elbow = body(0.14, 0.38 * side, -0.02)
        elif pose == "work":
            hand = body(0.5, 0.22 * side, -0.02 + 0.3 * read)
            elbow = body(0.18, 0.42 * side, -0.08)
        elif pose == "cheer":
            hand = body(0.04, (0.62 + 0.1 * wave(t)) * side, 0.72 + 0.1 * wave(t, phase))
            elbow = body(0, 0.52 * side, 0.26)
        else:
            reach = -swing * 0.9
            hand = body(0.1 + reach, 0.45 * side, -0.24 + 0.1 * abs(reach))
            elbow = body(-0.02 + reach * 0.4, 0.45 * side, -0.02)
        parts += limb([shoulder, elbow, hand], [0.1, 0.082, 0.075], fur)
        pads.append(Solid(ball(hand, (0.095, 0.09, 0.09), skin), rough=0.7))
    sway = 0.12 * wave(t)
    end = [at(-0.45, 0.5, 0.1), at(0.05, 0.56, 0.1)] if asleep else [body(-0.9, sway, 0.1), body(-0.62, sway, 0.42)]
    tail = curve(body(-0.22, 0, -0.14), at(-0.85, sway, 0.05 if asleep else base - 0.35), end[0], 9)
    tail += curve(end[0], end[0] + at(-0.1, 0, 0.3), end[1], 7)[1:]
    main = Blob([
        ball(body(0, 0, 0), (0.29, 0.33, 0.37), fur, body.rotation), parts,
        ball(head(0, 0, 0), (0.4, 0.44, 0.41), fur, head.rotation),
    ], paints=[ball(body(0.28, 0, -0.04), (0.2, 0.22, 0.26), skin)])
    face = Blob([ball(head(0.255, 0.13, 0.05), (0.17, 0.165, 0.18), skin, head.rotation),
                 ball(head(0.255, -0.13, 0.05), (0.17, 0.165, 0.18), skin, head.rotation),
                 ball(head(0.27, 0, -0.14), (0.2, 0.25, 0.17), skin, head.rotation)], voxel=0.022, smooth=5)
    items = [main, face, pads, Blob([limb(tail, 0.055, fur)], voxel=0.018, smooth=3)]
    for side in (1, -1):
        items.append(Solid(ball(head(-0.04, 0.46 * side, 0.03), (0.09, 0.17, 0.17), fur, head.turn(turn((0, 0, 1), 20 * side))), rough=0.7))
        items.append(Solid(ball(head(0.02, 0.485 * side, 0.03), (0.06, 0.11, 0.11), skin, head.turn(turn((0, 0, 1), 20 * side))), rough=0.7))
        items.append(Solid(ball(head(0.47, 0.035 * side, -0.075), (0.018, 0.022, 0.018), dark)))
    items += eyes(head, pose, 0.385, 0.135, 0.085, 0.098, spread=0.3)
    mouth = [head(0.43, -0.13, -0.17), head(0.47, 0, -0.215 - (0.03 if pose == "cheer" else 0)), head(0.43, 0.13, -0.17)]
    items.append(Blob([limb(mouth, 0.018, dark)], voxel=0.01, smooth=1))
    items.append(Blob([limb([head(-0.02, 0, 0.4), head(0.1, 0.02, 0.52), head(0.2, 0.04, 0.49)], [0.075, 0.05, 0.02], fur)],
                      voxel=0.015, smooth=2))
    if pose == "work":
        # An open book in both hands, tilted towards the reader.
        for side in (1, -1):
            tilt = body.turn(turn((0, 1, 0), -38) @ turn((1, 0, 0), -16 * side))
            items.append(Box(body(0.56, 0.16 * side, 0.0 + 0.3 * read), (0.3, 0.32, 0.045), "#c0392b", tilt, bevel=0.012))
            items.append(Box(body(0.545, 0.15 * side, 0.035 + 0.3 * read), (0.25, 0.28, 0.03), "#fdf6e3", tilt, bevel=0.006))
    elif pose == "walk":
        for index, color in enumerate(("#3f7fc4", "#c0392b")):
            items.append(Box(body(0.34, 0.34, -0.16 + index * 0.085), (0.24, 0.3, 0.08), color, body.turn(turn((0, 0, 1), 8 * index)), bevel=0.015))
    return items


def squirrel(pose, t):
    fur, pale, dark, tuft = "#d9691f", "#fbe6c8", "#33190f", "#a94a14"
    asleep = pose == "sleep"
    up = jump(t, 0.3) if pose == "cheer" else 0
    stretch = wave(t) if pose == "walk" and t else 0
    base = 0.33 if asleep else 0.52 + up
    standing = pose in ("work", "cheer")
    body = Frame(at(0, 0, base), yaw=10, pitch=-20 if asleep else (68 if standing else 34 + 16 * stretch))
    if asleep:
        head = Frame(at(0.4, 0.12, 0.4), yaw=36, pitch=-16, roll=12)
    elif standing:
        head = Frame(at(0.1, 0, base + 0.56), yaw=32, pitch=-14 if pose == "work" else 4)
    else:
        head = Frame(at(0.3, 0, base + 0.4 - 0.05 * abs(stretch)), yaw=30, pitch=2)
    parts, paws = [], []
    for side in (1, -1):
        if asleep:
            hind, fore = at(0.1, 0.28 * side, 0.09), at(0.45, 0.14 * side, 0.09)
        else:
            hind = at(-0.04 - 0.16 * stretch, 0.22 * side, 0.08 + up + 0.08 * max(0, -stretch))
            fore = at(0.34 + 0.24 * stretch, 0.16 * side, 0.12 + 0.14 * max(0, stretch))
            if pose == "work":
                fore = head(0.33, 0.1 * side, -0.36 + 0.07 * math.cos(TAU * t))
            elif pose == "cheer":
                fore = head(0.2, 0.46 * side, 0.08 + 0.1 * wave(t))
        parts += limb([body(-0.12, 0.2 * side, -0.04), hind], [0.17, 0.09], fur)
        parts += limb([body(0.2, 0.17 * side, 0.02), fore], [0.1, 0.065], fur)
        paws.append(Solid(ball(hind + at(0.08, 0, -0.01), (0.14, 0.09, 0.065), tuft), rough=0.8))
        paws.append(Solid(ball(fore, 0.07, tuft), rough=0.8))
    main = Blob([
        ball(body(-0.03, 0, 0), (0.37, 0.29, 0.29), fur, body.rotation), parts,
        ball(head(0, 0, 0), (0.33, 0.33, 0.3), fur, head.rotation),
        ball(head(0.18, 0.13, -0.11), (0.15, 0.14, 0.12), pale), ball(head(0.18, -0.13, -0.11), (0.15, 0.14, 0.12), pale),
    ], paints=[ball(body(0.04, 0, -0.27), (0.4, 0.23, 0.18), pale, body.rotation),
               ball(head(0.24, 0, -0.15), (0.2, 0.25, 0.12), pale, head.rotation)], bump=0.25)
    sway = 0.1 * wave(t)
    if asleep:
        points = curve(at(-0.34, 0, 0.2), at(-0.9, 0.3, 0.75), at(-0.05, 0.42, 0.45), 9)
    else:
        points = curve(at(-0.36, 0, base - 0.12), at(-1.12, sway, base + 0.02 + 0.2 * stretch), at(-0.68, sway, base + 0.74), 6)
        points += curve(points[-1], at(-0.42, sway, base + 1.08), at(-0.2 + 0.1 * stretch, sway, base + 0.9), 4)[1:]
    radii = [0.11, 0.17, 0.23, 0.29, 0.32, 0.33, 0.31, 0.27, 0.22, 0.16, 0.1][:len(points)]
    tail = Blob([limb(points, radii, fur, step=0.3)], paints=[limb(points[3:-1], 0.14, "#f29a45")], voxel=0.035, smooth=5, bump=0.6)
    items = [main, tail, paws, Solid(ball(head(0.335, 0, -0.04), (0.04, 0.055, 0.038), dark, head.rotation), rough=0.25)]
    for side in (1, -1):
        items.append(leaf(head, (-0.06, 0.18 * side, 0.22), (-0.1, 0.27 * side, 0.55), 0.095, 0.05, fur))
        items.append(leaf(head, (-0.09, 0.26 * side, 0.48), (-0.12, 0.31 * side, 0.68), 0.04, 0.035, tuft))
        items.append(Box(head(0.318, 0.028 * side, -0.165), (0.03, 0.045, 0.075), "#fffdf5", head.rotation, bevel=0.01, rough=0.3))
    items += eyes(head, pose, 0.245, 0.15, 0.06, 0.1, spread=0.45)
    if pose == "work":
        down = 0.5 - 0.5 * math.cos(TAU * t)
        hoop = at(0.8 + 0.06 * down, 0.34 - 0.26 * down, 0.62 - 0.42 * down)
        grip = head(0.3, 0.06, -0.36 + 0.07 * math.cos(TAU * t))
        tilt = turn((0, 1, 0), 55 * (1 - down))
        ring = [hoop + tilt @ at(0.26 * math.cos(TAU * i / 16), 0.26 * math.sin(TAU * i / 16), 0) for i in range(17)]
        items.append(Blob([limb([grip, hoop + tilt @ at(-0.25, 0, 0)], 0.032, "#b5773c")], voxel=0.01, smooth=1))
        items.append(Blob([limb(ring, 0.03, "#3f7fd9")], voxel=0.01, smooth=1))
        items.append(Blob([limb([hoop, hoop + tilt @ at(0.05, 0, 0.15), hoop + tilt @ at(0.16, 0, 0.26)], [0.17, 0.11, 0.04], "#eef4f8")], voxel=0.012, smooth=2))
        bug = at(0.92, 0.04 * wave(t * 2), 0.09)
        items.append(Solid(ball(bug, (0.11, 0.1, 0.085), "#e0342f"), rough=0.3))
        items.append(Solid(ball(bug + at(0.09, 0, -0.01), (0.055, 0.06, 0.05), "#2b1d1a"), rough=0.3))
        for f, side in ((-0.03, 0.05), (0.02, -0.04)):
            items.append(Solid(ball(bug + at(f, side, 0.075), 0.024, "#2b1d1a"), rough=0.4))
    return items


def rabbit(pose, t):
    fur, pale, pink, dark = "#c9c4d2", "#fbf8f6", "#f19ab0", "#40303a"
    asleep = pose == "sleep"
    up = jump(t, 0.34) if pose == "cheer" else 0
    stretch = wave(t) if pose == "walk" and t else 0
    base = 0.36 if asleep else 0.5 + up
    body = Frame(at(0, 0, base), yaw=10, pitch=0 if asleep else 22 + 16 * stretch)
    head = Frame(at(0.42, 0.08, 0.44) if asleep else at(0.36, 0, base + 0.4), yaw=34 if asleep else 30,
                 pitch=-12 if asleep else (-8 + 4 * wave(t * 2) if pose == "work" else 4))
    parts, paws = [], []
    for side in (1, -1):
        if asleep:
            hind, fore = at(0.02, 0.3 * side, 0.09), at(0.52, 0.13 * side, 0.09)
        else:
            hind = at(-0.16 - 0.2 * stretch, 0.27 * side, 0.08 + up + 0.1 * max(0, -stretch))
            fore = at(0.4 + 0.24 * stretch, 0.14 * side, 0.09 + up + 0.14 * max(0, stretch))
            if pose == "work":
                fore = head(0.34, 0.1 * side, -0.34)
            elif pose == "cheer":
                fore = head(0.2, 0.44 * side, -0.05 + 0.1 * wave(t))
        parts += limb([body(-0.2, 0.2 * side, -0.06), hind], [0.2, 0.09], fur)
        parts += limb([body(0.26, 0.14 * side, -0.06), fore], [0.1, 0.075], fur)
        paws.append(Solid(ball(hind + at(0.12, 0, -0.005), (0.19, 0.095, 0.072), pale), rough=0.85))
        paws.append(Solid(ball(fore + at(0.03, 0, 0), (0.095, 0.08, 0.07), pale), rough=0.85))
    main = Blob([
        ball(body(-0.08, 0, 0), (0.43, 0.34, 0.33), fur, body.rotation), parts,
        ball(head(0, 0, 0), (0.32, 0.33, 0.3), fur, head.rotation),
        ball(head(0.2, 0.11, -0.1), (0.14, 0.13, 0.12), pale), ball(head(0.2, -0.11, -0.1), (0.14, 0.13, 0.12), pale),
    ], paints=[ball(body(0.22, 0, -0.14), (0.22, 0.24, 0.24), pale)], bump=0.2)
    items = [main, paws, Blob([ball(body(-0.52, 0, 0.08), 0.15, pale)], voxel=0.025, bump=0.6, smooth=2),
             Solid(ball(head(0.335, 0, -0.04), (0.035, 0.05, 0.035), pink, head.rotation), rough=0.4)]
    for side in (1, -1):
        if asleep:
            tip = (-0.6, 0.34 * side, 0.2)
        else:
            tip = (-0.18 - 0.2 * max(0, stretch), 0.27 * side + 0.03 * wave(t), 0.88 - 0.18 * abs(stretch))
        root = (-0.06, 0.12 * side, 0.22)
        items.append(leaf(head, root, tip, 0.12, 0.055, fur, head.direction(1, 0.35 * side, 0)))
        inner = tuple(a + (b - a) * 0.12 for a, b in zip(root, tip))
        items.append(leaf(head, (inner[0] + 0.05, inner[1], inner[2]), tuple(a + (b - a) * 0.86 + (0.05 if i == 0 else 0) for i, (a, b) in enumerate(zip(root, tip))),
                          0.065, 0.035, pink, head.direction(1, 0.35 * side, 0)))
        for offset in (-0.03, 0.03):
            items.append(Blob([limb([head(0.31, 0.07 * side, -0.09 + offset), head(0.34, 0.33 * side, -0.08 + offset * 2.6)],
                                    0.006, "#f4f0f4")], voxel=0.005, smooth=0))
    items += eyes(head, pose, 0.225, 0.165, 0.055, 0.1)
    if not asleep:
        items.append(Box(head(0.31, 0, -0.18), (0.028, 0.08, 0.075), "#ffffff", head.rotation, bevel=0.01, rough=0.3))
    if pose == "work":
        chew = 0.03 * wave(t * 2)
        tip, top = head(0.36 - chew, 0.02, -0.24), head(0.55, 0.3, -0.46)
        items.append(Blob([limb([tip, tip.lerp(top, 0.5), top], [0.035, 0.07, 0.085], "#f0832a")], voxel=0.015, smooth=2))
        for f, z in ((0.05, -0.08), (0.11, -0.02), (-0.01, -0.02)):
            items.append(Blob([limb([top, top + at(f, 0.08, z + 0.02)], [0.04, 0.015], "#4f9e3a")], voxel=0.012, smooth=1))
    return items


# ------------------------------------------------------------------ birds

def bird_feet(t, moving, up, color, width=0.17, ahead=0.0, height=0.3, lying=False):
    items = []
    for side, phase in ((1, 0), (-1, 0.5)):
        swing = 0.16 * wave(t, phase + 0.25) if moving else 0
        lift = 0.13 * bump(t, phase + 0.25) if moving else up
        foot = at(swing + ahead, width * side, 0.05 + lift)
        if not lying:
            items.append(Blob([limb([at(ahead - 0.04, width * side, height + up), foot], 0.045, color)], voxel=0.015, smooth=2))
        for spread in (-0.55, 0, 0.55):
            toe = foot + at(0.17 * math.cos(spread), 0.17 * math.sin(spread), -0.015)
            items.append(Blob([limb([foot, toe], [0.05, 0.028], color)], voxel=0.014, smooth=2))
    return items


def chick(pose, t, down="#ffd93b", deep="#f7b51e", cap=None):
    orange = "#f58a1f"
    asleep = pose == "sleep"
    up = jump(t, 0.34) if pose == "cheer" else (0.05 * abs(wave(t)) if pose == "walk" and t else 0)
    peck = 0.5 - 0.5 * math.cos(TAU * t) if pose == "work" else 0
    base = 0.38 if asleep else 0.58 + up
    body = Frame(at(0, 0, base), yaw=12, pitch=-30 * peck)
    if asleep:
        head = Frame(at(0.18, 0.06, 0.74), yaw=36, pitch=-14, roll=16)
    else:
        head = Frame(at(0.16 + 0.34 * peck, 0, base + 0.46 - 0.48 * peck), yaw=34, pitch=-42 * peck)
    main = Blob([ball(body(0, 0, 0), (0.45, 0.42, 0.38), down, body.rotation),
                 ball(head(0, 0, 0), (0.37, 0.38, 0.35), down, head.rotation),
                 limb([body(-0.34, 0, 0.08), body(-0.56, 0, 0.24)], [0.16, 0.05], down)], bump=0.55)
    items = [main, bird_feet(t, pose == "walk", up, orange, lying=asleep)]
    flap = (1.0 if pose == "cheer" else 0.35) * wave(t * 2)
    for side in (1, -1):
        root = body(0.1, 0.38 * side, 0.08)
        tip = body(-0.46, (0.46 + 0.34 * max(0, flap)) * side, -0.08 + (0.6 if pose == "cheer" else 0.1) * flap)
        frame = Frame((0, 0, 0))
        items.append(leaf(frame, (-root.x, -root.y, root.z), (-tip.x, -tip.y, tip.z), 0.15, 0.07, deep,
                          at(0, side, 0.3)))
    open_beak = 0.05 if pose == "cheer" else 0
    items.append(Blob([limb([head(0.32, 0, -0.035 + open_beak), head(0.53, 0, -0.08 + open_beak)], [0.1, 0.012], orange)], voxel=0.012, smooth=2))
    items.append(Blob([limb([head(0.31, 0, -0.12 - open_beak), head(0.45, 0, -0.13 - open_beak)], [0.065, 0.01], "#e0701a")], voxel=0.012, smooth=1))
    items += eyes(head, pose, 0.29, 0.17, 0.07, 0.1)
    items += cheeks(head, 0.27, 0.28, -0.1, 0.06, "#ff9a4a")
    if cap:
        items.append(Blob([ball(head(-0.04, 0, 0.27), (0.32, 0.34, 0.17), cap, head.rotation),
                           ball(head(0.27, 0, 0.24), (0.17, 0.2, 0.045), cap, head.rotation)], voxel=0.018, smooth=2))
        items.append(Solid(ball(head(-0.06, 0, 0.45), 0.055, "#ff5a4f"), rough=0.4))
    for f, s, lean in (() if cap else ((0.02, 0, 0.14), (-0.04, 0.07, -0.04), (0.04, -0.07, 0.2))):
        items.append(Blob([limb([head(f, s, 0.32), head(f + lean * 0.3, s, 0.46), head(f + lean, s * 1.4, 0.5)],
                                [0.035, 0.028, 0.01], deep)], voxel=0.01, smooth=1))
    if pose == "work":
        for f, s in ((0.82, 0.1), (0.94, -0.08), (0.7, 0.28)):
            items.append(Solid(ball(at(f, s, 0.035), (0.05, 0.04, 0.035), "#b98a4a"), rough=0.9))
    return items


def owl(pose, t):
    fur, deep, pale, orange, gold = "#8b5a3c", "#653d29", "#f0dcb8", "#f29b23", "#ffc21f"
    asleep = pose == "sleep"
    flying = pose in ("walk", "cheer")
    up = 0.14 + 0.07 * wave(t, 0.25) if pose == "walk" else (jump(t, 0.2) if pose == "cheer" else 0)
    if pose == "perch":
        up = 0.14
    base = 0.6 + up
    tilt = 16 * wave(t) if pose == "work" else (10 if asleep else 0)
    body = Frame(at(0, 0, base), yaw=38)
    head = Frame(at(0.03, 0.02, base + 0.45 - (0.08 if asleep else 0)), yaw=44 + (9 * wave(t, 0.25) if pose == "work" else 0),
                 pitch=-10 if pose == "work" else 0, roll=tilt * 0.7)
    main = Blob([ball(body(0, 0, 0), (0.4, 0.45, 0.48), fur, body.rotation),
                 ball(head(0, 0, 0), (0.43, 0.52, 0.41), fur, head.rotation),
                 limb([body(-0.2, 0, -0.3), body(-0.5, 0, -0.48)], [0.18, 0.08], deep)],
                paints=[ball(body(0.36, 0, -0.1), (0.24, 0.32, 0.38), pale, body.rotation)])
    disc = Blob([ball(head(0.315, 0.2, 0.02), (0.13, 0.245, 0.245), pale, head.rotation),
                 ball(head(0.315, -0.2, 0.02), (0.13, 0.245, 0.245), pale, head.rotation)], voxel=0.022, smooth=5)
    items = [main, disc]
    for row, z in enumerate((-0.04, -0.17, -0.3)):
        for side in ((-0.14, 0, 0.14) if row < 2 else (-0.07, 0.07)):
            points = [body(0.43 - row * 0.03, side - 0.035, z), body(0.45 - row * 0.03, side, z - 0.04), body(0.43 - row * 0.03, side + 0.035, z)]
            items.append(Blob([limb(points, 0.014, "#b98d60")], voxel=0.008, smooth=1))
    frame = Frame((0, 0, 0), yaw=38)
    for side in (1, -1):
        beat = wave(t) if pose == "walk" and t else (wave(t * 2) if pose == "cheer" else 0)
        if flying:
            root, tip = (0.02, 0.36 * side, 0.12 + base), (-0.12, 0.82 * side, 0.22 + base + 0.34 * beat)
            items.append(leaf(frame, root, tip, 0.27, 0.07, deep, frame.direction(1, 0.15 * side, -0.25)))
        else:
            root, tip = (0.0, 0.4 * side, base + 0.14), (-0.22, 0.45 * side, base - 0.4)
            if pose == "work" and side == 1:
                root, tip = (0.04, 0.38, base + 0.02), (0.52, 0.24 + 0.05 * wave(t), base - 0.04 + 0.05 * wave(t * 2))
            items.append(leaf(frame, root, tip, 0.21, 0.09, deep, frame.direction(0.2, side, 0)))
        items.append(leaf(head, (-0.02, 0.27 * side, 0.27), (-0.08, 0.5 * side, 0.6), 0.11, 0.07, deep,
                          head.direction(1, 0.2 * side, 0)))
    items += eyes(head, pose, 0.415, 0.21, 0.05, 0.172, spread=0.22, ring=gold, iris_size=0.62)
    items.append(Blob([limb([head(0.45, 0, -0.04), head(0.54, 0, -0.14), head(0.5, 0, -0.2)], [0.075, 0.042, 0.012], orange)], voxel=0.012, smooth=2))
    if flying:
        for side in (1, -1):
            for spread in (-0.05, 0.05):
                items.append(Solid(ball(body(0.12, 0.14 * side + spread, -0.5), (0.07, 0.035, 0.035), orange), rough=0.4))
    else:
        for side in (1, -1):
            for spread in (-0.07, 0, 0.07):
                items.append(Blob([limb([body(0.14, 0.16 * side, 0.1 - base + up), body(0.3, 0.16 * side + spread, 0.035 - base + up)],
                                        [0.05, 0.03], orange)], voxel=0.012, smooth=1))
    if pose == "work":
        sheet = body.turn(turn((0, 1, 0), -24))
        items.append(Box(body(0.62, 0.14, -0.04), (0.04, 0.36, 0.44), "#fffaf0", sheet, bevel=0.008, rough=0.9))
        for index in range(4):
            items.append(Box(body(0.645 - index * 0.022, 0.14, 0.08 - index * 0.075), (0.012, 0.25, 0.022), "#5b6b8c", sheet, bevel=0.004))
    if pose == "perch":
        # At rest it sits on a branch.
        bark = "#6d4526"
        items.append(Blob([limb([frame(0.25, -0.6, 0.085), frame(0.29, 0.0, 0.1), frame(0.22, 0.62, 0.09)], [0.075, 0.085, 0.065], bark),
                           limb([frame(0.24, 0.42, 0.1), frame(0.3, 0.6, 0.24)], [0.04, 0.02], bark)], voxel=0.016, smooth=1, rough=0.9))
        for tip in ((0.32, 0.74, 0.3), (0.3, 0.52, 0.33)):
            items.append(leaf(frame, (0.3, 0.6, 0.23), tip, 0.09, 0.03, "#4f9b3c", frame.direction(1, 0, 0.3)))
    return items


def penguin(pose, t):
    coat, white, orange = "#2f3b5c", "#fbfbff", "#f7981d"
    asleep = pose == "sleep"
    up = jump(t, 0.34) if pose == "cheer" else (0.05 * abs(wave(t)) if pose == "walk" and t else 0)
    waddle = 9 * wave(t) if pose == "walk" and t else 0
    bow = 0.5 - 0.5 * math.cos(TAU * t) if pose == "work" else 0
    base = (0.5 if asleep else 0.66) + up
    body = Frame(at(0.14 * bow, 0, base - 0.08 * bow), yaw=40, pitch=-58 * bow, roll=waddle)
    head = Frame(body(0.02 + (0.06 if asleep else 0), 0, 0.46 - (0.1 if asleep else 0)), yaw=44, pitch=-62 * bow - (14 if asleep else 0),
                 roll=waddle * 0.6 + (14 if asleep else 0))
    main = Blob([ball(body(0, 0, -0.04), (0.39, 0.44, 0.52), coat, body.rotation),
                 ball(head(0, 0, 0), (0.35, 0.39, 0.34), coat, head.rotation),
                 limb([body(-0.2, 0, -0.38), body(-0.52, 0, -0.5)], [0.15, 0.05], coat)],
                paints=[ball(body(0.3, 0, -0.14), (0.24, 0.34, 0.42), white, body.rotation),
                        ball(head(0.27, 0.13, 0.0), (0.17, 0.17, 0.2), white, head.rotation),
                        ball(head(0.27, -0.13, 0.0), (0.17, 0.17, 0.2), white, head.rotation),
                        ball(head(0.28, 0, -0.16), (0.16, 0.24, 0.14), white, head.rotation)], voxel=0.026, rough=0.45)
    items = [main]
    frame = Frame((0, 0, 0))
    for side in (1, -1):
        root = body(0.0, 0.4 * side, 0.12)
        if pose == "cheer":
            tip = body(0.0, (0.82 + 0.08 * wave(t, 0.3)) * side, 0.34 + 0.2 * wave(t))
        elif pose == "walk" and t:
            tip = body(-0.04, (0.72 + 0.14 * wave(t, 0.25)) * side, -0.2 + 0.2 * wave(t, 0.25 * side))
        elif pose == "work":
            tip = body(-0.1 - 0.25 * bow, (0.55 + 0.3 * bow) * side, -0.3 + 0.55 * bow)
        else:
            tip = body(-0.06, 0.55 * side, -0.32)
        items.append(leaf(frame, (-root.x, -root.y, root.z), (-tip.x, -tip.y, tip.z), 0.14, 0.055, coat,
                          body.direction(0.45, side, 0.2), rough=0.45))
        lift = 0.1 * bump(t, 0.25 if side > 0 else 0.75) if pose == "walk" else up
        for spread in (-0.45, 0.05, 0.5):
            foot = body.turn(turn((0, 0, 1), 0)) @ at(0.14, 0.2 * side, 0)
            origin = Vector((foot.x, foot.y, 0.055 + lift))
            toe = origin + body.turn() @ at(0.22 * math.cos(spread), 0.2 * math.sin(spread), 0)
            toe.z = 0.04 + lift
            items.append(Blob([limb([origin, toe], [0.075, 0.045], orange)], voxel=0.016, smooth=2))
    open_beak = 0.035 if pose == "cheer" else 0
    items.append(Blob([limb([head(0.31, 0, -0.055 + open_beak), head(0.53, 0, -0.1 + open_beak)], [0.09, 0.015], orange)], voxel=0.012, smooth=2))
    items.append(Blob([limb([head(0.3, 0, -0.115 - open_beak), head(0.46, 0, -0.14 - open_beak)], [0.065, 0.012], "#d9740f")], voxel=0.012, smooth=1))
    items += eyes(head, pose, 0.31, 0.135, 0.075, 0.085, spread=0.35)
    items += cheeks(head, 0.27, 0.27, -0.09, 0.055, "#f58fa6")
    return items


def peacock(pose, t):
    blue, teal, green, gold, navy = "#1f63d8", "#13a5a0", "#2fae59", "#f2c230", "#17246b"
    asleep = pose == "sleep"
    up = jump(t, 0.3) if pose == "cheer" else (0.035 * abs(wave(t * 2)) if pose == "walk" and t else 0)
    base = 0.34 if asleep else 0.62 + up
    stroke = wave(t) if pose == "work" else 0
    body = Frame(at(0, 0, base), yaw=30, pitch=14)
    if asleep:
        head = Frame(at(0.3, 0.06, 0.82), yaw=42, pitch=-16, roll=14)
    else:
        head = Frame(at(0.34 + 0.05 * stroke + (0.06 * wave(t * 2) if pose == "walk" and t else 0), 0, base + 0.64), yaw=40,
                     pitch=8 * stroke)
    neck = limb(curve(body(0.2, 0, 0.08), body(0.5, 0, 0.18), head(-0.08, 0, -0.12), 7), [0.2, 0.17, 0.14, 0.12, 0.11, 0.11, 0.12, 0.13], blue)
    main = Blob([ball(body(-0.04, 0, 0), (0.4, 0.3, 0.29), blue, body.rotation), neck,
                 ball(head(0, 0, 0), (0.23, 0.22, 0.21), blue, head.rotation)],
                paints=[ball(head(0.15, 0.13, 0.04), (0.12, 0.1, 0.12), "#f6f3ea", head.rotation),
                        ball(head(0.15, -0.13, 0.04), (0.12, 0.1, 0.12), "#f6f3ea", head.rotation)], voxel=0.022, rough=0.4)
    items = [main, bird_feet(t, pose == "walk", up, "#c9a06a", width=0.13, height=0.45, lying=asleep)]
    spread = 0.55 if asleep else 1.0
    shimmer = (5 * wave(t * 2) if pose == "cheer" else 2 * wave(t))
    hub = body(-0.32, 0, 0.02)
    # The open train faces the camera, behind the body.
    across = turn((0, 0, 1), -38) @ Vector((1, 0, 0))
    into = turn((0, 0, 1), -38) @ Vector((0, 1, 0))
    for ring, (count, length, color, depth) in enumerate(((11, 1.12, green, 0.16), (9, 0.86, teal, 0.08), (7, 0.6, blue, 0.02))):
        for index in range(count):
            angle = math.radians((-96 + 192 * index / (count - 1)) * spread + shimmer)
            direction = across * math.sin(angle) + Vector((0, 0, 1)) * math.cos(angle)
            root = hub + into * depth
            tip = root + direction * length * (0.8 if asleep else 1) - into * 0.04 * ring
            if tip.z < 0.1:
                tip.z = 0.1
            axis = tip - root
            z = axis.normalized()
            y = (into - z * into.dot(z)).normalized()
            rotation = Matrix((y.cross(z), y, z)).transposed().to_quaternion()
            items.append(Solid(ball(root + axis * 0.58, (0.115 + 0.02 * (2 - ring), 0.035, axis.length * 0.44), color, rotation), rough=0.45))
            if ring < 2:
                spot = root + axis * 0.86 - into * 0.045
                items.append(Solid(ball(spot, (0.082, 0.03, 0.095), gold, rotation), rough=0.4))
                items.append(Solid(ball(spot - into * 0.022, (0.052, 0.025, 0.063), navy, rotation), rough=0.25))
    items.append(leaf(Frame((0, 0, 0)), *[(-p.x, -p.y, p.z) for p in (body(0.14, 0.28, 0.06), body(-0.42, 0.32, -0.04))],
                      0.11, 0.06, teal, body.direction(0, 1, 0.2)))
    open_beak = 0.03 if pose == "cheer" else 0
    items.append(Blob([limb([head(0.2, 0, -0.02 + open_beak), head(0.36, 0, -0.09 + open_beak)], [0.065, 0.012], "#e8d29a")], voxel=0.01, smooth=2))
    items.append(Blob([limb([head(0.19, 0, -0.07 - open_beak), head(0.3, 0, -0.11 - open_beak)], [0.04, 0.01], "#c9a96a")], voxel=0.01, smooth=1))
    items += eyes(head, pose, 0.17, 0.12, 0.05, 0.068)
    for f, s in ((-0.04, -0.1), (0.0, 0.0), (0.04, 0.1)):
        stem = [head(0.0, s * 0.3, 0.2), head(f - 0.03, s, 0.4)]
        items.append(Blob([limb(stem, 0.012, navy)], voxel=0.007, smooth=0))
        items.append(Solid(ball(stem[-1], 0.045, teal), rough=0.3))
    if pose == "work":
        tip = head(0.42, -0.62, -0.08 + 0.26 * stroke)
        grip = head(0.27, -0.06, -0.09)
        items.append(Blob([limb([grip + (grip - tip) * 0.35, tip], 0.065, "#b5773c")], voxel=0.012, smooth=1))
        along_brush = (tip - grip).normalized()
        items.append(Blob([limb([tip, tip + along_brush * 0.1], 0.11, "#d9d9e0")], voxel=0.014, smooth=1))
        items.append(Blob([limb([tip + along_brush * 0.12, tip + along_brush * 0.42], [0.19, 0.03], "#e0342f")], voxel=0.016, smooth=1))
    return items


def bee(pose, t):
    yellow, black, pale, wing = "#ffc928", "#33232a", "#ffe9a8", "#e4f4ff"
    asleep = pose == "sleep"
    hover = 0.07 * wave(t) if pose == "walk" and t else 0
    base = 0.34 if asleep else 0.6 + hover + (jump(t, 0.16) if pose == "cheer" else 0)
    dip = 0.5 - 0.5 * math.cos(TAU * t) if pose == "work" else 0
    body = Frame(at(0, 0, base - 0.14 * dip), yaw=14, pitch=(0 if asleep else 14) - 24 * dip)
    head = Frame(body(0.42, 0, 0.04 - (0.06 if asleep else 0)), yaw=40, pitch=(-18 if asleep else 2) - 22 * dip, roll=12 if asleep else 0)
    abdomen = ball(body(-0.22, 0, -0.01), (0.47, 0.38, 0.37), yellow, body.rotation)
    stripes = [ball(body(f, 0, 0), (0.092, 0.6, 0.6), black, body.rotation) for f in (-0.14, -0.43)]
    torso = Blob([abdomen, limb([body(-0.55, 0, -0.02), body(-0.78, 0, -0.05)], [0.14, 0.012], black)], paints=stripes, voxel=0.024, rough=0.6, bump=0.25)
    fluff = Blob([ball(body(0.18, 0, 0.02), (0.27, 0.3, 0.3), pale, body.rotation)], voxel=0.025, bump=0.8, smooth=2)
    face = Blob([ball(head(0, 0, 0), (0.34, 0.37, 0.34), yellow, head.rotation)], voxel=0.024)
    items = [torso, fluff, face]
    beat = 0 if asleep else wave(t * 2)
    for side in (1, -1):
        root = body(0.08, 0.12 * side, 0.24)
        if asleep:
            tip = body(-0.66, 0.34 * side, 0.3)
        else:
            tip = body(-0.3 + 0.12 * beat, (0.46 - 0.1 * beat) * side, 0.66 + 0.14 * beat)
        frame = Frame((0, 0, 0))
        items.append(Solid(ball((root + tip) / 2, (0.22, 0.03, (tip - root).length / 2), wing,
                                along(tip - root) @ turn((0, 0, 1), 20 * side)), rough=0.12, alpha=0.82, emit=0.2))
        small = body(-0.5, 0.42 * side, 0.34 + 0.1 * beat)
        items.append(Solid(ball((root + small) / 2, (0.14, 0.025, (small - root).length / 2), wing, along(small - root)),
                           rough=0.12, alpha=0.82, emit=0.2))
        antenna = curve(head(0.04, 0.12 * side, 0.3), head(0.1, 0.2 * side, 0.52), head(0.3, 0.24 * side, 0.5 + 0.04 * wave(t)), 6)
        items.append(Blob([limb(antenna, 0.02, black)], voxel=0.01, smooth=1))
        items.append(Solid(ball(antenna[-1], 0.06, black), rough=0.3))
        for index, f in enumerate((0.24, -0.02, -0.28)):
            start = body(f, 0.22 * side, -0.24)
            reach = 0.04 * wave(t, index / 3) if not asleep else 0
            end = body(f + 0.08 + reach, 0.3 * side, -0.5 if not asleep else -0.34)
            if pose == "cheer" and index == 0:
                end = body(0.34, 0.52 * side, 0.1 + 0.14 * wave(t))
            elif pose == "work" and index == 0:
                end = body(0.3, 0.24 * side, -0.62)
            items.append(Blob([limb([start, end], [0.05, 0.035], black)], voxel=0.012, smooth=1))
    items += eyes(head, pose, 0.27, 0.172, 0.055, 0.13)
    items += cheeks(head, 0.27, 0.27, -0.11, 0.06, "#ff8a6a")
    if not asleep:
        items.append(Blob([limb([head(0.3, -0.09, -0.15), head(0.34, 0, -0.19), head(0.3, 0.09, -0.15)], 0.017, black)], voxel=0.01, smooth=1))
    if pose == "work":
        items.append(Blob([ball(body(0.3, 0.0, -0.72), 0.14, "#ffb511")], voxel=0.018, bump=0.9, smooth=1))
    return items


# ------------------------------------------------------------------ water

def octopus(pose, t):
    skin, deep, pale = "#ee6a78", "#d9495e", "#ffc3c4"
    asleep = pose == "sleep"
    bob = (jump(t, 0.3) if pose == "cheer" else (0.08 * wave(t) if pose == "walk" and t else 0))
    head_z = (0.66 if asleep else 0.96) + bob
    body = Frame(at(0, 0, head_z), yaw=46, roll=13 if asleep else (11 * wave(t) if pose == "work" else 0))
    head = Blob([ball(body(-0.06, 0, 0.16), (0.46, 0.5, 0.5), skin, body.rotation),
                 ball(body(0.05, 0, -0.12), (0.45, 0.47, 0.34), skin, body.rotation)], rough=0.38, voxel=0.028)
    arms, suckers = [], []
    frame = Frame((0, 0, 0), yaw=46)
    for index in range(8):
        angle = math.radians(22.5 + index * 45)
        cos, sin = math.cos(angle), math.sin(angle)
        swim = wave(t, index / 8 * 2) if pose in ("walk", "cheer") else 0
        length = 0.98
        root = frame(0.22 * cos, 0.24 * sin, head_z - 0.24)
        middle = frame(0.6 * cos, 0.66 * sin, 0.1 + 0.22 * swim + (0.1 if pose == "cheer" else 0))
        tip = frame((length + 0.14 * swim) * cos, (length + 0.14 * swim) * sin, 0.19 + 0.3 * max(0, -swim))
        if pose == "cheer" and index in (1, 2, 5, 6):
            middle = frame(0.7 * cos, 0.78 * sin, head_z - 0.2 + 0.12 * wave(t, index / 8))
            tip = frame(0.82 * cos, 0.95 * sin, head_z + 0.36 + 0.2 * wave(t, index / 8))
        if pose == "work" and index in (0, 3):
            side = 1 if index == 0 else -1
            middle = frame(0.66, 0.5 * side, head_z - 0.42)
            tip = frame(0.82, 0.14 * side, head_z - 0.22 + 0.24 * wave(t))
        if asleep:
            middle = frame(0.55 * cos, 0.6 * sin, 0.1)
            angle2 = angle + 0.7
            tip = frame(0.82 * math.cos(angle2), 0.86 * math.sin(angle2), 0.12)
        points = curve(root, middle + (middle - root) * 0.15 - at(0, 0, 0.06), tip, 9)
        if not (pose == "work" and index in (0, 3)):
            points += curve(tip, tip + (tip - points[-2]) * 1.2, tip + at(0.02 * cos, 0.02 * sin, 0.14), 3)[1:]
        radii = [max(0.04, 0.16 * (1 - i / (len(points) - 1)) + 0.045) for i in range(len(points))]
        arms += limb(points, radii, skin)
        for share in (3, 5, 7):
            suckers.append(Solid(ball(points[share] + Vector((0, 0, radii[share] * 0.82)), (0.045, 0.045, 0.02), pale), rough=0.5))
    items = [head, Blob([arms], rough=0.38, voxel=0.022, smooth=5), suckers]
    face = Frame(body(0, 0, 0), yaw=48, roll=13 if asleep else 0)
    items += eyes(face, pose, 0.44, 0.185, 0.03, 0.135, spread=0.28)
    items += cheeks(face, 0.41, 0.32, -0.14, 0.07, "#ff8f9a")
    if pose == "cheer":
        items.append(Solid(ball(face(0.48, 0, -0.19), (0.04, 0.09, 0.07), "#7a1f35", face.rotation), rough=0.5))
    elif not asleep:
        items.append(Blob([limb([face(0.46, -0.09, -0.16), face(0.49, 0, -0.2), face(0.46, 0.09, -0.16)], 0.018, "#7a1f35")], voxel=0.01, smooth=1))
    for f, s, z, r in ((0.2, 0.12, 0.58, 0.06), (0.02, -0.14, 0.64, 0.045), (0.14, 0.26, 0.46, 0.035)):
        items.append(Solid(ball(body(f, s, z), (r, r, r * 0.45), deep, body.rotation), rough=0.4))
    if pose == "work":
        shell = face(0.92, 0, -0.16 + 0.24 * wave(t))
        ridges = []
        for k in range(-3, 4):
            a = math.radians(k * 24)
            ridges += limb([shell + at(0, 0, -0.1), shell + face.rotation @ at(0, 0.2 * math.sin(a), 0.22 * math.cos(a) - 0.04)], [0.04, 0.065], "#f8d9b4" if k % 2 else "#eeb98a")
        items.append(Blob([ridges], voxel=0.014, smooth=2, rough=0.35))
    return items


def turtle(pose, t):
    skin, deep, shell, plate, rim = "#8ccc55", "#5d9e36", "#2f7d4a", "#64a843", "#e2c46a"
    asleep = pose == "sleep"
    up = jump(t, 0.3) if pose == "cheer" else (0.02 * abs(wave(t * 2)) if pose == "walk" and t else 0)
    base = (0.34 if asleep else 0.54) + up
    body = Frame(at(-0.1, 0, base), pitch=8 * wave(t) if pose == "cheer" else 0)
    dome = Blob([ball(body(0, 0, 0.14), (0.6, 0.52, 0.42), shell, body.rotation),
                 ball(body(0, 0, 0.0), (0.62, 0.54, 0.2), shell, body.rotation)], rough=0.4)
    items = [dome, Blob([ball(body(0, 0, -0.05), (0.66, 0.58, 0.11), rim, body.rotation)], voxel=0.022, smooth=4),
             Blob([ball(body(0, 0, -0.1), (0.52, 0.45, 0.14), "#f2dc93", body.rotation)], voxel=0.025)]
    plates = [(0.0, 0.0), (0.33, 0.0), (-0.33, 0.0), (0.17, 0.3), (-0.17, 0.3), (0.17, -0.3), (-0.17, -0.3), (0.47, 0.24), (-0.47, 0.22)]
    for f, s in plates:
        inside = max(0.02, 1 - (f / 0.6) ** 2 - (s / 0.52) ** 2)
        z = 0.14 + 0.42 * math.sqrt(inside)
        normal = body.direction(f / 0.36, s / 0.27, (z - 0.14) / 0.176)
        items.append(Solid(ball(body(f, s, z) - normal * 0.025, (0.145, 0.14, 0.055), plate, along(normal)), rough=0.35))
    legs = []
    for f, s, phase in ((0.36, 0.42, 0), (0.36, -0.42, 0.5), (-0.4, 0.4, 0.5), (-0.4, -0.4, 0)):
        swing = 0.17 * wave(t, phase + 0.25) if pose == "walk" else 0
        lift = 0.13 * bump(t, phase + 0.25) if pose == "walk" else up
        hip = body(f, s * 0.8, -0.08)
        if asleep:
            foot = at(f - 0.1 + (0.2 if f > 0 else -0.08), s * 1.1, 0.1)
        else:
            foot = at(f - 0.1 + swing + (0.08 if f > 0 else -0.06), s * 1.18, 0.11 + lift)
            if pose == "work" and f > 0 and s < 0:
                foot = body(1.0, -0.52 + 0.14 * wave(t), -0.08)
            if pose == "cheer" and f > 0:
                foot = body(f + 0.3, s * 1.55, 0.18 + 0.18 * wave(t))
        legs += limb([hip, foot], [0.14, 0.125], skin)
        for spread in (-0.07, 0, 0.07):
            items.append(Solid(ball(foot + at(0.115, spread, -0.055), 0.032, "#f4ecc8"), rough=0.4))
    if asleep:
        head = Frame(at(0.67, 0.1, 0.27), yaw=34, pitch=-6)
    else:
        look = 30 * wave(t) if pose == "work" else 0
        reach = 0.1 * max(0, wave(t, 0.25)) if pose == "work" else 0.03 * wave(t * 2)
        head = Frame(body(0.76 + reach, 0.0, 0.4), yaw=30 + look, pitch=10 if pose == "cheer" else 0)
    legs += limb([body(0.42, 0, 0.0), head(-0.1, 0, -0.1)], [0.17, 0.15], skin)
    legs += limb([body(-0.55, 0, -0.06), body(-0.85, 0.08 * wave(t * 2), -0.14)], [0.1, 0.02], skin)
    legs.append(ball(head(0.02, 0, 0), (0.37, 0.36, 0.33), skin, head.rotation))
    items.append(Blob([legs], voxel=0.026, rough=0.5))
    items += eyes(head, pose, 0.265, 0.18, 0.085, 0.125)
    items += cheeks(head, 0.27, 0.3, -0.1, 0.065, "#f2977a")
    if not asleep:
        items.append(Blob([limb([head(0.33, -0.12, -0.13), head(0.38, 0, -0.18), head(0.33, 0.12, -0.13)], 0.018, "#2e5a20")], voxel=0.009, smooth=1))
    for f, s in ((0.02, 0.1), (-0.1, -0.08)):
        items.append(Solid(ball(head(f, s, 0.315), (0.055, 0.055, 0.022), deep, head.rotation), rough=0.5))
    if pose == "work":
        # A magnifying glass that faces the camera and sweeps in front of the head.
        across, up_axis, plane = turn((0, 0, 1), -38) @ Vector((1, 0, 0)), Vector((0, 0, 1)), turn((0, 0, 1), -38)
        centre = body(1.14, -0.52 + 0.2 * wave(t), 0.36 + 0.08 * wave(t, 0.25))
        rim_points = [centre + across * 0.3 * math.cos(TAU * i / 14) + up_axis * 0.3 * math.sin(TAU * i / 14) for i in range(15)]
        items.append(Blob([limb(rim_points, 0.055, "#4a3b63")], voxel=0.016, smooth=1))
        items.append(Solid(ball(centre, (0.27, 0.015, 0.27), "#cdefff", plane), rough=0.08, alpha=0.5, emit=0.25))
        items.append(Solid(ball(centre - across * 0.09 + up_axis * 0.1, (0.07, 0.022, 0.045), "#ffffff", plane), emit=0.8))
        items.append(Blob([limb([centre - up_axis * 0.3, body(1.0, -0.52 + 0.14 * wave(t), -0.08)], 0.06, "#b5773c")],
                          voxel=0.016, smooth=1))
    return items


# ------------------------------------------------------------------ farmer

def lying_farmer(shirt, band):
    """Asleep on its back, head to the left, under a blanket of its own colour; the hat rests on its feet.
    It is built for the camera of the house: along x from head to feet, around the origin."""
    skin, hair, dark, straw, weave = "#f2bf96", "#6b4226", "#33211c", "#edc65c", "#d3a63d"
    spot = lambda x, y, z: Vector((x, y, z))  # not `at`, which mirrors: here x runs to the right
    head = Frame(spot(-0.72, 0, 0.27))
    # The face looks up, tipped towards the camera; the crown of the head points to the left.
    face_on = Vector((0.0, -0.6, 0.8)).normalized()
    crown_on = Vector((-1.0, 0.0, 0.0))
    # A frame looks along -X (see `at`), so its first axis is the face turned round.
    head.rotation = Matrix((-face_on, crown_on.cross(-face_on), crown_on)).transposed().to_quaternion()
    face = Blob([ball(head(0, 0, 0), (0.3, 0.32, 0.3), skin, head.rotation),
                 ball(head(0.29, 0, -0.05), 0.065, "#eda57f")], voxel=0.018)
    scalp = Blob([ball(head(-0.09, 0, 0.07), (0.29, 0.34, 0.28), hair, head.rotation)],
                 paints=[ball(head(0.26, 0, -0.06), (0.23, 0.3, 0.26), skin, head.rotation)], voxel=0.018)
    items = [face, scalp]
    items += eyes(head, "sleep", 0.26, 0.12, 0.02, 0.07, spread=0.35)
    items += cheeks(head, 0.23, 0.2, -0.09, 0.05, "#ee8f7c")
    items.append(Blob([limb([head(0.27, -0.07, -0.14), head(0.3, 0, -0.16), head(0.27, 0.07, -0.14)], 0.013, dark)],
                      voxel=0.008, smooth=1))
    # The body under the blanket, the fold of the sheet at the chest and both hands on it.
    items.append(Blob([ball(spot(-0.18, 0, 0.1), (0.36, 0.4, 0.27), shirt), ball(spot(0.34, 0, 0.08), (0.52, 0.37, 0.22), shirt),
                       ball(spot(0.82, 0, 0.1), (0.2, 0.32, 0.2), shirt)], voxel=0.025, smooth=4))
    items.append(Blob([limb([spot(-0.4, -0.36, 0.12), spot(-0.42, 0, 0.36), spot(-0.4, 0.36, 0.12)], 0.065, "#fffaf0")],
                      voxel=0.016, smooth=2))
    for side in (1, -1):
        items.append(Solid(ball(spot(-0.22, 0.13 * side, 0.37), 0.075, skin), rough=0.7))
    tip = turn((0, 1, 0), 12)
    items.append(Solid(ball(spot(0.66, -0.04, 0.33), (0.34, 0.36, 0.035), straw, tip), rough=0.9))
    items.append(Blob([ball(spot(0.66, -0.04, 0.42), (0.2, 0.21, 0.13), straw, tip)],
                      paints=[ball(spot(0.66, -0.04, 0.37), (0.27, 0.27, 0.045), band, tip)], voxel=0.016, smooth=3))
    return items


def carrot(crown, tip, length=0.34, radius=0.11):
    """A carrot hanging from its crown along `tip`, with its leaves on the other side."""
    axis = tip.normalized()
    items = [Blob([limb([crown, crown + axis * length * 0.45, crown + axis * length], [radius, radius * 0.7, 0.012],
                        "#f08a24")], voxel=0.012, smooth=1)]
    for lean in (-0.55, 0.0, 0.55):
        side = Vector((lean, -lean * 0.4, 0))
        items.append(Blob([limb([crown, crown - axis * 0.16 + side * 0.1, crown - axis * 0.3 + side * 0.22],
                                [0.03, 0.04, 0.012], "#4f9a3a")], voxel=0.01, smooth=1))
    return items


def farmer(pose, t, shirt="#d9483b", band="#d9483b"):
    """The person of the main session: walks, hoes the ground or sleeps in a bed. Standing, nothing
    of it reaches under z = 0."""
    if pose == "sleep":
        return lying_farmer(shirt, band)
    skin, denim, deep, boot = "#f2bf96", "#3f6fa8", "#2f5380", "#5e3a22"
    hair, dark, wood, metal = "#6b4226", "#33211c", "#b5773c", "#aab4bd"
    working, sowing, watering = pose == "work", pose == "sow", pose == "water"
    carrying, pulling = pose == "carry", pose == "harvest"
    walking = pose == "walk" or carrying
    # 0 with the hoe up, 1 with its blade on the ground.
    strike = 0.5 + 0.5 * math.cos(TAU * (t - 0.5)) if working else 0.0
    # 0 crouched over the carrot, 1 standing with it out of the ground.
    pull = 0.5 - 0.5 * math.cos(TAU * t) if pulling else 0.0
    stoop = 1.0 - pull if pulling else (0.25 if sowing else 0.12 if watering else 0.0)
    bob = 0.03 * abs(wave(t * 2)) if walking else -0.05 * strike - 0.16 * stoop * pulling
    hips_z = 0.6 + bob
    lean = strike + 1.1 * stoop
    body = Frame(at(0, 0, hips_z + 0.3), yaw=14, pitch=-24 * lean)
    head = Frame(at(0.04 + 0.2 * lean, 0, hips_z + 0.98 - 0.11 * lean), yaw=34, pitch=-14 * lean)
    legs, boots = [], []
    for side, phase in ((1, 0), (-1, 0.5)):
        swing = 0.24 * wave(t, phase + 0.25) if walking else (0.14 * side if working else 0.0)
        lift = 0.15 * bump(t, phase + 0.25) if walking else 0.0
        ankle = at(swing, 0.18 * side, 0.15 + lift)
        hip = at(0, 0.16 * side, hips_z)
        legs += limb([hip, hip.lerp(ankle, 0.5) + at(0.06, 0, 0), ankle], [0.15, 0.12, 0.11], denim)
        boots.append(Solid(ball(at(swing + 0.07, 0.18 * side, 0.09 + lift), (0.18, 0.13, 0.09), boot), rough=0.55))
    arms, hands = [], []
    grips = None
    if working:
        # The hoe turns in both hands: high in front, then down to the ground.
        # Towards the far side: what is nearer the camera than the boots would show below them.
        grips = (at(0.34 + 0.12 * strike, 0.04, hips_z + 0.44 - 0.3 * strike),
                 at(0.48 + 0.16 * strike, -0.2, hips_z + 0.46 - 0.4 * strike))
    if sowing:
        # One hand holds the bag, the other throws the seeds in an arc.
        cast = 0.5 - 0.5 * math.cos(TAU * t)
        grips = (at(0.22, 0.22, hips_z + 0.22), at(0.3 + 0.3 * cast, -0.34, hips_z + 0.12 + 0.16 * cast))
    elif watering:
        tip = 0.04 * wave(t)
        grips = (at(0.34, 0.12, hips_z + 0.26 + tip), at(0.4, -0.2, hips_z + 0.2 + tip))
    elif carrying:
        grips = (at(0.38, 0.14, hips_z + 0.22), at(0.4, -0.18, hips_z + 0.22))
    elif pulling:
        grips = (at(0.42, 0.06, 0.3 + 0.62 * pull), at(0.42, -0.14, 0.3 + 0.62 * pull))
    for index, (side, phase) in enumerate(((1, 0.5), (-1, 0))):
        shoulder = body(0.02, 0.29 * side, 0.2)
        if grips:
            hand = grips[index]
        else:
            swing = 0.24 * wave(t, phase + 0.25) if walking else 0.0
            hand = body(0.05 + swing, 0.46 * side, -0.24 + 0.1 * abs(swing))
        elbow = shoulder.lerp(hand, 0.5) + at(-0.04, 0.1 * side, -0.06)
        arms += limb([shoulder, elbow, hand], [0.13, 0.095, 0.08], shirt)
        hands.append(Solid(ball(hand, 0.095, skin), rough=0.7))
    main = Blob([
        ball(body(0, 0, 0), (0.29, 0.33, 0.34), shirt, body.rotation),
        ball(at(0, 0, hips_z + 0.06), (0.28, 0.32, 0.2), denim),
        legs, arms,
    ], paints=[ball(body(0.06, 0, -0.2), (0.34, 0.36, 0.22), denim, body.rotation),
               ball(body(0.28, 0, 0.0), (0.14, 0.17, 0.2), denim, body.rotation)], voxel=0.025)
    face = Blob([ball(head(0, 0, 0), (0.35, 0.37, 0.35), skin, head.rotation),
                 ball(head(0.33, 0, -0.06), 0.075, "#eda57f")], voxel=0.022)
    scalp = Blob([ball(head(-0.09, 0, 0.06), (0.34, 0.39, 0.32), hair, head.rotation)],
                 paints=[ball(head(0.3, 0, -0.08), (0.26, 0.34, 0.3), skin, head.rotation)], voxel=0.022)
    # A wide straw hat, tipped back to show the face, with a ribbon of the colour of the farmer.
    tip = head.turn(turn((0, 1, 0), -12))
    straw, weave = "#edc65c", "#d3a63d"
    brim = Solid(ball(head(-0.04, 0, 0.29), (0.56, 0.58, 0.045), straw, tip), rough=0.9)
    rim = Blob([limb([head(-0.04, 0, 0.29) + tip @ Vector((0.55 * math.cos(TAU * i / 24), 0.57 * math.sin(TAU * i / 24), 0))
                      for i in range(25)], 0.028, weave)], voxel=0.012, smooth=1)
    crown = Blob([ball(head(-0.08, 0, 0.42), (0.31, 0.33, 0.2), straw, tip)],
                 paints=[ball(head(-0.07, 0, 0.34), (0.42, 0.42, 0.065), band, tip)], voxel=0.02, smooth=4)
    items = [main, face, scalp, brim, rim, crown, boots, hands]
    for side in (1, -1):
        items.append(Solid(ball(head(0.01, 0.36 * side, -0.02), (0.06, 0.06, 0.09), skin), rough=0.7))
        items.append(Box(body(0.27, 0.15 * side, 0.12), (0.05, 0.07, 0.34), deep, body.rotation, bevel=0.015))
        items.append(Solid(ball(body(0.33, 0.14 * side, -0.02), 0.04, "#f3c73f"), rough=0.3))
    items += eyes(head, pose, 0.3, 0.14, 0.02, 0.08, spread=0.35)
    items += cheeks(head, 0.26, 0.24, -0.11, 0.06, "#ee8f7c")
    items.append(Blob([limb([head(0.31, -0.09, -0.17), head(0.35, 0, -0.2), head(0.31, 0.09, -0.17)], 0.015, dark)],
                      voxel=0.01, smooth=1))
    if sowing:
        bag, hand = grips
        items.append(Solid(ball(bag + at(0, 0, -0.04), (0.13, 0.12, 0.14), "#b98d5c"), rough=0.95))
        for k in range(5):
            fall = (t + k / 5) % 1
            spot = hand + at(0.06 + 0.2 * fall, -0.05 + 0.05 * (k % 3), -0.05 - (hand.z - 0.16) * fall)
            items.append(Solid(ball(spot, 0.028, "#f3d676"), rough=0.6))
    if watering:
        upper, lower = grips
        middle = upper.lerp(lower, 0.5) + at(0.08, 0, -0.06)
        can = "#5aa0c8"
        mouth = middle + at(0.42, -0.08, 0.0)
        items.append(Solid(ball(middle, (0.17, 0.16, 0.14), can, turn((0, 1, 0), 22)), rough=0.35))
        items.append(Blob([limb([middle + at(0.1, -0.02, -0.04), mouth], [0.045, 0.035], can),
                           limb([middle + at(-0.12, 0, 0.08), middle + at(0.02, 0, 0.22), middle + at(0.13, 0, 0.08)],
                                0.028, can)], voxel=0.012, smooth=1))
        items.append(Solid(ball(mouth, (0.05, 0.07, 0.07), "#46809f"), rough=0.35))
        for k in range(6):
            fall = (t * 2 + k / 6) % 1
            spot = mouth + at(0.05 + 0.16 * fall, -0.04 + 0.04 * (k % 3), -(mouth.z - 0.1) * fall * fall)
            items.append(Solid(ball(spot, (0.022, 0.022, 0.036), "#7cc9f2"), rough=0.2))
    if carrying:
        items += carrot(at(0.48, -0.02, hips_z + 0.46), Vector((0.1, 0, -1)), length=0.46, radius=0.15)
    if pulling:
        upper, lower = grips
        items += carrot(upper.lerp(lower, 0.5) + at(0.04, 0, 0.02), Vector((0, 0, -1)), length=0.1 + 0.3 * pull,
                        radius=0.12)
    if working:
        upper, lower = grips
        axis = (lower - upper).normalized()
        foot = at(0.76 + 0.14 * strike, -0.52, 0.62 - 0.52 * strike)
        items.append(Blob([limb([upper - axis * 0.14, lower, foot], 0.035, wood)], voxel=0.012, smooth=1))
        items.append(Box(foot + at(0.02, 0, -0.02), (0.07, 0.3, 0.14), metal, turn((0, 1, 0), -20 * strike),
                         bevel=0.012, rough=0.35))
        if strike > 0.85:
            for f, side, size in ((1.06, -0.52, 0.07), (1.0, -0.76, 0.06), (0.86, -0.82, 0.05)):
                items.append(Solid(ball(at(f, side, size * 0.8), (size, size, size * 0.8), "#8a5a34"), rough=0.95))
    return items


# Shirt and hat ribbon of each farmer: the mod shows up to four.
FARMERS = {"farmer": ("#d9483b", "#d9483b"), "farmerb": ("#f4f1e6", "#2f8a50"), "farmerc": ("#8e5bbd", "#8e5bbd"),
           "farmerd": ("#e8892b", "#2f6fa8")}

ANIMALS = {
    "octopus": octopus, "bee": bee, "owl": owl, "pig": pig, "monkey": monkey, "dog": dog, "peacock": peacock,
    "turtle": turtle, "squirrel": squirrel, "horse": horse, "rabbit": rabbit, "chick": chick, "penguin": penguin,
    "chickb": lambda pose, t: chick(pose, t, down="#fff1cf", deep="#e9c988", cap="#2f74d0"),
}
ANIMALS.update({name: (lambda pose, t, shirt=shirt, band=band: farmer(pose, t, shirt, band))
                for name, (shirt, band) in FARMERS.items()})
# Share of the picture each one fills, so a chick does not look as big as a horse.
FILL = {"horse": 1.0, "peacock": 1.0, "dog": 0.95, "pig": 0.95, "monkey": 0.98, "octopus": 1.0, "turtle": 1.0,
        "owl": 1.0, "penguin": 0.92, "squirrel": 0.96, "rabbit": 0.92, "bee": 1.0, "chick": 0.84, "chickb": 0.84,
        "farmer": 1.0, "farmerb": 1.0, "farmerc": 1.0, "farmerd": 1.0}


def loads():
    """What an animal brings back: drawn beside it as a picture of its own."""
    ridges = []
    for k in range(-3, 4):
        a = math.radians(k * 24)
        ridges += limb([(0, 0, 0), (math.sin(a) * 0.45, 0, math.cos(a) * 0.45)], [0.07, 0.12], "#f8d9b4" if k % 2 else "#eeb98a")
    hay = [Box((0, 0, 0), (0.9, 0.6, 0.55), "#e9bf4d", bevel=0.18, rough=0.95)]
    hay += [Box((x, 0, 0), (0.08, 0.64, 0.6), "#a4572f", bevel=0.03) for x in (-0.22, 0.22)]
    pollen = [Blob([ball((0, 0, 0), 0.4, "#ffb511")] + [ball((x * 0.3, y * 0.2, z * 0.3), 0.16, "#ffd23f")
                    for x, y, z in ((1, -1, 0.4), (-1, -1, 0.6), (0.2, -1, -1), (0.1, -1, 1))], voxel=0.02, smooth=1, bump=0.8)]
    return {"bee": pollen, "octopus": [Blob([ridges], voxel=0.02, smooth=2)], "horse": hay}
