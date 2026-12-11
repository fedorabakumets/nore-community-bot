# Pet item models

The Mini App uses transparent, pre-rendered WebP images from these real GLB
models. No model viewer, remote model requests, or WebGL runs on the pet screen.

| Item ID | Original model | Author / license |
| --- | --- | --- |
| cushion | pillow.glb (laid flat, recolored red for the render) | Kenney, CC0 |
| basket | loungeChairRelax.glb | Kenney, CC0 |
| lamp | lampRoundTable.glb | Kenney, CC0 |
| fern | pottedPlant.glb | Kenney, CC0 |
| scarf | Original torus, knot and ribbon geometry | NORA, CC0 |
| collar | Original collar and amber pendant geometry | NORA, CC0 |
| crown | Original seven-point crown and gems | NORA, CC0 |
| halo | Original orbital ring and stars | NORA, CC0 |

Kenney source: https://kenney.nl/assets/furniture-kit
Author's download on OpenGameArt: https://opengameart.org/content/furniture-kit
The GLB files came from the byte-preserving Furniture Kit 2.0 mirror:
https://github.com/WaviestSun/atelier-packs/releases/tag/packs-2
The included upstream license is retained as `KENNEY-CC0.txt`.
The original NORA accessory models and their baked images are dedicated to CC0:
https://creativecommons.org/publicdomain/zero/1.0/

The existing six item IDs and prices are preserved, so previous purchases and
saved outfits still work. Labels now describe the replacement furniture.

Reproduce the renders with `tools/render_pet_items.py` and
`tools/pet-items-renderer.js`. Install `three@0.187.0` outside the production
repository and provide the path to its package and to a local Chromium binary.
Example:

```sh
python tools/render_pet_items.py --three /tmp/pet-render/node_modules/three --chromium /path/to/chromium
```

All models are local source assets; they are not fetched from the author at
runtime. Effects use brief CSS opacity/transform animations and honor reduced
motion. Public gallery cards and comparison pets remain still.
