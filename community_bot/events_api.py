"""Native event editor backed by the existing studio registry and RSVP ledger."""

from __future__ import annotations

import asyncio
import html
import json
import logging
import re
import secrets
from datetime import UTC, datetime
from itertools import groupby
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter
from aiogram.types import (
    BufferedInputFile,
    InputMediaPhoto,
    InputMediaVideo,
    InputRichBlockButtons,
    InputRichBlockPhoto,
    InputRichBlockVideo,
    InputRichMessage,
    RichMessageButton,
)
from aiohttp import web

from community_bot.ephemeral import keep_in_chat
from community_bot.group_message_close import without_group_close
from community_bot.helpers import can_view_profile, has_permission, rank_of_user
from community_bot.permissions import PERM_ADMIN_PANEL, PERM_MENTION, PERM_POST
from community_bot.rsvp import event_lock, event_url, refresh_event_markup


def config_key(eid):
    return "event_config:" + eid


async def config(db, eid):
    raw = await db.get_bot_state(config_key(eid))
    return json.loads(raw) if raw else {}


async def has_room(connection, eid):
    row = await (await connection.execute("SELECT value FROM bot_state WHERE key=?", (config_key(eid),))).fetchone()
    cap = int(json.loads(row["value"]).get("capacity", 0)) if row else 0
    count = await (await connection.execute("SELECT COUNT(*) n FROM event_rsvps WHERE event_id=?", (eid,))).fetchone()
    return not cap or count["n"] < cap


def editor_grant_key(uid):
    return f"event_editor:{uid}"


async def allowed(db, settings, uid, *, require_admin=False):
    if not require_admin and await db.get_bot_state(editor_grant_key(uid)) == "1":
        return True
    return await rank_of_user(db, settings, uid) >= 70 and all(
        [
            await has_permission(db, settings, uid, PERM_ADMIN_PANEL),
            await has_permission(db, settings, uid, PERM_POST),
        ]
    )


async def authorize(request, *, require_admin=False):
    if not await allowed(
        request.app["db"], request.app["settings"], request["actor"]["id"], require_admin=require_admin
    ):
        raise web.HTTPForbidden(reason="Недостаточно прав для этого действия")


def description_blocks(description):
    def classify(line):
        if line.startswith("> "):
            return "quote", line[2:]
        if len(line) > 4 and line.startswith("**") and line.endswith("**"):
            return "bold", line[2:-2]
        return "text", line

    lines = [classify(line) for line in description.split("\n")]
    if all(kind == "text" for kind, _ in lines):
        return []
    return [
        {"kind": kind, "text": "\n".join(line for _, line in group)}
        for kind, group in groupby(lines, key=lambda line: line[0])
    ]


def render_description(description):
    blocks = description_blocks(description)
    if not blocks:
        return "<blockquote expandable>" + html.escape(description) + "</blockquote>"
    tags = {"bold": "b", "quote": "blockquote"}
    parts = []
    for block in blocks:
        value = html.escape(block["text"])
        tag = tags.get(block["kind"])
        parts.append(f"<{tag}>{value}</{tag}>" if tag else value)
    return "\n".join(parts)


def render_post(event, cfg, price):
    text = f"🎟 <b>{html.escape(event['title'])}</b>"
    if event.get("starts_at"):
        label = (
            datetime.fromisoformat(event["starts_at"])
            .astimezone(ZoneInfo("Europe/Moscow"))
            .strftime("%d.%m.%Y · %H:%M")
        )
        text += f"\n📅 {label} МСК"
    if cfg.get("location"):
        text += "\n📍 " + html.escape(cfg["location"])
    if cfg.get("registration_only"):
        text += "\n🎫 Запись без оплаты в Норе"
    else:
        text += "\n" + (f"🍪 Участие: {price} печенек" if price else "🎫 Бесплатное участие")
    if cfg.get("capacity"):
        text += f" · Мест: {cfg['capacity']}"
    if event.get("description"):
        text += "\n\n" + render_description(event["description"])
    if cfg.get("links"):
        text += "\n\n<b>Доп. информация</b>\n" + "\n".join(
            f'↗ <a href="{html.escape(link["url"], quote=True)}">{html.escape(link["label"])}</a>'
            for link in cfg["links"]
        )
    return text


async def rich_event_payload(db, event, cfg, *, photo=None):
    from community_bot.posting import compose_post_markup
    from community_bot.private_rich import text_blocks

    eid = event["event_id"]
    active = event["status"] == "active"
    state = {"cancelled": "Мероприятие отменено", "disabled": "⏸ Запись приостановлена"}
    banner = f"<b>{state[event['status']]}</b>\n" if not active else ""
    offer = await db.get_event_offer(eid)
    price = int(offer["price"]) if offer else 0
    blocks = []
    media_id = photo or cfg.get("media_id")
    if media_id:
        if cfg.get("media_type", event.get("media_type")) == "video" and not photo:
            blocks.append(InputRichBlockVideo(video=InputMediaVideo(media=media_id)))
        else:
            blocks.append(InputRichBlockPhoto(photo=InputMediaPhoto(media=media_id)))
    blocks.extend(text_blocks(banner + render_post(event, cfg, price), "HTML", compact=False))
    if active and offer:
        blocks.append(InputRichBlockButtons(buttons=[
            RichMessageButton(text=offer["button_text"], callback_data=f"evpay:{eid}", style="success"),
        ]))
    if active and event["rsvp_enabled"]:
        count = await db.event_participant_count(eid)
        blocks.append(InputRichBlockButtons(buttons=[
            RichMessageButton(text=f"Я буду ({count})", callback_data=f"rsvp:{eid}", style="success"),
        ]))
    return {
        "rich_message": InputRichMessage(blocks=blocks, skip_entity_detection=True),
        "reply_markup": compose_post_markup(cfg.get("post_buttons")),
    }


def validate(body):
    if not isinstance(body, dict):
        raise ValueError("Ожидаются настройки мероприятия")
    title, description = body.get("title", ""), body.get("description", "")
    location, links, poll = body.get("location", ""), body.get("links", []), body.get("poll")
    if not isinstance(title, str) or not 2 <= len(title.strip()) <= 80:
        raise ValueError("Название: от 2 до 80 символов")
    if not isinstance(description, str) or len(description) > 2500:
        raise ValueError("Описание: до 2500 символов")
    if not isinstance(location, str) or len(location) > 200:
        raise ValueError("Локация: до 200 символов")
    price, capacity = body.get("price", 0), body.get("capacity", 0)
    if type(price) is not int or not 0 <= price <= 1_000_000:
        raise ValueError("Цена: целое число от 0 до 1 000 000. Ноль — бесплатно")
    if type(capacity) is not int or not 0 <= capacity <= 100000:
        raise ValueError("Лимит участников: от 0 до 100 000. Ноль — без ограничения")
    if not isinstance(links, list) or len(links) > 8:
        raise ValueError("Можно добавить до 8 ссылок")
    for link in links:
        if not isinstance(link, dict) or not isinstance(link.get("label"), str) or not isinstance(link.get("url"), str):
            raise ValueError("Каждой ссылке нужны название и адрес")
        u = urlparse(link["url"])
        if (
            not 1 <= len(link["label"].strip()) <= 60
            or len(link["url"]) > 2000
            or (u.scheme not in {"https", "http"} or not u.hostname or u.username or u.password)
        ):
            raise ValueError("Укажи название ссылки и корректный адрес http(s)")
    starts = body.get("starts_at") or None
    if starts:
        try:
            dt = datetime.fromisoformat(starts)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=ZoneInfo("Europe/Moscow"))
            starts = dt.astimezone(UTC).isoformat()
        except (ValueError, TypeError):
            raise ValueError("Проверь дату и время начала") from None
    if poll:
        if (
            not isinstance(poll, dict)
            or not isinstance(poll.get("question"), str)
            or not (1 <= len(poll["question"].strip()) <= 300)
            or not isinstance(poll.get("options"), list)
            or not 2 <= len(poll["options"]) <= 10
            or any(not isinstance(o, str) or not 1 <= len(o.strip()) <= 100 for o in poll["options"])
        ):
            raise ValueError("Опрос: вопрос до 300 символов и 2–10 вариантов до 100 символов")
        if len({o.strip().casefold() for o in poll["options"]}) != len(poll["options"]):
            raise ValueError("Варианты опроса не должны повторяться")
        poll = {
            "question": poll["question"].strip(),
            "options": [o.strip() for o in poll["options"]],
            "anonymous": bool(poll.get("anonymous", True)),
        }
    return {
        "title": title.strip(),
        "description": description.strip(),
        "starts_at": starts,
        "price": price,
        "location": location.strip(),
        "capacity": capacity,
        "links": links,
        "poll": poll,
    }


async def public_events(db, uid):
    rows = await db.fetchall(
        "SELECT * FROM studio_events WHERE status='active' ORDER BY starts_at IS NULL,starts_at,created_at"
    )
    result = []
    for e in rows:
        cfg, offer = await config(db, e["event_id"]), await db.get_event_offer(e["event_id"])
        organizer = await db.get_user(cfg["organizer_id"]) if cfg.get("organizer_id") else None
        result.append(
            {
                "id": e["event_id"],
                "title": e["title"],
                "description": e["description"],
                "description_blocks": description_blocks(e["description"]),
                "registration_only": bool(cfg.get("registration_only")),
                "organizer": {
                    "id": organizer["user_id"],
                    "name": organizer["profile_name"] or organizer["telegram_name"] or organizer["username"],
                    "role": "Ивент-менеджер",
                } if organizer else None,
                "starts_at": e["starts_at"],
                "price": int(offer["price"]) if offer else 0,
                "location": cfg.get("location", ""),
                "capacity": cfg.get("capacity", 0),
                "links": cfg.get(
                    "links",
                    [{"label": b["text"], "url": b["url"]} for b in json.loads(e["buttons_json"]) if b.get("url")],
                ),
                "has_media": bool(cfg.get("cover_id")),
                "count": await db.event_participant_count(e["event_id"]),
                "joined": await db.has_event_rsvp(e["event_id"], uid),
                "paid": await db.has_event_payment(e["event_id"], uid),
            }
        )
    return result


async def participants(request):
    db, settings, uid = request.app["db"], request.app["settings"], request["actor"]["id"]
    eid = request.match_info["event_id"]
    event = await db.get_studio_event(eid)
    if not event or event["status"] != "active":
        raise web.HTTPNotFound()
    offset = int(request.query.get("offset", "0"))
    if not 0 <= offset <= 100_000:
        raise ValueError("Некорректная страница списка участников")
    limit = 30
    rows = await db.list_rsvps(eid, offset=offset, limit=limit + 1)
    blocked = {
        row["other_id"] for row in await db.fetchall(
            "SELECT blocked_id AS other_id FROM mini_friend_blocks WHERE blocker_id=? "
            "UNION SELECT blocker_id FROM mini_friend_blocks WHERE blocked_id=?", (uid, uid)
        )
    }
    people = []
    for row in rows[:limit]:
        if row["user_id"] not in blocked and await can_view_profile(db, settings, uid, row):
            people.append({"id": row["user_id"], "name": row["profile_name"] or row["telegram_name"] or "Участник"})
        else:
            people.append({"name": "Участник со скрытым профилем"})
    return web.json_response({
        "items": people,
        "next_offset": offset + limit if len(rows) > limit else None,
    }, headers={"Cache-Control": "no-store"})


async def editor(request):
    await authorize(request)
    db = request.app["db"]
    rows = await db.fetchall(
        "SELECT * FROM studio_events WHERE status IN ('active','disabled') ORDER BY created_at DESC"
    )
    items = []
    for e in rows:
        c, offer = await config(db, e["event_id"]), await db.get_event_offer(e["event_id"])
        items.append(
            {
                **{k: e[k] for k in ("title", "description", "starts_at", "status", "revision")},
                "description_blocks": description_blocks(e["description"]),
                "registration_only": bool(c.get("registration_only")),
                "id": e["event_id"],
                "price": int(offer["price"]) if offer else 0,
                **{
                    k: c.get(k, default)
                    for k, default in [
                        ("location", ""),
                        ("capacity", 0),
                        (
                            "links",
                            [
                                {"label": b["text"], "url": b["url"]}
                                for b in json.loads(e["buttons_json"])
                                if b.get("url")
                            ],
                        ),
                        ("poll", None),
                    ]
                },
                "has_media": bool(c.get("media_id") or e["media_type"]),
                "published": e["message_id"] > 0,
                "count": await db.event_participant_count(e["event_id"]),
            }
        )
    return web.json_response(
        {
            "items": items,
            "can_mention": await has_permission(db, request.app["settings"], request["actor"]["id"], PERM_MENTION),
            "can_delete": await allowed(db, request.app["settings"], request["actor"]["id"], require_admin=True),
        }
    )


async def save(request, *, organizer_id=None, registration_only=False):
    await authorize(request)
    body = await request.json()
    values = validate(body)
    eid = body.get("id")
    if not isinstance(eid, str) or not re.fullmatch(r"e[a-f0-9]{20}", eid):
        # Existing studio IDs can also be UUID strings; never interpolate them into SQL.
        if not isinstance(eid, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", eid):
            raise ValueError("Некорректный ID мероприятия")
    db, settings, uid = request.app["db"], request.app["settings"], request["actor"]["id"]
    async with event_lock(db, eid):
        old, cfg = await db.get_studio_event(eid), await config(db, eid)
        if organizer_id is not None:
            cfg["organizer_id"] = organizer_id
        if registration_only:
            cfg["registration_only"] = True
        if cfg.get("registration_only") and values["price"]:
            raise ValueError("Для записи без оплаты цена должна быть нулевой")
        if old and (old["revision"] != body.get("revision") or old["status"] not in {"active", "disabled"}):
            return web.json_response({"error": "Мероприятие изменилось. Открой редактор заново"}, status=409)
        count = await db.event_participant_count(eid) if old else 0
        offer = await db.get_event_offer(eid)
        if count and values["price"] != (int(offer["price"]) if offer else 0):
            raise ValueError("Цена уже зафиксирована для участников. Для другой цены создай новое мероприятие")
        if values["capacity"] and values["capacity"] < count:
            raise ValueError("Лимит не может быть меньше числа уже записавшихся участников")
        if cfg.get("poll_sent") and values["poll"] != cfg.get("poll"):
            raise ValueError("Отправленный опрос нельзя изменить. Остальные поля можно редактировать")
        if old:
            cfg.setdefault("media_type", old["media_type"])
        token = body.get("media_token")
        if token:
            raw = await db.get_bot_state("event_upload:" + str(token))
            upload = json.loads(raw) if raw else {}
            if upload.get("owner") != uid:
                raise ValueError("Загрузи медиа заново")
            cfg.update({k: upload[k] for k in ("media_id", "media_type", "cover_id")})
        if body.get("remove_media"):
            if old and old["message_id"] > 0:
                raise ValueError("У опубликованного поста можно заменить медиа, но нельзя убрать его тип")
            cfg.update(media_id="", media_type="", cover_id="")
        if old and old["message_id"] > 0 and cfg.get("media_type", "") != old["media_type"]:
            raise ValueError("Для опубликованного поста сохраняется тип медиа. Создай новый пост для другого типа")
        cfg.update({k: values[k] for k in ("location", "capacity", "links", "poll")})
        text = render_post(values, cfg, values["price"])
        check_post_length(text, bool(old and old["message_id"] > 0 and not cfg.get("rich_post")
                                     and cfg.get("media_type")))
        async with db.connect() as conn:
            await conn.execute("BEGIN IMMEDIATE")
            # Capacity/price rechecked under SQLite lock against native bot registrations too.
            n = await (await conn.execute("SELECT COUNT(*) n FROM event_rsvps WHERE event_id=?", (eid,))).fetchone()
            if n["n"] != count:
                raise ValueError("Список участников изменился. Сохрани настройки ещё раз")
            if not old:
                await conn.execute(
                    "INSERT INTO studio_events(event_id,chat_id,message_id,title,created_by,created_at,status) "
                    "VALUES(?,?,?,?,?,?,'disabled')",
                    (
                        eid,
                        settings.community_chat_id,
                        -int(secrets.token_hex(7), 16),
                        values["title"],
                        uid,
                        datetime.now(UTC).isoformat(),
                    ),
                )
            await conn.execute(
                "UPDATE studio_events SET title=?,description=?,starts_at=?,"
                "rsvp_enabled=?,media_type=?,revision=revision+1,"
                "content_dirty=1,markup_dirty=1,buttons_json=? WHERE event_id=?",
                (
                    values["title"],
                    values["description"],
                    values["starts_at"],
                    int(values["price"] == 0),
                    cfg.get("media_type", ""),
                    json.dumps(cfg.get("post_buttons", [])),
                    eid,
                ),
            )
            await conn.execute(
                "INSERT INTO bot_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (config_key(eid), json.dumps(cfg, ensure_ascii=False)),
            )
            if values["price"]:
                await conn.execute(
                    "INSERT INTO event_offers(event_id,chat_id,message_id,title,body,price,"
                    "button_text,created_by,created_at) "
                    "VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(event_id) DO UPDATE SET "
                    "title=excluded.title,body=excluded.body,"
                    "price=excluded.price,button_text=excluded.button_text",
                    (
                        eid,
                        settings.community_chat_id,
                        old["message_id"] if old else 0,
                        values["title"],
                        values["description"],
                        values["price"],
                        f"Билет · {values['price']} 🍪",
                        uid,
                        datetime.now(UTC).isoformat(),
                    ),
                )
            else:
                await conn.execute("DELETE FROM event_offers WHERE event_id=?", (eid,))
            await conn.commit()
        if old and old["message_id"] > 0:
            await refresh_event_markup(request.app["bot"], db, eid)
    await db.log_admin_action(uid, "event_edit" if old else "event_create", eid,
                              f"price={values['price']}; capacity={values['capacity']}")
    return web.json_response({"ok": True, "id": eid, "message": "Настройки сохранены"})


def check_post_length(text, has_media):
    plain = html.unescape(re.sub("<[^>]+>", "", text))
    if len(plain.encode("utf-16-le")) // 2 > (1024 if has_media else 4096):
        raise ValueError("Пост слишком длинный: с медиа доступно 1024 символа, без медиа — 4096")


async def cover(request):
    db, eid = request.app["db"], request.match_info["event_id"]
    event = await db.get_studio_event(eid)
    if not event or (
        event["status"] != "active" and not await allowed(db, request.app["settings"], request["actor"]["id"])
    ):
        raise web.HTTPNotFound()
    cfg = await config(db, eid)
    if not cfg.get("cover_id"):
        raise web.HTTPNotFound()
    from community_bot.media_cache import images

    photo = await images(request).photo(cfg["cover_id"])
    return web.Response(body=photo, content_type="image/jpeg")


async def upload(request):
    await authorize(request)
    bot, uid = request.app["bot"], request["actor"]["id"]
    raw = await request.read()
    if request.content_type in {"image/jpeg", "image/png", "image/webp"}:
        if len(raw) > 5 * 1024 * 1024:
            raise ValueError("Фото должно быть не больше 5 МБ")
        from community_bot.media_cache import images

        photo = await images(request).normalize(raw)
        sent = await bot.send_photo(
            uid,
            BufferedInputFile(photo, filename="event.jpg"),
            caption="Медиа для мероприятия · ещё не опубликовано",
            disable_notification=True,
        )
        media = {"media_type": "photo", "media_id": sent.photo[-1].file_id, "cover_id": sent.photo[-1].file_id}
    elif request.content_type == "video/mp4" and len(raw) <= 20 * 1024 * 1024 and raw[4:8] == b"ftyp":
        sent = await bot.send_video(
            uid,
            BufferedInputFile(raw, filename="event.mp4"),
            caption="Медиа для мероприятия · ещё не опубликовано",
            disable_notification=True,
        )
        media = {
            "media_type": "video",
            "media_id": sent.video.file_id,
            "cover_id": sent.video.thumbnail.file_id if sent.video.thumbnail else "",
        }
    else:
        raise ValueError("Загрузи фото JPG/PNG/WebP до 5 МБ или видео MP4 до 20 МБ")
    token = secrets.token_urlsafe(24)
    await request.app["db"].set_bot_state("event_upload:" + token, json.dumps({"owner": uid, **media}))
    return web.json_response({"token": token, "type": media["media_type"]})


async def publish(request, *, photo=None, replace_legacy=False):
    await authorize(request)
    body = await request.json()
    db, bot, settings, uid = request.app["db"], request.app["bot"], request.app["settings"], request["actor"]["id"]
    eid = str(body.get("id", ""))
    async with event_lock(db, eid):
        event, cfg = await db.get_studio_event(eid), await config(db, eid)
        if not event or event["status"] == "cancelled" or event["revision"] != body.get("revision"):
            raise ValueError("Открой актуальные настройки мероприятия")
        if not settings.community_chat_id:
            raise ValueError("Чат сообщества не настроен")
        if body.get("notify") and not await has_permission(db, settings, uid, PERM_MENTION):
            raise web.HTTPForbidden(reason="Для уведомлений нужно право упоминать участников")
        from community_bot.posting import send_studio_poll

        replacing = replace_legacy and event["message_id"] > 0
        if replacing and cfg.get("rich_post") and not cfg.get("legacy_message_id"):
            raise ValueError("Для замены нужен исходный пост мероприятия")
        post_key = "replacement_post_sent" if replacing else "post_sent"
        poll_key = "replacement_poll_sent" if replacing else "poll_sent"
        pin_key = "replacement_pinned" if replacing else "pinned"

        async def persist():
            await db.set_bot_state(config_key(eid), json.dumps(cfg, ensure_ascii=False))

        async def once(key, action):
            stage = {post_key: "пост", pin_key: "закрепление", poll_key: "опрос"}.get(key, "уведомления")
            state = cfg.get(key)
            if state == "sending" and key != pin_key:
                raise ValueError(f"Доставка не подтверждена ({stage}). Проверь чат перед повторной публикацией")
            if state and state != "sending":
                return None
            # Re-pinning the same message is safe even if the previous response was lost.
            cfg[key] = "sending"
            await persist()
            try:
                result = await action()
            except (TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter) as error:
                already_pinned = key == pin_key and isinstance(error, TelegramBadRequest) and any(
                    reason in error.message.casefold() for reason in ("already pinned", "not modified")
                )
                if not already_pinned:
                    cfg[key] = False
                    await persist()
                    logging.getLogger(__name__).warning("Event %s: %s rejected (%s)", eid, key, error.message)
                    raise ValueError(
                        f"Telegram отклонил действие ({stage}). Проверь права бота и настройки поста"
                    ) from None
                result = None
            cfg[key] = True
            await persist()
            return result

        if event["message_id"] < 0 or (replacing and not cfg.get("legacy_message_id")):
            username = (await bot.me()).username
            if not username:
                raise ValueError("Для кнопки Норы нужно имя бота в Telegram")
            cfg["post_buttons"] = [{"text": "НОРА", "url": event_url(username, eid)}]
            media_type = "photo" if photo else cfg.get("media_type", "")
            payload = await rich_event_payload(db, {**event, "status": "active"}, cfg, photo=photo)

            async def send():
                sent = await bot.send_rich_message(settings.community_chat_id, **payload)
                if photo:
                    file_id = sent.rich_message.blocks[0].photo[-1].file_id
                    cfg.update(media_id=file_id, media_type="photo", cover_id=file_id)
                if replacing:
                    cfg["legacy_message_id"] = event["message_id"]
                cfg.update(rich_post=True, applied_media_id=cfg.get("media_id", ""))
                cfg[post_key] = True
                async with db.connect() as conn:
                    await conn.execute(
                        "UPDATE studio_events SET message_id=?,status='active',content_dirty=0,markup_dirty=0,"
                        "media_type=?,buttons_json=? WHERE event_id=?",
                        (sent.message_id, media_type, json.dumps(cfg["post_buttons"]), eid),
                    )
                    await conn.execute(
                        "UPDATE event_offers SET message_id=? WHERE event_id=?", (sent.message_id, eid)
                    )
                    await conn.execute(
                        "UPDATE bot_state SET value=? WHERE key=?",
                        (json.dumps(cfg, ensure_ascii=False), config_key(eid)),
                    )
                    await conn.commit()
                event.update(message_id=sent.message_id, status="active")

            with keep_in_chat(), without_group_close():
                await once(post_key, send)
        elif event["status"] != "active":
            await db.execute(
                "UPDATE studio_events SET status='active',content_dirty=1,markup_dirty=1 WHERE event_id=?", (eid,)
            )
            await refresh_event_markup(bot, db, eid)

        with keep_in_chat(), without_group_close():
            if cfg.get("poll"):
                await once(poll_key, lambda: send_studio_poll(bot, settings.community_chat_id, cfg["poll"]))
            await once(
                pin_key,
                lambda: bot.pin_chat_message(
                    settings.community_chat_id, event["message_id"], disable_notification=True,
                ),
            )
            if replacing and not cfg.get("legacy_unpinned"):
                try:
                    await bot.unpin_chat_message(settings.community_chat_id, message_id=cfg["legacy_message_id"])
                except TelegramBadRequest as error:
                    if not any(reason in error.message.casefold() for reason in ("not pinned", "not found")):
                        raise
                cfg["legacy_unpinned"] = True
                cfg["pinned"] = True
                cfg["poll_sent"] = bool(cfg.get("poll"))
                await persist()

        if not replacing:
            await db.set_bot_state("current_studio_event", eid)
        if body.get("notify"):
            if "notify_ids" not in cfg:
                from community_bot.community_api import people

                cfg["notify_ids"] = [p["user_id"] for p in await people(db, settings, uid)]
                await persist()
            ids = cfg["notify_ids"]
            for offset in range(0, len(ids), 25):
                text = "🎉 <b>Встречаемся в Норе!</b>\n" + " ".join(
                    f'<a href="tg://user?id={i}">🎟</a>' for i in ids[offset : offset + 25]
                )
                with keep_in_chat(), without_group_close():
                    await once(
                        f"notify_{offset}",
                        lambda t=text: bot.send_message(
                            settings.community_chat_id, t, parse_mode="HTML", disable_notification=False
                        ),
                    )
                await asyncio.sleep(0.05)
    await db.log_admin_action(uid, "event_publish", eid, f"post={event['message_id']}")
    return web.json_response({"ok": True, "message": "Пост опубликован и закреплён", "message_id": event["message_id"]})


async def is_rich_event_post(db, chat_id, message_id):
    row = await db.fetchone(
        "SELECT event_id FROM studio_events WHERE chat_id=? AND message_id=?",
        (chat_id, message_id),
    )
    return bool(row and (await config(db, row["event_id"])).get("rich_post"))


async def delete(request):
    await authorize(request, require_admin=True)
    body = await request.json()
    db, eid = request.app["db"], str(body.get("id", ""))
    from community_bot.event_manager import cancel_event

    async with event_lock(db, eid):
        ok, refund = await cancel_event(db, eid, body.get("revision"))
        if not ok:
            raise ValueError("Мероприятие уже изменилось. Обнови список")
        event = await db.get_studio_event(eid)
        if event["message_id"] > 0:
            await refresh_event_markup(request.app["bot"], db, eid)
            try:
                with without_group_close():
                    await request.app["bot"].unpin_chat_message(event["chat_id"], event["message_id"])
            except TelegramAPIError:
                pass
    await db.log_admin_action(request["actor"]["id"], "event_cancel", eid, f"Возвращено {refund} 🍪")
    return web.json_response({"ok": True, "message": f"Мероприятие удалено из актуальных. Возвращено {refund} 🍪"})
