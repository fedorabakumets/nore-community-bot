"""One reward for a manually verified public Telegram story."""
from __future__ import annotations

import json
import re
import time

from aiogram import F, Router
from aiogram.filters import Command
from aiogram.filters.command import CommandObject
from aiogram.types import LinkPreviewOptions, Message
from aiohttp import web

from community_bot.database import Database, utcnow
from community_bot.helpers import has_permission
from community_bot.permissions import PERM_USERS_COOKIES
from community_bot.private_rich import standalone_rich_message
from community_bot.reply_rich import bot_publication

PREFIX = "story_reward:1000:"
REWARD = 1000
WAIT_SECONDS = 23 * 3600
STORY_LINK = re.compile(r"https://t\.me/([a-zA-Z0-9_]{1,32})/s/([1-9][0-9]{0,9})")
REVIEW_COMMAND = "story1000"
router = Router(name="story_reward")
router.message.filter(F.chat.type == "private")


def _key(user_id: int) -> str:
    return f"{PREFIX}{user_id}"


def _story_url(link: object, username: str | None) -> str:
    match = STORY_LINK.fullmatch(link.strip()) if isinstance(link, str) else None
    if not match or not username or match[1].casefold() != username.casefold():
        raise ValueError("Вставь ссылку на свою историю в Telegram. Для ссылки нужен @username в профиле.")
    return f"https://t.me/{username.casefold()}/s/{match[2]}"


def _response(claim: dict) -> web.Response:
    return web.json_response({"status": claim.get("status", "none"), "url": claim.get("url")})


async def status(request: web.Request) -> web.Response:
    value = await request.app["db"].get_bot_state(_key(request["actor"]["id"]))
    return _response(json.loads(value) if value else {})


async def submit(request: web.Request) -> web.Response:
    actor = request["actor"]
    payload = await request.json()
    if not isinstance(payload, dict):
        raise ValueError("Вставь ссылку на свою историю в Telegram.")
    url = _story_url(payload.get("url"), actor.get("username"))
    db = request.app["db"]
    key = _key(actor["id"])
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        row = await (await conn.execute("SELECT value FROM bot_state WHERE key=?", (key,))).fetchone()
        previous = json.loads(row["value"]) if row else {}
        if previous.get("status") in {"pending", "paid"} or previous.get("url") == url:
            return _response(previous)
        claim = {"status": "pending", "url": url, "review_after": int(time.time()) + WAIT_SECONDS}
        await conn.execute(
            "INSERT INTO bot_state(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (key, json.dumps(claim)),
        )
        await conn.commit()
    return _response(claim)


async def _review(db: Database, user_id: int, owner_id: int, url: str, decision: str) -> str:
    key = _key(user_id)
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        row = await (await conn.execute("SELECT value FROM bot_state WHERE key=?", (key,))).fetchone()
        claim = json.loads(row["value"]) if row else {}
        if claim.get("status") != "pending" or claim["url"] != url:
            return "Эта заявка уже закрыта или ссылка изменилась."
        if decision == "ok":
            if time.time() < claim["review_after"]:
                return "Пока рано подтверждать. Проверь историю через 23 часа после заявки."
            user = await (await conn.execute("SELECT user_id FROM users WHERE user_id=?", (user_id,))).fetchone()
            if not user:
                return "Профиль Норы не найден."
            await db._add_cookies(conn, user_id, REWARD, "story_reward", f"by:{owner_id} {url}", utcnow())
        claim["status"] = "paid" if decision == "ok" else "rejected"
        await conn.execute("UPDATE bot_state SET value=? WHERE key=?", (json.dumps(claim), key))
        await conn.commit()
    return "Начислено 1000 🍪." if decision == "ok" else "Заявка отклонена."


async def _answer_review(message: Message, text: str) -> None:
    with standalone_rich_message(), bot_publication():
        await message.answer(text, parse_mode=None, link_preview_options=LinkPreviewOptions(is_disabled=True))


@router.message(Command(REVIEW_COMMAND))
async def review(message: Message, command: CommandObject, db: Database, settings) -> None:
    if message.from_user is None:
        return
    if not await has_permission(db, settings, message.from_user.id, PERM_USERS_COOKIES):
        await _answer_review(message, "Очередь сторис доступна сотрудникам с правом начислять печеньки.")
        return
    args = (command.args or "").split()
    if not args:
        rows = await db.fetchall(
            """SELECT key,value FROM bot_state WHERE key GLOB ? AND json_extract(value,'$.status')='pending'
            ORDER BY json_extract(value,'$.review_after') LIMIT 12""",
            (PREFIX + "*",),
        )
        lines = []
        for row in rows:
            claim = json.loads(row["value"])
            user_id = row["key"].removeprefix(PREFIX)
            hours = max(0, (claim["review_after"] - int(time.time()) + 3599) // 3600)
            label = f"через ~{hours} ч" if hours else "к проверке"
            lines.append(f"{user_id} · {label}\n{claim['url']}")
        instructions = (
            "Проверь видимость «Все», картинку с «О» и @nora_community_bot в описании.\n"
            "/story1000 ok ID ссылка — начислить\n"
            "/story1000 no ID ссылка — отклонить"
        )
        await _answer_review(message, "\n\n".join([instructions, *(lines or ["Новых заявок нет."])]))
        return
    if (len(args) != 3 or args[0] not in {"ok", "no"}
            or not re.fullmatch(r"[1-9][0-9]{0,15}", args[1]) or not STORY_LINK.fullmatch(args[2])):
        await _answer_review(message, "Используй /story1000 ok ID ссылка или /story1000 no ID ссылка.")
        return
    result = await _review(db, int(args[1]), message.from_user.id, args[2], args[0])
    await _answer_review(message, result)
