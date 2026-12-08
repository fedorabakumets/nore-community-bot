import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from community_bot import story_reward
from community_bot.database import Database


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
    await story_reward.review(message, SimpleNamespace(args=None), db, SimpleNamespace(is_owner=lambda _: False))
    message.answer.assert_not_awaited()
