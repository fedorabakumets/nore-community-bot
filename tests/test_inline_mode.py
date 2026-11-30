from types import SimpleNamespace
from unittest.mock import AsyncMock
from urllib.parse import parse_qs, urlsplit

import pytest

from community_bot.main import create_dispatcher
from community_bot.routers.inline import handle_inline, launch_button, photo_query, photo_results


def test_inline_router_is_polled():
    assert "inline_query" in create_dispatcher().resolve_used_update_types()


def test_inline_launch_button(monkeypatch):
    monkeypatch.setenv("MINIAPP_URL", "https://example.com/?lang=ru")
    button = launch_button()
    params = parse_qs(urlsplit(button.web_app.url).query)
    assert params["nora_inline_route"] == ["nora_to_home"]
    assert params["lang"] == ["ru"]
    assert photo_query("  фото  котики ") == "котики"


def test_photo_results_reject_duplicates_and_incompatible_urls():
    valid = {"image": "https://example.com/a.jpg", "thumbnail": "https://example.com/t.jpg"}
    rows = [valid, valid, {"image": "http://example.com/b.jpg", "thumbnail": valid["thumbnail"]},
            {"image": "https://example.com/c.png", "thumbnail": valid["thumbnail"]},
            {"image": "https://example.com/a.gif", "thumbnail": valid["thumbnail"]}]
    photos = photo_results(rows)
    assert len(photos) == 1
    assert photos[0].photo_url == valid["image"]


@pytest.mark.asyncio
async def test_empty_inline_has_only_launch_and_queries_return_photos(monkeypatch):
    from community_bot.routers import inline

    search = AsyncMock(return_value=[{
        "image": "https://example.com/a.jpg", "thumbnail": "https://example.com/t.jpg",
    }])
    monkeypatch.setattr(inline, "search_cached", search)
    query = SimpleNamespace(query="", answer=AsyncMock())
    await handle_inline(query)
    assert query.answer.await_args.kwargs["results"] == []
    search.assert_not_awaited()
    query.query = "котики"
    await handle_inline(query)
    search.assert_awaited_once_with("котики")
    assert len(query.answer.await_args.kwargs["results"]) == 1
