"""Rich controls for a single recipient inside a Telegram group."""

from aiogram.exceptions import TelegramBadRequest, TelegramNotFound
from aiogram.types import EphemeralMessageParameters, InlineKeyboardButton, InlineKeyboardMarkup, InputRichMessage

from community_bot.private_rich import text_blocks
from community_bot.recipient_errors import dismiss_button
from community_bot.reply_rich import split_buttons

GROUP_TYPES = {"group", "supergroup"}


def panel_recipient(message):
    if getattr(message, "ephemeral_message_id", None) is None:
        return None
    return getattr(getattr(message, "receiver_user", None), "id", None)


def _controls(markup, user_id):
    close = dismiss_button(user_id)
    rows = [
        [button for button in row if button.callback_data not in {"ui:close", "shop:close"}]
        for row in markup.inline_keyboard
    ] if markup else []
    rows = [row for row in rows if row]
    if not any(button.callback_data == "flow:cancel" for row in rows for button in row):
        rows.append([InlineKeyboardButton(**close.model_dump(exclude_none=True))])
    return InlineKeyboardMarkup(inline_keyboard=rows)


async def send_panel(
    message, user_id, text, *, reply_markup=None, parse_mode=None, rich=None, photo=None, callback_id=None,
):
    if message.chat.type not in GROUP_TYPES:
        return await message.answer(text, reply_markup=reply_markup, parse_mode=parse_mode)
    bot = message.bot
    chat_id = message.chat.id
    options = {
        "ephemeral_message_parameters": EphemeralMessageParameters(
            receiver_user_id=user_id, callback_query_id=callback_id,
        ),
        "message_thread_id": message.message_thread_id if getattr(message, "is_topic_message", False) else None,
    }
    if callback_id is None and getattr(message, "ephemeral_message_id", None) is not None and message.from_user:
        if message.from_user.id == user_id:
            options["reply_parameters"] = message.as_reply_parameters()
    markup = _controls(reply_markup, user_id)
    buttons, remaining, _ = split_buttons(markup)
    blocks = rich.blocks if rich else text_blocks(text, parse_mode, compact=False)
    try:
        return await bot.send_rich_message(
            chat_id, rich_message=InputRichMessage(blocks=[*blocks, *buttons], skip_entity_detection=True),
            reply_markup=remaining, **options,
        )
    except (TelegramBadRequest, TelegramNotFound):
        if photo:
            try:
                return await bot.send_photo(chat_id, photo, caption=text, parse_mode=parse_mode,
                                            reply_markup=markup, **options)
            except (TelegramBadRequest, TelegramNotFound):
                pass
        try:
            return await bot.send_message(chat_id, text, parse_mode=parse_mode, reply_markup=markup, **options)
        except (TelegramBadRequest, TelegramNotFound):
            return None


async def edit_panel(message, user_id, text, *, reply_markup=None, parse_mode=None, rich=None, photo=None):
    if panel_recipient(message) == user_id:
        bot = message.bot
        target = (message.chat.id, user_id, message.ephemeral_message_id)
        markup = _controls(reply_markup, user_id)
        try:
            if getattr(message, "photo", None):
                await bot.edit_ephemeral_message_caption(*target, caption=text, parse_mode=parse_mode,
                                                         reply_markup=markup)
            elif getattr(message, "rich_message", None):
                buttons, remaining, _ = split_buttons(markup)
                blocks = rich.blocks if rich else text_blocks(text, parse_mode, compact=False)
                await bot.edit_ephemeral_message_text(
                    *target, rich_message=InputRichMessage(blocks=[*blocks, *buttons], skip_entity_detection=True),
                    reply_markup=remaining,
                )
            else:
                await bot.edit_ephemeral_message_text(*target, text=text, parse_mode=parse_mode, reply_markup=markup)
            return
        except (TelegramBadRequest, TelegramNotFound) as error:
            if "message is not modified" in str(error).casefold():
                return
    await send_panel(message, user_id, text, reply_markup=reply_markup, parse_mode=parse_mode, rich=rich, photo=photo)
