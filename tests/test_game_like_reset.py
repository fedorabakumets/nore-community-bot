import pytest

from community_bot import nora_burrows, social_likes
from community_bot.database import Database


@pytest.mark.asyncio
async def test_reset_only_outgoing_likes(tmp_path):
    db = Database(tmp_path / "likes.db")
    await db.initialize()
    keys = ("likes_received:1", "nora_ai_daily:1", "song:daily:1:today",
            "song:last_user:1", "likes_sent_day:2", "likes_from_reaction:1:2:1")
    for key in (*keys, "likes_sent_day:1", "story_like:dedzytwo:1"):
        await db.set_bot_state(key, "1")
    async with db.connect() as conn:
        await social_likes.reset_game_likes(conn, 1)
        await conn.commit()
    for key in keys:
        assert await db.get_bot_state(key) == "1"
    assert await db.get_bot_state("likes_sent_day:1") is None
    assert await db.get_bot_state("story_like:dedzytwo:1") is None


@pytest.mark.asyncio
async def test_world_visit_resets_once_after_minute(tmp_path):
    db = Database(tmp_path / "world.db")
    await db.initialize()
    visits = nora_burrows.Visits()
    await db.set_bot_state("likes_sent_day:1", "used")
    await visits.touch(db, 1, 100)
    await visits.touch(db, 1, 159)
    assert await db.get_bot_state("likes_sent_day:1") == "used"
    await visits.touch(db, 1, 160)
    assert await db.get_bot_state("likes_sent_day:1") is None
    await db.set_bot_state("likes_sent_day:1", "new")
    await visits.touch(db, 1, 220)
    await visits.touch(db, 1, 221, leaving=True)
    assert await db.get_bot_state("likes_sent_day:1") == "new"
    await visits.touch(db, 1, 222)
    await visits.touch(db, 1, 282)
    assert await db.get_bot_state("likes_sent_day:1") is None
