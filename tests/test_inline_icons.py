from io import BytesIO

from PIL import Image

from community_bot.inline_icons import ICONS, icon_url, render_icon
from community_bot.routers.inline import SECTIONS, SEARCH, section_result, search_menu


def test_all_menu_icons_are_valid_pngs(monkeypatch):
    monkeypatch.setenv("MINIAPP_URL", "https://nora.example/")
    for name in set(ICONS.values()):
        image = Image.open(BytesIO(render_icon(name)))
        assert image.format == "PNG"
        assert image.size == (96, 96)
    for key, *_ in (*SECTIONS, *SEARCH):
        assert icon_url(key).startswith("https://nora.example/inline-icons/v1/")
    results = [section_result("nora_bot", item) for item in SECTIONS] + search_menu("nora_bot")
    assert all(result.thumbnail_url and result.thumbnail_width == 96 for result in results)
