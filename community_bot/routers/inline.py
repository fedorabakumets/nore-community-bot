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
    InlineQueryResultCachedAudio,
    InlineQueryResultCachedSticker,
    InlineQueryResultGif,
    InlineQueryResultPhoto,
    InlineQueryResultsButton,
    InputTextMessageContent,
    WebAppInfo,
)

from community_bot.config import Settings
from community_bot.database import Database
from community_bot.inline_icons import icon_url
from community_bot.openrouter_chat import OpenRouterChat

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
    ("ии", "Нора ИИ", "Вопрос: ии Почему небо синее !"),
)
_CACHE: OrderedDict[tuple[str, str], tuple[float, list]] = OrderedDict()
_SLOTS = asyncio.Semaphore(2)
_AI_SLOTS = asyncio.Semaphore(1)
_AI_CACHE: OrderedDict[tuple[int, str], tuple[float, str]] = OrderedDict()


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
        thumbnail_url=icon_url(key),
        thumbnail_width=96,
        thumbnail_height=96,
        input_message_content=InputTextMessageContent(message_text=message, parse_mode=None),
        reply_markup=InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=button, url=url)]]),
    )


def section_result(username: str, item: tuple[str, str, str, str]):
    key, section, title, description = item
    return article(key, title, description, f"Нора · {title}", section_link(username, section))


def search_menu(username: str):
    results = []
    for key, title, description in SEARCH:
        result = article(key, title, description, f"Нора · {description}", section_link(username, "home"))
        result.reply_markup = InlineKeyboardMarkup(inline_keyboard=[[
            InlineKeyboardButton(text="Искать", switch_inline_query_current_chat=key + " "),
        ]])
        results.append(result)
    return results


def search_sync(kind: str, term: str) -> list:
    from ddgs import DDGS

    ddgs = DDGS(timeout=4)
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


async def personal_audio(db: Database, uid: int, term: str) -> list:
    from community_bot.music_library import get_collection

    results = []
    for track in (await get_collection(db, uid)).values():
        file_id = track.get("file_id", "")
        if not file_id or ":" in file_id or len(file_id) < 20:
            continue
        if normalized(term) not in normalized(f"{track.get('artist', '')} {track.get('title', '')}"):
            continue
        results.append(InlineQueryResultCachedAudio(id=result_id(file_id), audio_file_id=file_id))
        if len(results) >= 20:
            break
    return results


async def ai_result(db, settings, uid, prompt, assistant, username):
    from community_bot.access import registered_app_allowed
    from community_bot.openrouter_chat import archive_question
    from community_bot.routers.nora import assistant_access_error

    link = f"https://t.me/{username}"
    if not prompt.endswith(" !"):
        return article("ai", "Нора ИИ", "Заверши запрос пробелом и !", "Нора ИИ", link)
    prompt = prompt[:-2].strip()[:240]
    if not prompt or archive_question(prompt):
        return article("ai", "Нора ИИ", "Архив чата доступен только в основном чате", "Нора ИИ", link)
    if not assistant or not await registered_app_allowed(db, settings, uid):
        return article("ai", "Нора ИИ", "Сначала открой Нору и зарегистрируйся", "Нора ИИ", link)
    if error := await assistant_access_error(uid, db):
        return article("ai", "Нора ИИ", error[:120], "Нора ИИ", link)
    key = (uid, prompt)
    cached = _AI_CACHE.get(key)
    answer = cached[1] if cached and time.monotonic() - cached[0] < 300 else None
    if answer is None:
        if _AI_SLOTS.locked():
            return article("ai", "Нора ИИ занята", "Повтори запрос немного позже", "Нора ИИ", link)
        async with _AI_SLOTS:
            answer = await assistant.answer(prompt, uid)
            if answer:
                _AI_CACHE[key] = (time.monotonic(), answer)
                _AI_CACHE.move_to_end(key)
                while len(_AI_CACHE) > 32:
                    _AI_CACHE.popitem(last=False)
    if not answer:
        return article("ai", "Нора ИИ недоступна", "Попробуй позже", "Нора ИИ", link)
    message = f"Нора ИИ\n\n{answer}"[:4096]
    return article(result_id(prompt), "Ответ Норы", answer[:120], message, link)


@router.inline_query()
async def handle_inline(
    query: InlineQuery, bot: Bot, db: Database, settings: Settings,
    openrouter_chat: OpenRouterChat | None = None,
) -> None:
    username = (await bot.me()).username
    text = normalized(query.query)
    exact = ALIASES.get(text, text)
    section = next((item for item in SECTIONS if item[0] == exact), None)
    button = launch_button(section[1] if section else "home")
    results = []
    widgets = {"виджет кошелек": "wallet", "виджет репутация": "reputation", "репутация": "reputation"}
    if text in widgets:
        kind = widgets[text]
        label = "Кошелёк" if kind == "wallet" else "Репутация"
        await query.answer(
            results=[], button=InlineQueryResultsButton(text=f"Открыть виджет: {label}",
                                                        start_parameter=f"widget_{kind}"),
            cache_time=0, is_personal=True,
        )
        return
    try:
        if not text:
            results = [section_result(username, item) for item in SECTIONS] + search_menu(username)
        elif section:
            results = [section_result(username, section)]
            if section[1] == "lk":
                from community_bot.access import registered_app_allowed

                if await registered_app_allowed(db, settings, query.from_user.id):
                    url = f"https://t.me/{username}?startapp=nora_profile_{query.from_user.id}"
                    results.append(article("share-profile", "Поделиться профилем", "Карточка моего профиля",
                                           "Мой профиль в Норе", url))
        else:
            raw_head, _, raw_term = query.query.strip().partition(" ")
            head = ALIASES.get(normalized(raw_head), normalized(raw_head))
            term = raw_term.strip()[:240] if head == "ии" else raw_term.strip()[:120]
            if head == "стикер":
                from community_bot.stickers import STICKER_PACK_NAME

                pack = await bot.get_sticker_set(name=STICKER_PACK_NAME)
                matching = [sticker for sticker in pack.stickers if not term or term == sticker.emoji]
                results = [
                    InlineQueryResultCachedSticker(id=result_id(sticker.file_unique_id),
                                                  sticker_file_id=sticker.file_id)
                    for sticker in (matching or pack.stickers)[:50]
                ]
            elif head == "музыка":
                button = launch_button("music")
                from community_bot.access import registered_app_allowed

                if await registered_app_allowed(db, settings, query.from_user.id):
                    results = await personal_audio(db, query.from_user.id, term)
                if term:
                    from community_bot.routers.song_requests import enabled, find_songs

                    if enabled():
                        songs = await find_songs(term)
                        results += [
                            article("song", f"{song.artist} — {song.title}"[:120], "Яндекс Музыка",
                                    f"{song.artist} — {song.title}", song.url, "Слушать")
                            for song in songs
                        ]
            elif head == "ии":
                results = [await ai_result(db, settings, query.from_user.id, term, openrouter_chat, username)]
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
    await query.answer(results=results, button=button, cache_time=0, is_personal=True, next_offset="")
