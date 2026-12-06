"""Recipient-only error responses in Telegram groups, never public fallbacks."""
from asyncio import Task, create_task, sleep
from collections import OrderedDict
from contextlib import suppress
from time import monotonic

from aiogram import F, Router
from aiogram.exceptions import (
    TelegramAPIError,
    TelegramBadRequest,
    TelegramNetworkError,
    TelegramNotFound,
    TelegramServerError,
)
from aiogram.methods import SendRichMessage
from aiogram.types import (
    CallbackQuery,
    EphemeralMessageParameters,
    InputRichBlockButtons,
    InputRichMessage,
    Message,
    RichMessageButton,
)

from community_bot.ephemeral import reply_ttl
from community_bot.group_message_close import has_button, without_group_close
from community_bot.pet_care import PET_CARE_ERROR
from community_bot.private_rich import text_blocks
from community_bot.reply_rich import bot_publication, split_buttons
from community_bot.reputation import REPUTATION_MAX_NOTICE

router = Router(name="recipient_errors")
_DISMISS = "recipient-error:close:"

ERROR_TTL = 15.0
REPEAT_WINDOW = 120.0
REPUTATION_REPEAT_WINDOW = 1800.0
MAX_RECENT = 1024
_expirations: dict[tuple[int, int, int, int], Task[None]] = {}


async def _delete_error_later(bot, chat_id: int, user_id: int, ephemeral_id: int, ttl: float) -> None:
    await sleep(ttl)
    with suppress(TelegramAPIError, OSError, TimeoutError):
        await bot.delete_ephemeral_message(
            chat_id=chat_id, receiver_user_id=user_id, ephemeral_message_id=ephemeral_id,
        )


def expire_error(bot, message: Message | None, user_id: int, ttl: float = ERROR_TTL) -> None:
    if not isinstance(message, Message) or message.ephemeral_message_id is None:
        return
    chat_id, ephemeral_id = message.chat.id, message.ephemeral_message_id
    key = (id(bot), chat_id, user_id, ephemeral_id)
    if previous := _expirations.get(key):
        previous.cancel()
    task = _expirations[key] = create_task(_delete_error_later(bot, chat_id, user_id, ephemeral_id, ttl))

    def forget(finished: Task[None]) -> None:
        if _expirations.get(key) is finished:
            _expirations.pop(key)

    task.add_done_callback(forget)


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
    key = (id(callback.bot), message.chat.id, user_id, message.ephemeral_message_id)
    expiry = _expirations.get(key)
    try:
        await callback.bot.delete_ephemeral_message(
            chat_id=message.chat.id, receiver_user_id=user_id,
            ephemeral_message_id=message.ephemeral_message_id,
        )
    except TelegramAPIError:
        await callback.answer("Telegram не смог закрыть подсказку.", show_alert=True)
        return
    if expiry is not None:
        expiry.cancel()
    await callback.answer()


def _fingerprint(value):
    if hasattr(value, "model_dump_json"):
        return value.model_dump_json(exclude_none=True)
    return repr(value)


async def _send_ephemeral_error(bot, chat_id, user_id, text, *, dismissible, **kwargs):
    ephemeral = EphemeralMessageParameters(receiver_user_id=user_id)
    if dismissible:
        buttons, remaining_markup, _ = split_buttons(kwargs.get("reply_markup"))
        blocks = text_blocks(text, kwargs.get("parse_mode"), kwargs.get("entities"), compact=False)
        close = InputRichBlockButtons(align="center", buttons=[dismiss_button(user_id)])
        rich_options = {name: value for name, value in kwargs.items() if name in SendRichMessage.model_fields}
        rich_options["reply_markup"] = remaining_markup
        try:
            return await bot.send_rich_message(
                chat_id, rich_message=InputRichMessage(
                    blocks=[*blocks, *buttons, close], skip_entity_detection=True,
                ),
                ephemeral_message_parameters=ephemeral, **rich_options,
            )
        except (TelegramBadRequest, TelegramNotFound):
            # The plain warning still expires automatically.
            pass
    return await bot.send_message(chat_id, text, ephemeral_message_parameters=ephemeral, **kwargs)


async def send_reputation_error(bot, chat_id, user_id, text, **kwargs):
    return await send_error(bot, chat_id, user_id, text, reputation=True, **kwargs)


async def send_error(bot, chat_id, user_id, text, *, reputation=False, deduplicate=True, dismissible=False, **kwargs):
    if chat_id >= 0:
        return await bot.send_message(chat_id, text, **kwargs)
    if not user_id or user_id < 0:
        return None

    if not deduplicate:
        key = None
    elif reputation:
        key = None if text == REPUTATION_MAX_NOTICE else user_id
    else:
        # Ignore the triggering message ID so repeated commands share the same warning.
        key = (
            chat_id, user_id, kwargs.get("message_thread_id"), text,
            tuple(_fingerprint(kwargs.get(name)) for name in ("parse_mode", "entities", "reply_markup")),
        )
    recent_attr = "_nora_reputation_errors_recent" if reputation else "_nora_recipient_errors_recent"
    recent = getattr(bot, recent_attr, None)
    if recent is None:
        recent = OrderedDict()
        setattr(bot, recent_attr, recent)
    repeat_window = REPUTATION_REPEAT_WINDOW if reputation else REPEAT_WINDOW
    pending = getattr(bot, "_nora_recipient_errors_pending", None)
    if pending is None:
        pending = bot._nora_recipient_errors_pending = set()
    now = monotonic()
    while recent and next(iter(recent.values())) <= now:
        recent.popitem(last=False)
    if key is not None:
        if key in recent or key in pending:
            return None
        pending.add(key)
    maybe_delivered = False
    try:
        with without_group_close(), bot_publication(), reply_ttl(None):
            result = await _send_ephemeral_error(
                bot, chat_id, user_id, text, dismissible=dismissible or reputation or text == PET_CARE_ERROR, **kwargs,
            )
        maybe_delivered = True
        expire_error(bot, result, user_id)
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
        if key is not None:
            pending.discard(key)
        if key is not None and maybe_delivered:
            recent[key] = monotonic() + repeat_window
            recent.move_to_end(key)
            while not reputation and len(recent) > MAX_RECENT:
                recent.popitem(last=False)


async def message_error(message, text, **kwargs):
    if message.chat.type not in {"group", "supergroup"}:
        return await message.answer(text, **kwargs)
    if not message.from_user or message.from_user.is_bot:
        return None
    if getattr(message, "is_topic_message", False):
        kwargs.setdefault("message_thread_id", message.message_thread_id)
    return await send_error(message.bot, message.chat.id, message.from_user.id, text, **kwargs)
