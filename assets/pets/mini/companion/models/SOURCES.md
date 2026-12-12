# Pet item models

The shop, fitting, home and comparison screens use local transparent WebP renders.
The inspector rotates through 12 renders on demand. The Mini App does not load
any remote models or run a WebGL renderer for pet items.

| Item ID | Studio asset | Source |
| --- | --- | --- |
| cushion | Throw Cushion Set, isolate the single cushion with tassels | [Grab3D, CC0](https://grab3d.com/models/furniture/cushion/) |
| basket | Papasan Chair | [Grab3D, CC0](https://grab3d.com/models/furniture/papasan-chair/) |
| lamp | Table Lamp, remove the cord | [Grab3D, CC0](https://grab3d.com/models/furniture/table-lamp/) |
| fern | Monstera Plant | [Grab3D, CC0](https://grab3d.com/models/nature/monstera-plant/) |
| scarf | Knit Scarf, tinted red for the catalog. Separate fitted geometry follows the character. | [Grab3D, CC0](https://grab3d.com/models/props/scarf/) and bundled NORA scarf |
| crown | Crown with a velvet insert and cabochons | [Grab3D, CC0](https://grab3d.com/models/props/crown/) |
| collar | Bundled NORA amber pendant and collar | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| halo | Bundled NORA orbital ring and stars | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |

Download the six Grab3D GLBs linked above into a local input directory, named
by item ID. Keep `collar`, `halo` and the fitted scarf in this directory of
bundled models, where the renderer picks them up automatically.

| Item ID | SHA-256 of the downloaded GLB |
| --- | --- |
| cushion | `46aae07e9b5cbc86967cdc27089dac142c886932d6013aef2dc2152547ca058c` |
| basket | `b8a8c8b654fab80e22aba8cbff69f3af2042bd2be9e6368d57f65a2ebdc46b83` |
| lamp | `b3a1caad95f708f7d8469586ab74c6949ae48726318c9984a48333f65520f89b` |
| fern | `62a29055cb18cef6bc8d4b2fae3c52b5d455b6f100893a6e6299d89d661a3822` |
| scarf | `5c8f12bdf69024a339c3093c833dd7ee3c6e4938db0dae4db8674c821c54a37e` |
| crown | `9fe12988cee6d2e1c0ae4a4f73489f7b4363fcf7161d1d563310cf5ff853a35b` |

From the repository root with Blender 4.3 and Pillow:

```sh
blender -b --python tools/render_pet_materials.py -- /tmp/item-input /tmp/item-stills
blender -b --python tools/render_pet_materials.py -- /tmp/item-input /tmp/item-turn --turntable
python tools/pack_pet_art.py /tmp/item-stills /tmp/item-turn
```

The earlier Kenney GLBs remain in this folder for the previous render pipeline.
See [Furniture Kit](https://kenney.nl/assets/furniture-kit) and `KENNEY-CC0.txt`.
