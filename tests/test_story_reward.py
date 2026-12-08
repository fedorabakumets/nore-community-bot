import asyncio
import json
from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiogram import Bot
from aiogram.types import CallbackQuery, Chat, Message, Update, User
from test_studio_rsvp import TelegramSession

from community_bot import story_reward
from community_bot.database import Database
from community_bot.main import create_dispatcher
from community_bot.private_rich import PrivateRichMiddleware


def request(db, url, username="member_nora"):
    class StoryRequest(dict):
        app = {"db": db}

        async def json(self):
            return {"url": url}

    return StoryRequest(actor={"id": 42, "username": username})


async def test_story_reward_validates_ownership_and_waits_for_review(tmp_path, monkeypatch):
    db = Database(tmp_path / "test.sqlite")
    await db.initialize()
    await db.ensure_user(42, "member_nora")
    starting_balance = (await db.get_user(42))["cookies"]
    now = 1_800_000_000
    monkeypatch.setattr(story_reward.time, "time", lambda: now)
    url = "https://t.me/member_nora/s/5"

    with pytest.raises(ValueError, match="свою историю"):
        await story_reward.submit(request(db, "https://t.me/other_user/s/5"))
    with pytest.raises(ValueError, match="свою историю"):
        await story_reward.submit(request(db, url, username=None))
    assert json.loads((await story_reward.submit(request(db, url))).body)["status"] == "pending"
    assert "Пока рано" in await story_reward._review(db, 42, 9, url, "ok")
    assert (await db.get_user(42))["cookies"] == starting_balance

    now += story_reward.WAIT_SECONDS
    results = await asyncio.gather(*(story_reward._review(db, 42, 9, url, "ok") for _ in range(2)))
    assert results.count("Начислено 1000 🍪.") == 1
    assert (await db.get_user(42))["cookies"] == starting_balance + 1000
    assert json.loads((await story_reward.submit(request(db, url))).body)["status"] == "paid"
    rows = await db.fetchall("SELECT amount FROM transactions WHERE user_id=? AND kind='story_reward'", (42,))
    assert [row["amount"] for row in rows] == [1000]


async def test_rejected_story_is_unpaid_and_can_be_replaced(tmp_path):
    db = Database(tmp_path / "test.sqlite")
    await db.initialize()
    await db.ensure_user(42, "member_nora")
    url = "https://t.me/member_nora/s/1"
    next_url = "https://t.me/member_nora/s/2"
    await story_reward.submit(request(db, url))
    assert "отклонена" in await story_reward._review(db, 42, 9, url, "no")
    assert json.loads((await story_reward.submit(request(db, url))).body)["status"] == "rejected"
    assert json.loads((await story_reward.submit(request(db, next_url))).body)["url"] == next_url
    assert "ссылка изменилась" in await story_reward._review(db, 42, 9, url, "no")

    message = SimpleNamespace(from_user=SimpleNamespace(id=42), answer=AsyncMock())
    settings = SimpleNamespace(is_owner=lambda _: False, moderator_ids=frozenset())
    await story_reward.review(message, SimpleNamespace(args=None), db, settings)
    assert "правом начислять" in message.answer.await_args.args[0]


@pytest.fixture
async def dispatcher():
    dp = create_dispatcher()
    try:
        yield dp
    finally:
        await dp.storage.close()
        for router in dp.sub_routers:
            router._parent_router = None


async def test_production_dispatcher_shows_queue_as_new_private_message(tmp_path, monkeypatch, dispatcher):
    db = Database(tmp_path / "test.sqlite")
    await db.initialize()
    for uid in (12, 42):
        await db.ensure_user(uid)
    await db.execute("UPDATE users SET role='admin' WHERE user_id=12")
    await story_reward.submit(request(db, "https://t.me/member_nora/s/5"))
    settings = SimpleNamespace(is_owner=lambda uid: uid == 9, moderator_ids=frozenset(), community_chat_id=-100456)
    session = TelegramSession()
    bot = Bot("123456:test", session=session)
    bot.community_db = db
    bot.session.middleware.register(PrivateRichMiddleware())
    monkeypatch.setattr("community_bot.access.sync_menu", AsyncMock())
    for uid in (9, 12, 42):
        session.calls.clear()
        message = Message(
            message_id=uid, date=datetime.now(UTC), chat=Chat(id=uid, type="private"),
            from_user=User(id=uid, is_bot=False, first_name="Роман"), text="/story1000",
        )
        await dispatcher.feed_update(bot, Update(update_id=uid, message=message), db=db, settings=settings)
        sent = session.calls[-1]
        assert sent.__api_method__ == "sendMessage" and sent.chat_id == uid
        if uid == 42:
            assert "правом начислять" in sent.text and "/s/5" not in sent.text
        else:
            assert "https://t.me/member_nora/s/5" in sent.text
    await bot.session.close()


async def test_production_dispatcher_delivers_story_submit_callback_from_channel(monkeypatch, dispatcher):
    channel = Chat(id=-100123, type="channel")
    callback = CallbackQuery(
        id="story", from_user=User(id=42, is_bot=False, first_name="Участник"), chat_instance="nora",
        data="story1000:submit", message=Message(message_id=321, chat=channel, date=datetime.now(UTC)),
    )
    request_link = AsyncMock()
    monkeypatch.setattr("community_bot.story_reward_announcement.request_link", request_link)
    bot = Bot("123456:test", session=TelegramSession())
    settings, db = SimpleNamespace(community_chat_id=-100456), object()
    await dispatcher.feed_update(bot, Update(update_id=1, callback_query=callback), db=db, settings=settings)
    request_link.assert_awaited_once()
    assert request_link.await_args.args[0].message.chat.id == channel.id
    await bot.session.close()
