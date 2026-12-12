"""Bake small transparent item renders from real GLB models, with no runtime WebGL.

Requires Pillow, Playwright, a Chromium executable and npm package three@0.187.0.
Example: python tools/render_pet_items.py --three /tmp/pet-render/node_modules/three --chromium /tmp/chromium
"""

import argparse
import base64
import io
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ITEMS = ("cushion", "basket", "lamp", "fern", "scarf", "collar", "crown", "halo")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--three", required=True, type=Path)
    parser.add_argument("--chromium", required=True)
    args = parser.parse_args()

    class Handler(SimpleHTTPRequestHandler):
        def translate_path(self, path):
            if path.startswith("/three/"):
                relative = Path(path.removeprefix("/three/"))
                if ".." in relative.parts:
                    return str(ROOT / "missing")
                return str(args.three / relative)
            return super().translate_path(path)

        def log_message(self, *_):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    dest = ROOT / "assets/pets/mini/companion"
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=args.chromium, args=["--no-sandbox"])
            page = browser.new_page()
            page.goto(f"http://127.0.0.1:{server.server_port}/")
            page.set_content('<script type="importmap">{"imports":{"three":"/three/build/three.module.js"}}</script>'
                             '<script type="module" src="/tools/pet-items-renderer.js"></script>')
            page.wait_for_function("typeof window.renderItem === 'function'")
            for item in ITEMS:
                result = page.evaluate("id => renderItem(id)", item)
                data = base64.b64decode(result["image"].split(",", 1)[1])
                image = Image.open(io.BytesIO(data)).convert("RGBA")
                bounds = image.getbbox()
                if not bounds:
                    raise ValueError(f"Empty render: {item}")
                image = image.crop(bounds)
                image.thumbnail((384, 384), Image.Resampling.LANCZOS)
                image.save(dest / (item + ".webp"), quality=94, method=6)
                if result["glb"]:
                    (dest / "models" / (item + ".glb")).write_bytes(base64.b64decode(result["glb"]))
                print(item, image.size)
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
