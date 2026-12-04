"""Recipient-only error responses in Telegram groups, never public fallbacks."""
from collections import OrderedDict
from time import monotonic

from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError, TelegramNetworkError, TelegramServerError
from aiogram.types import (
    CallbackQuery,
    EphemeralMessageParameters,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    Message,
    RichMessageButton,
)

from community_bot.ephemeral import reply_ttl
from community_bot.group_message_close import has_button, without_group_close
from community_bot.pet_care import PET_CARE_ERROR
from community_bot.reply_rich import bot_publication

router = Router(name="recipient_errors")
_DISMISS = "recipient-error:close:"

REPEAT_WINDOW = 120.0
MAX_RECENT = 1024


def dismiss_button(user_id: int) -> RichMessageButton:
    return RichMessageButton(text="❌", style="danger", callback_data=f"{_DISMISS}{user_id}")


@router.callback_query(F.data.startswith(_DISMISS))
async def dismiss_error(callback: CallbackQuery) -> None:
    message = callback.message
    user_id = callback.from_user.id
    if callback.data != f"{_DISMISS}{user_id}":
        await callback.answer("Подсказка адресована другому участнику.", show_alert=True)
        return
    if (
        not isinstance(message, Message)
        or message.ephemeral_message_id is None
        or not message.receiver_user
        or message.receiver_user.id != user_id
        or not has_button(message, callback.data)
    ):
        await callback.answer("Подсказка уже недоступна.", show_alert=True)
        return
    try:
        await callback.bot.delete_ephemeral_message(
            chat_id=message.chat.id, receiver_user_id=user_id,
            ephemeral_message_id=message.ephemeral_message_id,
        )
    except TelegramAPIError:
        await callback.answer("Telegram не смог закрыть подсказку.", show_alert=True)
        return
    await callback.answer()


def _fingerprint(value):
    if hasattr(value, "model_dump_json"):
        return value.model_dump_json(exclude_none=True)
    return repr(value)


async def send_error(bot, chat_id, user_id, text, **kwargs):
    if chat_id >= 0:
        return await bot.send_message(chat_id, text, **kwargs)
    if not user_id or user_id < 0:
        return None

    if text == PET_CARE_ERROR:
        close = InlineKeyboardButton(**dismiss_button(user_id).model_dump(exclude_none=True))
        markup = kwargs.get("reply_markup")
        rows = markup.inline_keyboard if isinstance(markup, InlineKeyboardMarkup) else []
        kwargs["reply_markup"] = InlineKeyboardMarkup(inline_keyboard=[*rows, [close]])

    # Ignore reply targets: a repeated command has a new message ID but the
    # same hint. Keep topics, recipients, action buttons and formatting distinct.
    key = (
        chat_id, user_id, kwargs.get("message_thread_id"), text,
        tuple(_fingerprint(kwargs.get(name)) for name in ("parse_mode", "entities", "reply_markup")),
    )
    recent = getattr(bot, "_nora_recipient_errors_recent", None)
    if recent is None:
        recent = bot._nora_recipient_errors_recent = OrderedDict()
    pending = getattr(bot, "_nora_recipient_errors_pending", None)
    if pending is None:
        pending = bot._nora_recipient_errors_pending = set()
    now = monotonic()
    while recent and next(iter(recent.values())) <= now:
        recent.popitem(last=False)
    if key in recent or key in pending:
        return None
    pending.add(key)
    maybe_delivered = False
    try:
        with without_group_close(), bot_publication(), reply_ttl(None):
            result = await bot.send_message(
                chat_id, text, ephemeral_message_parameters=EphemeralMessageParameters(
                    receiver_user_id=user_id,
                ), **kwargs,
            )
        maybe_delivered = True
        return result
    except (TelegramNetworkError, TelegramServerError, OSError, TimeoutError):
        # The request may have made it to Telegram. Never retry as public or
        # immediately send another copy of a possibly delivered error.
        maybe_delivered = True
        return None
    except TelegramAPIError:
        # A definitive rejection doesn't consume the repeat window.
        return None
    finally:
        pending.discard(key)
        if maybe_delivered:
            recent[key] = monotonic() + REPEAT_WINDOW
            recent.move_to_end(key)
            while len(recent) > MAX_RECENT:
                recent.popitem(last=False)


async def message_error(message, text, **kwargs):
    if message.chat.type not in {"group", "supergroup"}:
        return await message.answer(text, **kwargs)
    if not message.from_user or message.from_user.is_bot:
        return None
    if getattr(message, "is_topic_message", False):
        kwargs.setdefault("message_thread_id", message.message_thread_id)
    return await send_error(message.bot, message.chat.id, message.from_user.id, text, **kwargs)
