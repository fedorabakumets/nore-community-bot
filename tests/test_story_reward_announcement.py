import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

from aiogram.types import CallbackQuery, Chat, Message, MessageOriginChannel, User

from community_bot import story_reward_announcement as announcement
from community_bot.database import Database


async def test_production_publication_is_once_and_uses_one_inline_button(tmp_path, monkeypatch):
    db = Database(tmp_path / "test.sqlite")
    await db.initialize()
    discussion = SimpleNamespace(id=-100456, type="supergroup", linked_chat_id=-100123)
    chat = SimpleNamespace(id=-100123, type="channel", linked_chat_id=discussion.id)
    settings = SimpleNamespace(community_chat_id=discussion.id)
    await db.set_bot_state(announcement.OLD_CHAT_POST, "119")
    bot = SimpleNamespace(
        get_chat=AsyncMock(side_effect={discussion.id: discussion, chat.id: chat}.__getitem__),
        edit_message_text=AsyncMock(),
        send_rich_message=AsyncMock(return_value=SimpleNamespace(message_id=321)),
    )
    monkeypatch.setenv("RAILWAY_SERVICE_ID", "different-service")
    await announcement.run(db, settings, bot)
    bot.send_rich_message.assert_not_awaited()

    monkeypatch.setenv("RAILWAY_SERVICE_ID", "dae67cd6-25ee-4710-b11a-7c8f6801e35b")
    monkeypatch.setenv("RAILWAY_ENVIRONMENT_ID", "136c278e-4a0f-4b54-986c-8b64f9d69ad6")
    await asyncio.gather(*(announcement.run(db, settings, bot) for _ in range(3)))
    bot.send_rich_message.assert_awaited_once()
    assert await db.get_bot_state(announcement.POST_KEY) == "-100123:321"
    args, kwargs = bot.send_rich_message.await_args
    assert args == (chat.id,)
    blocks = kwargs["rich_message"].blocks
    assert blocks[0].type == "photo"
    assert blocks[3].type == "details"
    assert not blocks[3].is_open and len(blocks[3].blocks) == 4
    assert [[b.text for b in block.buttons] for block in blocks[-2:]] == [["Выложить сторис"], ["Отправить ссылку"]]
    assert blocks[-2].buttons[0].url.endswith("nora_story1000_share")
    assert [[b.text for b in row] for row in kwargs["reply_markup"].inline_keyboard] == [["НОРА"]]
    assert bot.edit_message_text.await_args.kwargs["chat_id"] == discussion.id
    assert bot.edit_message_text.await_args.kwargs["message_id"] == 119
    assert bot.edit_message_text.await_args.kwargs["rich_message"].blocks[-1].buttons[0].url == (
        "https://t.me/c/123/321"
    )


async def test_only_original_post_opens_expiring_recipient_panel(tmp_path, monkeypatch):
    db = Database(tmp_path / "test.sqlite")
    await db.initialize()
    await db.set_bot_state(announcement.POST_KEY, "-100123:321")
    chat_id = -100456
    now = datetime.now(timezone.utc)
    channel = Chat(id=-100123, type="channel")
    original = Message(
        message_id=800, date=now, chat=Chat(id=chat_id, type="supergroup"), is_automatic_forward=True,
        forward_origin=MessageOriginChannel(date=now, chat=channel, message_id=321),
    )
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

    wrong_message = callback.model_copy(update={"message": original.model_copy(update={"is_automatic_forward": False})})
    await announcement.request_link(wrong_message, db, settings)
    reply.assert_awaited_once()
    assert answer.await_args.kwargs["show_alert"] is True


    origin = Message(message_id=321, date=now, chat=channel)
    sent = origin.model_copy(update={"ephemeral_message_id": 42})
    bot = SimpleNamespace(send_rich_message=AsyncMock(return_value=sent))
    expire = Mock()
    monkeypatch.setattr(announcement, "expire_error", expire)
    channel_callback = callback.model_copy(update={"message": origin}).as_(bot)
    await announcement.request_link(channel_callback, db, settings)
    parameters = bot.send_rich_message.await_args.kwargs["ephemeral_message_parameters"]
    assert parameters.receiver_user_id == 88 and parameters.callback_query_id == "callback"
    expire.assert_called_once_with(bot, sent, 88)
