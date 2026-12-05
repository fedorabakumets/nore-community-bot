import asyncio
from datetime import UTC, datetime

from community_bot.database import Database
from community_bot.winter_gift import current_season, record_action


def test_winter_season_uses_moscow_midnight():
    assert current_season(datetime(2026, 11, 29, 20, 59, tzinfo=UTC)) is None
    assert current_season(datetime(2026, 11, 29, 21, tzinfo=UTC)) == 2026
    assert current_season(datetime(2026, 12, 31, 21, tzinfo=UTC)) == 2026
    assert current_season(datetime(2027, 1, 14, 21, tzinfo=UTC)) is None


async def test_gift_requires_all_three_actions_and_credits_once(tmp_path):
    db = Database(tmp_path / "winter.db")
    await db.initialize()
    await db.ensure_user(7, telegram_name="Участник")
    await db.ensure_user(8, telegram_name="Другой участник")

    for action in ("star", "star", "gift"):
        assert not await record_action(db, 7, 2026, action)
    assert not await record_action(db, 8, 2026, "snow")
    assert (await db.get_user(7))["cookies"] == 0
    assert not await db.fetchall("SELECT text FROM notify_inbox WHERE user_id=7")

    # The progress survives reconnects and two concurrent final clicks credit one gift.
    reopened = Database(db.path)
    awarded = await asyncio.gather(*(record_action(reopened, 7, 2026, "snow") for _ in range(5)))
    assert sum(awarded) == 1
    assert not await record_action(reopened, 7, 2026, "gift")
    assert (await db.get_user(7))["cookies"] == 50
    assert (await db.get_user(8))["cookies"] == 0
    assert await db.fetchall("SELECT amount FROM transactions WHERE user_id=7 AND kind='winter_gift'") == [
        {"amount": 50},
    ]
    notices = await db.fetchall("SELECT text,read FROM notify_inbox WHERE user_id=7 AND channel='winter_gift'")
    assert len(notices) == 1 and not notices[0]["read"]
    assert notices[0]["text"].startswith("С наступающим Новым годом!")
