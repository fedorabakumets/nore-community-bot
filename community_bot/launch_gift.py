"""One free profile gift per Telegram account, claimed from the release channel."""
from __future__ import annotations

import html
import logging
from datetime import UTC, datetime

from aiohttp import web
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup

from community_bot.group_message_close import without_group_close
from community_bot.reply_rich import bot_publication

POST_ID = "gifts-launch-20261130"
CALLBACK = "gift:claim:launch_20261130"
LINK = "https://t.me/nora_community_bot?startapp=nora_gift_launch_20261130"
PREFIX = "nora-gifts-launch-20261130:"
NOTICE = "🎁 Нора подарила тебе «Доширак»! Подарок уже в твоём профиле."
logger = logging.getLogger(__name__)


async def grant(db, uid: int) -> bool:
    """Persist the claim, collectible and inbox entry in one transaction."""
    now = datetime.now(UTC).isoformat()
    key = PREFIX + str(uid)
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        row = await (await conn.execute("SELECT 1 FROM bot_state WHERE key=?", (key,))).fetchone()
        if row:
            return False
        # The existing price column requires a positive amount. Record the
        # catalog face value, not a payment; no wallet transaction occurs.
        await conn.execute(
            "INSERT INTO profile_gifts(sender_id,recipient_id,sku,price,request_id,created_at) "
            "VALUES(NULL,?,'noodles',100,?,?)",
            (uid, key, now),
        )
        await conn.execute("INSERT INTO bot_state(key,value) VALUES(?, '1')", (key,))
        await conn.execute(
            "INSERT INTO notify_inbox(user_id,channel,text,created_at,read,delivered) "
            "VALUES(?,'gifts',?,?,0,1)",
            (uid, NOTICE, now),
        )
        await conn.commit()
        return True


async def status(request):
    db, uid = request.app["db"], request["actor"]["id"]
    claimed = bool(await db.get_bot_state(PREFIX + str(uid)))
    return web.json_response({"claimed": claimed})


async def claim(request):
    db, uid = request.app["db"], request["actor"]["id"]
    user = await db.get_user(uid)
    if not user:
        return web.json_response({"error": "Сначала зарегистрируйся в Норе"}, status=403)
    awarded = await grant(db, uid)
    if awarded:
        await announce(request.app.get("bot"), request.app["settings"], user)
    return web.json_response({"claimed": True, "awarded": awarded})


async def announce(bot, settings, user):
    if not bot or not settings.community_chat_id:
        return
    name = " ".join(str(user.get("profile_name") or user.get("telegram_name") or "Участник").split())[:80]
    try:
        with bot_publication(), without_group_close():
            await bot.send_message(
                chat_id=settings.community_chat_id,
                text=f'🎁 <b>{html.escape(name)}</b> получил(а) от Норы подарок «Доширак»! 🍜',
                parse_mode="HTML", request_timeout=5,
            )
    except Exception:
        logger.exception("Launch gift chat announcement failed")


async def handle_claim(callback, db, settings, bot):
    """Old cached/forwarded callback buttons never grant a gift directly."""
    from community_bot.updates_feed import is_production, is_updates_chat

    message = callback.message
    if callback.data != CALLBACK or not is_production() or message is None or callback.from_user.is_bot:
        await callback.answer("Подарок недоступен.", show_alert=True)
        return
    channel = message.chat
    source_id = message.message_id
    if channel.id == settings.community_chat_id:
        origin = getattr(message, "forward_origin", None)
        if not getattr(message, "is_automatic_forward", False) or origin is None or getattr(origin, "type", None) != "channel":
            await callback.answer("Подарок недоступен.", show_alert=True)
            return
        channel, source_id = origin.chat, origin.message_id
    if channel.type != "channel" or not is_updates_chat(channel):
        await callback.answer("Подарок недоступен.", show_alert=True)
        return
    post_id = await db.get_bot_state(f"updates_feed:{channel.id}:{POST_ID}")
    if str(source_id) != post_id:
        await callback.answer("Подарок недоступен.", show_alert=True)
        return

    # Telegram may reject URL answers for non-game callbacks. In the linked
    # discussion provide a real URL button even if the old forwarded copy
    # has not yet been refreshed by Telegram.
    try:
        await callback.answer(url=LINK)
        return
    except Exception:
        logger.info("Legacy gift callback URL unavailable")
    if message.chat.id == settings.community_chat_id:
        with bot_publication(), without_group_close():
            await bot.send_message(
                chat_id=message.chat.id, text="🍜 Открой подарок в Норе и нажми «Получить».",
                reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
                    InlineKeyboardButton(text="🎁 Открыть подарок", url=LINK, style="success")
                ]]), request_timeout=5,
            )
    else:
        await callback.answer("Открой Нору по обновлённой кнопке в посте.", show_alert=True)
