"""Small, public, monochrome Telegram inline menu thumbnails."""
from __future__ import annotations

import os
from functools import lru_cache
from io import BytesIO
from urllib.parse import urlsplit

from aiohttp import web
from PIL import Image, ImageDraw

ICONS = {
    "приложение": "home", "кошелек": "wallet", "магазин": "shop", "профиль": "profile",
    "share-profile": "profile", "топ": "chart", "игры": "games", "дурак": "cards",
    "покер": "poker", "баррикада": "shield", "dot": "dot", "кубы": "dice", "нора": "nora",
    "аноним": "chat", "питомец": "pet", "события": "calendar", "уведомления": "bell",
    "картинки": "image", "гиф": "gif", "мем": "smile", "музыка": "music",
    "song": "music", "видео": "video", "video": "video", "стикер": "sticker",
    "ии": "ai", "ai": "ai", "empty": "home",
}


def icon_url(key: str) -> str | None:
    name = ICONS.get(key)
    parts = urlsplit(os.getenv("MINIAPP_URL", "").strip())
    if not name or parts.scheme != "https" or not parts.netloc:
        return None
    return f"https://{parts.netloc}/inline-icons/v1/{name}.png"


@lru_cache(maxsize=32)
def render_icon(name: str) -> bytes:
    if name not in ICONS.values():
        raise KeyError(name)
    im = Image.new("RGB", (192, 192), "#111113")
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((12, 12, 180, 180), radius=42, fill="#212124")
    ink = "#f3f3f5"
    width = 8

    def line(*points):
        d.line(points, fill=ink, width=width, joint="curve")

    def box(coords, radius=8):
        d.rounded_rectangle(coords, radius=radius, outline=ink, width=width)

    def circle(coords, fill=False):
        if fill:
            d.ellipse(coords, fill=ink)
        else:
            d.ellipse(coords, outline=ink, width=width)

    if name == "home":
        line((43, 91), (96, 46), (149, 91))
        line((57, 82), (57, 145), (82, 145), (82, 113), (110, 113), (110, 145), (135, 145), (135, 82))
    elif name == "wallet":
        box((42, 57, 149, 137), 13)
        line((49, 57), (126, 43), (136, 57))
        box((109, 82, 154, 113), 8)
        circle((119, 94, 127, 102), True)
    elif name == "shop":
        box((47, 75, 145, 147), 10)
        d.arc((75, 42, 117, 101), 180, 360, fill=ink, width=width)
    elif name == "profile":
        circle((76, 43, 116, 83))
        d.arc((43, 96, 149, 169), 180, 360, fill=ink, width=width)
    elif name == "chart":
        line((45, 145), (148, 145))
        for x, y in ((60, 109), (96, 82), (132, 49)):
            line((x, 137), (x, y))
    elif name == "games":
        box((40, 65, 152, 130), 27)
        line((59, 97), (87, 97))
        line((73, 83), (73, 111))
        circle((113, 85, 125, 97), True)
        circle((130, 102, 142, 114), True)
    elif name in {"cards", "poker"}:
        box((49, 47, 110, 133), 8)
        d.rounded_rectangle((80, 63, 143, 149), radius=8, fill="#212124", outline=ink, width=width)
        line((111, 84), (98, 106), (111, 128), (124, 106), (111, 84))
    elif name == "shield":
        line((96, 43), (143, 61), (140, 111), (122, 135), (96, 151),
             (70, 135), (52, 111), (49, 61), (96, 43))
        line((75, 97), (90, 112), (119, 80))
    elif name in {"dot", "nora"}:
        circle((47, 47, 145, 145))
        circle((84, 84, 108, 108), True)
    elif name == "dice":
        box((48, 48, 144, 144), 18)
        for x, y in ((70, 70), (122, 70), (96, 96), (70, 122), (122, 122)):
            circle((x-6, y-6, x+6, y+6), True)
    elif name == "chat":
        box((43, 52, 149, 125), 23)
        line((69, 122), (61, 145), (96, 125))
        for x in (72, 96, 120):
            circle((x-4, 85, x+4, 93), True)
    elif name == "pet":
        for x, y in ((63, 73), (86, 56), (111, 56), (133, 73)):
            circle((x-10, y-12, x+10, y+12), True)
        d.ellipse((66, 94, 127, 142), fill=ink)
    elif name == "calendar":
        box((45, 53, 147, 145), 12)
        line((45, 83), (147, 83))
        line((72, 42), (72, 67))
        line((120, 42), (120, 67))
        circle((89, 106, 103, 120), True)
    elif name == "bell":
        d.arc((62, 42, 130, 117), 180, 360, fill=ink, width=width)
        line((62, 79), (62, 109), (48, 128), (144, 128), (130, 109), (130, 79))
        d.arc((83, 125, 109, 151), 0, 180, fill=ink, width=width)
    elif name == "image":
        box((43, 48, 149, 144), 12)
        circle((65, 65, 82, 82), True)
        line((45, 130), (83, 96), (104, 115), (125, 88), (148, 112))
    elif name in {"gif", "video"}:
        box((42, 57, 150, 135), 13)
        line((82, 76), (115, 96), (82, 116), (82, 76))
        if name == "gif":
            line((53, 43), (139, 43))
    elif name == "music":
        line((85, 122), (85, 54), (137, 43), (137, 108))
        line((85, 72), (137, 61))
        d.ellipse((56, 111, 87, 139), fill=ink)
        d.ellipse((108, 97, 139, 125), fill=ink)
    elif name in {"smile", "sticker"}:
        circle((45, 45, 147, 147))
        circle((70, 76, 82, 88), True)
        circle((110, 76, 122, 88), True)
        d.arc((71, 92, 121, 127), 0, 180, fill=ink, width=width)
        if name == "sticker":
            line((116, 143), (116, 119), (143, 119))
    elif name == "ai":
        line((96, 42), (110, 81), (150, 96), (110, 111), (96, 150),
             (82, 111), (42, 96), (82, 81), (96, 42))
    output = BytesIO()
    im.resize((96, 96), Image.Resampling.LANCZOS).save(output, format="PNG", optimize=True)
    return output.getvalue()


async def serve_icon(request):
    try:
        data = render_icon(request.match_info["name"])
    except KeyError:
        raise web.HTTPNotFound() from None
    return web.Response(body=data, content_type="image/png")
