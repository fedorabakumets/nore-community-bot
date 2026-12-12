"""Bake original clay characters and furnishings into transparent WebP files.

Run with Pillow and NumPy installed. The Mini App displays the baked frames.
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageColor

DEST = Path(__file__).resolve().parents[1] / "assets/pets/mini/companion"
SIZE = 528
axis = (np.arange(SIZE, dtype=np.float32) + .5 - SIZE / 2) / (SIZE / 4.2)
x, y = np.meshgrid(axis, -axis + .12)
light = np.array([-.53, .68, .51])
fill = np.array([.65, .25, .71])
rim = np.array([.48, .54, -.69])
grain = np.random.default_rng(16).normal(0, .003, x.shape)


def render(parts, name, size=384):
    depth = np.full(x.shape, -100., dtype=np.float32)
    pixels = np.zeros((*x.shape, 4), dtype=np.uint8)
    for (cx, cy, cz), (rx, ry, rz), color, degrees in parts:
        angle = np.deg2rad(degrees)
        c, s = np.cos(angle), np.sin(angle)
        u = ((x - cx) * c + (y - cy) * s) / rx
        v = (-(x - cx) * s + (y - cy) * c) / ry
        cap = 1 - u * u - v * v
        z = np.sqrt(np.maximum(0, cap))
        front = cz + rz * z
        mask = (cap > 0) & (front > depth)
        depth[mask] = front[mask]
        nx = u[mask] * c / rx - v[mask] * s / ry
        ny = u[mask] * s / rx + v[mask] * c / ry
        nz = z[mask] / rz
        normal = np.stack((nx, ny, nz), axis=1)
        normal /= np.linalg.norm(normal, axis=1, keepdims=True)
        key = np.maximum(0, normal @ light)
        bounce = np.maximum(0, normal @ fill)
        edge = np.maximum(0, normal @ rim)
        ambient = .38 + .07 * np.clip(y[mask], -1, 1)
        base = np.array(ImageColor.getrgb(color)) / 255
        direct = (.55 * key + .15 * bounce + .10 * edge + ambient + grain[mask])[:, None]
        gloss = np.maximum(0, normal @ np.array([-.29, .37, .88])) ** 24
        rgb = base * direct + key[:, None] * np.array([.08, .045, .023]) + gloss[:, None] * .063
        pixels[mask, :3] = np.clip(rgb * 255, 0, 255)
        pixels[mask, 3] = 255
    im = Image.fromarray(pixels).resize((size, size), Image.Resampling.LANCZOS)
    im.save(DEST / (name + ".webp"), quality=86, method=6)


def pet(species, pose):
    palette = {
        "cat": ("#b1a7ce", "#f0d7dc", "#8b729f"),
        "dog": ("#c18a61", "#f7daa9", "#6f423e"),
        "fox": ("#e38345", "#ffdfb6", "#824746"),
        "raccoon": ("#9ca5b0", "#e0e0d5", "#536171"),
        "dragon": ("#8cb9aa", "#d9d59f", "#689080"),
    }
    main, cream, dark = palette[species]
    sleepy = pose == "sleep"
    sad = pose == "sad"
    eyes = "#372835"
    parts = []

    def shape(cx, cy, cz, rx, ry, rz, color, angle=0):
        if sleepy:
            cx, cy = cx + cy * .16, cy * .70 - .34
            ry *= .74
            angle -= 11
        if sad:
            cy = cy * .92 - .08
            ry *= .94
        parts.append(((cx, cy, cz), (rx, ry, rz), color, angle))

    if species != "dragon":
        shape(.88, -.86, -.4, .77, .23, .27, dark, 29)
        shape(1.37, -.62, -.37, .30, .20, .22, cream if species == "fox" else main, 34)
    else:
        for side in (-1, 1):
            shape(side * .77, -.33, -.38, .55, .28, .15, dark, side * 32)
            shape(side * .91, -.29, -.36, .44, .16, .15, main, side * 28)

    shape(0, -.62, -.05, .72, .68, .60, main)
    shape(0, -.63, .37, .41, .47, .28, cream)
    for side in (-1, 1):
        shape(side * .53, -.75, .21, .28, .40, .32, main, side * -17)
        shape(side * .38, -1.14, .49, .31, .19, .29, cream, side * 7)
        if species == "dog":
            shape(side * .66, .40, -.03, .31, .55, .29, dark, side * 15)
        elif species == "raccoon":
            shape(side * .61, .94, -.12, .28, .29, .22, dark, side * -18)
            shape(side * .61, .98, .04, .18, .19, .14, cream)
        else:
            long = .45 if species == "fox" else .36
            shape(side * .58, .92, -.08, .21, long, .23, main, side * -23)
            shape(side * .61, .97, .060, .13, long * .72, .15, "#e29c99", side * -23)
        if species == "dragon":
            shape(side * .34, 1.12, .12, .12, .27, .16, cream, side * -28)

    shape(0, .35, .02, .83, .67, .69, main)
    for side in (-1, 1):
        if species == "raccoon":
            shape(side * .38, .40, .50, .33, .24, .20, dark, side * 12)
        elif species == "fox":
            shape(side * .34, .17, .46, .42, .20, .22, cream, side * 23)
        shape(side * .48, .20, .55, .16, .085, .06, "#de8d88")
        eye_x, eye_y = side * .34, .47
        if sleepy:
            shape(eye_x, eye_y, .639, .12, .023, .044, eyes, -side * 9)
        else:
            shape(eye_x, eye_y, .632, .117, .146 if sad else .167, .089, eyes, side * 5)
            shape(eye_x - .027, eye_y + .054, .711, .037, .04, .014, "#fff5db")
            shape(eye_x + .045, eye_y - .051, .706, .015, .015, .012, "#ebbaa8")
        if sad:
            shape(eye_x, .69, .56, .111, .028, .047, dark, -side * 22)
    shape(0, .144, .59, .32 if species in ("dog", "dragon") else .26, .165, .20, cream)
    shape(0, .216, .784, .10, .061, .041, dark if species == "dragon" else eyes)
    shape(0, .091 if not sad else .074, .788, .049 if not sleepy else .025, .018 if sad else .037, .017, eyes)
    if not sad and not sleepy:
        shape(0, .075, .805, .026, .012, .008, "#db8b89")
    return parts


def props():
    return {
        "cushion": [
            ((0, -.35, 0), (1.72, .65, .44), "#8f404c", 2),
            ((0, -.26, .23), (1.62, .53, .36), "#b65c69", 2),
        ],
        "basket": [
            ((0, -.13, 0), (1.75, .86, .51), "#875f4c", 0),
            ((0, -.09, .30), (1.61, .62, .32), "#aa7856", 0),
            ((0, -.13, .52), (1.39, .44, .26), "#604d52", 0),
            *[((i * .235, -.48 + i * i * .006, .53), (.119, .23, .12), "#b6855c", i * -3)
              for i in range(-6, 7)],
        ],
        "lamp": [
            ((0, -1.06, 0), (.6, .16, .24), "#8c5a46", 0),
            ((0, -.50, .02), (.10, .56, .12), "#c69263", 0),
            ((0, .31, .0), (.64, .70, .31), "#d29968", -12),
            ((.095, .34, .28), (.52, .60, .12), "#ffe0a2", -12),
            ((.24, .47, .44), (.37, .39, .08), "#fff0bc", -12),
        ],
        "fern": [
            ((0, -.86, .06), (.50, .43, .28), "#9c514e", 0),
            ((0, -.56, .12), (.57, .15, .29), "#bc7567", 0),
            *[((direction * i * .17, -.46 + i * .25, .31), (.15, .29, .08),
               "#719271" if i % 2 else "#93ac78", direction * -55)
              for direction in (-1, 1) for i in range(1, 7)],
        ],
        "scarf": [
            ((0, .10, .02), (1.47, .30, .30), "#ab354a", -5),
            ((.66, -.36, .23), (.26, .52, .17), "#bd4554", -27),
            ((.72, -.24, .33), (.23, .24, .18), "#d06670", 0),
        ],
        "collar": [
            ((0, .03, 0), (1.43, .29, .27), "#a66f4c", 0),
            ((0, -.25, .27), (.29, .32, .13), "#e8ac61", 0),
            ((0, -.25, .39), (.15, .16, .055), "#a76b43", 0),
        ],
    }


if __name__ == "__main__":
    DEST.mkdir(parents=True, exist_ok=True)
    for species in ("cat", "dog", "fox", "raccoon", "dragon"):
        for pose in ("happy", "sad", "sleep"):
            render(pet(species, pose), f"{species}-{pose}")
    for name, parts in props().items():
        render(parts, name, 240)
