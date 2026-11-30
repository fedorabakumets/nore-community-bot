from urllib.parse import parse_qs, urlsplit

from community_bot.main import create_dispatcher
from community_bot.routers.inline import (
    SECTIONS,
    launch_button,
    media_results,
    normalized,
    section_link,
    section_result,
)


def test_inline_router_is_polled():
    assert "inline_query" in create_dispatcher().resolve_used_update_types()


def test_inline_menu_and_launch_button(monkeypatch):
    monkeypatch.setenv("MINIAPP_URL", "https://example.com/?lang=ru")
    for section in ("home", "wallet", "shop"):
        button = launch_button(section)
        params = parse_qs(urlsplit(button.web_app.url).query)
        assert params["nora_inline_route"] == [f"nora_to_{section}"]
        assert params["lang"] == ["ru"]
    assert normalized("  КошелЁк  ") == "кошелек"
    assert section_link("nora_bot", "lobby").endswith("?startapp=nora_lobby")
    results = [section_result("nora_bot", item) for item in SECTIONS]
    assert len({result.id for result in results}) == len(results)
    assert all(result.input_message_content.message_text.startswith("Нора ·") for result in results)


def test_image_results_reject_duplicates_and_incompatible_urls():
    valid = {"image": "https://example.com/a.jpg", "thumbnail": "https://example.com/t.jpg"}
    rows = [valid, valid, {"image": "http://example.com/b.jpg", "thumbnail": valid["thumbnail"]},
            {"image": "https://example.com/c.png", "thumbnail": valid["thumbnail"]}]
    photos = media_results("картинки", rows)
    assert len(photos) == 1
    assert photos[0].photo_url == valid["image"]
    gifs = media_results("гиф", [{"image": "https://example.com/a.gif", "thumbnail": valid["thumbnail"]}, valid])
    assert len(gifs) == 1
    assert gifs[0].gif_url.endswith(".gif")
