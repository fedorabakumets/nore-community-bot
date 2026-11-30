"""Recipient-only error responses in Telegram groups, never public fallbacks."""
from aiogram.exceptions import TelegramAPIError
from aiogram.types import EphemeralMessageParameters

from community_bot.ephemeral import reply_ttl
from community_bot.group_message_close import without_group_close
from community_bot.reply_rich import bot_publication


async def send_error(bot, chat_id, user_id, text, **kwargs):
    if chat_id >= 0:
        return await bot.send_message(chat_id, text, **kwargs)
    with without_group_close(), bot_publication(), reply_ttl(None):
        try:
            return await bot.send_message(
                chat_id, text, ephemeral_message_parameters=EphemeralMessageParameters(
                    receiver_user_id=user_id,
                ), **kwargs,
            )
        except TelegramAPIError:
            # Offline / unsupported clients must never trigger a public copy.
            return None


async def message_error(message, text, **kwargs):
    if message.chat.type not in {"group", "supergroup"}:
        return await message.answer(text, **kwargs)
    if not message.from_user or message.from_user.is_bot:
        return None
    if getattr(message, "is_topic_message", False):
        kwargs.setdefault("message_thread_id", message.message_thread_id)
    return await send_error(message.bot, message.chat.id, message.from_user.id, text, **kwargs)
