"""Telegram inline photo search and the native Mini App launch button."""
from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import time
from collections import OrderedDict
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from aiogram import Router
from aiogram.types import InlineQuery, InlineQueryResultPhoto, InlineQueryResultsButton, WebAppInfo

router = Router(name="nora_inline")
logger = logging.getLogger(__name__)
_CACHE: OrderedDict[str, tuple[float, list]] = OrderedDict()
_SLOTS = asyncio.Semaphore(2)


def launch_button() -> InlineQueryResultsButton:
    url = os.getenv("MINIAPP_URL", "").strip()
    if url.startswith("https://"):
        parts = urlsplit(url)
        params = dict(parse_qsl(parts.query, keep_blank_values=True))
        params["nora_inline_route"] = "nora_to_home"
        target = urlunsplit(parts._replace(query=urlencode(params)))
        return InlineQueryResultsButton(text="Открыть Нору", web_app=WebAppInfo(url=target))
    return InlineQueryResultsButton(text="Открыть Нору", start_parameter="inline")


def photo_query(query: str) -> str:
    term = " ".join(query.split())
    head, _, tail = term.partition(" ")
    if head.casefold() in {"фото", "картинки", "картинка"}:
        term = tail
    return term[:120].strip()


def search_sync(term: str) -> list:
    from ddgs import DDGS

    return DDGS(timeout=4).images(term, safesearch="moderate", max_results=30, type_image="photo")


async def search_cached(term: str) -> list:
    key = term.casefold()
    cached = _CACHE.get(key)
    if cached and time.monotonic() - cached[0] < 180:
        _CACHE.move_to_end(key)
        return cached[1]
    if _SLOTS.locked():
        return []
    async with _SLOTS:
        rows = await asyncio.to_thread(search_sync, term)
    _CACHE[key] = (time.monotonic(), rows)
    _CACHE.move_to_end(key)
    while len(_CACHE) > 64:
        _CACHE.popitem(last=False)
    return rows


def https_url(value) -> str | None:
    if isinstance(value, str) and len(value) <= 2048:
        try:
            parts = urlsplit(value)
            if parts.scheme == "https" and parts.hostname and not parts.username and not parts.password:
                return value
        except ValueError:
            pass
    return None


def photo_results(rows: list) -> list[InlineQueryResultPhoto]:
    results = []
    seen = set()
    for row in rows:
        if not isinstance(row, dict):
            continue
        url = https_url(row.get("image"))
        thumb = https_url(row.get("thumbnail"))
        if not url or not thumb or url in seen:
            continue
        if urlsplit(url).path.lower().endswith((".png", ".webp", ".gif", ".svg", ".avif")):
            continue
        results.append(InlineQueryResultPhoto(
            id=hashlib.sha256(url.encode()).hexdigest()[:32], photo_url=url, thumbnail_url=thumb,
        ))
        seen.add(url)
    return results[:30]


@router.inline_query()
async def handle_inline(query: InlineQuery) -> None:
    term = photo_query(query.query)
    results = []
    if len(term) >= 2:
        try:
            results = photo_results(await search_cached(term))
        except Exception as error:
            logger.warning("Inline photo search failed: %s", type(error).__name__)
    await query.answer(results=results, button=launch_button(), cache_time=0, is_personal=True, next_offset="")
