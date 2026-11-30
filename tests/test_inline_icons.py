from io import BytesIO

from PIL import Image

from community_bot.inline_icons import ICONS, icon_url, render_icon


def test_all_menu_icons_are_valid_pngs(monkeypatch):
    monkeypatch.setenv("MINIAPP_URL", "https://nora.example/")
    for name in set(ICONS.values()):
        image = Image.open(BytesIO(render_icon(name)))
        assert image.format == "PNG"
        assert image.size == (96, 96)
    for key in ICONS:
        assert icon_url(key).startswith("https://nora.example/inline-icons/v1/")
