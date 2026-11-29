"""Shared, bounded artwork cache. No audio downloads and no arbitrary URL proxy."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import io
import json
import logging
import os
import re
import time
from collections import OrderedDict
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit
from uuid import uuid4
from weakref import WeakValueDictionary

import aiohttp
from aiohttp import web

ARTIST_COVER = "/game/dedzytwo-playlist.jpg"
MAX_SOURCE = 2 * 1024 * 1024
MAX_CACHE = 48 * 1024 * 1024
MAX_FILES = 2048
_ID = re.compile(r"[0-9]{1,20}")
_CDN = re.compile(r"https://avatars(?:\.mds)?\.yandex\.(?:net|ru)/[A-Za-z0-9_./-]{1,700}")
_APPLE_CDN = re.compile(r"https://is[0-9]+-ssl\.mzstatic\.com/[A-Za-z0-9_./%+-]{1,900}")
_DEEZER_CDN = re.compile(r"https://(?:e-cdns-images|cdn-images)\.dzcdn\.net/[A-Za-z0-9_./-]{1,900}")
logger = logging.getLogger(__name__)
_locks = WeakValueDictionary()
_slots = asyncio.Semaphore(2)
_pending = 0
_negative = OrderedDict()
_disk_lock = Lock()


def normalize_cover(value):
    if not isinstance(value, str):
        return None
    value = value.strip().removeprefix("https://").removeprefix("http://").removeprefix("//")
    value = "https://" + re.sub(r"/%{1,2}$", "/400x400", value)
    if len(value) > 1000 or ".." in value.split("/"):
        return None
    return value if any(pattern.fullmatch(value) for pattern in (_CDN, _APPLE_CDN, _DEEZER_CDN)) else None


def cover_from_catalog(item):
    albums = item.get("albums")
    candidates = [item.get(key) for key in ("coverUri", "cover_uri", "coverURI", "ogImage", "og_image", "cover")]
    if isinstance(albums, list):
        for album in albums:
            if isinstance(album, dict):
                candidates.extend(album.get(key) for key in ("coverUri", "cover_uri", "coverURI", "ogImage", "cover"))
    values = (value.get("uri") or value.get("url") if isinstance(value, dict) else value for value in candidates)
    return next((url for value in values if (url := normalize_cover(value))), None)


def _sign(payload, secret):
    return hmac.new(secret.encode(), ("nora-art-v1:" + payload).encode(), hashlib.sha256).hexdigest()


def _url(data, secret=None):
    secret = secret if secret is not None else os.getenv("BOT_TOKEN", "").strip()
    if not secret:
        return None
    payload = base64.urlsafe_b64encode(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())
    encoded = payload.decode().rstrip("=")
    return "/music-art/" + encoded + "/" + _sign(encoded, secret)


def catalog_cover(catalog_id, source=None, *, artist=None, title=None, duration=0, album_id=None):
    source = normalize_cover(source)
    if not isinstance(catalog_id, str) or not _ID.fullmatch(catalog_id):
        return source
    data = {"id": catalog_id, "src": source}
    if artist and title:
        data.update(artist=str(artist)[:160], title=str(title)[:160], duration=duration)
    if _ID.fullmatch(str(album_id or "")):
        data["album"] = str(album_id)
    return _url(data) or source


def track_cover(track):
    if track.get("cover") == ARTIST_COVER:
        return ARTIST_COVER
    catalog_id = track.get("catalog_id")
    if not catalog_id and str(track.get("file_id", "")).startswith("catalog:"):
        catalog_id = track["file_id"][8:]
    if isinstance(catalog_id, str) and _ID.fullmatch(catalog_id):
        return catalog_cover(catalog_id, track.get("cover"), artist=track.get("artist"),
                             title=track.get("title"), duration=track.get("duration", 0),
                             album_id=track.get("album_id"))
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
    if len(payload) > 4096 or not re.fullmatch(r"[A-Za-z0-9_-]+", payload):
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


def _rows(payload):
    result = payload.get("result", payload)
    if isinstance(result, dict):
        result = result.get("tracks") or [result]
    return result if isinstance(result, list) else []


def _matches(data, artist, title, duration):
    if _name(data.get("artist")) != _name(artist) or _name(data.get("title")) != _name(title):
        return False
    wanted = data.get("duration")
    return not (isinstance(wanted, (int, float)) and wanted and duration and abs(duration - wanted) > 5)


async def _metadata_json(url, params):
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=6)) as session:
        async with session.get(url, params=params, allow_redirects=False) as response:
            if response.status != 200:
                return {}
            with _LimitedBuffer() as output:
                async for chunk in response.content.iter_chunked(32768):
                    output.write(chunk)
                result = json.loads(output.getvalue())
            return result if isinstance(result, dict) else {}


async def _external_covers(data):
    if not data.get("artist") or not data.get("title"):
        return
    query = data["artist"] + " " + data["title"]
    try:
        payload = await _metadata_json("https://itunes.apple.com/search", {
            "term": query, "entity": "song", "limit": 15, "country": "US",
        })
        for row in payload.get("results", []):
            if not isinstance(row, dict):
                continue
            duration = (row.get("trackTimeMillis") or 0) / 1000
            if _matches(data, row.get("artistName"), row.get("trackName"), duration):
                cover = normalize_cover(row.get("artworkUrl100"))
                if cover:
                    yield cover.replace("/100x100bb", "/400x400bb")
                    break
    except (aiohttp.ClientError, OSError, ValueError, TypeError, TimeoutError):
        pass
    try:
        payload = await _metadata_json("https://api.deezer.com/search", {"q": query, "limit": 15})
        for row in payload.get("data", []):
            if not isinstance(row, dict):
                continue
            artist = row.get("artist") or {}
            album = row.get("album") or {}
            if _matches(data, artist.get("name"), row.get("title"), row.get("duration")):
                if cover := normalize_cover(album.get("cover_medium")):
                    yield cover
                    break
    except (aiohttp.ClientError, OSError, ValueError, TypeError, AttributeError, TimeoutError):
        pass


async def _catalog_covers(data):
    from community_bot.routers import song_requests as songs
    from community_bot.song_worker import SongError

    catalog_id = str(data.get("id", ""))
    base = songs.API_URL.rsplit("/", 1)[0]
    if _ID.fullmatch(catalog_id):
        try:
            payload = await songs._catalog_json(base + "/tracks/" + catalog_id)
            for row in _rows(payload):
                if not isinstance(row, dict) or str(row.get("id")) != catalog_id:
                    continue
                if cover := cover_from_catalog(row):
                    yield cover
                albums = row.get("albums") or []
                if not data.get("album") and albums and isinstance(albums[0], dict):
                    data["album"] = str(albums[0].get("id", ""))
                break
        except (SongError, aiohttp.ClientError, OSError, ValueError, TimeoutError):
            pass
    album_id = str(data.get("album", ""))
    if _ID.fullmatch(album_id):
        try:
            payload = await songs._catalog_json(base + "/albums/" + album_id)
            album = payload.get("result")
            if isinstance(album, dict) and (cover := cover_from_catalog(album)):
                yield cover
        except (SongError, aiohttp.ClientError, OSError, ValueError, TimeoutError):
            pass
    if data.get("artist") and data.get("title"):
        try:
            for song in await songs.find_songs(data["artist"] + " " + data["title"]):
                if song.cover and _matches(data, song.artist, song.title, song.duration):
                    yield song.cover
                    break
        except (SongError, aiohttp.ClientError, OSError, ValueError, TimeoutError):
            pass


async def _find_cover(data):
    async for cover in _catalog_covers(data):
        return cover
    return None


async def _resolve(request, data):
    from aiogram.exceptions import TelegramAPIError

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
    seen = {source}
    for provider, candidates in (("catalog", _catalog_covers(data)), ("external", _external_covers(data))):
        async for fallback in candidates:
            if fallback in seen:
                continue
            seen.add(fallback)
            try:
                raw = await _download(fallback)
                if raw:
                    result = await asyncio.to_thread(_jpeg, raw)
                    logger.info("Artwork recovered via %s (%s)", provider, urlsplit(fallback).hostname)
                    return result
            except (aiohttp.ClientError, OSError, ValueError, TimeoutError):
                continue
    logger.info("Artwork unavailable: catalog=%s candidates=%s", bool(data.get("id")), len(seen - {None}))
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
                try:
                    async with asyncio.timeout(25):
                        raw = await _resolve(request, data)
                except TimeoutError:
                    raw = None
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
