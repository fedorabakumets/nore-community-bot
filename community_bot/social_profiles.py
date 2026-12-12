"""Public profile visits and foreground-only Mini App presence, never Telegram online status."""

from __future__ import annotations

import html
import json
import logging
import math
import re
import time
from hashlib import sha256
from io import BytesIO
from uuid import uuid4

from aiogram.enums import ChatMemberStatus
from aiogram.exceptions import TelegramAPIError
from aiohttp import ClientError, web

from community_bot.friends_api import _recipient, accepted
from community_bot.helpers import can_view_profile, effective_role, role_title
from community_bot.music_library import (
    add_resolved_track,
    can_read_library,
    change_collection,
    get_collection,
    is_public,
    public_track,
    saved_track_summary,
    set_public,
    track_id,
)
from community_bot.profile_fields import PROFILE_LINKS, app_profile_ready, profile_age
from community_bot.profile_track import get_track, track_key
from community_bot.profile_visibility import STATE_JOIN, public_fields, public_sql, set_fields, visible_fields
from community_bot.track_disk_cache import TrackResponse

SCHEMA = """
CREATE TABLE IF NOT EXISTS mini_presence (
 user_id INTEGER NOT NULL REFERENCES users(user_id), session TEXT NOT NULL,
 seq INTEGER NOT NULL, active INTEGER NOT NULL CHECK(active IN (0,1)), seen_at REAL NOT NULL,
 PRIMARY KEY(user_id,session)
);
CREATE INDEX IF NOT EXISTS mini_presence_seen ON mini_presence(user_id,seen_at);
CREATE TABLE IF NOT EXISTS mini_presence_settings (
 user_id INTEGER PRIMARY KEY REFERENCES users(user_id), hidden INTEGER NOT NULL CHECK(hidden IN (0,1))
);

CREATE TABLE IF NOT EXISTS profile_gifts (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 sender_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
 recipient_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
 sku TEXT NOT NULL, price INTEGER NOT NULL CHECK(price > 0),
 request_id TEXT NOT NULL, created_at TEXT NOT NULL,
 hidden INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN (0,1)),
 UNIQUE(sender_id,request_id)
);
CREATE INDEX IF NOT EXISTS profile_gifts_recipient ON profile_gifts(recipient_id,id DESC);
CREATE TABLE IF NOT EXISTS profile_gift_pins (
 user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
 source TEXT NOT NULL CHECK(source IN ('nora','telegram')),
 keys_json TEXT NOT NULL,
 PRIMARY KEY(user_id,source)
);
-- Retire the original catalogue, preserving the independent cookie ledger.
DELETE FROM profile_gifts WHERE sku IN ('present','bear','diamond');
"""
TTL = 60
logger = logging.getLogger(__name__)


async def heartbeat(db, uid, session, seq, active, now=None):
    if (
        not isinstance(session, str)
        or not re.fullmatch(r"[A-Za-z0-9_-]{16,80}", session)
        or type(seq) is not int
        or not 0 <= seq <= 2**31 - 1
        or type(active) is not bool
    ):
        raise ValueError("Некорректный статус активности")
    now = time.time() if now is None else now
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        if not await (await conn.execute("SELECT 1 FROM users WHERE user_id=?", (uid,))).fetchone():
            raise ValueError("Сначала открой личный кабинет")
        row = await (
            await conn.execute("SELECT seq FROM mini_presence WHERE user_id=? AND session=?", (uid, session))
        ).fetchone()
        if row and row["seq"] >= seq:
            return
        if not row and not active:
            return
        if not row:
            # A user cannot grow the presence table by opening arbitrary session IDs.
            await conn.execute(
                "DELETE FROM mini_presence WHERE user_id=? AND session NOT IN "
                "(SELECT session FROM mini_presence WHERE user_id=? ORDER BY seen_at DESC LIMIT 4)",
                (uid, uid),
            )
        await conn.execute(
            "INSERT INTO mini_presence VALUES(?,?,?,?,?) ON CONFLICT(user_id,session) DO UPDATE SET "
            "seq=excluded.seq,active=excluded.active,seen_at=excluded.seen_at",
            (uid, session, seq, int(active), now),
        )
        await conn.commit()


async def presence_map(db, ids, now=None):
    if not ids:
        return {}
    now = time.time() if now is None else now
    marks = ",".join("?" for _ in ids)
    rows = await db.fetchall(
        f"SELECT u.user_id,{public_sql('presence')} visible,MAX(p.seen_at) last_seen,"
        "MAX(CASE WHEN p.active=0 THEN p.seen_at END) last_exit,"
        "MAX(CASE WHEN p.active=1 AND p.seen_at>? THEN 1 ELSE 0 END) online "
        "FROM users u LEFT JOIN mini_presence p ON p.user_id=u.user_id "
        + STATE_JOIN + f"WHERE u.user_id IN ({marks}) GROUP BY u.user_id",
        (now - TTL, *ids),
    )
    return {
        row["user_id"]: {
            "visible": bool(row["visible"]),
            "online": bool(row["online"] and row["visible"]),
            "last_seen": row["last_seen"] if row["visible"] else None,
            "last_exit": row["last_exit"] if row["visible"] else None,
        }
        for row in rows
    }


async def status(request):
    db, uid = request.app["db"], request["actor"]["id"]
    user = await db.get_user(uid)
    hidden = bool(user and "presence" not in await public_fields(db, user))
    return web.json_response({"hidden": hidden, "ttl": TTL})


async def update(request):
    body = await request.json()
    if not isinstance(body, dict):
        raise ValueError("Некорректный запрос активности")
    db, uid = request.app["db"], request["actor"]["id"]
    if not await db.get_user(uid):
        from community_bot.miniapp import actor

        await actor(request)
    if set(body) == {"hidden"} and type(body["hidden"]) is bool:
        if not await set_fields(db, uid, {"presence": not body["hidden"]}):
            return web.json_response({"error": "Сначала купи закрытый профиль в магазине"}, status=403)
    elif set(body) == {"session", "seq", "active"}:
        await heartbeat(db, uid, body["session"], body["seq"], body["active"])
    else:
        raise ValueError("Некорректные поля активности")
    return web.json_response({"ok": True})


async def target_for(request):
    db, uid = request.app["db"], request["actor"]["id"]
    raw = request.match_info.get("user_id")
    if raw is None:
        target = await _recipient(db, request.query.get("recipient"))
    elif not raw.isdigit() or len(raw) > 16 or int(raw) <= 0:
        raise web.HTTPNotFound()
    else:
        target = int(raw)
    row = await db.get_user(target)
    from community_bot.bot_identity import is_bot

    bot = request.app.get('bot')
    if not row or await is_bot(db, row, getattr(bot, 'id', None)):
        raise web.HTTPNotFound()
    block = await db.fetchone(
        "SELECT 1 FROM mini_friend_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)",
        (uid, target, target, uid),
    )
    if block and uid != target:
        raise web.HTTPNotFound()
    return row


async def profile(request):
    from community_bot.domain import reputation_tier

    db, uid, settings = request.app["db"], request["actor"]["id"], request.app["settings"]
    target = await target_for(request)
    from community_bot.role_prefixes import prefix_for

    friend = await accepted(db, uid, target["user_id"])
    result = {
        "id": target["user_id"],
        "prefix": await prefix_for(db, settings, target["user_id"]),
        "name": target["profile_name"] or target["telegram_name"] or "Участник",
        "username": target["username"],
        "friend": friend,
        "hidden": True,
        "private": bool(target["profile_private"]),
    }
    fields = await visible_fields(db, target, uid)
    result["gifts_visible"] = "gifts" in fields
    if not fields and not await can_view_profile(db, settings, uid, target):
        return web.json_response(result)
    from community_bot.media_cache import AVATAR_TYPES

    has_avatar = ("avatar" in fields and bool(target["avatar_file_id"])
                  and target["avatar_media_type"] in AVATAR_TYPES)
    result.update(
        hidden=False,
        role=await role_title(db, await effective_role(db, settings, target["user_id"])),
        has_avatar=has_avatar,
        presence=(await presence_map(db, [target["user_id"]]))[target["user_id"]],
    )
    if has_avatar:
        result["avatar_revision"] = sha256(
            (target["avatar_media_type"] + ":" + target["avatar_file_id"]).encode(),
        ).hexdigest()
    if "age" in fields:
        result["age"] = profile_age(target)
    for field, column in (("bio", "profile_bio"), ("city", "city")):
        if field in fields:
            result[field] = target.get(column)
    for link in PROFILE_LINKS.values():
        if link.visibility in fields:
            result[link.field] = target.get(link.field)
    if "track" in fields:
        result["track"] = await saved_track_summary(db, uid, await get_track(db, target["user_id"]))
    if "library" in fields:
        result["music_library_public"] = await can_read_library(db, settings, uid, target["user_id"])
    if "cookies" in fields:
        result["cookies"] = target["cookies"]
    if "reputation" in fields:
        tier = reputation_tier(target["reputation"], settings.restricted_reputation_threshold)
        result.update(reputation=target["reputation"], tier=tier.label)
    if "avatar" in fields:
        from community_bot.profile_theme import appearance

        likes, theme = await appearance(db, target["user_id"])
        result["theme"] = theme
        if (app_profile_ready(target) and await db.feature_enabled("tamagotchi")
                and not db.ban_is_active(await db.ban_reset_state(target["user_id"]))):
            from community_bot.pet_companion import public_pet_appearance

            async with db.connect() as connection:
                pet = await (await connection.execute(
                    "SELECT p.user_id,p.name,p.species,COALESCE(d.level,1) level FROM pets p "
                    "LEFT JOIN pet_development d ON d.user_id=p.user_id WHERE p.user_id=?",
                    (target["user_id"],),
                )).fetchone()
                if pet:
                    result["pet"] = await public_pet_appearance(connection, pet)
        if not target["profile_private"] or uid == target["user_id"]:
            result["likes"] = likes
    return web.json_response(result)


def thumbnail(photo):
    from PIL import Image

    with Image.open(BytesIO(photo)) as source:
        source.thumbnail((96, 96))
        output = BytesIO()
        source.save(output, format="JPEG", quality=82)
        return output.getvalue()


async def avatar(request):
    from community_bot.media_cache import AVATAR_TYPES, avatar_video_key, images

    target = await target_for(request)
    if "avatar" not in await visible_fields(request.app["db"], target, request["actor"]["id"]):
        raise web.HTTPForbidden()
    file_id, media_type = target["avatar_file_id"], target["avatar_media_type"]
    if not file_id or media_type not in AVATAR_TYPES:
        raise web.HTTPNotFound()
    thumb = request.query.get("size") == "thumb"
    media = images(request)
    headers = {}
    try:
        if media_type == "video":
            etag = '"' + avatar_video_key(file_id, thumb) + '"'
            headers["ETag"] = etag
            if request.headers.get("If-None-Match") == etag:
                return web.Response(status=304, headers=headers)
            body = await media.avatar_video(file_id, thumb=thumb)
            content_type = "video/mp4"
        else:
            body = await media.avatar(file_id, thumb=thumb)
            content_type = "image/jpeg"
        fresh = await target_for(request)
        if "avatar" not in await visible_fields(request.app["db"], fresh, request["actor"]["id"]):
            raise web.HTTPForbidden()
        if fresh["avatar_file_id"] != file_id or fresh["avatar_media_type"] != media_type:
            raise web.HTTPNotFound()
    except (TelegramAPIError, ClientError, OSError, ValueError):
        raise web.HTTPNotFound() from None
    return web.Response(body=body, content_type=content_type, headers=headers)


async def _profile_track_target(request):
    if request.path == "/api/profile/track":
        target = await request.app["db"].get_user(request["actor"]["id"])
        if not target:
            raise web.HTTPNotFound()
        return target
    target = await target_for(request)
    if "track" not in await visible_fields(request.app["db"], target, request["actor"]["id"]):
        raise web.HTTPNotFound()
    return target


async def track_audio(request):
    db, bot = request.app["db"], request.app.get("bot")
    target = await _profile_track_target(request)
    track = await get_track(db, target["user_id"])
    if not bot or not track or track["revision"] != request.query.get("v"):
        raise web.HTTPNotFound()
    if request.query.get("check") == "1":
        return web.Response(status=204)
    try:
        lease = await request.app["track_disk_cache"].open_track(bot, track)
    except (TelegramAPIError, ClientError, OSError, ValueError):
        raise web.HTTPBadGateway() from None
    try:
        fresh = await _profile_track_target(request)
        latest = await get_track(db, fresh["user_id"])
        if not latest or latest["revision"] != track["revision"] or latest["file_id"] != track["file_id"]:
            raise web.HTTPNotFound()
        return TrackResponse(lease, track["mime"], request.headers)
    except BaseException:
        lease.close()
        raise


async def save_profile_track(request):
    db, uid = request.app["db"], request["actor"]["id"]
    target = await db.get_user(uid) if request.path == "/api/profile/track/save" else await target_for(request)
    if not target or "track" not in await visible_fields(db, target, uid):
        raise web.HTTPNotFound()
    payload = await request.json()
    if (not isinstance(payload, dict) or type(payload.get("saved")) is not bool
            or not isinstance(payload.get("revision"), str)):
        raise web.HTTPBadRequest()
    try:
        result = await change_collection(
            db, uid, target_id=target["user_id"], revision=payload["revision"], saved=payload["saved"],
        )
    except ValueError as error:
        return web.json_response({"error": str(error)}, status=409)
    return web.json_response(result)


async def music_library(request):
    db, uid = request.app["db"], request["actor"]["id"]
    if request.method == "POST":
        payload = await request.json()
        if not isinstance(payload, dict):
            raise web.HTTPBadRequest()
        try:
            result = await change_collection(db, uid, key=payload.get("id"), saved=False)
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        return web.json_response(result)
    entries = await get_collection(db, uid)
    user = await db.get_user(uid)
    fields = await public_fields(db, user) if user else frozenset()
    return web.json_response({
        "public": "library" in fields,
        "activity_public": "music_activity" in fields,
        "privacy_editable": bool(user and user["profile_private"]),
        "tracks": [public_track(key, track) for key, track in reversed(list(entries.items()))],
    })


async def library_audio(request):
    db, bot, uid = request.app["db"], request.app.get("bot"), request["actor"]["id"]
    key = request.match_info["track_id"]
    owner = uid
    if "user_id" in request.match_info:
        owner = (await target_for(request))["user_id"]
        if not await can_read_library(db, request.app["settings"], uid, owner):
            raise web.HTTPNotFound()
    track = (await get_collection(db, owner)).get(key)
    if not bot or not track or track["revision"] != request.query.get("v"):
        raise web.HTTPNotFound()
    if request.query.get("check") == "1":
        return web.Response(status=204)
    try:
        lease = await request.app["track_disk_cache"].open_track(bot, track)
    except (TelegramAPIError, ClientError, OSError, ValueError):
        raise web.HTTPBadGateway() from None
    try:
        latest = (await get_collection(db, owner)).get(key)
        if (not latest or latest["revision"] != track["revision"] or latest["file_id"] != track["file_id"]
                or not await can_read_library(db, request.app["settings"], uid, owner)):
            raise web.HTTPNotFound()
        return TrackResponse(lease, track["mime"], request.headers)
    except BaseException:
        lease.close()
        raise


async def library_visibility(request):
    db, uid = request.app["db"], request["actor"]["id"]
    payload = await request.json()
    if not isinstance(payload, dict) or type(payload.get("public")) is not bool:
        raise web.HTTPBadRequest()
    if not await set_public(db, uid, payload["public"]):
        return web.json_response({"error": "Сначала купи закрытый профиль в магазине"}, status=403)
    return web.json_response({"public": await is_public(db, uid)})


async def public_music_library(request):
    db, uid = request.app["db"], request["actor"]["id"]
    target = await target_for(request)
    owner = target["user_id"]
    if not await can_read_library(db, request.app["settings"], uid, owner):
        raise web.HTTPNotFound()
    entries = await get_collection(db, owner)
    return web.json_response({"tracks": [
        public_track(key, track) for key, track in reversed(list(entries.items()))
    ]})


async def _share_track_source(db, settings, uid, source, revision):
    """Resolve only an authorized, current audio reference; never accept a file ID from the client."""
    from community_bot import music_artist

    if isinstance(source, str) and source.startswith(music_artist.SOURCE):
        return music_artist.resolve(source, revision)
    if isinstance(source, str) and source.startswith(("/api/music-library/history/", "/api/music-library/social/")):
        from community_bot.music_discovery import resolve

        return await resolve(db, uid, source, revision)
    match = re.fullmatch(
        r"/api/(?:(?:people/([1-9][0-9]{0,15})/)?(track|music-library/[a-f0-9]{64})|profile/track)",
        source,
    ) if isinstance(source, str) else None
    if not match or not isinstance(revision, str) or not re.fullmatch(r"[a-f0-9]{32}", revision):
        raise web.HTTPBadRequest()
    owner = int(match.group(1)) if match.group(1) else uid
    target = await db.get_user(owner)
    if not target:
        return None
    library = (match.group(2) or "").startswith("music-library/")
    if owner != uid and not library:
        if "track" not in await visible_fields(db, target, uid):
            return None
        if await db.fetchone(
            "SELECT 1 FROM mini_friend_blocks WHERE (blocker_id=? AND blocked_id=?) "
            "OR (blocker_id=? AND blocked_id=?)",
            (uid, owner, owner, uid),
        ):
            return None
    if library:
        if not await can_read_library(db, settings, uid, owner):
            return None
        track = (await get_collection(db, owner)).get(match.group(2).split("/")[1])
    else:
        track = await get_track(db, owner)
    return track if track and track["revision"] == revision else None


# Only the caller's recently unliked library audio can remain actionable in
# the in-memory player. It is never returned by the library or audio routes.
_PLAYER_UNDO = {}
_PLAYER_UNDO_TTL = 7200
_PLAYER_UNDO_LIMIT = 1024


async def _player_track_source(db, settings, uid, source, revision):
    track = await _share_track_source(db, settings, uid, source, revision)
    if track:
        return track
    if isinstance(source, str) and re.fullmatch(r"/api/music-library/[a-f0-9]{64}", source):
        cached = _PLAYER_UNDO.get((uid, source, revision))
        if cached and cached[0] > time.monotonic():
            return cached[1]
    return None


def _remember_unliked(uid, source, revision, track):
    if source != "/api/music-library/" + track_id(track):
        return
    now = time.monotonic()
    for key, entry in list(_PLAYER_UNDO.items()):
        if entry[0] <= now:
            _PLAYER_UNDO.pop(key, None)
    key = (uid, source, revision)
    _PLAYER_UNDO.pop(key, None)
    _PLAYER_UNDO[key] = (now + _PLAYER_UNDO_TTL, track)
    while len(_PLAYER_UNDO) > _PLAYER_UNDO_LIMIT:
        _PLAYER_UNDO.pop(next(iter(_PLAYER_UNDO)))


async def current_track_collection(request):
    """Check, like/unlike, or independently pin an authorized playable track."""
    db, settings, uid = request.app["db"], request.app["settings"], request["actor"]["id"]
    payload = await request.json() if request.method == "POST" else request.query
    if request.method == "POST" and not isinstance(payload, dict):
        raise web.HTTPBadRequest()
    source, revision = payload.get("source"), payload.get("revision")
    track = await _player_track_source(db, settings, uid, source, revision)
    if not track:
        return web.json_response({"error": "Трек изменился или больше недоступен"}, status=404)
    key = track_id(track)
    profile = await get_track(db, uid)
    result = {"id": key, "in_profile": bool(profile and track_id(profile) == key)}
    if request.method == "POST":
        action = payload.get("action", "like")
        if action == "profile":
            if not result["in_profile"]:
                profile = {**track, "revision": uuid4().hex}
                await db.set_bot_state(track_key(uid), json.dumps(profile, ensure_ascii=False))
            result["in_profile"] = True
            result["profile_track"] = await saved_track_summary(db, uid, profile)
        elif action == "like":
            saved = payload.get("saved", True)
            if type(saved) is not bool:
                raise web.HTTPBadRequest()
            if saved:
                await add_resolved_track(db, uid, track)
                _PLAYER_UNDO.pop((uid, source, revision), None)
                result["track"] = public_track(key, track)
            else:
                await change_collection(db, uid, key=key, saved=False)
                _remember_unliked(uid, source, revision, track)
        else:
            raise web.HTTPBadRequest()
    result["saved"] = key in await get_collection(db, uid)
    return web.json_response(result)


async def share_track(request):
    """Send the selected track as a native Telegram audio in the configured community."""
    from aiogram.types import FSInputFile

    from community_bot.group_message_close import without_group_close
    from community_bot.music_api import CHAT_COOLDOWN, COOLDOWN, save
    from community_bot.reply_rich import bot_publication
    from community_bot.routers.song_requests import song_care_error

    db, settings, uid = request.app["db"], request.app["settings"], request["actor"]["id"]
    bot = request.app.get("bot")
    chat = getattr(settings, "community_chat_id", 0)
    user = await db.get_user(uid)
    if not bot or not chat:
        return web.json_response({"error": "Чат Норы пока недоступен"}, status=503)
    if not user or int(user["reputation"]) < getattr(settings, "restricted_reputation_threshold", 50):
        return web.json_response({"error": "Репутация ниже бронзы: писать в чат нельзя"}, status=403)
    problem = await song_care_error(db, uid)
    if problem:
        return web.json_response({"error": problem}, status=403)
    payload = await request.json()
    if not isinstance(payload, dict):
        raise web.HTTPBadRequest()
    source, revision = payload.get("source"), payload.get("revision")
    track = await _player_track_source(db, settings, uid, source, revision)
    if not track:
        return web.json_response({"error": "Трек изменился или больше недоступен"}, status=404)
    try:
        member = await bot.get_chat_member(chat, uid)
        if member.status not in {ChatMemberStatus.MEMBER, ChatMemberStatus.ADMINISTRATOR,
                                 ChatMemberStatus.CREATOR, ChatMemberStatus.RESTRICTED} or (
            member.status == ChatMemberStatus.RESTRICTED and not (
                member.is_member and member.can_send_messages and member.can_send_audios
            )
        ):
            return web.json_response({"error": "Сейчас отправлять музыку в чат нельзя"}, status=403)
        if member.status == ChatMemberStatus.MEMBER:
            group = await bot.get_chat(chat)
            permissions = getattr(group, "permissions", None)
            if permissions and (permissions.can_send_audios is False or permissions.can_send_messages is False):
                return web.json_response({"error": "В чате отключена отправка музыки"}, status=403)
    except TelegramAPIError:
        return web.json_response({"error": "Не удалось проверить доступ к чату"}, status=503)
    # Recheck privacy/revision after the Telegram membership request.
    track = await _player_track_source(db, settings, uid, source, revision)
    if not track:
        return web.json_response({"error": "Трек изменился или больше недоступен"}, status=404)
    # Use the existing music-send limits, shared with the seasonal music feature.
    now = time.time()
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        for key, cooldown in ((f"nora_music_send:{uid}", COOLDOWN), ("nora_music_chat", CHAT_COOLDOWN)):
            row = await (await conn.execute("SELECT value FROM bot_state WHERE key=?", (key,))).fetchone()
            remaining = math.ceil(float(row["value"]) + cooldown - now) if row else 0
            if remaining > 0:
                return web.json_response(
                    {"error": f"Подожди {remaining} сек. перед отправкой музыки", "retry_after": remaining},
                    status=429,
                )
        await save(conn, f"nora_music_send:{uid}", now)
        await save(conn, "nora_music_chat", now)
        await conn.commit()
    name = html.escape(str(user.get("profile_name") or user.get("telegram_name") or "Участник")[:80])
    lease = None
    try:
        media = track["file_id"]
        from community_bot.music_artist import release_paths

        local = release_paths().get(media)
        if local:
            media = FSInputFile(local)
        elif media.startswith("catalog:"):
            lease = await request.app["track_disk_cache"].open_track(bot, track)
            # Recheck source after a possible external download.
            if not await _player_track_source(db, settings, uid, source, revision):
                return web.json_response({"error": "Трек больше недоступен"}, status=404)
            media = FSInputFile(lease.file.name, filename="track.mp3")
        with bot_publication(), without_group_close():
            await bot.send_audio(
                chat_id=chat, audio=media, title=track["title"],
                performer=track["artist"] or None, duration=track["duration"],
                caption=f'🎧 <b><a href="tg://user?id={uid}">{name}</a></b> поделился треком',
                parse_mode="HTML",
            )
    except (TelegramAPIError, OSError, TimeoutError, ValueError):
        # Keep the reservation: Telegram may have accepted a timed-out request.
        return web.json_response(
            {"error": "Отправка не подтверждена. Проверь чат перед повтором"}, status=502,
        )
    finally:
        if lease:
            lease.close()
    return web.json_response({"sent": True, "message": "Трек отправлен в чат", "retry_after": COOLDOWN})


# Collectible profile gifts, separate from consumable store products.
PROFILE_GIFTS = {
    "heels": {"title": "Каблуки", "emoji": "👠", "price": 500, "animation": "/gift-art/heels.json"},
    "noodles": {"title": "Доширак", "emoji": "🍜", "price": 100, "animation": "/gift-art/noodles.json"},
    "toilet": {"title": "Золотой унитаз", "emoji": "🚽", "price": 1000, "animation": "/gift-art/toilet.json",
               "collectible": True, "center": "#745529", "edge": "#211a16",
               "pattern": "/gift-art/toilet-pattern.svg", "backdrop": "Золотой трон",
               "symbol": "Королевские регалии"},
}


def gift_pin_keys(items, stored):
    visible = [str(gift["pin_id"]) for gift in items if not gift.get("hidden")]
    if stored is None:
        return list(dict.fromkeys(visible))[:3]
    return [key for key in stored if key in visible][:3]


async def profile_gifts(request):
    db, uid = request.app["db"], request["actor"]["id"]
    target = await target_for(request)
    target_id = target["user_id"]
    own = uid == target_id
    from community_bot.profile_theme import appearance

    async def theme_allowed(user, fields):
        return "avatar" in fields and (await appearance(db, user["user_id"]))[1] == "nft"

    fields = await visible_fields(db, target, uid)
    if "gifts" not in fields and not await theme_allowed(target, fields):
        raise web.HTTPNotFound()
    async with db.connect() as conn:
        settings = await (await conn.execute(
            "SELECT source,keys_json FROM profile_gift_pins WHERE user_id=?", (target_id,)
        )).fetchall()
        pins = {row["source"]: json.loads(row["keys_json"]) for row in settings}
        nora_ids = [int(key) for key in pins.get("nora", [])][:3]
        nora_ids += [0] * (3 - len(nora_ids))
        rows = await (await conn.execute(
            """SELECT g.id,g.sku,g.created_at,g.hidden,
                      CASE WHEN g.sender_id IS NULL AND g.request_id LIKE 'nora-gifts-launch-20261130:%'
                           THEN 'Нора' WHEN EXISTS (
                          SELECT 1 FROM mini_friend_blocks b
                          WHERE (b.blocker_id=? AND b.blocked_id=g.sender_id)
                             OR (b.blocked_id=? AND b.blocker_id=g.sender_id)
                      ) THEN 'Участник' ELSE COALESCE(NULLIF(u.profile_name,''),
                           NULLIF(u.telegram_name,''),'Участник') END AS sender
               FROM profile_gifts g LEFT JOIN users u ON u.user_id=g.sender_id
               WHERE g.recipient_id=? AND (? OR g.hidden=0) AND g.sku IN ('heels','noodles','toilet')
               ORDER BY (g.id IN (?,?,?)) DESC,g.id DESC LIMIT 100""",
            (uid, uid, target_id, int(own), *nora_ids),
        )).fetchall()
        count = await (await conn.execute(
            "SELECT COUNT(*) FROM profile_gifts WHERE recipient_id=? AND (? OR hidden=0) "
            "AND sku IN ('heels','noodles','toilet')",
            (target_id, int(own)),
        )).fetchone()
    from community_bot.telegram_profile_gifts import public_gifts

    telegram, telegram_count, available = await public_gifts(
        request.app.get("bot"), target_id, refresh=own and request.query.get("refresh") == "1",
    )
    items = [dict(row, source="nora", pin_id=str(row["id"])) for row in rows] + [dict(gift) for gift in telegram]
    items.sort(key=lambda item: item["created_at"], reverse=True)
    for source in ("nora", "telegram"):
        source_items = [gift for gift in items if gift["source"] == source]
        selected = gift_pin_keys(source_items, pins.get(source))
        for gift in source_items:
            gift["pinned"] = gift["pin_id"] in selected and not gift["hidden"]
    # Telegram may take several seconds; check current permissions before returning.
    fresh = await target_for(request)
    fields = await visible_fields(db, fresh, uid)
    if "gifts" not in fields:
        if not await theme_allowed(fresh, fields):
            raise web.HTTPNotFound()
        # A visible NFT appearance does not grant access to the collection.
        backdrop = None
        for gift in items:
            if gift["hidden"] or not gift["pinned"]:
                continue
            item = PROFILE_GIFTS.get(gift["sku"], {}) if gift["source"] == "nora" else gift.get("item", {})
            unique = item.get("collectible") if gift["source"] == "nora" else item.get("slug") and item.get("number")
            if unique and item.get("center") and item.get("edge"):
                backdrop = {key: item[key] for key in ("center", "edge", "pattern") if key in item}
                break
        return web.json_response({"theme_only": True, "theme_backdrop": backdrop})
    result = {"items": items, "count": count[0] + telegram_count,
              "catalog": PROFILE_GIFTS, "own": own, "telegram_available": available}
    if own:
        public = await public_fields(db, fresh)
        result["public_gifts"] = "gifts" in public
        result["public_avatar"] = "avatar" in public
    return web.json_response(result, headers={"Cache-Control": "no-store"})


async def pin_profile_gift(request):
    db, uid = request.app["db"], request["actor"]["id"]
    body = await request.json()
    if not isinstance(body, dict) or set(body) != {"source", "key", "pinned"}:
        raise ValueError("Некорректный запрос")
    source, key, pinned = body["source"], body["key"], body["pinned"]
    if source not in ("nora", "telegram") or not isinstance(key, str) or type(pinned) is not bool:
        raise ValueError("Некорректный запрос")
    telegram = []
    if source == "telegram":
        if not re.fullmatch(r"[a-f0-9]{64}", key):
            raise ValueError("Подарок не найден")
        from community_bot.telegram_profile_gifts import public_gifts
        telegram, _, available = await public_gifts(request.app.get("bot"), uid)
        if not available:
            raise ValueError("Подарки Telegram временно недоступны")
    elif not re.fullmatch(r"[0-9]{1,18}", key):
        raise ValueError("Подарок не найден")
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        stored = await (await conn.execute(
            "SELECT keys_json FROM profile_gift_pins WHERE user_id=? AND source=?", (uid, source)
        )).fetchone()
        if source == "nora":
            rows = await (await conn.execute(
                """SELECT id,hidden FROM profile_gifts WHERE recipient_id=? AND hidden=0
                   AND sku IN ('heels','noodles','toilet') ORDER BY id DESC""", (uid,)
            )).fetchall()
            items = [dict(row, pin_id=str(row["id"])) for row in rows]
        else:
            items = sorted(telegram, key=lambda gift: gift["created_at"], reverse=True)
        if key not in {gift["pin_id"] for gift in items}:
            raise ValueError("Подарок не найден")
        selected = gift_pin_keys(items, json.loads(stored["keys_json"]) if stored else None)
        if pinned and key not in selected:
            if len(selected) >= 3:
                raise ValueError("Можно закрепить только 3 подарка этого типа. Сначала открепи один.")
            selected.append(key)
        elif not pinned and key in selected:
            selected.remove(key)
        await conn.execute(
            """INSERT INTO profile_gift_pins(user_id,source,keys_json) VALUES(?,?,?)
               ON CONFLICT(user_id,source) DO UPDATE SET keys_json=excluded.keys_json""",
            (uid, source, json.dumps(selected)),
        )
        await conn.commit()
    return web.json_response({"ok": True})


async def send_profile_gift(request):
    from datetime import UTC, datetime

    from community_bot.profile_fields import app_profile_ready

    db, uid = request.app["db"], request["actor"]["id"]
    target = await target_for(request)
    target_id = target["user_id"]
    body = await request.json()
    if not isinstance(body, dict) or set(body) != {"sku", "request_id"}:
        raise ValueError("Некорректный подарок")
    sku, key = body["sku"], body["request_id"]
    if (not isinstance(sku, str) or sku not in PROFILE_GIFTS
            or not isinstance(key, str) or not re.fullmatch(r"[a-f0-9-]{36}", key)):
        raise ValueError("Некорректный подарок")
    price = PROFILE_GIFTS[sku]["price"]
    now = datetime.now(UTC).isoformat()
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        old = await (await conn.execute(
            "SELECT recipient_id,sku FROM profile_gifts WHERE sender_id=? AND request_id=?", (uid,key)
        )).fetchone()
        sender = await (await conn.execute(
            "SELECT cookies,cookie_debt,profile_name,telegram_name FROM users WHERE user_id=?", (uid,)
        )).fetchone()
        if not sender:
            raise ValueError("Профиль недоступен")
        if old:
            if old["recipient_id"] != target_id or old["sku"] != sku:
                raise ValueError("Запрос уже использован")
            return web.json_response({"ok": True, "balance": sender["cookies"]})
        recipient = await (await conn.execute("SELECT * FROM users WHERE user_id=?", (target_id,))).fetchone()
        block = await (await conn.execute(
            "SELECT 1 FROM mini_friend_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)",
            (uid,target_id,target_id,uid)
        )).fetchone()
        gift_access = True
        if recipient and uid != target_id and recipient["profile_private"]:
            state = await (await conn.execute(
                "SELECT json_extract(value, '$.gifts') FROM bot_state WHERE key=?",
                (f"profile_visibility:{target_id}",),
            )).fetchone()
            gift_access = bool(state and state[0] == 1)
        if (not recipient or (uid != target_id and (not gift_access or block))
                or not app_profile_ready(dict(recipient))):
            raise ValueError("Профиль недоступен")
        if sender["cookie_debt"]:
            raise ValueError("Сначала погаси долг")
        if sender["cookies"] < price:
            raise ValueError("Недостаточно печенек")
        await db._add_cookies(conn, uid, -price, "profile_gift", f"{sku}:to:{target_id}", now)
        await conn.execute(
            "INSERT INTO profile_gifts(sender_id,recipient_id,sku,price,request_id,created_at) VALUES(?,?,?,?,?,?)",
            (uid,target_id,sku,price,key,now)
        )
        if uid != target_id:
            sender_name = " ".join(str(sender["profile_name"] or sender["telegram_name"] or "Участник").split())[:80]
            recipient_name = " ".join(
                str(recipient["profile_name"] or recipient["telegram_name"] or "Участник").split()
            )[:80]
            gift_title = PROFILE_GIFTS[sku]["title"]
            # The gift and its inbox entry are committed atomically. Self-purchases are silent.
            await conn.execute(
                """INSERT INTO notify_inbox(user_id,channel,text,created_at,read,delivered)
                   SELECT ?,'gifts',?,?,0,1 WHERE NOT EXISTS (
                     SELECT 1 FROM notify_prefs WHERE user_id=? AND channel='gifts' AND enabled=0
                   )""",
                (target_id, f"🎁 {html.escape(sender_name)} дарит тебе подарок: «{gift_title}»!", now, target_id),
            )
        await conn.commit()
    if uid != target_id:
        await announce_profile_gift(request, sender_name, recipient_name, gift_title, uid, target_id)
    return web.json_response({"ok": True, "balance": sender["cookies"] - price})


async def announce_profile_gift(request, sender_name, recipient_name, gift_title, uid, target_id):
    """Best-effort group announcement after a new successful gift; never on replay."""
    from community_bot.group_message_close import without_group_close
    from community_bot.reply_rich import bot_publication

    bot = request.app.get("bot")
    chat = getattr(request.app.get("settings"), "community_chat_id", 0)
    if not bot or not chat:
        return
    try:
        with bot_publication(), without_group_close():
            await bot.send_message(
                chat_id=chat,
                text=(f'🎁 <b>{html.escape(sender_name)}</b> подарил(а) '
                      f'<b>{html.escape(recipient_name)}</b> подарок «{html.escape(gift_title)}»!'),
                parse_mode="HTML", request_timeout=5,
            )
    except Exception as error:
        # A failed Telegram announcement must not undo the already purchased gift.
        logger.warning("Profile gift announcement failed (%s)", type(error).__name__)


async def hide_profile_gift(request):
    db, uid = request.app["db"], request["actor"]["id"]
    body = await request.json()
    if not isinstance(body, dict) or set(body) != {"hidden"} or type(body["hidden"]) is not bool:
        raise ValueError("Некорректный запрос")
    raw = request.match_info.get("gift_id", "")
    if not raw.isdigit() or len(raw)>18:
        raise ValueError("Подарок не найден")
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        cursor = await conn.execute(
            "UPDATE profile_gifts SET hidden=? WHERE id=? AND recipient_id=? "
            "AND sku IN ('heels','noodles','toilet')", (int(body["hidden"]), int(raw), uid)
        )
        if cursor.rowcount != 1:
            raise ValueError("Подарок не найден")
        if body["hidden"]:
            stored = await (await conn.execute(
                "SELECT keys_json FROM profile_gift_pins WHERE user_id=? AND source='nora'", (uid,)
            )).fetchone()
            if stored:
                keys = [key for key in json.loads(stored["keys_json"]) if key != raw]
                await conn.execute("UPDATE profile_gift_pins SET keys_json=? WHERE user_id=? AND source='nora'",
                                   (json.dumps(keys), uid))
        await conn.commit()
    return web.json_response({"ok": True})
