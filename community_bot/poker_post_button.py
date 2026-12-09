"""One-time markup-only edit for the owner-authored Nora channel post."""
import asyncio
import logging

from aiogram.exceptions import TelegramBadRequest
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup

from community_bot.group_message_close import without_group_close
from community_bot.reply_rich import bot_publication
from community_bot.updates_feed import is_production

logger = logging.getLogger(__name__)
CHANNEL = "@noranoranoranoranora"
POST_ID = 37
STATE = "owner_post_37:nora_button"
APP = "https://t.me/nora_community_bot?startapp"
LOCK = asyncio.Lock()


async def run(db, settings, bot):
    if not is_production() or not settings.community_chat_id:
        return
    async with LOCK:
        try:
            if await db.get_bot_state(STATE) == "red":
                return
            channel = await bot.get_chat(CHANNEL)
            if channel.type != "channel" or channel.linked_chat_id != settings.community_chat_id:
                logger.warning("Nora post 37 button not applied: channel linkage did not match")
                return
            button = InlineKeyboardButton(text="НОРА", url=APP, style="danger")
            keyboard = InlineKeyboardMarkup(inline_keyboard=[[button]])
            try:
                with without_group_close(), bot_publication():
                    await bot.edit_message_reply_markup(chat_id=channel.id, message_id=POST_ID, reply_markup=keyboard)
            except TelegramBadRequest as exc:
                if "not modified" not in exc.message.lower():
                    raise
            await db.set_bot_state(STATE, "red")
            logger.info("Nora red inline button confirmed on post %s", POST_ID)
        except Exception:
            logger.exception("Nora post 37 button was not confirmed")
