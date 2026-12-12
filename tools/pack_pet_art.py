"""Encode Blender's pet item PNGs as mobile WebP cards and turntables."""

import argparse
from pathlib import Path

from PIL import Image

DEST = Path(__file__).resolve().parents[1] / 'assets/pets/mini/companion'
ITEMS = ('cushion', 'basket', 'lamp', 'fern', 'scarf', 'scarf-fit', 'collar', 'crown', 'halo')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stills', type=Path)
    parser.add_argument('turntables', type=Path)
    args = parser.parse_args()
    for item in ITEMS:
        with Image.open(args.stills / f'{item}.png') as source:
            still = source.convert('RGBA')
        still = still.crop(still.getbbox())
        still.thumbnail((340, 340), Image.Resampling.LANCZOS)
        still.save(DEST / f'{item}.webp', quality=87, method=6)
        if item == 'scarf-fit':
            continue
        size = 224
        atlas = Image.new('RGBA', (4 * size, 3 * size))
        for frame in range(12):
            with Image.open(args.turntables / f'{item}-{frame:02d}.png') as source:
                image = source.convert('RGBA').resize((size, size), Image.Resampling.LANCZOS)
            atlas.paste(image, ((frame % 4) * size, (frame // 4) * size))
        atlas.save(DEST / f'{item}-turn.webp', quality=80, method=6)


if __name__ == '__main__':
    main()
