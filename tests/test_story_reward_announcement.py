import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

from aiogram.types import CallbackQuery, Chat, Message, User

from community_bot import story_reward_announcement as announcement
from community_bot.database import Database


async def test_production_publication_is_once_and_uses_one_inline_button(tmp_path, monkeypatch):
    db = Database(tmp_path / "test.sqlite")
    await db.initialize()
    chat = SimpleNamespace(id=-100123, type="supergroup")
    settings = SimpleNamespace(community_chat_id=chat.id)
    bot = SimpleNamespace(
        get_chat=AsyncMock(return_value=chat),
        send_rich_message=AsyncMock(return_value=SimpleNamespace(message_id=321)),
    )
    monkeypatch.setenv("RAILWAY_SERVICE_ID", "different-service")
    await announcement.run(db, settings, bot)
    bot.send_rich_message.assert_not_awaited()

    monkeypatch.setenv("RAILWAY_SERVICE_ID", "dae67cd6-25ee-4710-b11a-7c8f6801e35b")
    monkeypatch.setenv("RAILWAY_ENVIRONMENT_ID", "136c278e-4a0f-4b54-986c-8b64f9d69ad6")
    await asyncio.gather(*(announcement.run(db, settings, bot) for _ in range(3)))
    bot.send_rich_message.assert_awaited_once()
    assert await db.get_bot_state(announcement.POST_KEY) == "321"
    args, kwargs = bot.send_rich_message.await_args
    assert args == (chat.id,)
    blocks = kwargs["rich_message"].blocks
    assert blocks[0].type == "photo"
    assert blocks[-2].type == "expandable_blockquote"
    assert [b.text for b in blocks[-1].buttons] == ["Выложить сторис", "Отправить ссылку"]
    assert blocks[-1].buttons[0].url.endswith("nora_story1000_share")
    assert [[b.text for b in row] for row in kwargs["reply_markup"].inline_keyboard] == [["НОРА"]]


async def test_only_original_post_opens_expiring_recipient_panel(tmp_path, monkeypatch):
    db = Database(tmp_path / "test.sqlite")
    await db.initialize()
    await db.set_bot_state(announcement.POST_KEY, "321")
    chat_id = -100123
    original = Message(message_id=321, date=datetime.now(timezone.utc), chat=Chat(id=chat_id, type="supergroup"))
    callback = CallbackQuery(
        id="callback", from_user=User(id=88, is_bot=False, first_name="Nora"),
        chat_instance="nora", data=announcement.SUBMIT, message=original,
    )
    reply = AsyncMock(return_value=object())
    answer = AsyncMock()
    monkeypatch.setattr(announcement, "callback_reply", reply)
    monkeypatch.setattr(CallbackQuery, "answer", answer)
    settings = SimpleNamespace(community_chat_id=chat_id)
    await announcement.request_link(callback, db, settings)
    assert reply.await_args.args[0].from_user.id == 88
    assert reply.await_args.kwargs["short"] is True
    assert reply.await_args.kwargs["reply_markup"].inline_keyboard[0][0].url.endswith("nora_story1000_submit")

    wrong_message = callback.model_copy(update={"message": original.model_copy(update={"message_id": 322})})
    await announcement.request_link(wrong_message, db, settings)
    reply.assert_awaited_once()
    assert answer.await_args.kwargs["show_alert"] is True
