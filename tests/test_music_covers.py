import io
from types import SimpleNamespace

from PIL import Image

from community_bot import music_covers as covers
from community_bot.profile_track import track_summary
from community_bot.routers import song_requests


def test_catalog_uses_album_cover_and_normalizes():
    raw = "//avatars.mds.yandex.net/get-music-content/1/abc/%%"
    item = {"id": 123, "title": "Track", "albums": [{"id": 456, "coverUri": raw}]}
    assert song_requests._parse_catalog_tracks([item], 1)[0].cover == raw.replace("//", "https://", 1).replace(
        "%%", "200x200"
    )
    assert covers.normalize_cover("https://avatars.mds.yandex.net.evil.test/a") is None
    assert covers.normalize_cover("https://avatars.yandex.net/a/../b") is None


def test_signed_legacy_catalog_and_telegram_thumbnail(monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "test-token")
    track = {"file_id": "catalog:123", "title": "Song", "artist": "Artist", "duration": 120, "revision": "r"}
    url = track_summary(track)["cover"]
    _, _, payload, signature = url.split("/")
    assert covers._decode(payload, signature, "test-token")["id"] == "123"
    assert covers._decode(payload, "0" * 64, "test-token") is None
    thumb = {**track, "file_id": "telegram", "cover_file_id": "thumbnail"}
    url = track_summary(thumb)["cover"]
    _, _, payload, signature = url.split("/")
    assert covers._decode(payload, signature, "test-token")["thumb"] == "thumbnail"
    assert "cover_file_id" not in track_summary(thumb)


def test_optimized_jpeg_and_disk_limit(tmp_path, monkeypatch):
    monkeypatch.setattr(covers, "MAX_FILES", 2)
    raw = io.BytesIO()
    Image.new("RGB", (1000, 800)).save(raw, "PNG")
    data = covers._jpeg(raw.getvalue())
    with Image.open(io.BytesIO(data)) as image:
        assert image.format == "JPEG"
        assert max(image.size) == 320
    for name in ("first", "second", "third"):
        covers._store(tmp_path / (name + ".jpg"), data)
    assert len(list(tmp_path.glob("*.jpg"))) == 2
    assert covers._read(tmp_path / "third.jpg") == data


async def test_lazy_catalog_lookup_and_shared_disk_hit(tmp_path, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "test-token")
    calls = []
    url = covers.catalog_cover("987")
    _, _, payload, signature = url.split("/")
    request = SimpleNamespace(
        app={"settings": SimpleNamespace(bot_token="test-token"), "db": SimpleNamespace(path=tmp_path / "db")},
        match_info={"payload": payload, "signature": signature},
    )

    async def resolve(request, data):
        calls.append(data["id"])
        return b"fake jpeg"

    monkeypatch.setattr(covers, "_resolve", resolve)
    first = await covers.serve(request)
    second = await covers.serve(request)
    assert first.body == second.body == b"fake jpeg"
    assert calls == ["987"]
    request.match_info["signature"] = "0" * 64
    assert (await covers.serve(request)).status == 404
