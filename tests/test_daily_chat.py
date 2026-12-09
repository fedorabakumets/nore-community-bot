from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from community_bot.daily_chat import due_daily_chat, render_daily_chat


def test_daily_board_names_only_the_leader_for_the_cookie() -> None:
    rows = [
        {"profile_name": "Аня", "messages": 12, "user_id": 1},
        {"profile_name": "Боря", "messages": 4, "user_id": 2},
    ]
    text = render_daily_chat(date(2026, 10, 7), rows, award={"user_id": 1, "amount": 1})
    assert "Аня — 12" in text
    assert "Боря — 4" in text
    assert "Лидер суток — Аня. На баланс +1 🍪." in text
    assert "tg://user" not in text
    quiet = render_daily_chat(date(2026, 10, 7), [])
    assert "тихо" in quiet
    moment = datetime(2026, 10, 8, 1, 0, tzinfo=ZoneInfo("Europe/Moscow"))
    assert due_daily_chat(moment, None) == date(2026, 10, 7)
    assert due_daily_chat(moment, "2026-10-07") is None
    later = datetime(2026, 10, 8, 11, 0, tzinfo=ZoneInfo("Europe/Moscow"))
    assert due_daily_chat(later, None) is None


@pytest.mark.parametrize(("mood", "reward"), [(None, 1), (99, 10), (100, 50)])
async def test_daily_leader_reward_checks_role_membership_mood_and_retry(
    tmp_path: Path, mood: int | None, reward: int,
) -> None:
    from types import SimpleNamespace

    from aiogram.enums import ChatMemberStatus

    from community_bot.daily_chat import publish_daily_chat
    from community_bot.database import Database, utcnow

    db = Database(tmp_path / "day.db")
    await db.initialize()
    day = datetime.now(ZoneInfo("Europe/Moscow")).date()
    for uid, name, role in (
        (1, "Владелец", "member"), (2, "Админ", "admin"), (3, "Ушёл", "member"),
        (4, "Модер", "moderator"), (5, "Участник", "member"), (6, "Владелец роли", "owner"),
    ):
        await db.ensure_user(uid, telegram_name=name)
        await db.set_role(uid, role)
        await db.execute("INSERT INTO daily_scores VALUES (?,?,?,?)", (uid, day.isoformat(), -100, 50 - uid))
    if mood is not None:
        await db.execute(
            "INSERT INTO pets(user_id, species, name, mood, last_tick_at, created_at, updated_at) "
            "VALUES (?,?,?,?,?,?,?)", (4, "cat", "Кот", mood, utcnow(), utcnow(), utcnow()),
        )

    class Bot:
        fail = True

        async def get_chat_member(self, chat_id, user_id):
            assert chat_id == -100 and user_id in (3, 4, 5)
            value = ChatMemberStatus.LEFT if user_id == 3 else ChatMemberStatus.MEMBER
            return SimpleNamespace(status=value, user=SimpleNamespace(is_bot=False))

        async def send_message(self, chat_id, text, **kwargs):
            assert kwargs.get("disable_notification") is True
            if self.fail:
                raise RuntimeError("Telegram unavailable")
            sent.append(text)

    sent: list[str] = []
    bot = Bot()
    settings = SimpleNamespace(community_chat_id=-100, is_owner=lambda uid: uid == 1)
    assert await publish_daily_chat(bot, db, settings, day) is False
    bot.fail = False
    if mood == 99:
        await db.execute("UPDATE pets SET mood=100 WHERE user_id=4")
    assert await publish_daily_chat(bot, db, settings, day) is True
    assert await publish_daily_chat(bot, db, settings, day) is False
    assert (await db.get_user(4))["cookies"] == reward
    for uid in (1, 2, 3, 5, 6):
        assert (await db.get_user(uid))["cookies"] == 0
    assert len(sent) == 1
    assert f"Лидер суток — Модер. На баланс +{reward} 🍪." in sent[0]
    assert ("<i>При 100%" in sent[0]) is (reward == 10)
    assert "Участник" in sent[0]
    for name in ("Владелец", "Админ", "Ушёл"):
        assert name not in sent[0]



async def test_daily_award_is_atomic_across_retries(tmp_path: Path) -> None:
    import asyncio

    from community_bot.database import Database

    db = Database(tmp_path / "atomic.db")
    await db.initialize()
    for uid in (12, 13):
        await db.ensure_user(uid)
    day = "2026-12-10"
    results = await asyncio.gather(
        db.credit_daily_chat_once(12, day, 10),
        db.credit_daily_chat_once(13, day, 50),
    )
    assert results[0] == results[1] == await db.daily_chat_award(day)
    for uid in (12, 13):
        expected = results[0]["amount"] if uid == results[0]["user_id"] else 0
        assert (await db.get_user(uid))["cookies"] == expected
