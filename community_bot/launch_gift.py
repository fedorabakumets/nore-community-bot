"""One free profile gift per Telegram account, claimed from the release channel."""
from __future__ import annotations

import html
import logging
from datetime import UTC, datetime

from community_bot.group_message_close import without_group_close
from community_bot.reply_rich import bot_publication

POST_ID = "gifts-launch-20261130"
CALLBACK = "gift:claim:launch_20261130"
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


async def handle_claim(callback, db, settings, bot):
    from community_bot.updates_feed import is_production, is_updates_chat

    message = callback.message
    if (callback.data != CALLBACK or not is_production() or message is None
            or message.chat.type != "channel" or not is_updates_chat(message.chat)
            or message.chat.id == settings.community_chat_id or callback.from_user.is_bot):
        await callback.answer("Подарок недоступен.", show_alert=True)
        return
    post_id = await db.get_bot_state(f"updates_feed:{message.chat.id}:{POST_ID}")
    if str(message.message_id) != post_id:
        await callback.answer("Подарок недоступен.", show_alert=True)
        return

    actor = callback.from_user
    try:
        # A first-time visitor can claim now; normal onboarding is still
        # required to open the Mini App and view the collection.
        user = await db.get_user(actor.id)
        if user is None:
            user = await db.ensure_user(actor.id, actor.username, actor.full_name)
        awarded = await grant(db, actor.id)
    except Exception:
        logger.exception("Launch gift claim failed")
        await callback.answer("Не удалось получить подарок. Попробуй ещё раз.", show_alert=True)
        return
    if not awarded:
        await callback.answer("Ты уже забрал этот подарок 🎁", show_alert=True)
        return

    try:
        await callback.answer("🍜 Доширак от Норы уже в твоём профиле!", show_alert=True)
    except Exception:
        logger.warning("Launch gift callback acknowledgement failed")
    if settings.community_chat_id:
        name = " ".join(str(user.get("profile_name") or actor.full_name or "Участник").split())[:80]
        try:
            with bot_publication(), without_group_close():
                await bot.send_message(
                    chat_id=settings.community_chat_id,
                    text=f'🎁 <b>{html.escape(name)}</b> получил(а) от Норы подарок «Доширак»! 🍜',
                    parse_mode="HTML", request_timeout=5,
                )
        except Exception:
            logger.exception("Launch gift chat announcement failed")
