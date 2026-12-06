from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock

from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import SendRichMessage
from aiogram.types import Chat, Message, User

from community_bot import event_access
from community_bot.recipient_panel import callback_reply
from community_bot.routers import group


def source(bot, *, recipient=None):
    chat = Chat(id=-100123, type="supergroup", is_forum=True)
    owner = User(id=7, is_bot=False, first_name="Аня")
    return Message(
        chat=chat, message_id=15 if recipient is None else 0, date=datetime.now(UTC), from_user=owner,
        message_thread_id=12, is_topic_message=True, receiver_user=recipient,
        ephemeral_message_id=74 if recipient else None,
    ).as_(bot)


async def test_personal_pages_do_not_edit_public_messages_and_edit_owner_page():
    bot = SimpleNamespace(
        send_rich_message=AsyncMock(), edit_ephemeral_message_text=AsyncMock(), edit_message_text=AsyncMock(),
    )
    message = source(bot)
    callback = SimpleNamespace(id="cb", message=message, from_user=message.from_user)
    await callback_reply(callback, "Журнал оплат", edit=True)
    sent = bot.send_rich_message.await_args.kwargs
    assert sent["ephemeral_message_parameters"].receiver_user_id == 7
    assert sent["ephemeral_message_parameters"].callback_query_id == "cb"
    assert sent["message_thread_id"] == 12
    callback.message = source(bot, recipient=message.from_user)
    await callback_reply(callback, "Следующая страница", edit=True)
    assert bot.edit_ephemeral_message_text.await_args.args == (-100123, 7, 74)
    bot.edit_message_text.assert_not_awaited()


async def test_ledger_plain_fallback_still_has_recipient(monkeypatch):
    bot = SimpleNamespace(send_rich_message=AsyncMock(), send_message=AsyncMock())
    message = source(bot)
    bot.send_rich_message.side_effect = TelegramBadRequest(
        SendRichMessage(chat_id=message.chat.id, rich_message={"blocks": []}), "Rich rejected",
    )
    monkeypatch.setattr(event_access, "has_permission", AsyncMock(return_value=True))
    monkeypatch.setattr(event_access, "current_event", AsyncMock(return_value={"event_id": "test"}))
    monkeypatch.setattr(event_access, "roster", AsyncMock(return_value=("Личный журнал", None)))
    await event_access.participants(message, object(), object())
    assert bot.send_message.await_args.args == (-100123, "Личный журнал")
    assert bot.send_message.await_args.kwargs["ephemeral_message_parameters"].receiver_user_id == 7


async def test_public_sbp_selection_opens_private_chat_without_receipt_state():
    bot = SimpleNamespace(
        me=AsyncMock(return_value=SimpleNamespace(username="nora_bot")), send_rich_message=AsyncMock(),
        send_photo=AsyncMock(),
    )
    message = source(bot)
    callback = SimpleNamespace(
        id="cb", message=message, from_user=message.from_user, data="cookies:sbp:50", bot=bot, answer=AsyncMock(),
    )
    state = SimpleNamespace(set_state=AsyncMock(), set_data=AsyncMock())
    db = SimpleNamespace(cookie_shop=AsyncMock(return_value={"enabled": True, "packs": [50], "rate_rub": 1}))
    await group.begin_sbp_purchase(callback, state, db)
    state.set_state.assert_not_awaited()
    state.set_data.assert_not_awaited()
    bot.send_photo.assert_not_awaited()
    envelope = bot.send_rich_message.await_args.kwargs
    assert envelope["ephemeral_message_parameters"].receiver_user_id == 7
    assert any(
        button.url == "https://t.me/nora_bot?start=sbp_50"
        for block in envelope["rich_message"].blocks if block.type == "buttons" for button in block.buttons
    )
