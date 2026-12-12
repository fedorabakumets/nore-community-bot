"""Text-triggered Yandex Music requests for the community chat.

Disabled by default. Session cookies are read from a deployment secret and
never stored in the database or sent to a user. Only enable chat uploads for
material that the community is allowed to redistribute.
"""
from __future__ import annotations

import asyncio
import base64
import binascii
import json
import logging
import math
import os
import re
import secrets
import signal
import sys
import tempfile
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from urllib.parse import urlsplit

import aiohttp
from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest
from aiogram.filters import StateFilter
from aiogram.types import CallbackQuery, FSInputFile, InlineKeyboardButton, InlineKeyboardMarkup, Message

from community_bot.config import Settings
from community_bot.database import Database
from community_bot.ephemeral import delete_user_command
from community_bot.pet_care import care_error
from community_bot.pet_progress import VIDEO_DAILY_LIMIT, moscow_now
from community_bot.recipient_errors import message_error, send_error
from community_bot.recipient_panel import personal_reply
from community_bot.song_worker import MAX_FILE_BYTES, Song, SongError

router = Router(name="song_requests")
logger = logging.getLogger(__name__)

_REQUEST = re.compile(r"^\s*(?:нора[\s,:\-]+)?песня(?:[\s,:\-]+|$)(.*)$", re.I | re.S)
# Catch direct Yandex song links before the older pet video downloader.
_LINK_REQUEST = re.compile(
    r"^\s*(?:нора[\s,:\-]+)?(?:песня[\s,:\-]+)?"
    r"(https?://music\.yandex\.(?:ru|by|kz|com)/\S+)\s*$", re.I,
)
_TRACK_PATH = re.compile(r"/(?:album/(?P<album>\d{1,16})/)?track/(?P<track>\d{1,16})/?")
_YANDEX_HOSTS = {"music.yandex.ru", "music.yandex.by", "music.yandex.kz", "music.yandex.com"}

_SEND_LOCK = asyncio.Lock()
_WORKER_SLOTS = asyncio.Semaphore(2)
_CHOICES: dict[str, "Choices"] = {}
MAX_RESULTS = 5
COOLDOWN_SECONDS = 60
DAILY_LIMIT = VIDEO_DAILY_LIMIT
CHOICE_TTL = 15 * 60
API_URL = "https://api.music.yandex.ru/search"


@dataclass
class Choices:
    user_id: int
    chat_id: int
    expires: float
    tracks: list[Song]


def enabled() -> bool:
    return os.getenv("NORA_SONGS_ENABLED", "").lower() in {"1", "true", "yes"}


def song_query(text: str | None) -> str | None:
    match = _REQUEST.fullmatch(text or "")
    if match is None:
        return None
    return match.group(1).strip().strip('«»"“”').strip()[:120]


def song_link_request(text: str | None) -> str | None:
    """Accept standalone Yandex track links and Nora/song-prefixed links."""
    match = _LINK_REQUEST.fullmatch(text or "")
    return match.group(1) if match else None


def parse_track_link(url: str) -> tuple[str, str | None]:
    """Extract a numeric track id, never fetching an untrusted URL."""
    try:
        parts = urlsplit(url)
        if (parts.scheme != "https" or parts.hostname not in _YANDEX_HOSTS
                or parts.port is not None or parts.username or parts.password):
            raise SongError("Поддерживается только HTTPS-ссылка на трек Яндекс Музыки.")
    except ValueError as exc:
        raise SongError("Некорректная ссылка Яндекс Музыки.") from exc
    match = _TRACK_PATH.fullmatch(parts.path)
    if not match:
        raise SongError(
            "Пришли ссылку именно на песню, например: "
            "https://music.yandex.ru/album/123/track/456"
        )
    return match.group("track"), match.group("album")


def is_song_request(text: str | None) -> bool:
    return song_query(text) is not None or song_link_request(text) is not None


def _cookie_bytes() -> bytes:
    encoded = os.getenv("YANDEX_MUSIC_COOKIES_B64", "").strip()
    if not encoded:
        raise SongError("Яндекс Музыка пока не подключена. Нужна авторизованная сессия владельца.")
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise SongError("Неверный формат YANDEX_MUSIC_COOKIES_B64.") from exc
    if len(raw) > 256_000 or b"\tSession_id\t" not in raw:
        raise SongError("В cookies.txt не найден Session_id от Яндекса. Экспортируй актуальную сессию.")
    return raw


def _cookie_header(raw: bytes) -> str:
    """Forward cookies only to the fixed Yandex Music API host."""
    result = []
    for line in raw.decode("utf-8", errors="replace").splitlines():
        if line.startswith("#HttpOnly_"):
            line = line[len("#HttpOnly_"):]
        elif line.startswith("#"):
            continue
        cells = line.split("\t", 6)
        if len(cells) != 7:
            continue
        domain, _, _, _, _, name, value = cells
        if domain.lstrip(".").lower() == "yandex.ru" and name:
            result.append(f"{name}={value}")
    return "; ".join(result)


def parse_search_results(data: dict) -> list[Song]:
    result = data.get("result", data)
    if not isinstance(result, dict):
        return []
    tracks = result.get("tracks") or {}
    entries = tracks.get("results", []) if isinstance(tracks, dict) else []
    return _parse_catalog_tracks(entries, MAX_RESULTS)


def _parse_catalog_tracks(entries, limit):
    from community_bot.music_covers import cover_from_catalog

    if not isinstance(entries, list):
        return []
    songs: list[Song] = []
    seen: set[str] = set()
    for item in entries:
        if not isinstance(item, dict):
            continue
        track_id = str(item.get("id", ""))
        if not track_id.isdecimal() or track_id in seen or item.get("available") is False:
            continue
        artists = item.get("artists") or []
        artist = ", ".join(
            entry.get("name", "") for entry in artists
            if isinstance(entry, dict) and isinstance(entry.get("name"), str)
        ) or "Неизвестный исполнитель"
        title = str(item.get("title") or "").strip()
        if not title:
            continue
        albums = item.get("albums") or []
        album_id = str(albums[0].get("id")) if albums and isinstance(albums[0], dict) else None
        if album_id and not album_id.isdecimal():
            album_id = None
        duration_ms = item.get("durationMs")
        try:
            duration = max(0, int(duration_ms) // 1000)
        except (TypeError, ValueError):
            duration = 0
        cover = cover_from_catalog(item)
        songs.append(Song(track_id, album_id, title[:180], artist[:180], duration, cover))
        seen.add(track_id)
        if len(songs) == limit:
            break
    return songs


async def find_songs(query: str) -> list[Song]:
    payload = await _catalog_json(API_URL, {"text": query, "type": "track", "page": "0"})
    return parse_search_results(payload)


async def _artist_catalog(base, name):
    found = await _catalog_json(API_URL, {"text": name, "type": "artist", "page": "0"})
    result = found.get("result")
    artists = result.get("artists") if isinstance(result, dict) else None
    rows = artists.get("results") if isinstance(artists, dict) else None
    if not isinstance(rows, list):
        return []
    key = " ".join(name.casefold().split())
    for row in rows[:20]:
        if not isinstance(row, dict) or not isinstance(row.get("name"), str):
            continue
        artist_id = str(row.get("id", ""))
        if not re.fullmatch(r"[0-9]{1,20}", artist_id) or " ".join(row["name"].casefold().split()) != key:
            continue
        payload = await _catalog_json(f"{base}/artists/{artist_id}/tracks", {"page": 0, "page-size": 40})
        result = payload.get("result")
        return _parse_catalog_tracks(result.get("tracks"), 40) if isinstance(result, dict) else []
    return []


async def wave_catalog(kind: str, seed: str) -> list[Song]:
    base = API_URL.rsplit("/", 1)[0]
    if kind == "artist":
        return await _artist_catalog(base, seed)
    if kind == "similar" and re.fullmatch(r"[0-9]{1,20}", seed):
        path = f"/tracks/{seed}/similar"
    elif kind == "genre" and re.fullmatch(r"[a-z-]+", seed):
        path = f"/rotor/station/genre:{seed}/tracks"
    elif kind == "chart" and seed == "russia":
        path = "/landing3/chart/russia"
    else:
        raise ValueError("Unknown catalog station")
    payload = await _catalog_json(base + path)
    result = payload.get("result")
    if not isinstance(result, dict):
        return []
    if kind == "similar":
        return _parse_catalog_tracks(result.get("similarTracks"), 40)
    if kind == "genre":
        rows = result.get("sequence")
    else:
        chart = result.get("chart")
        rows = chart.get("tracks") if isinstance(chart, dict) else None
    if not isinstance(rows, list):
        return []
    return _parse_catalog_tracks([row.get("track") for row in rows[:100] if isinstance(row, dict)], 40)


async def _catalog_json(url, params=None):
    cookies = _cookie_bytes()
    headers = {
        "User-Agent": "Mozilla/5.0",
        "Accept": "application/json",
        "x-yandex-music-client": "YandexMusicWebNext/1.0.0",
        "Cookie": _cookie_header(cookies),
    }
    timeout = aiohttp.ClientTimeout(total=14)
    try:
        async with aiohttp.ClientSession(timeout=timeout) as session:
            async with session.get(url, params=params, headers=headers, allow_redirects=False) as response:
                if response.status in (401, 403):
                    raise SongError("Яндекс отклонил сессию. Нужно заново войти в аккаунт.")
                if response.status != 200:
                    raise SongError("Яндекс Музыка пока не отвечает на поиск. Попробуй позднее.")
                payload = await response.json(content_type=None)
    except (aiohttp.ClientError, asyncio.TimeoutError) as exc:
        raise SongError("Не удалось подключиться к Яндекс Музыке.") from exc
    if not isinstance(payload, dict):
        raise SongError("Яндекс вернул неожиданный ответ поиска.")
    return payload


async def _run_worker(directory: str, deadline: int, **request):
    """Keep extractor imports and provider allocations out of the bot process."""
    async with asyncio.timeout(deadline):
        async with _WORKER_SLOTS:
            cookie_file = Path(directory) / "cookies.txt"
            cookie_file.touch(mode=0o600)
            cookie_file.write_bytes(_cookie_bytes())
            payload = json.dumps({**request, "cookie_file": str(cookie_file), "directory": directory}).encode()
            env = {"PATH": os.environ.get("PATH", os.defpath), "PYTHONIOENCODING": "utf-8"}
            if os.name == "nt":
                env["SystemRoot"] = os.environ["SystemRoot"]
            process = await asyncio.create_subprocess_exec(
                sys.executable, "-m", "community_bot.song_worker", env=env,
                start_new_session=os.name == "posix",
                stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
            )
            try:
                output, _ = await process.communicate(payload)
            finally:
                if process.returncode is None:
                    try:
                        if os.name == "posix":
                            os.killpg(process.pid, signal.SIGKILL)
                        else:
                            process.kill()
                    except ProcessLookupError:
                        pass
                    await process.wait()
            if process.returncode:
                raise OSError("Yandex Music worker failed")
            response = json.loads(output)
            if "error" in response:
                raise SongError(response["error"])
            return response["result"]


async def find_song_by_link(raw_url: str) -> Song:
    """Resolve a pasted song link with the same extractor as downloads."""
    track_id, album_id = parse_track_link(raw_url)
    with tempfile.TemporaryDirectory(prefix="nora-song-meta-") as directory:
        try:
            info = await _run_worker(directory, 50, operation="metadata", track_id=track_id, album_id=album_id)
            return Song(**info)
        except TimeoutError as exc:
            raise SongError("Яндекс слишком долго отвечает на ссылку. Попробуй позже.") from exc
        except (OSError, ValueError, KeyError, TypeError) as exc:
            raise SongError("Не удалось получить песню по ссылке. Проверь доступ к треку в Яндексе.") from exc


async def download_song(song: Song, directory: str, *, max_bytes=MAX_FILE_BYTES) -> Path:
    filename = await _run_worker(
        directory, 100, operation="download", song=asdict(song), max_bytes=max_bytes,
    )
    return Path(directory) / filename


def _daily_key(user_id: int, day: str) -> str:
    """Count NORA song requests independently of the video download allowance."""
    return f"song:daily:{user_id}:{day}"


async def _daily_used(db: Database, user_id: int) -> int:
    day = moscow_now().date().isoformat()
    return int(await db.get_bot_state(_daily_key(user_id, day)) or 0)


async def _quota_error(db: Database, user_id: int) -> str | None:
    if await _daily_used(db, user_id) >= DAILY_LIMIT:
        return (
            f"🎵 Сегодня уже отправлено {DAILY_LIMIT} треков. "
            "Лимит обновится в 00:00 МСК. "
            "Сбросить количество можно через «Сброс всех лимитов» в магазине."
        )
    return None


async def _remaining(db: Database, user_id: int, chat_id: int) -> int:
    now = time.time()
    timestamps = (
        await db.get_bot_state(f"song:last_user:{user_id}"),
        await db.get_bot_state(f"song:last_chat:{chat_id}"),
    )
    return max((max(0, math.ceil(float(value) + COOLDOWN_SECONDS - now)) for value in timestamps if value), default=0)


async def song_care_error(db: Database, user_id: int) -> str | None:
    """Check pet care only for Telegram file delivery."""
    pet = await db.get_pet(user_id)
    if not pet:
        return "Чтобы скачать трек или отправить его в чат, заведи питомца. Слушать музыку в НОРЕ можно бесплатно."
    return care_error(pet)


async def send_song(bot, db: Database, choice: Choices, song: Song) -> None:
    if bot is None:
        return
    async with _SEND_LOCK:
        care_problem = await song_care_error(db, choice.user_id)
        if care_problem:
            await send_error(bot, choice.chat_id, choice.user_id, care_problem)
            return
        quota_error = await _quota_error(db, choice.user_id)
        if quota_error:
            await send_error(bot, choice.chat_id, choice.user_id, quota_error)
            return
        remaining = await _remaining(db, choice.user_id, choice.chat_id)
        if remaining:
            await send_error(
                bot, choice.chat_id, choice.user_id, f"Следующую песню можно запросить через {remaining} сек.",
            )
            return
        cache_key = f"song:file_id:{song.id}"
        cached = await db.get_bot_state(cache_key)
        if cached:
            try:
                sent = await bot.send_audio(choice.chat_id, cached, title=song.title, performer=song.artist,
                                     duration=song.duration or None, caption=song.url)
            except TelegramBadRequest:
                cached = None
            else:
                await _mark_sent(db, choice)
                return sent.audio

        status = await send_error(
        bot, choice.chat_id, choice.user_id, f"🎧 Загружаю: {song.artist} — {song.title}",
        deduplicate=False, dismissible=True,
    )
        try:
            with tempfile.TemporaryDirectory(prefix="nora-song-") as temp:
                path = await download_song(song, temp)
                care_problem = await song_care_error(db, choice.user_id)
                if care_problem:
                    await send_error(bot, choice.chat_id, choice.user_id, care_problem)
                    return
                sent = await bot.send_audio(
                    choice.chat_id, FSInputFile(path), title=song.title,
                    performer=song.artist, duration=song.duration or None,
                    caption=song.url,
                )
                if sent.audio and sent.audio.file_id:
                    await db.set_bot_state(cache_key, sent.audio.file_id)
                await _mark_sent(db, choice)
                return sent.audio
        except (asyncio.TimeoutError, TelegramAPIError):
            logger.warning("Music download/upload failed for track %s", song.id)
            await send_error(bot, choice.chat_id, choice.user_id, "Не удалось отправить песню. Повтори запрос позднее.")
        except SongError as exc:
            await send_error(bot, choice.chat_id, choice.user_id, str(exc))
        except Exception:
            logger.exception("Song download failed for track %s", song.id)
            await send_error(
                bot, choice.chat_id, choice.user_id, "Ошибка загрузки песни. Проверь сессию или попробуй другой трек.",
            )
        finally:
            try:
                await status.delete()
            except TelegramAPIError:
                pass


async def _mark_sent(db: Database, choice: Choices) -> None:
    """Record only a successfully sent audio file.

    The day counter and both independent 60-second clocks are updated in a
    single transaction. Store resets delete only the daily counter, never
    these clock keys.
    """
    now = str(time.time())
    day = moscow_now().date().isoformat()
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        await conn.execute(
            "INSERT INTO bot_state(key,value) VALUES (?,'1') "
            "ON CONFLICT(key) DO UPDATE SET value=CAST(value AS INTEGER)+1",
            (_daily_key(choice.user_id, day),),
        )
        for key in (f"song:last_user:{choice.user_id}", f"song:last_chat:{choice.chat_id}"):
            await conn.execute(
                "INSERT INTO bot_state(key,value) VALUES (?,?) "
                "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (key, now),
            )
        await conn.commit()


@router.message(F.text.func(is_song_request), F.chat.type.in_({"private", "group", "supergroup"}), StateFilter(None))
async def request_song(message: Message, settings: Settings, db: Database) -> None:
    if (not message.from_user or message.from_user.is_bot or message.sender_chat
            or message.forward_origin or message.via_bot):
        return
    if message.chat.type != "private" and message.chat.id != settings.community_chat_id:
        return
    query = song_query(message.text)
    link = song_link_request(message.text)
    if query is None and link is None:
        return
    if not enabled():
        await message_error(message, "Музыкальные запросы пока не подключены. Нужна настройка Яндекса владельцем.")
        return
    if link is not None:
        care_problem = await song_care_error(db, message.from_user.id)
        if care_problem:
            await message_error(message, care_problem)
            return
        try:
            song = await find_song_by_link(link)
        except SongError as exc:
            await message_error(message, str(exc))
            return
        choice = Choices(message.from_user.id, message.chat.id, time.monotonic() + CHOICE_TTL, [song])
        await send_song(message.bot, db, choice, song)
        if message.chat.type != "private":
            await delete_user_command(message, message.bot)
        return
    if query is None or len(query) < 2:
        await message_error(message, "Напиши: Нора песня Кино Группа крови")
        return
    try:
        tracks = await find_songs(query)
    except SongError as exc:
        await message_error(message, str(exc))
        return
    if not tracks:
        await message_error(message, "Песен по этому запросу не нашла.")
        return
    now = time.monotonic()
    for key in list(_CHOICES):
        if _CHOICES[key].expires <= now:
            _CHOICES.pop(key, None)
    if len(_CHOICES) >= 200:
        _CHOICES.pop(next(iter(_CHOICES)))
    key = secrets.token_urlsafe(6)
    _CHOICES[key] = Choices(message.from_user.id, message.chat.id, now + CHOICE_TTL, tracks)
    buttons = [
        [InlineKeyboardButton(text=f"{i + 1}. {song.artist} — {song.title}"[:64],
                              callback_data=f"song:{key}:{i}")]
        for i, song in enumerate(tracks)
    ]
    await personal_reply(message, "🎵 Выбери песню:", reply_markup=InlineKeyboardMarkup(inline_keyboard=buttons))
    if message.chat.type != "private":
        await delete_user_command(message, message.bot)


@router.callback_query(F.data.startswith("song:"))
async def song_chosen(callback: CallbackQuery, db: Database) -> None:
    try:
        _, key, raw_index = (callback.data or "").split(":", 2)
        index = int(raw_index)
        choice = _CHOICES.get(key)
        if choice is None or choice.expires <= time.monotonic() or not 0 <= index < len(choice.tracks):
            await callback.answer("Поиск устарел. Запроси песню ещё раз.", show_alert=True)
            return
        if (callback.from_user.id != choice.user_id or callback.message is None
                or callback.message.chat.id != choice.chat_id):
            await callback.answer("Выбрать песню может только автор запроса.", show_alert=True)
            return
    except (ValueError, AttributeError):
        await callback.answer("Неверный запрос.", show_alert=True)
        return
    care_problem = await song_care_error(db, callback.from_user.id)
    if care_problem:
        await callback.answer(care_problem, show_alert=True)
        return
    await callback.answer("Загружаю песню…")
    await send_song(callback.bot, db, choice, choice.tracks[index])
