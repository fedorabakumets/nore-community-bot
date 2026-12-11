import asyncio
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from test_nora_game import content, request

from community_bot import cabinet_api, expedition, pet_companion
from community_bot.database import Database


@pytest.fixture
async def db(tmp_path):
    db = Database(tmp_path / "companion.sqlite3")
    await db.initialize()
    for uid in (1, 2):
        await db.ensure_user(uid)
        await db.add_cookies(uid, 300, "test")
        assert (await db.purchase_pet(uid, "fox", "Абрикос", 1))[0]
    return db


async def test_bulk_care_uses_whole_servings_without_spending_cookies(db):
    await db.execute("UPDATE pets SET hunger=61,thirst=25,food_units=5,water_units=2 WHERE user_id=1")
    balance = (await db.get_user(1))["cookies"]
    prepared = await cabinet_api.pet_prepare(request(db, 1, {"action": "all"}))
    body = {"token": content(prepared)["token"]}
    replies = await asyncio.gather(*(cabinet_api.pet_action(request(db, 1, body)) for _ in range(2)))
    assert sorted(reply.status for reply in replies) == [200, 409]
    pet = await db.get_pet(1, settle=False)
    assert (pet["hunger"], pet["thirst"], pet["food_units"], pet["water_units"]) == (100, 65, 3, 0)
    assert (await db.get_user(1))["cookies"] == balance
    token = content(await cabinet_api.pet_prepare(request(db, 1, {"action": "all"})))["token"]
    assert (await cabinet_api.pet_action(request(db, 1, {"token": token}))).status == 409


async def test_room_owner_quote_and_equipment_are_atomic(db):
    async def room(uid, **body):
        return await cabinet_api.pet_room(request(db, uid, body))

    before = (await db.get_user(1))["cookies"]
    a, b = [content(await room(1, action="prepare", item="lamp")) for _ in range(2)]
    assert (await db.get_user(1))["cookies"] == before
    assert (await room(2, action="buy", token=a["token"])).status == 409
    assert (await room(2, action="equip", item="lamp")).status == 409
    replies = await asyncio.gather(*(room(1, action="buy", token=q["token"]) for q in (a, b)))
    assert sorted(r.status for r in replies) == [200, 409]
    assert (await db.get_user(1))["cookies"] == before - a["price"]
    assert await db.fetchone(
        "SELECT COUNT(*) AS n FROM transactions WHERE user_id=1 AND kind='pet_room_purchase'"
    ) == {"n": 1}
    async with db.connect() as connection:
        assert (await pet_companion.room_state(connection, 1))["equipped"] == {"decor": "lamp"}
        assert (await pet_companion.room_state(connection, 2))["equipped"] == {}
    assert (await room(1, action="remove", slot="decor")).status == 200
    assert (await room(1, action="equip", item="lamp")).status == 200
    await db.execute("UPDATE feature_flags SET enabled=0 WHERE key='tamagotchi'")
    assert (await room(1, action="remove", slot="decor")).status == 409


async def test_room_failed_payment_can_retry_without_mutating_inventory(db):
    quote = await pet_companion.prepare_room(db, 1, "lamp")
    await db.execute("UPDATE users SET cookies=0 WHERE user_id=1")
    assert not (await pet_companion.change_room(db, 1, "buy", token=quote["token"]))[0]
    async with db.connect() as connection:
        assert (await pet_companion.room_state(connection, 1))["owned"] == []
    await db.add_cookies(1, quote["price"], "test")
    assert (await pet_companion.change_room(db, 1, "buy", token=quote["token"]))[0]


@pytest.mark.parametrize("amount", [0, 7])
async def test_history_includes_empty_finds_early_returns_and_legacy_ledger(db, monkeypatch, amount):
    settings = SimpleNamespace(community_chat_id=-100, is_owner=lambda _: False)
    monkeypatch.setattr(expedition, "roll_expedition_loot", lambda _: expedition.ExpeditionLoot("cookies", amount))
    assert (await db.start_expedition(1))[0]
    p = await db.get_pet(1, settle=False)
    assert (await db.cancel_expedition(1, p["expedition_until"]))[0]
    await db.execute("UPDATE pets SET hunger=100,thirst=100 WHERE user_id=1")
    assert (await db.start_expedition(1))[0]
    while_away = await cabinet_api.pet_data(db, await db.get_user(1))
    assert while_away["last_find"] is None
    expired = (datetime.now(UTC) - timedelta(seconds=1)).isoformat()
    await db.execute("UPDATE pets SET expedition_until=? WHERE user_id=1", (expired,))
    await asyncio.gather(db.settle_pet(1), db.settle_pet(1))
    await db.execute(
        "INSERT INTO transactions(user_id,amount,kind,details,created_at) VALUES(1,2,'pet_expedition','','2025-01-01')"
    )
    u = await db.get_user(1)
    pet = await db.get_pet(1)
    info = await pet_companion.companion_data(db, settings, u, pet)
    assert [(t["returned_early"], t["amount"]) for t in info["history"]] == [(False, amount), (True, 0), (False, 2)]


async def test_daily_reward_readout_uses_existing_award(db):
    settings = SimpleNamespace(community_chat_id=-100, is_owner=lambda uid: uid == 2)
    user = await db.get_user(1)
    pet = await db.get_pet(1)
    await db.execute("UPDATE pets SET mood=100 WHERE user_id=1")
    full_mood = await db.get_pet(1)
    original = await pet_companion.companion_data(db, settings, user, pet)
    assert original["daily_bonus"]["amount"] == 10
    assert original["daily_bonus"]["received"] is None
    full = await pet_companion.companion_data(db, settings, user, full_mood)
    assert full["daily_bonus"]["amount"] == 50
    await db.credit_daily_chat_once(1, full["daily_bonus"]["date"], 10)
    readout = await pet_companion.companion_data(db, settings, user, full_mood)
    assert readout["daily_bonus"]["received"] == 10
    excluded = await pet_companion.companion_data(db, settings, await db.get_user(2), await db.get_pet(2))
    assert not excluded["daily_bonus"]["eligible"]

async def test_readout_reports_actual_admission_provider_and_quota_locks(db):
    from community_bot.pet_progress import VIDEO_DAILY_LIMIT, moscow_now

    now = moscow_now()
    settings = SimpleNamespace(
        timezone="Europe/Moscow", restricted_reputation_threshold=50, deepseek_api_key="test",
        openrouter_api_key="", groq_api_key="", gemini_api_key="",
    )
    u = await db.get_user(1)
    pet = await cabinet_api.pet_data(db, u, development=True)
    pet["development"]["level"] = 3
    assert await pet_companion.abilities(db, settings, u, pet, now.date(), False) == {
        "ai": "admission", "speech": "admission", "video": "admission",
    }
    assert await pet_companion.abilities(db, settings, u, pet, now.date(), True) == {
        "ai": None, "speech": "unavailable", "video": None,
    }
    await db.set_bot_state("nora_ai_daily:1", '{"day":"' + now.date().isoformat() + '","used":100}')
    assert (await pet_companion.abilities(db, settings, u, pet, now.date(), True))["ai"] == "quota"
    assert pet["development"]["rules"]["video_daily_limit"] == VIDEO_DAILY_LIMIT


async def test_forest_mementos_are_cosmetic_and_survive_trip_history_rollover(db, monkeypatch):
    settings = SimpleNamespace(community_chat_id=-100, is_owner=lambda _: False)
    monkeypatch.setattr(expedition, "roll_expedition_loot", lambda _=None: expedition.ExpeditionLoot("cookies", 0))
    now = datetime.now(UTC)
    started = now - timedelta(days=1, seconds=1)
    starting_balance = (await db.get_user(1))["cookies"]

    async def companion(uid):
        return await pet_companion.companion_data(db, settings, await db.get_user(uid), await db.get_pet(uid))

    await db.execute("UPDATE pets SET expedition_until=? WHERE user_id=1", ((now + timedelta(hours=1)).isoformat(),))
    assert (await companion(1))["forest_return"] is None
    for i, mark in enumerate(("leaf", "cone", "stone", "leaf")):
        until = (started + timedelta(seconds=i)).isoformat()
        await db.execute("UPDATE pets SET expedition_until=?, expedition_loot=NULL WHERE user_id=1", (until,))
        await asyncio.gather(db.settle_pet(1), db.settle_pet(1))
        info = await companion(1)
        assert info["forest_return"]["mark"] == mark
        assert info["forest_marks"] == ["leaf", "cone", "stone"][:i + 1]
    assert (await db.get_user(1))["cookies"] == starting_balance
    assert (await companion(2))["forest_marks"] == []

    async with db.connect() as connection:
        # Simulates later history entries after the original souvenirs roll off the journal.
        await pet_companion.save(connection, "pet_trips:1", [])
        await connection.commit()
    assert (await companion(1))["forest_marks"] == ["leaf", "cone", "stone"]
    assert (await companion(1))["forest_return"] is None
    await db.execute("UPDATE pets SET created_at=? WHERE user_id=1", ((now + timedelta(days=1)).isoformat(),))
    assert (await companion(1))["forest_marks"] == []
    assert (await companion(1))["forest_return"] is None


async def test_early_return_does_not_create_forest_memento(db):
    assert (await db.start_expedition(1))[0]
    pet = await db.get_pet(1, settle=False)
    assert (await db.cancel_expedition(1, pet["expedition_until"]))[0]
    info = await pet_companion.companion_data(
        db, SimpleNamespace(community_chat_id=-100, is_owner=lambda _: False), await db.get_user(1),
        await db.get_pet(1),
    )
    assert info["forest_marks"] == []
    assert info["forest_return"] is None
