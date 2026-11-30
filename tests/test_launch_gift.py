import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

from aiogram import Bot
from aiogram.methods import SendRichMessage

from community_bot import launch_gift, updates_feed
from community_bot.community_scope import CommunityScopeMiddleware
from community_bot.database import Database


def test_native_rich_post_serializes_both_original_photos():
    rich, markup = updates_feed.load_announcement(launch_gift.POST_ID)
    assert rich.blocks[1].photo.media.filename == "overview.png"
    assert rich.blocks[7].blocks[0].photo.media.filename == "details.jpeg"
    assert rich.blocks[8].buttons[0].callback_data == launch_gift.CALLBACK
    assert len(markup.inline_keyboard) == len(markup.inline_keyboard[0]) == 1
    assert markup.inline_keyboard[0][0].text == "НОРА"
    bot = Bot("123456:fake-token-for-local-form")
    form = bot.session.build_form_data(bot, SendRichMessage(chat_id=-100123, rich_message=rich, reply_markup=markup))
    assert len(form()) == 5


async def test_claim_concurrent_is_free_and_notifies_once(tmp_path):
    db = Database(tmp_path / "gift.db")
    await db.initialize()
    await db.ensure_user(7, telegram_name="Участник")
    balance = (await db.get_user(7))["cookies"]
    results = await asyncio.gather(*(launch_gift.grant(db, 7) for _ in range(5)))
    assert sum(results) == 1
    assert (await db.get_user(7))["cookies"] == balance
    rows = await db.fetchall("SELECT sender_id,recipient_id,sku FROM profile_gifts")
    assert rows == [{"sender_id": None, "recipient_id": 7, "sku": "noodles"}]
    notices = await db.fetchall("SELECT text,read FROM notify_inbox WHERE user_id=7 AND channel='gifts'")
    assert len(notices) == 1 and not notices[0]["read"]
    assert not await launch_gift.grant(db, 7)


async def test_only_exact_channel_post_claims_and_announces_once(tmp_path, monkeypatch):
    db = Database(tmp_path / "gift.db")
    await db.initialize()
    monkeypatch.setattr(updates_feed, "is_production", lambda: True)
    monkeypatch.setenv("UPDATES_CHAT_ID", "@noranoranoranoranora")
    channel = SimpleNamespace(type="channel", username="noranoranoranoranora", id=-100123)
    await db.set_bot_state(f"updates_feed:{channel.id}:{launch_gift.POST_ID}", "42")
    bot = AsyncMock()
    settings = SimpleNamespace(community_chat_id=-100999)
    user = SimpleNamespace(id=7, username="person7", full_name="Участник", is_bot=False)
    callback = SimpleNamespace(data=launch_gift.CALLBACK, message=SimpleNamespace(chat=channel, message_id=41), from_user=user, answer=AsyncMock())
    event = SimpleNamespace(my_chat_member=None, callback_query=callback)
    data = {"event_chat": channel, "settings": settings, "db": db, "bot": bot}
    handler = AsyncMock()
    middleware = CommunityScopeMiddleware()
    await middleware(handler, event, data)
    assert not await db.fetchall("SELECT id FROM profile_gifts")
    callback.message.message_id = 42
    await middleware(handler, event, data)
    await middleware(handler, event, data)
    bot.send_message.assert_awaited_once()
    assert bot.send_message.await_args.kwargs["chat_id"] == settings.community_chat_id
    handler.assert_not_awaited()
