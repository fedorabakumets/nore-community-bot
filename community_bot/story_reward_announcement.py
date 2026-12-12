"""Publish the 1000-cookie campaign once and open private submission from its Rich post."""
from __future__ import annotations

import asyncio
import logging
from pathlib import Path

from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter
from aiogram.filters import CommandStart
from aiogram.types import (
    CallbackQuery,
    EphemeralMessageParameters,
    FSInputFile,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InputMediaPhoto,
    InputRichBlockButtons,
    InputRichBlockDetails,
    InputRichBlockParagraph,
    InputRichBlockPhoto,
    InputRichMessage,
    Message,
    MessageOriginChannel,
    RichMessageButton,
    RichTextBold,
)

from community_bot.ephemeral import expire_reply, keep_in_chat
from community_bot.group_message_close import without_group_close
from community_bot.recipient_errors import expire_error
from community_bot.recipient_panel import callback_reply
from community_bot.reply_rich import bot_publication
from community_bot.updates_feed import is_production

router = Router(name="story_reward_announcement")
logger = logging.getLogger(__name__)
OLD_CHAT_POST = "story_reward_announcement_20261209"
POST_KEY = OLD_CHAT_POST + ":linked_channel"
PROMPT = (
    "Скопируй ссылку на свою публичную сторис в Telegram и вставь её в форму. "
    "Оставь сторис открытой до проверки 🍪"
)
START_PAYLOAD = "story1000_link"
SUBMIT = "story1000:submit"
APP = "https://t.me/nora_community_bot?startapp"
COVER = Path(__file__).resolve().parents[1] / "assets" / "stories" / "cookie-reward-announcement.jpg"


def post_content() -> InputRichMessage:
    return InputRichMessage(blocks=[
        InputRichBlockPhoto(photo=InputMediaPhoto(media=FSInputFile(COVER))),
        InputRichBlockParagraph(text=RichTextBold(text="1000 🍪 за сторис")),
        InputRichBlockParagraph(text="Кидай Нору к себе в сторис — дадим косарь печенек 🍪"),
        InputRichBlockDetails(summary="Как забрать печеньки", blocks=[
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
        ]),
        InputRichBlockButtons(buttons=[
            RichMessageButton(text="Отправить ссылку", callback_data=SUBMIT, style="success"),
        ]),
    ], skip_entity_detection=True)


def _submit_markup() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="Вставить ссылку", url=f"{APP}=nora_story1000_submit"),
    ]])


def _publication_source(message: Message, discussion_id: int) -> str | None:
    if message.chat.type == "channel":
        return f"{message.chat.id}:{message.message_id}"
    origin = message.forward_origin
    if message.chat.id == discussion_id and message.is_automatic_forward and isinstance(origin, MessageOriginChannel):
        return f"{origin.chat.id}:{origin.message_id}"
    return None


@router.callback_query(F.data == SUBMIT)
async def request_link(callback: CallbackQuery, db, settings) -> None:
    message = callback.message
    source = _publication_source(message, settings.community_chat_id) if isinstance(message, Message) else None
    if not source or source != await db.get_bot_state(POST_KEY):
        await callback.answer("Открой пост в канале Норы.", show_alert=True)
        return
    try:
        with without_group_close(), bot_publication():
            if message.chat.type == "channel":
                sent = await callback.bot.send_rich_message(
                    chat_id=message.chat.id,
                    rich_message=InputRichMessage(blocks=[
                        InputRichBlockParagraph(text=PROMPT),
                        InputRichBlockButtons(buttons=[
                            RichMessageButton(text="Вставить ссылку", url=f"{APP}=nora_story1000_submit"),
                        ]),
                    ], skip_entity_detection=True),
                    ephemeral_message_parameters=EphemeralMessageParameters(
                        receiver_user_id=callback.from_user.id, callback_query_id=callback.id,
                    ),
                    request_timeout=5,
                )
                expire_error(callback.bot, sent, callback.from_user.id)
            else:
                sent = await callback_reply(callback, PROMPT, short=True, reply_markup=_submit_markup())
    except (TelegramAPIError, OSError, TimeoutError):
        sent = None
    if sent is not None:
        await callback.answer()
        return
    try:
        await callback.answer(url=f"https://t.me/nora_community_bot?start={START_PAYLOAD}")
    except TelegramBadRequest:
        await callback.answer("Открой «1000🍪» в ленте Норы и вставь ссылку там.", show_alert=True)


@router.message(F.chat.type == "private", CommandStart(deep_link=True, magic=F.args == START_PAYLOAD))
async def private_link_prompt(message: Message) -> None:
    sent = await message.answer(PROMPT, reply_markup=_submit_markup())
    expire_reply(sent, 15)


async def _replace_old_post(db, bot, discussion_id: int, published: str) -> None:
    old_id = await db.get_bot_state(OLD_CHAT_POST)
    if not old_id or not old_id.isdecimal() or await db.get_bot_state(OLD_CHAT_POST + ":redirect") == published:
        return
    channel_id, _, message_id = published.partition(":")
    url = f"https://t.me/c/{channel_id.removeprefix('-100')}/{message_id}"
    pointer = InputRichMessage(blocks=[
        InputRichBlockParagraph(text="🍪 Условия акции и кнопки — в посте канала Норы."),
        InputRichBlockButtons(buttons=[RichMessageButton(text="Открыть пост", url=url)]),
    ], skip_entity_detection=True)
    try:
        with keep_in_chat(), without_group_close(), bot_publication():
            await bot.edit_message_text(chat_id=discussion_id, message_id=int(old_id), rich_message=pointer)
    except TelegramBadRequest as error:
        if not any(reason in error.message.casefold() for reason in ("not modified", "not found")):
            raise
    await db.set_bot_state(OLD_CHAT_POST + ":redirect", published)


async def _claim_send(db) -> bool:
    async with db.connect() as conn:
        changed = await conn.execute(
            "INSERT INTO bot_state(key,value) VALUES (?, 'sending') ON CONFLICT(key) DO NOTHING",
            (POST_KEY,),
        )
        await conn.commit()
        return changed.rowcount == 1


async def run(db, settings, bot) -> None:
    if not is_production() or not settings.community_chat_id:
        return
    try:
        existing = await db.get_bot_state(POST_KEY)
        if existing:
            if existing != "sending":
                await _replace_old_post(db, bot, settings.community_chat_id, existing)
            return
        discussion = await bot.get_chat(settings.community_chat_id)
        if discussion.type != "supergroup" or not discussion.linked_chat_id:
            logger.error("Story reward announcement requires a linked channel")
            return
        chat = await bot.get_chat(discussion.linked_chat_id)
        if chat.type != "channel" or chat.linked_chat_id != discussion.id:
            logger.error("Story reward announcement channel is not linked to the community discussion")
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
            published = f"{chat.id}:{message.message_id}"
            await db.set_bot_state(POST_KEY, published)
            logger.info("Story reward Rich post sent in linked channel: chat_id=%s message_id=%s",
                        chat.id, message.message_id)
            await _replace_old_post(db, bot, discussion.id, published)
            return
    except Exception:
        logger.exception("Story reward announcement not confirmed")
