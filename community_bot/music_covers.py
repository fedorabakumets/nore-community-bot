"""Shared, bounded artwork cache. No audio downloads and no arbitrary URL proxy."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import io
import json
import os
import re
import time
from collections import OrderedDict
from pathlib import Path
from threading import Lock
from uuid import uuid4
from weakref import WeakValueDictionary

import aiohttp
from aiohttp import web

ARTIST_COVER = "/game/dedzytwo-playlist.jpg"
MAX_SOURCE = 2 * 1024 * 1024
MAX_CACHE = 48 * 1024 * 1024
MAX_FILES = 2048
_ID = re.compile(r"[0-9]{1,20}")
_CDN = re.compile(r"https://avatars(?:\.mds)?\.yandex\.net/[A-Za-z0-9_./-]{1,700}")
_locks = WeakValueDictionary()
_slots = asyncio.Semaphore(2)
_pending = 0
_negative = OrderedDict()
_disk_lock = Lock()


def normalize_cover(value):
    if not isinstance(value, str):
        return None
    value = value.strip().removeprefix("https://").removeprefix("http://").removeprefix("//")
    value = "https://" + value.replace("%%", "200x200")
    return value if _CDN.fullmatch(value) and ".." not in value.split("/") else None


def cover_from_catalog(item):
    albums = item.get("albums")
    candidates = [item.get("coverUri"), item.get("ogImage")]
    if isinstance(albums, list):
        for album in albums:
            if isinstance(album, dict):
                candidates.extend((album.get("coverUri"), album.get("ogImage")))
    return next((url for value in candidates if (url := normalize_cover(value))), None)


def _sign(payload, secret):
    return hmac.new(secret.encode(), ("nora-art-v1:" + payload).encode(), hashlib.sha256).hexdigest()


def _url(data, secret=None):
    secret = secret if secret is not None else os.getenv("BOT_TOKEN", "").strip()
    if not secret:
        return None
    payload = base64.urlsafe_b64encode(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())
    encoded = payload.decode().rstrip("=")
    return "/music-art/" + encoded + "/" + _sign(encoded, secret)


def catalog_cover(catalog_id, source=None):
    source = normalize_cover(source)
    if not isinstance(catalog_id, str) or not _ID.fullmatch(catalog_id):
        return source
    return _url({"id": catalog_id, "src": source}) or source


def track_cover(track):
    if track.get("cover") == ARTIST_COVER:
        return ARTIST_COVER
    catalog_id = track.get("catalog_id")
    if not catalog_id and str(track.get("file_id", "")).startswith("catalog:"):
        catalog_id = track["file_id"][8:]
    if isinstance(catalog_id, str) and _ID.fullmatch(catalog_id):
        return catalog_cover(catalog_id, track.get("cover"))
    source = normalize_cover(track.get("cover"))
    if source:
        return _url({"src": source}) or source
    thumbnail = track.get("cover_file_id")
    artist = str(track.get("artist") or "").strip()[:160]
    title = str(track.get("title") or "").strip()[:160]
    if isinstance(thumbnail, str) and len(thumbnail) <= 512 and thumbnail:
        return _url({"thumb": thumbnail, "artist": artist, "title": title, "duration": track.get("duration", 0)})
    if artist and title and artist.casefold() not in {"неизвестный исполнитель", "неизвестен", "unknown"}:
        return _url({"artist": artist, "title": title, "duration": track.get("duration", 0)})
    return None


def _decode(payload, signature, secret):
    if len(payload) > 2400 or not re.fullmatch(r"[A-Za-z0-9_-]+", payload):
        return None
    if not hmac.compare_digest(_sign(payload, secret), signature):
        return None
    try:
        data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    except (ValueError, UnicodeError):
        return None
    return data if isinstance(data, dict) else None


def _key(data):
    if _ID.fullmatch(str(data.get("id", ""))):
        identity = "catalog:" + str(data["id"])
    elif data.get("thumb"):
        identity = "telegram:" + data["thumb"]
    elif data.get("src"):
        identity = "cdn:" + data["src"]
    else:
        identity = json.dumps([_name(data.get("artist")), _name(data.get("title")), data.get("duration")])
    return hashlib.sha256(identity.encode()).hexdigest()


def _name(value):
    return " ".join(str(value or "").casefold().split())


def _jpeg(raw):
    from PIL import Image, ImageOps

    try:
        with Image.open(io.BytesIO(raw)) as image:
            if image.width * image.height > 12_000_000:
                raise ValueError("Artwork too large")
            image.draft("RGB", (320, 320))
            image = ImageOps.exif_transpose(image)
            image.thumbnail((320, 320))
            output = io.BytesIO()
            image.convert("RGB").save(output, "JPEG", quality=80, optimize=True)
            return output.getvalue()
    except Image.DecompressionBombError as exc:
        raise ValueError("Artwork too large") from exc


class _LimitedBuffer(io.BytesIO):
    def write(self, data):
        if self.tell() + len(data) > MAX_SOURCE:
            raise ValueError("Artwork too large")
        return super().write(data)


async def _download(url):
    url = normalize_cover(url)
    if not url:
        return None
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=8)) as session:
        async with session.get(url, allow_redirects=False) as response:
            if response.status != 200 or (response.content_length or 0) > MAX_SOURCE:
                return None
            with _LimitedBuffer() as output:
                async for chunk in response.content.iter_chunked(32768):
                    output.write(chunk)
                return output.getvalue()


async def _find_cover(data):
    from community_bot.routers import song_requests as songs

    catalog_id = str(data.get("id", ""))
    if _ID.fullmatch(catalog_id):
        base = songs.API_URL.rsplit("/", 1)[0]
        payload = await songs._catalog_json(base + "/tracks/" + catalog_id)
        rows = payload.get("result")
        if isinstance(rows, dict):
            rows = rows.get("tracks") or [rows]
        if isinstance(rows, list):
            for row in rows:
                if isinstance(row, dict) and str(row.get("id")) == catalog_id:
                    return cover_from_catalog(row)
        return None
    artist, title = data.get("artist"), data.get("title")
    if not artist or not title:
        return None
    for song in await songs.find_songs(artist + " " + title):
        if _name(song.artist) != _name(artist) or _name(song.title) != _name(title):
            continue
        duration = data.get("duration")
        if isinstance(duration, (int, float)) and duration and song.duration and abs(song.duration - duration) > 5:
            continue
        if song.cover:
            return song.cover
    return None


async def _resolve(request, data):
    from aiogram.exceptions import TelegramAPIError
    from community_bot.song_worker import SongError

    if data.get("thumb"):
        try:
            with _LimitedBuffer() as output:
                await request.app["bot"].download(data["thumb"], destination=output, timeout=8)
                return await asyncio.to_thread(_jpeg, output.getvalue())
        except (TelegramAPIError, OSError, ValueError, TimeoutError):
            pass
    source = normalize_cover(data.get("src"))
    if source:
        try:
            raw = await _download(source)
            if raw:
                return await asyncio.to_thread(_jpeg, raw)
        except (aiohttp.ClientError, OSError, ValueError, TimeoutError):
            pass
    try:
        fallback = await _find_cover(data)
        if fallback and fallback != source:
            raw = await _download(fallback)
            if raw:
                return await asyncio.to_thread(_jpeg, raw)
    except (SongError, aiohttp.ClientError, OSError, ValueError, TimeoutError):
        pass
    return None


def _read(path):
    try:
        if path.stat().st_size > MAX_SOURCE:
            return None
        result = path.read_bytes()
        os.utime(path, None)
        return result
    except OSError:
        return None


def _store(path, data):
    with _disk_lock:
        _store_locked(path, data)


def _store_locked(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix("." + uuid4().hex + ".tmp")
    try:
        temp.write_bytes(data)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)
    entries = []
    for item in path.parent.glob("*.jpg"):
        try:
            stat = item.stat()
            entries.append((stat.st_mtime, stat.st_size, item))
        except OSError:
            continue
    total = sum(size for _, size, _ in entries)
    count = len(entries)
    for _, size, item in sorted(entries):
        if count <= MAX_FILES and total <= MAX_CACHE:
            break
        if item != path:
            item.unlink(missing_ok=True)
            count -= 1
            total -= size


def _response(raw):
    if raw:
        return web.Response(body=raw, content_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400"})
    return web.Response(status=404, headers={"Cache-Control": "no-store"})


async def serve(request):
    global _pending
    secret = request.app["settings"].bot_token
    data = _decode(request.match_info["payload"], request.match_info["signature"], secret)
    if data is None:
        return web.Response(status=404, headers={"Cache-Control": "no-store"})
    key = _key(data)
    root = Path(request.app["db"].path).parent / "music-art"
    path = root / (key + ".jpg")
    cached = await asyncio.to_thread(_read, path)
    if cached:
        return _response(cached)
    if _negative.get(key, 0) > time.monotonic():
        return _response(None)
    if _pending >= 24:
        return web.Response(status=503, headers={"Cache-Control": "no-store"})
    _pending += 1
    try:
        async with _locks.setdefault(key, asyncio.Lock()):
            cached = await asyncio.to_thread(_read, path)
            if cached:
                return _response(cached)
            if _negative.get(key, 0) > time.monotonic():
                return _response(None)
            async with _slots:
                raw = await _resolve(request, data)
                if raw:
                    try:
                        await asyncio.to_thread(_store, path, raw)
                    except OSError:
                        pass
                    return _response(raw)
                _negative[key] = time.monotonic() + 300
                _negative.move_to_end(key)
                while len(_negative) > 2048:
                    _negative.popitem(last=False)
                return _response(None)
    finally:
        _pending -= 1
