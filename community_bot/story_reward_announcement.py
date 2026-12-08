"""Publish the 1000-cookie campaign once and open private submission from its Rich post."""
from __future__ import annotations

import asyncio
import logging
import os
from pathlib import Path

from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter
from aiogram.types import (
    CallbackQuery,
    FSInputFile,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InputMediaPhoto,
    InputRichBlockButtons,
    InputRichBlockExpandableBlockQuotation,
    InputRichBlockParagraph,
    InputRichBlockPhoto,
    InputRichBlockSectionHeading,
    InputRichMessage,
    Message,
    RichMessageButton,
)

from community_bot.ephemeral import keep_in_chat
from community_bot.group_message_close import without_group_close
from community_bot.recipient_panel import callback_reply
from community_bot.reply_rich import bot_publication

router = Router(name="story_reward_announcement")
logger = logging.getLogger(__name__)
POST_KEY = "story_reward_announcement_20261209"
SUBMIT = "story1000:submit"
APP = "https://t.me/nora_community_bot?startapp"
COVER = Path(__file__).resolve().parents[1] / "assets" / "stories" / "cookie-reward-announcement.jpg"


def post_content() -> InputRichMessage:
    return InputRichMessage(blocks=[
        InputRichBlockPhoto(photo=InputMediaPhoto(media=FSInputFile(COVER))),
        InputRichBlockSectionHeading(text="1000 🍪 за сторис", size=1),
        InputRichBlockParagraph(text="Кидай Нору к себе в сторис — дадим косарь печенек 🍪"),
        InputRichBlockExpandableBlockQuotation(blocks=[
            InputRichBlockParagraph(text="Как забрать печеньки"),
            InputRichBlockParagraph(text=(
                "1. Жми «Выложить сторис». Картинка с «О» и подпись уже в редакторе. "
                "Обязательно оставь @nora_community_bot в описании."
            )),
            InputRichBlockParagraph(text=(
                "2. Выбери «Все» и срок 24 часа. В опубликованной истории нажми ⋯ → «Копировать ссылку»."
            )),
            InputRichBlockParagraph(text=(
                "3. Сразу жми «Отправить ссылку» и вставь её в форму. Для ссылки нужен @username в Telegram."
            )),
            InputRichBlockParagraph(text=(
                "Через 23 часа после заявки сможем проверить историю. "
                "Если удалить или скрыть её до проверки, печеньки сгорят. Одна награда на аккаунт."
            )),
        ]),
        InputRichBlockButtons(buttons=[
            RichMessageButton(text="Выложить сторис", url=f"{APP}=nora_story1000_share", style="primary"),
            RichMessageButton(text="Отправить ссылку", callback_data=SUBMIT, style="success"),
        ]),
    ], skip_entity_detection=True)


@router.callback_query(F.data == SUBMIT)
async def request_link(callback: CallbackQuery, db, settings) -> None:
    message = callback.message
    if (not isinstance(message, Message) or message.chat.id != settings.community_chat_id
            or str(message.message_id) != await db.get_bot_state(POST_KEY)):
        await callback.answer("Открой оригинальный пост в группе Норы.", show_alert=True)
        return
    markup = InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="Вставить ссылку", url=f"{APP}=nora_story1000_submit"),
    ]])
    try:
        with without_group_close(), bot_publication():
            sent = await callback_reply(
                callback,
                "Скопируй ссылку на свою публичную сторис в Telegram и вставь её в форму. "
                "Оставь сторис открытой до проверки 🍪",
                short=True, reply_markup=markup,
            )
    except TelegramAPIError:
        sent = None
    if sent is None:
        await callback.answer("Открой «1000🍪» в ленте Норы и вставь ссылку там.", show_alert=True)
    else:
        await callback.answer()


async def _claim_send(db) -> bool:
    async with db.connect() as conn:
        changed = await conn.execute(
            "INSERT INTO bot_state(key,value) VALUES (?, 'sending') ON CONFLICT(key) DO NOTHING",
            (POST_KEY,),
        )
        await conn.commit()
        return changed.rowcount == 1


async def run(db, settings, bot) -> None:
    if (os.getenv("RAILWAY_SERVICE_ID") != "dae67cd6-25ee-4710-b11a-7c8f6801e35b"
            or os.getenv("RAILWAY_ENVIRONMENT_ID") != "136c278e-4a0f-4b54-986c-8b64f9d69ad6"
            or not settings.community_chat_id):
        return
    try:
        if await db.get_bot_state(POST_KEY):
            return
        chat = await bot.get_chat(settings.community_chat_id)
        if chat.type not in {"group", "supergroup"}:
            logger.error("Story reward announcement requires a group")
            return
        rich = post_content()
        markup = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="НОРА", url=APP)]])
        for attempt in range(2):
            if not await _claim_send(db):
                return
            try:
                with keep_in_chat(), without_group_close(), bot_publication():
                    message = await bot.send_rich_message(chat.id, rich_message=rich, reply_markup=markup)
            except (TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter) as error:
                # A definite rejection did not create a post. Uncertain sends keep the marker.
                await db.execute("DELETE FROM bot_state WHERE key=? AND value='sending'", (POST_KEY,))
                if attempt == 0 and isinstance(error, TelegramRetryAfter) and error.retry_after <= 30:
                    await asyncio.sleep(error.retry_after)
                    continue
                raise
            await db.set_bot_state(POST_KEY, str(message.message_id))
            logger.info("Story reward Rich post sent: chat_id=%s message_id=%s", chat.id, message.message_id)
            return
    except Exception:
        logger.exception("Story reward announcement not confirmed")
