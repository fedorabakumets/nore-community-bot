"""Read-only public Telegram profile gifts, with bounded short-lived metadata and media grants."""
from __future__ import annotations

import asyncio
import hashlib
import logging
import time
from collections import OrderedDict
from datetime import datetime, timezone
from io import BytesIO

from aiohttp import web

log = logging.getLogger(__name__)
CACHE_TTL = 900
CACHE_LIMIT = 64
MEDIA_LIMIT = 12000
_cache = OrderedDict()
_pending = {}
_media = OrderedDict()
_queries = asyncio.Semaphore(4)
_downloads = asyncio.Semaphore(4)


def _grant(sticker, kind):
    if not sticker or not getattr(sticker, "file_id", None):
        return None
    file_id = sticker.file_id
    key = hashlib.sha256((kind + ":" + file_id).encode()).hexdigest()
    _media[key] = (time.monotonic() + CACHE_TTL * 2, file_id, kind)
    _media.move_to_end(key)
    while len(_media) > MEDIA_LIMIT:
        _media.popitem(last=False)
    return "/telegram-gift-art/" + key


def _art(sticker):
    if not sticker:
        return {}
    if getattr(sticker, "is_animated", False):
        return {"animation": _grant(sticker, "tgs")}
    if getattr(sticker, "is_video", False):
        return {"video": _grant(sticker, "video")}
    return {"image": _grant(sticker, "image")}


def _hex(value):
    return f"#{int(value) & 0xffffff:06x}"


def normalize(owned):
    gift = owned.gift
    if getattr(owned, "was_refunded", False) or getattr(gift, "is_burned", False):
        return None
    # getUserGifts exposes hosted gifts. If Telegram explicitly marks one unsaved,
    # never import it. Do not copy gift messages or sender identities.
    if getattr(owned, "is_saved", None) is False:
        return None
    unique = getattr(owned, "type", None) == "unique"
    sticker = gift.model.sticker if unique else gift.sticker
    date = owned.send_date
    if not isinstance(date, datetime):
        date = datetime.fromtimestamp(date, tz=timezone.utc)
    item = {
        "title": gift.base_name if unique else "Подарок Telegram",
        "emoji": getattr(sticker, "emoji", None) or "🎁",
        **_art(sticker),
    }
    if unique:
        colors = gift.backdrop.colors
        item.update(number=gift.number, slug=gift.name,
                    model=gift.model.name, symbol=gift.symbol.name,
                    backdrop=gift.backdrop.name,
                    model_rarity=gift.model.rarity_per_mille,
                    symbol_rarity=gift.symbol.rarity_per_mille,
                    backdrop_rarity=gift.backdrop.rarity_per_mille,
                    center=_hex(colors.center_color), edge=_hex(colors.edge_color))
        pattern = getattr(gift.symbol.sticker, "thumbnail", None)
        if pattern:
            item["pattern"] = _grant(pattern, "image")
    identity = getattr(owned, "owned_gift_id", None) or (gift.name if unique else f"{date.isoformat()}:{getattr(sticker, 'file_unique_id', None) or sticker.file_id}")
    pin_id = hashlib.sha256(str(identity).encode()).hexdigest()
    return {"source": "telegram", "pin_id": pin_id, "created_at": date.isoformat(), "hidden": False,
            "sender": "", "item": item}


async def _query_gifts(bot, user_id, key, refresh):
    async def query():
        async with _queries:
            response = await bot.get_user_gifts(user_id=user_id, limit=100, request_timeout=4)
            items = [item for owned in response.gifts if (item := normalize(owned)) is not None]
            total = len(items) if not response.next_offset else max(len(items), response.total_count)
            return items, total, True

    try:
        try:
            result = await asyncio.wait_for(query(), timeout=5)
        except Exception as error:
            log.info("Telegram profile gifts unavailable (%s)", type(error).__name__)
            result = [], 0, False
        now = time.monotonic()
        ttl = CACHE_TTL if result[2] and result[0] else 30
        _cache[key] = (now + ttl, result, now + 3 if refresh else 0)
        _cache.move_to_end(key)
        while len(_cache) > CACHE_LIMIT:
            _cache.popitem(last=False)
        return result
    finally:
        _pending.pop(key, None)


async def public_gifts(bot, user_id, *, refresh=False):
    """Return (items, count, available); never fail the local gift collection."""
    if not bot or not callable(getattr(bot, "get_user_gifts", None)):
        return [], 0, False
    key = (getattr(bot, "id", None), user_id)
    if task := _pending.get(key):
        return await asyncio.shield(task)
    now = time.monotonic()
    cached = _cache.get(key)
    if cached and cached[0] > now and (not refresh or cached[2] > now):
        _cache.move_to_end(key)
        return cached[1]

    task = asyncio.create_task(_query_gifts(bot, user_id, key, refresh))
    _pending[key] = task
    return await asyncio.shield(task)


async def gift_media(request):
    """Serve only files granted by the public gift endpoint, never arbitrary IDs."""
    key = request.match_info.get("key", "")
    grant = _media.get(key)
    if not grant or grant[0] <= time.monotonic():
        raise web.HTTPNotFound()
    _, file_id, kind = grant
    bot = request.app.get("bot")
    if not bot:
        raise web.HTTPNotFound()
    try:
        async with _downloads:
            buffer = BytesIO()
            await asyncio.wait_for(bot.download(file_id, destination=buffer, timeout=7), timeout=8)
            data = buffer.getvalue()
        if not data or len(data) > 1024 * 1024:
            raise web.HTTPNotFound()
        if kind == "tgs" and data.startswith(b"\x1f\x8b"):
            return web.Response(body=data, content_type="application/json",
                                headers={"Content-Encoding": "gzip"})
        if kind == "video" and data.startswith(b"\x1a\x45\xdf\xa3"):
            return web.Response(body=data, content_type="video/webm")
        if kind == "image":
            if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
                return web.Response(body=data, content_type="image/webp")
            if data.startswith(b"\xff\xd8\xff"):
                return web.Response(body=data, content_type="image/jpeg")
            if data.startswith(b"\x89PNG\r\n\x1a\n"):
                return web.Response(body=data, content_type="image/png")
    except Exception as error:
        log.info("Telegram gift media unavailable (%s)", type(error).__name__)
    raise web.HTTPNotFound()
