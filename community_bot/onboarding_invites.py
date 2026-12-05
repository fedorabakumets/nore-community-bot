"""Telegram links that leave the final admission decision to a chat admin."""
from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime, timedelta

from aiogram.exceptions import TelegramAPIError
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup

logger = logging.getLogger(__name__)
_invite_lock = asyncio.Lock()


def entry_button() -> InlineKeyboardButton:
    return InlineKeyboardButton(text="🚪 Подать заявку в чат Норы", callback_data="community:request-join")


async def request_link(bot, settings) -> str:
    chat_id = getattr(settings, "community_chat_id", 0)
    if not chat_id or bot is None:
        return ""
    async with _invite_lock:
        cached_chat, url, refresh_after = getattr(bot, "_nora_request_link", (0, "", datetime.min.replace(tzinfo=UTC)))
        now = datetime.now(UTC)
        if cached_chat == chat_id and now < refresh_after:
            return url
        try:
            invite = await asyncio.wait_for(
                bot.create_chat_invite_link(
                    chat_id, name="NORA · заявки", creates_join_request=True,
                    expire_date=now + timedelta(days=1),
                ),
                timeout=5,
            )
        except (TelegramAPIError, TimeoutError) as error:
            logger.warning("Community request link unavailable (%s)", type(error).__name__)
            bot._nora_request_link = (chat_id, "", now + timedelta(minutes=1))
            return ""
        bot._nora_request_link = (chat_id, invite.invite_link, now + timedelta(hours=23))
        return invite.invite_link


async def send_join_link(bot, settings, user_id: int) -> None:
    url = await request_link(bot, settings)
    if not url:
        await bot.send_message(user_id, "Ссылка на чат сейчас недоступна. Попробуй позже.")
        return
    await bot.send_message(
        user_id,
        "Отправь заявку на вступление. Её рассмотрит админ чата в Telegram.",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=[
            [InlineKeyboardButton(text="🚪 Отправить заявку", url=url)],
        ]),
    )


async def send_entry(bot, settings, user_id: int) -> None:
    from community_bot.helpers import safe_send

    url = await request_link(bot, settings)
    me = await bot.me()
    rows = [[InlineKeyboardButton(text="🚪 Отправить заявку", url=url) if url else entry_button()]]
    if me.username:
        rows.append([InlineKeyboardButton(text="🎮 Открыть приложение NORA", url=f"https://t.me/{me.username}?startapp")])
    await safe_send(
        bot, user_id,
        "✅ Анкета одобрена.\n\n"
        "Отправь заявку на вступление. Последнее решение принимает админ чата в Telegram.",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=rows),
    )
