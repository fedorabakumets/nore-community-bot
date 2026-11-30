"""Native Telegram inline search and Mini App shortcuts.

No uploads, downloads, game creation or economic mutations from search-as-you-type.
"""
from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import time
from collections import OrderedDict
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from aiogram import Bot, Router
from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InlineQuery,
    InlineQueryResultArticle,
    InlineQueryResultCachedSticker,
    InlineQueryResultGif,
    InlineQueryResultPhoto,
    InlineQueryResultsButton,
    InputTextMessageContent,
    WebAppInfo,
)

router = Router(name="nora_inline")
logger = logging.getLogger(__name__)

SECTIONS = (
    ("приложение", "home", "Открыть Нору", "Главный экран Mini App"),
    ("кошелек", "wallet", "Кошелёк", "Личный баланс и переводы"),
    ("магазин", "shop", "Магазин", "Каталог Норы"),
    ("профиль", "lk", "Мой профиль", "Открыть свой профиль"),
    ("топ", "community", "ТОП", "Рейтинги сообщества"),
    ("игры", "games", "Игры", "Выбрать игру"),
    ("дурак", "durak", "Дурак", "Открыть игру"),
    ("покер", "poker", "Покер", "Открыть игру"),
    ("баррикада", "barricade", "Баррикада", "Открыть игру"),
    ("dot", "dot", "DOT", "Открыть игру"),
    ("кубы", "dice", "Кубы", "Открыть игру, если доступна"),
    ("нора", "lobby", "НОРА", "Открыть игровое лобби"),
    ("аноним", "anonymous", "Анонимный чат", "Открыть анонимный чат"),
    ("питомец", "pet", "Питомец", "Открыть питомца"),
    ("события", "events", "События", "Открыть события"),
    ("уведомления", "notices", "Уведомления", "Личные уведомления"),
)
ALIASES = {"миниап": "приложение", "miniapp": "приложение", "app": "приложение",
           "баланс": "кошелек", "shop": "магазин", "анонимный чат": "аноним",
           "дот": "dot", "dice": "кубы", "рейтинг": "топ", "фото": "картинки"}
SEARCH = (
    ("картинки", "Картинки", "Поиск фото: картинки котики"),
    ("гиф", "GIF", "Поиск GIF: гиф котики"),
    ("мем", "Мемы", "Поиск мемов: мем котики"),
    ("музыка", "Музыка", "Поиск треков: музыка Eminem"),
    ("видео", "Видео", "Поиск ссылок: видео котики"),
    ("стикер", "Стикеры", "Стикеры из пака Норы"),
    ("ии", "Нора ИИ", "Перейти к помощнику в личном чате"),
)
_CACHE: OrderedDict[tuple[str, str], tuple[float, list]] = OrderedDict()
_SLOTS = asyncio.Semaphore(2)


def normalized(query: str) -> str:
    return " ".join(query.casefold().replace("ё", "е").split())


def section_param(section: str) -> str:
    return "nora_lobby" if section == "lobby" else f"nora_to_{section}"


def section_link(username: str, section: str) -> str:
    return f"https://t.me/{username}?startapp={section_param(section)}"


def launch_button(section: str = "home") -> InlineQueryResultsButton:
    url = os.getenv("MINIAPP_URL", "").strip()
    if url.startswith("https://"):
        parts = urlsplit(url)
        params = dict(parse_qsl(parts.query, keep_blank_values=True))
        params["nora_inline_route"] = section_param(section)
        target = urlunsplit(parts._replace(query=urlencode(params)))
        return InlineQueryResultsButton(text="Открыть Нору", web_app=WebAppInfo(url=target))
    return InlineQueryResultsButton(text="Открыть Нору", start_parameter="inline")


def result_id(*parts: str) -> str:
    return hashlib.sha256("\0".join(parts).encode()).hexdigest()[:32]


def article(key: str, title: str, description: str, message: str, url: str, button: str = "Открыть"):
    return InlineQueryResultArticle(
        id=result_id(key, url),
        title=title,
        description=description,
        input_message_content=InputTextMessageContent(message_text=message, parse_mode=None),
        reply_markup=InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=button, url=url)]]),
    )


def section_result(username: str, item: tuple[str, str, str, str]):
    key, section, title, description = item
    return article(key, title, description, f"Нора · {title}", section_link(username, section))


def search_menu(username: str):
    return [
        article(key, title, description, f"Нора · {description}",
                section_link(username, "music" if key == "музыка" else "home"))
        if key != "ии" else article(key, title, description, "Нора ИИ", f"https://t.me/{username}")
        for key, title, description in SEARCH
    ]


def search_sync(kind: str, term: str) -> list:
    from ddgs import DDGS

    with DDGS(timeout=4) as ddgs:
        if kind == "видео":
            return ddgs.videos(term, safesearch="moderate", max_results=15)
        return ddgs.images(
            term, safesearch="moderate", max_results=30,
            type_image="gif" if kind == "гиф" else "photo",
        )


async def search_cached(kind: str, term: str) -> list:
    key = (kind, term.casefold())
    cached = _CACHE.get(key)
    if cached and time.monotonic() - cached[0] < 180:
        _CACHE.move_to_end(key)
        return cached[1]
    if _SLOTS.locked():
        return []
    async with _SLOTS:
        rows = await asyncio.to_thread(search_sync, kind, term)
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


def media_results(kind: str, rows: list) -> list:
    results = []
    seen = set()
    for row in rows:
        if kind == "видео":
            url = https_url(row.get("content")) or https_url(row.get("url"))
            if not url or url in seen:
                continue
            title = str(row.get("title") or "Видео")[:120]
            results.append(article("video", title, "Ссылка на видео", title, url))
        else:
            url = https_url(row.get("image"))
            thumb = https_url(row.get("thumbnail"))
            if not url or not thumb or url in seen:
                continue
            path = urlsplit(url).path.lower()
            if kind == "гиф":
                if not path.endswith(".gif"):
                    continue
                results.append(InlineQueryResultGif(id=result_id(url), gif_url=url, thumbnail_url=thumb))
            else:
                if path.endswith((".png", ".webp", ".gif", ".svg", ".avif")):
                    continue
                results.append(InlineQueryResultPhoto(id=result_id(url), photo_url=url, thumbnail_url=thumb))
        seen.add(url)
    return results[:30]


@router.inline_query()
async def handle_inline(query: InlineQuery, bot: Bot) -> None:
    username = (await bot.me()).username
    text = normalized(query.query)
    exact = ALIASES.get(text, text)
    section = next((item for item in SECTIONS if item[0] == exact), None)
    button = launch_button(section[1] if section else "home")
    results = []
    try:
        if not text:
            results = [section_result(username, item) for item in SECTIONS] + search_menu(username)
        elif section:
            results = [section_result(username, section)]
        else:
            raw_head, _, raw_term = query.query.strip().partition(" ")
            head = ALIASES.get(normalized(raw_head), normalized(raw_head))
            term = raw_term.strip()[:120]
            if head == "стикер":
                from community_bot.stickers import STICKER_PACK_NAME

                pack = await bot.get_sticker_set(name=STICKER_PACK_NAME)
                results = [
                    InlineQueryResultCachedSticker(id=result_id(sticker.file_unique_id),
                                                  sticker_file_id=sticker.file_id)
                    for sticker in pack.stickers[:50]
                ]
            elif head == "музыка":
                button = launch_button("music")
                if term:
                    from community_bot.routers.song_requests import enabled, find_songs

                    if enabled():
                        songs = await find_songs(term)
                        results = [
                            article("song", f"{song.artist} — {song.title}"[:120], "Яндекс Музыка",
                                    f"{song.artist} — {song.title}", song.url, "Слушать")
                            for song in songs
                        ]
            elif head == "ии":
                results = [article("ai", "Нора ИИ", "Запросы ИИ в личном чате",
                                   "Нора ИИ", f"https://t.me/{username}")]
            else:
                kind = head if head in {"картинки", "гиф", "мем", "видео"} else "картинки"
                if head not in {"картинки", "гиф", "мем", "видео"}:
                    term = query.query.strip()[:120]
                elif head == "мем":
                    term = f"{term} мем".strip()
                if len(term) >= 2:
                    results = media_results(kind, await search_cached(kind, term))
    except Exception as error:
        logger.warning("Inline search failed: %s", type(error).__name__)
    if not results:
        results = [article("empty", "Открыть Нору", "Нет результатов или уточни запрос",
                           "Нора · Mini App", section_link(username, "home"))]
    await query.answer(results=results, button=button, cache_time=15, is_personal=True, next_offset="")
